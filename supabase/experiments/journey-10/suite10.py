"""실제 접수와 X7을 사용한다. 모든 시험 행과 권한은 끝에서 롤백한다."""
import sys
from pathlib import Path
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'journey-9'))
from suite9 import script as prepare,session,db

def script(cloud=False):
    prefix=prepare(cloud).split("select pg_temp.expect('j9-single'")[0]
    assert 'as pb ' in prefix and 'ROLLED_BACK' not in prefix
    lines=[prefix,r"""
grant gym_op_center_jobs,gym_command_accept to postgres with inherit false,set true;
set local role gym_deploy;
grant update on app.center_members to postgres;
grant insert on app.class_types to postgres;
grant trigger on app.booking_events to postgres;
reset role;
"""]
    add=lines.append
    def test(tag,sql):
        add(f"select pg_temp.expect('j10-{tag}',({sql}));")
    def get(expr,key):
        add(f"select {expr} as {key} \\gset")
    def submit(who,op,args,r="gen_random_uuid()"):
        add(session(who))
        get(f"api.{op}({args},{r})","reply")
        add("reset role;")
        test("accepted",":'reply'::jsonb#>>'{data,state}'='ACCEPTED'")
        get(":'reply'::jsonb#>>'{data,command_id}'","q")
        add("select pg_temp.gtj7_settle(:'q') \\g /dev/null")
    def execute(who,key=None,error=None):
        get(f"pg_temp.gtj7_x7(:'U{who}',:'S{who}',:'q')","done")
        if error:
            test(error,f":'done'::jsonb#>>'{{error,code}}'='{error}'")
        else:
            test("done",":'done'::jsonb#>>'{data,state}'='DONE'")
            if key:
                get(":'done'::jsonb#>>'{data,result,booking_id}'",key)
    def run(who,op,args,key=None,error=None,r="gen_random_uuid()"):
        submit(who,op,args,r)
        execute(who,key,error)
    book="book_class"
    wait="join_waitlist"
    cancel="cancel_booking"
    leave="cancel_wait"
    a=":'l',:'pa'"
    b=":'l',:'pb'"
    add("savepoint fresh;")
    run("1",book,a,"ba")
    run("3",wait,b,"bb")
    test("wait","select remaining_uses=1 from app.passes where id=:'pb'")
    get("gen_random_uuid()","rc")
    submit("1",cancel,":'ba'",":'rc'")
    add(r"""savepoint broken10;
create function pg_temp.stop_promote() returns trigger language plpgsql as $$
begin if new.kind='promoted' then raise exception 'injected' using errcode='GT599'; end if; return new; end $$;
create trigger broken before insert on app.notifications for each row execute function pg_temp.stop_promote();
\set ON_ERROR_STOP off
select pg_temp.gtj7_x7(:'U1',:'S1',:'q');
\set failed :SQLSTATE
\set ON_ERROR_STOP on
rollback to broken10;""")
    test("T20",""" :'failed'='GT599' and exists(select from private.pending_commands where id=:'q')
        and not exists(select from app.command_results where request_id=:'rc')
        and (select status='confirmed' from app.bookings where id=:'ba')
        and (select status='waiting' from app.bookings where id=:'bb')
        and (select count(*)=3 from app.pass_ledger where center_id=:'C')
        and not exists(select from app.notifications where class_id=:'l' and kind<>'booked')""")
    execute("1")
    test("refund","select remaining_uses=3 and cancels_left=0 from app.passes where id=:'pa'")
    test("promote","select status='confirmed' and confirmed_via='automatic' from app.bookings where id=:'bb'")
    test("zero","select remaining_uses=0 and exhausted_on is null from app.passes where id=:'pb'")
    run("3",leave,":'bb'",error="STATE_CHANGED")
    run("1",cancel,":'ba'",r=":'rc'")
    test("once","""select count(*)=5 and count(distinct f.id)=3 and count(distinct kind)=3 and count(distinct (f.id,o.device_id))=5 and bool_and(o.status='pending')
        from app.notifications f join app.push_outbox o on o.notification_id=f.id where f.class_id=:'l'""")

    test("T19","pg_temp.gtj7_x8(:'U1',:'S1','cancel_booking',:'rc',:'C',jsonb_build_object('booking_id',:'ba'))#>>'{data,result,booking_id}'=:'ba'")
    run("3",cancel,":'bb'",error="CANCEL_LIMIT_EXCEEDED")
    run("3",book,":'touch_id',:'pb'",error="PASS_EXHAUSTED")
    # S2가 마지막 확정 전후에 실행되는 두 경우.
    def refresh():
        add("set local role gym_op_center_jobs;")
        test("centers","exists(select from private.refresh_exhausted_passes_centers() s where s=:'C')")
        get("private.refresh_exhausted_passes(:'C')->>'command_id'","s2")
        add("reset role; select pg_temp.gtj7_settle(:'s2') \\g /dev/null")
        add("set local role gym_op_drain;")
        test("S2","private.drain_next()->>'state'='DONE'")
        add("reset role;")
    refresh()
    test("future-zero","select exhausted_on is null from app.passes where id=:'pb'")
    add("""update app.classes set starts_at=now(),ends_at=now()+interval '1 hour',opens_at=now()-interval '1 day',
        booking_closes_at=now(),cancel_closes_at=now(),remind_at=now()-interval '1 hour' where id=:'l';""")
    refresh()
    test("started-zero","select exhausted_on=(now() at time zone 'Asia/Seoul')::date from app.passes where id=:'pb'")
    add("set local role gym_op_center_jobs;")
    test("S2-none","private.refresh_exhausted_passes(:'C')->>'state'='NONE'")
    add("reset role; rollback to fresh;")
    add(session("9"))
    test("T01","api.book_class(:'l',:'pa',gen_random_uuid())->>'ok'='false'")
    add(session("1"))
    test("cross-class","api.book_class(:'L1',:'pa',gen_random_uuid())#>>'{error,code}'='ACCESS_DENIED'")
    test("null","api.book_class(null,:'pa',gen_random_uuid())#>>'{error,code}'='INVALID_INPUT'")
    add("reset role;")
    run("1",book,b,error="ACCESS_DENIED")
    run("1",book,":'l',:'P4'",error="ACCESS_DENIED")
    run("3",wait,b,error="STATE_CHANGED")
    submit("1",book,a)
    add("update app.center_members set status='disconnected',sort_order=null,disconnected_at=now() where id=:'ma';")
    add("set local role gym_op_drain; select private.drain_next(); reset role;")
    test("revoked","not exists(select from private.pending_commands where id=:'q') and not exists(select from app.bookings where center_id=:'C')")
    add("rollback to fresh;")
    run("1",book,a,"ba")
    add(session("3"))
    test("other","api.cancel_booking(:'ba',gen_random_uuid())#>>'{error,code}'='ACCESS_DENIED'")
    add("reset role;")
    run("1",book,a,error="STATE_CHANGED")
    run("1",book,":'overlap_id',:'pa'",error="TIME_CONFLICT")
    run("1",wait,":'overlap_id',:'pa'",error="TIME_CONFLICT")
    run("1",book,":'touch_id',:'pa'")
    run("3",book,b,error="CLASS_FULL")
    run("3",wait,b,"bb")
    run("3",leave,":'bb'")
    run("3",wait,b,"bc")
    test("new-id","select id<>:'bb' and wait_no=2 from app.bookings where id=:'bc'")
    run("3",leave,":'bb'",error="STATE_CHANGED")
    test("no-effect","not exists(select from app.pass_ledger where booking_id in (:'bc',:'bb')) and not exists(select from app.notifications where member_id=:'N3' and class_id=:'l')")
    run("3",book,":'touch_id',:'pb'",error="CLASS_FULL")
    run("3",book,":'opposite_id',:'pb'")
    run("1",cancel,":'ba'")
    test("ineligible","select status='expired' and close_reason='ineligible' from app.bookings where id=:'bc'")
    test("ended","select count(*)=1 from app.notifications where class_id=:'l' and member_id=:'N3' and kind='wait_ended' and title='대기 종료'")
    add("rollback to fresh;")
    for hm in ["00:00","00:37"]:
        add(f"""update app.classes set title=repeat('긴',70),starts_at=(:'d'||' {hm}+09')::timestamptz,
          ends_at=(:'d'||' {hm}+09')::timestamptz+interval '1 hour',booking_closes_at=(:'d'||' {hm}+09')::timestamptz,
          cancel_closes_at=(:'d'||' {hm}+09')::timestamptz,remind_at=(:'d'||' {hm}+09')::timestamptz-interval '1 hour'
          where id=:'l';""")
        run("1",book,a,"ba")
        run("3",wait,b,"bb")
        add("savepoint ineligible10;")
        run("3",book,":'touch_id',:'pb'")
        run("1",cancel,":'ba'")
        test("copy-end"+hm,f"""select count(*)=1 and bool_and(member_id=:'N3' and title='대기 종료'
          and class_date=:'d' and length(body)=60 and right(body,1)='…' and body like
          to_char(:'d'::date,'FMMM"월" FMDD"일"')||' ('||
          (array['일','월','화','수','목','금','토'])[extract(dow from :'d'::date)::int+1]||') {hm} 긴%')
          from app.notifications where class_id=:'l' and kind='wait_ended'""")
        add("rollback to ineligible10;")
        add("update app.classes set booking_closes_at=clock_timestamp() where id=:'l';")
        run("1",cancel,":'ba'")
        test("T09","select status='confirmed' and confirmed_via='automatic' from app.bookings where id=:'bb'")
        test("copy"+hm,f"""select count(*)=3 and bool_and(length(body)=60 and right(body,1)='…' and class_date=:'d'
          and body like to_char(:'d'::date,'FMMM"월" FMDD"일"')||' ('||
          (array['일','월','화','수','목','금','토'])[extract(dow from :'d'::date)::int+1]||') {hm} 긴%'
          and title=case kind when 'promoted' then '대기 예약 확정' when 'booked' then '예약 확정' else '예약 취소' end
          and member_id=case when kind='promoted' then :'N3'::uuid else :'N1'::uuid end)
          from app.notifications where class_id=:'l'""")
        add("rollback to fresh;")
    run("1",book,a,"ba")
    run("3",wait,b,"bb")
    submit("1",cancel,":'ba'")
    add("update app.classes set cancel_closes_at=(select received_at from private.pending_commands where id=:'q') where id=:'l';")
    execute("1",error="CANCEL_CLOSED")
    test("atomic","select status='waiting' from app.bookings where id=:'bb'")
    run("3",wait,b,error="WAITLIST_CLOSED")
    test("still-waiting","select status='waiting' from app.bookings where id=:'bb'")
    add("set local role gym_op_center_jobs;")
    get("private.expire_waits(:'C')->>'command_id'","expiry")
    add("reset role; select pg_temp.gtj7_settle(:'expiry'); set local role gym_op_drain; select private.drain_next(); reset role;")
    test("deadline","select status='expired' and close_reason='deadline' from app.bookings where id=:'bb'")
    add("rollback to fresh;")
    submit("1",book,a)
    add("update app.classes set booking_closes_at=(select received_at from private.pending_commands where id=:'q') where id=:'l';")
    execute("1",error="BOOKING_CLOSED")
    add("rollback to fresh;")
    submit("1",book,a)
    add("update app.classes set opens_at=(select received_at from private.pending_commands where id=:'q') where id=:'l';")
    execute("1","ba")
    test("surface","""select count(*)=4 and bool_and(not prosecdef and has_function_privilege('authenticated',oid,'execute')
        and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))
        from pg_proc where pronamespace='api'::regnamespace and proname in ('book_class','cancel_booking','join_waitlist','cancel_wait')""")

    add("rollback to fresh;")
    # 별도 가입 회원 N2에게 실제 승인과 발급을 거쳐 기간권을 준다.
    submit("2","request_join",":'C',:'T'")
    execute("2")
    get(":'done'::jsonb#>>'{data,result,join_request_id}'","j10")
    add(session("A"))
    get("api.list_link_candidates(:'C',:'j10')#>>'{data,review}'","rv10")
    submit("A","approve_join",":'C',:'j10','new',:'rv10',null,null,true")
    execute("A")
    get("(select id from app.center_members where center_id=:'C' and member_id=:'N2')","mc")
    submit("A","issue_pass",":'C',:'mc','기간','unlimited',:'d',:'d',null,1,0,0,array[:'k'::uuid]")
    execute("A")
    get(":'done'::jsonb#>>'{data,result,pass_id}'","pc")
    add("update app.classes set wait_capacity=2 where id=:'l'; savepoint third;")
    run("1",book,a,"ba")
    run("3",wait,b,"bb")
    run("2",wait,":'l',:'pc'","bc")
    run("3",book,":'touch_id',:'pb'")
    run("1",cancel,":'ba'")
    test("T11","""(select status='expired' and close_reason='ineligible' from app.bookings where id=:'bb')
       and (select status='confirmed' and confirmed_via='automatic' from app.bookings where id=:'bc')
       and not exists(select from app.pass_ledger where booking_id in (:'bb',:'bc'))""")
    get("gen_random_uuid()","r29")
    run("2",cancel,":'bc'",r=":'r29'")
    run("2",book,":'l',:'pc'","bc2")
    run("2",cancel,":'bc'",r=":'r29'")
    test("T29","""(select status='confirmed' and id<>:'bc' from app.bookings where id=:'bc2')
       and (select count(*)=1 and bool_and(kind='cancel_use' and cancels_delta=-1 and uses_delta=0)
            from app.pass_ledger where booking_id=:'bc')
       and (select remaining_uses is null and cancels_left=0 from app.passes where id=:'pc')""")
    add("rollback to third; update app.classes set capacity=2 where id=:'l';")
    run("1",book,a,"ba")
    run("2",book,":'l',:'pc'","bc")
    run("3",wait,b,"bb")
    add("update app.classes set capacity=1 where id=:'l';")
    run("1",cancel,":'ba'")
    test("T13-full","select status='waiting' from app.bookings where id=:'bb'")
    run("2",cancel,":'bc'")
    test("T13-vacant","select status='confirmed' and confirmed_via='automatic' from app.bookings where id=:'bb'")
    add("rollback to fresh;")
    for change,code in [
        ("update app.passes set revoked_at=now() where id=:'pa'","PASS_REVOKED"),
        ("update app.passes set starts_on=:'d'::date+1 where id=:'pa'","PASS_OUT_OF_PERIOD"),
        ("update app.passes set starts_on=:'d'::date-5,ends_on=:'d'::date-3 where id=:'pa'","PASS_EXPIRED"),
        ("update app.classes set class_type_id=:'k2' where id=:'l'","PASS_TYPE_MISMATCH"),
        ("update app.classes set opens_at=now()+interval '1 hour' where id=:'l'","NOT_OPEN"),
        ("update app.classes set cancelled_at=now() where id=:'l'","STATE_CHANGED")]:
        add(change+";")
        run("1",book,a,error=code)
        test("clean-"+code,"not exists(select from app.bookings where center_id=:'C') and (select count(*)=2 from app.pass_ledger where center_id=:'C')")
        add("rollback to fresh;")
    add("set local role gym_command_exec;")
    test("registry","""select count(*)=5 and bool_and(private.command_function_ok(handler,'handler')
      and private.command_function_ok(normalizer,'normalizer')) from private.command_operations
      where operation in ('book_class','join_waitlist','cancel_booking','cancel_wait','refresh_exhausted_passes')""")
    add("reset role;")
    test("deny","""not exists(select from pg_proc p where p.pronamespace in ('private'::regnamespace,'core'::regnamespace)
      and p.proname in ('check_booking','booking_command','close_bookings','booking_effect','promote_waitlist',
        'refresh_exhausted_passes','refresh_exhausted_passes_centers','booking_input','cancel_input')
      and (has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('anon',p.oid,'execute')
        or has_function_privilege('service_role',p.oid,'execute') or not coalesce(p.proconfig @> array['search_path=""'],false)))""")

    add("rollback to fresh;")
    add("insert into app.pass_holds(center_id,pass_id,starts_on,requested_end,effective_end) values(:'C',:'pa',:'d',:'d',:'d');")
    run("1",book,a,error="PASS_ON_HOLD")
    add("rollback to fresh;")
    # 마지막 한도 사용 후에도 새 예약은 허용하고 취소만 거절한다.
    run("1",book,a,"orig")
    run("1",cancel,":'orig'")
    run("1",book,a,"again")
    run("1",cancel,":'again'",error="CANCEL_LIMIT_EXCEEDED")
    add("rollback to fresh;")
    # 취소가 먼저 접수된 경우 S2는 재검사 때 복구된 잔여를 그대로 둔다.
    run("3",book,b,"one")
    add("update app.passes set cancel_limit=null,cancels_left=null where id=:'pb';")
    submit("3",cancel,":'one'")
    add("set local role gym_op_center_jobs;")
    get("private.refresh_exhausted_passes(:'C')->>'command_id'","s2back")
    add("reset role; select pg_temp.gtj7_settle(:'s2back');")
    execute("3")
    add("set local role gym_op_drain;")
    test("S2-late","private.drain_next()->>'state'='DONE'")
    add("reset role;")
    test("S2-refund","select remaining_uses=1 and exhausted_on is null and cancels_left is null from app.passes where id=:'pb'")

    add("rollback to fresh;")
    get("gen_random_uuid()","otherk")
    get("gen_random_uuid()","otherl")
    add("""insert into app.class_types(id,center_id,name) values(:'otherk',:'C1','타 센터');
      insert into app.classes(id,center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,
        wait_capacity,opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
      select :'otherl',:'C1',:'otherk',title,description,instructor_name,starts_at,ends_at,1,
        2,opens_at,booking_closes_at,cancel_closes_at,remind_at,true from app.classes where id=:'l';""")
    submit("A","issue_pass",":'C1',:'M1','교차','count',:'d',:'d',1,1,0,0,array[:'otherk'::uuid]")
    execute("A")
    get(":'done'::jsonb#>>'{data,result,pass_id}'","otherp")
    get("gen_random_uuid()","same")
    run("1",book,a,"orig",r=":'same'")
    run("1",book,":'otherl',:'otherp'",error="REQUEST_CONFLICT",r=":'same'")
    run("1",book,":'otherl',:'otherp'","cross")
    test("T08-centers","select count(distinct center_id)=2 from app.bookings where id in (:'orig',:'cross') and status='confirmed'")
    add("rollback;\n\\echo ROLLED_BACK")
    return "\n".join(lines)+"\n"

if __name__=="__main__":
    Path(sys.argv[1]).write_bytes(script("--cloud" in sys.argv).encode())
