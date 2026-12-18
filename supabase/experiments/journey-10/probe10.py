"""작업 10 추가 권한을 한 번에 하나씩 회수한다. 로컬 전용."""
import re
from suite10 import db,script

def grants():
    for role,table,op,cols in [
        ("accept","bookings","select","id center_member_id"),
        ("accept","passes","select","center_id remaining_uses exhausted_on"),
        ("exec","classes","select","class_type_id ends_at capacity wait_capacity opens_at booking_closes_at is_visible cancelled_at"),
        ("exec","pass_class_types","select","pass_id class_type_id"),
        ("exec","pass_holds","select","pass_id starts_on effective_end cancelled_at"),
        ("exec","pass_ledger","select","booking_id kind"),
        ("exec","passes","update","remaining_uses cancels_left"),
        ("exec","bookings","insert","center_id center_member_id class_id pass_id status wait_no waited_at confirmed_at confirmed_via"),
        ("exec","bookings","update","confirmed_at confirmed_via")]:
        for col in cols.split():
            yield "gym_deploy","gym_command_"+role,f"{op}({col}) on app.{table}"
    for f in ("book_class(uuid,uuid,uuid)","join_waitlist(uuid,uuid,uuid)","cancel_booking(uuid,uuid)","cancel_wait(uuid,uuid)"):
        yield "gym_deploy","authenticated","execute on function api."+f
    for f in ("refresh_exhausted_passes_centers()","refresh_exhausted_passes(uuid)"):
        yield "gym_command_accept","gym_op_center_jobs","execute on function private."+f
    for f in ("refresh_exhausted_passes(uuid,uuid,text,uuid,timestamptz,jsonb)","booking_input(jsonb)","cancel_input(jsonb)",
              "booking_command(uuid,uuid,text,uuid,timestamptz,jsonb)","check_booking(uuid,uuid,uuid,uuid,text,uuid,timestamptz)",
              "booking_effect(app.bookings,uuid,text,timestamptz)","promote_waitlist(uuid,uuid,timestamptz)",
              "close_bookings(app.bookings,uuid,timestamptz)"):
        yield "gym_deploy","gym_command_exec","execute on function core."+f

def main():
    items=list(grants())
    sql=script()
    cases=[
        ("savepoint fresh;","1","api.book_class(:'l',:'pa',gen_random_uuid())"),
        ("savepoint fresh;","3","api.join_waitlist(:'l',:'pb',gen_random_uuid())"),
        ("savepoint fresh;","1","api.cancel_wait(gen_random_uuid(),gen_random_uuid())"),
        ("savepoint broken10;","1","api.cancel_booking(:'ba',gen_random_uuid())"),
        ("savepoint broken10;","1","api.process_command(:'q')"),
        ("select pg_temp.expect('j10-centers'","jobs","private.refresh_exhausted_passes_centers()"),
        ("select pg_temp.expect('j10-centers'","jobs","private.refresh_exhausted_passes(:'C')"),
        ("select pg_temp.expect('j10-S2'","drain","private.drain_next()")]
    # 첫 예약의 X7 앞에 삽입 권한도 검사한다.
    first=sql.index("select pg_temp.gtj7_x7(:'U1',:'S1',:'q') as done")
    sql=sql[:first]+"-- insert probe\n"+sql[first:]
    cases.append(("-- insert probe","1","api.process_command(:'q')"))
    for marker,who,call in cases:
        assert marker in sql
        blocks=[]
        for i,(owner,role,grant) in enumerate(items):
            if role=="authenticated" and call.split("(")[0]+"(" not in grant:
                continue
            if role=="gym_op_center_jobs" and who!="jobs":
                continue
            if role=="gym_command_exec" and "process_command" not in call and "drain_next" not in call and "input" not in grant:
                continue
            caller={"jobs":"gym_op_center_jobs","drain":"gym_op_drain"}.get(who,"authenticated")
            auth=f"select pg_temp.gtj7_claims(:'U{who}',:'S{who}') \\g /dev/null" if who.isdigit() else ""
            blocks.append(f"""savepoint revoke10;
reset role;
set local role {owner};
revoke {grant} from {role};
reset role;
{auth}
set local role {caller};
\\set ON_ERROR_STOP off
select {call} \\g /dev/null
\\echo PROBE {i} :SQLSTATE
\\set ON_ERROR_STOP on
rollback to revoke10;
release revoke10;
""")
        sql=sql.replace(marker,"".join(blocks)+marker,1)
    results=re.findall(r"PROBE (\d+) (\w+)",db(sql))
    unused=[g for i,g in enumerate(items) if (str(i),'42501') not in results]
    other=[r for r in results if r[1] not in ("00000","42501")]
    print("권한",len(items),"미확인",unused,"다른 오류",other[:8])
    assert len(items)==48 and not unused and not other

if __name__=="__main__":
    main()
