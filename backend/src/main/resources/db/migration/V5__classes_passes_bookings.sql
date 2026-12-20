-- =====================================================================================
-- V5 업무 기준선 2부: 수업 종류 12·수업 회차 13·수강권 14·허용 종류 15·홀딩 16(표만)·예약과 대기 17·예약 사건 18·
--   수강권 원장 19, 21 의 (C,class_id)→13·(C,pass_id)→14 FK, 관리자 40 create_class_type·41 create_class·45 issue_pass,
--   회원 13 list_classes·14 get_class_options·16 list_my_bookings·17 list_passes·18 get_pass_history,
--   회원 22 book_class·23 cancel_booking·24 join_waitlist·25 cancel_wait(승격·원장·사건·소진·21 알림 포함),
--   실행 통로의 t 기준 마감 대기 정리(05 2장 6, V4 의 다음 단계 연결 지점)
-- 근거: docs/backend/04-table-specification.md 12~19·21·예약 판정·승격·소진일, 05-database-functions.md 1장·2장·4장·6장·7장·
--       9장·10장, 06-security.md 역할 표·테이블별 적용표·내부 정책, 07-api-specification.md 1장·2장·5장·7장
-- 옛 이관 대응: journey4(12·13 표), journey6(14~19 표·record_booking_event·apply_ledger), journey9(refresh_exhaustion·
--       issue_pass·조회 13·14·16·17·18), journey9b(pass_zero_day), journey10(notify 예약·수강권 분기·apply_ledger 개정·
--       check_booking·booking_effect·promote_waitlist·close_bookings·booking_command), journey10b(예약 전이 정책)를
--       V2~V4 규약으로 옮겼다. 객체별 대응은 backend/docs/flyway-migration-map.md 의 V5 절.
-- 다음 단계에 연결할 지점(이번 범위 밖, 본문에 "다음 단계 연결 지점"으로 표시): 15 get_calendar·X6 get_class_roster,
--       16 홀딩 쓰기 19·20·21·49, 관리자 대리 50·51·52·출석 53, 수업 변경 42·43·44, 수강권 변경 46·47·48, 39 설정 변경,
--       11·12·38 해제와 탈퇴(34)의 예약 일괄 정리, X5 get_center_member, 시스템 진입점 call_system_command 와
--       expire_waits·refresh_exhausted_passes 의 @Scheduled 호출, 22·24 알림 설정·발송 대기, 20 공지와 21 의 announcement FK.
--
-- V2~V4 규약을 따른다(V4 머리 주석과 같음)
--   - 주체는 거래 한정 설정값(request_actor), 판정 시각 t 는 Spring 이 주입한 Clock 값(p_now)이다(사용자 결정 2026-12-20).
--   - 한 호출 한 거래. 최종 업무 거절은 오류(SQLSTATE)로 거래 전체를 롤백하고 25 에 남기지 않는다. 같은 R 의 재전송은
--     기존 결과 없이 새 t 로 다시 판정한다(사용자 결정 2026-12-20). 일시 실패(55P03·40P01·40001·57014)는 저장점 없이
--     오류를 그대로 전파해 거래 전체가 롤백되고 Spring 이 TEMPORARILY_UNAVAILABLE(503)로 바꾼다. 서버 자동 재시도는 없다.
--     V4 17절 call_command 머리 주석의 일시 실패 목록은 57014(문장 시간 초과)가 빠져 있었다. Spring 의 변환표
--     (SqlStateErrorTranslator)는 V4 때부터 57014 를 포함했고 동작은 같다. V4 파일은 고치지 않고 이 주석과 대응표 V5 절에 적는다.
--   - 실행 통로: 예약·취소·대기(22~25)와 관리자 40·41·45 는 call_command → accept_command → run_command 로만 실행한다.
--     22~25 는 입력에 C 가 없어 accept_command 가 L·B 의 부모에서 C 를 찾는다(05 1장 "등록 호출에서 C 가 생략되면 L·P·B 에서").
--     주체의 active 센터 밖이거나 다른 회원의 B 면 GA004(존재를 숨김).
--   - 잠금 순서: 요청 키(72002) → 회원 01 행(회원 동작) → 센터 05 행 → 재조회. 같은 센터의 예약·취소·대기·승격·발급은
--     센터 행 잠금으로 줄을 서므로 정원 초과·이중 차감이 없다(D11 "센터 행 잠금 + 재집계"). 새 advisory 이름 공간은 없다
--     (72001~72007 사용 중, 다음 번호는 72008).
--   - 마감 대기 정리(05 2장 6): 이 파일의 실행 통로 업무(40·41·45·22~25)는 센터 잠금 직후 t 기준으로 취소 마감이 지난
--     waiting 을 expired/deadline 으로 닫고 18·wait_ended 를 쓴다. V4 의 신청·연결 변경(06·07·08·36·37)은 17 을 바꾸지
--     않아 넣지 않았다(조회는 마감 대기를 이미 뺀다). 독립 작업(@Scheduled)은 다음 단계 연결 지점이다.
--
-- 새 오류 SQLSTATE(07 2장 409 업무 코드, 모두 retryable=false. Spring SqlStateErrorTranslator 와 같아야 한다)
--   GA009 NOT_OPEN, GA010 BOOKING_CLOSED, GA011 CLASS_FULL, GA012 WAITLIST_CLOSED, GA013 TIME_CONFLICT,
--   GA014 PASS_REVOKED, GA015 PASS_TYPE_MISMATCH, GA016 PASS_EXPIRED, GA017 PASS_OUT_OF_PERIOD, GA018 PASS_ON_HOLD,
--   GA019 PASS_EXHAUSTED, GA020 CANCEL_CLOSED, GA021 CANCEL_LIMIT_EXCEEDED. 기존 GA001~GA008 은 그대로다.
--   불변식 위반(원장 합계 불일치·원인 불일치 등)은 errcode 없이(P0001) 또는 22023 으로 내 INTERNAL_ERROR 가 된다.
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

-- -------------------------------------------------------------------------------------
-- 1. 역할(06 역할 표. 이번에 정한 가칭). 이미 있으면 속성만 확인한다.
--      gym_booking_read  13 list_classes·14 get_class_options·16 list_my_bookings·17 list_passes·18 get_pass_history 소유자
--                        (본인 등록 센터의 12·13, 본인 14·15·16·19·17 만. 전환 전 gym_class_read·gym_pass_read 를 하나로 합침)
--      gym_class_count   private.class_counts 소유자(인원·순위 집계 전용. 다른 회원의 17 은 개수로만 나간다)
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_booking_read', 'gym_class_count'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 % 의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE.
do $$
begin
  execute format('grant gym_deploy, gym_actor_check, gym_notify, gym_command_accept, gym_command_exec, gym_booking_read, '
                 'gym_class_count to %I with inherit false, set true', current_user);
end $$;

set role gym_booking_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_class_count; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 표(04 12~19. 모두 gym_deploy 소유 app 스키마, ENABLE·FORCE RLS). 열·제약은 04 와 전환 전 journey4·6 그대로다.
-- -------------------------------------------------------------------------------------
set role gym_deploy;

-- 2-1. 12 class_types(추가형)
create table app.class_types (
  id         uuid not null default gen_random_uuid() primary key,
  center_id  uuid not null,
  name       text not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint class_types_center_id_id_key unique (center_id, id),
  constraint class_types_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint class_types_name_not_blank check (pg_catalog.length(pg_catalog.btrim(name)) > 0)
);
comment on table app.class_types is '12 수업 종류(추가형). 40 create_class_type 만 쓴다';

-- 2-2. 13 classes(변경형). 시각 순서는 DB 가 막는다. 41 이 11 의 분 값을 시작에서 빼 네 시각을 만든다.
create table app.classes (
  id                uuid not null default gen_random_uuid() primary key,
  center_id         uuid not null,
  class_type_id     uuid not null,
  title             text not null,
  description       text not null,
  instructor_name   text not null,
  starts_at         timestamptz not null,
  ends_at           timestamptz not null,
  capacity          integer not null,
  wait_capacity     integer not null,
  opens_at          timestamptz not null,
  booking_closes_at timestamptz not null,
  cancel_closes_at  timestamptz not null,
  remind_at         timestamptz not null,
  is_visible        boolean not null,
  cancelled_at      timestamptz,
  created_at        timestamptz not null default clock_timestamp(),
  updated_at        timestamptz not null,
  constraint classes_center_id_id_key unique (center_id, id),
  constraint classes_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint classes_class_type_fkey foreign key (center_id, class_type_id)
    references app.class_types (center_id, id) on delete restrict,
  constraint classes_capacity_check check (capacity > 0 and wait_capacity >= 0),
  constraint classes_clock_order_check check (opens_at < booking_closes_at and booking_closes_at <= starts_at
                                              and starts_at < ends_at and cancel_closes_at <= starts_at),
  constraint classes_remind_check check (remind_at <= starts_at - interval '1 minute')
);
create index classes_center_id_starts_at_id_idx on app.classes (center_id, starts_at, id);
create index classes_cancel_closes_at_idx on app.classes (cancel_closes_at) where cancelled_at is null;
create index classes_remind_at_idx on app.classes (remind_at) where cancelled_at is null;
comment on table app.classes is '13 수업 회차(변경형). 이번 쓰기 경로는 41 create_class 만(42~44 는 다음 단계)';
create trigger classes_set_row_timestamps before insert or update on app.classes
  for each row execute function private.set_row_timestamps();

-- 2-3. 14 passes(변경형). 현재 값은 읽기에 쓰고 19 의 증감 합으로 검산한다(core.apply_ledger 만 잔여를 바꾼다).
create table app.passes (
  id                uuid not null default gen_random_uuid() primary key,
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
  created_at        timestamptz not null default clock_timestamp(),
  updated_at        timestamptz not null,
  constraint passes_center_id_id_key unique (center_id, id),
  constraint passes_center_id_center_member_id_id_key unique (center_id, center_member_id, id),
  constraint passes_member_fkey foreign key (center_id, center_member_id)
    references app.center_members (center_id, id) on delete restrict,
  constraint passes_issued_by_fkey foreign key (center_id, issued_by)
    references app.center_admins (center_id, id) on delete restrict,
  constraint passes_name_not_blank check (pg_catalog.length(pg_catalog.btrim(name)) > 0),
  constraint passes_period_check check (starts_on <= ends_on),
  constraint passes_kind_check check (kind in ('count', 'unlimited')),
  constraint passes_uses_check check (
    (kind = 'count' and total_uses is not null and remaining_uses is not null
       and 0 <= remaining_uses and remaining_uses <= total_uses)
    or (kind = 'unlimited' and total_uses is null and remaining_uses is null)),
  constraint passes_cancels_check check (
    (cancel_limit is null and cancels_left is null)
    or (cancel_limit is not null and cancels_left is not null and 0 <= cancels_left and cancels_left <= cancel_limit)),
  constraint passes_hold_days_check check (0 <= hold_days_left and hold_days_left <= hold_days_limit),
  constraint passes_holds_check check (0 <= holds_left and holds_left <= hold_count_limit),
  constraint passes_exhausted_check check (exhausted_on is null or (kind = 'count' and remaining_uses = 0)),
  constraint passes_limit_p0_check check (limit_unit is null and limit_count is null)
);
create index passes_center_member_id_ends_on_idx on app.passes (center_member_id, ends_on);
create index passes_ends_on_idx on app.passes (ends_on) where revoked_at is null;
comment on table app.passes is '14 발급 수강권(변경형). 45 issue_pass 가 만들고 잔여·소진일은 core.apply_ledger·refresh_exhaustion 만 바꾼다';
create trigger passes_set_row_timestamps before insert or update on app.passes
  for each row execute function private.set_row_timestamps();

-- 2-4. 15 pass_class_types(추가형). 발급 때만 추가
create table app.pass_class_types (
  center_id      uuid not null,
  pass_id        uuid not null,
  class_type_id  uuid not null,
  created_at     timestamptz not null default clock_timestamp(),
  constraint pass_class_types_pkey primary key (pass_id, class_type_id),
  constraint pass_class_types_pass_fkey foreign key (center_id, pass_id)
    references app.passes (center_id, id) on delete restrict,
  constraint pass_class_types_class_type_fkey foreign key (center_id, class_type_id)
    references app.class_types (center_id, id) on delete restrict
);
comment on table app.pass_class_types is '15 허용 수업 종류(추가형). 45 issue_pass 만 쓴다';

-- 2-5. 16 pass_holds(변경형). 이번에는 표와 예약 자격 판정(PASS_ON_HOLD)만. 쓰기(19·20·21·49)는 다음 단계 연결 지점.
create table app.pass_holds (
  id              uuid not null default gen_random_uuid() primary key,
  center_id       uuid not null,
  pass_id         uuid not null,
  starts_on       date not null,
  requested_end   date not null,
  effective_end   date not null,
  cancelled_at    timestamptz,
  ended_early_at  timestamptz,
  ended_by        text,
  admin_id        uuid,
  created_at      timestamptz not null default clock_timestamp(),
  updated_at      timestamptz not null,
  constraint pass_holds_center_id_pass_id_id_key unique (center_id, pass_id, id),
  constraint pass_holds_pass_fkey foreign key (center_id, pass_id)
    references app.passes (center_id, id) on delete restrict,
  constraint pass_holds_admin_fkey foreign key (center_id, admin_id)
    references app.center_admins (center_id, id) match simple on delete restrict,
  constraint pass_holds_period_check check (starts_on <= effective_end and effective_end <= requested_end),
  constraint pass_holds_end_check check (not (cancelled_at is not null and ended_early_at is not null)
    and (ended_by is not null) = (cancelled_at is not null or ended_early_at is not null)),
  constraint pass_holds_ended_by_check check (ended_by is null or ended_by in ('member', 'admin', 'system')),
  constraint pass_holds_admin_check check (coalesce(ended_by = 'admin', false) = (admin_id is not null)),
  constraint pass_holds_effective_end_check check (ended_early_at is not null or effective_end = requested_end)
);
create index pass_holds_pass_id_effective_end_idx on app.pass_holds (pass_id, effective_end) where cancelled_at is null;
comment on table app.pass_holds is '16 홀딩(변경형). 이번에는 표와 자격 판정만, 쓰기 경로는 다음 단계';
create trigger pass_holds_set_row_timestamps before insert or update on app.pass_holds
  for each row execute function private.set_row_timestamps();

-- 2-6. 17 bookings(변경형). 상태표·쌍·종료 코드. 같은 M·L 의 유효(waiting·confirmed) 행은 하나, wait_no 는 L 별 고유.
create table app.bookings (
  id                   uuid not null default gen_random_uuid() primary key,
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
  created_at           timestamptz not null default clock_timestamp(),
  updated_at           timestamptz not null,
  constraint bookings_center_id_center_member_id_id_key unique (center_id, center_member_id, id),
  constraint bookings_center_id_pass_id_id_key unique (center_id, pass_id, id),
  constraint bookings_class_fkey foreign key (center_id, class_id)
    references app.classes (center_id, id) on delete restrict,
  constraint bookings_pass_fkey foreign key (center_id, center_member_id, pass_id)
    references app.passes (center_id, center_member_id, id) on delete restrict,
  constraint bookings_checked_by_fkey foreign key (center_id, checked_by)
    references app.center_admins (center_id, id) match simple on delete restrict,
  constraint bookings_status_check check (status in ('waiting', 'confirmed', 'cancelled', 'expired')),
  constraint bookings_wait_pair_check check ((wait_no is null) = (waited_at is null)),
  constraint bookings_confirm_pair_check check ((confirmed_at is null) = (confirmed_via is null)),
  constraint bookings_close_pair_check check ((closed_at is null) = (close_reason is null)),
  constraint bookings_attendance_set_check check ((attendance is null) = (checked_at is null)
    and (attendance is null) = (checked_by is null)),
  constraint bookings_wait_no_check check (wait_no is null or wait_no > 0),
  constraint bookings_confirmed_via_check check (confirmed_via is null
    or (confirmed_via = 'automatic' and wait_no is not null)
    or (confirmed_via = 'member' and wait_no is null)
    or confirmed_via = 'admin'),
  constraint bookings_attendance_check check (attendance is null or attendance in ('present', 'absent')),
  constraint bookings_close_reason_check check (close_reason is null or close_reason in ('member_cancel', 'admin_cancel',
    'class_cancel', 'disconnect', 'withdrawal', 'revoke', 'shorten', 'hold_cancel', 'deadline', 'ineligible')),
  constraint bookings_close_reason_status_check check (close_reason is null
    or close_reason not in ('deadline', 'ineligible') or status = 'expired'),
  constraint bookings_state_check check (case status
    when 'waiting' then wait_no is not null and confirmed_at is null and closed_at is null and attendance is null
    when 'confirmed' then confirmed_at is not null and closed_at is null
    when 'cancelled' then closed_at is not null and (confirmed_at is not null or wait_no is not null)
                          and (attendance is null or confirmed_at is not null)
    when 'expired' then wait_no is not null and confirmed_at is null and closed_at is not null and attendance is null
    else false end),
  constraint bookings_reminder_check check (reminder_created_at is null
    or (confirmed_at is not null and status in ('confirmed', 'cancelled')))
);
create unique index bookings_member_class_key on app.bookings (center_member_id, class_id)
  where status in ('waiting', 'confirmed');
create unique index bookings_class_wait_no_key on app.bookings (class_id, wait_no) where wait_no is not null;
create index bookings_class_id_status_wait_no_idx on app.bookings (class_id, status, wait_no);
create index bookings_center_member_id_status_class_id_idx on app.bookings (center_member_id, status, class_id);
create index bookings_pass_id_status_class_id_idx on app.bookings (pass_id, status, class_id);
comment on table app.bookings is '17 예약과 대기(변경형). 22~25·승격·마감 대기 정리가 쓴다. 바꿀 때마다 18 을 함께 쓴다';
create trigger bookings_set_row_timestamps before insert or update on app.bookings
  for each row execute function private.set_row_timestamps();

-- 2-7. 18 booking_events(추가형). 전이별 필수값
create table app.booking_events (
  id                uuid not null default gen_random_uuid() primary key,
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
  created_at        timestamptz not null default clock_timestamp(),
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

-- 2-8. 19 pass_ledger(추가형). 원인·증감 형식
create table app.pass_ledger (
  id               uuid not null default gen_random_uuid() primary key,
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
  created_at       timestamptz not null default clock_timestamp(),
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
  constraint pass_ledger_reason_check check (reason_code in ('issue', 'debit', 'refund', 'cancel_use', 'adjust',
    'hold', 'hold_cancel', 'hold_end', 'change_end', 'revoke', 'member_cancel', 'admin_cancel', 'class_cancel',
    'disconnect', 'withdrawal', 'shorten', 'deadline', 'ineligible', 'promote')),
  constraint pass_ledger_cause_check check (
    (booking_id is not null) = (kind in ('debit', 'refund', 'cancel_use'))
    and (hold_id is not null) = (kind in ('hold', 'hold_cancel', 'hold_end'))),
  constraint pass_ledger_end_check check (case
    when kind = 'issue' then old_end is null and new_end is not null
    when kind in ('change_end', 'hold', 'hold_cancel', 'hold_end') then old_end is not null and new_end is not null
    else old_end is null and new_end is null end),
  constraint pass_ledger_delta_check check (case kind
    when 'issue' then actor_kind = 'admin' and total_delta >= 0 and uses_delta = total_delta and cancels_delta >= 0
                      and hold_days_delta >= 0 and holds_delta >= 0
    when 'debit' then total_delta = 0 and uses_delta = -1 and cancels_delta = 0 and hold_days_delta = 0 and holds_delta = 0
    when 'refund' then total_delta = 0 and uses_delta = 1 and cancels_delta in (0, -1) and hold_days_delta = 0
                       and holds_delta = 0
    when 'cancel_use' then total_delta = 0 and uses_delta = 0 and cancels_delta = -1 and hold_days_delta = 0
                           and holds_delta = 0
    when 'adjust' then actor_kind = 'admin' and note is not null and pg_catalog.length(pg_catalog.btrim(note)) > 0
                       and total_delta = uses_delta and total_delta <> 0 and cancels_delta = 0
                       and hold_days_delta = 0 and holds_delta = 0
    when 'hold' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta < 0 and holds_delta = -1
    when 'hold_cancel' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta > 0
                            and holds_delta = 1
    when 'hold_end' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta >= 0
                         and holds_delta = 0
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

-- 2-9. 21 notifications 의 수업·수강권 FK(V4 2-9 의 다음 단계 연결 지점). 20 공지 FK 는 20 을 만드는 V 파일에서.
alter table app.notifications
  add constraint notifications_class_fkey foreign key (center_id, class_id)
    references app.classes (center_id, id) on delete restrict,
  add constraint notifications_pass_fkey foreign key (center_id, pass_id)
    references app.passes (center_id, id) on delete restrict;
comment on table app.notifications is '21 개인 알림(변경형). 쓰기 경로는 core.notify(V4 registration, V5 예약·발급 다섯 종류)';

-- 표 권한 회수와 RLS(06 배포 기준 2·4). 정책이 없는 역할은 모두 거절된다.
revoke all on app.class_types, app.classes, app.passes, app.pass_class_types, app.pass_holds, app.bookings,
  app.booking_events, app.pass_ledger from public;
alter table app.class_types enable row level security;
alter table app.class_types force row level security;
alter table app.classes enable row level security;
alter table app.classes force row level security;
alter table app.passes enable row level security;
alter table app.passes force row level security;
alter table app.pass_class_types enable row level security;
alter table app.pass_class_types force row level security;
alter table app.pass_holds enable row level security;
alter table app.pass_holds force row level security;
alter table app.bookings enable row level security;
alter table app.bookings force row level security;
alter table app.booking_events enable row level security;
alter table app.booking_events force row level security;
alter table app.pass_ledger enable row level security;
alter table app.pass_ledger force row level security;

-- -------------------------------------------------------------------------------------
-- 3. 공용 도우미(gym_deploy 소유 SECURITY INVOKER. 쓰는 소유자에게만 EXECUTE)
-- -------------------------------------------------------------------------------------

-- 3-1. 실행 통로 인자 정규화(V4 3절 함수를 다시 정의. V4 동작의 키·검사는 그대로 두고 V5 동작을 더한다).
--   UUID 는 소문자 표준 표기, 시각은 UTC 마이크로초 표기, 날짜는 YYYY-MM-DD, 정수는 JSON 정수로 통일하고 모든 키를
--   명시해(NULL 포함) 같은 의미의 입력이 같은 해시가 되게 한다. 형식·범위 위반은 GA002.
create or replace function private.command_arguments(p_operation text, p_arguments jsonb) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v_keys text[];
  v_given text[];
  v_mode text;
  v_m uuid;
  v_s uuid;
  v_ids uuid[];
  v_n integer;
  v_start timestamptz;
  v_end timestamptz;
  v_on date;
  v_off date;
  v_kind text;
begin
  v_keys := case p_operation
    when 'request_join' then array['term_id']
    when 'cancel_join' then array['join_request_id']
    when 'delete_rejected_join' then array['join_request_id']
    when 'reject_join' then array['join_request_id']
    when 'approve_join' then array['center_member_id', 'confirmed', 'join_request_id', 'mode', 'previous_snapshot_id',
                                   'review']
    when 'book_class' then array['class_id', 'pass_id']
    when 'join_waitlist' then array['class_id', 'pass_id']
    when 'cancel_booking' then array['booking_id']
    when 'cancel_wait' then array['booking_id']
    when 'create_class_type' then array['name']
    when 'create_class' then array['capacity', 'class_type_id', 'description', 'ends_at', 'instructor_name', 'is_visible',
                                   'starts_at', 'title', 'wait_capacity']
    when 'issue_pass' then array['cancel_limit', 'center_member_id', 'class_type_ids', 'ends_on', 'hold_count_limit',
                                 'hold_days_limit', 'kind', 'name', 'starts_on', 'total_uses']
    end;
  if v_keys is null or p_arguments is null or pg_catalog.jsonb_typeof(p_arguments) <> 'object' then
    raise exception 'command_arguments: 동작 또는 인자 형식' using errcode = 'GA002';
  end if;
  select coalesce(pg_catalog.array_agg(k order by k collate "C"), array[]::text[]) into v_given
    from pg_catalog.jsonb_object_keys(p_arguments) k;
  if v_given <> v_keys then
    raise exception 'command_arguments: 인자 키' using errcode = 'GA002';
  end if;
  begin
    if p_operation = 'request_join' then
      if pg_catalog.jsonb_typeof(p_arguments -> 'term_id') <> 'string' then
        raise exception 'term_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('term_id', ((p_arguments ->> 'term_id')::uuid)::text);
    elsif p_operation in ('cancel_join', 'delete_rejected_join', 'reject_join') then
      if pg_catalog.jsonb_typeof(p_arguments -> 'join_request_id') <> 'string' then
        raise exception 'join_request_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('join_request_id', ((p_arguments ->> 'join_request_id')::uuid)::text);
    elsif p_operation = 'approve_join' then
      -- 36 approve_join(V4 와 같음)
      v_mode := p_arguments ->> 'mode';
      v_m := (p_arguments ->> 'center_member_id')::uuid;
      v_s := (p_arguments ->> 'previous_snapshot_id')::uuid;
      if pg_catalog.jsonb_typeof(p_arguments -> 'join_request_id') <> 'string'
         or v_mode is null or v_mode not in ('new', 'reconnect', 'restore')
         or pg_catalog.jsonb_typeof(p_arguments -> 'review') <> 'string'
         or pg_catalog.btrim(p_arguments ->> 'review') = ''
         or p_arguments -> 'confirmed' is distinct from 'true'::jsonb
         or pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') not in ('string', 'null')
         or pg_catalog.jsonb_typeof(p_arguments -> 'previous_snapshot_id') not in ('string', 'null')
         or (v_m is null) <> (v_s is null) or (v_m is null) <> (v_mode = 'new') then
        raise exception 'approve_join 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object(
        'join_request_id', ((p_arguments ->> 'join_request_id')::uuid)::text, 'mode', v_mode,
        'review', p_arguments ->> 'review', 'center_member_id', v_m::text, 'previous_snapshot_id', v_s::text,
        'confirmed', true);
    elsif p_operation in ('book_class', 'join_waitlist') then
      -- 22·24 (L,P)
      if pg_catalog.jsonb_typeof(p_arguments -> 'class_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string' then
        raise exception 'class_id·pass_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('class_id', ((p_arguments ->> 'class_id')::uuid)::text,
                                           'pass_id', ((p_arguments ->> 'pass_id')::uuid)::text);
    elsif p_operation in ('cancel_booking', 'cancel_wait') then
      -- 23·25 (B)
      if pg_catalog.jsonb_typeof(p_arguments -> 'booking_id') <> 'string' then
        raise exception 'booking_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('booking_id', ((p_arguments ->> 'booking_id')::uuid)::text);
    elsif p_operation = 'create_class_type' then
      -- 40 (name:s) 공백 이름은 입력 오류, 동명 허용(07 7장)
      if pg_catalog.jsonb_typeof(p_arguments -> 'name') <> 'string'
         or pg_catalog.length(pg_catalog.btrim(p_arguments ->> 'name')) = 0 then
        raise exception 'name' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('name', p_arguments ->> 'name');
    elsif p_operation = 'create_class' then
      -- 41 NewLesson(07 7장). 시각은 오프셋 필수 RFC 3339, 시작의 한국 시각은 9999-12-31 자정 미만(07 1장 배타 상한).
      --   정원 양수, 대기 정원 NULL(센터 기본값) 또는 0 이상. 시작 < 종료와 네 시각 순서는 create_class·CHECK 가 본다.
      if pg_catalog.jsonb_typeof(p_arguments -> 'class_type_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'title') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'description') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'instructor_name') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'is_visible') <> 'boolean'
         or pg_catalog.jsonb_typeof(p_arguments -> 'starts_at') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'ends_at') <> 'string'
         or (p_arguments ->> 'starts_at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$'
         or (p_arguments ->> 'ends_at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then
        raise exception 'create_class 인자' using errcode = 'GA002';
      end if;
      v_start := (p_arguments ->> 'starts_at')::timestamptz;
      v_end := (p_arguments ->> 'ends_at')::timestamptz;
      if (v_start at time zone 'Asia/Seoul') >= timestamp '9999-12-31 00:00:00' or v_start >= v_end then
        raise exception 'create_class 시각' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object(
        'class_type_id', ((p_arguments ->> 'class_type_id')::uuid)::text,
        'title', p_arguments ->> 'title', 'description', p_arguments ->> 'description',
        'instructor_name', p_arguments ->> 'instructor_name', 'is_visible', p_arguments -> 'is_visible',
        'starts_at', private.utc_text(v_start), 'ends_at', private.utc_text(v_end),
        'capacity', private.json_integer(p_arguments -> 'capacity', 1, false),
        'wait_capacity', private.json_integer(p_arguments -> 'wait_capacity', 0, true));
    end if;
    -- 45 issue_pass Issue(07 7장): active M, 시작 ≤ 종료(≤ 9999-12-31), 한도·전체 0 이상, count 는 전체 필수,
    --   unlimited 는 전체 NULL, 같은 C 의 K 한 개 이상(중복·NULL 원소는 입력 오류). 취소 한도 NULL 은 무제한.
    v_kind := p_arguments ->> 'kind';
    if pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') <> 'string'
       or pg_catalog.jsonb_typeof(p_arguments -> 'name') <> 'string'
       or pg_catalog.length(pg_catalog.btrim(p_arguments ->> 'name')) = 0
       or pg_catalog.jsonb_typeof(p_arguments -> 'kind') <> 'string' or v_kind not in ('count', 'unlimited')
       or pg_catalog.jsonb_typeof(p_arguments -> 'starts_on') <> 'string'
       or pg_catalog.jsonb_typeof(p_arguments -> 'ends_on') <> 'string'
       or (p_arguments ->> 'starts_on') !~ '^\d{4}-\d{2}-\d{2}$' or (p_arguments ->> 'ends_on') !~ '^\d{4}-\d{2}-\d{2}$'
       or pg_catalog.jsonb_typeof(p_arguments -> 'class_type_ids') <> 'array'
       or (v_kind = 'count') <> (pg_catalog.jsonb_typeof(p_arguments -> 'total_uses') = 'number') then
      raise exception 'issue_pass 인자' using errcode = 'GA002';
    end if;
    v_on := (p_arguments ->> 'starts_on')::date;
    v_off := (p_arguments ->> 'ends_on')::date;
    if v_on > v_off or exists (select 1 from pg_catalog.jsonb_array_elements(p_arguments -> 'class_type_ids') e
                                where pg_catalog.jsonb_typeof(e) <> 'string') then
      raise exception 'issue_pass 기간·종류' using errcode = 'GA002';
    end if;
    select pg_catalog.array_agg(x order by x), pg_catalog.count(distinct x) into v_ids, v_n
      from (select (e #>> '{}')::uuid x from pg_catalog.jsonb_array_elements(p_arguments -> 'class_type_ids') e) z;
    if v_ids is null or v_n <> pg_catalog.cardinality(v_ids) then
      raise exception 'issue_pass 종류 집합' using errcode = 'GA002';
    end if;
    return pg_catalog.jsonb_build_object(
      'center_member_id', ((p_arguments ->> 'center_member_id')::uuid)::text, 'name', p_arguments ->> 'name',
      'kind', v_kind, 'starts_on', v_on::text, 'ends_on', v_off::text,
      'total_uses', private.json_integer(p_arguments -> 'total_uses', 0, v_kind = 'unlimited'),
      'cancel_limit', private.json_integer(p_arguments -> 'cancel_limit', 0, true),
      'hold_days_limit', private.json_integer(p_arguments -> 'hold_days_limit', 0, false),
      'hold_count_limit', private.json_integer(p_arguments -> 'hold_count_limit', 0, false),
      'class_type_ids', (select pg_catalog.jsonb_agg(x::text order by x) from pg_catalog.unnest(v_ids) x));
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
                  or numeric_value_out_of_range then
    raise exception 'command_arguments: UUID·시각·날짜·정수 형식' using errcode = 'GA002';
  end;
end $$;

-- 3-2. JSON 정수(int4, 하한 이상). NULL 허용 여부를 받는다. 소수·문자열·범위 밖은 GA002. 결과는 JSON 정수 또는 null.
create function private.json_integer(p_value jsonb, p_min integer, p_nullable boolean) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v numeric;
begin
  if p_value is null or p_value = 'null'::jsonb then
    if p_nullable then
      return 'null'::jsonb;
    end if;
    raise exception 'json_integer: 필수 정수 없음' using errcode = 'GA002';
  end if;
  if pg_catalog.jsonb_typeof(p_value) <> 'number' then
    raise exception 'json_integer: 정수 아님' using errcode = 'GA002';
  end if;
  v := (p_value #>> '{}')::numeric;
  if v <> pg_catalog.trunc(v) or v < p_min or v > 2147483647 then
    raise exception 'json_integer: 범위' using errcode = 'GA002';
  end if;
  return pg_catalog.to_jsonb(v::integer);
end $$;

-- 3-3. UTC 표기(07 1장 "응답 UTC Z"). 마이크로초까지.
create function private.utc_text(p_at timestamptz) returns text
  language sql immutable set search_path = '' as $$
  select pg_catalog.to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
$$;

revoke all on function private.json_integer(jsonb, integer, boolean), private.utc_text(timestamptz) from public;

-- 스키마 USAGE(06 배포 기준 3)
grant usage on schema private to gym_booking_read, gym_class_count;
grant usage on schema app to gym_booking_read, gym_class_count;

-- 도우미 EXECUTE(쓰는 소유자만). command_arguments 는 V4 그대로 gym_command_accept 만.
grant execute on function private.json_integer(jsonb, integer, boolean), private.utc_text(timestamptz)
  to gym_command_accept;
grant execute on function private.utc_text(timestamptz) to gym_booking_read, gym_notify, gym_command_exec;
grant execute on function private.request_actor() to gym_booking_read, gym_class_count;

-- -------------------------------------------------------------------------------------
-- 4. 소유자별 표 권한과 정책(06 테이블별 적용표. 열은 실제로 쓰는 것만, 정책은 역할·동작별)
--    실행 경로(gym_command_exec·gym_notify)의 대상은 같은 거래의 26 행(센터·주체·동작)으로 좁힌다.
-- -------------------------------------------------------------------------------------

-- 4-1. 검사 소유자 gym_actor_check: 22~25 의 C 찾기(private.command_center). 주체의 active 센터 회차, 주체 본인의 17 만.
grant select (id, center_id) on app.classes to gym_actor_check;
create policy classes_actor_check_select on app.classes for select to gym_actor_check
  using (center_id in (select cm.center_id from app.center_members cm where cm.status = 'active'));
grant select (id, center_id, center_member_id) on app.bookings to gym_actor_check;
create policy bookings_actor_check_select on app.bookings for select to gym_actor_check
  using (center_member_id in (select cm.id from app.center_members cm where cm.status = 'active'));

-- 4-2. 실행 소유자 gym_command_exec(06 "업무 표의 실행 경로 권한")
-- 11: 41 의 설정 복사(대상 센터만 읽기)
grant select (center_id, open_before_min, book_before_min, cancel_before_min, remind_before_min, wait_capacity)
   on app.center_settings to gym_command_exec;
create policy center_settings_exec_select on app.center_settings for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q where q.operation = 'create_class'));
-- 12: 대상 센터 종류, 추가는 40 의 관리자만
grant select (id, center_id, name), insert (center_id, name) on app.class_types to gym_command_exec;
create policy class_types_exec_select on app.class_types for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy class_types_exec_insert on app.class_types for insert to gym_command_exec
  with check (center_id in (select q.center_id from private.pending_commands q
                             where q.actor_kind = 'admin' and q.operation = 'create_class_type'));
-- 13: 대상 센터 회차, 추가는 41 의 관리자만(이번 범위에 회차 변경 없음)
grant select, insert (center_id, class_type_id, title, description, instructor_name, starts_at, ends_at, capacity,
                      wait_capacity, opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible)
   on app.classes to gym_command_exec;
create policy classes_exec_select on app.classes for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy classes_exec_insert on app.classes for insert to gym_command_exec
  with check (center_id in (select q.center_id from private.pending_commands q
                             where q.actor_kind = 'admin' and q.operation = 'create_class'));
-- 14: 대상 센터 권. 발급은 45 의 관리자 A 가 issued_by, 갱신은 잔여·취소 잔여·소진일만(원장과 함께)
grant select, insert (center_id, center_member_id, issued_by, name, kind, starts_on, ends_on, total_uses, remaining_uses,
                      cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit, holds_left),
      update (remaining_uses, cancels_left, exhausted_on) on app.passes to gym_command_exec;
create policy passes_exec_select on app.passes for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy passes_exec_insert on app.passes for insert to gym_command_exec
  with check ((center_id, issued_by) in (select q.center_id, q.actor_id from private.pending_commands q
                                          where q.actor_kind = 'admin' and q.operation = 'issue_pass'));
create policy passes_exec_update on app.passes for update to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q))
  with check (center_id in (select q.center_id from private.pending_commands q));
-- 15: 대상 센터 읽기, 추가는 45 만
grant select (center_id, pass_id, class_type_id), insert (center_id, pass_id, class_type_id)
   on app.pass_class_types to gym_command_exec;
create policy pass_class_types_exec_select on app.pass_class_types for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy pass_class_types_exec_insert on app.pass_class_types for insert to gym_command_exec
  with check (center_id in (select q.center_id from private.pending_commands q
                             where q.actor_kind = 'admin' and q.operation = 'issue_pass'));
-- 16: 자격 판정 읽기만
grant select (id, center_id, pass_id, starts_on, effective_end, cancelled_at) on app.pass_holds to gym_command_exec;
create policy pass_holds_exec_select on app.pass_holds for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
-- 17: 대상 센터. 새 행은 22·24 주체의 active M 의 waiting·confirmed 만, 갱신은 유효 행에서 확정·종료로만
grant select, insert (center_id, center_member_id, class_id, pass_id, status, wait_no, waited_at, confirmed_at,
                      confirmed_via),
      update (status, confirmed_at, confirmed_via, closed_at, close_reason) on app.bookings to gym_command_exec;
create policy bookings_exec_select on app.bookings for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy bookings_exec_insert on app.bookings for insert to gym_command_exec
  with check (status in ('waiting', 'confirmed')
              and center_member_id in (select cm.id from app.center_members cm join private.pending_commands q
                                         on q.center_id = cm.center_id and q.actor_id = cm.member_id
                                        where q.actor_kind = 'member' and q.operation in ('book_class', 'join_waitlist')
                                          and cm.status = 'active'));
create policy bookings_exec_update on app.bookings for update to gym_command_exec
  using (status in ('waiting', 'confirmed') and center_id in (select q.center_id from private.pending_commands q))
  with check (status in ('confirmed', 'cancelled', 'expired')
              and center_id in (select q.center_id from private.pending_commands q));
-- 18: 사건 추가(회원·시스템만. 관리자 사건은 50~53 단계)
grant select (booking_id, event_no),
      insert (center_id, center_member_id, booking_id, event_no, event_kind, from_status, to_status, old_pass_id,
              new_pass_id, actor_kind, reason_code) on app.booking_events to gym_command_exec;
create policy booking_events_exec_select on app.booking_events for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy booking_events_exec_insert on app.booking_events for insert to gym_command_exec
  with check (admin_id is null and center_id in (select q.center_id from private.pending_commands q));
-- 19: 원장 읽기(순번·합계·소진일)와 추가
grant select (id, center_id, pass_id, booking_id, entry_no, kind, total_delta, uses_delta, cancels_delta,
              hold_days_delta, holds_delta, created_at),
      insert (center_id, pass_id, booking_id, entry_no, kind, total_delta, uses_delta, cancels_delta, hold_days_delta,
              holds_delta, new_end, actor_kind, admin_id, reason_code) on app.pass_ledger to gym_command_exec;
create policy pass_ledger_exec_select on app.pass_ledger for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy pass_ledger_exec_insert on app.pass_ledger for insert to gym_command_exec
  with check (center_id in (select q.center_id from private.pending_commands q));

-- 4-3. 알림 생성 소유자 gym_notify: 같은 거래의 26 센터의 원인(17·13·14·19)과 수신자(08)만 읽고 21 을 추가한다.
grant select (id, center_id, member_id, status) on app.center_members to gym_notify;
create policy center_members_notify_select on app.center_members for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
grant select (id, center_id, center_member_id, class_id, status, confirmed_at, confirmed_via) on app.bookings to gym_notify;
create policy bookings_notify_select on app.bookings for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
grant select (id, center_id, title, starts_at) on app.classes to gym_notify;
create policy classes_notify_select on app.classes for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
grant select (id, center_id, center_member_id, name, kind, starts_on, ends_on, total_uses) on app.passes to gym_notify;
create policy passes_notify_select on app.passes for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
grant select (id, center_id, pass_id, kind) on app.pass_ledger to gym_notify;
create policy pass_ledger_notify_select on app.pass_ledger for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
grant insert (class_id, class_date, pass_id) on app.notifications to gym_notify;
create policy notifications_notify_insert_booking on app.notifications for insert to gym_notify
  with check (kind in ('booked', 'promoted', 'booking_cancelled', 'wait_ended', 'pass_issued')
              and center_id in (select q.center_id from private.pending_commands q));

-- 4-4. 회원 조회 소유자 gym_booking_read(06 12~19 "회원·등록" 열): 본인 계정의 01, 본인 active 08, 그 센터의 12·13,
--      본인 active M 의 미회수 14 와 그 15·16·19, 본인 M 의 17. 다른 회원의 17 은 class_counts 로 개수만 나간다.
--      지난 확정에 쓴 회수권 이름 전용 R(06 14~16 행)은 회수(46)를 만드는 단계에서 더한다(다음 단계 연결 지점).
grant select (id, auth_user_id) on app.members to gym_booking_read;
create policy members_booking_read_select on app.members for select to gym_booking_read
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, center_id, member_id, status) on app.center_members to gym_booking_read;
create policy center_members_booking_read_select on app.center_members for select to gym_booking_read
  using (status = 'active' and member_id in (select m.id from app.members m));
grant select on app.class_types to gym_booking_read;
create policy class_types_booking_read_select on app.class_types for select to gym_booking_read
  using (center_id in (select cm.center_id from app.center_members cm));
grant select on app.classes to gym_booking_read;
create policy classes_booking_read_select on app.classes for select to gym_booking_read
  using (center_id in (select cm.center_id from app.center_members cm));
grant select (id, center_id, center_member_id, name, kind, starts_on, ends_on, revoked_at, total_uses, remaining_uses,
              cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit, holds_left, exhausted_on)
   on app.passes to gym_booking_read;
create policy passes_booking_read_select on app.passes for select to gym_booking_read
  using (revoked_at is null and center_member_id in (select cm.id from app.center_members cm));
grant select (center_id, pass_id, class_type_id) on app.pass_class_types to gym_booking_read;
create policy pass_class_types_booking_read_select on app.pass_class_types for select to gym_booking_read
  using (pass_id in (select p.id from app.passes p));
grant select (id, center_id, pass_id, starts_on, requested_end, effective_end, cancelled_at, ended_early_at)
   on app.pass_holds to gym_booking_read;
create policy pass_holds_booking_read_select on app.pass_holds for select to gym_booking_read
  using (pass_id in (select p.id from app.passes p));
grant select (center_id, pass_id, booking_id, entry_no, kind, uses_delta, created_at) on app.pass_ledger to gym_booking_read;
create policy pass_ledger_booking_read_select on app.pass_ledger for select to gym_booking_read
  using (pass_id in (select p.id from app.passes p));
grant select (id, center_id, center_member_id, class_id, pass_id, status, wait_no, attendance) on app.bookings
   to gym_booking_read;
create policy bookings_booking_read_select on app.bookings for select to gym_booking_read
  using (center_member_id in (select cm.id from app.center_members cm));

-- 4-5. 인원 집계 소유자 gym_class_count: 주체의 active 센터 17 의 회차·상태·순번만
grant select (id, auth_user_id) on app.members to gym_class_count;
create policy members_class_count_select on app.members for select to gym_class_count
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (center_id, member_id, status) on app.center_members to gym_class_count;
create policy center_members_class_count_select on app.center_members for select to gym_class_count
  using (status = 'active' and member_id in (select m.id from app.members m));
grant select (id, center_id, class_id, status, wait_no) on app.bookings to gym_class_count;
create policy bookings_class_count_select on app.bookings for select to gym_class_count
  using (center_id in (select cm.center_id from app.center_members cm));

-- 진입 함수 소유자가 private·core 에 함수를 만들 수 있도록 같은 거래 안에서 CREATE 를 임시로 준다(local-setup 작성 규칙).
grant create on schema private to gym_actor_check, gym_command_accept, gym_command_exec, gym_booking_read, gym_class_count;
grant create on schema core to gym_notify, gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 5. 22~25 의 C 찾기 command_center(소유 gym_actor_check, SECURITY DEFINER STABLE. 05 1장 "C 가 생략되면 L·B 에서")
--    22·24 는 주체의 active 센터 회차 L, 23·25 는 주체 본인 active M 의 B. 없거나 남의 것이면 NULL(호출자가 GA004).
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create function private.command_center(p_operation text, p_arguments jsonb) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v uuid;
begin
  if p_operation in ('book_class', 'join_waitlist') then
    select l.center_id into v from app.classes l where l.id = (p_arguments ->> 'class_id')::uuid;
  elsif p_operation in ('cancel_booking', 'cancel_wait') then
    select b.center_id into v from app.bookings b where b.id = (p_arguments ->> 'booking_id')::uuid;
  end if;
  return v;
end $$;
revoke all on function private.command_center(text, jsonb) from public;
grant execute on function private.command_center(text, jsonb) to gym_command_accept;
grant execute on function private.check_actor(timestamptz, text, uuid) to gym_booking_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 6. 인원 집계 class_counts(소유 gym_class_count, SECURITY DEFINER STABLE). 확정 수, waiting 수, 지정 B 가 waiting 이면
--    앞선 waiting 수 + 1(순위). 마감 대기 제외(t ≥ cancel_closes_at 이면 대기 0)는 호출자가 회차 시각으로 판정한다.
-- -------------------------------------------------------------------------------------
set role gym_class_count;
create function private.class_counts(p_class_id uuid, p_booking_id uuid,
    out confirmed integer, out waiting integer, out rank_no integer)
  language sql stable security definer set search_path = '' as $$
  select pg_catalog.count(*) filter (where b.status = 'confirmed')::integer,
         pg_catalog.count(*) filter (where b.status = 'waiting')::integer,
         (select pg_catalog.count(*)::integer + 1 from app.bookings w
           where w.class_id = p_class_id and w.status = 'waiting'
             and w.wait_no < (select me.wait_no from app.bookings me
                               where me.id = p_booking_id and me.class_id = p_class_id and me.status = 'waiting'))
    from app.bookings b where b.class_id = p_class_id
$$;
revoke all on function private.class_counts(uuid, uuid) from public;
grant execute on function private.class_counts(uuid, uuid) to gym_booking_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 7. core.notify 예약·발급 분기(소유 gym_notify, SECURITY DEFINER. 04 21, 05 8장). V4 의 5인자 registration 함수는 그대로 두고
--    6인자 함수를 더한다(서명이 달라 V4 호출부는 바뀌지 않는다).
--    종류: booked·promoted·booking_cancelled·wait_ended(원인 17 B, class_id·class_date 필수), pass_issued(원인 19 issue 항목,
--    pass_id 필수). 사건 키 = kind:원인 id. 같은 키가 있으면 기존 id. 원인 자체를 대조하고(B 의 상태·L, 19 의 종류·P),
--    원인의 M 이 수신자 N 의 것이 아니면 불변식 오류(22023), M 이 active 가 아니면 만들지 않고 NULL.
--    문구는 전환 전 journey10 확정 문구. 다음 단계 연결 지점: 22 설정·24 발송 대기.
-- -------------------------------------------------------------------------------------
set role gym_notify;
create function core.notify(p_center_id uuid, p_member_id uuid, p_kind text, p_source_id uuid, p_class_id uuid,
                            p_pass_id uuid)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_cm uuid;
  v_ok boolean;
  v_at timestamp;
  v_when text;
  v_title text;
  v_body text;
  v_date date;
  v_code integer;
  b record;
  l record;
  p record;
  v_ledger_kind text;
begin
  if p_center_id is null or p_member_id is null or p_source_id is null or p_kind is null
     or p_kind not in ('booked', 'promoted', 'booking_cancelled', 'wait_ended', 'pass_issued')
     or (p_kind = 'pass_issued') <> (p_pass_id is not null) or (p_kind = 'pass_issued') = (p_class_id is not null) then
    raise exception 'notify: 이 단계에서 지원하지 않는 인자' using errcode = '22023';
  end if;
  v_key := p_kind || ':' || p_source_id::text;
  select n.id into v_id from app.notifications n where n.member_id = p_member_id and n.event_key = v_key;
  if found then
    return v_id;
  end if;
  if p_kind = 'pass_issued' then
    select g.kind into v_ledger_kind from app.pass_ledger g
     where g.center_id = p_center_id and g.id = p_source_id and g.pass_id = p_pass_id;
    if v_ledger_kind is distinct from 'issue' then
      raise exception 'notify: 발급 원인(19 issue)이 없음' using errcode = '22023';
    end if;
    select ps.center_member_id, ps.name, ps.kind, ps.starts_on, ps.ends_on, ps.total_uses into p
      from app.passes ps where ps.center_id = p_center_id and ps.id = p_pass_id;
    v_cm := p.center_member_id;
  else
    select bk.center_member_id, bk.class_id, bk.status, bk.confirmed_at, bk.confirmed_via into b
      from app.bookings bk where bk.center_id = p_center_id and bk.id = p_source_id;
    if b.class_id is distinct from p_class_id then
      raise exception 'notify: 예약 원인이 없거나 회차가 다름' using errcode = '22023';
    end if;
    v_ok := case p_kind
      when 'booked' then b.status = 'confirmed' and b.confirmed_via in ('member', 'admin')
      when 'promoted' then b.status = 'confirmed' and b.confirmed_via = 'automatic'
      when 'booking_cancelled' then b.status = 'cancelled' and b.confirmed_at is not null
      else b.status in ('expired', 'cancelled') and b.confirmed_at is null end;
    if not coalesce(v_ok, false) then
      raise exception 'notify: % 와 예약 상태가 맞지 않음', p_kind using errcode = '22023';
    end if;
    v_cm := b.center_member_id;
  end if;
  if not exists (select 1 from app.center_members cm
                  where cm.center_id = p_center_id and cm.id = v_cm and cm.member_id = p_member_id) then
    raise exception 'notify: 원인의 센터 회원이 수신자와 다름' using errcode = '22023';
  end if;
  if not exists (select 1 from app.center_members cm
                  where cm.center_id = p_center_id and cm.id = v_cm and cm.status = 'active') then
    return null;
  end if;
  if p_class_id is not null then
    select x.title, x.starts_at into l from app.classes x where x.center_id = p_center_id and x.id = p_class_id;
    v_at := l.starts_at at time zone 'Asia/Seoul';
    v_date := v_at::date;
    v_when := pg_catalog.to_char(v_at, 'FMMM"월" FMDD"일"') || ' ('
              || (array['일', '월', '화', '수', '목', '금', '토'])[pg_catalog.date_part('dow', v_at)::integer + 1]
              || ') ' || pg_catalog.to_char(v_at, 'HH24:MI') || ' ' || l.title;
    v_title := case p_kind when 'booked' then '예약 확정' when 'promoted' then '대기 예약 확정'
                           when 'booking_cancelled' then '예약 취소' else '대기 종료' end;
    v_body := case when pg_catalog.length(v_when) > 60 then pg_catalog.left(v_when, 59) || '…' else v_when end;
  else
    v_code := pg_catalog.ascii(pg_catalog.right(p.name, 1));
    v_title := '새 수강권';
    v_body := p.name || case when v_code between 44032 and 55203 and (v_code - 44032) % 28 = 0 then '가 등록됐어요.'
                             when v_code between 44032 and 55203 then '이 등록됐어요.'
                             else '이(가) 등록됐어요.' end
              || ' ' || case p.kind when 'count' then '횟수권 ' || p.total_uses || '회' else '기간권 무제한' end
              || ' (' || pg_catalog.to_char(p.starts_on, 'YYYY-MM-DD') || ' ~ '
              || pg_catalog.to_char(p.ends_on, 'YYYY-MM-DD') || ')';
  end if;
  insert into app.notifications (member_id, center_id, kind, event_key, title, body, class_id, class_date, pass_id)
  values (p_member_id, p_center_id, p_kind, v_key, v_title, v_body, p_class_id, v_date, p_pass_id)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function core.notify(uuid, uuid, text, uuid, uuid, uuid) from public;
grant execute on function core.notify(uuid, uuid, text, uuid, uuid, uuid) to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 8. 실행 통로 업무 함수(core.*, 소유 gym_command_exec, SECURITY INVOKER — run_command 안에서만 실행된다)
--    공통 순서(05 2장 4·6): 회원 동작은 대상 회원 01 → 센터 05, 관리자 동작은 센터 05 를 잡은 뒤 주체를 다시 읽고
--    t 기준 마감 대기를 정리한 다음 업무를 판정한다. 최종 거절은 오류로 롤백된다(마감 대기 정리도 함께 되돌아감).
-- -------------------------------------------------------------------------------------
set role gym_command_exec;

-- 8-1. 업무 거절 코드 → SQLSTATE(머리 주석의 표). 알 수 없는 코드는 불변식 오류.
create function core.reject(p_code text) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_state text := case p_code
    when 'ACCESS_DENIED' then 'GA004' when 'STATE_CHANGED' then 'GA005'
    when 'NOT_OPEN' then 'GA009' when 'BOOKING_CLOSED' then 'GA010' when 'CLASS_FULL' then 'GA011'
    when 'WAITLIST_CLOSED' then 'GA012' when 'TIME_CONFLICT' then 'GA013' when 'PASS_REVOKED' then 'GA014'
    when 'PASS_TYPE_MISMATCH' then 'GA015' when 'PASS_EXPIRED' then 'GA016' when 'PASS_OUT_OF_PERIOD' then 'GA017'
    when 'PASS_ON_HOLD' then 'GA018' when 'PASS_EXHAUSTED' then 'GA019' when 'CANCEL_CLOSED' then 'GA020'
    when 'CANCEL_LIMIT_EXCEEDED' then 'GA021' end;
begin
  if v_state is null then
    raise exception 'reject: 알 수 없는 거절 코드 %', p_code;
  end if;
  raise exception 'business rejection %', p_code using errcode = v_state;
end $$;

-- 8-2. 주체의 active M(잠금 뒤 재조회). 없으면 GA004(해제·탈퇴 선착).
create function core.registered_member(p_center_id uuid, p_member_id uuid) returns uuid
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v uuid;
begin
  select cm.id into v from app.center_members cm
   where cm.center_id = p_center_id and cm.member_id = p_member_id and cm.status = 'active';
  if v is null then
    raise exception 'registered_member: 등록 없음' using errcode = 'GA004';
  end if;
  return v;
end $$;

-- 8-3. 예약 사건(05 6장 사건 기록). 전이 직후 17 행과 이전 행(생성은 NULL)으로 18 을 쓴다. event_no = 해당 B 최대 + 1.
create function core.record_booking_event(p_actor_kind text, p_booking_id uuid, p_event_kind text,
                                          p_before app.bookings)
  returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  b app.bookings;
  v_no bigint;
begin
  select * into strict b from app.bookings x where x.id = p_booking_id;
  select coalesce(pg_catalog.max(e.event_no), 0) + 1 into v_no from app.booking_events e where e.booking_id = b.id;
  insert into app.booking_events (center_id, center_member_id, booking_id, event_no, event_kind, from_status, to_status,
                                  old_pass_id, new_pass_id, actor_kind, reason_code)
  values (b.center_id, b.center_member_id, b.id, v_no, p_event_kind, p_before.status, b.status, p_before.pass_id,
          case when p_event_kind in ('create', 'promote') then b.pass_id end, p_actor_kind,
          case when p_event_kind in ('cancel', 'expire') then b.close_reason end);
end $$;

-- 8-4. 원장 반영(05 7장 apply_ledger. 이번 범위는 issue·debit·refund·cancel_use). 이전·이후 14 행의 실제 차이가 종류의
--      델타 형식과 맞는지 보고 14 를 갱신한 뒤 19 를 추가하고, 발급부터의 델타 합을 14 현재 값과 대조한다. 어긋나면 불변식 오류.
create function core.apply_ledger(p_actor_kind text, p_admin_id uuid, p_kind text, p_booking_id uuid, p_reason_code text,
                                  p_before app.passes, p_after app.passes)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  c app.passes;
  d_total integer;
  d_uses integer;
  d_cancels integer;
  v_ok boolean;
  v_no bigint;
  v_id uuid;
  s record;
begin
  if p_actor_kind is null or p_actor_kind not in ('member', 'admin', 'system')
     or (p_actor_kind = 'admin') <> (p_admin_id is not null) or p_after.id is null
     or p_kind is null or p_kind not in ('issue', 'debit', 'refund', 'cancel_use')
     or (p_kind <> 'issue') <> (p_booking_id is not null) then
    raise exception 'apply_ledger: 처리자·종류·원인 문맥 오류';
  end if;
  select * into c from app.passes x where x.id = p_after.id for no key update;
  if not found then
    raise exception 'apply_ledger: 대상 수강권 없음';
  end if;
  if p_kind = 'issue' then
    if p_before.id is not null or c.remaining_uses is distinct from c.total_uses
       or c.cancels_left is distinct from c.cancel_limit or c.hold_days_left <> c.hold_days_limit
       or c.holds_left <> c.hold_count_limit or c.revoked_at is not null then
      raise exception 'apply_ledger: 발급 행은 잔여 = 한도인 새 행이어야 함';
    end if;
    d_total := coalesce(c.total_uses, 0);
    d_uses := coalesce(c.remaining_uses, 0);
    d_cancels := coalesce(c.cancels_left, 0);
  else
    if p_before.id is distinct from c.id
       or (c.total_uses, c.remaining_uses, c.cancels_left, c.exhausted_on)
          is distinct from (p_before.total_uses, p_before.remaining_uses, p_before.cancels_left, p_before.exhausted_on)
       or (p_after.center_id, p_after.center_member_id, p_after.kind, p_after.total_uses, p_after.cancel_limit,
           p_after.ends_on, p_after.revoked_at, p_after.hold_days_left, p_after.holds_left)
          is distinct from (c.center_id, c.center_member_id, c.kind, c.total_uses, c.cancel_limit, c.ends_on,
                            c.revoked_at, c.hold_days_left, c.holds_left) then
      raise exception 'apply_ledger: 현재 14 가 이전 행과 다르거나 바꾸지 않는 열이 다름';
    end if;
    d_total := 0;
    d_uses := coalesce(p_after.remaining_uses, 0) - coalesce(p_before.remaining_uses, 0);
    d_cancels := coalesce(p_after.cancels_left, 0) - coalesce(p_before.cancels_left, 0);
    v_ok := case p_kind
      when 'debit' then c.kind = 'count' and d_uses = -1 and d_cancels = 0
      when 'refund' then c.kind = 'count' and d_uses = 1 and d_cancels in (0, -1)
      else c.kind = 'unlimited' and d_uses = 0 and d_cancels = -1 end;
    if not coalesce(v_ok, false) then
      raise exception 'apply_ledger: % 의 실제 차이가 델타 형식과 맞지 않음', p_kind;
    end if;
    if p_kind in ('refund', 'cancel_use')
       and not exists (select 1 from app.pass_ledger g where g.pass_id = c.id and g.booking_id = p_booking_id
                                                          and g.kind = 'debit')
       and c.kind = 'count' then
      raise exception 'apply_ledger: 복구할 차감이 없음';
    end if;
    update app.passes x set remaining_uses = p_after.remaining_uses, cancels_left = p_after.cancels_left,
                            exhausted_on = p_after.exhausted_on
     where x.id = c.id;
    if not found then
      raise exception 'apply_ledger: 14 갱신 실패';
    end if;
  end if;
  select coalesce(pg_catalog.max(g.entry_no), 0) + 1 into v_no from app.pass_ledger g where g.pass_id = c.id;
  insert into app.pass_ledger (center_id, pass_id, booking_id, entry_no, kind, total_delta, uses_delta, cancels_delta,
                               hold_days_delta, holds_delta, new_end, actor_kind, admin_id, reason_code)
  values (c.center_id, c.id, p_booking_id, v_no, p_kind, d_total, d_uses, d_cancels,
          case when p_kind = 'issue' then c.hold_days_left else 0 end,
          case when p_kind = 'issue' then c.holds_left else 0 end,
          case when p_kind = 'issue' then c.ends_on end, p_actor_kind, p_admin_id, p_reason_code)
  returning id into v_id;
  select coalesce(pg_catalog.sum(g.total_delta), 0) t, coalesce(pg_catalog.sum(g.uses_delta), 0) u,
         coalesce(pg_catalog.sum(g.cancels_delta), 0) cn, coalesce(pg_catalog.sum(g.hold_days_delta), 0) hd,
         coalesce(pg_catalog.sum(g.holds_delta), 0) h
    into s from app.pass_ledger g where g.pass_id = c.id;
  select * into c from app.passes x where x.id = c.id;
  if (c.kind = 'count' and (s.t <> c.total_uses or s.u <> c.remaining_uses))
     or (c.kind = 'unlimited' and (s.t <> 0 or s.u <> 0))
     or (c.cancel_limit is not null and s.cn <> c.cancels_left) or (c.cancel_limit is null and s.cn <> 0)
     or s.hd <> c.hold_days_left or s.h <> c.holds_left then
    raise exception 'apply_ledger: 원장 합계와 14 현재 값이 다름';
  end if;
  return v_id;
end $$;

-- 8-5. 소진일(04 소진일 규칙, 05 7장 원장과 소진일). count 이고 잔여 0 이며 t 이후 시작하는 확정이 없으면 잔여가 0 이 된
--      마지막 항목의 한국 날짜와 마지막 확정 시작일 중 늦은 날. 0회 발급은 발급일. 아니면 NULL. 바뀔 때만 갱신한다.
create function core.refresh_exhaustion(p_pass_id uuid, p_now timestamptz) returns date
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  p app.passes;
  v_last timestamptz;
  v_day date;
begin
  select * into strict p from app.passes x where x.id = p_pass_id for no key update;
  if p.remaining_uses = 0 then
    select pg_catalog.max(l.starts_at) into v_last
      from app.bookings b join app.classes l on l.center_id = b.center_id and l.id = b.class_id
     where b.pass_id = p_pass_id and b.status = 'confirmed';
    if v_last is null or v_last <= p_now then
      select (z.created_at at time zone 'Asia/Seoul')::date into v_day from (
        select g.entry_no, g.created_at, g.uses_delta,
               pg_catalog.sum(g.uses_delta) over (order by g.entry_no) balance
          from app.pass_ledger g where g.pass_id = p_pass_id) z
       where z.balance = 0 and (z.entry_no = 1 or z.uses_delta < 0) order by z.entry_no desc limit 1;
      v_day := greatest(v_day, (v_last at time zone 'Asia/Seoul')::date);
    end if;
  end if;
  if p.exhausted_on is distinct from v_day then
    update app.passes x set exhausted_on = v_day where x.id = p_pass_id;
  end if;
  return v_day;
end $$;

-- 8-6. 횟수 차감(확정 순간 한 번, count 만). 예약 확정(member·debit)과 자동 승격(system·promote)이 쓴다.
create function core.consume_pass(p_booking_id uuid, p_actor_kind text, p_reason_code text, p_now timestamptz)
  returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_pass uuid;
  p app.passes;
  v app.passes;
begin
  select b.pass_id into strict v_pass from app.bookings b where b.id = p_booking_id;
  select * into strict p from app.passes x where x.id = v_pass for no key update;
  if p.kind <> 'count' then
    return;
  end if;
  v := p;
  v.remaining_uses := p.remaining_uses - 1;
  perform core.apply_ledger(p_actor_kind, null, 'debit', p_booking_id, p_reason_code, p, v);
  perform core.refresh_exhaustion(v_pass, p_now);
end $$;

-- 8-7. 회원 직접 취소의 복구(04 4.5 차감 규칙, 05 7장): count 는 1회 복구, 취소 한도가 유한하면 1회 사용.
--      count 는 refund(취소 델타 0 또는 −1), unlimited 의 유한 한도는 cancel_use, 무제한 한도의 unlimited 는 원장 없음.
create function core.refund_member_cancel(p_booking_id uuid, p_now timestamptz) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_pass uuid;
  p app.passes;
  v app.passes;
begin
  select b.pass_id into strict v_pass from app.bookings b where b.id = p_booking_id;
  select * into strict p from app.passes x where x.id = v_pass for no key update;
  v := p;
  if p.cancels_left is not null then
    v.cancels_left := p.cancels_left - 1;
  end if;
  if p.kind = 'count' then
    v.remaining_uses := p.remaining_uses + 1;
    v.exhausted_on := null;
    perform core.apply_ledger('member', null, 'refund', p_booking_id, 'member_cancel', p, v);
    perform core.refresh_exhaustion(v_pass, p_now);
  elsif p.cancels_left is not null then
    perform core.apply_ledger('member', null, 'cancel_use', p_booking_id, 'member_cancel', p, v);
  end if;
end $$;

-- 8-8. 예약 검사(05 6장 check_booking 1·3 → 2, 07 5장 "예약 검사"). 첫 거절 코드 또는 NULL.
--      mode: member(22), wait(24), automatic(승격). p_exclude 는 승격 대상 자기 B.
--      노출되지 않은 회차는 존재를 숨겨 ACCESS_DENIED(07 1장 "대상 은닉 시 ACCESS_DENIED", 14 "미노출은 권한"),
--      폐강은 STATE_CHANGED.
create function core.check_booking(p_center_id uuid, p_center_member_id uuid, p_class_id uuid, p_pass_id uuid,
                                   p_mode text, p_exclude uuid, p_now timestamptz)
  returns text
  language plpgsql stable security invoker set search_path = '' as $$
declare
  l app.classes;
  p app.passes;
  v_day date;
  v_seats integer;
begin
  select * into l from app.classes x where x.id = p_class_id and x.center_id = p_center_id;
  if l.id is null then
    return 'ACCESS_DENIED';
  end if;
  select * into p from app.passes x
   where x.id = p_pass_id and x.center_id = p_center_id and x.center_member_id = p_center_member_id;
  if p.id is null or not exists (select 1 from app.center_members cm where cm.id = p_center_member_id
                                    and cm.center_id = p_center_id and cm.status = 'active') then
    return 'ACCESS_DENIED';
  end if;
  if not l.is_visible then
    return 'ACCESS_DENIED';
  end if;
  if l.cancelled_at is not null then
    return 'STATE_CHANGED';
  end if;
  if exists (select 1 from app.bookings b where b.center_member_id = p_center_member_id and b.class_id = p_class_id
                                            and b.id is distinct from p_exclude and b.status in ('confirmed', 'waiting')) then
    return 'STATE_CHANGED';
  end if;
  if exists (select 1 from app.bookings b join app.classes h on h.center_id = b.center_id and h.id = b.class_id
              where b.center_member_id = p_center_member_id and b.id is distinct from p_exclude
                and (b.status = 'confirmed' or (b.status = 'waiting' and p_now < h.cancel_closes_at))
                and h.starts_at < l.ends_at and l.starts_at < h.ends_at) then
    return 'TIME_CONFLICT';
  end if;
  v_day := (l.starts_at at time zone 'Asia/Seoul')::date;
  if p.revoked_at is not null then
    return 'PASS_REVOKED';
  end if;
  if not exists (select 1 from app.pass_class_types t where t.pass_id = p.id and t.class_type_id = l.class_type_id) then
    return 'PASS_TYPE_MISMATCH';
  end if;
  if p.ends_on < (p_now at time zone 'Asia/Seoul')::date then
    return 'PASS_EXPIRED';
  end if;
  if v_day not between p.starts_on and p.ends_on then
    return 'PASS_OUT_OF_PERIOD';
  end if;
  if exists (select 1 from app.pass_holds h where h.pass_id = p.id and h.cancelled_at is null
                                             and v_day between h.starts_on and h.effective_end) then
    return 'PASS_ON_HOLD';
  end if;
  if p.remaining_uses <= 0 then
    return 'PASS_EXHAUSTED';
  end if;
  if p_mode = 'automatic' then
    return null;
  end if;
  if p_now < l.opens_at then
    return 'NOT_OPEN';
  end if;
  if p_now >= l.booking_closes_at then
    return 'BOOKING_CLOSED';
  end if;
  select pg_catalog.count(*)::integer into v_seats from app.bookings b
   where b.class_id = p_class_id and b.status = 'confirmed';
  if p_mode = 'member' and v_seats >= l.capacity then
    return 'CLASS_FULL';
  end if;
  if p_mode = 'wait' then
    if v_seats < l.capacity then
      return 'STATE_CHANGED';
    end if;
    if p_now >= l.cancel_closes_at
       or (select pg_catalog.count(*) from app.bookings b where b.class_id = p_class_id and b.status = 'waiting')
          >= l.wait_capacity then
      return 'WAITLIST_CLOSED';
    end if;
  end if;
  return null;
end $$;

-- 8-9. 마감 대기 정리(05 2장 6·9장 expire_waits). 대상 센터에서 취소 마감이 t 이하인 waiting 을 시작·L·순번 순으로
--      expired/deadline 으로 닫고 18·wait_ended 를 쓴다. 두 번째 호출은 0건. 닫은 건수를 돌려준다.
create function core.expire_waits(p_center_id uuid, p_now timestamptz) returns integer
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  b app.bookings;
  v_n uuid;
  v_count integer := 0;
begin
  for b in select bk.* from app.bookings bk join app.classes l on l.center_id = bk.center_id and l.id = bk.class_id
            where bk.center_id = p_center_id and bk.status = 'waiting' and l.cancel_closes_at <= p_now
            order by l.starts_at, l.id, bk.wait_no loop
    update app.bookings x set status = 'expired', closed_at = p_now, close_reason = 'deadline'
     where x.id = b.id and x.status = 'waiting';
    if not found then
      raise exception 'expire_waits: 대기 종료 실패';
    end if;
    perform core.record_booking_event('system', b.id, 'expire', b);
    select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
    if v_n is not null then
      perform core.notify(b.center_id, v_n, 'wait_ended', b.id, b.class_id, null);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- 8-10. 승격(05 6장 4·5). 폐강·t ≥ 취소 마감·확정 ≥ 정원이면 끝낸다. wait_no 순으로 자격을 다시 검사해 탈락은
--       expired/ineligible·wait_ended, 적격은 같은 B 의 confirmed(automatic, t)·차감·promoted. 매번 인원을 다시 센다.
create function core.promote_waitlist(p_center_id uuid, p_class_id uuid, p_now timestamptz) returns integer
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  l app.classes;
  b app.bookings;
  v_n uuid;
  v_count integer := 0;
begin
  select * into strict l from app.classes x where x.center_id = p_center_id and x.id = p_class_id;
  if l.cancelled_at is not null or p_now >= l.cancel_closes_at then
    return 0;
  end if;
  for b in select bk.* from app.bookings bk where bk.class_id = p_class_id and bk.status = 'waiting'
            order by bk.wait_no loop
    exit when (select pg_catalog.count(*) from app.bookings x where x.class_id = p_class_id and x.status = 'confirmed')
              >= l.capacity;
    select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
    if core.check_booking(p_center_id, b.center_member_id, p_class_id, b.pass_id, 'automatic', b.id, p_now) is not null then
      update app.bookings x set status = 'expired', closed_at = p_now, close_reason = 'ineligible'
       where x.id = b.id and x.status = 'waiting';
      if not found then
        raise exception 'promote_waitlist: 탈락 처리 실패';
      end if;
      perform core.record_booking_event('system', b.id, 'expire', b);
      if v_n is not null then
        perform core.notify(p_center_id, v_n, 'wait_ended', b.id, p_class_id, null);
      end if;
    else
      update app.bookings x set status = 'confirmed', confirmed_at = p_now, confirmed_via = 'automatic'
       where x.id = b.id and x.status = 'waiting';
      if not found then
        raise exception 'promote_waitlist: 승격 실패';
      end if;
      perform core.record_booking_event('system', b.id, 'promote', b);
      perform core.consume_pass(b.id, 'system', 'promote', p_now);
      if v_n is not null then
        perform core.notify(p_center_id, v_n, 'promoted', b.id, p_class_id, null);
      end if;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- 8-11. 회원 동작 공통 준비: 회원 01 → 센터 05 잠금, 주체 재검사, active M 재조회, 마감 대기 정리. M 을 돌려준다.
create function core.prepare_member(p_center_id uuid, p_member_id uuid, p_now timestamptz) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_cm uuid;
begin
  perform 1 from app.members m where m.id = p_member_id for no key update;
  if not found then
    raise exception 'prepare_member: 회원 없음' using errcode = 'GA001';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'member', p_member_id, p_center_id);
  v_cm := core.registered_member(p_center_id, p_member_id);
  perform core.expire_waits(p_center_id, p_now);
  return v_cm;
end $$;

-- 8-12. 22 book_class(L,P) → B, 24 join_waitlist(L,P) → B(05 6장). 22 는 confirmed(member, t)·차감·booked,
--       24 는 waiting(waited_at=t, wait_no = 해당 L 의 종료 포함 최대 + 1)·차감·알림 없음.
create function core.book_class(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb,
                                p_waiting boolean)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_cm uuid;
  v_l uuid := (p_arguments ->> 'class_id')::uuid;
  v_p uuid := (p_arguments ->> 'pass_id')::uuid;
  v_code text;
  v_no bigint;
  v_b uuid;
begin
  v_cm := core.prepare_member(p_center_id, p_member_id, p_now);
  v_code := core.check_booking(p_center_id, v_cm, v_l, v_p, case when p_waiting then 'wait' else 'member' end, null,
                               p_now);
  if v_code is not null then
    perform core.reject(v_code);
  end if;
  if p_waiting then
    select coalesce(pg_catalog.max(b.wait_no), 0) + 1 into v_no from app.bookings b where b.class_id = v_l;
    insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, wait_no, waited_at)
    values (p_center_id, v_cm, v_l, v_p, 'waiting', v_no, p_now)
    returning id into v_b;
  else
    insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, confirmed_at, confirmed_via)
    values (p_center_id, v_cm, v_l, v_p, 'confirmed', p_now, 'member')
    returning id into v_b;
  end if;
  perform core.record_booking_event('member', v_b, 'create', null);
  if not p_waiting then
    perform core.consume_pass(v_b, 'member', 'debit', p_now);
    perform core.notify(p_center_id, p_member_id, 'booked', v_b, v_l, null);
  end if;
  return v_b;
end $$;

-- 8-13. 23 cancel_booking(B) → B, 25 cancel_wait(B) → B(05 6장). 본인 B 가 아니면 GA004, 상태가 다르면 GA005.
--       23 은 t < 취소 마감(아니면 CANCEL_CLOSED), 취소 잔여 NULL 또는 양수(아니면 CANCEL_LIMIT_EXCEEDED)여야 하고
--       cancelled/member_cancel → 복구·한도 사용 → booking_cancelled → 승격. 25 는 cancelled/member_cancel 만(알림 없음).
create function core.cancel_own(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb,
                                p_target text)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_cm uuid;
  b app.bookings;
  v_close timestamptz;
  v_left integer;
begin
  v_cm := core.prepare_member(p_center_id, p_member_id, p_now);
  select * into b from app.bookings x where x.id = (p_arguments ->> 'booking_id')::uuid and x.center_id = p_center_id;
  if b.id is null or b.center_member_id <> v_cm then
    raise exception 'cancel_own: 본인 예약 아님' using errcode = 'GA004';
  end if;
  if b.status <> p_target then
    raise exception 'cancel_own: 상태 변화' using errcode = 'GA005';
  end if;
  if p_target = 'confirmed' then
    select l.cancel_closes_at into strict v_close from app.classes l where l.id = b.class_id;
    if p_now >= v_close then
      perform core.reject('CANCEL_CLOSED');
    end if;
    select p.cancels_left into v_left from app.passes p where p.id = b.pass_id;
    if v_left = 0 then
      perform core.reject('CANCEL_LIMIT_EXCEEDED');
    end if;
  end if;
  update app.bookings x set status = 'cancelled', closed_at = p_now, close_reason = 'member_cancel'
   where x.id = b.id and x.status = b.status;
  if not found then
    raise exception 'cancel_own: 취소 실패';
  end if;
  perform core.record_booking_event('member', b.id, 'cancel', b);
  if p_target = 'confirmed' then
    perform core.refund_member_cancel(b.id, p_now);
    perform core.notify(p_center_id, p_member_id, 'booking_cancelled', b.id, b.class_id, null);
    perform core.promote_waitlist(p_center_id, b.class_id, p_now);
  end if;
  return b.id;
end $$;

-- 8-14. 관리자 동작 공통 준비: 센터 05 잠금, 주체(A) 재검사, 마감 대기 정리.
create function core.prepare_admin(p_center_id uuid, p_admin_id uuid, p_now timestamptz) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'admin', p_admin_id, p_center_id);
  perform core.expire_waits(p_center_id, p_now);
end $$;

-- 8-15. 40 create_class_type(name) → K(05 6장). 동명이라도 새 K.
create function core.create_class_type(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v uuid;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  insert into app.class_types (center_id, name) values (p_center_id, p_arguments ->> 'name') returning id into v;
  return v;
end $$;

-- 8-16. 41 create_class(NewLesson) → L(05 6장). 같은 C 의 K(아니면 GA004), 11 의 네 분 값을 시작에서 각각 빼 Clock 을
--       만들고 대기 정원은 입력 또는 11 기본값. 시각 순서·정원 CHECK 위반은 입력 오류(GA002).
create function core.create_class(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  s record;
  v_start timestamptz := (p_arguments ->> 'starts_at')::timestamptz;
  v uuid;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  if not exists (select 1 from app.class_types k where k.center_id = p_center_id
                                                and k.id = (p_arguments ->> 'class_type_id')::uuid) then
    raise exception 'create_class: 다른 센터 또는 없는 종류' using errcode = 'GA004';
  end if;
  select cs.open_before_min, cs.book_before_min, cs.cancel_before_min, cs.remind_before_min, cs.wait_capacity into s
    from app.center_settings cs where cs.center_id = p_center_id;
  if not found then
    raise exception 'create_class: 센터 설정 없음';
  end if;
  begin
    insert into app.classes (center_id, class_type_id, title, description, instructor_name, starts_at, ends_at, capacity,
                             wait_capacity, opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible)
    values (p_center_id, (p_arguments ->> 'class_type_id')::uuid, p_arguments ->> 'title', p_arguments ->> 'description',
            p_arguments ->> 'instructor_name', v_start, (p_arguments ->> 'ends_at')::timestamptz,
            (p_arguments ->> 'capacity')::integer, coalesce((p_arguments ->> 'wait_capacity')::integer, s.wait_capacity),
            v_start - pg_catalog.make_interval(mins => s.open_before_min),
            v_start - pg_catalog.make_interval(mins => s.book_before_min),
            v_start - pg_catalog.make_interval(mins => s.cancel_before_min),
            v_start - pg_catalog.make_interval(mins => s.remind_before_min),
            (p_arguments ->> 'is_visible')::boolean)
    returning id into v;
  exception when check_violation then
    raise exception 'create_class: 시각 순서·정원 제약' using errcode = 'GA002';
  end;
  return v;
end $$;

-- 8-17. 45 issue_pass(Issue) → P(05 7장). 같은 C 의 active M 과 같은 C 의 K 들(아니면 GA004). 14(issued_by=A, 잔여=한도,
--       제한 단위·횟수 NULL)·15·19 issue·소진 판정(0회 발급은 발급일 소진)·pass_issued 를 한 거래로 쓴다.
create function core.issue_pass(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_m uuid := (p_arguments ->> 'center_member_id')::uuid;
  v_n uuid;
  v_uses integer := (p_arguments ->> 'total_uses')::integer;
  v_cancels integer := (p_arguments ->> 'cancel_limit')::integer;
  v_days integer := (p_arguments ->> 'hold_days_limit')::integer;
  v_holds integer := (p_arguments ->> 'hold_count_limit')::integer;
  p app.passes;
  v_entry uuid;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select cm.member_id into v_n from app.center_members cm
   where cm.center_id = p_center_id and cm.id = v_m and cm.status = 'active';
  if v_n is null or exists (select 1 from pg_catalog.jsonb_array_elements_text(p_arguments -> 'class_type_ids') k
                             where not exists (select 1 from app.class_types t
                                                where t.center_id = p_center_id and t.id = k::uuid)) then
    raise exception 'issue_pass: 다른 센터·비활성 회원 또는 없는 종류' using errcode = 'GA004';
  end if;
  insert into app.passes (center_id, center_member_id, issued_by, name, kind, starts_on, ends_on, total_uses,
                          remaining_uses, cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit,
                          holds_left)
  values (p_center_id, v_m, p_admin_id, p_arguments ->> 'name', p_arguments ->> 'kind',
          (p_arguments ->> 'starts_on')::date, (p_arguments ->> 'ends_on')::date, v_uses, v_uses, v_cancels, v_cancels,
          v_days, v_days, v_holds, v_holds)
  returning * into p;
  insert into app.pass_class_types (center_id, pass_id, class_type_id)
  select p_center_id, p.id, k::uuid from pg_catalog.jsonb_array_elements_text(p_arguments -> 'class_type_ids') k;
  v_entry := core.apply_ledger('admin', p_admin_id, 'issue', null, 'issue', null, p);
  perform core.refresh_exhaustion(p.id, p_now);
  perform core.notify(p_center_id, v_n, 'pass_issued', v_entry, null, p.id);
  return p.id;
end $$;

revoke all on function core.reject(text), core.registered_member(uuid, uuid),
  core.record_booking_event(text, uuid, text, app.bookings),
  core.apply_ledger(text, uuid, text, uuid, text, app.passes, app.passes), core.refresh_exhaustion(uuid, timestamptz),
  core.consume_pass(uuid, text, text, timestamptz), core.refund_member_cancel(uuid, timestamptz),
  core.check_booking(uuid, uuid, uuid, uuid, text, uuid, timestamptz), core.expire_waits(uuid, timestamptz),
  core.promote_waitlist(uuid, uuid, timestamptz), core.prepare_member(uuid, uuid, timestamptz),
  core.book_class(uuid, uuid, timestamptz, jsonb, boolean), core.cancel_own(uuid, uuid, timestamptz, jsonb, text),
  core.prepare_admin(uuid, uuid, timestamptz), core.create_class_type(uuid, uuid, timestamptz, jsonb),
  core.create_class(uuid, uuid, timestamptz, jsonb), core.issue_pass(uuid, uuid, timestamptz, jsonb) from public;

-- -------------------------------------------------------------------------------------
-- 9. run_command(Q) 다시 정의(V4 15절. 같은 서명이라 CREATE OR REPLACE 로 소유자·EXECUTE 유지). V4 동작은 그대로이고
--    V5 동작 7개의 분기를 더한다. 해시 입력은 C 와 정규화 인자(22~25 는 accept_command 가 찾은 C)다.
-- -------------------------------------------------------------------------------------
create or replace function private.run_command(p_command_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
begin
  if p_command_id is null or v_handoff is null or v_handoff <> p_command_id::text then
    raise exception 'run_command: 접수 인계 없음' using errcode = '42501';
  end if;
  perform pg_catalog.set_config('gym.command_handoff', '', true);
  select c.id, c.received_at, c.center_id, c.actor_kind, c.actor_id, c.auth_user_id, c.session_id, c.operation,
         c.request_id, c.arguments into q
    from private.pending_commands c where c.id = p_command_id;
  if q.id is null then
    raise exception 'run_command: 문맥 행 없음' using errcode = '42501';
  end if;
  perform core.recheck_actor(q.received_at, q.actor_kind, q.actor_id, q.center_id);
  v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', q.center_id::text) || q.arguments);
  perform private.lock_request_key(q.actor_kind, q.actor_id, q.operation, q.request_id);
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'run_command: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    delete from private.pending_commands c where c.id = q.id;
    return v_prev.result_ref;
  end if;
  if q.operation = 'request_join' then
    v_ref := core.request_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'pending');
  elsif q.operation = 'delete_rejected_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'rejected');
  elsif q.operation = 'approve_join' then
    v_ref := core.approve_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'reject_join' then
    v_ref := core.reject_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'book_class' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, false);
  elsif q.operation = 'join_waitlist' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, true);
  elsif q.operation = 'cancel_booking' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'cancel_wait' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'create_class_type' then
    v_ref := core.create_class_type(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'create_class' then
    v_ref := core.create_class(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  return v_ref;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 10. accept_command 다시 정의(V4 16절, 같은 서명). 동작별 필요 역할: V4 회원 동작은 member, 22~25 는 registered
--     (C 는 입력에 없고 L·B 의 부모에서 찾는다. R 과 함께 C 를 보내면 GA002), 관리자 동작(36·37·40·41·45)은 해당 C 의 admin.
--     22~25 순서: 주체(GA001·GA004·GA008) → R(GA002) → 인자 정규화(GA002) → C 찾기(없거나 남의 것 GA004) →
--     해당 C 의 등록(GA004) → 26 추가(actor_kind=member).
-- -------------------------------------------------------------------------------------
set role gym_command_accept;
create or replace function private.accept_command(p_now timestamptz, p_operation text, p_request_id uuid,
                                                  p_center_id uuid, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_args jsonb;
  v_center uuid := p_center_id;
  v_q uuid := pg_catalog.gen_random_uuid();
begin
  v_kind := case when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member'
                 when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait') then 'registered'
                 when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass')
                   then 'admin' end;
  if v_kind is null or p_now is null then
    raise exception 'accept_command: 동작 오류' using errcode = 'GA002';
  end if;
  if v_kind = 'registered' then
    perform 1 from private.check_actor(p_now, 'member', null);
    if p_request_id is null or p_center_id is not null then
      raise exception 'accept_command: R 누락 또는 C 지정' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
    v_center := private.command_center(p_operation, v_args);
    if v_center is null then
      raise exception 'accept_command: 대상 없음' using errcode = 'GA004';
    end if;
    select * into a from private.check_actor(p_now, 'registered', v_center);
    v_kind := 'member';
  else
    select * into a from private.check_actor(p_now, v_kind, p_center_id);
    if p_request_id is null or p_center_id is null then
      raise exception 'accept_command: R·C 누락' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
  end if;
  insert into private.pending_commands (id, received_at, center_id, actor_kind, actor_id, auth_user_id, session_id,
                                        operation, request_id, arguments)
  values (v_q, p_now, v_center, v_kind, coalesce(a.member_id, a.admin_id), a.account_id, a.session_id,
          p_operation, p_request_id, v_args);
  return v_q;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 11. 회원 조회 13·14·16·17·18(소유 gym_booking_read, SECURITY DEFINER STABLE. 05 4장, 07 5장). 판정 시각은 Spring 의 p_now,
--     오늘 D 는 그 한국 날짜. 세션(GA001) → 입력(GA002) → 등록·소유(GA004) 순. 결과는 snake_case jsonb(Spring 이 camelCase 로).
-- -------------------------------------------------------------------------------------
set role gym_booking_read;

-- 11-1. 실제 소진일(04 소진일 규칙을 조회 시점 t 로). 기록된 exhausted_on 이 있으면 그 값, 잔여 0 이고 t 이후 확정이 없으면
--       잔여가 0 이 된 마지막 차감·조정 또는 발급의 날과 마지막 확정 시작일 중 늦은 날, 아니면 NULL.
create function private.pass_exhausted_on(p_pass_id uuid, p_now timestamptz) returns date
  language sql stable security invoker set search_path = '' as $$
  select case when p.remaining_uses = 0 then coalesce(p.exhausted_on,
           case when coalesce(z.last_start, '-infinity'::timestamptz) <= p_now
                then greatest(z.zero_day, (z.last_start at time zone 'Asia/Seoul')::date) end) end
    from app.passes p
    cross join lateral (
      select (select pg_catalog.max(x.starts_at) from app.bookings b join app.classes x on x.id = b.class_id
               where b.pass_id = p.id and b.status = 'confirmed') as last_start,
             (select (g.created_at at time zone 'Asia/Seoul')::date from app.pass_ledger g
               where g.pass_id = p.id and (g.kind = 'issue' or g.uses_delta < 0)
               order by g.entry_no desc limit 1) as zero_day) z
   where p.id = p_pass_id
$$;

-- 11-2. 회원 이력 Entry[](07 5장): debit·refund·adjust 만 entry_no 역순, 연결 B 의 노출 L 만 lesson, 관리자 설명 제외.
create function private.pass_entries(p_pass_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'kind', g.kind, 'created_at', private.utc_text(g.created_at), 'delta', g.uses_delta,
           'lesson', case when x.id is not null then pg_catalog.jsonb_build_object(
             'title', x.title, 'starts_at', private.utc_text(x.starts_at), 'ends_at', private.utc_text(x.ends_at)) end)
           order by g.entry_no desc), '[]'::jsonb)
    from app.pass_ledger g
    left join app.bookings b on b.id = g.booking_id and b.pass_id = g.pass_id
    left join app.classes x on x.id = b.class_id and x.is_visible
   where g.pass_id = p_pass_id and g.kind in ('debit', 'refund', 'adjust')
$$;

-- 11-3. 수업 카드 ClassCard(07 5장 카드 판정). M 은 주체의 active M. 노출 여부는 호출자가 본다.
create function private.class_card(p_now timestamptz, p_center_member_id uuid, p_class_id uuid) returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  l record;
  n record;
  v_today date := (p_now at time zone 'Asia/Seoul')::date;
  v_day date;
  v_valid_waits boolean;
  v_bid uuid;
  v_bstatus text;
  v_batt text;
  v_waiting integer;
  v_titles text[];
  v_choices jsonb := '[]'::jsonb;
  v_eligible boolean := false;
  v_action text;
begin
  select x.id, x.class_type_id, k.name class_type_name, x.title, x.description, x.instructor_name, x.starts_at,
         x.ends_at, x.capacity, x.wait_capacity, x.opens_at, x.booking_closes_at, x.cancel_closes_at, x.remind_at,
         x.cancelled_at into l
    from app.classes x join app.class_types k on k.center_id = x.center_id and k.id = x.class_type_id
   where x.id = p_class_id;
  if l.id is null then
    return null;
  end if;
  v_day := (l.starts_at at time zone 'Asia/Seoul')::date;
  v_valid_waits := p_now < l.cancel_closes_at;
  select b.id, b.status, b.attendance into v_bid, v_bstatus, v_batt from app.bookings b
   where b.class_id = l.id and b.center_member_id = p_center_member_id
     and (b.status = 'confirmed' or (b.status = 'waiting' and v_valid_waits));
  select * into n from private.class_counts(l.id, v_bid);
  v_waiting := case when v_valid_waits then n.waiting else 0 end;
  select coalesce(pg_catalog.array_agg(x.title order by x.starts_at, x.id), array[]::text[]) into v_titles
    from app.bookings o join app.classes x on x.id = o.class_id
   where o.center_member_id = p_center_member_id and o.class_id <> l.id
     and (o.status = 'confirmed' or (o.status = 'waiting' and p_now < x.cancel_closes_at))
     and x.starts_at < l.ends_at and l.starts_at < x.ends_at;
  if v_bid is null then
    select coalesce(pg_catalog.jsonb_agg(c.item order by c.ends_on, c.id), '[]'::jsonb), coalesce(pg_catalog.bool_or(c.ok), false)
      into v_choices, v_eligible
      from (
        select p.id, p.ends_on, pg_catalog.cardinality(r.reasons) = 0 ok, pg_catalog.jsonb_build_object(
                 'pass_id', p.id, 'name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
                 'remaining_uses', p.remaining_uses, 'cancels_left', p.cancels_left,
                 'eligible', pg_catalog.cardinality(r.reasons) = 0, 'reasons', pg_catalog.to_jsonb(r.reasons),
                 'blocked_hold', case when h.starts_on is not null then pg_catalog.jsonb_build_object(
                   'starts_on', h.starts_on, 'effective_end', h.effective_end) end,
                 'after_booking', case when pg_catalog.cardinality(r.reasons) = 0 and n.confirmed < l.capacity
                                       then p.remaining_uses - 1 end) item
          from app.passes p
          left join lateral (select hh.starts_on, hh.effective_end from app.pass_holds hh
                              where hh.pass_id = p.id and hh.cancelled_at is null
                                and v_day between hh.starts_on and hh.effective_end
                              order by hh.starts_on, hh.id limit 1) h on true
          cross join lateral (select pg_catalog.array_remove(array[
            case when not exists (select 1 from app.pass_class_types t
                                   where t.pass_id = p.id and t.class_type_id = l.class_type_id)
                 then 'PASS_TYPE_MISMATCH' end,
            case when v_day not between p.starts_on and p.ends_on then 'PASS_OUT_OF_PERIOD' end,
            case when h.starts_on is not null then 'PASS_ON_HOLD' end,
            case when p.remaining_uses = 0 then 'PASS_EXHAUSTED' end], null) reasons) r
         where p.center_member_id = p_center_member_id and p.ends_on >= v_today
           and coalesce(private.pass_exhausted_on(p.id, p_now) > v_today - 30, true)) c;
  end if;
  v_action := case
    when l.cancelled_at is not null then 'cancelled'
    when v_bstatus = 'confirmed' and p_now >= l.starts_at then coalesce(v_batt, 'unchecked')
    when p_now >= l.ends_at then 'finished'
    when v_bid is not null then v_bstatus
    when p_now < l.opens_at then 'not_open'
    when p_now >= l.booking_closes_at then 'booking_closed'
    when pg_catalog.cardinality(v_titles) > 0 then 'conflict'
    when n.confirmed >= l.capacity and (v_waiting >= l.wait_capacity or not v_valid_waits) then 'waitlist_closed'
    when not v_eligible then 'need_pass'
    when n.confirmed >= l.capacity then 'join_waitlist'
    else 'book' end;
  return pg_catalog.jsonb_build_object(
    'class_id', l.id, 'class_type_id', l.class_type_id, 'class_type_name', l.class_type_name, 'title', l.title,
    'description', l.description, 'instructor_name', l.instructor_name,
    'starts_at', private.utc_text(l.starts_at), 'ends_at', private.utc_text(l.ends_at),
    'capacity', l.capacity, 'wait_capacity', l.wait_capacity,
    'opens_at', private.utc_text(l.opens_at), 'booking_closes_at', private.utc_text(l.booking_closes_at),
    'cancel_closes_at', private.utc_text(l.cancel_closes_at), 'remind_at', private.utc_text(l.remind_at),
    'cancelled_at', private.utc_text(l.cancelled_at),
    'confirmed_count', n.confirmed, 'waiting_count', v_waiting,
    'mine', case when v_bid is not null then pg_catalog.jsonb_build_object(
              'booking_id', v_bid, 'status', v_bstatus,
              'rank', case when v_bstatus = 'waiting' then n.rank_no end, 'attendance', v_batt) end,
    'conflict_titles', pg_catalog.to_jsonb(v_titles), 'action', v_action, 'choices', v_choices);
end $$;

-- 11-4. 13 list_classes(C, day) → ClassCard[]. 해당 한국 날짜의 노출 회차 startsAt·L 순.
create function private.list_classes(p_now timestamptz, p_center_id uuid, p_day date) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  if p_day is null or p_day not between date '0001-01-01' and date '9999-12-30' then
    raise exception 'list_classes: 날짜' using errcode = 'GA002';
  end if;
  select coalesce(pg_catalog.jsonb_agg(private.class_card(p_now, a.center_member_id, x.id) order by x.starts_at, x.id),
                  '[]'::jsonb) into v
    from app.classes x
   where x.center_id = p_center_id and x.is_visible
     and x.starts_at >= (p_day::timestamp at time zone 'Asia/Seoul')
     and x.starts_at < ((p_day + 1)::timestamp at time zone 'Asia/Seoul');
  return v;
end $$;

-- 11-5. 14 get_class_options(L) → Detail. 주체의 active 센터 노출 회차만(아니면 GA004). 만석·지난 회차 포함.
create function private.get_class_options(p_now timestamptz, p_class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_center uuid;
  l record;
  card jsonb;
  v_status text;
  v_selected uuid;
  v_used text;
  v_waiting_pass jsonb;
  v_block text;
  p record;
begin
  perform 1 from private.check_actor(p_now, 'member', null);
  if p_class_id is null then
    raise exception 'get_class_options: L 없음' using errcode = 'GA002';
  end if;
  select x.center_id into v_center from app.classes x where x.id = p_class_id and x.is_visible;
  if v_center is null then
    raise exception 'get_class_options: 대상 없음' using errcode = 'GA004';
  end if;
  select * into a from private.check_actor(p_now, 'registered', v_center);
  select x.booking_closes_at, x.cancel_closes_at into l from app.classes x where x.id = p_class_id;
  card := private.class_card(p_now, a.center_member_id, p_class_id);
  v_status := card #>> '{mine,status}';
  if v_status is null then
    select (e ->> 'pass_id')::uuid into v_selected
      from pg_catalog.jsonb_array_elements(card -> 'choices') with ordinality c(e, i)
     where (e ->> 'eligible')::boolean order by i limit 1;
  else
    select s.id, s.name, s.kind, s.remaining_uses, s.cancel_limit, s.cancels_left into p
      from app.bookings b join app.passes s on s.id = b.pass_id where b.id = (card #>> '{mine,booking_id}')::uuid;
    v_selected := p.id;
    v_used := p.name;
    if v_status = 'waiting' and p.id is not null then
      v_waiting_pass := pg_catalog.jsonb_build_object('kind', p.kind, 'remaining_uses', p.remaining_uses,
        'cancel_limit', p.cancel_limit, 'cancels_left', p.cancels_left,
        'after_booking', case when p.remaining_uses > 0 then p.remaining_uses - 1 end);
    elsif v_status = 'confirmed' then
      v_block := case when p_now >= l.cancel_closes_at then 'CANCEL_CLOSED'
                      when p.cancels_left = 0 then 'CANCEL_LIMIT_EXCEEDED' end;
    end if;
  end if;
  return card || pg_catalog.jsonb_build_object(
    'as_of', private.utc_text(p_now), 'booking_closed', p_now >= l.booking_closes_at,
    'cancel_closed', p_now >= l.cancel_closes_at, 'selected_pass_id', v_selected, 'used_pass_name', v_used,
    'waiting_pass', v_waiting_pass, 'cancel_block', v_block, 'can_rebook', p_now < l.booking_closes_at);
end $$;

-- 11-6. 16 list_my_bookings(C, Range) → Schedule[]. 본인 확정·유효 대기만 시작·L 순, period 는 t < 시작이면 upcoming.
create function private.list_my_bookings(p_now timestamptz, p_center_id uuid, p_from date, p_until date) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  if p_from is null or p_until is null or p_from >= p_until then
    raise exception 'list_my_bookings: 범위' using errcode = 'GA002';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'booking_id', b.id, 'class_id', x.id, 'title', x.title, 'starts_at', private.utc_text(x.starts_at),
           'ends_at', private.utc_text(x.ends_at), 'status', b.status, 'attendance', b.attendance,
           'period', case when p_now < x.starts_at then 'upcoming' else 'past' end) order by x.starts_at, x.id), '[]'::jsonb)
    into v
    from app.bookings b join app.classes x on x.id = b.class_id
   where b.center_member_id = a.center_member_id
     and (b.status = 'confirmed' or (b.status = 'waiting' and p_now < x.cancel_closes_at))
     and x.starts_at >= (p_from::timestamp at time zone 'Asia/Seoul')
     and x.starts_at < (p_until::timestamp at time zone 'Asia/Seoul');
  return v;
end $$;

-- 11-7. 17 list_passes(C) → {passes, manageable_holds}(07 5장). 카드 상태는 expired → on_hold → upcoming → exhausted → active
--       의 첫 일치. 종료 30일 경과·소진 30일 경과 카드는 숨긴다. 사용 중 우선 후 endsOn·P 순.
create function private.list_passes(p_now timestamptz, p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  d date := (p_now at time zone 'Asia/Seoul')::date;
  v jsonb;
  h jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  with owned as materialized (
    select p.id, p.name, p.kind, p.starts_on, p.ends_on, p.total_uses, p.remaining_uses, p.cancel_limit,
           p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left,
           private.pass_exhausted_on(p.id, p_now) exhausted
      from app.passes p where p.center_member_id = a.center_member_id
  ), cards as (
    select o.*, case when d > o.ends_on then 'expired'
                     when exists (select 1 from app.pass_holds s where s.pass_id = o.id and s.cancelled_at is null
                                                                  and d between s.starts_on and s.effective_end)
                       then 'on_hold'
                     when d < o.starts_on then 'upcoming'
                     when o.exhausted is not null then 'exhausted'
                     else 'active' end status
      from owned o where o.ends_on >= d - 30 and (o.exhausted is null or o.exhausted > d - 30)
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'pass_id', c.id, 'name', c.name, 'kind', c.kind, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
           'total_uses', c.total_uses, 'remaining_uses', c.remaining_uses, 'cancel_limit', c.cancel_limit,
           'cancels_left', c.cancels_left, 'hold_days_limit', c.hold_days_limit, 'hold_days_left', c.hold_days_left,
           'hold_count_limit', c.hold_count_limit, 'holds_left', c.holds_left,
           'class_type_ids', (select coalesce(pg_catalog.jsonb_agg(t.class_type_id order by t.class_type_id), '[]'::jsonb)
                                from app.pass_class_types t where t.pass_id = c.id),
           'holds', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                       'hold_id', s.id, 'starts_on', s.starts_on, 'requested_end', s.requested_end,
                       'effective_end', s.effective_end, 'status', case
                         when s.cancelled_at is not null then 'cancelled'
                         when s.ended_early_at is not null then 'ended_early'
                         when d < s.starts_on then 'scheduled' when d <= s.effective_end then 'ongoing'
                         else 'ended' end) order by s.starts_on, s.id), '[]'::jsonb)
                       from app.pass_holds s where s.pass_id = c.id),
           'status', c.status, 'history', private.pass_entries(c.id))
           order by (c.status = 'active') desc, c.ends_on, c.id), '[]'::jsonb) into v
    from cards c;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'pass_id', s.pass_id, 'hold_id', s.id, 'starts_on', s.starts_on, 'requested_end', s.requested_end,
           'effective_end', s.effective_end, 'status', case when s.starts_on > d then 'scheduled' else 'ongoing' end)
           order by s.starts_on, s.id), '[]'::jsonb) into h
    from app.pass_holds s join app.passes p on p.id = s.pass_id
   where p.center_member_id = a.center_member_id and s.cancelled_at is null and s.ended_early_at is null
     and s.effective_end >= d;
  return pg_catalog.jsonb_build_object('passes', v, 'manageable_holds', h);
end $$;

-- 11-8. 18 get_pass_history(P) → Entry[]. 본인 active M 의 미회수 P 만(회수·타인은 GA004).
create function private.get_pass_history(p_now timestamptz, p_pass_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_center uuid;
begin
  perform 1 from private.check_actor(p_now, 'member', null);
  if p_pass_id is null then
    raise exception 'get_pass_history: P 없음' using errcode = 'GA002';
  end if;
  select p.center_id into v_center from app.passes p where p.id = p_pass_id;
  if v_center is null then
    raise exception 'get_pass_history: 대상 없음' using errcode = 'GA004';
  end if;
  perform 1 from private.check_actor(p_now, 'registered', v_center);
  return private.pass_entries(p_pass_id);
end $$;

revoke all on function private.pass_exhausted_on(uuid, timestamptz), private.pass_entries(uuid),
  private.class_card(timestamptz, uuid, uuid), private.list_classes(timestamptz, uuid, date),
  private.get_class_options(timestamptz, uuid), private.list_my_bookings(timestamptz, uuid, date, date),
  private.list_passes(timestamptz, uuid), private.get_pass_history(timestamptz, uuid) from public;
grant execute on function private.list_classes(timestamptz, uuid, date), private.get_class_options(timestamptz, uuid),
  private.list_my_bookings(timestamptz, uuid, date, date), private.list_passes(timestamptz, uuid),
  private.get_pass_history(timestamptz, uuid) to gym_app;
reset role;

-- private·core CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_actor_check, gym_command_accept, gym_command_exec, gym_booking_read,
  gym_class_count;
revoke create on schema core from gym_notify, gym_command_exec;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_actor_check, gym_notify, gym_command_accept, gym_command_exec, gym_booking_read, '
                 'gym_class_count to %I with inherit false, set false', current_user);
end $$;
