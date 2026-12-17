-- =====================================================================================
-- 8단계 여정 작업 4: 센터·관리자 권한
--   표   05 app.centers, 04 app.center_admins(→31 RESTRICT), 11 app.center_settings, 12 app.class_types, 13 app.classes,
--        06 app.join_requests, 07 app.center_consents, 08 app.center_members, 21 app.notifications(읽기 기반)
--   함수 O2 provision_center·edit_center, O3 grant_admin·revoke_admin(각 전용 정의자 + 운영 실행 역할),
--        05 search_centers·09 list_my_centers(본인 조회 소유자 gym_member_read), X3 list_join_requests(관리자 조회 소유자),
--        check_actor 의 04 관리자 매핑(가입·02 차단)과 관리자 A(C)·등록 M(C) 판정, 정책용 함수 3개
-- 근거: docs/plan/stages/08-backend.md 작업 4 행(:23), docs/backend/04(:121-317·:524-559), 05 1·3·4절(:36·:117-123·:136-142),
--       06 1~3절(:19·:23·:109·:114·:118·:123·:126·:135-152·:184-186·:202·:234), 07 4·7·8절(:167-177·:292-307·:347-348)
-- 범위 결정(2026-12-17 오케스트레이터)
--   1) 21 은 열·종류별 CHECK 를 모두 두고 FK 는 01·05·13 만 지금 둔다. (C,pass_id)→14·(C,announcement_id)→20 FK 는
--      14·20 을 만드는 마이그레이션에서 ALTER 로 더한다(21 쓰기 경로 notify 는 작업 6 이라 그 사이 행이 생기지 않는다).
--   2) 센터 시드는 supabase/seed-centers.sql(로컬 db reset 전용). 이 파일에는 시드 행이 없다.
--   4) 관리자 전용 판정의 04 매핑은 auth_user_id = U 인 04 행 전부(회수된 A 포함). 회원 가입·02 를 막는다.
--   작업 3 의견: gym_signup 의 private.auth_phone_confirmed EXECUTE 는 가입 코드가 부르지 않아 회수한다(auth_session_amr_within 은 그대로).
-- 실행 기록: docs/backend/evidence/2026-12-17-journey-4.md
--
-- 실행 주체: postgres. 첫 마이그레이션의 규칙(docs/backend/local-setup.md#migration-rules)을 그대로 따른다.
--   SET 켜기(이 파일에서 SET ROLE 로 쓰는 역할만) → 작업 → 끄기(같은 파일·같은 거래).
--   함수를 만드는 소유자에게만 private CREATE 를 임시로 주고 같은 거래에서 회수한다.
--
-- 새 역할(모두 NOLOGIN·NOINHERIT·NOBYPASSRLS)
--   함수 소유자(정의자)
--     gym_center_provision  O2 provision_center·edit_center. 05 기본 정보·11 설정 쓰기
--     gym_admin_grant       O3 grant_admin·revoke_admin. 31 쓰기(04 의 Auth FK 행), 04 쓰기, 30·01·27 판정 열 읽기, 05 잠금
--     gym_admin_read        관리자 조회 X3 list_join_requests. 06 pending·07 동의 여부·01 신청자 프로필 읽기
--   운영 실행 역할(06 운영과 서버 진입점: 각 행은 별도 역할이 전용 definer 만 실행. 로그인 수단은 운영 배포 때 정함)
--     gym_op_center         provision_center·edit_center EXECUTE 만
--     gym_op_admin          grant_admin·revoke_admin EXECUTE 만
--
-- 오류 표기
--   앱 RPC(api.*)는 07 1절 봉투 {ok,data,error:{code,retryable}} 를 jsonb 하나로 돌려준다.
--   운영 함수(O2·O3)는 내부 값을 돌려주고 업무 거절은 예외로 끝낸다(작업 2 O1·O4 와 같음):
--     SQLSTATE GT400 = INVALID_INPUT(형식·범위·없는 대상), GT409 = STATE_CHANGED(같은 id 의 다른 값·계정 상태·중복 유효 권한).
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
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
  foreach r in array array['gym_center_provision', 'gym_admin_grant', 'gym_admin_read', 'gym_op_center', 'gym_op_admin'] loop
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
grant gym_deploy, gym_actor_check, gym_member_read, gym_center_provision, gym_admin_grant, gym_admin_read
   to postgres with inherit false, set true;
-- 운영 실행 역할은 SET ROLE 하지 않지만 다른 gym 역할과 같은 평소 상태(명시 행 INHERIT·SET FALSE)를 둔다.
grant gym_op_center, gym_op_admin to postgres with inherit false, set false;

-- 함수를 만드는 새 역할별 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2, SET ROLE 뒤 실행)
set role gym_center_provision; alter default privileges revoke execute on functions from public; reset role;
set role gym_admin_grant;      alter default privileges revoke execute on functions from public; reset role;
set role gym_admin_read;       alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 스키마 권한(06:46 소유자는 참조 스키마 USAGE 만)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant usage on schema private to gym_center_provision, gym_admin_grant, gym_admin_read, gym_op_center, gym_op_admin;
grant usage on schema app to gym_center_provision, gym_admin_grant, gym_admin_read;

-- -------------------------------------------------------------------------------------
-- 3. 표(FK 부모부터). 변경형은 공통 시각 트리거, 추가형(07·12)은 created_at 만(04 공통 규칙, 06:106)
-- -------------------------------------------------------------------------------------

-- 05 centers(변경형). 이름 공백 불가·중복 허용. 검색 인덱스는 실행 계획 확인 뒤(04:154)
create table app.centers (
  id            uuid not null default pg_catalog.gen_random_uuid(),
  name          text not null,
  address       text not null,
  phone         text not null,
  opening_hours text not null,
  description   text not null,
  created_at    timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at    timestamptz not null,
  constraint centers_pkey primary key (id),
  constraint centers_name_not_blank check (pg_catalog.length(pg_catalog.btrim(name)) > 0)
);
comment on table app.centers is '05 센터(변경형). 기본 정보는 운영 O2 만 쓴다. 회원 검색은 기본 열만(06:136)';
create trigger centers_set_row_timestamps before insert or update on app.centers
  for each row execute function private.set_row_timestamps();

-- 04 center_admins(변경형). 한 계정에 부여한 한 센터의 권한 한 기간. 재부여는 새 행. Auth FK 는 31 을 거친다(R-FK, 04:132)
create table app.center_admins (
  id           uuid not null default pg_catalog.gen_random_uuid(),
  center_id    uuid not null,
  auth_user_id uuid,
  granted_at   timestamptz not null,
  revoked_at   timestamptz,
  created_at   timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at   timestamptz not null,
  constraint center_admins_pkey primary key (id),
  constraint center_admins_center_id_id_key unique (center_id, id),
  constraint center_admins_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint center_admins_auth_user_id_fkey foreign key (auth_user_id) references private.accounts (auth_user_id) on delete restrict,
  constraint center_admins_valid_has_account check (revoked_at is not null or auth_user_id is not null),
  constraint center_admins_revoked_after_granted check (revoked_at is null or revoked_at >= granted_at)
);
create unique index center_admins_valid_key on app.center_admins (center_id, auth_user_id) where revoked_at is null;
create index center_admins_auth_user_id_idx on app.center_admins (auth_user_id);
comment on table app.center_admins is '04 센터 관리 권한(변경형). 부여·회수는 운영 O3 만. 01 이 없는 계정의 04 행은 관리자 전용 매핑(check_actor)';
create trigger center_admins_set_row_timestamps before insert or update on app.center_admins
  for each row execute function private.set_row_timestamps();

-- 11 center_settings(변경형). 센터와 함께 운영 O2 가 만든다
create table app.center_settings (
  center_id         uuid not null,
  open_before_min   integer not null,
  book_before_min   integer not null,
  cancel_before_min integer not null,
  remind_before_min integer not null,
  wait_capacity     integer not null,
  created_at        timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at        timestamptz not null,
  constraint center_settings_pkey primary key (center_id),
  constraint center_settings_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint center_settings_remind_check check (remind_before_min >= 1),
  constraint center_settings_nonnegative_check check (open_before_min >= 0 and book_before_min >= 0
                                                      and cancel_before_min >= 0 and wait_capacity >= 0),
  constraint center_settings_open_after_book_check check (open_before_min > book_before_min)
);
comment on table app.center_settings is '11 센터 기본값(변경형). 신규 회차에만 복사한다';
create trigger center_settings_set_row_timestamps before insert or update on app.center_settings
  for each row execute function private.set_row_timestamps();

-- 12 class_types(추가형)
create table app.class_types (
  id         uuid not null default pg_catalog.gen_random_uuid(),
  center_id  uuid not null,
  name       text not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint class_types_pkey primary key (id),
  constraint class_types_center_id_id_key unique (center_id, id),
  constraint class_types_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint class_types_name_not_blank check (pg_catalog.length(pg_catalog.btrim(name)) > 0)
);
comment on table app.class_types is '12 수업 종류(추가형). 쓰기 함수(40 create_class_type)는 작업 7 접수 뒤. 지금은 로컬 시드만';

-- 13 classes(변경형). 시각 순서는 DB 가 막는다(04:312)
create table app.classes (
  id                uuid not null default pg_catalog.gen_random_uuid(),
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
  created_at        timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at        timestamptz not null,
  constraint classes_pkey primary key (id),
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
comment on table app.classes is '13 수업 회차(변경형). 쓰기 함수(41~44)는 작업 7 접수 뒤. 지금은 로컬 시드만';
create trigger classes_set_row_timestamps before insert or update on app.classes
  for each row execute function private.set_row_timestamps();

-- 06 join_requests(변경형). 쓰기 함수(06·07·08·36·37)는 작업 8. 지금은 읽기(05·09·X3) 기반만
create table app.join_requests (
  id                      uuid not null default pg_catalog.gen_random_uuid(),
  center_id               uuid not null,
  member_id               uuid,
  status                  text not null default 'pending',
  resolved_at             timestamptz,
  admin_id                uuid,
  rejection_card_ended_at timestamptz,
  created_at              timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at              timestamptz not null,
  constraint join_requests_pkey primary key (id),
  constraint join_requests_center_id_id_key unique (center_id, id),
  constraint join_requests_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint join_requests_member_id_fkey foreign key (member_id) references app.members (id) on delete set null,
  constraint join_requests_admin_fkey foreign key (center_id, admin_id)
    references app.center_admins (center_id, id) match simple on delete restrict,
  constraint join_requests_status_check check (status in ('pending', 'approved', 'rejected')),
  constraint join_requests_state_check check (
    (status = 'pending' and member_id is not null and resolved_at is null and admin_id is null)
    or (status in ('approved', 'rejected') and resolved_at is not null and admin_id is not null)),
  constraint join_requests_card_end_check check (
    rejection_card_ended_at is null or (status = 'rejected' and rejection_card_ended_at >= resolved_at))
);
create unique index join_requests_pending_key on app.join_requests (center_id, member_id) where status = 'pending';
create unique index join_requests_shown_rejected_key on app.join_requests (center_id, member_id)
  where status = 'rejected' and rejection_card_ended_at is null and member_id is not null;
create index join_requests_center_id_status_created_at_idx on app.join_requests (center_id, status, created_at);
create index join_requests_member_id_center_id_idx on app.join_requests (member_id, center_id);
comment on table app.join_requests is '06 등록 신청(변경형). 쓰기 경로는 작업 8(request_join·approve_join 등)';
create trigger join_requests_set_row_timestamps before insert or update on app.join_requests
  for each row execute function private.set_row_timestamps();

-- 07 center_consents(추가형). 신청 한 건에 동의 한 건. 신청 삭제와 함께 연쇄 삭제
create table app.center_consents (
  request_id  uuid not null,
  center_id   uuid not null,
  subject_id  uuid not null,
  term_id     uuid not null,
  accepted_at timestamptz not null,
  created_at  timestamptz not null default pg_catalog.clock_timestamp(),
  constraint center_consents_pkey primary key (request_id),
  constraint center_consents_request_fkey foreign key (center_id, request_id)
    references app.join_requests (center_id, id) on delete cascade,
  constraint center_consents_term_id_fkey foreign key (term_id) references app.terms (id) on delete restrict
);
comment on table app.center_consents is '07 센터 제공 동의(추가형). subject_id 는 FK 없는 회원 id 사본. 쓰기 경로는 작업 8';

-- 08 center_members(변경형). 쓰기 경로(36 승인 등)는 작업 8
create table app.center_members (
  id              uuid not null default pg_catalog.gen_random_uuid(),
  center_id       uuid not null,
  member_id       uuid,
  status          text not null,
  approved_at     timestamptz not null,
  sort_order      integer,
  disconnected_at timestamptz,
  withdrawn_at    timestamptz,
  created_at      timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at      timestamptz not null,
  constraint center_members_pkey primary key (id),
  constraint center_members_center_id_id_key unique (center_id, id),
  constraint center_members_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint center_members_member_id_fkey foreign key (member_id) references app.members (id) on delete restrict,
  constraint center_members_status_check check (status in ('active', 'disconnected', 'withdrawn')),
  constraint center_members_state_check check (
    (status = 'active' and member_id is not null and sort_order is not null and sort_order > 0
       and disconnected_at is null and withdrawn_at is null)
    or (status = 'disconnected' and member_id is not null and sort_order is null
       and disconnected_at is not null and withdrawn_at is null)
    or (status = 'withdrawn' and member_id is null and sort_order is null and withdrawn_at is not null))
);
create unique index center_members_member_key on app.center_members (center_id, member_id) where member_id is not null;
create index center_members_member_id_status_sort_order_idx on app.center_members (member_id, status, sort_order);
comment on table app.center_members is '08 센터 회원(변경형). 쓰기 경로는 작업 8(approve_join 등)';
create trigger center_members_set_row_timestamps before insert or update on app.center_members
  for each row execute function private.set_row_timestamps();

-- 21 notifications(변경형). 이번 작업은 읽기 기반(09 의 hasUnread·globalUnread)만. 쓰기(core.notify)는 작업 6.
-- (C,pass_id)→14 passes 와 (C,announcement_id)→20 announcements FK 는 14·20 을 만드는 마이그레이션에서 ALTER 로 더한다(결정 1).
create table app.notifications (
  id                  uuid not null default pg_catalog.gen_random_uuid(),
  member_id           uuid not null,
  center_id           uuid not null,
  kind                text not null,
  event_key           text not null,
  title               text not null,
  body                text not null,
  registration_result text,
  class_id            uuid,
  class_date          date,
  push_before         timestamptz,
  pass_id             uuid,
  announcement_id     uuid,
  read_at             timestamptz,
  created_at          timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at          timestamptz not null,
  constraint notifications_pkey primary key (id),
  constraint notifications_member_id_event_key_key unique (member_id, event_key),
  constraint notifications_member_id_id_key unique (member_id, id),
  constraint notifications_member_id_fkey foreign key (member_id) references app.members (id) on delete cascade,
  constraint notifications_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint notifications_class_fkey foreign key (center_id, class_id)
    references app.classes (center_id, id) match simple on delete restrict,
  constraint notifications_kind_check check (kind in ('registration', 'disconnected', 'booked', 'promoted',
    'booking_cancelled', 'wait_ended', 'class_cancelled', 'class_reminder', 'pass_expiring', 'pass_issued',
    'pass_changed', 'announcement')),
  constraint notifications_registration_result_check check (registration_result in ('approved', 'rejected')),
  constraint notifications_kind_fields_check check (case
    when kind = 'registration' then registration_result is not null and class_id is null and class_date is null
         and push_before is null and pass_id is null and announcement_id is null
    when kind = 'disconnected' then registration_result is null and class_id is null and class_date is null
         and push_before is null and pass_id is null and announcement_id is null
    when kind in ('booked', 'promoted', 'booking_cancelled', 'wait_ended', 'class_cancelled') then
         registration_result is null and class_id is not null and class_date is not null
         and push_before is null and pass_id is null and announcement_id is null
    when kind = 'class_reminder' then registration_result is null and class_id is not null and class_date is not null
         and push_before is not null and pass_id is null and announcement_id is null
    when kind in ('pass_expiring', 'pass_issued', 'pass_changed') then registration_result is null and class_id is null
         and class_date is null and push_before is null and pass_id is not null and announcement_id is null
    when kind = 'announcement' then registration_result is null and class_id is null and class_date is null
         and push_before is null and pass_id is null and announcement_id is not null
    else false end)
);
create index notifications_member_id_center_id_created_at_idx on app.notifications (member_id, center_id, created_at desc, id);
create index notifications_member_id_exception_idx on app.notifications (member_id, created_at desc)
  where kind in ('registration', 'disconnected');
create index notifications_created_at_idx on app.notifications (created_at);
comment on table app.notifications is
  '21 개인 알림(변경형). 작업 4 는 읽기 기반만(09). 쓰기는 작업 6 core.notify. 14·20 FK 는 그 표를 만들 때 ALTER 로 추가';
create trigger notifications_set_row_timestamps before insert or update on app.notifications
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 4. RLS·표 권한(기본 거절 뒤 선별 부여)
-- -------------------------------------------------------------------------------------
alter table app.centers enable row level security;          alter table app.centers force row level security;
alter table app.center_admins enable row level security;    alter table app.center_admins force row level security;
alter table app.center_settings enable row level security;  alter table app.center_settings force row level security;
alter table app.class_types enable row level security;      alter table app.class_types force row level security;
alter table app.classes enable row level security;          alter table app.classes force row level security;
alter table app.join_requests enable row level security;    alter table app.join_requests force row level security;
alter table app.center_consents enable row level security;  alter table app.center_consents force row level security;
alter table app.center_members enable row level security;   alter table app.center_members force row level security;
alter table app.notifications enable row level security;    alter table app.notifications force row level security;
revoke all on app.centers, app.center_admins, app.center_settings, app.class_types, app.classes, app.join_requests,
  app.center_consents, app.center_members, app.notifications from public, anon, authenticated, service_role;

-- 검사 소유자(check_actor)의 판정 열: 04 매핑·유효 A, 08 등록. 검사 전용 기초 정책(06:126, 검사 함수를 넣지 않음)
grant select (id, center_id, auth_user_id, revoked_at) on app.center_admins to gym_actor_check;
create policy center_admins_actor_check_select on app.center_admins for select to gym_actor_check using (true);
grant select (id, center_id, member_id, status) on app.center_members to gym_actor_check;
create policy center_members_actor_check_select on app.center_members for select to gym_actor_check using (true);

-- O2 정의자: 05 기본 정보와 11 설정(운영 전용. 대상 C 는 운영 입력으로 함수가 고정, 06:109 의 전용 역할 true)
grant select (id, name, address, phone, opening_hours, description),
      insert (id, name, address, phone, opening_hours, description),
      update (name, address, phone, opening_hours, description) on app.centers to gym_center_provision;
create policy centers_provision_select on app.centers for select to gym_center_provision using (true);
create policy centers_provision_insert on app.centers for insert to gym_center_provision with check (true);
create policy centers_provision_update on app.centers for update to gym_center_provision using (true) with check (true);
grant select (center_id, open_before_min, book_before_min, cancel_before_min, remind_before_min, wait_capacity),
      insert (center_id, open_before_min, book_before_min, cancel_before_min, remind_before_min, wait_capacity)
   on app.center_settings to gym_center_provision;
create policy center_settings_provision_select on app.center_settings for select to gym_center_provision using (true);
create policy center_settings_provision_insert on app.center_settings for insert to gym_center_provision with check (true);

-- O3 정의자: 04 부여·회수(06:170 새 A 는 미회수, 회수는 유효 A 에서만), 30·01·27 판정 열, 05 잠금(06:110 최소 열 UPDATE, WITH CHECK false)
grant select (id, center_id, auth_user_id, granted_at, revoked_at),
      insert (id, center_id, auth_user_id, granted_at),
      update (revoked_at) on app.center_admins to gym_admin_grant;
create policy center_admins_grant_select on app.center_admins for select to gym_admin_grant using (true);
create policy center_admins_grant_insert on app.center_admins for insert to gym_admin_grant
  with check (revoked_at is null and auth_user_id is not null);
create policy center_admins_grant_revoke on app.center_admins for update to gym_admin_grant
  using (revoked_at is null) with check (revoked_at is not null);
grant select (id), update (id) on app.centers to gym_admin_grant;
create policy centers_admin_grant_select on app.centers for select to gym_admin_grant using (true);
create policy centers_admin_grant_lock on app.centers for update to gym_admin_grant using (true) with check (false);
grant select (auth_user_id) on app.members to gym_admin_grant;
create policy members_admin_grant_select on app.members for select to gym_admin_grant using (true);
grant select (auth_user_id) on private.account_deletions to gym_admin_grant;
create policy account_deletions_admin_grant_select on private.account_deletions for select to gym_admin_grant using (true);
grant select (user_id) on private.auth_admin_flag_mirror to gym_admin_grant;
create policy admin_flag_admin_grant_select on private.auth_admin_flag_mirror for select to gym_admin_grant using (true);
-- 잠금 함수(05 계정 잠금 규약, INVOKER 라 호출자 권한 필요)
grant execute on function private.lock_account(uuid), private.lock_namespace(text), private.account_lock_key(uuid)
   to gym_admin_grant;

-- 정의자 함수를 만들 수 있도록 소유자들에게 잠시 private CREATE(끝에서 회수)
grant create on schema private to gym_actor_check, gym_member_read, gym_center_provision, gym_admin_grant, gym_admin_read;
reset role;

-- 31: 04 부여 경로 소유자의 Auth FK 행 쓰기(04:755·06:162 "04 부여 경로 소유자는 04를 만들 때 같은 방식으로 더한다").
--     31 소유자는 postgres. ON CONFLICT DO NOTHING 에 열 SELECT 와 SELECT 정책이 필요하다(8-9 T09·T10).
grant insert (auth_user_id), select (auth_user_id) on private.accounts to gym_admin_grant;
create policy accounts_admin_grant_insert on private.accounts for insert to gym_admin_grant with check (true);
create policy accounts_admin_grant_select on private.accounts for select to gym_admin_grant using (true);

-- 작업 3 의견: gym_signup 은 판정 래퍼 auth_phone_confirmed 를 부르지 않는다(가입 코드는 auth_confirmed_phone·
-- auth_has_other_login·auth_has_mfa_factor 만). 06:46 실제 사용하는 함수만. 래퍼 소유자 postgres 가 회수한다.
revoke execute on function private.auth_phone_confirmed(uuid) from gym_signup;

-- -------------------------------------------------------------------------------------
-- 5. check_actor(검사 전용 SECURITY DEFINER, 소유 gym_actor_check)
--    3인자(auth·member): 본문만 교체. 관리자 전용 판정에 04 매핑(auth_user_id=U 인 행 전부, 회수 포함)을 더한다(결정 4, 06:23).
--      그 밖의 동작(29 세션·27·01·25 종료 표식·30 관리 표시·SIGNUP_INCOMPLETE)은 작업 2 와 같다.
--    4인자(admin·registered, C): 관리자 A(C) = 유효 세션 + 04(id=A, auth_user_id=U, center_id=C, revoked_at IS NULL)(06:19),
--      등록 M(C) = 회원 N + 08(center_id=C, member_id=N, status=active)(06:18). 반환 (code, member_id, admin_id, center_member_id).
--      관리자 판정은 회원 여부와 따로 본다(06:23 두 자격이 함께 있으면 호출 종류마다 따로 검사).
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create or replace function private.check_actor(p_user_id uuid, p_session_id uuid, p_required text)
  returns table (code text, member_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_member uuid;
  v_admin_only boolean;
begin
  if p_required is null or p_required not in ('auth', 'member') then
    raise exception 'check_actor: 지원하지 않는 판정 %', p_required using errcode = '22023';
  end if;
  if p_user_id is null or p_session_id is null
     or not exists (select 1 from private.auth_session_mirror s
                     where s.session_id = p_session_id and s.user_id = p_user_id)
     or exists (select 1 from private.account_deletions d where d.auth_user_id = p_user_id) then
    return query select 'SESSION_INVALID'::text, null::uuid;
    return;
  end if;
  select m.id into v_member from app.members m where m.auth_user_id = p_user_id;
  if v_member is not null and exists (
       select 1 from app.command_results r
        where r.actor_kind = 'member' and r.actor_id = v_member and r.operation = 'remove_device'
          and r.result_code = 'OK' and r.result_ref = p_session_id) then
    return query select 'SESSION_INVALID'::text, null::uuid;
    return;
  end if;
  -- 관리자 전용: 01 이 없고 관리 표시(30) 또는 04 매핑(회수된 A 포함)이 있음(06:23, 결정 4)
  v_admin_only := v_member is null
                  and (exists (select 1 from private.auth_admin_flag_mirror f where f.user_id = p_user_id)
                       or exists (select 1 from app.center_admins a where a.auth_user_id = p_user_id));
  if v_admin_only then
    return query select 'ACCESS_DENIED'::text, null::uuid;
    return;
  end if;
  if p_required = 'member' and v_member is null then
    return query select 'SIGNUP_INCOMPLETE'::text, null::uuid;
    return;
  end if;
  return query select null::text, v_member;
end $$;

create function private.check_actor(p_user_id uuid, p_session_id uuid, p_required text, p_center_id uuid)
  returns table (code text, member_id uuid, admin_id uuid, center_member_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_admin uuid;
  v_cm uuid;
begin
  if p_required is null or p_required not in ('admin', 'registered') then
    raise exception 'check_actor: 지원하지 않는 판정 %', p_required using errcode = '22023';
  end if;
  if p_required = 'registered' then
    select ca.code, ca.member_id into a from private.check_actor(p_user_id, p_session_id, 'member') ca;
    if a.code is not null then
      return query select a.code, null::uuid, null::uuid, null::uuid;
      return;
    end if;
    select m.id into v_cm from app.center_members m
     where m.center_id = p_center_id and m.member_id = a.member_id and m.status = 'active';
    if v_cm is null then
      return query select 'ACCESS_DENIED'::text, null::uuid, null::uuid, null::uuid;
      return;
    end if;
    return query select null::text, a.member_id, null::uuid, v_cm;
    return;
  end if;
  -- 관리자: 유효 세션(29 의 (S,U), 27 부재) + 해당 C 의 유효 A
  if p_user_id is null or p_session_id is null
     or not exists (select 1 from private.auth_session_mirror s
                     where s.session_id = p_session_id and s.user_id = p_user_id)
     or exists (select 1 from private.account_deletions d where d.auth_user_id = p_user_id) then
    return query select 'SESSION_INVALID'::text, null::uuid, null::uuid, null::uuid;
    return;
  end if;
  select ad.id into v_admin from app.center_admins ad
   where ad.center_id = p_center_id and ad.auth_user_id = p_user_id and ad.revoked_at is null;
  if v_admin is null then
    return query select 'ACCESS_DENIED'::text, null::uuid, null::uuid, null::uuid;
    return;
  end if;
  return query select null::text, null::uuid, v_admin, null::uuid;
end $$;
revoke all on function private.check_actor(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function private.check_actor(uuid, uuid, text, uuid) to gym_admin_read;

-- 정책용 함수(06:184: 검증된 토큰으로 check_actor 를 호출해 일치 여부만 반환. 검사 역할 정책에는 넣지 않아 재귀 없음)
create function private.has_member_session() returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  return coalesce(a.code is null and a.member_id is not null, false);
end $$;
comment on function private.has_member_session() is
  '05 검색 정책용(06:118 등록 전에도 기본 열만). 검증된 토큰의 U·S 가 check_actor(member)를 통과할 때만 true';

create function private.is_session_registered(p_center_id uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record;
begin
  if p_center_id is null then
    return false;
  end if;
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.center_member_id into a from private.check_actor(u, s, 'registered', p_center_id) ca;
  return coalesce(a.code is null and a.center_member_id is not null, false);
end $$;
comment on function private.is_session_registered(uuid) is
  '21 일반 알림 정책용(06:123 등록 C). 검증된 토큰의 회원 N 이 C 의 active M 일 때만 true';

create function private.is_session_admin(p_center_id uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record;
begin
  if p_center_id is null then
    return false;
  end if;
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.admin_id into a from private.check_actor(u, s, 'admin', p_center_id) ca;
  return coalesce(a.code is null and a.admin_id is not null, false);
end $$;
comment on function private.is_session_admin(uuid) is
  '관리자 조회 정책용(06:19 관리자 A(C)). 검증된 토큰의 U·S 가 C 의 유효 A 일 때만 true';
revoke all on function private.has_member_session(), private.is_session_registered(uuid), private.is_session_admin(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.has_member_session(), private.is_session_registered(uuid) to gym_member_read;
grant execute on function private.is_session_admin(uuid) to gym_admin_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 6. 회원·관리자 조회 경로의 표 권한과 정책(정책용 함수가 생긴 뒤). 무조건 참은 없다(06:109·114).
-- -------------------------------------------------------------------------------------
set role gym_deploy;
-- 본인 조회 소유자(05·09): 06:118 계정·검색·센터 목록, 06:123 알림·미읽음. 열은 실제로 읽는 것만(06:46)
grant select (id, name, address, phone, opening_hours, description) on app.centers to gym_member_read;
create policy centers_member_read_select on app.centers
  for select to gym_member_read using (private.has_member_session());
grant select (id, center_id, member_id, status, rejection_card_ended_at, created_at) on app.join_requests to gym_member_read;
create policy join_requests_member_read_select on app.join_requests
  for select to gym_member_read
  using (private.is_session_member(member_id)
         and (status = 'pending' or (status = 'rejected' and rejection_card_ended_at is null)));
grant select (center_id, member_id, status, sort_order) on app.center_members to gym_member_read;
create policy center_members_member_read_select on app.center_members
  for select to gym_member_read using (status = 'active' and private.is_session_member(member_id));
grant select (member_id, center_id, kind, read_at, created_at) on app.notifications to gym_member_read;
create policy notifications_member_read_select on app.notifications
  for select to gym_member_read
  using (private.is_session_member(member_id) and created_at > pg_catalog.now() - interval '30 days'
         and (kind in ('registration', 'disconnected') or private.is_session_registered(center_id)));

-- 관리자 조회 소유자(X3): 06 은 해당 C 의 pending 만, 07 은 동의 여부 판정 열만, 01 은 해당 C 에 pending 신청이 있는 회원만
-- (06:137 관리자 RU 해당 C, 06:138 동의 여부만, 06:132 관리자 R 신청·연결, 07:303 pending 만)
grant select (id, center_id, member_id, status, created_at) on app.join_requests to gym_admin_read;
create policy join_requests_admin_read_select on app.join_requests
  for select to gym_admin_read using (status = 'pending' and private.is_session_admin(center_id));
grant select (request_id, center_id, subject_id) on app.center_consents to gym_admin_read;
create policy center_consents_admin_read_select on app.center_consents
  for select to gym_admin_read using (private.is_session_admin(center_id));
grant select (id, name, birth_date, gender, phone) on app.members to gym_admin_read;
create policy members_admin_read_select on app.members
  for select to gym_admin_read
  using (exists (select 1 from app.join_requests j
                  where j.member_id = members.id and j.status = 'pending' and private.is_session_admin(j.center_id)));
-- 공용 함수(봉투·요청 주체)를 관리자 조회 소유자도 쓴다
grant execute on function private.envelope_ok(jsonb), private.envelope_fail(text), private.request_actor() to gym_admin_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 7. 05 search_centers·09 list_my_centers(본인 조회 SECURITY DEFINER, 소유 gym_member_read). 05 4절, 07 4절.
--    한 조회 안에서 권한과 결과를 같은 스냅샷으로 계산한다(STABLE, 05:58). 미가입 SIGNUP_INCOMPLETE, 관리자 전용 ACCESS_DENIED.
-- -------------------------------------------------------------------------------------
set role gym_member_read;
-- 05: 이름 부분 일치(대소문자 무시), 생략·공백 검색어는 전체. 정렬은 name 의 고정 정렬 규칙 COLLATE "C"(07:28) 다음 C.
--     상태는 본인 08 active → 06 pending → 06 표시 중 rejected → none 순(07:173 none/pending/rejected/active).
create function private.search_centers_from_session(p_query text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record; v_q text; v_data jsonb;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  v_q := pg_catalog.lower(pg_catalog.btrim(p_query));
  if v_q = '' then
    v_q := null;
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'center_id', c.id, 'name', c.name, 'address', c.address, 'phone', c.phone,
           'opening_hours', c.opening_hours, 'description', c.description,
           'status', case
             when exists (select 1 from app.center_members m
                           where m.center_id = c.id and m.member_id = a.member_id and m.status = 'active') then 'active'
             when exists (select 1 from app.join_requests j
                           where j.center_id = c.id and j.member_id = a.member_id and j.status = 'pending') then 'pending'
             when exists (select 1 from app.join_requests j
                           where j.center_id = c.id and j.member_id = a.member_id and j.status = 'rejected'
                             and j.rejection_card_ended_at is null) then 'rejected'
             else 'none' end)
         order by c.name collate "C", c.id), '[]'::jsonb)
    into v_data
    from app.centers c
   where v_q is null or pg_catalog.strpos(pg_catalog.lower(c.name), v_q) > 0;
  return private.envelope_ok(v_data);
end $$;

-- 09: active(08 active, sort_order·C 순, 센터별 30일 미만 일반 미읽음), requests(06 pending·표시 중 rejected, 신청 최신순·J),
--     globalUnread(30일 미만 registration·disconnected 미읽음), today(이 조회 t 의 한국 날짜 D, active 가 없어도). 05:137, 07:177
create function private.list_my_centers_from_session() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 판정 시각 t(첫 동작)
  u uuid; s uuid; a record; v jsonb;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  select pg_catalog.jsonb_build_object(
           'active', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'center_id', c.id, 'name', c.name, 'address', c.address, 'phone', c.phone,
                      'opening_hours', c.opening_hours, 'description', c.description,
                      'has_unread', exists (
                        select 1 from app.notifications n
                         where n.member_id = a.member_id and n.center_id = m.center_id and n.read_at is null
                           and n.created_at > t - interval '30 days'
                           and n.kind not in ('registration', 'disconnected')))
                    order by m.sort_order, m.center_id)
               from app.center_members m join app.centers c on c.id = m.center_id
              where m.member_id = a.member_id and m.status = 'active'), '[]'::jsonb),
           'requests', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'join_request_id', j.id, 'center_id', j.center_id, 'name', c.name, 'status', j.status)
                    order by j.created_at desc, j.id)
               from app.join_requests j join app.centers c on c.id = j.center_id
              where j.member_id = a.member_id
                and (j.status = 'pending' or (j.status = 'rejected' and j.rejection_card_ended_at is null))), '[]'::jsonb),
           'global_unread', exists (
             select 1 from app.notifications n
              where n.member_id = a.member_id and n.read_at is null and n.created_at > t - interval '30 days'
                and n.kind in ('registration', 'disconnected')),
           'today', pg_catalog.to_char((t at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'))
    into v;
  return private.envelope_ok(v);
end $$;
revoke all on function private.search_centers_from_session(text), private.list_my_centers_from_session()
  from public, anon, authenticated, service_role;
grant execute on function private.search_centers_from_session(text), private.list_my_centers_from_session() to authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 8. X3 list_join_requests(관리자 조회 SECURITY DEFINER, 소유 gym_admin_read). 05:142, 07:303·328, 06:234.
--    첫 입력 C 필수(07:294). 해당 C 의 06.pending 만 신청 시각·J 순으로 J·07 동의 여부·01 현재 프로필과 번호,
--    (C,J,이름,생일,성별,번호)로 같은 시점에 계산한 불투명 profileVersion(SHA-256 16진)을 준다.
--    consented 는 같은 (C,J,신청 회원)의 07 이 있을 때 true. 타 센터·회수된 A·회원·미완료는 ACCESS_DENIED.
-- -------------------------------------------------------------------------------------
set role gym_admin_read;
create function private.list_join_requests_from_session(p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record; v jsonb;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.admin_id into a from private.check_actor(u, s, 'admin', p_center_id) ca;
  if a.code = 'SESSION_INVALID' then
    return private.envelope_fail(a.code);
  elsif p_center_id is null then
    return private.envelope_fail('INVALID_INPUT');
  elsif a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'join_request_id', j.id,
           'consented', exists (select 1 from app.center_consents k
                                 where k.center_id = p_center_id and k.request_id = j.id and k.subject_id = j.member_id),
           'name', m.name, 'birth_date', pg_catalog.to_char(m.birth_date, 'YYYY-MM-DD'), 'gender', m.gender, 'phone', m.phone,
           'profile_version', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_object(
               'center_id', p_center_id, 'join_request_id', j.id, 'name', m.name,
               'birth_date', pg_catalog.to_char(m.birth_date, 'YYYY-MM-DD'), 'gender', m.gender, 'phone', m.phone)::text,
             'UTF8')), 'hex'))
         order by j.created_at, j.id), '[]'::jsonb)
    into v
    from app.join_requests j join app.members m on m.id = j.member_id
   where j.center_id = p_center_id and j.status = 'pending';
  return private.envelope_ok(v);
end $$;
revoke all on function private.list_join_requests_from_session(uuid) from public, anon, authenticated, service_role;
grant execute on function private.list_join_requests_from_session(uuid) to authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 9. O2 provision_center·edit_center(센터 운영 SECURITY DEFINER, 소유 gym_center_provision). 05:117·122, 07:296·347.
--    각 호출은 독립 거래. 지정 C 를 잠그고 같은 상태는 그대로 반환, 같은 C 의 다른 값은 STATE_CHANGED.
--    공백 이름·NULL·설정 범위 위반(remind ≥ 1, 나머지 ≥ 0, open > book)·없는 수정 대상은 INVALID_INPUT.
-- -------------------------------------------------------------------------------------
set role gym_center_provision;
create function private.provision_center(p_center_id uuid, p_name text, p_address text, p_phone text,
                                         p_opening_hours text, p_description text,
                                         p_open_before_min integer, p_book_before_min integer, p_cancel_before_min integer,
                                         p_remind_before_min integer, p_wait_capacity integer)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v record; w record; n integer;
begin
  if p_center_id is null or p_name is null or p_address is null or p_phone is null or p_opening_hours is null
     or p_description is null or p_open_before_min is null or p_book_before_min is null or p_cancel_before_min is null
     or p_remind_before_min is null or p_wait_capacity is null then
    raise exception 'INVALID_INPUT: 필수 값 누락' using errcode = 'GT400';
  end if;
  if pg_catalog.btrim(p_name) = '' then
    raise exception 'INVALID_INPUT: 공백 이름' using errcode = 'GT400';
  end if;
  if p_remind_before_min < 1 or p_open_before_min < 0 or p_book_before_min < 0 or p_cancel_before_min < 0
     or p_wait_capacity < 0 or p_open_before_min <= p_book_before_min then
    raise exception 'INVALID_INPUT: 설정 범위' using errcode = 'GT400';
  end if;
  insert into app.centers (id, name, address, phone, opening_hours, description)
  values (p_center_id, p_name, p_address, p_phone, p_opening_hours, p_description)
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    insert into app.center_settings (center_id, open_before_min, book_before_min, cancel_before_min, remind_before_min, wait_capacity)
    values (p_center_id, p_open_before_min, p_book_before_min, p_cancel_before_min, p_remind_before_min, p_wait_capacity);
    return p_center_id;
  end if;
  -- 이미 있는 C: 잠근 뒤 05·11 값을 대조한다(같으면 그대로, 다르면 STATE_CHANGED)
  select c.name, c.address, c.phone, c.opening_hours, c.description into v
    from app.centers c where c.id = p_center_id for no key update;
  select g.open_before_min, g.book_before_min, g.cancel_before_min, g.remind_before_min, g.wait_capacity into w
    from app.center_settings g where g.center_id = p_center_id;
  if (v.name, v.address, v.phone, v.opening_hours, v.description)
       is not distinct from (p_name, p_address, p_phone, p_opening_hours, p_description)
     and (w.open_before_min, w.book_before_min, w.cancel_before_min, w.remind_before_min, w.wait_capacity)
       is not distinct from (p_open_before_min, p_book_before_min, p_cancel_before_min, p_remind_before_min, p_wait_capacity) then
    return p_center_id;
  end if;
  raise exception 'STATE_CHANGED: 같은 C 의 다른 값' using errcode = 'GT409';
end $$;

create function private.edit_center(p_center_id uuid, p_name text, p_address text, p_phone text,
                                    p_opening_hours text, p_description text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
begin
  if p_center_id is null or p_name is null or p_address is null or p_phone is null or p_opening_hours is null
     or p_description is null then
    raise exception 'INVALID_INPUT: 필수 값 누락' using errcode = 'GT400';
  end if;
  if pg_catalog.btrim(p_name) = '' then
    raise exception 'INVALID_INPUT: 공백 이름' using errcode = 'GT400';
  end if;
  select c.name, c.address, c.phone, c.opening_hours, c.description into v
    from app.centers c where c.id = p_center_id for no key update;
  if not found then
    raise exception 'INVALID_INPUT: 없는 수정 대상' using errcode = 'GT400';
  end if;
  if (v.name, v.address, v.phone, v.opening_hours, v.description)
       is distinct from (p_name, p_address, p_phone, p_opening_hours, p_description) then
    update app.centers c set name = p_name, address = p_address, phone = p_phone, opening_hours = p_opening_hours,
                             description = p_description
     where c.id = p_center_id;
  end if;
  return p_center_id;
end $$;
revoke all on function private.provision_center(uuid, text, text, text, text, text, integer, integer, integer, integer, integer),
  private.edit_center(uuid, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function private.provision_center(uuid, text, text, text, text, text, integer, integer, integer, integer, integer),
  private.edit_center(uuid, text, text, text, text, text) to gym_op_center;
reset role;

-- -------------------------------------------------------------------------------------
-- 10. O3 grant_admin·revoke_admin(권한 운영 SECURITY DEFINER, 소유 gym_admin_grant). 05:123, 06:286·307, 04:755,
--     auth-constraint-design.md 3.3 규칙(:148) Auth FK 행을 쓰는 경로.
--     부여: 같은 A·같은 (C,U)·유효면 그대로 → 관리 표시 미러 1차 확인 → 31 쓰기(ON CONFLICT DO NOTHING) → 04 삽입(U 잠금 전)
--           → U 계정 잠금 → 새 문장으로 관리 표시 미러·01·27 재검사 → 05 잠금 → 04 중복 유효 검사.
--     회수: 04 확인 → U 계정 잠금 → 05 잠금 → 유효 A 에만 revoked_at(같은 상태는 그대로).
--     거절은 예외로 거래 전체를 되돌린다(31 쓰기 포함). U 를 잡은 뒤에는 Auth FK 행을 새로 쓰지 않는다(05:75).
-- -------------------------------------------------------------------------------------
set role gym_admin_grant;
create function private.grant_admin(p_center_id uuid, p_user_id uuid, p_admin_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 부여 시각(첫 동작)
  v record; n integer; v_constraint text;
begin
  if p_center_id is null or p_user_id is null or p_admin_id is null then
    raise exception 'INVALID_INPUT: 필수 값 누락' using errcode = 'GT400';
  end if;
  -- 같은 A 의 재호출: 같은 (C,U) 의 유효 권한이면 그대로, 그 밖에는 다른 값
  select ad.center_id, ad.auth_user_id, ad.revoked_at into v from app.center_admins ad where ad.id = p_admin_id;
  if found then
    if v.center_id = p_center_id and v.auth_user_id is not distinct from p_user_id and v.revoked_at is null then
      return p_admin_id;
    end if;
    raise exception 'STATE_CHANGED: 같은 A 의 다른 값' using errcode = 'GT409';
  end if;
  -- 1차 확인(빠른 거절): 관리 표시 미러(관리자 계정은 운영자가 표시를 붙여 발급, 06:23)
  if not exists (select 1 from private.auth_admin_flag_mirror f where f.user_id = p_user_id) then
    raise exception 'STATE_CHANGED: 관리 표시 없음' using errcode = 'GT409';
  end if;
  begin
    insert into private.accounts (auth_user_id) values (p_user_id) on conflict (auth_user_id) do nothing;
    insert into app.center_admins (id, center_id, auth_user_id, granted_at) values (p_admin_id, p_center_id, p_user_id, t);
  exception
    when foreign_key_violation then
      raise exception 'INVALID_INPUT: 없는 계정 또는 센터' using errcode = 'GT400';
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'center_admins_valid_key' then
        raise exception 'STATE_CHANGED: 같은 C·U 의 유효 권한이 있음' using errcode = 'GT409';
      end if;
      raise exception 'STATE_CHANGED: 같은 A 가 동시에 생김' using errcode = 'GT409';
  end;
  perform private.lock_account(p_user_id);
  -- 잠금 뒤 새 문장으로 재검사(관리 표시 유지, 01 부재, 27 부재)
  if not exists (select 1 from private.auth_admin_flag_mirror f where f.user_id = p_user_id) then
    raise exception 'STATE_CHANGED: 관리 표시 없음(잠금 뒤)' using errcode = 'GT409';
  end if;
  if exists (select 1 from app.members m where m.auth_user_id = p_user_id) then
    raise exception 'STATE_CHANGED: 회원 계정' using errcode = 'GT409';
  end if;
  if exists (select 1 from private.account_deletions d where d.auth_user_id = p_user_id) then
    raise exception 'STATE_CHANGED: 계정 삭제 대기' using errcode = 'GT409';
  end if;
  perform 1 from app.centers c where c.id = p_center_id for no key update;
  select pg_catalog.count(*) into n from app.center_admins ad
   where ad.center_id = p_center_id and ad.auth_user_id = p_user_id and ad.revoked_at is null;
  if n <> 1 then
    raise exception 'STATE_CHANGED: 중복 유효 권한' using errcode = 'GT409';
  end if;
  return p_admin_id;
end $$;

create function private.revoke_admin(p_center_id uuid, p_admin_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 회수 시각(첫 동작)
  v record; n integer;
begin
  if p_center_id is null or p_admin_id is null then
    raise exception 'INVALID_INPUT: 필수 값 누락' using errcode = 'GT400';
  end if;
  select ad.auth_user_id, ad.revoked_at into v from app.center_admins ad
   where ad.id = p_admin_id and ad.center_id = p_center_id;
  if not found then
    raise exception 'INVALID_INPUT: 없는 대상' using errcode = 'GT400';
  end if;
  if v.revoked_at is not null then
    return p_admin_id;
  end if;
  perform private.lock_account(v.auth_user_id);
  perform 1 from app.centers c where c.id = p_center_id for no key update;
  update app.center_admins ad set revoked_at = t
   where ad.id = p_admin_id and ad.center_id = p_center_id and ad.revoked_at is null;
  get diagnostics n = row_count;
  if n = 0 and not exists (select 1 from app.center_admins ad
                            where ad.id = p_admin_id and ad.center_id = p_center_id and ad.revoked_at is not null) then
    raise exception 'STATE_CHANGED: 회수 대상 변화' using errcode = 'GT409';
  end if;
  return p_admin_id;
end $$;
revoke all on function private.grant_admin(uuid, uuid, uuid), private.revoke_admin(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.grant_admin(uuid, uuid, uuid), private.revoke_admin(uuid, uuid) to gym_op_admin;
reset role;

-- -------------------------------------------------------------------------------------
-- 11. api(노출, 배포 역할 소유 SECURITY INVOKER, 얇은 위임). 인자 이름이 RPC 키(07 1절 snake_case, 관리자 첫 입력 C)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
create function api.search_centers(query text) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select private.search_centers_from_session($1)
$$;
create function api.list_my_centers() returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select private.list_my_centers_from_session()
$$;
create function api.list_join_requests(center_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select private.list_join_requests_from_session($1)
$$;
revoke all on function api.search_centers(text), api.list_my_centers(), api.list_join_requests(uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.search_centers(text), api.list_my_centers(), api.list_join_requests(uuid) to authenticated;

revoke create on schema private from gym_actor_check, gym_member_read, gym_center_provision, gym_admin_grant, gym_admin_read;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy, gym_actor_check, gym_member_read, gym_center_provision, gym_admin_grant, gym_admin_read
   to postgres with inherit false, set false;

-- Data API 스키마 캐시 갱신
notify pgrst, 'reload schema';
