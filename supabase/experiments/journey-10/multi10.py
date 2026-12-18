"""로컬 전용. 각 경로는 빈 시드에서 시작하며 run_local이 끝에서 초기화한다."""
import concurrent.futures
import time
import json
import subprocess
import urllib.error
from suite10 import db
from multi8 import admin,c,check,common,journey,rid,rpc,run_local

def fixture(pool):
    people=journey(pool)
    l,k,day=db(f"""select id,class_type_id,(starts_at at time zone 'Asia/Seoul')::date
      from app.classes where center_id='{c}' order by starts_at limit 1""").split('|')
    db(f"""begin;
      grant gym_deploy to postgres with inherit false,set true;
      set local role gym_deploy;
      grant update on app.classes to postgres;
      reset role;
      update app.classes set capacity=1 where id='{l}';
      grant gym_deploy to postgres with inherit false,set false;
      commit;""")
    passes=[]
    for i,(_,m) in enumerate(people):
        q=admin(f"api.issue_pass('{c}','{m}','매트','count','{day}','{day}',{[3,1][i]},1,0,0,array['{k}'::uuid],'{rid()}')")["data"]["command_id"]
        passes.append(admin(f"api.process_command('{q}')")["data"]["result"]["pass_id"])
    def call(i,op,**args):
        return rpc(people[i][0],op,**args)
    def submit(i,op,key=None,**args):
        return call(i,op,request_id=key or rid(),**args)["data"]["command_id"]
    def execute(i,q):
        return call(i,"process_command",command_id=q)
    def enter(i,op):
        q=submit(i,op,class_id=l,pass_id=passes[i])
        return execute(i,q)["data"]["result"]["booking_id"]
    return l,day,passes,call,submit,execute,enter

def screen(l,day,p,call,i,status,uses,cancels,history,kinds):
    today=call(i,"list_my_centers")["data"]["today"]
    agenda=call(i,"list_my_bookings",center_id=c,from_date=today,until_date="9999-12-31")["data"]
    check("09→16",[(x["status"],x["period"]) for x in agenda]==([(status,"upcoming")] if status else []))
    card=call(i,"list_classes",center_id=c,day=day)["data"][0]
    detail=call(i,"get_class_options",class_id=l)["data"]
    check("13·14",all(detail[k]==v for k,v in card.items()) and (card["mine"] or {}).get("status")==status)
    own=call(i,"list_passes",center_id=c)["data"]["passes"][0]
    entries=call(i,"get_pass_history",pass_id=p[i])["data"]
    check("17·18",own["remaining_uses"]==uses and own["cancels_left"]==cancels
          and own["history"]==entries and [x["kind"] for x in entries]==history)
    notices=call(i,"list_notifications",center_id=c)["data"]
    check("28", [x["kind"] for x in notices if x.get("class_id")==l]==kinds and
          all(not x.get("class_id") for x in call(i,"list_notifications",center_id=None)["data"]))
    check("별도 연결",db(f"""select p.remaining_uses={uses} and p.cancels_left={cancels}
      and sum(g.uses_delta)=p.remaining_uses and sum(g.cancels_delta)=p.cancels_left
      from app.passes p join app.pass_ledger g on g.pass_id=p.id where p.id='{p[i]}' group by p.id""")=="t")
    print("화면",i,status,uses,cancels,history,kinds)

def sequential(pool):
    l,day,p,call,submit,execute,enter=fixture(pool)
    start=common.count
    a=enter(0,"book_class")
    screen(l,day,p,call,0,"confirmed",2,1,["debit"],["booked"])
    b=enter(1,"join_waitlist")
    screen(l,day,p,call,1,"waiting",1,1,[],[])
    key=rid()
    q=submit(0,"cancel_booking",key,booking_id=a)
    common.finish(q)
    check("23 유실 X8",call(0,"get_command_result",operation="cancel_booking",request_id=key,
          center_id=c,input={"booking_id":a})["data"]["result"]["booking_id"]==a)
    q=submit(0,"cancel_booking",key,booking_id=a)
    check("재전송",execute(0,q)["data"]["result"]["booking_id"]==a)
    check("승격 B 유지",db(f"select status='confirmed' and confirmed_via='automatic' from app.bookings where id='{b}'")=="t")
    screen(l,day,p,call,0,None,3,0,["refund","debit"],["booking_cancelled","booked"])
    screen(l,day,p,call,1,"confirmed",0,1,["debit"],["promoted"])
    check("발송 대기",db(f"""select count(*)=3 and count(distinct f.id)=3 and bool_and(o.status='pending')
        from app.notifications f join app.push_outbox o on o.notification_id=f.id where f.class_id='{l}'""")=="t")
    # 소진 갱신이 먼저 접수되고 뒤에 복구가 접수된 경우.
    sq=common.op("center_jobs",f"private.refresh_exhausted_passes('{c}')->>'command_id'")
    cq=submit(1,"cancel_booking",booking_id=b)
    check("S2 선행",execute(1,cq)["data"]["state"]=="PENDING")
    common.finish(sq)
    common.finish(cq)
    check("복구 후 소진일 없음",db(f"select remaining_uses=1 and exhausted_on is null from app.passes where id='{p[1]}'")=="t")
    b2=enter(1,"book_class")
    check("재신청 새 B",b2!=b)
    print("순차",common.count-start)

def race(pool):
    l,day,p,call,submit,execute,enter=fixture(pool)
    start=common.count
    for i in range(2):
        check("빈자리",call(i,"get_class_options",class_id=l)["data"]["action"]=="book")
    qs=list(pool.map(lambda i:submit(i,"book_class",class_id=l,pass_id=p[i]),range(2)))
    first,last=db(f"select id from private.pending_commands where center_id='{c}' order by received_at,arrival_vxid").splitlines()
    check("두 Q",set(qs)=={first,last})
    check("추월 거절",execute(qs.index(last),last)["data"]["state"]=="PENDING")
    check("선두 확정",execute(qs.index(first),first)["data"]["state"]=="DONE")
    check("후행 만석",execute(qs.index(last),last)["error"]["code"]=="CLASS_FULL")
    check("자동 대기 없음",db(f"""select count(*)=1 and bool_and(status='confirmed' and pass_id='{p[qs.index(first)]}')
       from app.bookings where class_id='{l}'""")=="t")
    check("차감 한 번",db(f"select count(*)=1 and sum(uses_delta)=-1 from app.pass_ledger where center_id='{c}' and kind='debit'")=="t")
    print("T06",common.count-start)

def last_use(pool):
    l,day,p,call,submit,execute,enter=fixture(pool)
    start=common.count
    # 두 번째 회차도 같은 종류로 맞추고 경계가 맞닿도록 한다.
    other=db(f"""update app.classes d set class_type_id=x.class_type_id,starts_at=x.ends_at,
       ends_at=x.ends_at+interval '1 hour',opens_at=x.opens_at,booking_closes_at=x.booking_closes_at,
       cancel_closes_at=x.cancel_closes_at,remind_at=x.remind_at
       from app.classes x where x.id='{l}' and d.center_id=x.center_id and d.id<>x.id returning d.id""")
    qs=list(pool.map(lambda lid:submit(1,"book_class",class_id=lid,pass_id=p[1]),[l,other]))
    first,last=db(f"select id from private.pending_commands where center_id='{c}' order by received_at,arrival_vxid").splitlines()
    check("두 수업",set(qs)=={first,last})
    before=db(f"select received_at from private.pending_commands where id='{first}'")
    subprocess.check_call(["docker","restart","-t","10",common.container],stdout=subprocess.DEVNULL)
    for _ in range(120):
        try:
            if db("select not pg_is_in_recovery()")=="t":
                break
        except RuntimeError:
            pass
        time.sleep(.5)
    check("T30 재시작",common.drain()["state"]=="HALTED" and common.drain()["state"]=="HALTED")
    check("T30 접수 보존",db(f"select received_at from private.pending_commands where id='{first}' and epoch<>pg_postmaster_start_time()")==before)
    check("T30 수동 재개",json.loads(common.op("commands","private.resume_commands(null)"))["state"]=="RESUMED")
    common.finish(first)
    check("T30 원 t",db(f"select confirmed_at from app.bookings where pass_id='{p[1]}'")==before)
    # DB가 먼저 살아나므로 쓰기 전에 읽기 전용 09로 REST 연결 복귀를 확인한다.
    for _ in range(60):
        try:
            if call(1,"list_my_centers")["ok"]:
                break
        except urllib.error.HTTPError as exc:
            if exc.code!=503:
                raise
        time.sleep(.5)
    else:
        raise RuntimeError("REST 재연결 실패")
    check("T07 한 번",execute(1,last)["error"]["code"]=="PASS_EXHAUSTED" and
          db(f"select count(*)=1 and sum(uses_delta)=-1 from app.pass_ledger where pass_id='{p[1]}' and kind='debit'")=="t")
    print("T07",common.count-start)

def order(pool):
    l,day,p,call,submit,execute,enter=fixture(pool)
    start=common.count
    a=enter(0,"book_class")
    b=enter(1,"join_waitlist")
    # 같은 K의 별도 오픈 전 회차를 마련한다.
    extra=rid()
    db(f"""begin;
      grant gym_deploy to postgres with inherit false,set true;
      set local role gym_deploy;
      grant insert on app.classes to postgres;
      grant update(id) on app.members to postgres;
      create function private.gt10_pause() returns trigger language plpgsql set search_path='' as $$
      begin
        if new.operation='cancel_booking' then
          perform pg_advisory_xact_lock(75071,10);
          perform pg_sleep(4);
        end if;
        return new;
      end $$;
      create trigger gt10 before insert on private.pending_commands for each row execute function private.gt10_pause();
      reset role;
      insert into app.classes(id,center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,
        capacity,wait_capacity,opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
      select '{extra}',center_id,class_type_id,'오픈',description,instructor_name,ends_at,ends_at+interval '1 hour',
        1,1,now()+interval '2 seconds',booking_closes_at,cancel_closes_at,remind_at,true from app.classes where id='{l}';
      update app.classes set cancel_closes_at=now()+interval '2 seconds' where id='{l}';
      grant gym_deploy to postgres with inherit false,set false;
      commit;""")
    key=rid()
    delayed=pool.submit(submit,0,"cancel_booking",key,booking_id=a)
    common.wait("select exists(select from pg_locks where classid=75071 and objid=10 and granted)")
    opening=submit(0,"book_class",class_id=extra,pass_id=p[0])
    common.wait(f"select clock_timestamp()>=cancel_closes_at from app.classes where id='{l}'")
    expiry=common.op("center_jobs",f"private.expire_waits('{c}')->>'command_id'")
    check("T21 기록 전 관찰",execute(0,opening)["data"]["state"]=="PENDING" and common.drain()["state"]=="IDLE")
    q=delayed.result()
    check("마감 전 t",db(f"""select x.received_at<z.cancel_closes_at and x.arrival_vxid=any(y.observed_vxids)
        and y.received_at<z.cancel_closes_at from private.pending_commands x,private.pending_commands y,app.classes z
        where x.id='{q}' and y.id='{opening}' and z.id='{l}'""")=="t")
    actor=db(f"select actor_id from private.pending_commands where id='{q}'")
    for name,lock in [
        ("키",f"""select pg_advisory_xact_lock(72002,('x'||left(encode(sha256(convert_to(
             'member|{actor}|cancel_booking|{key}','UTF8')),'hex'),8))::bit(32)::int)"""),
        ("회원",f"select id from app.members where id='{actor}' for no key update")]:
        hold=pool.submit(db,f"begin; {lock}; select pg_advisory_xact_lock(75071,11); select pg_sleep(3.8); rollback;")
        common.wait("select exists(select from pg_locks where classid=75071 and objid=11 and granted)")
        result=execute(0,q)
        check("선두 유지 "+name,(result.get("data") or {}).get("state")=="PENDING" or
              (result.get("error") or {}).get("code")=="TEMPORARILY_UNAVAILABLE",(result.get("error") or {}).get("code"))
        check("후행 차단 "+name,execute(0,opening)["data"]["state"]=="PENDING")
        hold.result()
    common.finish(q)
    check("오픈 전 t",execute(0,opening)["error"]["code"]=="NOT_OPEN")
    common.finish(expiry)
    check("T21 승격 한 번",db(f"""select count(*)=1 and bool_and(confirmed_at<cancel_closes_at)
        from app.bookings b join app.classes l on l.id=b.class_id join app.pass_ledger g on g.booking_id=b.id
        where b.id='{b}' and b.status='confirmed' and g.kind='debit'""")=="t")
    # 한 칸 호출 풀에서 DB 진입 전에 대기한 취소
    db("""begin; grant gym_deploy to postgres with inherit false,set true; set local role gym_deploy;
      drop trigger gt10 on private.pending_commands; drop function private.gt10_pause(); reset role;
      grant gym_deploy to postgres with inherit false,set false; commit;""")
    db(f"update app.classes set cancel_closes_at=clock_timestamp()+interval '1 second' where id='{l}'")
    with concurrent.futures.ThreadPoolExecutor(1) as single:
        first=single.submit(db,"select pg_sleep(2)")
        common.wait("select exists(select from pg_stat_activity where wait_event='PgSleep')")
        check("T30 호출 전",db(f"select clock_timestamp()<cancel_closes_at from app.classes where id='{l}'")=="t")
        late=single.submit(submit,1,"cancel_booking",booking_id=b)
        first.result()
        after=late.result()
    check("T30 진입 후",db(f"""select received_at>=cancel_closes_at from private.pending_commands q,app.classes l
          where q.id='{after}' and l.id='{l}'""")=="t" and execute(1,after)["error"]["code"]=="CANCEL_CLOSED")
    print("순서",common.count-start)

if __name__=="__main__":
    import sys
    for scenario in [sequential,race,last_use,order]:
        if len(sys.argv)==1 or scenario.__name__ in sys.argv[1:]:
            run_local(scenario)
