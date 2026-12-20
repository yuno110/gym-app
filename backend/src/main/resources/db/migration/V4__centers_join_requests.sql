-- =====================================================================================
-- V4 업무 기준선 1부: 센터 05·관리 권한 04·센터 기본값 11·신청 06·제공 동의 07·센터 회원 08·종료 사본 09·승인 이력 10·
--   개인 알림 21(등록 결과)·거래 안 문맥 행 26, 실행 통로(call_command → accept_command → run_command),
--   운영 O2 provision_center·edit_center, O3 grant_admin·revoke_admin, 회원 05·06·07·08·09·10, 관리자 X3·35·36·37·X4,
--   탈퇴의 06·08·09 정리, 가입·가입 상태의 04 확인, V3 이월 보완(기기 등록의 세션 잠금·탈퇴 경합 코드)
-- 근거: docs/backend/04-table-specification.md 04~11·21·25·26·관계와 삭제 순서, 05-database-functions.md 2장·3장·4장·5장,
--       06-security.md 역할 표·테이블별 적용표·내부 실행 목록, 07-api-specification.md 1장·2장·4장·7장·8장
-- 옛 이관 대응: journey4(05·04·11·06·07·08·21 표, check_actor, 05·09·X3 조회, O2·O3), journey8(09·10 표, link_review,
--       max_active_order, request_join·approve_join, 35·X4), journey6(core.notify 의 registration 분기), journey7(26 표)을
--       V2·V3 규약으로 옮겼다. 객체별 대응은 backend/docs/flyway-migration-map.md 의 V4 절.
-- 다음 단계에 연결할 지점(이번 범위 밖, 본문에 "다음 단계 연결 지점"으로 표시): 12~19 수업·수강권·예약(신청·연결 변경의
--       마감 대기 정리, 해제·탈퇴의 예약 일괄 정리, 21 의 class_id·pass_id·announcement_id FK), 20 공지, 22·24 알림 설정·발송
--       대기(21 생성 뒤 발송 대기), 11 preview_disconnect·12 disconnect_center·38 admin_disconnect(core.disconnect),
--       X5 get_center_member, X8 get_command_result, 39 update_center_settings, 시스템 진입점 call_system_command·accept_system.
--
-- V2·V3 규약을 따른다
--   - 주체: Spring 이 거래 안에서 set_config('gym.actor_account_id'|'gym.actor_session_id', 값, true)로 넣고
--     private.request_actor() 가 읽는다(D3). 모든 진입 함수는 private.check_actor 로 32 세션이 살아 있는지 매 호출 확인한다.
--   - 판정 시각: Spring 이 주입한 Clock 의 현재 시각(p_now)을 받는다(V2·V3 와 같음). 운영 함수(O2·O3)는 Spring 을 거치지
--     않으므로 첫 동작의 clock_timestamp() 를 t 로 쓴다(04 공통 규칙의 t).
--   - 한 호출 한 거래(동시성 단순화 결정 1·2): 최종 결과까지 한 거래로 끝내고 PENDING·X7 이 없다. 거절은 오류(SQLSTATE)로
--     거래 전체를 롤백한다(26 행·25 결과 포함, V3 와 같음). 잠금 대기 초과(2초)·교착·직렬화 실패도 같은 롤백이고 Spring 이
--     TEMPORARILY_UNAVAILABLE 로 바꾼다.
--   - 실행 통로(단순화 결정 9): 신청·연결 변경은 private.call_command(조합 역할 gym_command_entry 소유, 표 권한 없음)만
--     gym_app 이 부른다. call_command → private.accept_command(gym_command_accept, 주체·인자 검사와 26 추가) →
--     거래 한정 설정값 gym.command_handoff 에 Q → private.run_command(Q)(gym_command_exec, 값 대조 뒤 비움·주체 재검사·
--     요청 키·업무·25·26 삭제). 업무 함수 core.* 는 gym_command_exec 소유 invoker 이고 그 역할의 정책은 같은 거래의 26 행
--     (센터·주체)으로 대상을 좁힌다. 26 은 다른 거래에서 보이지 않고 커밋 때 0건이다.
--   - 잠금 순서(교착 방지): 요청 키(72002) → 계정(72001, 운영·탈퇴) → 회원 01 행(FOR NO KEY UPDATE, 탈퇴는 FOR UPDATE) →
--     센터 05 행(UUID 순 FOR NO KEY UPDATE). 센터를 잡은 뒤 회원 잠금을 새로 요구하지 않는다. 세션 32 행은 회원 01 행 뒤에
--     잠근다(V3 와 같고, 이번에 기기 등록도 같게 맞춤). 새 advisory 이름 공간은 없다.
--   - 소유: 표·invoker 도우미는 gym_deploy, 진입 함수는 동작별 전용 소유자(NOLOGIN·NOINHERIT·NOBYPASSRLS)의 SECURITY DEFINER·
--     빈 search_path·스키마 한정 이름. gym_app 에는 진입 함수 EXECUTE 만 주고 표 권한·app·core USAGE 는 주지 않는다.
--
-- 오류 SQLSTATE 는 V2·V3 의 GA001~GA008 만 쓴다(새 코드 없음). 업무 대상이 없거나 다른 센터·다른 회원의 것이면 GA004
--   (ACCESS_DENIED, 존재를 숨김), 확인 가능한 상태 변화는 GA005(STATE_CHANGED).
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
-- 1. 역할(06 역할 표. 전환 전 이름을 그대로 옮긴 것과 이번에 정한 가칭). 이미 있으면 속성만 확인한다.
--      gym_actor_check      check_actor 소유자(검사 전용. 32·31·01·04·08 의 판정 열만)
--      gym_center_provision O2 provision_center·edit_center 소유자
--      gym_admin_grant      O3 grant_admin·revoke_admin 소유자
--      gym_op_center·gym_op_admin  운영 실행 역할(O2·O3 EXECUTE 만. 로그인 수단은 운영 CLI 경로와 함께 정함)
--      gym_member_read      05 search_centers·09 list_my_centers 소유자(본인 조회)
--      gym_admin_read       X3 list_join_requests 소유자(관리자 조회)
--      gym_link_read        35 list_link_candidates·X4 get_approved_link 소유자(승인 검토 조회)
--      gym_order_read       max_active_order 소유자(승인 순서 전용 08 읽기)
--      gym_notify           core.notify 소유자(21 생성. 이번에는 registration 만)
--      gym_center_order     10 reorder_centers 소유자(직접 변경, 가칭)
--      gym_command_entry    call_command 소유자(조합 역할, 표 권한 없음)
--      gym_command_accept   accept_command 소유자(검사와 26 추가만)
--      gym_command_exec     run_command·core 업무 함수 소유자(실행 경로 권한)
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_actor_check', 'gym_center_provision', 'gym_admin_grant', 'gym_op_center', 'gym_op_admin',
                           'gym_member_read', 'gym_admin_read', 'gym_link_read', 'gym_order_read', 'gym_notify',
                           'gym_center_order', 'gym_command_entry', 'gym_command_accept', 'gym_command_exec'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 % 의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE. 운영 실행 역할은 SET ROLE 하지 않지만 평소 상태(SET FALSE)를 둔다.
do $$
begin
  execute format('grant gym_deploy, gym_signup, gym_withdrawal, gym_device_write, gym_actor_check, gym_center_provision, '
                 'gym_admin_grant, gym_member_read, gym_admin_read, gym_link_read, gym_order_read, gym_notify, '
                 'gym_center_order, gym_command_entry, gym_command_accept, gym_command_exec to %I '
                 'with inherit false, set true', current_user);
  execute format('grant gym_op_center, gym_op_admin to %I with inherit false, set false', current_user);
end $$;

-- 새 함수 생성 역할의 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2)
set role gym_actor_check; alter default privileges revoke execute on functions from public; reset role;
set role gym_center_provision; alter default privileges revoke execute on functions from public; reset role;
set role gym_admin_grant; alter default privileges revoke execute on functions from public; reset role;
set role gym_member_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_admin_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_link_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_order_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_notify; alter default privileges revoke execute on functions from public; reset role;
set role gym_center_order; alter default privileges revoke execute on functions from public; reset role;
set role gym_command_entry; alter default privileges revoke execute on functions from public; reset role;
set role gym_command_accept; alter default privileges revoke execute on functions from public; reset role;
set role gym_command_exec; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 표(04 05·04·11·06·07·08·09·10·21·26. 모두 gym_deploy 소유, 01~25 는 app, 26 은 private, ENABLE·FORCE RLS)
-- -------------------------------------------------------------------------------------
set role gym_deploy;

-- 2-1. 05 centers(변경형). 이름 공백 불가·중복 허용. 기본 정보는 운영 O2 만 쓴다.
create table app.centers (
  id            uuid not null default gen_random_uuid() primary key,
  name          text not null,
  address       text not null,
  phone         text not null,
  opening_hours text not null,
  description   text not null,
  created_at    timestamptz not null default clock_timestamp(),
  updated_at    timestamptz not null,
  constraint centers_name_not_blank check (pg_catalog.length(pg_catalog.btrim(name)) > 0)
);
comment on table app.centers is '05 센터(변경형). 기본 정보는 운영 O2 만. 센터 단위 쓰기 잠금의 기준 행';
create trigger centers_set_row_timestamps before insert or update on app.centers
  for each row execute function private.set_row_timestamps();

-- 2-2. 04 center_admins(변경형). 한 계정에 부여한 한 센터의 권한 한 기간. 재부여는 새 행. 31 계정 FK(RESTRICT).
create table app.center_admins (
  id           uuid not null default gen_random_uuid() primary key,
  center_id    uuid not null,
  auth_user_id uuid,
  granted_at   timestamptz not null,
  revoked_at   timestamptz,
  created_at   timestamptz not null default clock_timestamp(),
  updated_at   timestamptz not null,
  constraint center_admins_center_id_id_key unique (center_id, id),
  constraint center_admins_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint center_admins_auth_user_id_fkey foreign key (auth_user_id) references private.accounts (id) on delete restrict,
  constraint center_admins_valid_has_account check (revoked_at is not null or auth_user_id is not null),
  constraint center_admins_revoked_after_granted check (revoked_at is null or revoked_at >= granted_at)
);
create unique index center_admins_valid_key on app.center_admins (center_id, auth_user_id) where revoked_at is null;
create index center_admins_auth_user_id_idx on app.center_admins (auth_user_id);
comment on table app.center_admins is '04 센터 관리 권한(변경형). 부여·회수는 운영 O3 만';
create trigger center_admins_set_row_timestamps before insert or update on app.center_admins
  for each row execute function private.set_row_timestamps();

-- 2-3. 11 center_settings(변경형). 센터와 함께 O2 가 만든다. 39 update_center_settings 는 다음 단계.
create table app.center_settings (
  center_id         uuid not null primary key,
  open_before_min   integer not null,
  book_before_min   integer not null,
  cancel_before_min integer not null,
  remind_before_min integer not null,
  wait_capacity     integer not null,
  created_at        timestamptz not null default clock_timestamp(),
  updated_at        timestamptz not null,
  constraint center_settings_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint center_settings_remind_check check (remind_before_min >= 1),
  constraint center_settings_nonnegative_check check (open_before_min >= 0 and book_before_min >= 0
                                                      and cancel_before_min >= 0 and wait_capacity >= 0),
  constraint center_settings_open_after_book_check check (open_before_min > book_before_min)
);
comment on table app.center_settings is '11 센터 기본값(변경형). 회차 생성(다음 단계)이 복사한다';
create trigger center_settings_set_row_timestamps before insert or update on app.center_settings
  for each row execute function private.set_row_timestamps();

-- 2-4. 06 join_requests(변경형). 회원 FK 는 탈퇴 때 SET NULL. 결정 관리자는 (C,A) → 04.
create table app.join_requests (
  id                      uuid not null default gen_random_uuid() primary key,
  center_id               uuid not null,
  member_id               uuid,
  status                  text not null default 'pending',
  resolved_at             timestamptz,
  admin_id                uuid,
  rejection_card_ended_at timestamptz,
  created_at              timestamptz not null default clock_timestamp(),
  updated_at              timestamptz not null,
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
comment on table app.join_requests is '06 등록 신청(변경형). request_join·cancel_join·delete_rejected_join·approve_join·reject_join';
create trigger join_requests_set_row_timestamps before insert or update on app.join_requests
  for each row execute function private.set_row_timestamps();

-- 2-5. 07 center_consents(추가형). 신청 한 건에 동의 한 건. 신청 삭제와 함께 연쇄 삭제. subject_id 는 FK 없는 사본.
create table app.center_consents (
  request_id  uuid not null primary key,
  center_id   uuid not null,
  subject_id  uuid not null,
  term_id     uuid not null,
  accepted_at timestamptz not null,
  created_at  timestamptz not null default clock_timestamp(),
  constraint center_consents_request_fkey foreign key (center_id, request_id)
    references app.join_requests (center_id, id) on delete cascade,
  constraint center_consents_term_id_fkey foreign key (term_id) references app.terms (id) on delete restrict
);
comment on table app.center_consents is '07 센터 제공 동의(추가형). request_join 이 06 과 한 거래로 쓴다';

-- 2-6. 08 center_members(변경형). 재승인해도 같은 id. 회원 FK 는 RESTRICT(탈퇴가 먼저 NULL 로 바꾼다).
create table app.center_members (
  id              uuid not null default gen_random_uuid() primary key,
  center_id       uuid not null,
  member_id       uuid,
  status          text not null,
  approved_at     timestamptz not null,
  sort_order      integer,
  disconnected_at timestamptz,
  withdrawn_at    timestamptz,
  created_at      timestamptz not null default clock_timestamp(),
  updated_at      timestamptz not null,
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
comment on table app.center_members is '08 센터 회원(변경형). approve_join 이 생성·재활성화, 탈퇴가 withdrawn';
create trigger center_members_set_row_timestamps before insert or update on app.center_members
  for each row execute function private.set_row_timestamps();

-- 2-7. 09 member_snapshots(추가형). 활성 연결 종료 때만 추가. 이름·번호 형식은 01 과 같다.
create table app.member_snapshots (
  id               uuid not null default gen_random_uuid() primary key,
  center_id        uuid not null,
  center_member_id uuid not null,
  name             text not null,
  phone            text not null,
  birth_date       date not null,
  gender           text not null,
  captured_at      timestamptz not null,
  reason           text not null,
  snapshot_no      bigint not null,
  created_at       timestamptz not null default clock_timestamp(),
  constraint member_snapshots_center_member_id_key unique (center_id, center_member_id, id),
  constraint member_snapshots_center_member_id_snapshot_no_key unique (center_member_id, snapshot_no),
  constraint member_snapshots_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint member_snapshots_center_member_fkey foreign key (center_id, center_member_id)
    references app.center_members (center_id, id) on delete restrict,
  constraint member_snapshots_name_not_blank check (pg_catalog.length(pg_catalog.regexp_replace(name, '\s', '', 'g')) > 0),
  constraint member_snapshots_phone_format check (phone ~ '^8210[0-9]{8}$'),
  constraint member_snapshots_gender_check check (gender in ('male', 'female')),
  constraint member_snapshots_reason_check check (reason in ('disconnect', 'withdrawal')),
  constraint member_snapshots_snapshot_no_check check (snapshot_no > 0)
);
comment on table app.member_snapshots is '09 종료 시점 사본(추가형). 탈퇴(이번)·해제(다음 단계)가 활성 종료 때 추가';

-- 2-8. 10 membership_links(추가형). 승인 신청마다 한 건. new 일 때만 사본 없음.
create table app.membership_links (
  id                   uuid not null default gen_random_uuid() primary key,
  center_id            uuid not null,
  request_id           uuid not null,
  center_member_id     uuid not null,
  admin_id             uuid not null,
  mode                 text not null,
  previous_snapshot_id uuid,
  linked_at            timestamptz not null,
  created_at           timestamptz not null default clock_timestamp(),
  constraint membership_links_request_id_key unique (request_id),
  constraint membership_links_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
  constraint membership_links_request_fkey foreign key (center_id, request_id)
    references app.join_requests (center_id, id) on delete restrict,
  constraint membership_links_admin_fkey foreign key (center_id, admin_id)
    references app.center_admins (center_id, id) on delete restrict,
  constraint membership_links_center_member_fkey foreign key (center_id, center_member_id)
    references app.center_members (center_id, id) on delete restrict,
  constraint membership_links_snapshot_fkey foreign key (center_id, center_member_id, previous_snapshot_id)
    references app.member_snapshots (center_id, center_member_id, id) match simple on delete restrict,
  constraint membership_links_mode_check check (mode in ('new', 'reconnect', 'restore')),
  constraint membership_links_snapshot_check check ((mode = 'new') = (previous_snapshot_id is null))
);
create index membership_links_center_member_id_linked_at_idx on app.membership_links (center_member_id, linked_at desc);
comment on table app.membership_links is '10 승인 이력(추가형). approve_join 이 06·08 과 한 거래로 쓴다';

-- 2-9. 21 notifications(변경형). 열·종류별 CHECK 는 04 21 전부. FK 는 01·05 만 지금 둔다.
--   다음 단계 연결 지점: (C,class_id) → 13, (C,pass_id) → 14, (C,announcement_id) → 20 FK 는 그 표를 만드는 V 파일에서
--   ALTER 로 더한다(이번 쓰기 경로 core.notify 는 registration 만 만들어 세 열이 항상 NULL 이다).
create table app.notifications (
  id                  uuid not null default gen_random_uuid() primary key,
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
  created_at          timestamptz not null default clock_timestamp(),
  updated_at          timestamptz not null,
  constraint notifications_member_id_event_key_key unique (member_id, event_key),
  constraint notifications_member_id_id_key unique (member_id, id),
  constraint notifications_member_id_fkey foreign key (member_id) references app.members (id) on delete cascade,
  constraint notifications_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict,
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
comment on table app.notifications is '21 개인 알림(변경형). 이번 쓰기 경로는 core.notify 의 registration 만';
create trigger notifications_set_row_timestamps before insert or update on app.notifications
  for each row execute function private.set_row_timestamps();

-- 2-10. 26 private.pending_commands(추가형). 같은 거래 안에서만 존재하고 run_command 가 지운다. 업무·세션 FK 없음.
--   탈퇴(request_withdrawal)는 이번에도 실행 통로 밖(gym_withdrawal)이라 26 을 쓰지 않는다(판단 필요로 보고).
create table private.pending_commands (
  id                 uuid not null default gen_random_uuid() primary key,
  received_at        timestamptz not null,
  center_id          uuid,
  actor_kind         text not null,
  actor_id           uuid,
  auth_user_id       uuid,
  session_id         uuid,
  reauthenticated_at timestamptz,
  operation          text not null,
  request_id         uuid not null,
  arguments          jsonb not null,
  created_at         timestamptz not null default clock_timestamp(),
  constraint pending_commands_actor_kind_check check (actor_kind in ('member', 'admin', 'system')),
  constraint pending_commands_actor_check check (
    (actor_kind = 'system' and actor_id is null and auth_user_id is null and session_id is null)
    or (actor_kind <> 'system' and actor_id is not null and auth_user_id is not null and session_id is not null)),
  constraint pending_commands_withdrawal_check check (
    (operation = 'request_withdrawal' and actor_kind = 'member' and reauthenticated_at is not null and center_id is null)
    or (operation <> 'request_withdrawal' and reauthenticated_at is null and center_id is not null)),
  constraint pending_commands_operation_not_blank check (pg_catalog.length(pg_catalog.btrim(operation)) > 0),
  constraint pending_commands_arguments_object check (pg_catalog.jsonb_typeof(arguments) = 'object')
);
comment on table private.pending_commands is '26 거래 안 문맥 행(추가형). accept_command 가 넣고 같은 거래의 run_command 가 지운다';

-- 표 권한 회수와 RLS(06 배포 기준 2·4). 정책이 없는 역할은 모두 거절된다.
revoke all on app.centers, app.center_admins, app.center_settings, app.join_requests, app.center_consents,
  app.center_members, app.member_snapshots, app.membership_links, app.notifications, private.pending_commands from public;
alter table app.centers enable row level security;
alter table app.centers force row level security;
alter table app.center_admins enable row level security;
alter table app.center_admins force row level security;
alter table app.center_settings enable row level security;
alter table app.center_settings force row level security;
alter table app.join_requests enable row level security;
alter table app.join_requests force row level security;
alter table app.center_consents enable row level security;
alter table app.center_consents force row level security;
alter table app.center_members enable row level security;
alter table app.center_members force row level security;
alter table app.member_snapshots enable row level security;
alter table app.member_snapshots force row level security;
alter table app.membership_links enable row level security;
alter table app.membership_links force row level security;
alter table app.notifications enable row level security;
alter table app.notifications force row level security;
alter table private.pending_commands enable row level security;
alter table private.pending_commands force row level security;

-- -------------------------------------------------------------------------------------
-- 3. 공용 도우미(gym_deploy 소유 SECURITY INVOKER. 쓰는 소유자에게만 EXECUTE)
-- -------------------------------------------------------------------------------------

-- 실행 통로 인자 정규화(05 2절 5, 26 "동작별 허용 목록"). 알 수 없는 동작·키·형식은 GA002. UUID 는 소문자 표준 표기로
--   통일하고 모든 키를 명시해(NULL 포함) 해시 입력이 같은 의미면 같은 바이트가 되게 한다.
create function private.command_arguments(p_operation text, p_arguments jsonb) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v_keys text[];
  v_given text[];
  v_mode text;
  v_m uuid;
  v_s uuid;
begin
  v_keys := case p_operation
    when 'request_join' then array['term_id']
    when 'cancel_join' then array['join_request_id']
    when 'delete_rejected_join' then array['join_request_id']
    when 'reject_join' then array['join_request_id']
    when 'approve_join' then array['center_member_id', 'confirmed', 'join_request_id', 'mode', 'previous_snapshot_id',
                                   'review']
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
    elsif p_operation <> 'approve_join' then
      if pg_catalog.jsonb_typeof(p_arguments -> 'join_request_id') <> 'string' then
        raise exception 'join_request_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('join_request_id', ((p_arguments ->> 'join_request_id')::uuid)::text);
    end if;
    -- 36 approve_join: confirmed 는 true 만(07 7장 "확인까지 마친 뒤 confirmed=true"), new 는 M·사본 모두 NULL,
    --   나머지는 선택한 쌍 필수. review 는 공백 아닌 문자열.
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
  exception when invalid_text_representation then
    raise exception 'command_arguments: UUID 형식' using errcode = 'GA002';
  end;
end $$;

-- 승인 검토(05 5절, 07 7장 35·36). 대기 중 신청 J 의 현재 프로필로 profile_version 을, 같은 계정의 disconnected M 이
--   있으면 reconnect 한 건, 없으면 withdrawn M 별 최신 사본 중 번호 일치 전부(restore), 둘 다 없으면 new 를 정하고,
--   그 값 전체의 SHA-256 을 review 로 준다. J 가 C 의 pending 이 아니면 NULL. 호출자(gym_link_read·gym_command_exec)의
--   열 권한·정책으로 읽는다(INVOKER).
create function core.link_review(p_center_id uuid, p_join_request_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  with applicant as (
    select m.id, m.phone, m.name, m.birth_date,
           pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_object(
             'center_id', p_center_id, 'join_request_id', p_join_request_id, 'name', m.name,
             'birth_date', pg_catalog.to_char(m.birth_date, 'YYYY-MM-DD'), 'gender', m.gender, 'phone', m.phone)::text,
             'UTF8')), 'hex') as version
      from app.join_requests q join app.members m on m.id = q.member_id
     where q.center_id = p_center_id and q.id = p_join_request_id and q.status = 'pending'
  ), prior as (
    select cm.id from app.center_members cm join applicant a on cm.member_id = a.id
     where cm.center_id = p_center_id and cm.status = 'disconnected'
  ), candidates as (
    select cm.id, pg_catalog.jsonb_build_object('center_member_id', cm.id, 'previous_snapshot_id', s.id,
             'name_matches', pg_catalog.regexp_replace(s.name, '\s', '', 'g') = pg_catalog.regexp_replace(a.name, '\s', '', 'g'),
             'birth_date_matches', s.birth_date = a.birth_date) as item
      from applicant a cross join app.center_members cm
      cross join lateral (select x.id, x.name, x.phone, x.birth_date from app.member_snapshots x
                           where x.center_id = p_center_id and x.center_member_id = cm.id
                           order by x.snapshot_no desc limit 1) s
     where cm.center_id = p_center_id
       and (cm.id in (select p.id from prior p)
            or (not exists (select 1 from prior) and cm.status = 'withdrawn' and s.phone = a.phone))
  ), payload as (
    select pg_catalog.jsonb_build_object('profile_version', a.version,
             'mode', case when exists (select 1 from prior) then 'reconnect'
                          when exists (select 1 from candidates) then 'restore' else 'new' end,
             'candidates', coalesce((select pg_catalog.jsonb_agg(c.item order by c.id) from candidates c), '[]'::jsonb))
             as data
      from applicant a
  )
  select p.data || pg_catalog.jsonb_build_object('review',
           pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.data::text, 'UTF8')), 'hex'))
    from payload p
$$;

revoke all on function private.command_arguments(text, jsonb), core.link_review(uuid, uuid) from public;

-- 스키마 USAGE(06 배포 기준 3: 소유자는 참조 스키마 USAGE 만)
grant usage on schema private to gym_actor_check, gym_center_provision, gym_admin_grant, gym_op_center, gym_op_admin,
  gym_member_read, gym_admin_read, gym_link_read, gym_order_read, gym_notify, gym_center_order, gym_command_entry,
  gym_command_accept, gym_command_exec;
grant usage on schema app to gym_actor_check, gym_center_provision, gym_admin_grant, gym_member_read, gym_admin_read,
  gym_link_read, gym_order_read, gym_notify, gym_center_order, gym_command_exec;
grant usage on schema core to gym_link_read, gym_command_exec, gym_notify;

-- 도우미 EXECUTE(쓰는 소유자만)
grant execute on function private.request_actor() to gym_actor_check, gym_member_read, gym_admin_read, gym_link_read,
  gym_center_order, gym_command_accept, gym_command_exec, gym_notify;
grant execute on function private.lock_namespace(text), private.account_lock_key(uuid), private.lock_account(uuid)
  to gym_admin_grant;
grant execute on function private.lock_namespace(text), private.request_lock_key(text, uuid, text, uuid),
  private.lock_request_key(text, uuid, text, uuid), private.command_input_hash(jsonb),
  private.resolve_result(text, uuid, text, uuid, bytea) to gym_center_order, gym_command_exec;
grant execute on function private.command_arguments(text, jsonb) to gym_command_accept;
grant execute on function core.check_terms(timestamptz, text[], uuid[]) to gym_command_exec;
grant execute on function core.link_review(uuid, uuid) to gym_link_read, gym_command_exec;

-- -------------------------------------------------------------------------------------
-- 4. 소유자별 표 권한과 정책(06 테이블별 적용표. 열은 실제로 쓰는 것만, 정책은 역할·동작별)
--    정책의 주체 조건은 거래 한정 설정값(private.request_actor), 실행 경로는 같은 거래의 26 행이다. 행별 대조는 함수가 다시 한다.
-- -------------------------------------------------------------------------------------

-- 4-1. 검사 소유자 gym_actor_check(05 1장 check_actor: 32 의 id·account_id·대상·만료, 31 종류, 01 회원, 04 관리, 08 등록)
grant select (id, account_id, audience, expires_at) on private.auth_sessions to gym_actor_check;
create policy auth_sessions_actor_check_select on private.auth_sessions for select to gym_actor_check
  using (id = (select ra.session_id from private.request_actor() ra)
         and account_id = (select ra.user_id from private.request_actor() ra));
grant select (id, kind) on private.accounts to gym_actor_check;
create policy accounts_actor_check_select on private.accounts for select to gym_actor_check
  using (id = (select ra.user_id from private.request_actor() ra));
grant select (id, auth_user_id) on app.members to gym_actor_check;
create policy members_actor_check_select on app.members for select to gym_actor_check
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, center_id, auth_user_id, revoked_at) on app.center_admins to gym_actor_check;
create policy center_admins_actor_check_select on app.center_admins for select to gym_actor_check
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, center_id, member_id, status) on app.center_members to gym_actor_check;
create policy center_members_actor_check_select on app.center_members for select to gym_actor_check
  using (member_id in (select m.id from app.members m
                        where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));

-- 4-2. O2 정의자 gym_center_provision: 05 기본 정보와 11 설정(운영 전용. 대상 C 는 운영 입력으로 함수가 고정하므로
--      06 2절의 "전용 역할에 한해 true"를 쓴다. 전환 전 journey4 와 같음)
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

-- 4-3. O3 정의자 gym_admin_grant: 04 부여·회수(새 행은 유효, 회수는 유효에서만), 31 종류·01 부재 판정, 05 잠금(WITH CHECK false)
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
grant select (id, kind) on private.accounts to gym_admin_grant;
create policy accounts_admin_grant_select on private.accounts for select to gym_admin_grant using (true);
grant select (auth_user_id) on app.members to gym_admin_grant;
create policy members_admin_grant_select on app.members for select to gym_admin_grant using (true);

-- 4-4. 본인 조회 소유자 gym_member_read(06 "계정·검색·센터 목록": 05 기본 열, 본인 06 pending·표시 중 rejected,
--      본인 08 active, 본인 21 미읽음 판정 열)
grant select (id, auth_user_id) on app.members to gym_member_read;
create policy members_member_read_select on app.members for select to gym_member_read
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, name, address, phone, opening_hours, description) on app.centers to gym_member_read;
create policy centers_member_read_select on app.centers for select to gym_member_read
  using (exists (select 1 from app.members m where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
grant select (id, center_id, member_id, status, rejection_card_ended_at, created_at) on app.join_requests to gym_member_read;
create policy join_requests_member_read_select on app.join_requests for select to gym_member_read
  using (member_id in (select m.id from app.members m
                        where m.auth_user_id = (select ra.user_id from private.request_actor() ra))
         and (status = 'pending' or (status = 'rejected' and rejection_card_ended_at is null)));
grant select (center_id, member_id, status, sort_order) on app.center_members to gym_member_read;
create policy center_members_member_read_select on app.center_members for select to gym_member_read
  using (status = 'active' and member_id in (select m.id from app.members m
                                              where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
grant select (member_id, center_id, kind, read_at, created_at) on app.notifications to gym_member_read;
create policy notifications_member_read_select on app.notifications for select to gym_member_read
  using (member_id in (select m.id from app.members m
                        where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));

-- 4-5. 관리자 조회 소유자 gym_admin_read(X3: 해당 C 의 06 pending, 07 동의 여부 판정 열, pending 신청자의 01 프로필)
grant select (center_id, auth_user_id, revoked_at) on app.center_admins to gym_admin_read;
create policy center_admins_admin_read_select on app.center_admins for select to gym_admin_read
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, center_id, member_id, status, created_at) on app.join_requests to gym_admin_read;
create policy join_requests_admin_read_select on app.join_requests for select to gym_admin_read
  using (status = 'pending' and center_id in (select a.center_id from app.center_admins a
                                               where a.auth_user_id = (select ra.user_id from private.request_actor() ra)
                                                 and a.revoked_at is null));
grant select (request_id, center_id, subject_id) on app.center_consents to gym_admin_read;
create policy center_consents_admin_read_select on app.center_consents for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (id, name, birth_date, gender, phone) on app.members to gym_admin_read;
create policy members_admin_read_select on app.members for select to gym_admin_read
  using (id in (select j.member_id from app.join_requests j where j.status = 'pending'));

-- 4-6. 승인 검토 소유자 gym_link_read(35·X4: 해당 C 의 06 pending·approved, 신청자 01, 08·09·10)
grant select (center_id, auth_user_id, revoked_at) on app.center_admins to gym_link_read;
create policy center_admins_link_read_select on app.center_admins for select to gym_link_read
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, center_id, member_id, status, admin_id) on app.join_requests to gym_link_read;
create policy join_requests_link_read_select on app.join_requests for select to gym_link_read
  using (status in ('pending', 'approved')
         and center_id in (select a.center_id from app.center_admins a
                            where a.auth_user_id = (select ra.user_id from private.request_actor() ra)
                              and a.revoked_at is null));
grant select (id, name, birth_date, gender, phone) on app.members to gym_link_read;
create policy members_link_read_select on app.members for select to gym_link_read
  using (id in (select j.member_id from app.join_requests j where j.status = 'pending'));
grant select (id, center_id, member_id, status) on app.center_members to gym_link_read;
create policy center_members_link_read_select on app.center_members for select to gym_link_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (id, center_id, center_member_id, snapshot_no, name, phone, birth_date) on app.member_snapshots to gym_link_read;
create policy member_snapshots_link_read_select on app.member_snapshots for select to gym_link_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (center_id, request_id, center_member_id, admin_id) on app.membership_links to gym_link_read;
create policy membership_links_link_read_select on app.membership_links for select to gym_link_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));

-- 4-7. 승인 순서 소유자 gym_order_read(06 08 "승인 순서 전용 R 해당 N 의 전체 active 최대 순서만". N 은 함수 인자로 고정)
grant select (member_id, status, sort_order) on app.center_members to gym_order_read;
create policy center_members_order_read_select on app.center_members for select to gym_order_read
  using (status = 'active');

-- 4-8. 알림 생성 소유자 gym_notify(06 21 "생성 RI 수신자·사건 키", 06 "알림 생성 R 신청 결정·수신자"). 대상 센터는 같은
--      거래의 26 행이다. 26 은 다른 거래의 행이 보이지 않고 커밋 때 0건이라 26 자체의 정책은 true 다.
grant select (center_id) on private.pending_commands to gym_notify;
create policy pending_commands_notify_select on private.pending_commands for select to gym_notify using (true);
grant select (id, name) on app.centers to gym_notify;
create policy centers_notify_select on app.centers for select to gym_notify
  using (id in (select q.center_id from private.pending_commands q));
grant select (id, center_id, member_id, status) on app.join_requests to gym_notify;
create policy join_requests_notify_select on app.join_requests for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
grant select (id, member_id, event_key),
      insert (member_id, center_id, kind, event_key, title, body, registration_result) on app.notifications to gym_notify;
create policy notifications_notify_select on app.notifications for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
create policy notifications_notify_insert on app.notifications for insert to gym_notify
  with check (kind = 'registration' and center_id in (select q.center_id from private.pending_commands q));

-- 4-9. 표시 순서 소유자 gym_center_order(06 08 "회원은 active 표시 순서", 25 공통 RI): 본인 01 잠금, 본인 active 08 순서
grant select (id, auth_user_id), update (id) on app.members to gym_center_order;
create policy members_center_order_select on app.members for select to gym_center_order
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
create policy members_center_order_lock on app.members for update to gym_center_order
  using (auth_user_id = (select ra.user_id from private.request_actor() ra)) with check (false);
grant select (center_id, member_id, status, sort_order), update (sort_order) on app.center_members to gym_center_order;
create policy center_members_center_order_select on app.center_members for select to gym_center_order
  using (status = 'active' and member_id in (select m.id from app.members m
                                              where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
create policy center_members_center_order_update on app.center_members for update to gym_center_order
  using (status = 'active' and member_id in (select m.id from app.members m
                                              where m.auth_user_id = (select ra.user_id from private.request_actor() ra)))
  with check (status = 'active' and member_id in (select m.id from app.members m
                                                   where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_center_order;
create policy command_results_center_order_select on app.command_results for select to gym_center_order
  using (actor_kind = 'member' and operation = 'reorder_centers'
         and actor_id in (select m.id from app.members m
                           where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
create policy command_results_center_order_insert on app.command_results for insert to gym_center_order
  with check (actor_kind = 'member' and operation = 'reorder_centers'
              and actor_id in (select m.id from app.members m
                                where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));

-- 4-10. 접수 소유자 gym_command_accept(06 "검사와 26 추가만"). 새 행은 주체 계정·세션의 것만.
grant insert (id, received_at, center_id, actor_kind, actor_id, auth_user_id, session_id, operation, request_id, arguments)
   on private.pending_commands to gym_command_accept;
create policy pending_commands_accept_insert on private.pending_commands for insert to gym_command_accept
  with check (actor_kind in ('member', 'admin')
              and auth_user_id = (select ra.user_id from private.request_actor() ra)
              and session_id = (select ra.session_id from private.request_actor() ra));

-- 4-11. 실행 소유자 gym_command_exec(06 "업무 표의 실행 경로 권한"). 대상은 같은 거래의 26 행(센터·주체·인자)으로 좁힌다.
grant select (id, received_at, center_id, actor_kind, actor_id, auth_user_id, session_id, operation, request_id, arguments),
      delete on private.pending_commands to gym_command_exec;
create policy pending_commands_exec_select on private.pending_commands for select to gym_command_exec using (true);
create policy pending_commands_exec_delete on private.pending_commands for delete to gym_command_exec using (true);
-- 25: 이 거래의 주체 결과만 RI, 신청 삭제 때 같은 센터 신청을 가리키는 결과 참조만 비운다(04 25 처리).
--   UPDATE 의 새 행도 SELECT 정책을 통과해야 하므로(WHERE 가 열을 읽는 UPDATE) 참조를 비운 행이 보이도록 주체 본인의
--   결과(신청 결과)와 참조가 빈 거절 결과(관리자 reject_join 은 J 를 가리키고, J 삭제 때만 NULL 이 된다)를 함께 연다.
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      update (result_ref) on app.command_results to gym_command_exec;
create policy command_results_exec_select on app.command_results for select to gym_command_exec
  using ((actor_kind, actor_id) in (select q.actor_kind, q.actor_id from private.pending_commands q)
         or result_ref in (select j.id from app.join_requests j)
         or (operation = 'reject_join' and result_ref is null));
create policy command_results_exec_insert on app.command_results for insert to gym_command_exec
  with check ((actor_kind, actor_id, operation, request_id) in (select q.actor_kind, q.actor_id, q.operation, q.request_id
                                                                  from private.pending_commands q));
create policy command_results_exec_clear_ref on app.command_results for update to gym_command_exec
  using (result_ref in (select j.id from app.join_requests j)) with check (result_ref is null);
-- 02: 신청의 제공 약관 확인(check_terms)
grant select (id, kind, effective_at) on app.terms to gym_command_exec;
create policy terms_exec_select on app.terms for select to gym_command_exec using (kind = 'center_share');
-- 05: 대상 센터 잠금만(WITH CHECK false)
grant select (id), update (id) on app.centers to gym_command_exec;
create policy centers_exec_select on app.centers for select to gym_command_exec
  using (id in (select q.center_id from private.pending_commands q));
create policy centers_exec_lock on app.centers for update to gym_command_exec
  using (id in (select q.center_id from private.pending_commands q)) with check (false);
-- 01: 회원 동작은 주체 N, 관리자 동작은 인자 J 의 신청자만(잠금·검토용 프로필)
grant select (id, auth_user_id, name, phone, birth_date, gender), update (id) on app.members to gym_command_exec;
create policy members_exec_select on app.members for select to gym_command_exec
  using (id in (select q.actor_id from private.pending_commands q where q.actor_kind = 'member')
         or id in (select j.member_id from app.join_requests j join private.pending_commands q
                     on q.actor_kind = 'admin' and q.center_id = j.center_id
                    and j.id::text = q.arguments ->> 'join_request_id'));
create policy members_exec_lock on app.members for update to gym_command_exec
  using (id in (select q.actor_id from private.pending_commands q where q.actor_kind = 'member')
         or id in (select j.member_id from app.join_requests j join private.pending_commands q
                     on q.actor_kind = 'admin' and q.center_id = j.center_id
                    and j.id::text = q.arguments ->> 'join_request_id'))
  with check (false);
-- 06: 대상 센터의 신청. 새 신청은 request_join 주체의 pending 만, 결정은 approved·rejected 로만, 삭제는 pending·rejected 만
grant select (id, center_id, member_id, status, resolved_at, admin_id, rejection_card_ended_at),
      insert (center_id, member_id, status),
      update (status, admin_id, resolved_at, rejection_card_ended_at), delete on app.join_requests to gym_command_exec;
create policy join_requests_exec_select on app.join_requests for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy join_requests_exec_insert on app.join_requests for insert to gym_command_exec
  with check (status = 'pending'
              and (center_id, member_id) in (select q.center_id, q.actor_id from private.pending_commands q
                                              where q.operation = 'request_join'));
create policy join_requests_exec_update on app.join_requests for update to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q)
         and (status = 'pending' or (status = 'rejected' and rejection_card_ended_at is null)))
  with check (center_id in (select q.center_id from private.pending_commands q) and status in ('approved', 'rejected'));
create policy join_requests_exec_delete on app.join_requests for delete to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q) and status in ('pending', 'rejected'));
-- 07: 대상 센터의 동의 확인, 새 동의는 request_join 주체의 것만(06 삭제에 따른 연쇄 외 D 없음)
grant select (request_id, center_id, subject_id), insert (request_id, center_id, subject_id, term_id, accepted_at)
   on app.center_consents to gym_command_exec;
create policy center_consents_exec_select on app.center_consents for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy center_consents_exec_insert on app.center_consents for insert to gym_command_exec
  with check ((center_id, subject_id) in (select q.center_id, q.actor_id from private.pending_commands q
                                           where q.operation = 'request_join'));
-- 08: 대상 센터. 생성은 active, 재활성화는 disconnected·withdrawn → active 만
grant select (id, center_id, member_id, status),
      insert (center_id, member_id, status, approved_at, sort_order),
      update (member_id, status, approved_at, sort_order, disconnected_at, withdrawn_at) on app.center_members
   to gym_command_exec;
create policy center_members_exec_select on app.center_members for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
create policy center_members_exec_insert on app.center_members for insert to gym_command_exec
  with check (status = 'active' and center_id in (select q.center_id from private.pending_commands q));
create policy center_members_exec_relink on app.center_members for update to gym_command_exec
  using (status in ('disconnected', 'withdrawn') and center_id in (select q.center_id from private.pending_commands q))
  with check (status = 'active' and center_id in (select q.center_id from private.pending_commands q));
-- 09: 대상 센터 사본 읽기(검토). 10: 이 거래의 관리자 A 가 대상 센터에 쓰는 승인 이력만
grant select (id, center_id, center_member_id, snapshot_no, name, phone, birth_date) on app.member_snapshots
   to gym_command_exec;
create policy member_snapshots_exec_select on app.member_snapshots for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q));
grant insert (center_id, request_id, center_member_id, admin_id, mode, previous_snapshot_id, linked_at)
   on app.membership_links to gym_command_exec;
create policy membership_links_exec_insert on app.membership_links for insert to gym_command_exec
  with check ((center_id, admin_id) in (select q.center_id, q.actor_id from private.pending_commands q
                                         where q.actor_kind = 'admin' and q.operation = 'approve_join'));

-- 4-12. 가입 소유자 gym_signup(05 3장 "관리자 계정·관리 권한 부재"): 주체 계정의 04 매핑 존재만(회수 포함)
grant select (auth_user_id) on app.center_admins to gym_signup;
create policy center_admins_signup_select on app.center_admins for select to gym_signup
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));

-- 4-13. 탈퇴 소유자 gym_withdrawal(06 "탈퇴 센터 선별 R·정리 RD 본인 pending", 08 "탈퇴 RU 관련 M", 09 "탈퇴 RI 활성 종료")
grant select (name, phone, birth_date, gender) on app.members to gym_withdrawal;
grant select (id), update (id) on app.centers to gym_withdrawal;
create policy centers_withdrawal_select on app.centers for select to gym_withdrawal
  using (id in (select cm.center_id from app.center_members cm) or id in (select j.center_id from app.join_requests j));
create policy centers_withdrawal_lock on app.centers for update to gym_withdrawal
  using (id in (select cm.center_id from app.center_members cm) or id in (select j.center_id from app.join_requests j))
  with check (false);
grant select (id, center_id, member_id, status), delete on app.join_requests to gym_withdrawal;
create policy join_requests_withdrawal_select on app.join_requests for select to gym_withdrawal
  using (member_id in (select m.id from app.members m
                        where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
create policy join_requests_withdrawal_delete on app.join_requests for delete to gym_withdrawal
  using (status = 'pending' and member_id in (select m.id from app.members m
                                               where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
grant select (id, center_id, member_id, status),
      update (member_id, status, sort_order, withdrawn_at) on app.center_members to gym_withdrawal;
--   UPDATE 의 새 행(withdrawn·회원 NULL)도 SELECT 정책을 통과해야 해 종료된 회원 없는 행을 함께 연다(판정 열만, 프로필 없음).
create policy center_members_withdrawal_select on app.center_members for select to gym_withdrawal
  using (member_id in (select m.id from app.members m
                        where m.auth_user_id = (select ra.user_id from private.request_actor() ra))
         or (status = 'withdrawn' and member_id is null));
create policy center_members_withdrawal_update on app.center_members for update to gym_withdrawal
  using (member_id in (select m.id from app.members m
                        where m.auth_user_id = (select ra.user_id from private.request_actor() ra)))
  with check (status = 'withdrawn' and member_id is null);
grant select (center_member_id, snapshot_no),
      insert (center_id, center_member_id, name, phone, birth_date, gender, captured_at, reason, snapshot_no)
   on app.member_snapshots to gym_withdrawal;
create policy member_snapshots_withdrawal_select on app.member_snapshots for select to gym_withdrawal
  using (center_member_id in (select cm.id from app.center_members cm));
create policy member_snapshots_withdrawal_insert on app.member_snapshots for insert to gym_withdrawal
  with check (reason = 'withdrawal' and center_member_id in (select cm.id from app.center_members cm
                                                              where cm.status = 'active'));

-- 4-14. 기기 소유자 gym_device_write(이월 (b)): 기기 행보다 먼저 주체 세션 32 를 FOR KEY SHARE 로 잡는다. 잠금에 UPDATE
--      권한이 필요해 id 열만 주고 WITH CHECK false 로 실제 갱신은 막는다(V3 의 01 잠금용 정책과 같은 방식).
grant update (id) on private.auth_sessions to gym_device_write;
create policy auth_sessions_device_write_lock on private.auth_sessions for update to gym_device_write
  using (id = (select ra.session_id from private.request_actor() ra)
         and account_id = (select ra.user_id from private.request_actor() ra))
  with check (false);

-- 진입 함수 소유자가 private·core 에 함수를 만들 수 있도록 같은 거래 안에서 CREATE 를 임시로 준다(local-setup 작성 규칙).
grant create on schema private to gym_actor_check, gym_center_provision, gym_admin_grant, gym_member_read, gym_admin_read,
  gym_link_read, gym_order_read, gym_center_order, gym_command_entry, gym_command_accept, gym_command_exec,
  gym_signup, gym_withdrawal, gym_device_write;
grant create on schema core to gym_notify, gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 5. check_actor(소유 gym_actor_check, SECURITY DEFINER STABLE. 05 1장 1, 06 1장)
--    판정: 요청 주체 설정값(GA001) → 32 의 S·U·만료·대상(회원·등록은 member_app, 관리자는 admin_web. 아니면 GA001) →
--    31 계정 → [관리자] 계정 종류 admin(아니면 GA004) → C 필수(GA002) → 해당 C 의 유효 04(아니면 GA004)
--    [회원·등록] 계정 종류 member 이고 04 매핑이 없어야 함(관리자 전용은 GA004) → 01(없으면 GA008) →
--    [등록] C 필수(GA002) → 해당 C 의 active 08(아니면 GA004). 정보가 없거나 다른 소유자면 존재를 숨긴다.
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create function private.check_actor(p_now timestamptz, p_required text, p_center_id uuid,
    out account_id uuid, out session_id uuid, out member_id uuid, out admin_id uuid, out center_member_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  s record;
  v_kind text;
  v_member uuid;
  v_admin uuid;
  v_cm uuid;
begin
  if p_now is null or p_required is null or p_required not in ('member', 'registered', 'admin') then
    raise exception 'check_actor: 인자 오류' using errcode = 'GA002';
  end if;
  select * into a from private.request_actor();
  select x.id, x.account_id, x.audience, x.expires_at into s
    from private.auth_sessions x where x.id = a.session_id and x.account_id = a.user_id;
  if s.id is null or s.expires_at <= p_now
     or s.audience <> (case when p_required = 'admin' then 'admin_web' else 'member_app' end) then
    raise exception 'check_actor: 세션 없음' using errcode = 'GA001';
  end if;
  select k.kind into v_kind from private.accounts k where k.id = s.account_id;
  if v_kind is null then
    raise exception 'check_actor: 계정 없음' using errcode = 'GA001';
  end if;
  account_id := s.account_id;
  session_id := s.id;
  if p_required = 'admin' then
    if v_kind <> 'admin' then
      raise exception 'check_actor: 관리자 계정 아님' using errcode = 'GA004';
    end if;
    if p_center_id is null then
      raise exception 'check_actor: 센터 없음' using errcode = 'GA002';
    end if;
    select ad.id into v_admin from app.center_admins ad
     where ad.center_id = p_center_id and ad.auth_user_id = s.account_id and ad.revoked_at is null;
    if v_admin is null then
      raise exception 'check_actor: 해당 센터 권한 없음' using errcode = 'GA004';
    end if;
    admin_id := v_admin;
    return;
  end if;
  if v_kind <> 'member' or exists (select 1 from app.center_admins ad where ad.auth_user_id = s.account_id) then
    raise exception 'check_actor: 관리자 전용 계정' using errcode = 'GA004';
  end if;
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id;
  if v_member is null then
    raise exception 'check_actor: 가입 미완료' using errcode = 'GA008';
  end if;
  member_id := v_member;
  if p_required = 'registered' then
    if p_center_id is null then
      raise exception 'check_actor: 센터 없음' using errcode = 'GA002';
    end if;
    select cm.id into v_cm from app.center_members cm
     where cm.center_id = p_center_id and cm.member_id = v_member and cm.status = 'active';
    if v_cm is null then
      raise exception 'check_actor: 등록 없음' using errcode = 'GA004';
    end if;
    center_member_id := v_cm;
  end if;
end $$;
revoke all on function private.check_actor(timestamptz, text, uuid) from public;
grant execute on function private.check_actor(timestamptz, text, uuid)
  to gym_member_read, gym_admin_read, gym_link_read, gym_center_order, gym_command_accept, gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 6. O2 provision_center·edit_center(소유 gym_center_provision. 05 3장 제한된 운영 작업, 07 8장 O2)
--    각 호출은 독립 거래. 지정 C 를 잠그고 같은 상태는 그대로 반환, 같은 C 의 다른 값은 GA005(STATE_CHANGED).
--    NULL·공백 이름·설정 범위 위반(remind ≥ 1, 나머지 ≥ 0, open > book)·없는 수정 대상은 GA002(INVALID_INPUT).
-- -------------------------------------------------------------------------------------
set role gym_center_provision;
create function private.provision_center(p_center_id uuid, p_name text, p_address text, p_phone text,
    p_opening_hours text, p_description text, p_open_before_min integer, p_book_before_min integer,
    p_cancel_before_min integer, p_remind_before_min integer, p_wait_capacity integer)
  returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v record;
  w record;
  n integer;
begin
  if p_center_id is null or p_name is null or p_address is null or p_phone is null or p_opening_hours is null
     or p_description is null or p_open_before_min is null or p_book_before_min is null or p_cancel_before_min is null
     or p_remind_before_min is null or p_wait_capacity is null or pg_catalog.btrim(p_name) = '' then
    raise exception 'provision_center: 필수 값 누락·공백 이름' using errcode = 'GA002';
  end if;
  if p_remind_before_min < 1 or p_open_before_min < 0 or p_book_before_min < 0 or p_cancel_before_min < 0
     or p_wait_capacity < 0 or p_open_before_min <= p_book_before_min then
    raise exception 'provision_center: 설정 범위' using errcode = 'GA002';
  end if;
  insert into app.centers (id, name, address, phone, opening_hours, description)
  values (p_center_id, p_name, p_address, p_phone, p_opening_hours, p_description)
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    insert into app.center_settings (center_id, open_before_min, book_before_min, cancel_before_min, remind_before_min,
                                     wait_capacity)
    values (p_center_id, p_open_before_min, p_book_before_min, p_cancel_before_min, p_remind_before_min, p_wait_capacity);
    return p_center_id;
  end if;
  -- 이미 있는 C: 잠근 뒤 05·11 값을 대조한다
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
  raise exception 'provision_center: 같은 C 의 다른 값' using errcode = 'GA005';
end $$;

create function private.edit_center(p_center_id uuid, p_name text, p_address text, p_phone text,
    p_opening_hours text, p_description text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v record;
begin
  if p_center_id is null or p_name is null or p_address is null or p_phone is null or p_opening_hours is null
     or p_description is null or pg_catalog.btrim(p_name) = '' then
    raise exception 'edit_center: 필수 값 누락·공백 이름' using errcode = 'GA002';
  end if;
  select c.name, c.address, c.phone, c.opening_hours, c.description into v
    from app.centers c where c.id = p_center_id for no key update;
  if not found then
    raise exception 'edit_center: 없는 수정 대상' using errcode = 'GA002';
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
  private.edit_center(uuid, text, text, text, text, text) from public;
grant execute on function private.provision_center(uuid, text, text, text, text, text, integer, integer, integer, integer, integer),
  private.edit_center(uuid, text, text, text, text, text) to gym_op_center;
reset role;

-- -------------------------------------------------------------------------------------
-- 7. O3 grant_admin·revoke_admin(소유 gym_admin_grant. 05 3장 "부여는 U 잠금 → 31.kind=admin·01 부재 재검사 → 05 잠금 →
--    04 중복 검사 → 04 삽입, 회수는 U 잠금 → 05 잠금 → 04 검사", 07 8장 O3)
--    같은 A 의 재호출: 같은 (C,U) 의 유효 권한이면 그대로, 그 밖에는 GA005. 없는 계정·센터는 GA002, 관리자 계정이 아니거나
--    회원 계정(01 있음)·중복 유효 권한은 GA005. 회수는 유효 A 에만 revoked_at(이미 회수면 그대로).
-- -------------------------------------------------------------------------------------
set role gym_admin_grant;
create function private.grant_admin(p_center_id uuid, p_user_id uuid, p_admin_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 부여 시각(첫 동작)
  v record;
  v_kind text;
  v_constraint text;
begin
  if p_center_id is null or p_user_id is null or p_admin_id is null then
    raise exception 'grant_admin: 필수 값 누락' using errcode = 'GA002';
  end if;
  perform private.lock_account(p_user_id);
  select ad.center_id, ad.auth_user_id, ad.revoked_at into v from app.center_admins ad where ad.id = p_admin_id;
  if found then
    if v.center_id = p_center_id and v.auth_user_id is not distinct from p_user_id and v.revoked_at is null then
      return p_admin_id;
    end if;
    raise exception 'grant_admin: 같은 A 의 다른 값' using errcode = 'GA005';
  end if;
  select a.kind into v_kind from private.accounts a where a.id = p_user_id;
  if v_kind is null then
    raise exception 'grant_admin: 없는 계정' using errcode = 'GA002';
  elsif v_kind <> 'admin' then
    raise exception 'grant_admin: 관리자 계정 아님' using errcode = 'GA005';
  end if;
  if exists (select 1 from app.members m where m.auth_user_id = p_user_id) then
    raise exception 'grant_admin: 회원 계정' using errcode = 'GA005';
  end if;
  perform 1 from app.centers c where c.id = p_center_id for no key update;
  if not found then
    raise exception 'grant_admin: 없는 센터' using errcode = 'GA002';
  end if;
  if exists (select 1 from app.center_admins ad
              where ad.center_id = p_center_id and ad.auth_user_id = p_user_id and ad.revoked_at is null) then
    raise exception 'grant_admin: 같은 C·U 의 유효 권한이 있음' using errcode = 'GA005';
  end if;
  begin
    insert into app.center_admins (id, center_id, auth_user_id, granted_at) values (p_admin_id, p_center_id, p_user_id, t);
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    raise exception 'grant_admin: 중복(%)', v_constraint using errcode = 'GA005';
  end;
  return p_admin_id;
end $$;

create function private.revoke_admin(p_center_id uuid, p_admin_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 회수 시각(첫 동작)
  v record;
begin
  if p_center_id is null or p_admin_id is null then
    raise exception 'revoke_admin: 필수 값 누락' using errcode = 'GA002';
  end if;
  select ad.auth_user_id, ad.revoked_at into v from app.center_admins ad
   where ad.id = p_admin_id and ad.center_id = p_center_id;
  if not found then
    raise exception 'revoke_admin: 없는 대상' using errcode = 'GA002';
  end if;
  if v.revoked_at is not null then
    return p_admin_id;
  end if;
  perform private.lock_account(v.auth_user_id);
  perform 1 from app.centers c where c.id = p_center_id for no key update;
  update app.center_admins ad set revoked_at = greatest(t, ad.granted_at)
   where ad.id = p_admin_id and ad.center_id = p_center_id and ad.revoked_at is null;
  return p_admin_id;
end $$;
revoke all on function private.grant_admin(uuid, uuid, uuid), private.revoke_admin(uuid, uuid) from public;
grant execute on function private.grant_admin(uuid, uuid, uuid), private.revoke_admin(uuid, uuid) to gym_op_admin;
reset role;

-- -------------------------------------------------------------------------------------
-- 8. 회원 조회 05 search_centers·09 list_my_centers(소유 gym_member_read, SECURITY DEFINER STABLE. 05 4장, 07 4장)
--    한 조회 안에서 권한과 결과를 같은 스냅샷으로 계산한다. 미가입 GA008, 관리자 전용 GA004.
-- -------------------------------------------------------------------------------------
set role gym_member_read;
-- 05: 이름 부분 일치(대소문자 무시), 생략·공백 검색어는 전체. 정렬은 name 의 고정 정렬 규칙 COLLATE "C" 다음 C.
--     상태는 본인 08 active → 06 pending → 06 표시 중 rejected → none 순.
create function private.search_centers(p_now timestamptz, p_query text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_q text;
  v_data jsonb;
begin
  select * into a from private.check_actor(p_now, 'member', null);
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
  return v_data;
end $$;

-- 09: active(08 active, sort_order·C 순, 센터별 30일 미만 일반 미읽음), requests(06 pending·표시 중 rejected,
--     신청 최신순·J), global_unread(30일 미만 registration·disconnected 미읽음), today(판정 시각의 한국 날짜)
create function private.list_my_centers(p_now timestamptz) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'member', null);
  select pg_catalog.jsonb_build_object(
           'active', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'center_id', c.id, 'name', c.name, 'address', c.address, 'phone', c.phone,
                      'opening_hours', c.opening_hours, 'description', c.description,
                      'has_unread', exists (
                        select 1 from app.notifications n
                         where n.member_id = a.member_id and n.center_id = m.center_id and n.read_at is null
                           and n.created_at > p_now - interval '30 days'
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
              where n.member_id = a.member_id and n.read_at is null and n.created_at > p_now - interval '30 days'
                and n.kind in ('registration', 'disconnected')),
           'today', pg_catalog.to_char((p_now at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'))
    into v;
  return v;
end $$;
revoke all on function private.search_centers(timestamptz, text), private.list_my_centers(timestamptz) from public;
grant execute on function private.search_centers(timestamptz, text), private.list_my_centers(timestamptz) to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 9. 관리자 조회 X3 list_join_requests(소유 gym_admin_read, SECURITY DEFINER STABLE. 05 4장, 07 7장)
--    해당 C 의 06.pending 만 신청 시각·J 순으로 J·07 동의 여부·01 현재 프로필과 번호, (C,J,이름,생일,성별,번호)로 같은
--    시점에 계산한 불투명 profile_version(SHA-256 16진, core.link_review 와 같은 식). 타 센터·회수된 A 는 GA004.
-- -------------------------------------------------------------------------------------
set role gym_admin_read;
create function private.list_join_requests(p_now timestamptz, p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'admin', p_center_id);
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
  return v;
end $$;
revoke all on function private.list_join_requests(timestamptz, uuid) from public;
grant execute on function private.list_join_requests(timestamptz, uuid) to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 10. 승인 검토 35 list_link_candidates·X4 get_approved_link(소유 gym_link_read, SECURITY DEFINER STABLE. 05 5장, 07 7장)
--     35: 해당 C 의 pending J 만(아니면 GA004). X4: 해당 C 의 approved J 와 10 의 결정 관리자 일치 이력이 있을 때만 M.
-- -------------------------------------------------------------------------------------
set role gym_link_read;
create function private.list_link_candidates(p_now timestamptz, p_center_id uuid, p_join_request_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'admin', p_center_id);
  if p_join_request_id is null then
    raise exception 'list_link_candidates: J 없음' using errcode = 'GA002';
  end if;
  v := core.link_review(p_center_id, p_join_request_id);
  if v is null then
    raise exception 'list_link_candidates: 대기 중 신청 아님' using errcode = 'GA004';
  end if;
  return v;
end $$;

create function private.get_approved_link(p_now timestamptz, p_center_id uuid, p_join_request_id uuid) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v uuid;
begin
  select * into a from private.check_actor(p_now, 'admin', p_center_id);
  if p_join_request_id is null then
    raise exception 'get_approved_link: J 없음' using errcode = 'GA002';
  end if;
  select l.center_member_id into v
    from app.membership_links l join app.join_requests q
      on q.id = l.request_id and q.center_id = l.center_id and q.admin_id = l.admin_id
   where q.id = p_join_request_id and q.center_id = p_center_id and q.status = 'approved';
  if v is null then
    raise exception 'get_approved_link: 승인 이력 없음' using errcode = 'GA004';
  end if;
  return v;
end $$;
revoke all on function private.list_link_candidates(timestamptz, uuid, uuid),
  private.get_approved_link(timestamptz, uuid, uuid) from public;
grant execute on function private.list_link_candidates(timestamptz, uuid, uuid),
  private.get_approved_link(timestamptz, uuid, uuid) to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 11. 승인 순서 max_active_order(소유 gym_order_read, SECURITY DEFINER). 실행 경로의 08 정책은 대상 센터만 보므로
--     다른 센터를 포함한 N 의 active 최대 순서는 이 전용 함수로만 읽는다(06 08 "승인 순서 전용").
-- -------------------------------------------------------------------------------------
set role gym_order_read;
create function private.max_active_order(p_member_id uuid) returns integer
  language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.max(cm.sort_order), 0) from app.center_members cm
   where cm.member_id = p_member_id and cm.status = 'active'
$$;
revoke all on function private.max_active_order(uuid) from public;
grant execute on function private.max_active_order(uuid) to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 12. core.notify(소유 gym_notify, SECURITY DEFINER. 04 21, 05 7장 알림). 이번에는 registration(승인·거절)만 만든다.
--     사건 키 = kind:원인 id(registration 은 J. 신청마다 결정은 한 번이다). 같은 키가 있으면 기존 id. 원인(그 J 의 06 결정)을 대조하고
--     연결 예외 종류라 active 검사는 없다. 문구는 확정 문구(전환 전 journey6 I5: "등록 승인"/"{센터} 등록이 승인됐어요.",
--     "등록 거절"/"{센터} 등록이 거절됐어요.", 거절 사유는 쓰지 않음).
--     다음 단계 연결 지점: 01.push_enabled·22 가 켜진 유효 세션 기기마다 24 발송 대기(24 표를 만드는 단계), 나머지 종류.
-- -------------------------------------------------------------------------------------
set role gym_notify;
create function core.notify(p_center_id uuid, p_member_id uuid, p_kind text, p_source_id uuid,
                            p_registration_result text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_center_name text;
begin
  if p_center_id is null or p_member_id is null or p_source_id is null or p_kind is distinct from 'registration'
     or p_registration_result is null or p_registration_result not in ('approved', 'rejected') then
    raise exception 'notify: 이 단계에서 지원하지 않는 인자' using errcode = '22023';
  end if;
  v_key := p_kind || ':' || p_source_id::text;
  select n.id into v_id from app.notifications n where n.member_id = p_member_id and n.event_key = v_key;
  if found then
    return v_id;
  end if;
  select c.name into v_center_name from app.centers c where c.id = p_center_id;
  if v_center_name is null then
    raise exception 'notify: 발생 센터 없음' using errcode = '22023';
  end if;
  if not exists (select 1 from app.join_requests j where j.id = p_source_id and j.center_id = p_center_id
                                                  and j.member_id = p_member_id and j.status = p_registration_result) then
    raise exception 'notify: 등록 결과의 원인(06 결정)이 없음' using errcode = '22023';
  end if;
  insert into app.notifications (member_id, center_id, kind, event_key, title, body, registration_result)
  values (p_member_id, p_center_id, p_kind, v_key,
          case p_registration_result when 'approved' then '등록 승인' else '등록 거절' end,
          v_center_name || ' 등록이 ' || case p_registration_result when 'approved' then '승인' else '거절' end || '됐어요.',
          p_registration_result)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function core.notify(uuid, uuid, text, uuid, text) from public;
grant execute on function core.notify(uuid, uuid, text, uuid, text) to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 13. 10 reorder_centers(centerIds, R)(소유 gym_center_order, SECURITY DEFINER. 05 2장 직접 변경, 04 08 처리, 07 4장 10)
--     주체(회원) → 입력 검사(NULL·NULL 원소·중복 GA002) → 해시(순열 그대로) → 요청 키 → 기존 결과(같으면 그대로, 다르면 GA006) →
--     01 잠금(없으면 GA001, 탈퇴 경합) → 주체 재검사 → 현재 active 집합과 정확히 같은 순열인지(아니면 GA005) → 순서 반영 → 25.
--     01 잠금만으로 같은 회원의 승인(신청자 01 잠금)과 직렬화된다.
-- -------------------------------------------------------------------------------------
set role gym_center_order;
create function private.reorder_centers(p_now timestamptz, p_center_ids uuid[], p_request_id uuid) returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  a record;
  v_input jsonb;
  v_hash bytea;
  v_prev record;
  v_current uuid[];
  v_given uuid[];
begin
  select * into a from private.check_actor(p_now, 'member', null);
  if p_request_id is null or p_center_ids is null or pg_catalog.array_position(p_center_ids, null) is not null
     or (select pg_catalog.count(*) from pg_catalog.unnest(p_center_ids) x)
        <> (select pg_catalog.count(distinct x) from pg_catalog.unnest(p_center_ids) x) then
    raise exception 'reorder_centers: 입력 오류' using errcode = 'GA002';
  end if;
  v_input := pg_catalog.jsonb_build_object('center_ids',
               (select coalesce(pg_catalog.jsonb_agg(x::text order by o), '[]'::jsonb)
                  from pg_catalog.unnest(p_center_ids) with ordinality u(x, o)));
  v_hash := private.command_input_hash(v_input);
  perform private.lock_request_key('member', a.member_id, 'reorder_centers', p_request_id);
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result('member', a.member_id, 'reorder_centers', p_request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'reorder_centers: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    return;
  end if;
  perform 1 from app.members m where m.id = a.member_id for no key update;
  if not found then
    raise exception 'reorder_centers: 회원 없음' using errcode = 'GA001';
  end if;
  perform 1 from private.check_actor(p_now, 'member', null) x where x.member_id = a.member_id;
  if not found then
    raise exception 'reorder_centers: 주체 변경' using errcode = 'GA001';
  end if;
  select coalesce(pg_catalog.array_agg(cm.center_id order by cm.center_id), array[]::uuid[]) into v_current
    from app.center_members cm where cm.member_id = a.member_id and cm.status = 'active';
  select coalesce(pg_catalog.array_agg(x order by x), array[]::uuid[]) into v_given from pg_catalog.unnest(p_center_ids) x;
  if v_current <> v_given then
    raise exception 'reorder_centers: 현재 active 전체의 순열이 아님' using errcode = 'GA005';
  end if;
  update app.center_members cm set sort_order = u.o
    from pg_catalog.unnest(p_center_ids) with ordinality u(x, o)
   where cm.center_id = u.x and cm.member_id = a.member_id and cm.status = 'active'
     and cm.sort_order is distinct from u.o::integer;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values ('member', a.member_id, 'reorder_centers', p_request_id, v_hash, 'OK', null);
end $$;
revoke all on function private.reorder_centers(timestamptz, uuid[], uuid) from public;
grant execute on function private.reorder_centers(timestamptz, uuid[], uuid) to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 14. 실행 통로 업무 함수(core.*, 소유 gym_command_exec, SECURITY INVOKER — run_command 안에서만 실행된다)
--     공통 순서(05 2장 4): 대상 회원 01 → 센터 05 를 FOR NO KEY UPDATE 로 잡은 뒤 새 문장으로 주체·상태를 다시 읽는다.
--     다음 단계 연결 지점: 2장 6 의 t 기준 마감 대기 정리(17 표를 만드는 단계).
-- -------------------------------------------------------------------------------------
set role gym_command_exec;

-- 잠근 뒤 주체 재검사(05 2장 4 "세션·권한 재조회"). 회수·탈퇴·세션 삭제면 각각 GA004·GA001.
create function core.recheck_actor(p_now timestamptz, p_actor_kind text, p_actor_id uuid, p_center_id uuid) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  a record;
begin
  select * into a from private.check_actor(p_now, case p_actor_kind when 'admin' then 'admin' else 'member' end,
                                           p_center_id);
  if coalesce(a.member_id, a.admin_id) is distinct from p_actor_id then
    raise exception 'recheck_actor: 주체 변경' using errcode = 'GA001';
  end if;
end $$;

-- 대상 센터 잠금. 없는 센터는 존재를 숨겨 GA004.
create function core.lock_center(p_center_id uuid) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  perform 1 from app.centers c where c.id = p_center_id for no key update;
  if not found then
    raise exception 'lock_center: 없는 센터' using errcode = 'GA004';
  end if;
end $$;

-- 신청 삭제(04 06 처리, 25 "신청 삭제 때 result_ref 를 비우고 복원하지 않는다"). 07 은 FK 연쇄로 함께 지워진다.
create function core.erase_join(p_center_id uuid, p_join_request_id uuid) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  update app.command_results r set result_ref = null where r.result_ref = p_join_request_id;
  delete from app.join_requests j where j.id = p_join_request_id and j.center_id = p_center_id;
end $$;

-- 06 request_join(C, termId) → J(07 4장). 등록 중(08 active)·대기 중(06 pending)은 GA005, 현행 center_share 아니면 GA007.
--   새 신청 성공 때만 이전 표시 중 거절 카드를 종료하고(결정 이후 시각으로) 06·07 을 함께 만든다.
create function core.request_join(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_terms uuid[];
  v_j uuid;
begin
  perform 1 from app.members m where m.id = p_member_id for no key update;
  if not found then
    raise exception 'request_join: 회원 없음' using errcode = 'GA001';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'member', p_member_id, p_center_id);
  if exists (select 1 from app.center_members cm
              where cm.center_id = p_center_id and cm.member_id = p_member_id and cm.status = 'active')
     or exists (select 1 from app.join_requests j
                 where j.center_id = p_center_id and j.member_id = p_member_id and j.status = 'pending') then
    raise exception 'request_join: 이미 등록·신청 중' using errcode = 'GA005';
  end if;
  v_terms := core.check_terms(p_now, array['center_share'], array[(p_arguments ->> 'term_id')::uuid]);
  update app.join_requests j set rejection_card_ended_at = greatest(p_now, j.resolved_at)
   where j.center_id = p_center_id and j.member_id = p_member_id and j.status = 'rejected'
     and j.rejection_card_ended_at is null;
  insert into app.join_requests (center_id, member_id, status) values (p_center_id, p_member_id, 'pending')
  returning id into v_j;
  insert into app.center_consents (request_id, center_id, subject_id, term_id, accepted_at)
  values (v_j, p_center_id, p_member_id, v_terms[1], p_now);
  return v_j;
end $$;

-- 07 cancel_join(C,J) → OK. 본인 pending 만. 본인 것이 아니거나 없으면 GA004, 본인 것이지만 이미 결정됐으면 GA005.
-- 08 delete_rejected_join(C,J) → OK. 본인의 표시 중 rejected 만. 같은 판정.
create function core.remove_own_join(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb,
                                     p_target text)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_j uuid := (p_arguments ->> 'join_request_id')::uuid;
  r record;
begin
  perform 1 from app.members m where m.id = p_member_id for no key update;
  if not found then
    raise exception 'remove_own_join: 회원 없음' using errcode = 'GA001';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'member', p_member_id, p_center_id);
  select j.member_id, j.status, j.rejection_card_ended_at into r
    from app.join_requests j where j.id = v_j and j.center_id = p_center_id;
  if not found or r.member_id is distinct from p_member_id then
    raise exception 'remove_own_join: 본인 신청 아님' using errcode = 'GA004';
  end if;
  if (p_target = 'pending' and r.status <> 'pending')
     or (p_target = 'rejected' and (r.status <> 'rejected' or r.rejection_card_ended_at is not null)) then
    raise exception 'remove_own_join: 상태 변화' using errcode = 'GA005';
  end if;
  perform core.erase_join(p_center_id, v_j);
  return null;
end $$;

-- 관리자 결정의 공통 준비: 인자 J 의 pending 신청자 N 을 찾고 N 01 → C 05 를 잠근 뒤 주체·신청·동의를 다시 확인한다.
--   pending 이 아니거나(취소·결정 선착 포함) 없으면 GA005, 동의 불일치도 GA005. 신청자 N 을 돌려준다.
create function core.lock_pending_join(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_join_request_id uuid)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_n uuid;
begin
  select j.member_id into v_n from app.join_requests j
   where j.id = p_join_request_id and j.center_id = p_center_id and j.status = 'pending';
  if v_n is null then
    raise exception 'lock_pending_join: 대기 중 신청 아님' using errcode = 'GA005';
  end if;
  perform 1 from app.members m where m.id = v_n for no key update;
  if not found then
    raise exception 'lock_pending_join: 신청자 없음' using errcode = 'GA005';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'admin', p_admin_id, p_center_id);
  if not exists (select 1 from app.join_requests j
                  where j.id = p_join_request_id and j.center_id = p_center_id and j.status = 'pending'
                    and j.member_id = v_n)
     or not exists (select 1 from app.center_consents k
                     where k.center_id = p_center_id and k.request_id = p_join_request_id and k.subject_id = v_n) then
    raise exception 'lock_pending_join: 신청·동의 변화' using errcode = 'GA005';
  end if;
  return v_n;
end $$;

-- 36 approve_join(C,J,mode,review,M?,previousSnapshotId?,confirmed) → J(05 5절, 07 7장). 이미 active 면 GA005.
--   review 는 서버가 잠금 뒤 다시 계산한 값과 같아야 하고, new 는 reconnect 경로가 아닐 때만, reconnect·restore 는
--   현재 경로와 같고 후보 (M,사본) 쌍이 있어야 한다. 하나라도 다르면 GA005(선택을 다시 받는다).
--   06 approved → 08 생성 또는 재활성화(맨 뒤 순서, 종료 시각 초기화) → 10 → registration 알림을 한 번에 확정한다.
create function core.approve_join(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_j uuid := (p_arguments ->> 'join_request_id')::uuid;
  v_m uuid := (p_arguments ->> 'center_member_id')::uuid;
  v_s uuid := (p_arguments ->> 'previous_snapshot_id')::uuid;
  v_choice text := p_arguments ->> 'mode';
  v_n uuid;
  v jsonb;
  v_pos integer;
begin
  v_n := core.lock_pending_join(p_center_id, p_admin_id, p_now, v_j);
  if exists (select 1 from app.center_members cm
              where cm.center_id = p_center_id and cm.member_id = v_n and cm.status = 'active') then
    raise exception 'approve_join: 이미 등록됨' using errcode = 'GA005';
  end if;
  v := core.link_review(p_center_id, v_j);
  if v is null or v ->> 'review' is distinct from p_arguments ->> 'review'
     or (v_choice = 'new' and v ->> 'mode' = 'reconnect')
     or (v_choice <> 'new' and (v_choice <> v ->> 'mode' or not exists (
           select 1 from pg_catalog.jsonb_array_elements(v -> 'candidates') z
            where z ->> 'center_member_id' = v_m::text and z ->> 'previous_snapshot_id' = v_s::text))) then
    raise exception 'approve_join: 검토 이후 변화' using errcode = 'GA005';
  end if;
  v_pos := private.max_active_order(v_n) + 1;
  update app.join_requests j set status = 'approved', resolved_at = p_now, admin_id = p_admin_id
   where j.id = v_j and j.center_id = p_center_id and j.member_id = v_n and j.status = 'pending';
  if v_choice = 'new' then
    insert into app.center_members (center_id, member_id, status, approved_at, sort_order)
    values (p_center_id, v_n, 'active', p_now, v_pos)
    returning id into v_m;
  else
    update app.center_members cm
       set member_id = v_n, status = 'active', approved_at = p_now, sort_order = v_pos,
           disconnected_at = null, withdrawn_at = null
     where cm.id = v_m and cm.center_id = p_center_id
       and ((v_choice = 'reconnect' and cm.status = 'disconnected' and cm.member_id = v_n)
            or (v_choice = 'restore' and cm.status = 'withdrawn' and cm.member_id is null));
    if not found then
      raise exception 'approve_join: 연결 대상 변화' using errcode = 'GA005';
    end if;
  end if;
  insert into app.membership_links (center_id, request_id, center_member_id, admin_id, mode, previous_snapshot_id, linked_at)
  values (p_center_id, v_j, v_m, p_admin_id, v_choice, v_s, p_now);
  perform core.notify(p_center_id, v_n, 'registration', v_j, 'approved');
  return v_j;
end $$;

-- 37 reject_join(C,J) → J(07 7장). 동의 일치 pending 만(취소 선착은 GA005). 결정과 알림을 함께 쓰고 신청 프로필 접근은
--   pending 이 아니게 되어 바로 닫힌다(X3·35 의 정책은 pending 만).
create function core.reject_join(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_j uuid := (p_arguments ->> 'join_request_id')::uuid;
  v_n uuid;
begin
  v_n := core.lock_pending_join(p_center_id, p_admin_id, p_now, v_j);
  update app.join_requests j set status = 'rejected', resolved_at = p_now, admin_id = p_admin_id
   where j.id = v_j and j.center_id = p_center_id and j.member_id = v_n and j.status = 'pending';
  perform core.notify(p_center_id, v_n, 'registration', v_j, 'rejected');
  return v_j;
end $$;

revoke all on function core.recheck_actor(timestamptz, text, uuid, uuid), core.lock_center(uuid),
  core.erase_join(uuid, uuid), core.request_join(uuid, uuid, timestamptz, jsonb),
  core.remove_own_join(uuid, uuid, timestamptz, jsonb, text), core.lock_pending_join(uuid, uuid, timestamptz, uuid),
  core.approve_join(uuid, uuid, timestamptz, jsonb), core.reject_join(uuid, uuid, timestamptz, jsonb) from public;

-- -------------------------------------------------------------------------------------
-- 15. run_command(Q)(소유 gym_command_exec, SECURITY DEFINER. 05 2장 2~7, 06 내부 실행 목록)
--     handoff 값과 Q 대조 뒤 비움(다르면 42501) → 같은 거래의 26 행 → 주체 재검사 → 요청 키 잠금 → 기존 결과(같은 해시는
--     그대로·업무 재실행 없음, 다른 해시는 GA006) → 업무(core.*) → 25(OK, 대상 id. 삭제된 신청은 NULL) → 26 삭제.
--     해시 입력은 C 와 정규화 인자다(t·Q·세션 제외).
-- -------------------------------------------------------------------------------------
create function private.run_command(p_command_id uuid) returns uuid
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
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  return v_ref;
end $$;
revoke all on function private.run_command(uuid) from public;
grant execute on function private.run_command(uuid) to gym_command_entry;
reset role;

-- -------------------------------------------------------------------------------------
-- 16. accept_command(소유 gym_command_accept, SECURITY DEFINER. 05 2장 2 "세션과 주체, 센터 및 인자 형태를 확인하고 26 추가")
--     동작별 필요 역할: 회원 동작(request_join·cancel_join·delete_rejected_join)은 member, 관리자 동작(approve_join·
--     reject_join)은 해당 C 의 admin. 주체(GA001·GA004·GA008) → 인자 정규화(GA002) → 26(id=Q) 추가. 실행 권한은 없다.
-- -------------------------------------------------------------------------------------
set role gym_command_accept;
create function private.accept_command(p_now timestamptz, p_operation text, p_request_id uuid, p_center_id uuid,
                                       p_arguments jsonb)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_args jsonb;
  v_q uuid := pg_catalog.gen_random_uuid();
begin
  v_kind := case when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member'
                 when p_operation in ('approve_join', 'reject_join') then 'admin' end;
  if v_kind is null or p_now is null then
    raise exception 'accept_command: 동작 오류' using errcode = 'GA002';
  end if;
  select * into a from private.check_actor(p_now, v_kind, p_center_id);
  if p_request_id is null or p_center_id is null then
    raise exception 'accept_command: R·C 누락' using errcode = 'GA002';
  end if;
  v_args := private.command_arguments(p_operation, p_arguments);
  insert into private.pending_commands (id, received_at, center_id, actor_kind, actor_id, auth_user_id, session_id,
                                        operation, request_id, arguments)
  values (v_q, p_now, p_center_id, v_kind, coalesce(a.member_id, a.admin_id), a.account_id, a.session_id,
          p_operation, p_request_id, v_args);
  return v_q;
end $$;
revoke all on function private.accept_command(timestamptz, text, uuid, uuid, jsonb) from public;
grant execute on function private.accept_command(timestamptz, text, uuid, uuid, jsonb) to gym_command_entry;
reset role;

-- -------------------------------------------------------------------------------------
-- 17. call_command(소유 gym_command_entry, SECURITY DEFINER. 단순화 결정 9 조합 함수, 표 권한 없음)
--     접수(accept_command) → 거래 한정 handoff 값에 Q → run_command(Q). gym_app 은 이 함수만 부른다. 일시 실패(55P03·40P01·
--     40001)는 오류로 거래 전체가 롤백되고(26 행 포함) Spring 이 TEMPORARILY_UNAVAILABLE 로 바꾼다.
-- -------------------------------------------------------------------------------------
set role gym_command_entry;
create function private.call_command(p_now timestamptz, p_operation text, p_request_id uuid, p_center_id uuid,
                                     p_arguments jsonb)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_q uuid;
begin
  v_q := private.accept_command(p_now, p_operation, p_request_id, p_center_id, p_arguments);
  perform pg_catalog.set_config('gym.command_handoff', v_q::text, true);
  return private.run_command(v_q);
end $$;
revoke all on function private.call_command(timestamptz, text, uuid, uuid, jsonb) from public;
grant execute on function private.call_command(timestamptz, text, uuid, uuid, jsonb) to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 18. V3 함수 다시 정의(V3 는 main 에 병합되어 고치지 않는다. 같은 서명이라 CREATE OR REPLACE 로 소유자·EXECUTE 유지)
-- -------------------------------------------------------------------------------------

-- 18-1. 02 signup_status·03 complete_signup(소유 gym_signup): V3 의 "다음 단계 연결 지점" 04 관리 권한 확인을 더한다.
--   04 매핑(회수 포함)이 있는 계정은 관리자 전용으로 GA004. 순서와 나머지 판정은 V3 그대로다.
set role gym_signup;
create or replace function private.signup_status(p_now timestamptz) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  s record;
  v_kind text;
begin
  select * into s from private.actor_session(p_now);
  select a.kind into v_kind from private.accounts a where a.id = s.account_id;
  if v_kind is null then
    raise exception 'signup_status: 계정 없음' using errcode = 'GA001';
  elsif v_kind <> 'member' or exists (select 1 from app.center_admins ad where ad.auth_user_id = s.account_id) then
    raise exception 'signup_status: 관리자 전용 계정' using errcode = 'GA004';
  end if;
  return exists (select 1 from app.members m where m.auth_user_id = s.account_id);
end $$;

create or replace function private.complete_signup(
    p_name text, p_birth_date date, p_gender text, p_term_ids uuid[], p_request_id uuid,
    p_now timestamptz, p_otp_window_seconds integer)
  returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  a record;
  v_input jsonb;
  v_hash bytea;
  v_member uuid;
  v_prev record;
  v_terms uuid[];
  v_constraint text;
begin
  if p_request_id is null or p_now is null or p_otp_window_seconds is null or p_otp_window_seconds <= 0 then
    raise exception 'complete_signup: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  v_input := private.normalize_signup_input(p_name, p_birth_date, p_gender, p_term_ids);
  v_hash := private.command_input_hash(v_input);

  perform private.lock_account(s.account_id);
  select * into s from private.actor_session(p_now);
  select x.id, x.kind, x.phone, x.password_changed_at into a from private.accounts x where x.id = s.account_id;
  if a.id is null then
    raise exception 'complete_signup: 계정 없음' using errcode = 'GA001';
  end if;
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id;

  if v_member is not null then
    select rr.state, rr.result_code, rr.result_ref into v_prev
      from private.resolve_result('member', v_member, 'complete_signup', p_request_id, v_hash) rr;
    if found then
      if v_prev.state = 'CONFLICT' then
        raise exception 'complete_signup: 같은 요청 키의 다른 입력' using errcode = 'GA006';
      end if;
      return v_prev.result_ref;
    end if;
    insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
    values ('member', v_member, 'complete_signup', p_request_id, v_hash, 'OK', v_member);
    return v_member;
  end if;

  if not private.is_recent(s.otp_verified_at, p_otp_window_seconds, p_now) then
    raise exception 'complete_signup: 최근 인증번호 확인 없음' using errcode = 'GA003';
  end if;
  if a.phone is null or a.password_changed_at is null then
    raise exception 'complete_signup: 확인된 번호 또는 비밀번호 없음' using errcode = 'GA003';
  end if;
  if a.kind <> 'member' or exists (select 1 from app.center_admins ad where ad.auth_user_id = s.account_id) then
    raise exception 'complete_signup: 관리자 전용 계정' using errcode = 'GA004';
  end if;
  if ((v_input ->> 'birth_date')::date + interval '14 years')::date > (p_now at time zone 'Asia/Seoul')::date then
    raise exception 'complete_signup: 만 14세 미만' using errcode = 'GA002';
  end if;
  v_terms := core.check_terms(p_now, array['privacy', 'service'], p_term_ids);

  begin
    insert into app.members (auth_user_id, phone, name, birth_date, gender)
    values (s.account_id, a.phone, v_input ->> 'name', (v_input ->> 'birth_date')::date, v_input ->> 'gender')
    returning id into v_member;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint in ('members_phone_key', 'members_auth_user_id_key') then
      raise exception 'complete_signup: 번호 선점' using errcode = 'GA005';
    end if;
    raise;
  end;
  insert into app.term_acceptances (subject_id, term_id, accepted_at)
  select v_member, x, p_now from pg_catalog.unnest(v_terms) x;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values ('member', v_member, 'complete_signup', p_request_id, v_hash, 'OK', v_member);
  return v_member;
end $$;
reset role;

-- 18-2. 34 request_withdrawal(소유 gym_withdrawal): V3 의 "다음 단계 연결 지점" 06·08·09 정리를 같은 거래에 더한다
--   (05 5장 해제와 탈퇴, 04 관계와 삭제 순서 2·3). U 계정 잠금 → 세션 재조회·최근 비밀번호(5분) → 01 잠금(FOR UPDATE) →
--   본인 08·06 의 모든 C 를 UUID 순으로 잠금 → active 08 에만 09(withdrawal, 순번 = 해당 M 최대+1) → 본인 08 전부 withdrawn·
--   회원·순서 NULL(해제 시각 유지) → 본인 pending 06 삭제(07 연쇄. 대기 신청에는 다른 주체의 결과 참조가 없고 본인 25 는 아래에서
--   지운다) → 25 → 01(21·23 연쇄, 남은 06 은 회원 SET NULL) → 31. 회원 계정은 04 매핑이 없어(grant_admin 이 막음) 04 정리는 없다.
--   다음 단계 연결 지점: 17 예약·대기의 t 기준 일괄 정리(마감 전 확정 복구·대기 종료), 22·24 연쇄.
set role gym_withdrawal;
create or replace function private.request_withdrawal(p_now timestamptz, p_password_window_seconds integer)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_m record;
  v_deleted integer;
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
    from app.members m where m.auth_user_id = s.account_id for update;
  if v_m.id is null then
    raise exception 'request_withdrawal: 가입 미완료' using errcode = 'GA008';
  end if;
  perform 1 from app.centers c
   where c.id in (select cm.center_id from app.center_members cm where cm.member_id = v_m.id
                  union select j.center_id from app.join_requests j where j.member_id = v_m.id)
   order by c.id for no key update;
  insert into app.member_snapshots (center_id, center_member_id, name, phone, birth_date, gender, captured_at, reason,
                                    snapshot_no)
  select cm.center_id, cm.id, v_m.name, v_m.phone, v_m.birth_date, v_m.gender, p_now, 'withdrawal',
         coalesce((select pg_catalog.max(x.snapshot_no) from app.member_snapshots x where x.center_member_id = cm.id), 0) + 1
    from app.center_members cm where cm.member_id = v_m.id and cm.status = 'active';
  update app.center_members cm set status = 'withdrawn', member_id = null, sort_order = null, withdrawn_at = p_now
   where cm.member_id = v_m.id;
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

-- 18-3. 32 register_device(소유 gym_device_write): 이월 (b)(c).
--   (b) 01 잠금 바로 뒤 주체 세션 32 행을 FOR KEY SHARE 로 잡고 나서 23 행을 잠근다. V3 는 23 행을 잡은 뒤 23 삽입의 FK 검사로
--       32 KEY SHARE 를 기다릴 수 있어, 같은 세션을 지우는 거래(A4 다른 세션 삭제·갱신 토큰 재사용·로그아웃)가 32 를 잡은 채
--       연쇄 삭제로 같은 23 행을 기다리면 교착(40P01)이 됐다. 이제 32 → 23 순서가 모든 경로에서 같다.
--   (c) 01 잠금 대기 중 탈퇴가 01 을 지우고 커밋하면 V3 는 GA005(STATE_CHANGED)였다. 이제 세션부터 다시 확인해 세션이 없으면
--       GA001(SESSION_INVALID), 세션은 있는데 회원만 다르면 GA005 다.
set role gym_device_write;
create or replace function private.register_device(
    p_token text, p_platform text, p_reset boolean, p_request_id uuid, p_now timestamptz)
  returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_member uuid;
  v_input jsonb;
  v_hash bytea;
  v_prev record;
  v_keep uuid;
  v_new uuid;
begin
  if p_token is null or pg_catalog.length(pg_catalog.btrim(p_token)) = 0 or pg_catalog.length(p_token) > 4096
     or p_platform is null or p_platform not in ('ios', 'android') or p_reset is null or p_request_id is null
     or p_now is null then
    raise exception 'register_device: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id;
  if v_member is null then
    raise exception 'register_device: 가입 미완료' using errcode = 'GA008';
  end if;
  v_input := pg_catalog.jsonb_build_object('token', p_token, 'platform', p_platform, 'reset', p_reset);
  v_hash := private.command_input_hash(v_input || pg_catalog.jsonb_build_object('session_id', s.session_id));

  perform private.lock_request_key('member', v_member, 'register_device', p_request_id);
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result('member', v_member, 'register_device', p_request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'register_device: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    return v_prev.result_ref;
  end if;

  perform 1 from app.members m where m.id = v_member and m.auth_user_id = s.account_id for no key update;
  if not found then
    -- (c) 탈퇴 경합: 세션이 없으면 actor_session 이 GA001 을 낸다
    perform private.actor_session(p_now);
    raise exception 'register_device: 회원 변경' using errcode = 'GA005';
  end if;
  -- (b) 23 보다 먼저 32 를 잡는다
  perform 1 from private.auth_sessions x where x.id = s.session_id and x.account_id = s.account_id for key share;
  if not found then
    raise exception 'register_device: 세션 없음' using errcode = 'GA001';
  end if;
  select * into s from private.actor_session(p_now);

  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('push_token'),
            private.hash_lock_key(pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))));
  perform 1 from app.push_devices d
   where (d.member_id = v_member and d.session_id = s.session_id) or d.token = p_token
   order by d.id for update;

  begin
    select d.id into v_keep from app.push_devices d
     where d.member_id = v_member and d.session_id = s.session_id and d.token = p_token and not p_reset;
    if v_keep is not null then
      update app.push_devices d
         set platform = p_platform,
             registered_at = greatest(p_now, d.registered_at + interval '1 microsecond')
       where d.id = v_keep;
      v_new := v_keep;
    else
      delete from app.push_devices d where (d.member_id = v_member and d.session_id = s.session_id) or d.token = p_token;
      insert into app.push_devices (member_id, session_id, token, platform, registered_at)
      values (v_member, s.session_id, p_token, p_platform, p_now)
      returning id into v_new;
    end if;
    insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
    values ('member', v_member, 'register_device', p_request_id, v_hash, 'OK', v_new);
  exception when foreign_key_violation then
    raise exception 'register_device: 세션 없음' using errcode = 'GA001';
  end;
  return v_new;
end $$;
reset role;

-- private·core CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_actor_check, gym_center_provision, gym_admin_grant, gym_member_read,
  gym_admin_read, gym_link_read, gym_order_read, gym_center_order, gym_command_entry, gym_command_accept, gym_command_exec,
  gym_signup, gym_withdrawal, gym_device_write;
revoke create on schema core from gym_notify, gym_command_exec;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_signup, gym_withdrawal, gym_device_write, gym_actor_check, gym_center_provision, '
                 'gym_admin_grant, gym_member_read, gym_admin_read, gym_link_read, gym_order_read, gym_notify, '
                 'gym_center_order, gym_command_entry, gym_command_accept, gym_command_exec to %I '
                 'with inherit false, set false', current_user);
end $$;
