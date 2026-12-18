"""로컬 전용. 부여자별 단일 REVOKE 후 실제 호출이 권한 부족으로 바뀌는지 본다."""
import re
from suite9 import db, script

roles="'gym_pass_read','gym_pass_admin','gym_past_pass','gym_history_read'"
catalog=f"""
select a.grantee::regrole,a.grantor::regrole,format('%s(%I) on %s',a.privilege_type,t.attname,t.attrelid::regclass)
from pg_attribute t,lateral aclexplode(t.attacl) a
where a.grantee::regrole::text in ({roles}) or
 (a.grantee='gym_class_read'::regrole and (t.attrelid='app.pass_ledger'::regclass or
   (t.attrelid='app.passes'::regclass and t.attname in ('kind','cancel_limit')))) or
 (a.grantee='gym_command_exec'::regrole -- 작업 10의 예약 전용 열은 probe10.py에서 별도 회수한다.
   and not (t.attrelid='app.passes'::regclass and a.privilege_type='UPDATE' and t.attname in ('remaining_uses','cancels_left'))
   and not (t.attrelid='app.pass_class_types'::regclass and a.privilege_type='SELECT')
   and not (t.attrelid='app.pass_ledger'::regclass and a.privilege_type='SELECT' and t.attname in ('kind','booking_id'))
   and t.attrelid::regclass::text in
   ('app.passes','app.pass_ledger','app.pass_class_types','app.class_types'))
union all
select a.grantee::regrole,a.grantor::regrole,'execute on function '||p.oid::regprocedure
from pg_proc p,lateral aclexplode(p.proacl) a
where a.grantee<>p.proowner and
 (a.grantee::regrole::text in ({roles}) or
 (a.grantee='gym_class_read'::regrole and (p.proname in ('past_name','utc_text') or (p.proname='check_actor' and p.pronargs=3))) or
 (a.grantee='gym_command_exec'::regrole and p.proname in ('issue_pass','issue_pass_input','refresh_exhaustion','apply_ledger')) or
 (a.grantee='authenticated'::regrole and replace(p.proname,'_from_session','') in
 ('issue_pass','get_class_options','list_my_bookings','list_passes','get_pass_history','get_center_member')))
union all
select a.grantee::regrole,a.grantor::regrole,'usage on schema '||n.nspname
from pg_namespace n,lateral aclexplode(n.nspacl) a where a.grantee::regrole::text in ({roles})
order by 1,3;
"""

def main():
    grants=[s.split('|') for s in db(catalog).splitlines()]
    sql=script()
    issue="api.issue_pass(:'C',:'ma','매트','count',:'d',:'d',0,1,5,2,array[:'k'::uuid],gen_random_uuid())"
    calls=[
        ("-- probe-zero","A","api.process_command(:'q9')",["gym_command_exec"]),
        ("select pg_temp.expect('j9-delayed'","3","api.list_passes(:'C')",["gym_class_read"]),
        ("-- probe-issue","A",issue,["gym_command_exec"]),
        ("-- probe-issue","A","api.process_command(:'q9')",["gym_command_exec"]),
        ("select pg_temp.expect('j9-past-name'","3","api.get_class_options(:'l')",["gym_past_pass","gym_class_read"]),
        ("-- probe-history","A","api.get_center_member(:'C',:'mb')",["gym_pass_admin"]),
        ("-- probe-history","3","api.get_pass_history(:'pb')",["gym_history_read","gym_pass_read"]),
        ("-- probe-history","3","api.list_passes(:'C')",["gym_pass_read"]),
        ("-- probe-history","3","api.get_class_options(:'l')",["gym_class_read"]),
        ("-- probe-history","3","api.list_my_bookings(:'C',:'d','9999-12-31')",[])]
    for marker,who,call,owners in calls:
        assert marker in sql
        blocks=[]
        for i,(role,owner,grant) in enumerate(grants):
            if role not in owners and not (role=="authenticated" and call.split("(")[0].split(".")[1] in grant):
                continue
            target=call
            if 'envelope_fail' in grant:
                target=call.replace(":'C'","null").replace(":'pb'","null").replace(":'l'","null")
            access="set local role gym_deploy; grant usage on schema private to gym_past_pass; reset role;" if owner=="gym_past_pass" else ""
            blocks.append(f"""savepoint probe;
reset role;
{access}
set local role {owner};
revoke {grant} from {role};
reset role;
select pg_temp.gtj7_claims(:'U{who}',:'S{who}') \\g /dev/null
set local role authenticated;
\\set ON_ERROR_STOP off
select {target} \\g /dev/null
\\echo PROBE {i} :SQLSTATE
\\set ON_ERROR_STOP on
rollback to probe;
release probe;
""")
        sql=sql.replace(marker,"".join(blocks)+marker,1)
    results=re.findall(r"PROBE (\d+) (\w+)",db(sql))
    unused=[g for i,g in enumerate(grants) if (str(i),'42501') not in results]
    unexpected=[r for r in results if r[1] not in ("00000","42501")]
    print("grants",len(grants),"unused",unused,"unexpected",unexpected)
    assert len(grants)==243 and not unused and not unexpected

if __name__=="__main__":
    main()
