-- =====================================================================================
-- 8단계 여정 작업 6: 업무 거래 기반
--   표   14 app.passes, 15 app.pass_class_types, 16 app.pass_holds, 17 app.bookings, 18 app.booking_events,
--        19 app.pass_ledger(사건과 잔여 원장과 그 FK 부모), 22 app.notification_preferences, 23 app.push_devices,
--        24 app.push_outbox. 21 app.notifications 에 (C,pass_id)→14 FK 추가(작업 4 결정 1·인계 8절 2)
--   함수 사건 core.record_booking_event, 잔여 원장 core.apply_ledger, 마감 대기 정리 core.expire_due_waits(모두 상속 INVOKER,
--        EXECUTE 부여 대상 없음: 호출자는 작업 7 의 실행 소유자),
--        알림 내역과 적격 기기별 발송 대기 생성 core.notify(생성 전용 정의자 gym_notify),
--        발송 대상 세션 판정 private.member_session_valid(검사 소유자),
--        32 register_device(기기 등록 정의자 gym_device_write) 와 X8 의 register_device 결과 조회
-- 근거: docs/plan/stages/08-backend.md 작업 6 행(:25), docs/backend/04(:321-500·:524-617), 05(:220·:224-229·:259-273·:290·
--       :312-327·:349), 06(:149-155·:164-176·:265-267·:338-340), 07(:14·:267·:284·:404)
-- 범위 결정(2026-12-18 오케스트레이터, 기록 docs/backend/evidence/2026-12-18-journey-6.md 1절)
--   1 가) 14~19 여섯 표를 04 제약대로 만든다. RLS 기본 거절·FORCE, 회원·관리자·운영 권한 0. 쓰기 경로(발급·예약·홀딩·승격)는
--         작업 9·10. 내부 함수는 사건·원장·마감 대기 정리만(상속). 21→14 FK 는 이 파일에서, 21→20 FK 는 20 을 만들 때.
--   2 가) core.notify 는 공통 경로와 원인 표가 있는 9종(registration·disconnected·booked·promoted·booking_cancelled·
--         wait_ended·class_cancelled·pass_issued·pass_changed). class_reminder·pass_expiring·announcement 는 해당 작업에서.
--   3)    24 는 04 열 그대로(Expo 접수번호·영수증 상태는 S8·영수증 작업 때 별도 private 표). 23 에 token_kind(expo 만)를 두고
--         32 는 Expo 푸시 토큰 형식(ExponentPushToken[…]·ExpoPushToken[…])만 받는다(사용자 결정 1 의 가·라).
--   4)    발송 주기·예약 작업·Edge·확장은 만들지 않는다(08:100 후속 묶음).
--
-- 실행 주체: postgres. docs/backend/local-setup.md#migration-rules 를 따른다.
--   SET 켜기(이 파일에서 SET ROLE 로 쓰는 역할만) → 작업 → 끄기(같은 파일·같은 거래).
--   함수를 만드는 소유자에게만 private·core CREATE 를 임시로 주고 같은 거래에서 회수한다.
--
-- 새 역할(모두 NOLOGIN·NOINHERIT·NOBYPASSRLS)
--   gym_notify        core.notify 소유(06:267 생성 전용). 원인 판정 열 읽기, 21·24 추가. 토큰(23.token)·점유·발송 권한 없음(06:338)
--   gym_device_write  32 register_device 진입점 소유(06:154 기기 등록). 01 잠금, 23 등록·교체·인계, 25 결과
--
-- 오류 표기
--   앱 RPC(api.*)는 07 1절 봉투. 내부 함수(core.*)의 불변식 위반은 SQLSTATE GT500(호출 거래 전체 롤백),
--   지원하지 않는 종류·필수 인자 누락은 22023.
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
  end if;
  -- 21→14 FK 를 더하기 전 확인(작업 4 인계 8절 2): pass_id 가 있는 21 행이 있으면 14 가 비어 있어 FK 가 깨진다.
  if exists (select 1 from app.notifications n where n.pass_id is not null) then
    raise exception '21 에 pass_id 가 있는 행이 있어 21→14 FK 를 더할 수 없음';
  end if;
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 역할(있으면 속성만 확인)
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_notify', 'gym_device_write'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 %의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
end $$;

-- [SET 켜기] 이 파일에서 SET ROLE 로 쓰는 역할만. 끝에서 끈다.
grant gym_deploy, gym_actor_check, gym_member_read, gym_notify, gym_device_write
   to postgres with inherit false, set true;

-- 함수를 만드는 새 역할별 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2, SET ROLE 뒤 실행)
set role gym_notify;       alter default privileges revoke execute on functions from public; reset role;
set role gym_device_write; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 스키마 권한(06 배포 기준 3: 소유자는 참조 스키마 USAGE. 자기 함수가 있는 스키마 포함, 작업 4 결정 20)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant usage on schema app, private, core to gym_notify;
grant usage on schema app, private to gym_device_write;

-- -------------------------------------------------------------------------------------
-- 3. 14 passes(변경형, 04:321-343). 현재 값은 읽기에 쓰고 19 의 증감 합으로 검산한다
-- -------------------------------------------------------------------------------------
create table app.passes (
  id                uuid not null default pg_catalog.gen_random_uuid(),
  center_id         uuid not null,
  center_member_id  uuid not null,
  issued_by         uuid not null,
  name              text not null,
  kind              text not null,
  starts_on         date not null,
  ends_on           date not null,
  revoked_at        timestamptz,
  total_uses        integer,
  remaining_uses    integer,
  cancel_limit      integer,
  cancels_left      integer,
  hold_days_limit   integer not null,
  hold_days_left    integer not null,
  hold_count_limit  integer not null,
  holds_left        integer not null,
  exhausted_on      date,
  limit_unit        text,
  limit_count       integer,
  created_at        timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at        timestamptz not null,
  constraint passes_pkey primary key (id),
  constraint passes_center_id_id_key unique (center_id, id),
  constraint passes_center_id_center_member_id_id_key unique (center_id, center_member_id, id),
  constraint passes_member_fkey foreign key (center_id, center_member_id)
    references app.center_members (center_id, id) on delete restrict,
  constraint passes_issued_by_fkey foreign key (center_id, issued_by)
    references app.center_admins (center_id, id) on delete restrict,
  constraint passes_period_check check (starts_on <= ends_on),
  constraint passes_kind_check check (kind in ('count', 'unlimited')),
  -- count 는 전체·잔여 필수, unlimited 는 둘 다 없음. 존재하는 쌍은 0 ≤ 잔여 ≤ 전체(04:340)
  constraint passes_uses_check check (
    (kind = 'count' and total_uses is not null and remaining_uses is not null and 0 <= remaining_uses and remaining_uses <= total_uses)
    or (kind = 'unlimited' and total_uses is null and remaining_uses is null)),
  -- 취소는 쌍으로 비면 무제한, 있으면 0 ≤ 잔여 ≤ 한도
  constraint passes_cancels_check check (
    (cancel_limit is null and cancels_left is null)
    or (cancel_limit is not null and cancels_left is not null and 0 <= cancels_left and cancels_left <= cancel_limit)),
  constraint passes_hold_days_check check (0 <= hold_days_left and hold_days_left <= hold_days_limit),
  constraint passes_holds_check check (0 <= holds_left and holds_left <= hold_count_limit),
  -- 소진일이 있으면 count 이고 잔여 0
  constraint passes_exhausted_check check (exhausted_on is null or (kind = 'count' and remaining_uses = 0)),
  -- P0 제한 단위·횟수는 둘 다 NULL
  constraint passes_limit_p0_check check (limit_unit is null and limit_count is null)
);
create index passes_center_member_id_ends_on_idx on app.passes (center_member_id, ends_on);
create index passes_ends_on_idx on app.passes (ends_on) where revoked_at is null;
comment on table app.passes is '14 발급 수강권(변경형). 작업 6 은 표·제약만, 쓰기 경로(발급 45 등)는 작업 9 이후. 잔여는 core.apply_ledger 로만 19 와 함께 바꾼다';
create trigger passes_set_row_timestamps before insert or update on app.passes
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 4. 15 pass_class_types(추가형, 04:347-359)
-- -------------------------------------------------------------------------------------
create table app.pass_class_types (
  center_id      uuid not null,
  pass_id        uuid not null,
  class_type_id  uuid not null,
  created_at     timestamptz not null default pg_catalog.clock_timestamp(),
  constraint pass_class_types_pkey primary key (pass_id, class_type_id),
  constraint pass_class_types_pass_fkey foreign key (center_id, pass_id)
    references app.passes (center_id, id) on delete restrict,
  constraint pass_class_types_class_type_fkey foreign key (center_id, class_type_id)
    references app.class_types (center_id, id) on delete restrict
);
comment on table app.pass_class_types is '15 허용 수업 종류(추가형). 쓰기 경로(issue_pass)는 작업 9';

-- -------------------------------------------------------------------------------------
-- 5. 16 pass_holds(변경형, 04:363-379)
-- -------------------------------------------------------------------------------------
create table app.pass_holds (
  id              uuid not null default pg_catalog.gen_random_uuid(),
  center_id       uuid not null,
  pass_id         uuid not null,
  starts_on       date not null,
  requested_end   date not null,
  effective_end   date not null,
  cancelled_at    timestamptz,
  ended_early_at  timestamptz,
  ended_by        text,
  admin_id        uuid,
  created_at      timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at      timestamptz not null,
  constraint pass_holds_pkey primary key (id),
  constraint pass_holds_center_id_pass_id_id_key unique (center_id, pass_id, id),
  constraint pass_holds_pass_fkey foreign key (center_id, pass_id)
    references app.passes (center_id, id) on delete restrict,
  constraint pass_holds_admin_fkey foreign key (center_id, admin_id)
    references app.center_admins (center_id, id) match simple on delete restrict,
  constraint pass_holds_period_check check (starts_on <= effective_end and effective_end <= requested_end),
  -- 두 처리 시각은 최대 하나, 하나가 있을 때만 ended_by 필수
  constraint pass_holds_end_check check (not (cancelled_at is not null and ended_early_at is not null)
    and (ended_by is not null) = (cancelled_at is not null or ended_early_at is not null)),
  constraint pass_holds_ended_by_check check (ended_by is null or ended_by in ('member', 'admin', 'system')),
  -- admin 이면 A 필수, 그 외에는 A 가 NULL
  constraint pass_holds_admin_check check (coalesce(ended_by = 'admin', false) = (admin_id is not null)),
  -- 조기 종료 외에는 effective_end = requested_end
  constraint pass_holds_effective_end_check check (ended_early_at is not null or effective_end = requested_end)
);
create index pass_holds_pass_id_effective_end_idx on app.pass_holds (pass_id, effective_end) where cancelled_at is null;
comment on table app.pass_holds is '16 홀딩(변경형). 쓰기 경로(create_hold 등)는 후속';
create trigger pass_holds_set_row_timestamps before insert or update on app.pass_holds
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 6. 17 bookings(변경형, 04:383-418). 상태표·쌍·종료 코드
-- -------------------------------------------------------------------------------------
create table app.bookings (
  id                   uuid not null default pg_catalog.gen_random_uuid(),
  center_id            uuid not null,
  center_member_id     uuid not null,
  class_id             uuid not null,
  pass_id              uuid not null,
  status               text not null,
  wait_no              bigint,
  waited_at            timestamptz,
  confirmed_at         timestamptz,
  confirmed_via        text,
  reminder_created_at  timestamptz,
  closed_at            timestamptz,
  close_reason         text,
  attendance           text,
  checked_at           timestamptz,
  checked_by           uuid,
  created_at           timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at           timestamptz not null,
  constraint bookings_pkey primary key (id),
  constraint bookings_center_id_center_member_id_id_key unique (center_id, center_member_id, id),
  constraint bookings_center_id_pass_id_id_key unique (center_id, pass_id, id),
  constraint bookings_class_fkey foreign key (center_id, class_id)
    references app.classes (center_id, id) on delete restrict,
  constraint bookings_pass_fkey foreign key (center_id, center_member_id, pass_id)
    references app.passes (center_id, center_member_id, id) on delete restrict,
  constraint bookings_checked_by_fkey foreign key (center_id, checked_by)
    references app.center_admins (center_id, id) match simple on delete restrict,
  constraint bookings_status_check check (status in ('waiting', 'confirmed', 'cancelled', 'expired')),
  -- 대기 쌍·확정 쌍·종료 쌍·출석 묶음은 모두 존재하거나 모두 비어야 한다
  constraint bookings_wait_pair_check check ((wait_no is null) = (waited_at is null)),
  constraint bookings_confirm_pair_check check ((confirmed_at is null) = (confirmed_via is null)),
  constraint bookings_close_pair_check check ((closed_at is null) = (close_reason is null)),
  constraint bookings_attendance_set_check check ((attendance is null) = (checked_at is null)
    and (attendance is null) = (checked_by is null)),
  constraint bookings_wait_no_check check (wait_no is null or wait_no > 0),
  -- automatic 은 대기 필수, member 확정은 대기 없음, admin 은 둘 다 가능
  constraint bookings_confirmed_via_check check (confirmed_via is null
    or (confirmed_via = 'automatic' and wait_no is not null)
    or (confirmed_via = 'member' and wait_no is null)
    or confirmed_via = 'admin'),
  constraint bookings_attendance_check check (attendance is null or attendance in ('present', 'absent')),
  constraint bookings_close_reason_check check (close_reason is null or close_reason in ('member_cancel', 'admin_cancel',
    'class_cancel', 'disconnect', 'withdrawal', 'revoke', 'shorten', 'hold_cancel', 'deadline', 'ineligible')),
  -- deadline·ineligible 은 expired 전용
  constraint bookings_close_reason_status_check check (close_reason is null
    or close_reason not in ('deadline', 'ineligible') or status = 'expired'),
  -- 상태표(04:410-416)
  constraint bookings_state_check check (case status
    when 'waiting' then wait_no is not null and confirmed_at is null and closed_at is null and attendance is null
    when 'confirmed' then confirmed_at is not null and closed_at is null
    when 'cancelled' then closed_at is not null and (confirmed_at is not null or wait_no is not null)
                          and (attendance is null or confirmed_at is not null)
    when 'expired' then wait_no is not null and confirmed_at is null and closed_at is not null and attendance is null
    else false end),
  -- reminder_created_at 이 있으면 confirmed_at 이 있고 상태는 confirmed 또는 cancelled
  constraint bookings_reminder_check check (reminder_created_at is null
    or (confirmed_at is not null and status in ('confirmed', 'cancelled')))
);
create unique index bookings_member_class_key on app.bookings (center_member_id, class_id)
  where status in ('waiting', 'confirmed');
create unique index bookings_class_wait_no_key on app.bookings (class_id, wait_no) where wait_no is not null;
create index bookings_class_id_status_wait_no_idx on app.bookings (class_id, status, wait_no);
create index bookings_center_member_id_status_class_id_idx on app.bookings (center_member_id, status, class_id);
create index bookings_pass_id_status_class_id_idx on app.bookings (pass_id, status, class_id);
comment on table app.bookings is '17 예약과 대기(변경형). 작업 6 은 표·제약과 마감 대기 정리(core.expire_due_waits)만, 예약·취소·승격은 작업 10';
create trigger bookings_set_row_timestamps before insert or update on app.bookings
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 7. 18 booking_events(추가형, 04:422-446). 전이별 필수값
-- -------------------------------------------------------------------------------------
create table app.booking_events (
  id                uuid not null default pg_catalog.gen_random_uuid(),
  center_id         uuid not null,
  center_member_id  uuid not null,
  booking_id        uuid not null,
  event_no          bigint not null,
  event_kind        text not null,
  from_status       text,
  to_status         text not null,
  old_pass_id       uuid,
  new_pass_id       uuid,
  old_attendance    text,
  new_attendance    text,
  actor_kind        text not null,
  admin_id          uuid,
  reason_code       text,
  note              text,
  created_at        timestamptz not null default pg_catalog.clock_timestamp(),
  constraint booking_events_pkey primary key (id),
  constraint booking_events_booking_id_event_no_key unique (booking_id, event_no),
  constraint booking_events_booking_fkey foreign key (center_id, center_member_id, booking_id)
    references app.bookings (center_id, center_member_id, id) on delete restrict,
  constraint booking_events_old_pass_fkey foreign key (center_id, center_member_id, old_pass_id)
    references app.passes (center_id, center_member_id, id) match simple on delete restrict,
  constraint booking_events_new_pass_fkey foreign key (center_id, center_member_id, new_pass_id)
    references app.passes (center_id, center_member_id, id) match simple on delete restrict,
  constraint booking_events_admin_fkey foreign key (center_id, admin_id)
    references app.center_admins (center_id, id) match simple on delete restrict,
  constraint booking_events_event_no_check check (event_no > 0),
  constraint booking_events_event_kind_check check (event_kind in ('create', 'promote', 'cancel', 'expire', 'attendance')),
  constraint booking_events_status_check check (to_status in ('waiting', 'confirmed', 'cancelled', 'expired')
    and (from_status is null or from_status in ('waiting', 'confirmed', 'cancelled', 'expired'))),
  constraint booking_events_actor_check check (actor_kind in ('member', 'admin', 'system')
    and (actor_kind = 'admin') = (admin_id is not null)),
  constraint booking_events_attendance_check check ((old_attendance is null or old_attendance in ('present', 'absent'))
    and (new_attendance is null or new_attendance in ('present', 'absent'))),
  constraint booking_events_reason_check check (reason_code is null or (reason_code in ('member_cancel', 'admin_cancel',
    'class_cancel', 'disconnect', 'withdrawal', 'revoke', 'shorten', 'hold_cancel', 'deadline', 'ineligible')
    and (reason_code not in ('deadline', 'ineligible') or event_kind = 'expire'))),
  -- 전이별 필수값(04:444-446). new_pass_id 는 생성·승격에만, 권 변경은 관리자 승격만
  constraint booking_events_transition_check check (case event_kind
    when 'create' then from_status is null and old_pass_id is null and to_status in ('waiting', 'confirmed')
                       and new_pass_id is not null and reason_code is null
                       and old_attendance is null and new_attendance is null
    when 'promote' then from_status = 'waiting' and to_status = 'confirmed' and old_pass_id is not null
                        and new_pass_id is not null and (actor_kind = 'admin' or new_pass_id = old_pass_id)
                        and reason_code is null and old_attendance is null and new_attendance is null
    when 'cancel' then from_status in ('waiting', 'confirmed') and to_status = 'cancelled' and old_pass_id is not null
                       and new_pass_id is null and reason_code is not null
                       and old_attendance is null and new_attendance is null
    when 'expire' then from_status = 'waiting' and to_status = 'expired' and old_pass_id is not null
                       and new_pass_id is null and reason_code is not null
                       and old_attendance is null and new_attendance is null
    when 'attendance' then from_status = 'confirmed' and to_status = 'confirmed' and old_pass_id is not null
                           and new_pass_id is null and actor_kind = 'admin' and new_attendance is not null
                           and reason_code is null
    else false end)
);
comment on table app.booking_events is '18 예약 사건(추가형). core.record_booking_event 가 17 전후와 대조해 추가';

-- -------------------------------------------------------------------------------------
-- 8. 19 pass_ledger(추가형, 04:450-484). 원인·증감 형식
-- -------------------------------------------------------------------------------------
create table app.pass_ledger (
  id               uuid not null default pg_catalog.gen_random_uuid(),
  center_id        uuid not null,
  pass_id          uuid not null,
  booking_id       uuid,
  hold_id          uuid,
  entry_no         bigint not null,
  kind             text not null,
  total_delta      integer not null,
  uses_delta       integer not null,
  cancels_delta    integer not null,
  hold_days_delta  integer not null,
  holds_delta      integer not null,
  old_end          date,
  new_end          date,
  actor_kind       text not null,
  admin_id         uuid,
  reason_code      text not null,
  note             text,
  created_at       timestamptz not null default pg_catalog.clock_timestamp(),
  constraint pass_ledger_pkey primary key (id),
  constraint pass_ledger_pass_id_entry_no_key unique (pass_id, entry_no),
  constraint pass_ledger_pass_fkey foreign key (center_id, pass_id)
    references app.passes (center_id, id) on delete restrict,
  constraint pass_ledger_booking_fkey foreign key (center_id, pass_id, booking_id)
    references app.bookings (center_id, pass_id, id) match simple on delete restrict,
  constraint pass_ledger_hold_fkey foreign key (center_id, pass_id, hold_id)
    references app.pass_holds (center_id, pass_id, id) match simple on delete restrict,
  constraint pass_ledger_admin_fkey foreign key (center_id, admin_id)
    references app.center_admins (center_id, id) match simple on delete restrict,
  constraint pass_ledger_entry_no_check check (entry_no > 0),
  constraint pass_ledger_kind_check check (kind in ('issue', 'debit', 'refund', 'cancel_use', 'adjust',
    'hold', 'hold_cancel', 'hold_end', 'change_end', 'revoke')),
  constraint pass_ledger_actor_check check (actor_kind in ('member', 'admin', 'system')
    and (actor_kind = 'admin') = (admin_id is not null)),
  -- reason_code 는 kind 또는 17 의 종료 코드·promote 중 실제 원인
  constraint pass_ledger_reason_check check (reason_code in ('issue', 'debit', 'refund', 'cancel_use', 'adjust',
    'hold', 'hold_cancel', 'hold_end', 'change_end', 'revoke', 'member_cancel', 'admin_cancel', 'class_cancel',
    'disconnect', 'withdrawal', 'shorten', 'deadline', 'ineligible', 'promote')),
  -- 지정된 원인 ID 만 필수, 다른 ID 는 NULL
  constraint pass_ledger_cause_check check (
    (booking_id is not null) = (kind in ('debit', 'refund', 'cancel_use'))
    and (hold_id is not null) = (kind in ('hold', 'hold_cancel', 'hold_end'))),
  -- 종료일은 issue 에서 new_end 만, change_end 와 홀딩에서 전후 한 쌍, 그 밖에는 둘 다 비움
  constraint pass_ledger_end_check check (case
    when kind = 'issue' then old_end is null and new_end is not null
    when kind in ('change_end', 'hold', 'hold_cancel', 'hold_end') then old_end is not null and new_end is not null
    else old_end is null and new_end is null end),
  -- 증감 형식(04:478-484). 순서는 전체·잔여·취소·홀딩 일수·홀딩 횟수
  constraint pass_ledger_delta_check check (case kind
    when 'issue' then actor_kind = 'admin' and total_delta >= 0 and uses_delta = total_delta and cancels_delta >= 0
                      and hold_days_delta >= 0 and holds_delta >= 0
    when 'debit' then total_delta = 0 and uses_delta = -1 and cancels_delta = 0 and hold_days_delta = 0 and holds_delta = 0
    when 'refund' then total_delta = 0 and uses_delta = 1 and cancels_delta in (0, -1) and hold_days_delta = 0 and holds_delta = 0
    when 'cancel_use' then total_delta = 0 and uses_delta = 0 and cancels_delta = -1 and hold_days_delta = 0 and holds_delta = 0
    when 'adjust' then actor_kind = 'admin' and note is not null and pg_catalog.length(pg_catalog.btrim(note)) > 0
                       and total_delta = uses_delta and total_delta <> 0 and cancels_delta = 0
                       and hold_days_delta = 0 and holds_delta = 0
    when 'hold' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta < 0 and holds_delta = -1
    when 'hold_cancel' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta > 0 and holds_delta = 1
    when 'hold_end' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta >= 0 and holds_delta = 0
    when 'change_end' then actor_kind = 'admin' and total_delta = 0 and uses_delta = 0 and cancels_delta = 0
                           and hold_days_delta = 0 and holds_delta = 0
    when 'revoke' then actor_kind = 'admin' and total_delta = 0 and uses_delta = 0 and cancels_delta = 0
                       and hold_days_delta = 0 and holds_delta = 0
    else false end)
);
create unique index pass_ledger_booking_kind_key on app.pass_ledger (booking_id, kind)
  where kind in ('debit', 'refund', 'cancel_use');
create unique index pass_ledger_issue_key on app.pass_ledger (pass_id) where kind = 'issue';
comment on table app.pass_ledger is '19 수강권 변동 원장(추가형). core.apply_ledger 가 14 와 함께 확정';

-- -------------------------------------------------------------------------------------
-- 9. 21 notifications 의 (C,pass_id)→14 FK(작업 4 결정 1). (C,announcement_id)→20 은 20 을 만드는 마이그레이션에서
-- -------------------------------------------------------------------------------------
alter table app.notifications add constraint notifications_pass_fkey foreign key (center_id, pass_id)
  references app.passes (center_id, id) match simple on delete restrict;
comment on table app.notifications is
  '21 개인 알림(변경형). 쓰기는 core.notify(작업 6, 9종). 14 FK 는 작업 6 에서 추가, 20 FK 는 20 을 만들 때 ALTER 로 추가';

-- -------------------------------------------------------------------------------------
-- 10. 22 notification_preferences(변경형, 04:563-576). 쓰기 경로(31 set_push_preferences)는 후속, 이번에는 core.notify 가 읽음
-- -------------------------------------------------------------------------------------
create table app.notification_preferences (
  member_id   uuid not null,
  kind        text not null,
  enabled     boolean not null default true,
  created_at  timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at  timestamptz not null,
  constraint notification_preferences_pkey primary key (member_id, kind),
  constraint notification_preferences_member_id_fkey foreign key (member_id) references app.members (id) on delete cascade,
  constraint notification_preferences_kind_check check (kind in ('registration', 'disconnected', 'booked', 'promoted',
    'booking_cancelled', 'wait_ended', 'class_cancelled', 'class_reminder', 'pass_expiring', 'pass_issued',
    'pass_changed', 'announcement'))
);
comment on table app.notification_preferences is '22 종류별 푸시 설정(변경형). 누락은 켜짐. 쓰기(31)는 후속';
create trigger notification_preferences_set_row_timestamps before insert or update on app.notification_preferences
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 11. 23 push_devices(변경형, 04:580-595) + token_kind(사용자 결정 1 의 라, 오케스트레이터 2026-12-18 쟁점 3)
--     Expo 푸시 토큰 꼴: docs.expo.dev 발송 문서 예시 ExponentPushToken[…], expo-server-sdk-node isExpoPushToken 은
--     ExponentPushToken[ 또는 ExpoPushToken[ 로 시작하고 ] 로 끝나는 문자열. 괄호 안은 공백·] 없는 한 글자 이상으로 좁힌다.
-- -------------------------------------------------------------------------------------
create table app.push_devices (
  id             uuid not null default pg_catalog.gen_random_uuid(),
  member_id      uuid not null,
  session_id     uuid not null,
  token          text not null,
  platform       text not null,
  token_kind     text not null,
  registered_at  timestamptz not null,
  created_at     timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at     timestamptz not null,
  constraint push_devices_pkey primary key (id),
  constraint push_devices_token_key unique (token),
  constraint push_devices_member_id_session_id_key unique (member_id, session_id),
  constraint push_devices_member_id_id_key unique (member_id, id),
  constraint push_devices_member_id_fkey foreign key (member_id) references app.members (id) on delete cascade,
  constraint push_devices_token_not_blank check (pg_catalog.length(pg_catalog.btrim(token)) > 0),
  constraint push_devices_platform_check check (platform in ('ios', 'android')),
  constraint push_devices_token_kind_check check (token_kind in ('expo')
    and (token_kind <> 'expo' or token ~ '^(ExponentPushToken|ExpoPushToken)\[[^[:space:]\]]+\]$'))
);
comment on table app.push_devices is '23 기기 등록(변경형). 32 register_device 가 등록·교체·인계. token_kind 는 푸시 제공자 구분(지금은 expo 만)';
create trigger push_devices_set_row_timestamps before insert or update on app.push_devices
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 12. 24 push_outbox(변경형, 04:599-617). 04 열 그대로(Expo 접수번호·영수증 상태는 S8·영수증 작업 때 별도 private 표)
-- -------------------------------------------------------------------------------------
create table app.push_outbox (
  id                uuid not null default pg_catalog.gen_random_uuid(),
  member_id         uuid not null,
  notification_id   uuid not null,
  device_id         uuid not null,
  status            text not null default 'pending',
  attempts          integer not null default 0,
  approved_attempt  integer,
  available_at      timestamptz not null,
  lease_until       timestamptz,
  last_error_code   text,
  created_at        timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at        timestamptz not null,
  constraint push_outbox_pkey primary key (id),
  constraint push_outbox_notification_id_device_id_key unique (notification_id, device_id),
  constraint push_outbox_notification_fkey foreign key (member_id, notification_id)
    references app.notifications (member_id, id) on delete cascade,
  constraint push_outbox_device_fkey foreign key (member_id, device_id)
    references app.push_devices (member_id, id) on delete cascade,
  constraint push_outbox_status_check check (status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  constraint push_outbox_attempts_check check (attempts >= 0),
  -- sending 일 때만 lease_until(06:176 점유 sending 에만 기한 필수, 종료 시 기한 제거)
  constraint push_outbox_lease_check check ((status = 'sending') = (lease_until is not null)),
  constraint push_outbox_approved_check check (approved_attempt is null or (approved_attempt = attempts and approved_attempt > 0))
);
create index push_outbox_status_available_at_idx on app.push_outbox (status, available_at);
create index push_outbox_lease_until_idx on app.push_outbox (lease_until) where status = 'sending';
create index push_outbox_device_id_idx on app.push_outbox (device_id);
comment on table app.push_outbox is '24 기기별 발송 대기(변경형). 생성은 core.notify, 점유·준비·결과(S6~S8)는 Edge 발송 작업';
create trigger push_outbox_set_row_timestamps before insert or update on app.push_outbox
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 13. RLS·표 권한(기본 거절 뒤 선별 부여). 14~19 는 회원·관리자·운영·서버 권한 0(쓰기 경로는 작업 7~10)
-- -------------------------------------------------------------------------------------
alter table app.passes enable row level security;                    alter table app.passes force row level security;
alter table app.pass_class_types enable row level security;          alter table app.pass_class_types force row level security;
alter table app.pass_holds enable row level security;                alter table app.pass_holds force row level security;
alter table app.bookings enable row level security;                  alter table app.bookings force row level security;
alter table app.booking_events enable row level security;            alter table app.booking_events force row level security;
alter table app.pass_ledger enable row level security;               alter table app.pass_ledger force row level security;
alter table app.notification_preferences enable row level security;  alter table app.notification_preferences force row level security;
alter table app.push_devices enable row level security;              alter table app.push_devices force row level security;
alter table app.push_outbox enable row level security;               alter table app.push_outbox force row level security;
revoke all on app.passes, app.pass_class_types, app.pass_holds, app.bookings, app.booking_events, app.pass_ledger,
  app.notification_preferences, app.push_devices, app.push_outbox from public, anon, authenticated, service_role;

-- 생성 전용(gym_notify, 06:338): 원인·수신자·설정·기기 선정에 필요한 열만. 23.token 없음.
--   대상 행은 함수가 검증된 인자로 고정한다(06:109 전용 역할의 true). 21·24 추가는 정적 조건(06:176 새 알림 미읽음·발송 생성 pending).
grant select (id, push_enabled) on app.members to gym_notify;
create policy members_notify_select on app.members for select to gym_notify using (true);
grant select (id, name) on app.centers to gym_notify;
create policy centers_notify_select on app.centers for select to gym_notify using (true);
grant select (center_id, member_id, status) on app.join_requests to gym_notify;
create policy join_requests_notify_select on app.join_requests for select to gym_notify using (true);
grant select (id, center_id, member_id, status) on app.center_members to gym_notify;
create policy center_members_notify_select on app.center_members for select to gym_notify using (true);
grant select (id, center_id, title, starts_at, cancelled_at) on app.classes to gym_notify;
create policy classes_notify_select on app.classes for select to gym_notify using (true);
grant select (id, center_id, center_member_id, name) on app.passes to gym_notify;
create policy passes_notify_select on app.passes for select to gym_notify using (true);
grant select (id, center_id, center_member_id, class_id, status, confirmed_at, confirmed_via) on app.bookings to gym_notify;
create policy bookings_notify_select on app.bookings for select to gym_notify using (true);
grant select (id, center_id, pass_id, kind) on app.pass_ledger to gym_notify;
create policy pass_ledger_notify_select on app.pass_ledger for select to gym_notify using (true);
grant select (id, member_id, event_key),
      insert (member_id, center_id, kind, event_key, title, body, registration_result, class_id, class_date, pass_id)
   on app.notifications to gym_notify;
create policy notifications_notify_select on app.notifications for select to gym_notify using (true);
create policy notifications_notify_insert on app.notifications for insert to gym_notify with check (read_at is null);
grant select (member_id, kind, enabled) on app.notification_preferences to gym_notify;
create policy notification_preferences_notify_select on app.notification_preferences for select to gym_notify using (true);
grant select (id, member_id, session_id) on app.push_devices to gym_notify;
create policy push_devices_notify_select on app.push_devices for select to gym_notify using (true);
grant insert (member_id, notification_id, device_id, available_at) on app.push_outbox to gym_notify;
create policy push_outbox_notify_insert on app.push_outbox for insert to gym_notify
  with check (status = 'pending' and attempts = 0 and approved_attempt is null and lease_until is null and last_error_code is null);

-- 기기 등록(gym_device_write, 05:290·06:154·06:176): 01 잠금, 23 등록·교체·인계, 25 결과.
--   23 SELECT·DELETE 와 잠금용 UPDATE USING 은 true: 제출 토큰의 다른 회원 행(인계)까지 대상이라 정책만으로 대상을 정할 수 없다
--   (06:109). 삽입·갱신 새 행은 현재 세션의 N·S 로 고정(06:176). 24 는 FK 연쇄로만 지운다(06:103).
grant select (id), update (id) on app.members to gym_device_write;
create policy members_device_write_select on app.members for select to gym_device_write using (private.is_session_member(id));
create policy members_device_write_lock on app.members for update to gym_device_write
  using (private.is_session_member(id)) with check (false);
-- (platform 은 쓰기만 하고 읽지 않아 SELECT 를 주지 않는다: 권한 최소성 탐침 W 로 확인)
grant select (id, member_id, session_id, token, registered_at),
      insert (member_id, session_id, token, platform, token_kind, registered_at),
      update (platform, registered_at), delete on app.push_devices to gym_device_write;
create policy push_devices_device_write_select on app.push_devices for select to gym_device_write using (true);
create policy push_devices_device_write_insert on app.push_devices for insert to gym_device_write
  with check (private.is_session_member(member_id)
              and session_id = (select ra.session_id from private.request_actor() ra) and token_kind = 'expo');
create policy push_devices_device_write_update on app.push_devices for update to gym_device_write
  using (true)
  with check (private.is_session_member(member_id) and session_id = (select ra.session_id from private.request_actor() ra));
create policy push_devices_device_write_delete on app.push_devices for delete to gym_device_write using (true);
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_device_write;
create policy command_results_device_write_select on app.command_results for select to gym_device_write
  using (actor_kind = 'member' and operation = 'register_device' and private.is_session_member(actor_id));
create policy command_results_device_write_insert on app.command_results for insert to gym_device_write
  with check (actor_kind = 'member' and operation = 'register_device' and private.is_session_member(actor_id));

-- -------------------------------------------------------------------------------------
-- 14. 공용 내부 함수 갱신(배포 역할 소유 SECURITY INVOKER). 서명·소유·ACL 유지, 본문만 교체
--     normalize_command_input: register_device 입력(token·platform·reset) 정규화를 더한다.
--       해시에는 진입점이 검증한 S 를 따로 더한다(05:77, 07:284). 토큰 형식은 23 의 CHECK 와 같다.
--     command_result_data: register_device 성공 결과 {device_id: V}(05:26 V = device_id)
-- -------------------------------------------------------------------------------------
create or replace function private.normalize_command_input(p_operation text, p_input jsonb) returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_keys text[];
  v_name text;
  v_birth date;
  v_gender text;
begin
  if p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object' then
    raise exception 'INVALID_INPUT: 입력은 객체' using errcode = 'GT400';
  end if;
  select pg_catalog.array_agg(k order by k) into v_keys from pg_catalog.jsonb_object_keys(p_input) k;
  if p_operation = 'update_profile' then
    if v_keys is distinct from array['birth_date', 'gender', 'name'] then
      raise exception 'INVALID_INPUT: 키는 name·birth_date·gender' using errcode = 'GT400';
    end if;
    if pg_catalog.jsonb_typeof(p_input -> 'name') <> 'string' or pg_catalog.jsonb_typeof(p_input -> 'birth_date') <> 'string'
       or pg_catalog.jsonb_typeof(p_input -> 'gender') <> 'string' then
      raise exception 'INVALID_INPUT: 값은 문자열' using errcode = 'GT400';
    end if;
    v_name := pg_catalog.regexp_replace(p_input ->> 'name', '^\s+|\s+$', '', 'g');
    v_gender := p_input ->> 'gender';
    if (p_input ->> 'birth_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'INVALID_INPUT: 날짜 형식' using errcode = 'GT400';
    end if;
    begin
      v_birth := (p_input ->> 'birth_date')::date;
    exception when others then
      raise exception 'INVALID_INPUT: 날짜 값' using errcode = 'GT400';
    end;
    if v_name = '' or v_gender not in ('male', 'female') then
      raise exception 'INVALID_INPUT: 이름 공백 또는 성별' using errcode = 'GT400';
    end if;
    return pg_catalog.jsonb_build_object('name', v_name, 'birth_date', pg_catalog.to_char(v_birth, 'YYYY-MM-DD'),
                                         'gender', v_gender);
  elsif p_operation = 'register_device' then
    if v_keys is distinct from array['platform', 'reset', 'token'] then
      raise exception 'INVALID_INPUT: 키는 token·platform·reset' using errcode = 'GT400';
    end if;
    if pg_catalog.jsonb_typeof(p_input -> 'token') <> 'string' or pg_catalog.jsonb_typeof(p_input -> 'platform') <> 'string'
       or pg_catalog.jsonb_typeof(p_input -> 'reset') <> 'boolean' then
      raise exception 'INVALID_INPUT: token·platform 은 문자열, reset 은 불리언' using errcode = 'GT400';
    end if;
    if (p_input ->> 'token') !~ '^(ExponentPushToken|ExpoPushToken)\[[^[:space:]\]]+\]$' then
      raise exception 'INVALID_INPUT: Expo 푸시 토큰 형식이 아님(공백 토큰 포함)' using errcode = 'GT400';
    end if;
    if (p_input ->> 'platform') not in ('ios', 'android') then
      raise exception 'INVALID_INPUT: platform 은 ios·android' using errcode = 'GT400';
    end if;
    return pg_catalog.jsonb_build_object('token', p_input ->> 'token', 'platform', p_input ->> 'platform',
                                         'reset', (p_input ->> 'reset')::boolean);
  end if;
  raise exception 'INVALID_INPUT: 알 수 없는 동작' using errcode = 'GT400';
end $$;

create or replace function private.command_result_data(p_operation text, p_result_ref uuid) returns jsonb
  language sql immutable security invoker set search_path = '' as $$
  select case p_operation when 'update_profile' then pg_catalog.jsonb_build_object('member_id', p_result_ref)
                          when 'register_device' then pg_catalog.jsonb_build_object('device_id', p_result_ref)
              else pg_catalog.jsonb_build_object() end
$$;

grant execute on function private.envelope_ok(jsonb), private.envelope_fail(text), private.request_actor(),
  private.normalize_command_input(text, jsonb), private.command_input_hash(jsonb),
  private.resolve_result(text, uuid, text, uuid, bytea), private.command_result_data(text, uuid),
  private.request_lock_key(text, uuid, text, uuid), private.lock_request_key(text, uuid, text, uuid)
   to gym_device_write;

-- -------------------------------------------------------------------------------------
-- 15. 사건·잔여 원장·마감 대기 정리(core, 배포 역할 소유 SECURITY INVOKER = 06:265·266 의 "상속").
--     호출자(작업 7 의 실행 소유자)가 C 잠금 아래 부른다. 이 마이그레이션은 EXECUTE 를 누구에게도 주지 않는다.
--     불변식 위반(전후·형식·합계 불일치)은 GT500 으로 호출 거래 전체를 롤백한다.
-- -------------------------------------------------------------------------------------

-- 18 사건 기록(05:220). 이전 17 행(생성은 NULL 행)과 실제 현재 17 행을 대조해 event_no = 해당 B 최대+1 로 추가한다.
create function core.record_booking_event(p_actor_kind text, p_admin_id uuid, p_booking_id uuid, p_event_kind text,
                                          p_before app.bookings, p_note text)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  a app.bookings;
  v_ok boolean;
  v_no bigint;
  v_id uuid;
begin
  if p_actor_kind is null or p_actor_kind not in ('member', 'admin', 'system')
     or (p_actor_kind = 'admin') <> (p_admin_id is not null) then
    raise exception 'record_booking_event: 처리자 문맥 오류' using errcode = 'GT500';
  end if;
  select * into a from app.bookings b where b.id = p_booking_id for no key update;
  if not found then
    raise exception 'record_booking_event: 대상 예약 없음' using errcode = 'GT500';
  end if;
  if p_before.id is not null and (p_before.id <> a.id or p_before.center_id <> a.center_id
       or p_before.center_member_id <> a.center_member_id or p_before.class_id <> a.class_id) then
    raise exception 'record_booking_event: 이전 행이 대상 예약과 다름' using errcode = 'GT500';
  end if;
  v_ok := case p_event_kind
    when 'create' then p_before.id is null and a.status in ('waiting', 'confirmed')
    when 'promote' then p_before.status = 'waiting' and a.status = 'confirmed'
                        and (p_actor_kind = 'admin' or a.pass_id = p_before.pass_id)
    when 'cancel' then p_before.status in ('waiting', 'confirmed') and a.status = 'cancelled' and a.pass_id = p_before.pass_id
    when 'expire' then p_before.status = 'waiting' and a.status = 'expired' and a.pass_id = p_before.pass_id
    when 'attendance' then p_before.status = 'confirmed' and a.status = 'confirmed' and a.pass_id = p_before.pass_id
                           and p_actor_kind = 'admin' and a.attendance is not null
    else false end;
  if not coalesce(v_ok, false) then
    raise exception 'record_booking_event: % 전이와 17 전후가 맞지 않음', p_event_kind using errcode = 'GT500';
  end if;
  select coalesce(pg_catalog.max(e.event_no), 0) + 1 into v_no from app.booking_events e where e.booking_id = a.id;
  insert into app.booking_events (center_id, center_member_id, booking_id, event_no, event_kind, from_status, to_status,
                                  old_pass_id, new_pass_id, old_attendance, new_attendance, actor_kind, admin_id,
                                  reason_code, note)
  values (a.center_id, a.center_member_id, a.id, v_no, p_event_kind,
          case when p_event_kind = 'create' then null else p_before.status end, a.status,
          case when p_event_kind = 'create' then null else p_before.pass_id end,
          case when p_event_kind in ('create', 'promote') then a.pass_id end,
          case when p_event_kind = 'attendance' then p_before.attendance end,
          case when p_event_kind = 'attendance' then a.attendance end,
          p_actor_kind, p_admin_id,
          case when p_event_kind in ('cancel', 'expire') then a.close_reason end,
          p_note)
  returning id into v_id;
  return v_id;
end $$;

-- 14 잔여와 19 원장(05:259-271). 변경 전후 14 행 쌍을 받아 실제 차이와 kind 의 델타 형식이 맞을 때만 14 와 19 를 함께 확정한다.
--   issue: 호출자가 막 넣은 14 행(잔여 = 한도)을 p_after 로 넘기고 p_before 는 NULL 행. 발급 전 수치는 0.
--   그 밖: 현재 14 가 p_before 와 같아야 하고, 적용 열(전체·잔여·취소 잔여·홀딩 일수·횟수·종료일·회수·소진일)을 p_after 로 바꾼다.
--   끝에 발급부터 다섯 델타 합을 14 의 적용 열과 대조한다(05:271).
create function core.apply_ledger(p_actor_kind text, p_admin_id uuid, p_kind text, p_booking_id uuid, p_hold_id uuid,
                                  p_reason_code text, p_note text, p_before app.passes, p_after app.passes)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  c app.passes;
  d_total integer; d_uses integer; d_cancels integer; d_hdays integer; d_holds integer;
  v_old_end date; v_new_end date;
  v_ok boolean;
  v_no bigint;
  v_id uuid;
  n integer;
  s record;
begin
  if p_actor_kind is null or p_actor_kind not in ('member', 'admin', 'system')
     or (p_actor_kind = 'admin') <> (p_admin_id is not null) then
    raise exception 'apply_ledger: 처리자 문맥 오류' using errcode = 'GT500';
  end if;
  if p_after.id is null or p_kind is null then
    raise exception 'apply_ledger: 대상 수강권·종류 없음' using errcode = 'GT500';
  end if;
  select * into c from app.passes p where p.id = p_after.id for no key update;
  if not found then
    raise exception 'apply_ledger: 대상 수강권 없음' using errcode = 'GT500';
  end if;
  -- 발급 뒤 바꾸지 않는 열(05 7절: 시작일·허용 종류·홀딩 및 취소 한도 변경은 회수 후 재발급)
  if (p_after.center_id, p_after.center_member_id, p_after.issued_by, p_after.name, p_after.kind, p_after.starts_on,
      p_after.cancel_limit, p_after.hold_days_limit, p_after.hold_count_limit, p_after.limit_unit, p_after.limit_count)
     is distinct from
     (c.center_id, c.center_member_id, c.issued_by, c.name, c.kind, c.starts_on,
      c.cancel_limit, c.hold_days_limit, c.hold_count_limit, c.limit_unit, c.limit_count) then
    raise exception 'apply_ledger: 발급 뒤 바꾸지 않는 열이 다름' using errcode = 'GT500';
  end if;
  if (p_kind in ('debit', 'refund', 'cancel_use')) <> (p_booking_id is not null)
     or (p_kind in ('hold', 'hold_cancel', 'hold_end')) <> (p_hold_id is not null) then
    raise exception 'apply_ledger: % 의 원인 ID 가 맞지 않음', p_kind using errcode = 'GT500';
  end if;

  if p_kind = 'issue' then
    if p_before.id is not null then
      raise exception 'apply_ledger: 발급은 이전 행이 없어야 함' using errcode = 'GT500';
    end if;
    if (c.total_uses, c.remaining_uses, c.cancels_left, c.hold_days_left, c.holds_left, c.ends_on, c.revoked_at, c.exhausted_on)
       is distinct from
       (p_after.total_uses, p_after.remaining_uses, p_after.cancels_left, p_after.hold_days_left, p_after.holds_left,
        p_after.ends_on, p_after.revoked_at, p_after.exhausted_on)
       or c.remaining_uses is distinct from c.total_uses or c.cancels_left is distinct from c.cancel_limit
       or c.hold_days_left <> c.hold_days_limit or c.holds_left <> c.hold_count_limit or c.revoked_at is not null then
      raise exception 'apply_ledger: 발급 행은 잔여 = 한도인 새 행이어야 함' using errcode = 'GT500';
    end if;
    d_total := coalesce(c.total_uses, 0); d_uses := coalesce(c.remaining_uses, 0); d_cancels := coalesce(c.cancels_left, 0);
    d_hdays := c.hold_days_left; d_holds := c.holds_left;
    v_old_end := null; v_new_end := c.ends_on;
  else
    if p_before.id is distinct from c.id then
      raise exception 'apply_ledger: 이전 행이 대상 수강권과 다름' using errcode = 'GT500';
    end if;
    if (c.total_uses, c.remaining_uses, c.cancels_left, c.hold_days_left, c.holds_left, c.ends_on, c.revoked_at, c.exhausted_on)
       is distinct from
       (p_before.total_uses, p_before.remaining_uses, p_before.cancels_left, p_before.hold_days_left, p_before.holds_left,
        p_before.ends_on, p_before.revoked_at, p_before.exhausted_on) then
      raise exception 'apply_ledger: 현재 14 가 이전 행과 다름' using errcode = 'GT500';
    end if;
    d_total := coalesce(p_after.total_uses, 0) - coalesce(p_before.total_uses, 0);
    d_uses := coalesce(p_after.remaining_uses, 0) - coalesce(p_before.remaining_uses, 0);
    d_cancels := coalesce(p_after.cancels_left, 0) - coalesce(p_before.cancels_left, 0);
    d_hdays := p_after.hold_days_left - p_before.hold_days_left;
    d_holds := p_after.holds_left - p_before.holds_left;
    v_ok := case p_kind
      when 'debit' then c.kind = 'count' and d_total = 0 and d_uses = -1 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
      when 'refund' then c.kind = 'count' and d_total = 0 and d_uses = 1 and d_cancels in (0, -1) and d_hdays = 0 and d_holds = 0
      when 'cancel_use' then c.kind = 'unlimited' and d_total = 0 and d_uses = 0 and d_cancels = -1 and d_hdays = 0 and d_holds = 0
      when 'adjust' then c.kind = 'count' and d_total = d_uses and d_total <> 0 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
      when 'hold' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays < 0 and d_holds = -1
                       and p_after.ends_on = p_before.ends_on - d_hdays
      when 'hold_cancel' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays > 0 and d_holds = 1
                              and (p_before.ends_on - p_after.ends_on) in (0, d_hdays)
      when 'hold_end' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays >= 0 and d_holds = 0
                           and (p_before.ends_on - p_after.ends_on) in (0, d_hdays)
      when 'change_end' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
      when 'revoke' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
                         and p_before.revoked_at is null and p_after.revoked_at is not null
      else false end
      -- 종료일은 change_end·홀딩만, 회수 시각은 revoke 만 바꾼다
      and (p_kind in ('change_end', 'hold', 'hold_cancel', 'hold_end') or p_after.ends_on = p_before.ends_on)
      and (p_kind = 'revoke' or p_after.revoked_at is not distinct from p_before.revoked_at);
    if not coalesce(v_ok, false) then
      raise exception 'apply_ledger: % 의 실제 차이가 델타 형식과 맞지 않음', p_kind using errcode = 'GT500';
    end if;
    -- 복구 전 같은 권·예약의 차감 확인(04:474)
    if p_kind = 'refund' and not exists (select 1 from app.pass_ledger l
                                          where l.pass_id = c.id and l.booking_id = p_booking_id and l.kind = 'debit') then
      raise exception 'apply_ledger: 복구할 차감이 없음' using errcode = 'GT500';
    end if;
    if p_kind in ('change_end', 'hold', 'hold_cancel', 'hold_end') then
      v_old_end := p_before.ends_on; v_new_end := p_after.ends_on;
    end if;
    update app.passes p
       set total_uses = p_after.total_uses, remaining_uses = p_after.remaining_uses, cancels_left = p_after.cancels_left,
           hold_days_left = p_after.hold_days_left, holds_left = p_after.holds_left, ends_on = p_after.ends_on,
           revoked_at = p_after.revoked_at, exhausted_on = p_after.exhausted_on
     where p.id = c.id;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception 'apply_ledger: 14 갱신 수가 1이 아님' using errcode = 'GT500';
    end if;
  end if;

  select coalesce(pg_catalog.max(l.entry_no), 0) + 1 into v_no from app.pass_ledger l where l.pass_id = c.id;
  insert into app.pass_ledger (center_id, pass_id, booking_id, hold_id, entry_no, kind, total_delta, uses_delta,
                               cancels_delta, hold_days_delta, holds_delta, old_end, new_end, actor_kind, admin_id,
                               reason_code, note)
  values (c.center_id, c.id, p_booking_id, p_hold_id, v_no, p_kind, d_total, d_uses, d_cancels, d_hdays, d_holds,
          v_old_end, v_new_end, p_actor_kind, p_admin_id, p_reason_code, p_note)
  returning id into v_id;

  -- 검산: 발급부터 다섯 델타 합 중 14 에 적용되는 열만 현재 값과 대조
  select coalesce(pg_catalog.sum(l.total_delta), 0) as t, coalesce(pg_catalog.sum(l.uses_delta), 0) as u,
         coalesce(pg_catalog.sum(l.cancels_delta), 0) as cn, coalesce(pg_catalog.sum(l.hold_days_delta), 0) as hd,
         coalesce(pg_catalog.sum(l.holds_delta), 0) as h
    into s from app.pass_ledger l where l.pass_id = c.id;
  select * into c from app.passes p where p.id = c.id;
  if (c.kind = 'count' and (s.t <> c.total_uses or s.u <> c.remaining_uses))
     or (c.kind = 'unlimited' and (s.t <> 0 or s.u <> 0))
     or (c.cancel_limit is not null and s.cn <> c.cancels_left) or (c.cancel_limit is null and s.cn <> 0)
     or s.hd <> c.hold_days_left or s.h <> c.holds_left then
    raise exception 'apply_ledger: 원장 합계와 14 현재 값이 다름' using errcode = 'GT500';
  end if;
  return v_id;
end $$;

-- -------------------------------------------------------------------------------------
-- 16. 발송 대상 세션 판정(검사 소유자 SECURITY DEFINER). core.notify 가 23 의 (N,S) 마다 부른다(06:338 "검사 전용 함수로
--     해당 N의 S 유효성을 확인"). 29 (S,U), 27 부재, 25 remove_device 종료 표식 부재(05:36·06:22 와 같은 세션 판정)
-- -------------------------------------------------------------------------------------
grant create on schema private to gym_actor_check;   -- 정의자 함수 생성용 임시 CREATE(20절에서 회수)
reset role;
set role gym_actor_check;
create function private.member_session_valid(p_member_id uuid, p_session_id uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce((
    select true from app.members m
      join private.auth_session_mirror s on s.user_id = m.auth_user_id and s.session_id = p_session_id
     where m.id = p_member_id
       and not exists (select 1 from private.account_deletions d where d.auth_user_id = m.auth_user_id)
       and not exists (select 1 from app.command_results r
                        where r.actor_kind = 'member' and r.actor_id = m.id and r.operation = 'remove_device'
                          and r.result_code = 'OK' and r.result_ref = p_session_id)), false)
$$;
comment on function private.member_session_valid(uuid, uuid) is
  '발송 대상 판정(06:338). 회원 N 의 세션 S 가 29 에 있고 27·25 종료 표식이 없을 때만 true. 토큰·업무 자료는 읽지 않는다';
revoke all on function private.member_session_valid(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function private.member_session_valid(uuid, uuid) to gym_notify;
-- 기기 등록 정의자: 3인자 check_actor(회원 판정)와 회원 경로 정책용 is_session_member
grant execute on function private.check_actor(uuid, uuid, text), private.is_session_member(uuid) to gym_device_write;
reset role;

-- -------------------------------------------------------------------------------------
-- 17. core.notify(생성 전용 SECURITY DEFINER, 소유 gym_notify, 05:312-327·06:338)
--     호출 거래가 C 잠금을 쥔 상태에서 부른다. 원인 행과 실제 수신자를 다시 대조하고 서버 원인 키(kind:원인 id)로 중복을 막는다.
--     중복이면 기존 F 만 돌려주고 24 를 새로 만들지 않는다. 일반 건은 원인의 M 이 수신자 N 의 active 08 이어야 하고
--     비활성이면 0건(NULL). registration·disconnected 만 연결 예외. 21 생성 직후 01.push_enabled 와 22(누락 true)가 모두
--     켜졌으면 유효 세션 기기마다 24(pending, attempts 0, available_at 현재).
--     이번 지원 9종(쟁점 2 가). 제목·본문: registration 은 확정 문구(startup-api-matrix.md:115, copy.md:569 K13),
--     pass_issued 는 copy.md:640 의 꼴, 나머지는 임시 문구(기록 결정 표·인계, 각 업무 작업에서 확정).
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant create on schema core to gym_notify;
reset role;
set role gym_notify;
create function core.notify(p_center_id uuid, p_member_id uuid, p_kind text, p_source_id uuid,
                            p_registration_result text, p_class_id uuid, p_pass_id uuid, p_announcement_id uuid)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_center_name text;
  v_m uuid;
  v_active boolean;
  v_title text;
  v_body text;
  v_class_date date;
  v_at timestamp;
  v_when text;
  v_code integer;
  v_push boolean;
  b record;
  l record;
  p record;
  g record;
begin
  if p_center_id is null or p_member_id is null or p_kind is null or p_source_id is null then
    raise exception 'notify: 필수 인자 없음' using errcode = '22023';
  end if;
  if p_kind not in ('registration', 'disconnected', 'booked', 'promoted', 'booking_cancelled', 'wait_ended',
                    'class_cancelled', 'pass_issued', 'pass_changed') then
    raise exception 'notify: 이 단계에서 지원하지 않는 종류 %', p_kind using errcode = '22023';
  end if;
  -- 종류별 필수 묶음 외 참조는 NULL(04:542)
  if p_announcement_id is not null
     or (p_kind = 'registration') <> (p_registration_result is not null)
     or (p_registration_result is not null and p_registration_result not in ('approved', 'rejected'))
     or (p_kind in ('booked', 'promoted', 'booking_cancelled', 'wait_ended', 'class_cancelled')) <> (p_class_id is not null)
     or (p_kind in ('pass_issued', 'pass_changed')) <> (p_pass_id is not null) then
    raise exception 'notify: % 의 참조 묶음이 맞지 않음', p_kind using errcode = '22023';
  end if;

  v_key := p_kind || ':' || p_source_id::text;
  select n.id into v_id from app.notifications n where n.member_id = p_member_id and n.event_key = v_key;
  if found then
    return v_id;
  end if;

  if not exists (select 1 from app.members m where m.id = p_member_id) then
    raise exception 'notify: 수신 회원 없음' using errcode = 'GT500';
  end if;
  select c.name into v_center_name from app.centers c where c.id = p_center_id;
  if not found then
    raise exception 'notify: 발생 센터 없음' using errcode = 'GT500';
  end if;

  if p_kind = 'registration' then
    if not exists (select 1 from app.join_requests j where j.center_id = p_center_id and j.member_id = p_member_id
                                                    and j.status = p_registration_result) then
      raise exception 'notify: 등록 결과의 원인(06 결정)이 없음' using errcode = 'GT500';
    end if;
    v_active := true;
    v_title := case p_registration_result when 'approved' then '등록 승인' else '등록 거절' end;
    v_body := v_center_name || ' 등록이 ' || case p_registration_result when 'approved' then '승인' else '거절' end || '됐어요.';
  elsif p_kind = 'disconnected' then
    if not exists (select 1 from app.center_members cm where cm.center_id = p_center_id and cm.member_id = p_member_id
                                                       and cm.status = 'disconnected') then
      raise exception 'notify: 해제 원인(08 disconnected)이 없음' using errcode = 'GT500';
    end if;
    v_active := true;
    v_title := '연결 해제';
    v_body := v_center_name || ' 연결이 해제됐어요.';
  elsif p_kind in ('booked', 'promoted', 'booking_cancelled', 'wait_ended') then
    select bk.center_member_id, bk.class_id, bk.status, bk.confirmed_at, bk.confirmed_via into b
      from app.bookings bk where bk.center_id = p_center_id and bk.id = p_source_id;
    if not found or b.class_id <> p_class_id then
      raise exception 'notify: 예약 원인이 없거나 회차가 다름' using errcode = 'GT500';
    end if;
    if not coalesce(case p_kind
         when 'booked' then b.status = 'confirmed' and b.confirmed_via in ('member', 'admin')
         when 'promoted' then b.status = 'confirmed' and b.confirmed_via = 'automatic'
         when 'booking_cancelled' then b.status = 'cancelled' and b.confirmed_at is not null
         else b.status in ('expired', 'cancelled') and b.confirmed_at is null end, false) then
      raise exception 'notify: % 와 예약 상태가 맞지 않음', p_kind using errcode = 'GT500';
    end if;
    v_m := b.center_member_id;
  elsif p_kind = 'class_cancelled' then
    if p_source_id <> p_class_id then
      raise exception 'notify: 폐강 원인은 회차 id' using errcode = 'GT500';
    end if;
    if not exists (select 1 from app.classes x where x.center_id = p_center_id and x.id = p_class_id and x.cancelled_at is not null) then
      raise exception 'notify: 폐강되지 않은 회차' using errcode = 'GT500';
    end if;
    select bk.center_member_id into v_m
      from app.bookings bk join app.center_members cm on cm.center_id = bk.center_id and cm.id = bk.center_member_id
     where bk.center_id = p_center_id and bk.class_id = p_class_id and cm.member_id = p_member_id
     order by bk.id limit 1;
    if v_m is null then
      raise exception 'notify: 폐강 회차에 수신자의 예약·대기가 없음' using errcode = 'GT500';
    end if;
  else  -- pass_issued, pass_changed: 원인 = 대표 19.id
    select lg.kind into g from app.pass_ledger lg
     where lg.center_id = p_center_id and lg.id = p_source_id and lg.pass_id = p_pass_id;
    if not found or not coalesce(case p_kind when 'pass_issued' then g.kind = 'issue'
                                    else g.kind in ('adjust', 'change_end', 'revoke', 'hold_cancel') end, false) then
      raise exception 'notify: 수강권 원인(19)이 없거나 종류가 맞지 않음' using errcode = 'GT500';
    end if;
    select ps.center_member_id, ps.name into p from app.passes ps where ps.center_id = p_center_id and ps.id = p_pass_id;
    v_m := p.center_member_id;
  end if;

  if p_kind not in ('registration', 'disconnected') then
    -- 원인의 M 이 수신자 N 의 것인지(아니면 불변식 오류), 그 M 이 active 인지(아니면 0건)
    if not exists (select 1 from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m
                                                       and cm.member_id = p_member_id) then
      raise exception 'notify: 원인의 센터 회원이 수신자와 다름' using errcode = 'GT500';
    end if;
    v_active := exists (select 1 from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m
                                                            and cm.member_id = p_member_id and cm.status = 'active');
    if not v_active then
      return null;
    end if;
    if p_class_id is not null then
      select x.title, x.starts_at into l from app.classes x where x.center_id = p_center_id and x.id = p_class_id;
      v_at := l.starts_at at time zone 'Asia/Seoul';
      v_class_date := v_at::date;
      v_when := pg_catalog.to_char(v_at, 'FMMM"월" FMDD"일"') || ' ('
                || (array['일', '월', '화', '수', '목', '금', '토'])[pg_catalog.date_part('dow', v_at)::integer + 1]
                || ') ' || pg_catalog.to_char(v_at, 'HH24:MI') || ' ' || l.title;
      v_title := case p_kind when 'booked' then '예약 확정' when 'promoted' then '대기 예약 확정'
                             when 'booking_cancelled' then '예약 취소' when 'wait_ended' then '대기 종료' else '수업 폐강' end;
      v_body := v_when || case p_kind when 'booked' then ' 예약이 확정됐어요.' when 'promoted' then ' 대기가 예약으로 확정됐어요.'
                                      when 'booking_cancelled' then ' 예약이 취소됐어요.' when 'wait_ended' then ' 대기가 끝났어요.'
                                      else ' 수업이 폐강됐어요.' end;
    else
      v_code := pg_catalog.ascii(pg_catalog.right(p.name, 1));
      v_title := case p_kind when 'pass_issued' then '새 수강권' else '수강권 변경' end;
      v_body := p.name || case when p_kind = 'pass_changed' then ' 정보가 바뀌었어요.'
                               when v_code between 44032 and 55203 and (v_code - 44032) % 28 = 0 then '가 등록됐어요.'
                               when v_code between 44032 and 55203 then '이 등록됐어요.'
                               else '이(가) 등록됐어요.' end;
    end if;
  end if;

  insert into app.notifications (member_id, center_id, kind, event_key, title, body, registration_result,
                                 class_id, class_date, pass_id)
  values (p_member_id, p_center_id, p_kind, v_key, v_title, v_body, p_registration_result,
          p_class_id, v_class_date, p_pass_id)
  returning id into v_id;

  select m.push_enabled into v_push from app.members m where m.id = p_member_id;
  if v_push and coalesce((select np.enabled from app.notification_preferences np
                           where np.member_id = p_member_id and np.kind = p_kind), true) then
    insert into app.push_outbox (member_id, notification_id, device_id, available_at)
    select p_member_id, v_id, d.id, pg_catalog.clock_timestamp()
      from app.push_devices d
     where d.member_id = p_member_id and private.member_session_valid(p_member_id, d.session_id)
     order by d.id;
  end if;
  return v_id;
end $$;
comment on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) is
  '21 알림과 적격 기기별 24 생성(05:312-327). 작업 6 지원 9종. 호출자는 C 잠금 아래 업무 거래 안에서 부른다';
revoke all on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) from public, anon, authenticated, service_role;
reset role;
set role gym_deploy;
revoke create on schema core from gym_notify;

-- 마감 대기 정리(05:349·05:78, 06:265 상속). t 기준 13.cancel_closes_at ≤ t 인 C 의 17.waiting 을 expired/deadline 으로 닫고
-- 18 expire(system)와 wait_ended 알림을 쓴다. 해제·탈퇴 사전 정리는 suppress 회원의 건별 알림을 생략한다(05:226).
-- 처리 순서는 회차 시작·회차 id·대기 순번. 두 번째 호출은 0건이다.
create function core.expire_due_waits(p_center_id uuid, p_at timestamptz, p_suppress_member_id uuid)
  returns integer
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  r record;
  b app.bookings;
  v_member uuid;
  n integer;
  v_count integer := 0;
begin
  if p_center_id is null or p_at is null then
    raise exception 'expire_due_waits: 센터·판정 시각 없음' using errcode = 'GT500';
  end if;
  for r in
    select bk.id from app.bookings bk
      join app.classes x on x.center_id = bk.center_id and x.id = bk.class_id
     where bk.center_id = p_center_id and bk.status = 'waiting' and x.cancel_closes_at <= p_at
     order by x.starts_at, x.id, bk.wait_no
       for update of bk
  loop
    select * into b from app.bookings x where x.id = r.id;
    update app.bookings x set status = 'expired', closed_at = p_at, close_reason = 'deadline'
     where x.id = r.id and x.status = 'waiting';
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception 'expire_due_waits: 대기 종료 갱신 수가 1이 아님' using errcode = 'GT500';
    end if;
    perform core.record_booking_event('system', null, r.id, 'expire', b, null);
    select cm.member_id into v_member from app.center_members cm
     where cm.center_id = b.center_id and cm.id = b.center_member_id;
    if v_member is not null and v_member is distinct from p_suppress_member_id then
      perform core.notify(b.center_id, v_member, 'wait_ended', b.id, null, b.class_id, null, null);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

revoke all on function core.record_booking_event(text, uuid, uuid, text, app.bookings, text),
  core.apply_ledger(text, uuid, text, uuid, uuid, text, text, app.passes, app.passes),
  core.expire_due_waits(uuid, timestamptz, uuid) from public, anon, authenticated, service_role;

-- 정의자 함수를 만들 수 있도록 소유자들에게 잠시 private CREATE(끝에서 회수)
grant create on schema private to gym_device_write, gym_member_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 18. 32 register_device(즉시, 기기 등록 SECURITY DEFINER, 소유 gym_device_write, 05:290·06:340·07:267·07:284)
--     첫 동작 t → 검증 → 입력 정규화(Expo 토큰 형식) → 해시(정규화 입력 + 검증한 S) → 요청 키 잠금 → 기존 결과(같은 해시는
--     과거 결과 그대로, 교체 재실행 없음, 다른 해시는 REQUEST_CONFLICT) → 01 잠금 → 세션·종료 표식 재검사 →
--     제출 토큰 잠금(이름 공간 72003, 행 부재 포함) → 같은 N·S 또는 제출 토큰의 23 을 id 순으로 잠금 → 새 문장으로 재검사 →
--     같은 N·S·토큰이고 reset=false 면 V 유지(platform·이전과 다른 registered_at), 그 밖에는 0~2행과 종속 24(FK 연쇄)를 지우고
--     새 V 한 건 → 25 와 한 거래.
-- -------------------------------------------------------------------------------------
set role gym_device_write;
create function private.register_device_from_session(p_token text, p_platform text, p_reset boolean, p_request_id uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 판정 시각 t(첫 동작)
  u uuid; s uuid; a record; v_member uuid; v_input jsonb; v_hash bytea; v_prev record;
  v_token text; v_keep uuid; v_new uuid;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  v_member := a.member_id;
  if p_request_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  begin
    v_input := private.normalize_command_input('register_device', pg_catalog.jsonb_build_object(
                 'token', p_token, 'platform', p_platform, 'reset', p_reset));
  exception when sqlstate 'GT400' then
    return private.envelope_fail('INVALID_INPUT');
  end;
  v_token := v_input ->> 'token';
  v_hash := private.command_input_hash(v_input || pg_catalog.jsonb_build_object('session_id', s));

  begin
    perform private.lock_request_key('member', v_member, 'register_device', p_request_id);
    select rr.state, rr.result_code, rr.result_ref into v_prev
      from private.resolve_result('member', v_member, 'register_device', p_request_id, v_hash) rr;
    if found then
      if v_prev.state = 'CONFLICT' then
        return private.envelope_fail('REQUEST_CONFLICT');
      elsif v_prev.result_code <> 'OK' then
        return private.envelope_fail(v_prev.result_code);
      end if;
      return private.envelope_ok(private.command_result_data('register_device', v_prev.result_ref));
    end if;

    perform 1 from app.members m where m.id = v_member for no key update;
    select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
    if a.code is not null then
      return private.envelope_fail(a.code);
    elsif a.member_id is distinct from v_member then
      return private.envelope_fail('STATE_CHANGED');
    end if;

    -- 제출 토큰 단위 거래 잠금(행 부재 포함). 이름 공간 72003(push_token), 키는 토큰 SHA-256 앞 32비트
    perform pg_catalog.pg_advisory_xact_lock(72003, ('x' || pg_catalog.left(pg_catalog.encode(
              pg_catalog.sha256(pg_catalog.convert_to(v_token, 'UTF8')), 'hex'), 8))::bit(32)::integer);
    perform 1 from app.push_devices d
     where (d.member_id = v_member and d.session_id = s) or d.token = v_token
     order by d.id for update;
    -- 잠금 뒤 새 문장으로 세션과 두 조건을 다시 본다
    select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
    if a.code is not null then
      return private.envelope_fail(a.code);
    end if;

    begin
      select d.id into v_keep from app.push_devices d
       where d.member_id = v_member and d.session_id = s and d.token = v_token and not (v_input ->> 'reset')::boolean;
      if v_keep is not null then
        update app.push_devices d
           set platform = v_input ->> 'platform',
               registered_at = greatest(pg_catalog.clock_timestamp(), d.registered_at + interval '1 microsecond')
         where d.id = v_keep;
        v_new := v_keep;
      else
        delete from app.push_devices d where (d.member_id = v_member and d.session_id = s) or d.token = v_token;
        insert into app.push_devices (member_id, session_id, token, platform, token_kind, registered_at)
        values (v_member, s, v_token, v_input ->> 'platform', 'expo', pg_catalog.clock_timestamp())
        returning id into v_new;
      end if;
      insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
      values ('member', v_member, 'register_device', p_request_id, v_hash, 'OK', v_new);
    exception when unique_violation then
      -- 결과 삽입 충돌 등: 기기 변경까지 되돌리고(이 블록) 앞선 결과를 다시 확인한다(05 2절 6)
      select rr.state, rr.result_code, rr.result_ref into v_prev
        from private.resolve_result('member', v_member, 'register_device', p_request_id, v_hash) rr;
      if not found then
        raise;
      elsif v_prev.state = 'CONFLICT' then
        return private.envelope_fail('REQUEST_CONFLICT');
      elsif v_prev.result_code <> 'OK' then
        return private.envelope_fail(v_prev.result_code);
      end if;
      return private.envelope_ok(private.command_result_data('register_device', v_prev.result_ref));
    end;
    return private.envelope_ok(private.command_result_data('register_device', v_new));
  exception when lock_not_available or deadlock_detected or serialization_failure then
    return private.envelope_fail('TEMPORARILY_UNAVAILABLE');
  end;
end $$;
revoke all on function private.register_device_from_session(text, text, boolean, uuid) from public, anon, authenticated, service_role;
grant execute on function private.register_device_from_session(text, text, boolean, uuid) to authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 19. X8 get_command_result: register_device 결과 조회(본문만 교체, 소유 gym_member_read). 07:284 원 S 의
--     X8(register_device,R,null,{token,platform,reset}). 해시에 검증한 S 를 더하므로 다른 S 의 같은 R·입력은 REQUEST_CONFLICT
-- -------------------------------------------------------------------------------------
set role gym_member_read;
create or replace function private.get_command_result_from_session(p_operation text, p_request_id uuid, p_center_id uuid, p_input jsonb)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record; v_input jsonb; v_prev record; v_hash bytea;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  if p_operation is null or p_request_id is null or p_operation not in ('update_profile', 'register_device') then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if p_center_id is not null then           -- 전역 동작은 C 가 null 이어야 한다(07 2절 X8)
    return private.envelope_fail('INVALID_INPUT');
  end if;
  begin
    v_input := private.normalize_command_input(p_operation, p_input);
  exception when sqlstate 'GT400' then
    return private.envelope_fail('INVALID_INPUT');
  end;
  v_hash := case when p_operation = 'register_device'
                 then private.command_input_hash(v_input || pg_catalog.jsonb_build_object('session_id', s))
                 else private.command_input_hash(v_input) end;
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result('member', a.member_id, p_operation, p_request_id, v_hash) rr;
  if not found then
    return private.envelope_ok(pg_catalog.jsonb_build_object('state', 'UNKNOWN'));
  end if;
  if v_prev.state = 'CONFLICT' then
    return private.envelope_fail('REQUEST_CONFLICT');
  end if;
  if v_prev.result_code <> 'OK' then
    return private.envelope_fail(v_prev.result_code);
  end if;
  return private.envelope_ok(pg_catalog.jsonb_build_object(
           'state', 'DONE', 'result', private.command_result_data(p_operation, v_prev.result_ref)));
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 20. api(노출, 배포 역할 소유 SECURITY INVOKER, 얇은 위임). 인자 이름이 RPC 키(07:267 token·platform·reset + R)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
create function api.register_device(token text, platform text, reset boolean, request_id uuid) returns jsonb
  language sql volatile security invoker set search_path = '' as $$
  select private.register_device_from_session($1, $2, $3, $4)
$$;
revoke all on function api.register_device(text, text, boolean, uuid) from public, anon, authenticated, service_role;
grant execute on function api.register_device(text, text, boolean, uuid) to authenticated;

revoke create on schema private from gym_actor_check, gym_device_write, gym_member_read;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy, gym_actor_check, gym_member_read, gym_notify, gym_device_write
   to postgres with inherit false, set false;

-- Data API 스키마 캐시 갱신
notify pgrst, 'reload schema';
