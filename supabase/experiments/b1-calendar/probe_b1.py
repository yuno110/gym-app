"""J4의 다섯 시나리오 밖인 B1 역할 두 개의 함수 권한 회수. 폐기용 로컬 전용."""
from pathlib import Path
import re
from suite_b1 import CAL, ROSTER, HERE, script, session
from suite9 import db


def main():
    if not __debug__ or Path.cwd() != HERE.parents[2] or Path.cwd().name != "backend-local":
        raise SystemExit("폐기용 backend-local 루트에서 일반 Python으로 실행")
    prefix, marker, _ = script().partition("savepoint col;")
    assert marker and "ROLLED_BACK" not in prefix
    sql = [prefix]
    names = []
    for role, who, call, guard in (
        ("gym_calendar_read", "1", CAL, "is_session_registered(uuid)"),
        ("gym_roster_read", "A", ROSTER, "is_session_admin(uuid)"),
    ):
        for func in ["check_actor(uuid,uuid,text,uuid)", guard, "request_actor()", "envelope_ok(jsonb)",
                     "envelope_fail(text)"] + (["utc_text(timestamptz)"] if who == "A" else []):
            owner = "gym_actor_check" if func.startswith(("check_actor", "is_session")) else "gym_deploy"
            test = call.replace(":'C'", "null") if func == "envelope_fail(text)" else call
            names.append(f"{role}.{func}")
            sql.append(fr"""savepoint fn;
set local role {owner};
revoke execute on function private.{func} from {role};
{session(who)}
\set ON_ERROR_STOP off
select {test} \g /dev/null
\echo FN {len(names)} :SQLSTATE
\set ON_ERROR_STOP on
rollback to fn;
release fn;""")
    sql.append("rollback;\n\\echo ROLLED_BACK")
    result = db("\n".join(sql))
    states = re.findall(r"^FN (\d+) (\w+)$", result, re.M)
    assert result.endswith("ROLLED_BACK") and len(states) == len(names) == 11
    for i, name in enumerate(names, 1):
        assert (str(i), "42501") in states, name
    print("B1 함수 회수 42501", len(states))


if __name__ == "__main__":
    main()
