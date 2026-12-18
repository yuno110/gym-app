"""로컬 전용. 실제 X7에서 한 권한씩 빼고 42501을 대조한다."""
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parent
def read(name):
    return (root / name).read_text(encoding="utf8")

def db(sql):
    p = subprocess.run(["docker","exec","-i","supabase_db_backend-local","psql","-XqAt","-U","postgres","-v","ON_ERROR_STOP=1"],
        input=sql.encode(),capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.decode()[:450])
    return p.stdout.decode().strip()

def probe():
    grants = db("""
    select format('%s(%I) on %s',a.privilege_type,t.attname,t.attrelid::regclass)
      from pg_attribute t, lateral aclexplode(t.attacl) a
     where a.grantee='gym_command_exec'::regrole
       -- 신청과 승인 전용 추가 권한은 journey-8/probe8.py에서 실제 06·36으로 회수한다.
       -- 작업 10의 예약 전용 열은 probe10.py가 실제 22~25로 회수한다.
       and (t.attrelid<>'app.classes'::regclass or t.attname in ('id','center_id','starts_at','cancel_closes_at'))
       and (t.attrelid<>'app.bookings'::regclass or a.privilege_type='SELECT' or
         (a.privilege_type='UPDATE' and t.attname in ('status','closed_at','close_reason')))
       and (t.attrelid<>'app.members'::regclass or t.attname='id')
       and (t.attrelid<>'app.center_members'::regclass or
            (a.privilege_type='SELECT' and t.attname in ('id','center_id','member_id')))
       and t.attrelid in ('app.bookings'::regclass,'app.classes'::regclass,'app.booking_events'::regclass,
          'app.center_members'::regclass,'app.members'::regclass,'app.centers'::regclass,'app.command_results'::regclass,
          'private.pending_commands'::regclass,'private.command_operations'::regclass,'private.command_center_state'::regclass)
     order by 1;
    """).splitlines()
    grants += ["execute on function "+x for x in (
      "core.expire_due_waits(uuid,timestamptz,uuid)","core.record_booking_event(text,uuid,uuid,text,app.bookings,text)",
      "private.command_input_hash(jsonb)","private.lock_request_key(text,uuid,text,uuid)",
      "private.request_lock_key(text,uuid,text,uuid)","private.lock_namespace(text)",
      "private.account_lock_key(uuid)","private.lock_account(uuid)","private.resolve_result(text,uuid,text,uuid,bytea)",
      "private.command_function_ok(regprocedure,text)")]
    checks = read("j7-checks.sql")
    pre = "begin;"+checks[checks.index("grant gym_command_accept,"):checks.index("\\set ON_ERROR_ROLLBACK")]
    script = read("j7-vars.sql")+pre+"""
    grant gym_notify,gym_actor_check to postgres with inherit false, set true;
    """+read("j7-setup.sql")+read("j7-testops.sql")+checks[checks.index("create function pg_temp.gtj7_claims"):checks.index("grant select on gtj7_q")]+"""
    set local role gym_deploy;
    alter sequence private.command_accept_seq restart with 1;
    reset role;
    select pg_temp.gtj7_keep('probe',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'R1',:'C2','{"mode":"ok","tag":"probe"}'));
    select pg_temp.gtj7_settle(pg_temp.q('probe'));
    """
    grants += ["execute on function core.notify(uuid,uuid,text,uuid,text,uuid,uuid,uuid)",
               "execute on function private.check_actor(uuid,uuid,text)"]
    for i,grant in enumerate([""]+grants):
        owner = "gym_notify" if "core.notify" in grant else "gym_actor_check" if "check_actor" in grant else "gym_deploy"
        script += "savepoint probe;\n"
        if grant:
            script += f"set local role {owner}; revoke {grant} from gym_command_exec; reset role;\n"
        call = ("pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'R2',:'C2','{\"mode\":\"ok\",\"tag\":\"probe\"}')"
                if "normalizer" in grant else "pg_temp.gtj7_x7(:'U1',:'S1',pg_temp.q('probe'))")
        script += rf"""
        \set ON_ERROR_STOP 0
        select {call}->'data'->>'state';
        \echo PROBE :SQLSTATE
        \set ON_ERROR_STOP 1
        rollback to probe;
        release probe;
        """
    # 접수·S2 선별과 결과 정리 경로도 실제 해당 역할로 다시 실행한다.
    extra = db("""
      select format('%s|%s(%I) on %s',r.rolname,a.privilege_type,t.attname,t.attrelid::regclass)
      from pg_attribute t, lateral aclexplode(t.attacl) a join pg_roles r on r.oid=a.grantee
      where r.rolname in ('gym_command_accept','gym_result_prune')
        and not (r.rolname='gym_command_accept' and (t.attrelid='app.passes'::regclass or
          (t.attrelid='app.bookings'::regclass and t.attname in ('id','center_member_id')))) order by 1;
    """).splitlines()
    extra += ["gym_result_prune|execute on function private.command_prunable(text,uuid,text,uuid,boolean)",
              "gym_result_prune|delete on app.command_results",
              "gym_command_accept|usage on sequence private.command_accept_seq",
              "gym_command_exec|delete on private.pending_commands"]
    for entry in extra:
        role,grant=entry.split("|")
        grants.append(entry)
        caller="gym_op_prune_results" if role=="gym_result_prune" else "gym_op_center_jobs"
        if role=="gym_result_prune":
            query="select private.prune_command_results(1)"
        elif "app.classes" in grant or "app.bookings" in grant:
            query="select private.expire_waits(:'C2')"
        elif role=="gym_command_exec":
            caller="postgres"
            query="select pg_temp.gtj7_x7(:'U1',:'S1',pg_temp.q('probe'))"
        else:
            caller="postgres"
            query="""select pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'R2',:'C2','{"mode":"ok","tag":"probe"}')"""
        script+=rf"""
        savepoint probe;
        set local role {'gym_command_exec' if 'command_prunable' in grant else 'gym_deploy'};
        revoke {grant} from {role};
        set local role {caller};
        \set ON_ERROR_STOP 0
        {query};
        \echo PROBE :SQLSTATE
        \set ON_ERROR_STOP 1
        rollback to probe;
        release probe;
        """
    grants.append("gym_member_read|execute on function private.check_actor(uuid,uuid,text,uuid)")
    script+=r"""
    savepoint probe;
    select pg_temp.gtj7_x8(:'UA',:'SA','gtj7_admin',:'RA',:'C1','{"mode":"ok","tag":"probe"}')->'data'->>'state';
    set local role gym_actor_check;
    revoke execute on function private.check_actor(uuid,uuid,text,uuid) from gym_member_read;
    reset role;
    \set ON_ERROR_STOP 0
    select pg_temp.gtj7_x8(:'UA',:'SA','gtj7_admin',:'RA',:'C1','{"mode":"ok","tag":"probe"}');
    \echo PROBE :SQLSTATE
    \set ON_ERROR_STOP 1
    rollback to probe;
    """
    result = db(script+"rollback;")
    codes = re.findall(r"PROBE (\w+)",result)
    if len(codes)!=len(grants)+1 or codes[0]!="00000" or "DONE" not in result or "UNKNOWN" not in result:
        raise RuntimeError("probe baseline")
    bad = [(g,c) for g,c in zip(grants,codes[1:]) if c!="42501"]
    print("probes",len(grants),"unexpected",bad)
    if bad:
        raise RuntimeError("probe")
if __name__=="__main__":
    probe()
