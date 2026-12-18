"""폐기 가능한 backend-local 전용. 작업 10의 시드, 실제 RPC와 정리 절차를 사용한다."""
import json
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "journey-10"))
from multi10 import c, check, common, db, fixture, rid, run_local
from multi8 import get_term

other = common.ids["C2"]


def inject(sql):
    # 시각·장벽·관찰 장애를 만드는 시험 전용 연결. 업무 호출은 별도 역할에서 실행한다.
    p = subprocess.run(["docker", "exec", "-i", common.container, "psql", "-XqAt",
                        "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
                       input=sql.encode(), capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.decode()[:300])
    return p.stdout.decode().strip()


def marker(n):
    common.wait(f"select exists(select from pg_locks where classid=75072 and objid={n} and granted)")


def expiry(center=c):
    return common.op("center_jobs", f"private.expire_waits('{center}')->>'command_id'")


def control(expr):
    return json.loads(common.op("commands", "private." + expr))


def snapshot():
    return db("""select id,operation,received_at,arrival_vxid,accept_seq
        from private.pending_commands order by received_at,arrival_vxid collate "C" """)


def claims(q):
    return db(f"""select json_build_object('role','authenticated','sub',auth_user_id,'session_id',session_id)
        from private.pending_commands where id='{q}'""")


def effects(lesson, a, b, key, when):
    check("25 한 건", db(f"""select count(*)=1 and bool_and(result_code='OK' and result_ref='{a}')
        from app.command_results where request_id='{key}'""") == "t")
    check("원 t 취소와 같은 B 승격", db(f"""select count(*)=2 from app.bookings
        where (id='{a}' and status='cancelled' and closed_at='{when}') or
        (id='{b}' and status='confirmed' and confirmed_via='automatic' and confirmed_at='{when}')""") == "t")
    check("원장 단일 효과", db(f"""select count(*) filter(where booking_id='{a}' and kind='refund' and cancels_delta=-1)=1
        and count(*) filter(where booking_id='{a}' and kind='debit')=1
        and count(*) filter(where booking_id='{b}' and kind='debit')=1 and count(*)=3
        from app.pass_ledger where booking_id in ('{a}','{b}')""") == "t")
    check("알림과 발송 대기", db(f"""select count(*)=3 and count(distinct f.id)=3
        and count(distinct f.kind)=3 and bool_and(o.status='pending') and count(o.notification_id)=3
        from app.notifications f left join app.push_outbox o on o.notification_id=f.id
        where f.class_id='{lesson}'""") == "t")
    check("미결 없음", not snapshot())


def fixed(pool):
    lesson, _, passes, call, submit, execute, enter = fixture(pool)
    start = common.count
    early, late, key = rid(), rid(), rid()
    # 직전 한국 16시를 D로 한다. 함수의 실제 시계 판독 뒤 26 INSERT에서만 덮어쓴다.
    d = db("""select ((clock_timestamp() at time zone 'Asia/Seoul' - interval '16 hours')::date
        + time '16:00') at time zone 'Asia/Seoul'""")
    extra = rid()
    inject(f"""begin;
      delete from private.command_center_state where center_id='{c}';
      update app.classes set cancel_closes_at='{d}',booking_closes_at='{d}' where id='{lesson}';
      insert into app.classes(id,center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,
        capacity,wait_capacity,opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
      select '{extra}',center_id,class_type_id,'오픈',description,instructor_name,ends_at,ends_at+interval '1 hour',
        1,1,'{d}',starts_at,starts_at,remind_at,true from app.classes where id='{lesson}';
      create function private.g1_time() returns trigger language plpgsql set search_path='' as $$
      begin
        new.received_at := '{d}'::timestamptz + case
          when new.center_id='{other}' then interval '-1 second'
          when new.request_id='{key}' then interval '-500 milliseconds'
          when new.request_id='{early}' then interval '-500 milliseconds'
          when new.request_id='{late}' or new.operation='expire_waits' then interval '0'
          when new.operation='join_waitlist' then interval '-3 seconds'
          else interval '-4 seconds' end;
        if new.request_id='{key}' then
          perform pg_advisory_xact_lock(75072,1);
          perform pg_sleep(5);
        end if;
        return new;
      end $$;
      create trigger g1_time before insert on private.pending_commands
        for each row execute function private.g1_time();
      commit;""")
    a = enter(0, "book_class")
    b = enter(1, "join_waitlist")
    hold = pool.submit(inject, f"""begin; set local role gym_op_center_jobs;
        select private.expire_waits('{other}')->>'state';
        select pg_advisory_xact_lock(75072,2); select pg_sleep(7); rollback;""")
    marker(2)
    first = pool.submit(submit, 0, "cancel_booking", key, booking_id=a)
    marker(1)
    opening = submit(0, "book_class", early, class_id=extra, pass_id=passes[0])
    s2 = expiry()
    after = submit(0, "book_class", late, class_id=lesson, pass_id=passes[0])
    check("미기록 23과 타 센터 두 잠금 관찰", db(f"""select count(*)=3 and bool_and(
        (select count(*) from pg_locks l join pg_locks m using(pid)
        where l.locktype='virtualxid' and l.granted and l.virtualxid=any(q.observed_vxids)
        and m.classid=75072 and m.objid in (1,2) and m.granted)=2)
        from private.pending_commands q where request_id<>'{key}' and not exists
        (select from private.pending_commands where request_id='{key}')""") == "t")
    check("후행 X7·S1 정지", execute(0, after)["data"]["state"] == "PENDING"
          and execute(0, opening)["data"]["state"] == "PENDING" and common.drain()["state"] == "IDLE")
    q = first.result()
    check("타 센터 롤백", hold.result() == "ACCEPTED")
    rows = snapshot()
    print(rows)
    ordered = [r.split("|")[0] for r in rows.splitlines()]
    check("네 Q 순서", set(ordered[:2]) == {q, opening} and set(ordered[2:]) == {s2, after})
    check("경계 시각", db(f"""select count(*)=4 and bool_and(received_at='{d}'::timestamptz -
        case id when '{q}' then interval '500 ms' when '{opening}' then interval '500 ms'
        else interval '0' end) from private.pending_commands""") == "t")
    inject("drop trigger g1_time on private.pending_commands; drop function private.g1_time()")
    if ordered[0] == opening:
        check("오픈 전", execute(0, opening)["error"]["code"] == "NOT_OPEN")
        rows = snapshot()
    actor = db(f"select actor_id from private.pending_commands where id='{q}'")
    for name, lock in [
        ("키", f"""select pg_advisory_xact_lock(72002,('x'||left(encode(sha256(convert_to(
            'member|{actor}|cancel_booking|{key}','UTF8')),'hex'),8))::bit(32)::int)"""),
        ("회원", f"select id from app.members where id='{actor}' for no key update")
    ]:
        holder = pool.submit(inject, f"""begin; {lock}; select pg_advisory_xact_lock(75072,5);
            select pg_sleep(4); rollback;""")
        marker(5)
        t0 = time.monotonic()
        response = execute(0, q)
        seconds = time.monotonic() - t0
        check(name + " 잠금", 2 <= seconds < 4 and
              ((response.get("data") or {}).get("state") == "PENDING" or
               (response.get("error") or {}).get("code") == "TEMPORARILY_UNAVAILABLE"), round(seconds, 3))
        check(name + " 후행 차단", execute(0, after)["data"]["state"] == "PENDING" and snapshot() == rows)
        holder.result()
    # 처리 거래 전체를 한 번 되돌리고 같은 Q를 S1에 넘긴다.
    rolled = db(f"""begin; set local request.jwt.claims='{claims(q)}';
        set local role authenticated; select api.process_command('{q}'); rollback;""")
    check("실행 롤백", (json.loads(rolled).get("data") or {}).get("state") == "DONE"
          and snapshot() == rows and db(f"""select not exists(select from app.command_results where request_id='{key}')
          and not exists(select from app.pass_ledger where booking_id='{b}')
          and (select count(*) from app.notifications where class_id='{lesson}')=1""") == "t")
    common.finish(q)
    if ordered[1] == opening:
        check("오픈 전", execute(0, opening)["error"]["code"] == "NOT_OPEN")
    for command in ordered[2:]:
        if command == s2:
            common.finish(s2)
        else:
            check("마감 정각", execute(0, after)["error"]["code"] == "BOOKING_CLOSED")
    check("재전송", execute(0, submit(0, "cancel_booking", key, booking_id=a))["data"]["result"]["booking_id"] == a)
    effects(lesson, a, b, key, db(f"select '{d}'::timestamptz-interval '500 ms'"))
    print("고정", common.count - start)

def realtime(pool):
    lesson, day, passes, call, submit, execute, enter = fixture(pool)
    start = common.count
    a = enter(0, "book_class")
    b = enter(1, "join_waitlist")
    key = rid()
    # API 풀 밖에서 한 클래스 표를 잠가 조회 10개로 실제 풀을 포화시킨다.
    db(f"update app.classes set cancel_closes_at=clock_timestamp()+interval '2 seconds' where id='{lesson}'")
    hold = pool.submit(inject, """begin; lock app.classes in access exclusive mode;
        select pg_advisory_xact_lock(75072,3); select pg_sleep(4); rollback;""")
    marker(3)
    with ThreadPoolExecutor(11) as workers:
        reads = [workers.submit(call, 0, "list_classes", center_id=c, day=day) for _ in range(10)]
        waiting = """select count(distinct pid)=10 from pg_locks where relation='app.classes'::regclass
            and not granted and mode='AccessShareLock'"""
        common.wait(waiting, 3)
        sent = db("select clock_timestamp()")
        post = workers.submit(submit, 0, "cancel_booking", key, booking_id=a)
        time.sleep(.15)
        check("풀 대기 중", not post.done() and db(waiting) == "t" and not snapshot())
        q = post.result()
        check("풀 점유 조회", all(r.result()["ok"] for r in reads))
    hold.result()
    delay = db(f"""select extract(epoch from q.received_at-'{sent}'::timestamptz),
        extract(epoch from q.received_at-x.cancel_closes_at) from private.pending_commands q,
        app.classes x where q.id='{q}' and x.id='{lesson}' and '{sent}'<x.cancel_closes_at""")
    original = snapshot()
    print("풀", original, delay)
    check("정각 대조 거래", db(f"""begin;
        update app.classes set cancel_closes_at=(select received_at from private.pending_commands where id='{q}')
          where id='{lesson}';
        set local request.jwt.claims='{claims(q)}'; set local role authenticated;
        select api.process_command('{q}')#>>'{{error,code}}'; rollback;""") == "CANCEL_CLOSED"
          and snapshot() == original)
    check("진입 전 지연", bool(delay) and float(delay.split('|')[1]) >= 0
          and execute(0, q)["error"]["code"] == "CANCEL_CLOSED")
    check("거절 정리 롤백", db(f"select status='waiting' from app.bookings where id='{b}'") == "t")
    common.finish(expiry())
    check("정리만 한 번", db(f"""select (select count(*)=1 and bool_and(result_code='CANCEL_CLOSED')
        from app.command_results where request_id='{key}') and (select status='expired' from app.bookings where id='{b}')
        and (select count(*)=1 from app.pass_ledger where booking_id in ('{a}','{b}'))
        and (select count(*)=2 and count(*) filter(where kind='wait_ended')=1
             from app.notifications where class_id='{lesson}')""") == "t")
    print("실제 풀", common.count - start)


def recovery(pool):
    lesson, _, passes, call, submit, execute, enter = fixture(pool)
    start = common.count
    a = enter(0, "book_class")
    b = enter(1, "join_waitlist")
    key = rid()
    q = submit(0, "cancel_booking", key, booking_id=a)
    user = claims(q)
    original = snapshot()
    check("관찰 권한 상실과 복원", inject(f"""begin;
        revoke select on pg_catalog.pg_locks from public;
        set local request.jwt.claims='{user}'; set local role authenticated;
        select api.cancel_booking('{a}','{rid()}')#>>'{{error,code}}'; rollback;""") == "TEMPORARILY_UNAVAILABLE"
          and snapshot() == original and db("select has_table_privilege('gym_command_accept','pg_locks','select')") == "t")
    print("확정", original)
    when = original.split('|')[2]
    boundary = int(original.split('|')[-1])
    # 장기 보유 중인 다른 거래의 번호를 관찰 목록에 주입한다. 실제 번호 순환은 아니다.
    holder = pool.submit(db, "begin; select pg_advisory_xact_lock(75072,4); select pg_sleep(4); rollback;")
    marker(4)
    inject(f"""update private.pending_commands set observed_vxids=array[
        (select l.virtualxid from pg_locks l join pg_locks m using(pid)
         where l.locktype='virtualxid' and l.granted and m.classid=75072 and m.objid=4)]
        where id='{q}'""")
    check("재사용 대기", common.drain()["pending"] == 1 and execute(0, q)["data"]["state"] == "PENDING")
    # H11을 독립 거래에서 모의하고 관찰 종료 전과 후를 구분한다.
    collision = f"""begin;
        insert into private.pending_commands(received_at,arrival_vxid,observed_vxids,epoch,accept_seq,
            center_id,actor_kind,operation,request_id,arguments)
        select received_at,arrival_vxid,'{{}}',epoch,999999,'{other}','system','expire_waits',gen_random_uuid(),'{{}}'
            from private.pending_commands where id='{q}';
        set local request.jwt.claims='{user}'; set local role authenticated;
        select api.process_command('{q}')#>>'{{data,state}}'; reset role;
        select halted||':'||coalesce(halt_reason,'') from private.command_control; rollback;"""
    check("H11 관찰 중 대조", inject(collision).splitlines() == ["PENDING", "false:"])
    holder.result()
    common.wait(f"""select not exists(select from pg_locks l, private.pending_commands p
        where p.id='{q}' and l.locktype='virtualxid' and l.granted and l.virtualxid=any(p.observed_vxids))""")
    check("H11 관찰 종료", inject(collision).splitlines() == ["PENDING", "true:pair_collision"])
    check("고점 표본", json.loads(common.op("drain", "private.watch_clock()"))["state"] == "OK"
          and db("select clock_hwm_seq from private.command_control") == str(boundary))
    duplicate = submit(0, "cancel_booking", key, booking_id=a)
    suspect = rid()
    uncertain = submit(1, "cancel_wait", suspect, booking_id=b)
    print("격리 전", snapshot())
    check("격리 대상", len({q, duplicate, uncertain}) == 3 and len(snapshot().splitlines()) == 3)
    inject("update private.command_control set clock_hwm=clock_timestamp()+interval '5 seconds'")
    check("시계 역행 모의", json.loads(common.op("drain", "private.watch_clock()"))["reason"] == "clock_regression"
          and control("resume_commands(null)")["why"] == "clock_behind_hwm")
    check("중단", common.drain()["state"] == "HALTED" and
          call(0, "cancel_booking", request_id=rid(), booking_id=a)["error"]["code"] == "TEMPORARILY_UNAVAILABLE")
    common.wait("select clock_timestamp()>clock_hwm and not pg_is_in_recovery() from private.command_control")
    check("처분 없는 재개 거절", control("resume_commands(null)")["why"] == "suspects_need_disposition")
    result = control("resume_commands('reject_uncertain')")
    check("수동 재개", result["state"] == "RESUMED" and result["merged"] == result["rejected_uncertain"] == 1
          and snapshot() == original)
    check("격리 25", db(f"""select count(*)=1 and bool_and(request_id='{suspect}' and result_code='ORDER_UNCERTAIN')
        from app.command_results where request_id in ('{key}','{suspect}')""") == "t")
    common.finish(q)
    effects(lesson, a, b, key, when)
    print("복구", common.count - start)

def scope(pool):
    lesson, _, passes, call, submit, execute, _ = fixture(pool)
    start = common.count
    term = get_term()
    second = "00000000-0000-4000-8000-00000c000002"
    key = rid()
    first = submit(0, "request_join", key, center_id=second, term_id=term)
    later = submit(0, "request_join", key, center_id=c, term_id=term)
    print("센터 간", snapshot())
    check("다른 센터 같은 키", execute(0, later)["data"]["state"] == "PENDING")
    common.finish(first)
    check("다른 본문", execute(0, later)["error"]["code"] == "REQUEST_CONFLICT" and
          db(f"""select count(*)=1 and bool_and(result_code='OK') from app.command_results
              where request_id='{key}'""") == "t")
    prior = expiry(other)
    barrier = rid()
    actor = db(f"""select m.id,m.auth_user_id,s.id from app.members m join auth.sessions s on s.user_id=m.auth_user_id
        join app.join_requests j on j.member_id=m.id where j.center_id='{second}' limit 1""").split("|")
    inject(f"""insert into private.pending_commands(id,received_at,arrival_vxid,observed_vxids,epoch,
        accept_seq,center_id,actor_kind,actor_id,auth_user_id,session_id,reauthenticated_at,operation,request_id,arguments)
        values('{barrier}',clock_timestamp(),'1/1','{{}}',pg_postmaster_start_time(),
        nextval('private.command_accept_seq'),null,'member','{actor[0]}','{actor[1]}',
        '{actor[2]}',now(),'request_withdrawal',gen_random_uuid(),'{{}}')""")
    one = submit(0, "book_class", class_id=lesson, pass_id=passes[0])
    two = expiry(other)
    print("장벽", snapshot())
    common.finish(prior)
    held = common.drain()
    check("두 센터 장벽", held["state"] == "IDLE" and held["forward"] == 1 and held["pending"] == 2
          and len(snapshot().splitlines()) == 3 and execute(0, one)["data"]["state"] == "PENDING")
    inject(f"delete from private.pending_commands where id='{barrier}' and operation='request_withdrawal'")
    common.finish(one)
    common.finish(two)
    check("장벽 제거 뒤 소진", not snapshot())
    print("공통", common.count - start)
    # 독립 키 12개를 한 센터에 집중시킨다. 실행 시간은 검산 연결·Docker 기동 비용과 분리한다.
    start = common.count
    keys = [rid() for _ in range(12)]
    before = time.monotonic()
    qs = list(pool.map(lambda k: submit(0, "request_join", k, center_id=c, term_id=term), keys))
    accepted = time.monotonic() - before
    rows = snapshot()
    print("부하", rows)
    order = [row.split('|')[0] for row in rows.splitlines()]
    check("12 Q", len(order) == len(set(qs)) == len(keys) and set(order) == set(qs))
    check("후행 차단", execute(0, order[-1])["data"]["state"] == "PENDING")
    before = time.monotonic()
    codes = [execute(0, q)["error"]["code"] for q in order]
    elapsed = time.monotonic() - before
    print("센터 12개 접수·실행 초", round(accepted, 3), round(elapsed, 3), set(codes))
    ids = ",".join(f"'{k}'" for k in keys)
    check("25와 Q", set(codes) == {"STATE_CHANGED"} and not snapshot() and db(f"""select count(distinct request_id)=12
        and count(*)=12 and bool_and(result_code='{codes[0]}') from app.command_results
        where request_id in ({ids})""") == "t")
    print("부하", common.count - start)


if __name__ == "__main__":
    scenarios = {fn.__name__: fn for fn in (fixed, realtime, recovery, scope)}
    if not __debug__ or Path.cwd() != here.parents[2] or Path.cwd().name != "backend-local":
        raise SystemExit("폐기용 backend-local 루트에서 일반 Python으로 실행")
    if subprocess.check_output([common.cli, "--version"], stderr=subprocess.DEVNULL).decode().strip() != "3.6.0":
        raise SystemExit("CLI 3.6.0 필요")
    for name in sys.argv[1:] or scenarios:
        if db("""select (select count(*)=18 and max(version)='20261218091417'
          from supabase_migrations.schema_migrations) and not exists(select from app.bookings)
          and not exists(select from auth.users) and not exists(select from private.pending_commands)
          and not exists(select from app.command_results) and not exists(select from pg_extension where extname='pg_cron')
          and exists(select from private.command_control where not halted and epoch=pg_postmaster_start_time())""") != "t":
            raise SystemExit("빈 로컬 초기화 필요")
        run_local(scenarios[name])
