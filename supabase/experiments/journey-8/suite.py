"""로컬 실행과 개발 DB 롤백 시험에서 같은 psql 문장을 사용한다."""
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parents[2]
sys.path.insert(0, str(here.parent / 'journey-7'))
from probe import db, read

def setup(cloud=False):
    checks = read("j7-checks.sql")
    seed = (root / "supabase/seed-centers.sql").read_text(encoding="utf8")
    term = (root / "supabase/seed.sql").read_text(encoding="utf8")
    fixtures = ""
    if cloud:
        fixtures = ("set local role gym_op_terms;\n" +
                    next(s for s in term.splitlines() if "'center_share'" in s) +
                    "\nreset role;\n" + seed[seed.index("set role gym_op_center;"):seed.rindex("grant gym_op_center")])
    return (r"""\set ON_ERROR_STOP on
begin;
set local jit=off;
grant gym_deploy,gym_op_center,gym_op_admin,gym_op_terms,gym_signup,gym_op_drain,
gym_command_exec,gym_link_read,gym_class_read,gym_class_count,gym_inbox_read,gym_actor_check,gym_order_read
to postgres with inherit false,set true;
set local role gym_deploy;
alter sequence private.command_accept_seq restart with 1;
reset role;
""" + read("j7-vars.sql") + read("j7-setup.sql") + fixtures + r"""
\set C '00000000-0000-4000-8000-00000c000001'
\set T '52b48922-f281-4510-9052-34e70f50a4b9'
set local role gym_op_admin;
select private.grant_admin(:'C',:'UA',gen_random_uuid()) \g /dev/null
reset role;
select ((now() at time zone 'Asia/Seoul')::date+1) d \gset
""" + checks[checks.index("create function pg_temp.gtj7_claims"):checks.index("create function pg_temp.gtj7_submit")]
        + checks[checks.index("create function pg_temp.gtj7_x7"):checks.index("create function pg_temp.gtj7_drain")])

def session(who):
    u = who[0]
    return f"""reset role;
select pg_temp.gtj7_claims(:'U{u}',:'S{who}') \\g /dev/null
set local role authenticated;
"""

def suite(cloud=False):
    lines = [setup(cloud), r"""
create function pg_temp.expect(tag text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'failed %',tag; end if;
  raise notice 'OK %',tag;
end $$;
create function pg_temp.stop_write() returns trigger language plpgsql as $$
begin raise exception 'injected' using errcode='GT599'; end $$;
"""]
    add = lines.append
    def test(tag, expr):
        add(f"select pg_temp.expect('{tag}',({expr}));")
    def capture(expr, name):
        add(f"select {expr} as {name} \\gset")
    def run(who, expr, name):
        add(session(who))
        capture(f"({expr})->'data'->>'command_id'",name)
        add(f"reset role;\nselect pg_temp.gtj7_settle(:'{name}') \\g /dev/null")
    def x7(who, name):
        return f"pg_temp.gtj7_x7(:'U{who}',:'S{who}',:'{name}')"
    def inject(table, who, q, expr):
        add(f"""savepoint broken;
create trigger broken before insert on app.{table} for each row execute function pg_temp.stop_write();
\\set ON_ERROR_STOP off
select {x7(who,q)};
\\set failure :SQLSTATE
\\set ON_ERROR_STOP on
rollback to broken;
release broken;""")
        test(table + '-rollback',f":'failure'='GT599' and exists(select from private.pending_commands where id=:'{q}') and {expr}")
    test("RLS","(select count(*)=2 and bool_and(relrowsecurity and relforcerowsecurity) from pg_class where oid in ('app.member_snapshots'::regclass,'app.membership_links'::regclass))")
    add("set local role gym_command_exec;")
    test("registry","(select count(*)=2 and bool_and(private.command_function_ok(handler,'handler') and private.command_function_ok(normalizer,'normalizer')) from private.command_operations where operation in ('request_join','approve_join'))")
    add("""reset role; set local role gym_deploy;
grant insert on app.join_requests,app.center_members,app.member_snapshots to postgres;
grant update(sort_order) on app.center_members to postgres;
grant delete on app.center_consents to postgres;
grant trigger on app.center_consents,app.notifications,app.push_outbox to postgres;
reset role;""")
    test("no-direct","not exists(select from pg_roles r,pg_class t where r.rolname in ('authenticated','anon','service_role') and t.relnamespace='app'::regnamespace and has_any_column_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE'))")
    test("functions","not exists(select from pg_proc p where p.pronamespace in ('api'::regnamespace,'private'::regnamespace,'core'::regnamespace) and p.proname in ('request_join','approve_join','link_review','class_counts','list_classes','list_notifications','list_link_candidates','get_approved_link','max_active_order') and (not coalesce(p.proconfig @> array['search_path=\"\"'],false) or has_function_privilege('anon',p.oid,'execute') or has_function_privilege('service_role',p.oid,'execute') or (p.pronamespace='api'::regnamespace)<>has_function_privilege('authenticated',p.oid,'execute')))")
    add(session("4"))
    test("expired-wait","api.list_classes(:'C2',((now()+interval '1 hour') at time zone 'Asia/Seoul')::date)#>>'{data,0,waiting_count}'='0'")
    add(session("1B"))
    test("device-B","api.register_device('ExpoPushToken[gtj8-device1b]','ios',true,gen_random_uuid())->>'ok'='true'")
    add("reset role;")
    add("""update app.center_members set sort_order=7 where id=:'M1';
insert into app.join_requests(center_id,member_id,status,admin_id,resolved_at)
select :'C',:'N1','rejected',id,now()-interval '1 day' from app.center_admins where center_id=:'C';""")
    apply = "api.request_join(:'C',:'T',:'rid')"
    approve = "api.approve_join(:'C',:'j','new',:'rev',null,null,true,:'ar')"
    for who in ("1","3"):
        add(session(who))
        test("device"+who,f"api.register_device('ExpoPushToken[gtj8-device{who}]','android',true,gen_random_uuid())->>'ok'='true'")
        test("05-"+who,"api.search_centers('새봄')->'data'->0->>'center_id'=:'C'")
        test("13-before"+who,"api.list_classes(:'C',:'d')#>>'{error,code}'='ACCESS_DENIED'")
        test("28-before"+who,"api.list_notifications(null)->'data'='[]'")
        test("28-deny"+who,"api.list_notifications(:'C')#>>'{error,code}'='ACCESS_DENIED'")
        test("admin-deny"+who,"api.list_link_candidates(:'C',gen_random_uuid())#>>'{error,code}'='ACCESS_DENIED'")
        capture("gen_random_uuid()","rid")
        if who=="1":
            run(who,"api.request_join(:'C',gen_random_uuid(),gen_random_uuid())","old")
            test("stale",x7(who,"old")+"#>>'{error,code}'='TERMS_CHANGED'")
            test("old-visible","exists(select from app.join_requests where center_id=:'C' and rejection_card_ended_at is null and status='rejected')")
        run(who,apply,"q")
        lookup=f"pg_temp.gtj7_x8(:'U{who}',:'S{who}','request_join',:'rid',:'C',jsonb_build_object('term_id',:'T'))"
        test("X8-pending"+who,lookup+"#>>'{data,state}'='PENDING'")
        test("other-Q"+who,x7("2","q")+"#>>'{error,code}'='ACCESS_DENIED'")
        if who=="1":
            inject("center_consents",who,"q","not exists(select from app.join_requests where center_id=:'C' and (status='pending' or rejection_card_ended_at is not null))")
        capture(x7(who,"q")+"#>>'{data,result,join_request_id}'","j")
        test("X8-DONE"+who,lookup+"#>>'{data,result,join_request_id}'=:'j'")
        run(who,apply,"dup")
        test("duplicate"+who,x7(who,"dup")+"#>>'{data,result,join_request_id}'=:'j'")
        test("consent"+who,f"(select count(*)=1 from app.center_consents where request_id=:'j' and center_id=:'C' and term_id=:'T' and subject_id=:'N{who}')")
        test("old-ended"+who,"not exists(select from app.join_requests where center_id=:'C' and status='rejected' and rejection_card_ended_at is null)")
        add(session(who))
        test("09-card"+who,"api.list_my_centers()#>>'{data,requests,0,join_request_id}'=:'j'")
        add(session("A"))
        test("X4-before"+who,"api.get_approved_link(:'C',:'j')#>>'{error,code}'='ACCESS_DENIED'")
        test("35-cross"+who,"api.list_link_candidates(:'C2',:'j')#>>'{error,code}'='ACCESS_DENIED'")
        capture("api.list_join_requests(:'C')->'data'->0","profile")
        capture("api.list_link_candidates(:'C',:'j')->'data'","review")
        test("X3-35"+who,":'profile'::jsonb->>'consented'='true' and :'profile'::jsonb->>'profile_version'=:'review'::jsonb->>'profile_version' and :'review'::jsonb->>'mode'='new'")
        capture(":'review'::jsonb->>'review'","rev")
        capture("gen_random_uuid()","ar")
        test("confirm"+who,approve.replace("true","false")+"#>>'{error,code}'='INVALID_INPUT'")
        run("A",approve,"qa")
        if who=="1":
            add("savepoint no_consent; delete from app.center_consents where request_id=:'j';")
            test("missing-consent",x7("A","qa")+"#>>'{error,code}'='STATE_CHANGED'")
            add("rollback to no_consent;")
            add("savepoint stale; update auth.users set phone='821000007988' where id=:'U1';")
            add(session("A"))
            test("phone-version","api.list_link_candidates(:'C',:'j')#>>'{data,profile_version}'<>:'profile'::jsonb->>'profile_version'")
            add("reset role;")
            test("stale-review",x7("A","qa")+"#>>'{error,code}'='STATE_CHANGED'")
            test("stale-no-effects","not exists(select from app.membership_links where request_id=:'j')")
            add("rollback to stale;")
            for table in ["notifications","push_outbox"]:
                inject(table,"A","qa","exists(select from app.join_requests where id=:'j' and status='pending') and not exists(select from app.membership_links where request_id=:'j') and not exists(select from app.center_members where center_id=:'C') and not exists(select from app.notifications where center_id=:'C')")
        test("36-"+who,x7("A","qa")+"#>>'{data,result,join_request_id}'=:'j'")
        run("A",approve,"dup")
        test("36-dup"+who,x7("A","dup")+"#>>'{data,result,join_request_id}'=:'j'")
        add(session("A"))
        test("36-X8"+who,"api.get_command_result('approve_join',:'ar',:'C',jsonb_build_object('join_request_id',:'j','review',:'rev','mode','new','confirmed',true))#>>'{data,result,join_request_id}'=:'j'")
        capture("api.get_approved_link(:'C',:'j')#>>'{data,center_member_id}'","m")
        add("reset role;")
        test("history"+who,f"exists(select from app.membership_links l join app.center_members m on m.id=l.center_member_id where l.request_id=:'j' and l.center_member_id=:'m' and m.member_id=:'N{who}' and m.sort_order={8 if who=='1' else 1} and m.approved_at=l.linked_at)")
        test("outbox"+who,f"(select count(*)={2 if who=='1' else 1} from app.push_outbox where member_id=:'N{who}' and status='pending')")
        add(session(who))
        test("09-after"+who,"api.list_my_centers()->'data' @> jsonb_build_object('active',jsonb_build_array(jsonb_build_object('center_id',:'C')),'requests','[]'::jsonb,'global_unread',true,'today',(now() at time zone 'Asia/Seoul')::date)")
        test("28-after"+who,"api.list_notifications(null)=api.list_notifications(:'C') and api.list_notifications(null)#>>'{data,0,registration_result}'='approved' and jsonb_array_length(api.list_notifications(null)->'data')=1")
        test("13-other"+who,"api.list_classes(:'C2',:'d')#>>'{error,code}'='ACCESS_DENIED'")
        test("13-after"+who,"api.list_classes(:'C',:'d')#>>'{data,0,title}'='기초 매트' and api.list_classes(:'C',:'d')#>>'{data,1,title}'='기구 입문'")
        add("reset role;")
    # 13의 선택지와 집계는 변경 RPC 없이 직접 조성한 상태에서 검증한다.
    add(r"""set local role gym_deploy;
grant insert on app.passes,app.pass_class_types,app.bookings,app.pass_holds to postgres;
reset role;
savepoint lesson;
select id as lesson,class_type_id as kind_id from app.classes where center_id=:'C' order by starts_at limit 1 \gset
select id as teacher from app.center_admins where center_id=:'C' and revoked_at is null \gset
insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,total_uses,remaining_uses,
  hold_days_limit,hold_days_left,hold_count_limit,holds_left)
select :'C',id,:'teacher','횟수권','count',:'d'::date-1,:'d'::date+10,3,3,3,3,1,1
from app.center_members where center_id=:'C';
insert into app.pass_class_types(center_id,pass_id,class_type_id)
select :'C',id,:'kind_id' from app.passes where center_id=:'C';""")
    add(session("1"))
    capture("api.list_classes(:'C',:'d')->'data'","cards")
    test("pass-choice",":'cards'::jsonb#>>'{0,choices,0,after_booking}'='2' and jsonb_array_length(:'cards'::jsonb#>'{0,choices}')=1")
    test("type-mismatch",":'cards'::jsonb#>>'{1,choices,0,reasons,0}'='PASS_TYPE_MISMATCH'")
    add("""reset role;
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
select :'C',p.center_member_id,:'lesson',p.id,'confirmed',now(),'member' from app.passes p join app.center_members m
on m.id=p.center_member_id where p.center_id=:'C' and m.member_id=:'N3';
insert into app.pass_holds(center_id,pass_id,starts_on,requested_end,effective_end)
select :'C',p.id,:'d',:'d',:'d' from app.passes p join app.center_members m
on m.id=p.center_member_id where p.center_id=:'C' and m.member_id=:'N1';""")
    add(session("1"))
    capture("api.list_classes(:'C',:'d')->'data'->0","card")
    test("aggregate-only",":'card'::jsonb->>'confirmed_count'='1' and :'card'::jsonb->'mine'='null' and not (:'card'::jsonb ? 'booking_id')")
    test("blocked",":'card'::jsonb#>>'{choices,0,reasons,0}'='PASS_ON_HOLD' and :'card'::jsonb#>>'{choices,0,blocked_hold,effective_end}'=:'d'")
    add(session("3"))
    test("mine","api.list_classes(:'C',:'d')#>>'{data,0,mine,status}'='confirmed' and api.list_classes(:'C',:'d')#>'{data,0,choices}'='[]'")
    add("reset role; rollback to lesson;")
    # 28의 전역/선택 범위와 시간 경계는 시험 레코드로 분리한다.
    add("""set local role gym_deploy;
grant insert on app.notifications to postgres;
grant update(is_visible) on app.classes to postgres;
reset role;
savepoint age;
insert into app.notifications(member_id,center_id,kind,event_key,title,body,class_id,class_date)
select :'N1',:'C','booked','gtj8:booked','수업','확정',id,:'d' from app.classes where center_id=:'C' order by starts_at limit 1;
insert into app.notifications(member_id,center_id,kind,event_key,title,body,registration_result,created_at)
values(:'N1',:'C','registration','gtj8:old','등록','승인','approved',now()-interval '30 days');
update app.classes set is_visible=false where center_id=:'C' and title='기초 매트';""")
    add(session("1"))
    test("old-hidden","jsonb_array_length(api.list_notifications(null)->'data')=1")
    test("selected","jsonb_array_length(api.list_notifications(:'C')->'data')=2 and api.list_notifications(:'C')#>>'{data,0,kind}'='booked'")
    test("selected-other","jsonb_array_length(api.list_notifications(:'C1')->'data')=1")
    test("hidden-class","jsonb_array_length(api.list_classes(:'C',:'d')->'data')=1")
    add("reset role; rollback to age;")
    add(session("2"))
    test("other-inbox","api.list_notifications(null)->'data'='[]'")
    test("other-approver","api.get_approved_link(:'C',:'j')#>>'{error,code}'='ACCESS_DENIED'")
    add("reset role;")
    run("2","api.request_join(:'C',:'T',gen_random_uuid())","pending")
    capture(x7("2","pending")+"#>>'{data,result,join_request_id}'","j")
    add(r"""
insert into app.center_members(center_id,status,approved_at,withdrawn_at)
select :'C','withdrawn',now()-interval '3 days',now()-interval '1 day' from generate_series(1,3);
insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
select :'C',id,'나 래',:'P_2','1999-02-02','male',now(),'withdrawal',1
from app.center_members where center_id=:'C' and status='withdrawn';
insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
select :'C',id,'다른분',:'P_3','1999-02-02','male',now(),'withdrawal',2
from app.center_members where center_id=:'C' and status='withdrawn' order by id desc limit 1;""")
    add(session("A"))
    review = "api.list_link_candidates(:'C',:'j')->'data'"
    capture(review,"rv")
    test("restore-2",":'rv'::jsonb->>'mode'='restore' and jsonb_array_length(:'rv'::jsonb->'candidates')=2 and :'rv'::jsonb#>>'{candidates,0,name_matches}'='true' and :'rv'::jsonb#>>'{candidates,0,birth_date_matches}'='true' and :'rv'::jsonb#>>'{candidates,0,center_member_id}'<:'rv'::jsonb#>>'{candidates,1,center_member_id}'")
    capture(":'rv'::jsonb->>'review'","rev")
    capture(":'rv'::jsonb#>>'{candidates,0,center_member_id}'","cm")
    capture(":'rv'::jsonb#>>'{candidates,0,previous_snapshot_id}'","snap")
    add("reset role; savepoint options;")
    run("A",approve.replace(":'ar'","gen_random_uuid()"),"qn")
    test("explicit-new",x7("A","qn")+"#>>'{data,state}'='DONE'")
    add("rollback to options;")
    restore = "api.approve_join(:'C',:'j','restore',:'rev',:'cm',:'snap',true,gen_random_uuid())"
    run("A",restore.replace(":'snap'","gen_random_uuid()"),"bad")
    test("wrong-pair",x7("A","bad")+"#>>'{error,code}'='STATE_CHANGED'")
    run("A",restore,"qr")
    add("""savepoint replace_snapshot;
insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
values(:'C',:'cm','나래',:'P_2','1999-02-02','male',now(),'withdrawal',2);""")
    test("changed-snapshot",x7("A","qr")+"#>>'{error,code}'='STATE_CHANGED'")
    add("rollback to replace_snapshot;")
    test("restore",x7("A","qr")+"#>>'{data,state}'='DONE'")
    test("only-one","(select count(*)=1 and bool_and(id=:'cm') from app.center_members where center_id=:'C' and member_id=:'N2') and (select count(*)=2 from app.center_members where center_id=:'C' and status='withdrawn')")
    add("""rollback to options;
insert into app.center_members(center_id,member_id,status,approved_at,disconnected_at)
values(:'C',:'N2','disconnected',now()-interval '3 days',now()-interval '1 day');
insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
select :'C',id,'나래',:'P_3','1999-02-02','male',now(),'disconnect',1
from app.center_members where center_id=:'C' and status='disconnected';""")
    add(session("A"))
    capture(review,"rv")
    test("reconnect-first",":'rv'::jsonb->>'mode'='reconnect' and jsonb_array_length(:'rv'::jsonb->'candidates')=1")
    capture(":'rv'::jsonb->>'review'","rev")
    capture(":'rv'::jsonb#>>'{candidates,0,center_member_id}'","cm")
    capture(":'rv'::jsonb#>>'{candidates,0,previous_snapshot_id}'","snap")
    run("A",approve.replace(":'ar'","gen_random_uuid()"),"qn")
    test("forced-reconnect",x7("A","qn")+"#>>'{error,code}'='STATE_CHANGED'")
    run("A",restore.replace("'restore'","'reconnect'"),"qb")
    add("""savepoint lost;
select id as olda from app.center_admins where center_id=:'C' and revoked_at is null \\gset
set local role gym_op_admin;
select private.revoke_admin(:'C',:'olda');
reset role;""")
    test("lost-A",x7("A","qb")+"#>>'{error,code}'='ACCESS_DENIED'")
    add("""set local role gym_op_admin;
select private.grant_admin(:'C',:'UA',gen_random_uuid());
reset role;""")
    test("regrant",x7("A","qb")+"#>>'{error,code}'='ACCESS_DENIED'")
    add("set local role gym_op_drain; select private.drain_next(); reset role;")
    test("discard","not exists(select from private.pending_commands where id=:'qb') and not exists(select from app.membership_links where request_id=:'j')")
    add("rollback to lost;")
    test("reconnect",x7("A","qb")+"#>>'{data,state}'='DONE'")
    test("same-M","exists(select from app.membership_links where request_id=:'j' and center_member_id=:'cm' and previous_snapshot_id=:'snap' and mode='reconnect')")
    # 실제 09·10 제약을 교차 센터, 사본과 모드, 순번, 중복 이력에서 검사한다.
    def rejected(tag, statement, code):
        add(f"""savepoint invalid_row;
\\set ON_ERROR_STOP off
{statement};
\\set caught :SQLSTATE
\\set ON_ERROR_STOP on
rollback to invalid_row;
release invalid_row;""")
        test(tag,f":'caught'='{code}'")
    add("""set local role gym_deploy;
grant insert on app.membership_links to postgres;
reset role;""")
    snap = """insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
values(:'C',:'cm','나래',:'P_3','1999-02-02','male',now(),'disconnect',1)"""
    rejected("snapshot-unique",snap,"23505")
    rejected("snapshot-no",snap.replace(",1)",",0)"),"23514")
    rejected("snapshot-center",snap.replace(":'C'"," :'C1'").replace(",1)",",2)"),"23503")
    link = """insert into app.membership_links(center_id,request_id,center_member_id,admin_id,mode,previous_snapshot_id,linked_at)
values(:'C',:'j',:'cm',:'teacher','reconnect',:'snap',now())"""
    rejected("one-link",link,"23505")
    rejected("new-with-snapshot",link.replace("'reconnect'","'new'"),"23514")
    add(session("A"))
    test("closed-profile","api.list_join_requests(:'C')->'data'='[]' and api.list_link_candidates(:'C',:'j')#>>'{error,code}'='ACCESS_DENIED'")
    test("X4-cross","api.get_approved_link(:'C2',:'j')#>>'{error,code}'='ACCESS_DENIED'")
    add(session("2"))
    test("X8-unknown","api.get_command_result('request_join',gen_random_uuid(),:'C',jsonb_build_object('term_id',:'T'))#>>'{data,state}'='UNKNOWN'")
    add("reset role;")
    run("2","api.request_join(:'C',:'T',gen_random_uuid())","active")
    test("active-duplicate",x7("2","active")+"#>>'{error,code}'='STATE_CHANGED'")
    add("rollback;\n\\echo ROLLED_BACK")
    return "\n".join(lines)+"\n"

if __name__ == "__main__":
    Path(sys.argv[1]).write_bytes(suite("--cloud" in sys.argv).encode())
