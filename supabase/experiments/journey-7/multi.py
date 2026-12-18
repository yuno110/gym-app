"""폐기용 backend-local에서만 실행. 종료 때 로컬 reset으로 시드 상태 복원."""
import concurrent.futures as futures
import json
import re
import subprocess as sp
import time
import urllib.request
import uuid
from pathlib import Path
from probe import db, read

cli = str(Path("node_modules/.bin/supabase.cmd").resolve())
container = "supabase_db_backend-local"
vars_sql = read("j7-vars.sql")
ids = dict(re.findall(r"\\set (\w+)\s+'([0-9a-f-]+)'", vars_sql))
count = 0

def check(name, condition, value=""):
    global count
    if not condition:
        raise RuntimeError(f"{name}: {value}")
    count += 1
    print(count, name, value, flush=True)

def wait(query, timeout=8):
    limit = time.monotonic()+timeout
    while time.monotonic()<limit:
        if db(query)=="t":
            return
        time.sleep(.1)
    raise RuntimeError(query)

def post(endpoint, body, jwt=None):
    hdr = {"apikey":key,"Content-Type":"application/json"}
    if jwt:
        hdr["Authorization"]="Bearer "+jwt
    req = urllib.request.Request("http://127.0.0.1:54321/"+endpoint, json.dumps(body).encode(), hdr)
    with urllib.request.urlopen(req,timeout=15) as res:
        return json.load(res)

def rpc(name, body):
    return post("rest/v1/rpc/"+name, body, token)

def op(role, query):
    return db(f"begin; grant gym_op_{role} to postgres with inherit false,set true; set local role gym_op_{role}; "
              f"select {query}; reset role; grant gym_op_{role} to postgres with inherit false,set false; commit;")

def drain():
    return json.loads(op("drain","private.drain_next()"))

def finish(q):
    for _ in range(12):
        result = drain()
        if result["state"]!="IDLE":
            check("S1 원 Q", result.get("command_id")==q and result["state"]=="DONE",result["state"])
            return
    raise RuntimeError("no progress")

def member(query):
    return db(f"""begin;
      set local request.jwt.claims='{{"role":"authenticated","sub":"{ids['U1']}","session_id":"{ids['S1']}"}}';
      set local role authenticated;
      select {query};
      commit;""")

def submit(tag,mode="ok",center="C1",request=None):
    rid=request or str(uuid.uuid4())
    body=json.dumps(dict(mode=mode,tag=tag))
    r=json.loads(member(f"api.gtj7_member('{rid}','{ids[center]}','{body}')"))
    if r.get("data",{}).get("state")!="ACCEPTED":
        raise RuntimeError(str(r.get("error")))
    return r["data"]["command_id"],rid

def hold(key, seconds):
    future=threads.submit(db, f"begin; select pg_advisory_xact_lock(75071,{key}); select pg_sleep({seconds}); commit;")
    wait(f"select exists(select from pg_locks where classid=75071 and objid={key} and granted)")
    return future

def install():
    global token
    config = Path("supabase/config.jsonc").read_text(encoding="utf8")
    phone,otp=re.search(r'"test_otp"\s*:\s*\{\s*"(\d+)"\s*:\s*"(\d+)"',config).groups()
    checks=read("j7-checks.sql")
    pre="begin;"+checks[checks.index("grant gym_command_accept,"):checks.index("\\set ON_ERROR_ROLLBACK")]
    ops=read("j7-testops.sql").replace("  select pg_catalog.array_agg", """
  if p_input->>'tag'='gate' then
    perform pg_catalog.pg_advisory_xact_lock(75071,2);
  end if;
  select pg_catalog.array_agg""")
    post("auth/v1/otp",{"phone":phone,"create_user":True})
    verified=post("auth/v1/verify",{"phone":phone,"token":otp,"type":"sms"})
    token=verified["access_token"]
    ids["U1"]=str(uuid.UUID(verified["user"]["id"]))
    setup=read("j7-setup.sql")
    setup="\n".join(l for l in setup.splitlines() if not l.startswith("  (:'U1', 'authenticated'"))+"\n"
    db(vars_sql+f"\\set P_1 '{phone}'\n\\set U1 '{ids['U1']}'\n"+pre+setup+ops+read("j7-local.sql")+
       pre.split("begin;")[1].replace("set true","set false")+"commit;")
    time.sleep(1)

def recovery():
    for body,expected in [({"command_id":"malformed"},"22P02"),({"other":str(uuid.uuid4())},"PGRST202")]:
        try:
            rpc("process_command",body)
            raise RuntimeError("expected RPC error")
        except urllib.error.HTTPError as exc:
            code=json.load(exc).get("code")
        check("RPC 오류 구별",code==expected,code)
    q,r=submit("first")
    q2,r2=submit("next")
    check("후속 X7 대기", "PENDING" in member(f"api.process_command('{q2}')"))
    query=f"""api.get_command_result('gtj7_member','{r}','{ids["C1"]}','{{"mode":"ok","tag":"first"}}')"""
    check("X8 대기","PENDING" in member(query))
    finish(q)
    check("복귀 X8","DONE" in member(query))
    finish(q2)
    finish(submit("first",request=r)[0])
    check("중복 효과 없음",db("select count(*) from gtj7.effects where tag='first'")=="1")
    q,r=submit("hold","hold","C2")
    before=db(f"select received_at from private.pending_commands where id='{q}'")
    barrier=hold(1,4)
    start=time.monotonic()
    result=member(f"api.process_command('{q}')")
    elapsed=time.monotonic()-start
    check("2s lock timeout","PENDING" in result and 2<=elapsed<4,round(elapsed,3))
    check("Q/t 보존과 준비 전체 취소",db(f"""select received_at from private.pending_commands where id='{q}'
      and not exists(select from gtj7.effects where command_id='{q}')
      and not exists(select from app.command_results where request_id='{r}')
      and not exists(select from app.booking_events where booking_id='{ids["BW"]}')
      and exists(select from app.bookings where id='{ids["BW"]}' and status='waiting')""")==before)
    barrier.result()
    finish(q)
    check("재실행 일회",db(f"select count(*) from gtj7.effects where command_id='{q}' and received_at='{before}'")=="1")

def direct_late(rid,body):
    payload=json.dumps(body)
    result=json.loads(member(f"api.gtj7_member('{rid}','{ids['C1']}','{payload}')"))
    return result['data']['command_id']

def pool():
    # 실제 PostgREST 풀을 채우고, 직접 연결 풀은 한 칸으로 제한한다.
    for rest in [True,False]:
        pool_size=10 if rest else 1
        with futures.ThreadPoolExecutor(pool_size+1 if rest else 1) as workers:
            sleepers=[workers.submit(rpc,"gtj7_sleep",{}) if rest else workers.submit(db,"select pg_sleep(2)") for _ in range(pool_size)]
            wait(f"select count(*)>={pool_size} from pg_stat_activity where wait_event='PgSleep'")
            start=db("select clock_timestamp()")
            deadline=db(f"select to_char(('{start}'::timestamptz at time zone 'UTC')+interval '500 milliseconds','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')")
            rid=str(uuid.uuid4())
            body=dict(tag="pool",mode="deadline",until=deadline)
            if rest:
                task=workers.submit(rpc,"gtj7_member",dict(request_id=rid,center_id=ids["C1"],input=body))
            else:
                task=workers.submit(direct_late,rid,body)
            q=task.result()["data"]["command_id"] if rest else task.result()
            for item in sleepers:
                item.result()
            delay=float(db(f"select extract(epoch from received_at-'{start}'::timestamptz) from private.pending_commands where id='{q}'"))
            check("진입 전 풀 대기 "+("RPC" if rest else "직접"),delay>0.6,delay)
            result=drain()
            check("마감 뒤 DB 진입 거절",result.get("command_id")==q and result.get("code")=="BOOKING_CLOSED",result.get("state"))
    for rest in [True,False]:
        barrier=hold(2,4)
        first=(threads.submit(rpc,"gtj7_member",dict(request_id=str(uuid.uuid4()),center_id=ids["C1"],input=dict(tag="gate",mode="ok")))
               if rest else threads.submit(submit,"gate"))
        wait("select exists(select from pg_locks where classid=75071 and objid=2 and not granted)")
        q=submit("later")[0]
        check("진입 후 정지 선행 관찰",drain()["state"]=="IDLE")
        barrier.result()
        early=first.result()["data"]["command_id"] if rest else first.result()[0]
        check("실제 t 순서", db(f"select id from private.pending_commands order by received_at limit 1")==early)
        finish(early)
        finish(q)
    barrier=hold(3,3)
    q=submit("long")[0]
    start=time.monotonic()
    check("무관 장기 거래 대기",drain()["pending"]==1)
    barrier.result()
    finish(q)
    print("long wait s",round(time.monotonic()-start,3))

def burst():
    # 같은 센터 32개. 세션마다 별도 접수, S1 호출자는 하나씩 커밋한다.
    with futures.ThreadPoolExecutor(8) as executor:
        requests=list(executor.map(lambda n:submit("burst"+str(n)),range(32)))
    before=db("select id from private.pending_commands order by received_at,arrival_vxid collate \"C\"").splitlines()
    check("경합 Q 32",len(before)==32 and set(before)=={q for q,_ in requests})
    db("""grant gym_op_drain to postgres with inherit false,set true;
      set role gym_op_drain;
      call private.drain_commands(40,10000);
      reset role;
      grant gym_op_drain to postgres with inherit false,set false;""")
    actual=db("select command_id from gtj7.effects where tag like 'burst%' order by at").splitlines()
    check("역전 누락 중복 0",before==actual,len(actual))
    query="union all ".join(f"""select api.get_command_result('gtj7_member','{rid}','{ids['C1']}',
        '{{"tag":"burst{i}","mode":"ok"}}')->'data'->'result'->>'effect_id' """ for i,(_,rid) in enumerate(requests))
    found=member(f"array_agg(id order by id) from ({query}) t(id)")
    check("경합 X8 결과 32",found==db("select array_agg(id::text order by id::text) from gtj7.effects where tag like 'burst%'"))

def rollback_timeout():
    # RPC의 원래 문장 제한으로 접수 자체를 롤백하고 같은 R로 다시 보낸다.
    barrier=hold(2,10)
    rid=str(uuid.uuid4())
    body=dict(request_id=rid,center_id=ids["C1"],input=dict(tag="gate",mode="ok"))
    start=time.monotonic()
    try:
        rpc("gtj7_member",body)
        raise RuntimeError("expected statement timeout")
    except urllib.error.HTTPError as exc:
        code=json.load(exc).get("code")
    elapsed=time.monotonic()-start
    check("RPC 문장 취소",code=="57014" and elapsed>=7,round(elapsed,2))
    state=rpc("get_command_result",dict(operation="gtj7_member",**body))
    check("롤백 X8 UNKNOWN",state["data"]["state"]=="UNKNOWN" and db(f"select count(*) from private.pending_commands where request_id='{rid}'")=="0")
    barrier.result()
    now=db("select clock_timestamp()")
    q=rpc("gtj7_member",body)["data"]["command_id"]
    check("확정 롤백 뒤 새 t",db(f"select received_at>'{now}' from private.pending_commands where id='{q}'")=="t")
    finish(q)

def failures():
    # 관찰 실패를 만들 때 권한 변경은 로컬 postgres 카탈로그 소유자의 롤백 거래 안에만 둔다.
    sql=vars_sql+r"""
    begin;
    revoke select on pg_catalog.pg_locks from public;
    set local request.jwt.claims='{"role":"authenticated","sub":"00000000-0000-4000-8000-000000790001","session_id":"00000000-0000-4000-8000-000000791001"}';
    set local role authenticated;
    select api.gtj7_member(:'RX',:'C1','{"tag":"observe","mode":"ok"}')->'error'->>'code';
    reset role;
    select count(*) from private.pending_commands;
    rollback;
    """
    sql=sql.replace("00000000-0000-4000-8000-000000790001",ids["U1"])
    p=sp.run(["docker","exec","-i",container,"psql","-XqAt","-U","supabase_admin","-d","postgres","-v","ON_ERROR_STOP=1"],input=sql.encode(),capture_output=True)
    check("관찰 권한 상실",p.returncode==0 and p.stdout.decode().split()==["TEMPORARILY_UNAVAILABLE","0"],p.stdout.decode().strip())
    sql=vars_sql+r"""
    begin;
    grant gym_command_accept to postgres with inherit false,set true;
    set local role gym_command_accept;
    select private.accept(clock_timestamp()+interval '1 second','expire_waits',:'RX',:'C1','system',null,null,null,null,'{}');
    reset role;
    select halt_reason from private.command_control;
    rollback;
    """
    check("D3 100ms 초과",db(sql).endswith("clock_regression_at_accept"))
    # 재사용을 모의한다. 실제 장기 거래가 소유한 번호를 이미 종료된 관찰자의 번호로 주입한다.
    q=submit("reuse")[0]
    owner=hold(4,3)
    db(f"""begin;
    grant gym_deploy to postgres with inherit false,set true;
    select virtualxid as held from pg_locks where locktype='virtualxid' and mode='ExclusiveLock'
      and pid=(select pid from pg_locks where classid=75071 and objid=4) \\gset
    set local role gym_deploy;
    create policy gtj7_read on private.pending_commands for select to gym_deploy using (id='{q}');
    create policy gtj7_write on private.pending_commands for update to gym_deploy using (id='{q}') with check(id='{q}');
    update private.pending_commands set observed_vxids=array[:'held'] where id='{q}';
    drop policy gtj7_read on private.pending_commands;
    drop policy gtj7_write on private.pending_commands;
    reset role;
    grant gym_deploy to postgres with inherit false,set false;
    commit;""")
    check("재사용 가상 ID는 대기",drain()["pending"]==1)
    owner.result()
    finish(q)

def restart(crash):
    tag="crash" if crash else "restart"
    q=submit(tag)[0]
    before=db(f"select received_at from private.pending_commands where id='{q}'")
    if crash:
        sp.check_call(["docker","kill","-s","KILL",container],stdout=sp.DEVNULL)
        sp.check_call(["docker","start",container],stdout=sp.DEVNULL)
    else:
        sp.check_call(["docker","restart","-t","10",container],stdout=sp.DEVNULL)
    for _ in range(120):
        try:
            if db("select not pg_is_in_recovery()")=="t":
                break
        except RuntimeError:
            pass
        time.sleep(.5)
    check(tag+" 감지",drain()["state"]=="HALTED")
    check(tag+" 자동 재개 없음",drain()["state"]=="HALTED")
    check(tag+" 원 Q,t 보존",db(f"select received_at from private.pending_commands where id='{q}' and epoch<>pg_postmaster_start_time()")==before)
    check(tag+" 수동 재개",json.loads(op("commands","private.resume_commands(null)"))["state"]=="RESUMED")
    finish(q)
    check(tag+" 원 시각 효과 1",db(f"select count(*) from gtj7.effects where command_id='{q}' and received_at='{before}'")=="1")

def prune_races():
    q,r=submit("retained")
    finish(q)
    effect=db(f"select id from gtj7.effects where command_id='{q}'")
    db(f"""begin;
      grant gym_deploy to postgres with inherit false,set true;
      set local role gym_deploy;
      create policy gtj7_age on app.command_results for all to gym_deploy using(request_id='{r}') with check(request_id='{r}');
      alter table app.command_results disable trigger command_results_set_row_timestamps;
      update app.command_results set created_at=now()-interval '31 days' where request_id='{r}';
      alter table app.command_results enable trigger command_results_set_row_timestamps;
      drop policy gtj7_age on app.command_results;
      reset role;
      grant gym_deploy to postgres with inherit false,set false;
      commit;""")
    def paused(fn,*args):
        # 호출이 끝난 뒤 커밋 직전에 별도 연결이 정리 또는 접수를 시도한다.
        job=threads.submit(fn,*args[:-1],args[-1]+"; select pg_advisory_xact_lock(75071,33); select pg_sleep(3)")
        wait("select exists(select from pg_locks where classid=75071 and objid=33 and granted)")
        return job
    query=f"""api.gtj7_member('{r}','{ids["C1"]}','{{"mode":"ok","tag":"retained"}}')"""
    pending=paused(member,query)
    prune="private.prune_command_results(1)"
    check("접수 커밋 전 정리 제외",op("prune_results",prune)=="0" and not pending.done())
    duplicate=json.loads(pending.result())["data"]["command_id"]
    check("미결 키 보관",op("prune_results",prune)=="0")
    executing=paused(member,f"api.process_command('{duplicate}')")
    check("실행 커밋 전 정리 제외",op("prune_results",prune)=="0" and not executing.done())
    check("기존 참조 일치",json.loads(executing.result())["data"]["result"]["effect_id"]==effect)
    removing=paused(op,"prune_results",prune)
    check("정리 중 같은 키 접수 미확정",json.loads(member(query))["error"]["code"]=="TEMPORARILY_UNAVAILABLE" and not removing.done())
    check("정리 후 Q·25 없음, 효과 하나",removing.result()=="1" and db(f"""
      select not exists(select from private.pending_commands where request_id='{r}')
        and not exists(select from app.command_results where request_id='{r}')
        and (select count(*) from gtj7.effects where tag='retained')=1""")=="t")

def s2_centers():
    # 복수 센터 수동 시험과 단일 센터 Cron이 같은 절차를 사용한다.
    setup=read("j7-setup.sql")
    seed=setup[setup.index("insert into app.class_types"):setup.index("drop policy gtj7_setup_cm")]
    for name in ("K1","L1","P4","BW"):
        seed=seed.replace(":'"+name+"'", "'"+str(uuid.uuid4())+"'")
    # C2는 기존 종류와 수강권을 사용한다.
    second=setup[setup.index("insert into app.classes"):setup.index("insert into app.passes")]+setup[setup.index("insert into app.bookings"):setup.index("drop policy gtj7_setup_cm")]
    for name in ("L1","BW"):
        second=second.replace(":'"+name+"'", "'"+str(uuid.uuid4())+"'")
    first=seed.replace(":'C2'",":'C1'").replace(":'M4'",":'M1'").replace(":'A2'",":'A1'")
    policies=setup[setup.index("create policy gtj7_setup_types"):setup.index("insert into app.center_members")]
    drops=setup[setup.index("drop policy gtj7_setup_types"):]
    db(vars_sql+"""begin;
        grant gym_deploy to postgres with inherit false,set true;
        set local role gym_deploy;
        """+policies+first+second+drops+"""
        grant gym_deploy to postgres with inherit false,set false;
        commit;
        grant gym_op_center_jobs to postgres with inherit false,set true;
        grant usage on schema gtj7 to gym_op_center_jobs;
        create procedure gtj7.s2() language plpgsql security invoker as $$
        declare c uuid;
        begin
          for c in select * from private.expire_waits_centers() loop
            perform private.expire_waits(c);
            commit;
          end loop;
        end $$;
        revoke all on procedure gtj7.s2() from public;
        grant execute on procedure gtj7.s2() to gym_op_center_jobs;
        set role gym_op_center_jobs;
        call gtj7.s2();
        reset role;
        grant gym_op_center_jobs to postgres with inherit false,set false;""")
    stats=db("""select count(*),count(distinct center_id),count(distinct xmin::text),count(distinct arrival_vxid)
                from private.pending_commands where operation='expire_waits'""")
    check("S2 두 센터 두 접수 거래",stats=="2|2|2|2",stats)
    for q in db("select id from private.pending_commands order by received_at").splitlines():
        finish(q)
    check("S2 두 센터 마감",db("select count(distinct center_id) from app.bookings where status='expired' and close_reason='deadline'")=="2"
          and db("select count(*) from app.bookings where status='waiting'")=="0")

def cron():
    # 초 단위 시연은 로컬에서만 수행한다. 다른 프로젝트의 예약은 건드리지 않는다.
    # 새 회차를 시드해 S2가 실제로 26을 생성하고 S1이 처리하도록 한다.
    setup=read("j7-setup.sql")
    seed=setup[setup.index("insert into app.classes"):setup.index("insert into app.passes")]
    seed+=setup[setup.index("insert into app.bookings"):setup.index("drop policy gtj7_setup_cm")]
    db(vars_sql+"""\\set L1 '00000000-0000-4000-8000-000000799102'
    \\set BW '00000000-0000-4000-8000-00000079b102'
    begin;
    grant gym_deploy to postgres with inherit false,set true;
    set local role gym_deploy;
    create policy gtj7_c on app.classes for insert to gym_deploy with check(id=:'L1');
    create policy gtj7_b on app.bookings for insert to gym_deploy with check(id=:'BW');
    """+seed+"""
    drop policy gtj7_c on app.classes;
    drop policy gtj7_b on app.bookings;
    reset role;
    grant gym_deploy to postgres with inherit false,set false;
    commit;""")
    db("create extension pg_cron;")
    db("""grant gym_op_drain,gym_op_center_jobs to postgres with inherit false,set true;
        create table gtj7.ticks(kind text, at timestamptz default clock_timestamp());
        grant usage on schema gtj7 to gym_op_center_jobs,gym_op_drain;
        grant insert on gtj7.ticks to gym_op_center_jobs,gym_op_drain;
        create procedure gtj7.tick() language plpgsql security invoker as $$
        begin
          set role gym_op_drain;
          call private.drain_commands(10,500);
          insert into gtj7.ticks(kind) values('S1');
        end $$;
        create procedure gtj7.tick_s2() language plpgsql security invoker as $$
        begin
          set role gym_op_center_jobs;
          call gtj7.s2();
          insert into gtj7.ticks(kind) values('S2');
        end $$;""")
    q=submit("cron")[0]
    db("""select cron.schedule('gtj7_s1','1 second',$job$call gtj7.tick()$job$);
          select cron.schedule('gtj7_s2','10 seconds',$job$
            call gtj7.tick_s2();$job$);""")
    try:
        wait("select count(*)>=2 from gtj7.ticks where kind='S2'",32)
        check("Cron S1 원 Q",db(f"select count(*) from gtj7.effects where command_id='{q}'")=="1")
        check("Cron S2 실제 정리",db("select count(*) from app.bookings where id='00000000-0000-4000-8000-00000079b102' and status='expired' and close_reason='deadline'")=="1")
        ticks=db("select kind,count(*),round(extract(epoch from max(at)-min(at))/(count(*)-1),2) from gtj7.ticks group by kind order by kind")
        check("Cron 두 주기",len(ticks.splitlines())==2 and all(abs(float(x.split('|')[2])-t)<1 for x,t in zip(ticks.splitlines(),[1,10])),ticks)
    finally:
        db("""select cron.unschedule('gtj7_s1'); select cron.unschedule('gtj7_s2');
              grant gym_op_drain,gym_op_center_jobs to postgres with inherit false,set false;""")

def main():
    global threads,key
    if Path.cwd().resolve()!=Path(__file__).resolve().parents[3] or Path.cwd().name!="backend-local" or not Path(cli).is_file():
        raise RuntimeError("backend-local only")
    status=json.loads(sp.check_output([cli,"status","-o","json"],stderr=sp.DEVNULL))
    if status["API_URL"].rstrip("/")!="http://127.0.0.1:54321":
        raise RuntimeError("local API")
    key=status["PUBLISHABLE_KEY"]
    if db("""select (select count(*) from auth.users)=0 and (select count(*) from private.pending_commands)=0
         and not exists(select from pg_extension where extname='pg_cron') and to_regnamespace('gtj7') is null
         and exists(select from private.command_control where not halted and epoch=pg_postmaster_start_time())""")!="t":
        raise RuntimeError("fresh local reset required")
    try:
        install()
        with futures.ThreadPoolExecutor(4) as threads:
            recovery()
            pool()
            rollback_timeout()
            burst()
            failures()
            restart(False)
            restart(True)
            elapsed=db("""begin; grant gym_op_drain to postgres with inherit false,set true;
            set local role gym_op_drain;
            do $$ declare start_at timestamptz:=clock_timestamp(); begin
              for i in 1..100 loop perform private.watch_clock(); perform private.drain_next(); end loop;
              perform set_config('gtj7.ms',(extract(epoch from clock_timestamp()-start_at)*10)::text,true);
            end $$;
            select current_setting('gtj7.ms');rollback;""")
            print("empty SQL ms/call",elapsed)
            prune_races()
            s2_centers()
            cron()
    finally:
        ret=sp.run([cli,"db","reset","--local"],capture_output=True)
        check("local reset",ret.returncode==0)
        check("시험 잔여 없음",db("""select to_regnamespace('gtj7') is null and not exists(select from pg_proc where proname like 'gtj7%')
            and not exists(select from pg_policy where polname like 'gtj7%') and not exists(select from private.pending_commands)
            and not exists(select from auth.users) and not exists(select from pg_extension where extname='pg_cron')
            and not exists(select from private.command_operations where operation not in ('expire_waits','request_join','approve_join','issue_pass','book_class','join_waitlist','cancel_booking','cancel_wait','refresh_exhausted_passes'))""")=="t")

if __name__=="__main__":
    main()
