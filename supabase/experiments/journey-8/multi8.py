"""폐기용 backend-local 전용. 두 회원의 실제 JWT, 관리자 SQL 요청 문맥, 독립 검산 연결."""
import concurrent.futures
import json
import re
import subprocess
import tempfile
import time
import urllib.request
import uuid
from pathlib import Path
from suite import root, setup, db
import multi as common

c = '00000000-0000-4000-8000-00000c000001'
ids = common.ids
check = common.check

def rid():
    return str(uuid.uuid4())

def admin(sql):
    return json.loads(db(f"""begin;
    set local request.jwt.claims='{{"role":"authenticated","sub":"{ids['UA']}","session_id":"{ids['SA']}"}}';
    set local role authenticated;
    select {sql};
    commit;"""))

def rpc(jwt, name, **body):
    return common.post("rest/v1/rpc/"+name,body,jwt)

def get_term():
    with urllib.request.urlopen("http://127.0.0.1:8790/terms/center_share/current.json",timeout=4) as res:
        data=json.load(res)
    assert data['document_url'].startswith("http://127.0.0.1:8790/terms/center_share/")
    with urllib.request.urlopen(data['document_url'],timeout=4) as res:
        html=res.read().decode()
    check("W manifest·HTML",all(f'name="{k}" content="{data[k]}"' in html
                                for k in ('term_id','version','effective_at','kind')))
    return data['term_id']

def install():
    config=(root/"supabase/config.jsonc").read_text(encoding="utf8")
    phones=re.findall(r'"(\d+)"\s*:\s*"(\d+)"',config.split('"test_otp"')[1].split("}")[0])
    sql=setup().split("create function pg_temp.gtj7_claims")[0]
    tokens=[]
    for who,(phone,otp) in zip(("1","3"),phones):
        common.post("auth/v1/otp",{"phone":phone,"create_user":True})
        auth=common.post("auth/v1/verify",{"phone":phone,"token":otp,"type":"sms"})
        tokens.append(auth["access_token"])
        sql="\n".join(l for l in sql.splitlines() if not l.startswith(f"  (:'U{who}', 'authenticated'"))+"\n"
        for key,val in [(f'U{who}',str(uuid.UUID(auth["user"]["id"]))),(f'P_{who}',phone)]:
            sql=sql.replace(f":'{key}'",f"'{val}'")
    assert len(tokens)==2
    grants=sql[sql.index('grant gym_deploy'):sql.index('set local role gym_deploy;')]
    db(sql+grants.replace('set true','set false')+'commit;')
    return tokens

def journey(pool):
    tokens=install()
    approved=[]
    for i,tok in enumerate(tokens):
        check("05",rpc(tok,"search_centers",query="새봄")["data"][0]["center_id"]==c)
        term=get_term()
        check("28 등록 전",rpc(tok,"list_notifications",center_id=None)["data"]==[])
        check("13 승인 전",rpc(tok,"list_classes",center_id=c,day="2027-01-01")["error"]["code"]=="ACCESS_DENIED")
        check("32",rpc(tok,"register_device",token=f"ExpoPushToken[gtj8-{i}]",platform="ios",reset=True,request_id=rid())["ok"])
        key=rid()
        def submit():
            return rpc(tok,"request_join",center_id=c,term_id=term,request_id=key)["data"]["command_id"]
        qs=list(pool.map(lambda _:submit(),range(2)))
        check("동시 접수 Q 두 개",len(set(qs))==2)
        first,last=db(f"""select id from private.pending_commands where center_id='{c}'
          order by received_at,arrival_vxid""").splitlines()
        check("후행 추월 금지",rpc(tok,"process_command",command_id=last)["data"]["state"]=="PENDING")
        check("타인 Q",rpc(tokens[1-i],"process_command",command_id=first)["error"]["code"]=="ACCESS_DENIED")
        check("신청 전 커밋",db(f"select count(*) from app.join_requests where center_id='{c}'")==str(i))
        common.finish(first)
        recovered=rpc(tok,"get_command_result",operation="request_join",center_id=c,request_id=key,input={"term_id":term})
        j=recovered["data"]["result"]["join_request_id"]
        check("중복 06",rpc(tok,"process_command",command_id=last)["data"]["result"]["join_request_id"]==j)
        check("R 충돌",rpc(tok,"get_command_result",operation="request_join",center_id=c,request_id=key,input={"term_id":rid()})["error"]["code"]=="REQUEST_CONFLICT")
        check("09 카드",rpc(tok,"list_my_centers")["data"]["requests"][0]["join_request_id"]==j)
        a=admin(f"api.list_join_requests('{c}')")["data"][0]
        b=admin(f"api.list_link_candidates('{c}','{j}')")["data"]
        check("X3·35",a["consented"] and a["profile_version"]==b["profile_version"] and b["mode"]=="new")
        def approve(_):
            return admin(f"""api.approve_join('{c}','{j}','new','{b["review"]}',null,null,true,'{rid()}')""")["data"]["command_id"]
        list(pool.map(approve,range(2)))
        q1,q2=db(f"select id from private.pending_commands where center_id='{c}' order by received_at,arrival_vxid").splitlines()
        n=ids['N1' if i==0 else 'N3']
        lock=pool.submit(db,f"""begin; grant gym_command_exec to postgres with inherit false,set true;
          set local role gym_command_exec; select id from app.members where id='{n}' for no key update;
          select pg_advisory_xact_lock(75071,8); select pg_sleep(4); rollback;""")
        common.wait("select exists(select from pg_locks where classid=75071 and objid=8 and granted)")
        original=db(f"select received_at from private.pending_commands where id='{q1}'")
        before=time.monotonic()
        result=admin(f"api.process_command('{q1}')")
        check("승인 N 잠금 2초",result["data"]["state"]=="PENDING" and 2<=time.monotonic()-before<4)
        check("원 Q·t",db(f"select received_at from private.pending_commands where id='{q1}'")==original)
        lock.result()
        check("승인 재개",admin(f"api.process_command('{q1}')")["data"]["result"]["join_request_id"]==j)
        check("경합 승인",admin(f"api.process_command('{q2}')")["error"]["code"]=="STATE_CHANGED")
        m=admin(f"api.get_approved_link('{c}','{j}')")["data"]["center_member_id"]
        approved.append((tok,m))
        check("X4·별도 연결",db(f"""select count(*)=1 from app.join_requests j
          join app.center_consents k on k.request_id=j.id and k.subject_id=j.member_id
          join app.membership_links l on l.request_id=j.id and l.admin_id=j.admin_id
          join app.center_members m on m.id=l.center_member_id and m.member_id=j.member_id
          join app.notifications f on f.event_key='registration:'||j.id and f.member_id=j.member_id
          join app.push_outbox o on o.notification_id=f.id and o.status='pending'
          where m.id='{m}' and j.id='{j}' and m.status='active' and j.status='approved'""")=="t")
        centers=rpc(tok,"list_my_centers")["data"]
        check("09 등록",centers["global_unread"] and any(x["center_id"]==c for x in centers["active"]))
        check("28 전역",rpc(tok,"list_notifications",center_id=None)["data"][0]["registration_result"]=="approved")
        day=db(f"select (min(starts_at) at time zone 'Asia/Seoul')::date from app.classes where center_id='{c}'")
        cards=rpc(tok,"list_classes",center_id=c,day=day)["data"]
        check("13 노출 정렬",[x['title'] for x in cards]==['기초 매트','기구 입문'])
    check("남은 Q 없음",db("select count(*) from private.pending_commands")=="0")

    return approved

def run_local(scenario):
    assert Path.cwd()==root and root.name=="backend-local"
    status=json.loads(subprocess.check_output([common.cli,"status","-o","json"],stderr=subprocess.DEVNULL))
    assert status["API_URL"].rstrip("/")=="http://127.0.0.1:54321"
    common.key=status["PUBLISHABLE_KEY"]
    assert db("select not exists(select from auth.users) and not exists(select from private.pending_commands)")=="t"
    with tempfile.TemporaryDirectory() as folder:
        out=Path(folder)/"w"
        subprocess.run(["node","terms-site/scripts/build.mjs","--out",str(out)],check=True,stdout=subprocess.DEVNULL)
        server=subprocess.Popen(["node","terms-site/server.mjs","--root",str(out),"--host","127.0.0.1","--port","8790"],
                                stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        try:
            assert b"W listening" in server.stdout.readline()
            with concurrent.futures.ThreadPoolExecutor(4) as pool:
                scenario(pool)
        finally:
            server.terminate()
            server.wait()
            subprocess.run([common.cli,"db","reset","--local"],check=True,capture_output=True)

if __name__=="__main__":
    run_local(journey)
