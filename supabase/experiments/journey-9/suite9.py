"""작업 8의 두 승인까지 재사용하고 동일 거래에서 45와 실제 조회를 검사한다."""
import sys
from pathlib import Path
here = Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/"journey-8"))
from suite import suite, session, db

def script(cloud=False):
    prefix = suite(cloud).split("set local role gym_deploy;\ngrant insert on app.passes,")[0]
    assert "outbox3" in prefix and "rollback;" not in prefix
    lines=[prefix,r"""
grant gym_pass_read,gym_history_read,gym_pass_admin,gym_past_pass,gym_notify to postgres with inherit false,set true;
set local role gym_deploy;
grant insert,update on app.classes,app.bookings,app.pass_holds,app.pass_ledger,app.passes to postgres;
grant trigger on app.pass_ledger,app.pass_class_types to postgres;
grant execute on function core.refresh_exhaustion(uuid,timestamptz),
  core.apply_ledger(text,uuid,text,uuid,uuid,text,text,app.passes,app.passes) to postgres;
grant usage on schema core to postgres;
reset role;
select id ma from app.center_members where center_id=:'C' and member_id=:'N1' \gset
select id mb from app.center_members where center_id=:'C' and member_id=:'N3' \gset
select id l,class_type_id k from app.classes where center_id=:'C' order by starts_at limit 1 \gset
select id k2 from app.class_types where center_id=:'C' and id<>:'k' \gset
select id teacher from app.center_admins where center_id=:'C' and revoked_at is null \gset
select gen_random_uuid() overlap_id,gen_random_uuid() touch_id,gen_random_uuid() opposite_id \gset
update app.classes set capacity=1 where id=:'l';
insert into app.classes(id,center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,
  wait_capacity,opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
select v.i,center_id,class_type_id,v.label,description,instructor_name,starts_at+off,ends_at+off,1,
  wait_capacity,opens_at+off,starts_at+off-interval '3 hours',starts_at+off-interval '1 hour',remind_at+off,true
from app.classes cross join (values (:'overlap_id'::uuid,'겹침',interval '30 min'),
  (:'touch_id'::uuid,'맞닿음',interval '1 hour'),(:'opposite_id'::uuid,'마감 역전',interval '2 hours')) v(i,label,off)
where id=:'l';
select pg_temp.expect('window', (select count(*)=5 and bool_and(opens_at<now() and
  least(cancel_closes_at,booking_closes_at)>now() and wait_capacity>0) from app.classes where center_id=:'C'));
select pg_temp.expect('rls',(select count(*)=9 and bool_and(relrowsecurity and relforcerowsecurity) from pg_class
 where relnamespace='app'::regnamespace and relname in ('classes','passes','pass_class_types','pass_holds',
 'bookings','pass_ledger','notifications','push_outbox','center_members')));
set local role gym_command_exec;
select pg_temp.expect('issue-registry',(select private.command_function_ok(handler,'handler') and
 private.command_function_ok(normalizer,'normalizer') and result_key='pass_id' from private.command_operations where operation='issue_pass'));
reset role;
"""]
    add=lines.append
    def test(tag,expr):
        add(f"select pg_temp.expect('j9-{tag}',({expr}));")
    def capture(expr,name):
        add(f"select {expr} as {name} \\gset")
    def submit(call):
        add(session("A"))
        capture(call+"#>>'{data,command_id}'","q9")
        add("reset role;\nselect pg_temp.gtj7_settle(:'q9') \\g /dev/null")
    x7="pg_temp.gtj7_x7(:'UA',:'SA',:'q9')"
    issue="api.issue_pass(:'C',:'ma','매트','count',:'d'::date-1,:'d'::date+60,3,1,5,2,array[:'k'::uuid],:'r9')"
    capture("gen_random_uuid()","r9")
    add(session("1"))
    test("member-denied",issue+"#>>'{error,code}'='ACCESS_DENIED'")
    test("empty","api.list_passes(:'C')->'data' = '{\"passes\":[],\"manageable_holds\":[]}'")
    add(session("A"))
    for i,(a,b) in enumerate([("3,1","-1,1"),("3,1","null,1"),("3,1","3,-1"),("5,2","-1,2"),("5,2","5,-1"),
        ("'count'","'unlimited'"),("'count'","'unknown'"),("+60","-2"),(":'k'::uuid","null::uuid"),
        (":'k'::uuid",":'k'::uuid,:'k'::uuid"),("array[:'k'::uuid]","array[]::uuid[]"),("'매트'","'  '")]):
        test("invalid"+str(i),issue.replace(a,b)+"#>>'{error,code}'='INVALID_INPUT'")
    add("reset role;")
    for v in ("ma","k"):
        submit(issue.replace(":'"+v+"'","'"+("00000000-0000-4000-8000-000000000000")+"'").replace(":'r9'","gen_random_uuid()"))
        test("absent-"+v,x7+"#>>'{error,code}'='ACCESS_DENIED'")
        submit(issue.replace(":'"+v+"'",":'M4'" if v=="ma" else ":'K1'").replace(":'r9'","gen_random_uuid()"))
        test("cross-"+v,x7+"#>>'{error,code}'='ACCESS_DENIED'")
    submit(issue)
    capture("(select arguments from private.pending_commands where id=:'q9')","input9")
    x8="pg_temp.gtj7_x8(:'UA',:'SA','issue_pass',:'r9',:'C',:'input9'::jsonb)"
    test("pending",x8+"#>>'{data,state}'='PENDING'")
    add("""savepoint lost9;
set local role gym_op_admin;
select private.revoke_admin(:'C',:'teacher');
reset role;""")
    test("revoked",x7+"#>>'{error,code}'='ACCESS_DENIED'")
    add("set local role gym_op_admin; select private.grant_admin(:'C',:'UA',gen_random_uuid()); reset role;")
    test("regrant",x7+"#>>'{error,code}'='ACCESS_DENIED'")
    test("regrant-unknown",x8+"#>>'{data,state}'='UNKNOWN'")
    add("set local role gym_op_drain; select private.drain_next(); reset role;")
    test("discard","not exists(select from private.pending_commands where id=:'q9') and not exists(select from app.passes where center_id=:'C')")
    add("rollback to lost9;")
    for table in ("pass_class_types","pass_ledger","notifications","push_outbox"):
        add(f"""savepoint broken;
create trigger broken before insert on app.{table} for each row execute function pg_temp.stop_write();
\\set ON_ERROR_STOP off
select {x7};
\\set failure :SQLSTATE
\\set ON_ERROR_STOP on
rollback to broken; release broken;""")
        test("failure-"+table,""" :'failure'='GT599' and exists(select from private.pending_commands where id=:'q9')
          and not exists(select from app.passes where center_id=:'C') and not exists(select from app.command_results where request_id=:'r9')
          and not exists(select from app.notifications where kind='pass_issued')""")
    add("-- probe-issue")
    capture(x7+"#>>'{data,result,pass_id}'","pa")
    test("recovered",x8+"#>>'{data,result,pass_id}'=:'pa'")
    submit(issue)
    test("duplicate",x7+"#>>'{data,result,pass_id}'=:'pa'")
    submit(issue.replace("3,1","4,1"))
    test("conflict",x7+"#>>'{error,code}'='REQUEST_CONFLICT'")
    issue2=issue.replace(":'r9'","gen_random_uuid()")
    submit(issue2.replace(":'ma'",":'mb'").replace("3,1","1,0"))
    capture(x7+"#>>'{data,result,pass_id}'","pb")
    test("single","(select count(*)=2 from app.passes where center_id=:'C') and (select count(*)=2 from app.pass_ledger where center_id=:'C')")
    for who,m,p,uses,cancels,count in [("1","ma","pa",3,1,2),("3","mb","pb",1,0,1)]:
        test("ledger"+who,f"""(select count(*)=1 from app.pass_ledger g join app.passes p on p.id=g.pass_id
          where p.id=:'{p}' and p.issued_by=:'teacher' and p.center_member_id=:'{m}' and g.entry_no=1 and g.kind='issue'
          and (g.total_delta,g.uses_delta,g.cancels_delta,g.hold_days_delta,g.holds_delta)=({uses},{uses},{cancels},5,2)
          and p.remaining_uses={uses} and p.exhausted_on is null)""")
        test("notify"+who,f"""(select count(*)={count} and count(distinct o.device_id)={count} from app.notifications f
          join app.pass_ledger g on f.event_key='pass_issued:'||g.id and f.pass_id=g.pass_id
          join app.push_outbox o on o.notification_id=f.id where f.member_id=:'N{who}' and f.pass_id=:'{p}'
          and f.body='매트가 등록됐어요. 횟수권 {uses}회 ('||(:'d'::date-1)||' ~ '||(:'d'::date+60)||')' and o.status='pending')""")
        add(session("A"))
        capture(f"api.get_center_member(:'C',:'{m}')->'data'","detail")
        test("x5-"+who,f":'detail'::jsonb#>>'{{passes,0,pass_id}}'=:'{p}' and :'detail'::jsonb->>'today'=(:'d'::date-1)::text")
        add(session(who))
        capture("api.list_passes(:'C')->'data'->'passes'->0","pass")
        test("17-"+who,"(:'pass'::jsonb-'status')=(:'detail'::jsonb#>'{passes,0}')-'revoked_at' and :'pass'::jsonb->>'status'='active'")
        test("18-"+who,f"api.get_pass_history(:'{p}')->'data'='[]'")
        capture("api.list_classes(:'C',:'d')#>'{data,0}'","card")
        capture("api.get_class_options(:'l')->'data'","opt")
        test("14-"+who,f""":'opt'::jsonb @> :'card'::jsonb and :'card'::jsonb->>'action'='book'
          and :'opt'::jsonb->>'selected_pass_id'=:'{p}' and :'card'::jsonb#>>'{{choices,0,after_booking}}'='{uses-1}'
          and :'card'::jsonb->>'capacity'='1' and :'opt'::jsonb->>'cancel_closed'='false'""")
        test("16-"+who,"api.list_my_bookings(:'C',:'d','9999-12-31')->'data'='[]'")
        add("reset role;")
    add(session("1"))
    for i,call in enumerate(["api.get_pass_history(:'pb')","api.get_pass_history(:'P4')","api.get_class_options(:'L1')",
            "api.list_passes(:'C2')","api.list_my_bookings(:'C2',:'d','9999-12-31')","api.get_center_member(:'C',:'ma')"]):
        test("deny"+str(i),call+"#>>'{error,code}'='ACCESS_DENIED'")
    test("range","api.list_my_bookings(:'C',:'d',:'d')#>>'{error,code}'='INVALID_INPUT'")
    add(session("A"))
    test("admin-cross","api.get_center_member(:'C',:'M4')#>>'{error,code}'='ACCESS_DENIED'")
    add("reset role;")
    for i,(m,p) in enumerate([("ma","pb"),("ma","P4")]):
        add(f"""savepoint wrong;
\\set ON_ERROR_STOP off
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
  values(:'C',:'{m}',:'l',:'{p}','confirmed',now(),'member');
\\set bad :SQLSTATE
\\set ON_ERROR_STOP on
rollback to wrong;""")
        test("wrong-fk"+str(i),":'bad'='23503'")
    add(r"""savepoint states;
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
values(:'C',:'mb',:'l',:'pb','confirmed',now(),'member') returning id b9 \gset
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at)
values(:'C',:'ma',:'l',:'pa','waiting',1,now());
create function pg_temp.ledger(pid uuid,bid uuid,op text) returns void language plpgsql as $$
declare p app.passes; a app.passes;
begin
 select * into strict p from app.passes where id=pid;
 a:=p;
 a.remaining_uses:=p.remaining_uses+case when op='debit' then -1 else 1 end;
 a.exhausted_on:=null;
 if op='adjust' then a.total_uses:=p.total_uses+1; end if;
 perform core.apply_ledger('admin',p.issued_by,op,bid,null,op,case when op='adjust' then '비공개' end,p,a);
end $$;
select pg_temp.ledger(:'pb',:'b9','debit');
select starts_at at9 from app.classes where id=:'l' \gset
""")
    for i,(shift,expected) in enumerate([("-interval '1 microsecond'","is null"),("","=:'d'::date"),("+interval '1 microsecond'","=:'d'::date")]):
        test("boundary"+str(i),f"core.refresh_exhaustion(:'pb',:'at9'::timestamptz{shift}) {expected}")
    add("update app.passes set exhausted_on=null where id=:'pb';")
    add(session("3"))
    test("future","api.list_passes(:'C')#>>'{data,passes,0,status}'='active'")
    test("confirmed","api.get_class_options(:'l')->'data' @> jsonb_build_object('choices','[]'::jsonb,'cancel_block','CANCEL_LIMIT_EXCEEDED','selected_pass_id',:'pb')")
    test("clash","api.get_class_options(:'overlap_id')#>>'{data,action}'='conflict' and api.get_class_options(:'touch_id')#>'{data,conflict_titles}'='[]'")
    test("schedule","api.list_my_bookings(:'C',:'d','9999-12-31')#>>'{data,0,period}'='upcoming'")
    test("exclusive","api.list_my_bookings(:'C',:'d'::date-1,:'d')->'data'='[]'")
    add(session("1"))
    test("waiting","""api.get_class_options(:'l')->'data' @> jsonb_build_object('choices','[]'::jsonb,
      'selected_pass_id',:'pa','waiting_pass','{"remaining_uses":3,"after_booking":2,"cancels_left":1}'::jsonb,
      'mine','{"status":"waiting","rank":1}'::jsonb)""")
    test("only-own","jsonb_array_length(api.list_my_bookings(:'C',:'d','9999-12-31')->'data')=1")
    add("""reset role;
savepoint hidden;
update app.passes set remaining_uses=0,exhausted_on=:'d'::date-31 where id=:'pa';
insert into app.pass_holds(center_id,pass_id,starts_on,requested_end,effective_end)
values(:'C',:'pa',:'d'::date+3,:'d'::date+4,:'d'::date+4);""")
    add(session("1"))
    test("hidden","api.list_passes(:'C')#>'{data,passes}'='[]' and api.list_passes(:'C')#>>'{data,manageable_holds,0,pass_id}'=:'pa'")
    test("hidden-wait","api.get_class_options(:'l')#>'{data,waiting_pass}' @> '{\"remaining_uses\":0,\"after_booking\":null}'")
    add("""reset role; rollback to hidden;
savepoint close9;
update app.classes set cancel_closes_at=now() where id=:'l';""")
    add(session("1"))
    test("early-cancel","api.get_class_options(:'l')->'data' @> '{\"mine\":null,\"waiting_count\":0,\"cancel_closed\":true,\"booking_closed\":false}'")
    test("closed-wait","api.list_my_bookings(:'C',:'d','9999-12-31')->'data'='[]'")
    add("""reset role; rollback to close9;
savepoint other9;
update app.classes set booking_closes_at=now(),cancel_closes_at=now()+interval '1 hour' where id=:'l';""")
    add(session("1"))
    test("early-book","api.get_class_options(:'l')->'data' @> '{\"can_rebook\":false,\"cancel_closed\":false,\"booking_closed\":true}'")
    add("""reset role; rollback to other9;
savepoint past9;
update app.classes set starts_at=now()-interval '1 hour',ends_at=now(),booking_closes_at=now()-interval '2 hours',
 cancel_closes_at=now()-interval '3 hours',remind_at=now()-interval '4 hours' where id=:'l';""")
    add(session("3"))
    add("reset role; set local role gym_class_read;")
    test("negative-only","(select count(*)=1 and bool_and(kind='debit' and uses_delta=-1) from app.pass_ledger where pass_id=:'pb')")
    add(session("3"))
    test("delayed","api.list_passes(:'C')#>>'{data,passes,0,status}'='exhausted'")
    test("past","api.list_my_bookings(:'C',:'d'::date-2,:'d')#>>'{data,0,period}'='past'")
    add("reset role; update app.passes set revoked_at=now() where id=:'pb';")
    add(session("3"))
    test("past-name","api.get_class_options(:'l')->'data' @> '{\"selected_pass_id\":null,\"used_pass_name\":\"매트\",\"waiting_pass\":null}'")
    test("revoked-pass","api.get_pass_history(:'pb')#>>'{error,code}'='ACCESS_DENIED' and api.list_passes(:'C')#>'{data,passes}'='[]'")
    add(session("A"))
    test("revoked-x5","api.get_center_member(:'C',:'mb')#>>'{data,passes,0,revoked_at}' is not null")
    add("""reset role; rollback to past9;
savepoint far9;
update app.classes set starts_at='9999-12-30 23:59+09',ends_at='9999-12-31 00:59+09',
 cancel_closes_at='9999-12-30 22:59+09' where id=:'l';""")
    for who in ("1","3"):
        add(session(who))
        test("far"+who,"api.list_my_bookings(:'C',:'d','9999-12-31')#>>'{data,0,starts_at}'='9999-12-30T14:59:00.000000Z'")
    add("""reset role; rollback to far9;
update app.bookings set status='cancelled',closed_at=now(),close_reason='admin_cancel' where id=:'b9';
select core.refresh_exhaustion(:'pb',now());""")
    test("depleted","(select exhausted_on=:'d'::date-1 from app.passes where id=:'pb')")
    add("select pg_temp.ledger(:'pb',:'b9','refund');")
    test("refund","(select exhausted_on is null and remaining_uses=1 from app.passes where id=:'pb')")
    add("select pg_temp.ledger(:'pb',null,'adjust');")
    add("-- probe-history")
    add(session("3"))
    capture("api.get_pass_history(:'pb')->'data'","entries")
    test("entries",""":'entries'::jsonb=api.list_passes(:'C')#>'{data,passes,0,history}'
      and :'entries'::jsonb#>>'{0,kind}'='adjust' and :'entries'::jsonb#>'{0,lesson}'='null'
      and :'entries'::jsonb#>>'{1,kind}'='refund' and :'entries'::jsonb#>>'{2,kind}'='debit'
      and :'entries'::jsonb#>>'{2,lesson,title}'='기초 매트' and :'entries' not like '%비공개%'""")
    test("no-cancelled","api.list_my_bookings(:'C',:'d','9999-12-31')->'data'='[]'")
    add(session("A"))
    test("x5-history","api.get_center_member(:'C',:'mb')#>'{data,passes,0,history}'=:'entries'::jsonb and api.get_center_member(:'C',:'mb')#>>'{data,bookings,0,status}'='cancelled'")
    add("reset role; update app.classes set is_visible=false where id=:'l';")
    add(session("3"))
    test("private-lesson","api.get_pass_history(:'pb')#>'{data,1,lesson}'='null' and api.get_class_options(:'l')#>>'{error,code}'='ACCESS_DENIED'")
    add("reset role; rollback to states;")
    add("savepoint edge9;")
    submit(issue2.replace(":'d'::date+60","date '9999-12-31'"))
    capture(x7+"#>>'{data,result,pass_id}'","edgepass")
    test("date-limit","(select ends_on='9999-12-31'::date from app.passes where id=:'edgepass')")
    add("rollback to edge9;")
    submit(issue2.replace("3,1","0,null"))
    add("-- probe-zero")
    capture(x7+"#>>'{data,result,pass_id}'","pz")
    test("zero","(select exhausted_on=:'d'::date-1 and remaining_uses=0 from app.passes where id=:'pz')")
    capture("gen_random_uuid()","ru")
    unlimited=issue.replace(":'r9'",":'ru'").replace("3,1","null,null").replace("'count'","'unlimited'").replace(":'k'::uuid",":'k2'::uuid,:'k'::uuid")
    submit(unlimited)
    capture(x7+"#>>'{data,result,pass_id}'","pu")
    submit(unlimited.replace(":'k2'::uuid,:'k'::uuid",":'k'::uuid,:'k2'::uuid"))
    test("sorted-replay",x7+"#>>'{data,result,pass_id}'=:'pu'")
    test("null-x8","""pg_temp.gtj7_x8(:'UA',:'SA','issue_pass',:'ru',:'C',jsonb_build_object(
        'center_member_id',:'ma','name','매트','kind','unlimited','starts_on',:'d'::date-1,
        'ends_on',:'d'::date+60,'hold_days_limit',5,'hold_count_limit',2,'class_type_ids',array[:'k',:'k2']))
        #>>'{data,result,pass_id}'=:'pu'""")
    test("unlimited-ledger","""(select (total_delta,uses_delta,cancels_delta,hold_days_delta,holds_delta)=(0,0,0,5,2)
        from app.pass_ledger where pass_id=:'pu') and (select body like '%기간권 무제한%' from app.notifications where pass_id=:'pu')""")
    test("unlimited","(select total_uses is null and remaining_uses is null and exhausted_on is null from app.passes where id=:'pu') and (select count(*)=2 from app.pass_class_types where pass_id=:'pu')")
    add(session("1"))
    test("zero-choice","api.get_class_options(:'l')#>'{data,choices}' @> '[{\"reasons\":[\"PASS_EXHAUSTED\"]}]'")
    add("reset role; set local role gym_class_read;")
    test("no-issue-read","not exists(select from app.pass_ledger where pass_id=:'pz')")
    add(session("1"))
    test("zero-status","api.list_passes(:'C')#>'{data,passes}' @> '[{\"status\":\"exhausted\"},{\"kind\":\"unlimited\",\"remaining_uses\":null,\"cancel_limit\":null}]'")
    add("reset role;")
    for who,m,p,other,op,expect in [
        ("3","mb","pb","ma","pa",'{"kind":"count","remaining_uses":1,"cancels_left":0,"after_booking":0}'),
        ("1","ma","pu","mb","pb",'{"kind":"unlimited","remaining_uses":null,"cancels_left":null,"after_booking":null}')]:
        add(f"""reset role; savepoint wait9;
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
values(:'C',:'{other}',:'l',:'{op}','confirmed',now(),'member');
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at)
values(:'C',:'{m}',:'l',:'{p}','waiting',1,now());""")
        add(session(who))
        test("wait-values-"+who,f"api.get_class_options(:'l')#>'{{data,waiting_pass}}' @> '{expect}'")
        add("reset role; rollback to wait9;")
    add("""set local role gym_deploy;
grant insert on app.notification_preferences to postgres;
grant update(push_enabled) on app.members to postgres;
reset role;
savepoint off9;
insert into app.notification_preferences(member_id,kind,enabled) values(:'N1','pass_issued',false);""")
    for pref in ("kind","all"):
        if pref=="all":
            add("rollback to off9; update app.members set push_enabled=false where id=:'N1';")
        submit(issue2)
        capture(x7+"#>>'{data,result,pass_id}'","offpass")
        test(pref+"-off","""(select count(*)=1 and count(o.id)=0 from app.notifications f
            left join app.push_outbox o on o.notification_id=f.id where f.pass_id=:'offpass')""")
    add("""rollback to off9;
savepoint finished;
insert into app.center_members(center_id,status,approved_at,withdrawn_at)
values(:'C','withdrawn',now()-interval '3 days',now()-interval '1 day') returning id old9 \\gset
insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
select :'C',:'old9','종료'||i,:'P_2','1999-02-02','male',now(),'withdrawal',i from generate_series(1,2) i;""")
    add(session("A"))
    test("snapshot","api.get_center_member(:'C',:'old9')#>>'{data,name}'='종료2'")
    submit(issue2.replace(":'ma'",":'old9'"))
    test("inactive",x7+"#>>'{error,code}'='ACCESS_DENIED'")
    add("""rollback to finished;
savepoint hold9;
insert into app.pass_holds(center_id,pass_id,starts_on,requested_end,effective_end)
values(:'C',:'pa',:'d'::date-1,:'d'::date+1,:'d'::date+1);""")
    add(session("1"))
    test("hold","api.list_passes(:'C')#>'{data,passes}' @> '[{\"status\":\"on_hold\"}]' and api.get_class_options(:'l')#>'{data,choices}' @> '[{\"reasons\":[\"PASS_ON_HOLD\"]}]'")
    add("""reset role; rollback to hold9;
update app.passes set starts_on=:'d'::date-60,ends_on=:'d'::date-31 where id=:'pa';
update app.passes set exhausted_on=:'d'::date-30 where id=:'pz';""")
    add(session("1"))
    test("day29","jsonb_array_length(api.list_passes(:'C')#>'{data,passes}')=3")
    add("""reset role;
update app.passes set ends_on=:'d'::date-32 where id=:'pa';
update app.passes set exhausted_on=:'d'::date-31 where id=:'pz';""")
    add(session("1"))
    test("day30","jsonb_array_length(api.list_passes(:'C')#>'{data,passes}')=1 and jsonb_array_length(api.get_class_options(:'l')#>'{data,choices}')=1")
    add("reset role;")
    add("""savepoint logout9;
delete from auth.sessions where id=:'S1B';""")
    add(session("1B"))
    for i,call in enumerate(["api.list_classes(:'C',:'d')","api.get_class_options(:'l')","api.list_passes(:'C')",
                            "api.get_pass_history(:'pa')","api.list_my_bookings(:'C',:'d','9999-12-31')"]):
        test("ended-"+str(i),call+"#>>'{error,code}'='SESSION_INVALID'")
    submit(issue2)
    capture(x7+"#>>'{data,result,pass_id}'","live")
    test("one-live","""(select count(*)=1 and bool_and(v.session_id=:'S1') from app.notifications f
      join app.push_outbox o on o.notification_id=f.id join app.push_devices v on v.id=o.device_id where f.pass_id=:'live')""")
    add("delete from auth.sessions where id=:'SA';")
    add(session("A"))
    test("admin-ended","api.get_center_member(:'C',:'ma')#>>'{error,code}'='SESSION_INVALID'")
    test("issue-ended",issue2+"#>>'{error,code}'='SESSION_INVALID'")
    add("reset role; rollback to logout9;")
    test("surface","""(select count(*)=6 and bool_and(not p.prosecdef and p.proconfig @> array['search_path=""']
        and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute')
        and has_function_privilege('authenticated',p.oid,'execute')) from pg_proc p where pronamespace='api'::regnamespace
        and proname in ('issue_pass','get_class_options','list_my_bookings','list_passes','get_pass_history','get_center_member'))""")
    add("rollback;\n\\echo ROLLED_BACK")
    return "\n".join(lines)+"\n"

if __name__=="__main__":
    Path(sys.argv[1]).write_bytes(script("--cloud" in sys.argv).encode())
