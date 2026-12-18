"""폐기용 로컬 전용. 작업 10 준비와 로컬 Auth 시험 번호만 사용하고 끝에서 초기화한다."""
from datetime import date, timedelta
from pathlib import Path
import re
import sys
import uuid

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "journey-10"))
from multi10 import fixture, db, c, common, check, rpc, run_local


def operator(sql):
    db(f"""begin;
    grant gym_op_admin to postgres with inherit false,set true;
    set local role gym_op_admin;
    select {sql};
    reset role;
    grant gym_op_admin to postgres with inherit false,set false;
    commit;""")


def local_admin(index, center):
    config = Path("supabase/config.jsonc").read_text(encoding="utf8")
    numbers = re.findall(r'"(\d+)"\s*:\s*"(\d+)"', config.split('"test_otp"')[1].split("}")[0])
    phone, otp = numbers[index]
    common.post("auth/v1/otp", {"phone": phone, "create_user": True})
    db(f"""update auth.users set raw_app_meta_data=raw_app_meta_data || '{{"gym_admin":true}}'::jsonb
           where phone='{phone}';""")
    auth = common.post("auth/v1/verify", {"phone": phone, "token": otp, "type": "sms"})
    user, teacher = uuid.UUID(auth["user"]["id"]), uuid.uuid4()
    assert auth["user"]["app_metadata"]["gym_admin"] is True
    operator(f"private.grant_admin('{center}','{user}','{teacher}')")
    return auth["access_token"], teacher


def scenario(pool):
    lesson, day, passes, call, _, _, _ = fixture(pool)
    other = common.ids["C2"]
    admin, teacher = local_admin(2, c)
    peer, peer_id = local_admin(3, other)
    start = common.count
    d = date.fromisoformat(day)

    def calendar(i, center=c, end=5):
        return call(i, "get_calendar", center_id=center, from_date=str(d+timedelta(days=2)),
                    until_date=str(d+timedelta(days=end)))

    def roster(token, lesson_id, center=c):
        return rpc(token, "get_class_roster", center_id=center, class_id=lesson_id)

    def denied(name, response, code="ACCESS_DENIED"):
        check(name, response["error"]["code"] == code)

    # 실제 두 발급과 연결하되 상태 조합은 SQL 시험과 동일한 합성 행이다.
    rows, marker, _ = (here / "fixtures.sql").read_text(encoding="utf8").partition("create function pg_temp.boundary")
    assert marker
    waiting = db(fr"""begin;
    grant gym_deploy to postgres with inherit false,set true;
    set local role gym_deploy;
    grant insert on app.classes,app.bookings to postgres;
    reset role;
    select '{lesson}' l,'{c}' "C",'{day}' d,'{teacher}' teacher,'{passes[0]}' pa,'{passes[1]}' pb \gset
    select center_member_id ma from app.passes where id=:'pa' \gset
    select center_member_id mb from app.passes where id=:'pb' \gset
    {rows}
    select :'a6';
    set local role gym_deploy;
    revoke insert on app.classes,app.bookings from postgres;
    revoke update(status,sort_order,disconnected_at) on app.center_members from postgres;
    reset role;
    grant gym_deploy to postgres with inherit false,set false;
    commit;""")
    waiting = str(uuid.UUID(waiting))
    first = {"day": str(d+timedelta(days=2)), "marks": ["present", "absent", "confirmed"]}
    last = {"day": str(d+timedelta(days=4)), "marks": ["waiting"]}
    check("회원 1 정렬·중복·세 표시", calendar(0)["data"] == [first, last])
    check("회원 2 격리", calendar(1)["data"] == [last])
    check("상한 제외", calendar(0, end=4)["data"] == [first])
    denied("미등록", calendar(0, other))
    denied("회원 명단", call(0, "get_class_roster", center_id=c, class_id=lesson))
    denied("관리자 달력", rpc(admin, "get_calendar", center_id=c, from_date=day, until_date="9999-12-31"))
    denied("타 관리자", roster(peer, lesson))
    denied("소속 외 수업", roster(peer, lesson, other))
    denied("소속 외 센터", roster(admin, lesson, other))
    check("두 번째 센터", roster(peer, common.ids["L1"], other)["data"]["waiting"] == [])
    for key, target, order, numbers in (
        ("confirmed", lesson, ["03", "04"], ["7", None]),
        ("waiting", waiting, ["02", "01"], ["2", "9007199254740993"]),
    ):
        data = roster(admin, target)["data"]
        check("명단 키", set(data) == {"class_id", "class_type_id", "starts_at", "ends_at", "confirmed", "waiting"}
              and data["class_id"] == target and len(data["confirmed"] + data["waiting"]) == 2)
        entries = data[key]
        check(key, [x["booking_id"][-2:] for x in entries] == order and
              [x["wait_no"] for x in entries] == numbers and all(
                  set(x) == {"booking_id", "center_member_id", "pass_id", "status", "attendance", "wait_no"}
                  and x["status"] == key for x in entries))
    db(f"""begin;
    grant gym_deploy to postgres with inherit false,set true;
    set local role gym_deploy;
    grant update(opens_at,booking_closes_at,cancel_closes_at) on app.classes to postgres;
    grant update(status,sort_order,disconnected_at) on app.center_members to postgres;
    reset role;
    update app.classes set opens_at=now()-interval '1 day',booking_closes_at=now()-interval '2 hours',
      cancel_closes_at=now()-interval '1 hour' where id='{waiting}';
    update app.center_members set status='disconnected',sort_order=null,disconnected_at=now()
      where id=(select center_member_id from app.passes where id='{passes[0]}');
    set local role gym_deploy;
    revoke update(opens_at,booking_closes_at,cancel_closes_at) on app.classes from postgres;
    revoke update(status,sort_order,disconnected_at) on app.center_members from postgres;
    reset role;
    grant gym_deploy to postgres with inherit false,set false;
    commit;""")
    check("마감 후 양쪽 제외", calendar(1)["data"] == [] and roster(admin, waiting)["data"]["waiting"] == [])
    denied("등록 해제", calendar(0))
    operator(f"private.revoke_admin('{c}','{teacher}')")
    denied("관리 회수", roster(admin, lesson))
    db(f"""delete from auth.sessions where user_id in (
        select auth_user_id from app.center_admins where id='{peer_id}'
        union select m.auth_user_id from app.members m join app.center_members cm on cm.member_id=m.id
          join app.passes p on p.center_member_id=cm.id where p.id='{passes[1]}');""")
    denied("회원 종료", calendar(1), "SESSION_INVALID")
    denied("관리 종료", roster(peer, common.ids["L1"], other), "SESSION_INVALID")
    print("B1 REST", common.count-start)


if __name__ == "__main__":
    if not __debug__ or Path.cwd().name != "backend-local" or Path.cwd() != here.parents[2]:
        raise SystemExit("폐기용 backend-local 루트에서 일반 Python으로 실행")
    run_local(scenario)
