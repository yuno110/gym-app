"""B1의 단일 롤백 psql 입력을 만든다. 생성만으로는 연결하지 않는다."""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "journey-9"))
from suite9 import script as prepare, session

CAL = "api.get_calendar(:'C',:'d'::date+2,:'d'::date+5)"
ROSTER = "api.get_class_roster(:'C',:'l')"
COLUMNS = {
    "gym_calendar_read": {
        "classes": "center_id id starts_at cancel_closes_at",
        "bookings": "center_id class_id center_member_id status attendance",
    },
    "gym_roster_read": {
        "classes": "center_id id starts_at cancel_closes_at class_type_id ends_at",
        "bookings": "center_id class_id center_member_id status attendance id pass_id wait_no",
    },
}


def probes():
    for role, tables in COLUMNS.items():
        who, call = ("1", CAL) if role == "gym_calendar_read" else ("A", ROSTER)
        for table, names in tables.items():
            for column in names.split():
                yield rf"""savepoint col;
set local role gym_deploy;
revoke select({column}) on app.{table} from {role};
{session(who)}
\set ON_ERROR_STOP off
select {call} \g /dev/null
\set denied :SQLSTATE
\set ON_ERROR_STOP on
rollback to col;
release col;
select pg_temp.expect('b1-revoke-{role}-{table}-{column}', :'denied'='42501');"""


def script(cloud=False):
    prefix, marker, _ = prepare(cloud).partition("select pg_temp.expect('j9-single'")
    if not marker or "as pb " not in prefix or "ROLLED_BACK" in prefix:
        raise ValueError("작업 9의 발급 준비 경계 확인 필요")
    lines = [prefix, (HERE / "fixtures.sql").read_text(encoding="utf8")]
    add = lines.append

    def test(name, expr):
        add(f"select pg_temp.expect('b1-{name}',({expr}));")

    def deny(name, call, code="ACCESS_DENIED"):
        test(name, call + "#>>'{error,code}'='" + code + "'")

    test("rls", """(select count(*)=2 and bool_and(relrowsecurity and relforcerowsecurity)
      from pg_class where oid in ('app.classes'::regclass,'app.bookings'::regclass))""")
    test("surface", """(select count(*)=4 and bool_and(p.provolatile='s' and p.proconfig @> array['search_path=""']
      and p.prosecdef=(n.nspname='private')
      and p.proowner=case when n.nspname='api' then 'gym_deploy'::regrole
        when p.proname='get_calendar_from_session' then 'gym_calendar_read'::regrole else 'gym_roster_read'::regrole end
      and has_function_privilege('authenticated',p.oid,'execute')
      and not has_function_privilege('anon',p.oid,'execute')
      and not has_function_privilege('service_role',p.oid,'execute'))
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where (n.nspname='api' and proname in ('get_calendar','get_class_roster'))
         or (n.nspname='private' and proname in ('get_calendar_from_session','get_class_roster_from_session')))""")
    for role, tables in COLUMNS.items():
        allowed = sorted(f"{table}.{col}" for table, names in tables.items() for col in names.split())
        test(role, f"""(select not (rolsuper or rolcanlogin or rolbypassrls or rolinherit or rolcreaterole
          or rolcreatedb or rolreplication or has_schema_privilege(oid,'private','create'))
          from pg_roles where rolname='{role}')""")
        test(role+"-columns", f"""(select array_agg(c.relname||'.'||a.attname
            order by (c.relname||'.'||a.attname) collate "C") filter(where has_column_privilege(
              '{role}',c.oid,a.attnum,'select'))=array{allowed}
          and not bool_or(has_column_privilege('{role}',c.oid,a.attnum,'insert,update,references')
            or has_table_privilege('{role}',c.oid,'select,delete,truncate,trigger'))
          from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
          where c.relnamespace='app'::regnamespace and c.relkind='r')""")

    test("membership", """(select count(distinct m.roleid)=2 and bool_and(not m.set_option and not m.inherit_option)
      from pg_auth_members m where m.member='postgres'::regrole
        and m.roleid in ('gym_calendar_read'::regrole,'gym_roster_read'::regrole))""")
    add("grant gym_calendar_read,gym_roster_read to postgres with inherit false,set true;")
    add(session("1"))
    test("marks", CAL + """->'data'=jsonb_build_array(
      jsonb_build_object('day',:'d'::date+2,'marks',array['present','absent','confirmed']),
      jsonb_build_object('day',:'d'::date+4,'marks',array['waiting']))""")
    test("hidden", "api.get_calendar(:'C',:'d'::date+3,:'d'::date+4)->'data'='[]'")
    test("upper", "api.get_calendar(:'C',:'d'::date+5,'9999-12-31')#>'{data,0,marks}'='[\"confirmed\"]'")
    deny("member-roster", ROSTER)
    add("reset role; set local role gym_calendar_read;")
    test("own-rows", """(select count(*)=8 and bool_and(center_member_id=:'ma'
      and status in ('confirmed','waiting')) from app.bookings where center_id=:'C')""")
    add("reset role; set local role gym_roster_read;")
    test("member-no-admin-rows", "not exists(select from app.bookings where center_id=:'C')")
    add("""reset role; savepoint corrected;
      update app.bookings set attendance='absent',checked_at=now(),checked_by=:'teacher' where class_id=:'a4';""")
    add(session("1"))
    test("checked", CAL + """#>'{data,0,marks}'='["present","absent","waiting"]'""")
    add("reset role; rollback to corrected;")
    add(session("1"))
    deny("cross", CAL.replace(":'C'", ":'C2'"))
    for i, bounds in enumerate(("null,:'d'", ":'d',null", ":'d',:'d'", ":'d'::date+1,:'d'",
                                "'-infinity',:'d'", ":'d','10000-01-01'")):
        deny(f"range-{i}", f"api.get_calendar(:'C',{bounds})", "INVALID_INPUT")
    add(session("3"))
    test("peer", CAL + "->'data'=jsonb_build_array(jsonb_build_object('day',:'d'::date+4,'marks',array['waiting']))")
    add(session("A"))
    deny("admin-calendar", CAL)
    deny("other-lesson", ROSTER.replace(":'l'", ":'L1'"))
    deny("other-center", ROSTER.replace(":'C'", ":'C1'"))
    deny("null", ROSTER.replace(":'l'", "null"), "INVALID_INPUT")
    add("reset role;")
    for tag, lesson, key, rows in (
        ("confirmed", "l", "confirmed", [(3, "mb", "pb", "7", "present"), (4, "ma", "pa", None, None)]),
        ("waiting", "a6", "waiting", [(2, "ma", "pa", "2", None), (1, "mb", "pb", "9007199254740993", None)]),
        ("empty", "touch_id", "confirmed", []),
    ):
        items = []
        for bid, member, pid, wait, attendance in rows:
            items.append(f"""jsonb_build_object('booking_id','00000000-0000-4000-8000-000000b1000{bid}',
              'center_member_id',:'{member}','pass_id',:'{pid}','status','{key}',
              'wait_no',{repr(wait) if wait else 'null'},'attendance',{repr(attendance) if attendance else 'null'})""")
        add(rf"""select jsonb_build_object('class_id',id,'class_type_id',class_type_id,
          'starts_at',to_char(starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'ends_at',to_char(ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'confirmed','[]'::jsonb,'waiting','[]'::jsonb,'{key}',jsonb_build_array({','.join(items)})) expected
          from app.classes where id=:'{lesson}' \gset""")
        add(session("A"))
        test(tag, f"api.get_class_roster(:'C',:'{lesson}')->'data'=:'expected'::jsonb")
        add("reset role;")

    add("savepoint edges;")
    for offset in (-1, 0, 1):
        add(f"select pg_temp.boundary(:'C',:'l',:'a6',:'U1',:'S1',:'UA',:'SA','{offset} microseconds');")
    add("rollback to edges;")
    for tag, who, change, call, code in (
        ("disconnect", "1", """update app.center_members set status='disconnected',sort_order=null,
            disconnected_at=now() where id=:'ma';""", CAL, "ACCESS_DENIED"),
        ("revoke", "A", "set local role gym_op_admin; select private.revoke_admin(:'C',:'teacher'); reset role;",
         ROSTER, "ACCESS_DENIED"),
        ("logout", "1B", "delete from auth.sessions where id=:'S1B';", CAL, "SESSION_INVALID"),
        ("logout-admin", "A", "delete from auth.sessions where id=:'SA';", ROSTER, "SESSION_INVALID"),
    ):
        add("savepoint lost;\n" + change)
        add(session(who))
        deny(tag, call, code)
        role = "gym_calendar_read" if call == CAL else "gym_roster_read"
        add(f"reset role; set local role {role};")
        test(tag+"-rows", """not exists(select from app.bookings where center_id=:'C')
          and not exists(select from app.classes where center_id=:'C')""")
        add("reset role; rollback to lost; release lost;")
    lines.extend(probes())
    add("rollback;\n\\echo ROLLED_BACK")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    Path(sys.argv[1]).write_bytes(script("--cloud" in sys.argv).encode("utf8"))
