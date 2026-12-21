-- =====================================================================================
-- V6 탈퇴·연결 종료 회원의 예약·대기 정리(V5 머리 주석의 "다음 단계 연결 지점: 11·12·38 해제와 탈퇴(34)의 예약 일괄 정리")
--   - 공용 정리 core.close_member_bookings(C, M, reason, t): 연결이 끝난(disconnected·withdrawn) M 의 미래 예약·대기를
--     05 6장 "일괄 정리와 승격" 순서로 정리한다. 해제 명령 11·12·38 은 아직 없으므로 이번에는 탈퇴(34)에만 연결하고,
--     11·12·38 을 만드는 단계는 run_command 안(같은 거래의 26 행이 대상 C 를 가리킴)에서 08 을 disconnected 로 바꾼 뒤
--     이 함수를 reason='disconnect' 로 부르면 된다.
--   - 탈퇴 연결 private.close_withdrawn_bookings(C, M, t)(소유 gym_command_exec, SECURITY DEFINER, EXECUTE 는 gym_withdrawal 만):
--     탈퇴는 실행 통로 밖(V4 2-10 주석)이라 26 행이 없다. 실행 소유자의 기존 정책(대상 = 같은 거래 26 행의 C)을 그대로 쓰도록
--     센터마다 system 문맥 행(operation='withdrawal_cleanup')을 넣고 정리 뒤 같은 거래에서 지운다. 회원 결과(25)는 쓰지 않는다.
--   - 34 request_withdrawal(소유 gym_withdrawal)을 같은 서명으로 다시 정의해, 08 을 withdrawn 으로 바꾼 직후 그때까지 active 였던
--     M 마다 위 정리를 부른다(05 5장 "active만 withdrawal 사본을 추가하고 같은 마감 규칙으로 정리한다").
-- 근거: docs/foundation/02-requirements.md 4.5 취소 가능 횟수·4.10 센터 연결 끊기·4.11 서비스 탈퇴,
--       docs/backend/04-table-specification.md "연결 해제와 탈퇴"·17 종료 코드, 05-database-functions.md 2장 6·5장 해제와 탈퇴·
--       6장 일괄 정리와 승격·8장 알림 종류, 06-security.md 내부 함수 표(core.close_bookings·core.disconnect)
--
-- 정리 규칙(문서 그대로)
--   1. 먼저 대상 C 의 t 기준 마감 대기를 정리한다(core.expire_waits). 대상 M 은 이미 active 가 아니어서 본인 알림(wait_ended)은
--      core.notify 가 만들지 않는다(05 2장 6 의 suppress_member_id 와 같은 효과). 다른 회원의 마감 대기는 평소처럼 알림이 간다.
--   2. M 의 남은 waiting(모두 t < 취소 마감)은 expired/reason 으로 닫는다(04 17 "자동 대기 종료는 expired"). 승격보다 먼저 뺀다.
--   3. M 의 confirmed 중 t < 취소 마감인 것은 cancelled/reason 으로 닫고, 횟수권은 원래 P 에 1회 복구(refund, 취소 델타 0)한다.
--      취소 한도는 쓰지 않고 한도 0 이어도 복구한다. 기간권은 원장 없음. 취소 마감이 지난 확정은 그대로 둔다(출석·결석 대상).
--   4. 자리가 난 회차를 (starts_at, id) 오름차순으로 한 번씩 core.promote_waitlist(같은 t)로 승격한다.
--   5. 사건(18)·원장(19)의 처리자는 자동 처리라 system 이다. 본인 건별 알림은 만들지 않는다(4.10 "건마다 알림을 만들지 않고").
--      관리자 해제의 요약 알림(disconnected)은 38 을 만드는 단계의 일이다.
-- 복구 경로: 36 approve_join 의 restore(탈퇴 M)·reconnect(해제 M)는 08 만 active 로 되돌리고 17 은 건드리지 않는다. 정리된 예약은
--   cancelled·expired(종료 상태)라 복구 뒤에도 되살아나지 않는다. 취소 마감 뒤 남긴 확정은 원래 정리 대상이 아니므로 그대로다.
-- =====================================================================================

-- 0. 실행 계정 확인(V1 과 같은 규칙)
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 역할을 만들 수 있는 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE.
do $$
begin
  execute format('grant gym_deploy, gym_command_exec, gym_withdrawal to %I with inherit false, set true', current_user);
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 26 문맥 행 추가 권한(실행 소유자). 탈퇴 정리용 system 행만 넣을 수 있다. 읽기·삭제는 V4 4-11 그대로.
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant insert (id, received_at, center_id, actor_kind, operation, request_id, arguments)
   on private.pending_commands to gym_command_exec;
create policy pending_commands_exec_cleanup_insert on private.pending_commands for insert to gym_command_exec
  with check (actor_kind = 'system' and operation = 'withdrawal_cleanup' and center_id is not null);

grant create on schema private to gym_command_exec, gym_withdrawal;
grant create on schema core to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 2. 공용 정리 core.close_member_bookings(소유 gym_command_exec, SECURITY INVOKER — 실행 소유자 문맥에서만 실행된다)
--    결과: {"cancelled":[B...], "ended_waits":[B...], "refunded":n, "kept":[B...]}. kept 는 취소 마감이 지나 남긴 앞으로의 확정
--    (관리자 해제 요약·미리보기 11 이 쓸 값). 같은 M 에 두 번 부르면 두 번째는 빈 결과다.
-- -------------------------------------------------------------------------------------
set role gym_command_exec;
create function core.close_member_bookings(p_center_id uuid, p_center_member_id uuid, p_reason text,
                                           p_now timestamptz)
  returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_status text;
  v_expected text;
  b app.bookings;
  p app.passes;
  v app.passes;
  v_class uuid;
  v_ended uuid[] := '{}';
  v_cancelled uuid[] := '{}';
  v_kept uuid[];
  v_refunded integer := 0;
begin
  if p_center_id is null or p_center_member_id is null or p_now is null or p_reason is null
     or p_reason not in ('disconnect', 'withdrawal') then
    raise exception 'close_member_bookings: 인자 오류' using errcode = '22023';
  end if;
  select cm.status into v_status from app.center_members cm
   where cm.center_id = p_center_id and cm.id = p_center_member_id;
  v_expected := case p_reason when 'withdrawal' then 'withdrawn' else 'disconnected' end;
  if v_status is null or v_status <> v_expected then
    raise exception 'close_member_bookings: 연결이 끝나지 않은 M(%)', coalesce(v_status, '없음') using errcode = '22023';
  end if;

  -- 1. 대상 C 의 마감 대기 정리(본인 알림은 M 이 active 가 아니라 만들어지지 않는다)
  perform core.expire_waits(p_center_id, p_now);

  -- 2. 본인 대기 종료(승격보다 먼저)
  for b in select bk.* from app.bookings bk join app.classes l on l.center_id = bk.center_id and l.id = bk.class_id
            where bk.center_id = p_center_id and bk.center_member_id = p_center_member_id and bk.status = 'waiting'
              and p_now < l.cancel_closes_at
            order by l.starts_at, l.id loop
    update app.bookings x set status = 'expired', closed_at = p_now, close_reason = p_reason
     where x.id = b.id and x.status = 'waiting';
    if not found then
      raise exception 'close_member_bookings: 대기 종료 실패';
    end if;
    perform core.record_booking_event('system', b.id, 'expire', b);
    v_ended := v_ended || b.id;
  end loop;

  -- 3. 취소 마감 전 확정 취소와 원래 P 복구(한도 사용 없음)
  for b in select bk.* from app.bookings bk join app.classes l on l.center_id = bk.center_id and l.id = bk.class_id
            where bk.center_id = p_center_id and bk.center_member_id = p_center_member_id and bk.status = 'confirmed'
              and p_now < l.cancel_closes_at
            order by l.starts_at, l.id loop
    update app.bookings x set status = 'cancelled', closed_at = p_now, close_reason = p_reason
     where x.id = b.id and x.status = 'confirmed';
    if not found then
      raise exception 'close_member_bookings: 확정 취소 실패';
    end if;
    perform core.record_booking_event('system', b.id, 'cancel', b);
    select * into strict p from app.passes x where x.id = b.pass_id for no key update;
    if p.kind = 'count' then
      v := p;
      v.remaining_uses := p.remaining_uses + 1;
      v.exhausted_on := null;
      perform core.apply_ledger('system', null, 'refund', b.id, p_reason, p, v);
      perform core.refresh_exhaustion(p.id, p_now);
      v_refunded := v_refunded + 1;
    end if;
    v_cancelled := v_cancelled || b.id;
  end loop;

  -- 4. 자리가 난 회차를 (starts_at, id) 순으로 한 번씩 승격
  for v_class in select l.id from app.classes l
                  where l.center_id = p_center_id
                    and l.id in (select bk.class_id from app.bookings bk where bk.id = any (v_cancelled))
                  order by l.starts_at, l.id loop
    perform core.promote_waitlist(p_center_id, v_class, p_now);
  end loop;

  select pg_catalog.array_agg(bk.id order by l.starts_at, l.id) into v_kept
    from app.bookings bk join app.classes l on l.center_id = bk.center_id and l.id = bk.class_id
   where bk.center_id = p_center_id and bk.center_member_id = p_center_member_id and bk.status = 'confirmed'
     and p_now < l.starts_at;
  return pg_catalog.jsonb_build_object('cancelled', pg_catalog.to_jsonb(v_cancelled),
                                       'ended_waits', pg_catalog.to_jsonb(v_ended),
                                       'refunded', v_refunded,
                                       'kept', pg_catalog.to_jsonb(coalesce(v_kept, '{}'::uuid[])));
end $$;

-- -------------------------------------------------------------------------------------
-- 3. 탈퇴 연결 private.close_withdrawn_bookings(소유 gym_command_exec, SECURITY DEFINER). 34 안에서만 불린다.
--    같은 거래에 다른 26 행이 있으면(실행 통로 안에서 잘못 불림) 정책 범위가 넓어지므로 거절한다.
-- -------------------------------------------------------------------------------------
create function private.close_withdrawn_bookings(p_center_id uuid, p_center_member_id uuid, p_now timestamptz)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_q uuid := pg_catalog.gen_random_uuid();
  v jsonb;
begin
  if p_center_id is null or p_center_member_id is null or p_now is null then
    raise exception 'close_withdrawn_bookings: 인자 오류' using errcode = '22023';
  end if;
  if exists (select 1 from private.pending_commands) then
    raise exception 'close_withdrawn_bookings: 다른 문맥 행이 있음' using errcode = '42501';
  end if;
  insert into private.pending_commands (id, received_at, center_id, actor_kind, operation, request_id, arguments)
  values (v_q, p_now, p_center_id, 'system', 'withdrawal_cleanup', pg_catalog.gen_random_uuid(),
          pg_catalog.jsonb_build_object('center_member_id', p_center_member_id::text));
  v := core.close_member_bookings(p_center_id, p_center_member_id, 'withdrawal', p_now);
  delete from private.pending_commands q where q.id = v_q;
  if not found then
    raise exception 'close_withdrawn_bookings: 문맥 행 정리 실패';
  end if;
  return v;
end $$;
revoke all on function private.close_withdrawn_bookings(uuid, uuid, timestamptz) from public;
grant execute on function private.close_withdrawn_bookings(uuid, uuid, timestamptz) to gym_withdrawal;
reset role;

-- -------------------------------------------------------------------------------------
-- 4. 34 request_withdrawal 다시 정의(소유 gym_withdrawal, 같은 서명이라 CREATE OR REPLACE 로 소유자·EXECUTE 유지).
--    V4 18-2 와 같고, 08 을 withdrawn 으로 바꾸기 전에 active M 목록을 센터 UUID 순으로 잡아 두었다가 바꾼 직후 정리한다.
--    잠금 순서(계정 → 01 → 관련 05 UUID 순)는 그대로이고 정리는 이미 잡은 05 아래에서 실행된다.
--    01 잠금을 V4 의 FOR UPDATE 에서 04 "잠금 순서" 2 의 FOR NO KEY UPDATE 로 고친다. FOR UPDATE 는 다른 거래가 센터를 잡은 채
--    탈퇴 회원에게 알림(21 → 01 FK 의 KEY SHARE)을 쓰는 승격(예: 다른 회원 취소로 이 회원의 대기가 승격)과 교착(40P01)했다.
--    NO KEY UPDATE 는 KEY SHARE 와 충돌하지 않고, 01 삭제는 관련 05 를 모두 잡은 뒤라 그 센터의 새 알림과 겹치지 않는다.
-- -------------------------------------------------------------------------------------
set role gym_withdrawal;
create or replace function private.request_withdrawal(p_now timestamptz, p_password_window_seconds integer)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_m record;
  v_deleted integer;
  v_centers uuid[];
  v_members uuid[];
  i integer;
begin
  if p_now is null or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'request_withdrawal: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  perform private.lock_account(s.account_id);
  select * into s from private.actor_session(p_now);
  if not private.is_recent(s.password_verified_at, p_password_window_seconds, p_now) then
    raise exception 'request_withdrawal: 최근 비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  select m.id, m.name, m.phone, m.birth_date, m.gender into v_m
    from app.members m where m.auth_user_id = s.account_id for no key update;
  if v_m.id is null then
    raise exception 'request_withdrawal: 가입 미완료' using errcode = 'GA008';
  end if;
  perform 1 from app.centers c
   where c.id in (select cm.center_id from app.center_members cm where cm.member_id = v_m.id
                  union select j.center_id from app.join_requests j where j.member_id = v_m.id)
   order by c.id for no key update;
  select pg_catalog.array_agg(cm.center_id order by cm.center_id), pg_catalog.array_agg(cm.id order by cm.center_id)
    into v_centers, v_members
    from app.center_members cm where cm.member_id = v_m.id and cm.status = 'active';
  insert into app.member_snapshots (center_id, center_member_id, name, phone, birth_date, gender, captured_at, reason,
                                    snapshot_no)
  select cm.center_id, cm.id, v_m.name, v_m.phone, v_m.birth_date, v_m.gender, p_now, 'withdrawal',
         coalesce((select pg_catalog.max(x.snapshot_no) from app.member_snapshots x where x.center_member_id = cm.id), 0) + 1
    from app.center_members cm where cm.member_id = v_m.id and cm.status = 'active';
  update app.center_members cm set status = 'withdrawn', member_id = null, sort_order = null, withdrawn_at = p_now
   where cm.member_id = v_m.id;
  for i in 1 .. coalesce(pg_catalog.array_length(v_centers, 1), 0) loop
    perform private.close_withdrawn_bookings(v_centers[i], v_members[i], p_now);
  end loop;
  delete from app.join_requests j where j.member_id = v_m.id and j.status = 'pending';
  delete from app.command_results r where r.actor_kind = 'member' and r.actor_id = v_m.id;
  delete from app.members m where m.id = v_m.id;
  delete from private.accounts a where a.id = s.account_id;
  get diagnostics v_deleted = row_count;
  if v_deleted <> 1 then
    raise exception 'request_withdrawal: 계정 삭제 실패' using errcode = 'GA005';
  end if;
end $$;
reset role;

-- private·core CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_command_exec, gym_withdrawal;
revoke create on schema core from gym_command_exec;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_command_exec, gym_withdrawal to %I with inherit false, set false', current_user);
end $$;
