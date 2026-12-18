"""신규 열·함수 권한만 하나씩 회수하고 실제 RPC의 42501을 확인한다. 로컬 전용."""
import re
from suite import db, suite

roles = "'gym_link_read','gym_class_read','gym_class_count','gym_order_read','gym_inbox_read'"
catalog = f"""
select a.grantee::regrole,a.grantor::regrole,format('%s(%I) on %s',a.privilege_type,t.attname,t.attrelid::regclass)
from pg_attribute t, lateral aclexplode(t.attacl) a
-- 작업 9 신규 열은 probe9.py의 14와 17에서 회수한다.
where (a.grantee::regrole::text in ({roles}) and not (a.grantee='gym_class_read'::regrole and
 (t.attrelid='app.pass_ledger'::regclass or (t.attrelid='app.passes'::regclass and t.attname in ('kind','cancel_limit'))))) or
 (a.grantee='gym_command_exec'::regrole and
   (t.attrelid::regclass::text in ('app.terms','app.member_snapshots','app.membership_links','app.center_consents','app.join_requests')
    or (t.attrelid='app.members'::regclass and t.attname<>'id')
    or (t.attrelid='app.center_members'::regclass and
        (a.privilege_type<>'SELECT' or t.attname not in ('id','member_id','center_id')))))
union all
select a.grantee::regrole,a.grantor::regrole,'execute on function '||p.oid::regprocedure
from pg_proc p,lateral aclexplode(p.proacl) a
where a.grantee<>p.proowner and
 ((a.grantee::regrole::text in ({roles}) and not (a.grantee='gym_class_read'::regrole and
 (p.proname in ('past_name','utc_text') or (p.proname='check_actor' and p.pronargs=3)))) or
  (a.grantee='gym_command_exec'::regrole and p.proname in
   ('request_join_input','approve_join_input','request_join','approve_join','link_review','max_active_order','check_terms'))
  or (a.grantee='authenticated'::regrole and p.proname in ('request_join','approve_join','list_classes','list_notifications',
    'get_approved_link','list_link_candidates','list_classes_from_session','list_notifications_from_session',
    'get_approved_link_from_session','list_link_candidates_from_session')))
order by 1,3;
"""

def main():
    grants = [x.split('|') for x in db(catalog).splitlines()]
    script = suite()
    tests = [
        ("select pg_temp.expect('consent1'", "api.request_join(:'C',:'T',gen_random_uuid())","1"),
        ("select pg_temp.expect('36-1'", "api.approve_join(:'C',:'j','new',:'rev',null,null,true,gen_random_uuid())","A"),
        ("select pg_temp.gtj7_x7(:'U1',:'S1',:'q')#>>", "api.process_command(:'q')","1"),
        ("select pg_temp.expect('36-1'", "api.list_link_candidates(:'C',:'j')","A"),
        ("select pg_temp.expect('36-1'", "api.process_command(:'qa')","A"),
        ("select pg_temp.expect('history1'", "api.get_approved_link(:'C',:'j')","A"),
        ("select pg_temp.expect('history1'", "api.list_notifications(:'C')","1"),
        ("select pg_temp.expect('history1'", "api.list_notifications(null)","1"),
        ("select pg_temp.expect('history1'", "api.list_classes(:'C',:'d')","1"),
        ("select pg_temp.expect('restore',", "api.process_command(:'qr')","A"),
    ]
    for stage,(marker,call,user) in enumerate(tests):
        block = []
        for i,(role,owner,grant) in enumerate(grants):
            if role=="authenticated" and call.split("(")[0].split(".")[1] not in grant:
                continue
            if role=="gym_command_exec" and stage not in (0,1,2,4,9):
                continue
            if role in ('gym_class_read','gym_class_count') and stage!=8:
                continue
            if role=="gym_link_read" and stage not in (3,5):
                continue
            if role=="gym_order_read" and stage!=4:
                continue
            if role=="gym_inbox_read" and stage not in (6,7):
                continue
            target = call.replace(":'C'",":'C2'") if "envelope_fail" in grant else call
            block.append(f"""savepoint privilege;
set local role {owner};
revoke {grant} from {role};
reset role;
select pg_temp.gtj7_claims(:'U{user}',:'S{user}') \\g /dev/null
set local role authenticated;
\\set ON_ERROR_STOP off
select {target} \\g /dev/null
\\echo PROBE {i} :SQLSTATE
\\set ON_ERROR_STOP on
rollback to privilege;
release privilege;
""")
        assert marker in script
        script = script.replace(marker,"".join(block)+marker,1)
    results = re.findall(r"PROBE (\d+) (\w+)",db(script))
    failed = [grants[i] for i in range(len(grants)) if (str(i),'42501') not in results]
    unexpected = [x for x in results if x[1] not in ('00000','42501')]
    print("grants",len(grants),"unused",failed,"unexpected",unexpected)
    assert len(grants)==187 and not failed and not unexpected

if __name__=="__main__":
    main()
