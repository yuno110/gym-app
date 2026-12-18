"""로컬 전용. 실제 접수 뒤 실행 역할로 직접 갱신하고 X7 정상 경로와 대조한다."""
import re
from suite10 import db, script, session


def main():
    prefix, marker, _ = script().partition("select gen_random_uuid() as rc \\gset")
    assert marker and "j10-wait" in prefix
    lines = [prefix, "savepoint pair;"]
    add = lines.append
    expected = []

    def submit(who, op, args):
        add(session(who))
        add(fr"""select api.{op}({args},gen_random_uuid()) as reply \gset
reset role;
select :'reply'::jsonb#>>'{{data,command_id}}' as q \gset
select pg_temp.gtj7_settle(:'q') \g /dev/null
select received_at as qt from private.pending_commands where id=:'q' and operation='{op}' \gset""")

    def finish(who):
        add(fr"""select pg_temp.gtj7_x7(:'U{who}',:'S{who}',:'q') as result \gset
select pg_temp.expect('handler', :'result'::jsonb#>>'{{data,state}}'='DONE');""")

    def check(name, expr):
        expected.append((name, "true"))
        add(f"select 'RLS {name} '||coalesce(({expr})::boolean::text,'null');")

    def write(name, target, change, outcome="00000:0", before=""):
        expected.append((name, outcome))
        add(fr"""savepoint attempt;
{before}
set local role gym_command_exec;
\set ON_ERROR_STOP off
update app.bookings set {change} where {target};
\echo RLS {name} :SQLSTATE :ROW_COUNT
\set ON_ERROR_STOP on
rollback to attempt;
release attempt;""")

    cancel = "status='cancelled',closed_at=:'qt',close_reason='member_cancel'"
    promote = "status='confirmed',confirmed_at=:'qt',confirmed_via='automatic',closed_at=null,close_reason=null"
    expire = "status='expired',closed_at=:'qt',close_reason='deadline'"
    ba, bb = "id=:'ba'", "id=:'bb'"
    check("acl", """select not prosecdef and provolatile='s'
        and has_function_privilege('gym_command_exec',oid,'execute')
        and not has_function_privilege('authenticated',oid,'execute')
        and not has_function_privilege('anon',oid,'execute')
        and not has_function_privilege('service_role',oid,'execute')
        from pg_proc where oid='core.booking_transition(uuid,text,app.bookings)'::regprocedure""")
    add("set local role gym_command_exec;")
    check("no-scope", "not exists(select from app.bookings) and not exists(select from app.classes)")
    add(session("3"))
    add("reset role; set local role gym_command_accept;")
    check("accept-scope", """not exists(select from app.bookings where id=:'ba')
        and exists(select from app.bookings where id=:'bb')
        and exists(select from app.bookings where id=:'BW')
        and exists(select from app.classes where id=:'L1')""")
    add("reset role;")
    write("no-command", ba, "status='cancelled',closed_at=now(),close_reason='member_cancel'")
    submit("3", "cancel_wait", ":'bb'")
    add("set local role gym_command_exec;")
    check("exec-scope", """(select count(*)=2 from app.bookings where id in (:'ba',:'bb'))
        and not exists(select from app.bookings where id=:'BW')
        and not exists(select from app.classes where id=:'L1')""")
    add("reset role;")
    write("wrong-booking", ba, cancel)
    write("wait-to-confirmed", bb, promote, "42501:0")
    write("early-deadline", bb, expire, "42501:0")
    write("wait-cancel", bb, cancel, "00000:1")
    finish("3")
    check("left", "select status='cancelled' from app.bookings where id=:'bb'")
    submit("1", "cancel_booking", ":'ba'")
    write("reopen", bb+" and status='cancelled'", promote.replace(":'qt'", "clock_timestamp()"))
    write("rewrite", bb, "closed_at=:'qt'")
    finish("1")
    check("still-cancelled", "select status='cancelled' from app.bookings where id=:'bb'")

    add("rollback to pair;")
    submit("1", "book_class", ":'touch_id',:'pa'")
    write("unrelated-book", bb, expire)
    finish("1")
    add("select id as other from app.bookings where class_id=:'touch_id' and status='confirmed' \\gset")
    submit("1", "cancel_booking", ":'other'")
    write("same-owner-other-class", ba, cancel)
    write("other-class-wait", bb, promote, before=f"update app.bookings set {cancel} where id=:'other';")
    finish("1")
    check("other-still-waiting", "select status='waiting' from app.bookings where id=:'bb'")

    add("rollback to pair;")
    submit("1", "cancel_booking", ":'ba'")
    check("other-center-seed", "select status='waiting' and center_id=:'C2' from app.bookings where id=:'BW'")
    write("other-center-due", "id=:'BW'", expire)
    write("before-cancel", bb, promote)
    write("cancel-wrong-time", ba, cancel.replace(":'qt'", ":'qt'::timestamptz+interval '1 second'"), "42501:0")
    write("cancel-rewrite", ba, cancel+",confirmed_at=:'qt'", "42501:0")
    write("cancel", ba, cancel, "00000:1")
    revoke = """set local role gym_deploy;
revoke execute on function core.booking_transition(uuid,text,app.bookings) from gym_command_exec;
reset role;"""
    write("revoke", ba, cancel, "42501:0", revoke)
    add(f"savepoint before_cancel; set local role gym_command_exec; update app.bookings set {cancel} where {ba}; reset role;")
    add("""savepoint second;
        insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at)
        values (:'C',:'ma',:'l',:'pa','waiting',2,:'qt') returning id as second \\gset""")
    write("second-wait", "id=:'second'", promote)
    add("rollback to second;")
    write("post-lock-only", ba, "closed_at=:'qt'", "42501:0")
    write("promote", bb, promote, "00000:1")
    write("wrong-via", bb, promote.replace("automatic", "admin"), "42501:0")
    write("not-deadline", bb, expire, "42501:0")
    write("no-reopen-ineligible", bb, promote,
          before=f"update app.bookings set {expire.replace('deadline','ineligible')} where {bb};",
          outcome="42501:0")
    add("rollback to before_cancel;")
    finish("1")
    check("events", """(select status='confirmed' and confirmed_via='automatic' from app.bookings where id=:'bb')
        and (select count(*)=2 from app.booking_events where (booking_id=:'ba' and event_kind='cancel')
          or (booking_id=:'bb' and event_kind='promote'))""")

    add("rollback to pair; update app.classes set cancel_closes_at=clock_timestamp() where id=:'l';")
    add(r"""set local role gym_op_center_jobs;
select private.expire_waits(:'C')->>'command_id' as expiry \gset
reset role;
select pg_temp.gtj7_settle(:'expiry') \g /dev/null
set local role gym_op_drain;
select private.drain_next();
reset role;""")
    check("deadline", """select status='expired' and close_reason='deadline'
        and exists(select from app.booking_events where booking_id=:'bb' and event_kind='expire')
        from app.bookings where id=:'bb'""")
    submit("1", "cancel_booking", ":'ba'")
    write("reopen-expired", bb+" and status='expired'", promote)
    write("rewrite-expired", bb, "closed_at=:'qt'")
    write("late-cancel", ba, cancel)
    add("rollback;\n\\echo ROLLED_BACK")
    result = db("\n".join(lines))
    actual = [(name, value.replace(" ", ":"))
              for name, value in re.findall(r"^RLS (\S+) (.+)$", result, re.M)]
    assert result.endswith("ROLLED_BACK") and actual == expected, (actual, expected)
    print("예약 전이", len(actual), "롤백 확인")


if __name__ == "__main__":
    main()
