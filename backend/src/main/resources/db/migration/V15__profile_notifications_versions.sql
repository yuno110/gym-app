-- 첫 흐름 04·28·X1 (07 2·3·6절), X8에 04 추가. J2의 버전 관리·프로필과 J8의 알림함을 자체 세션으로 이관한다.
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_member_write','gym_inbox_read','gym_release_publish','gym_op_release'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 %의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
  execute format('grant gym_deploy, gym_actor_check, gym_result_read, gym_member_write, gym_inbox_read, '
                 'gym_release_publish to %I with inherit false, set true', current_user);
end $$;

set role gym_member_write; alter default privileges revoke execute on functions from public; reset role;
set role gym_inbox_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_release_publish; alter default privileges revoke execute on functions from public; reset role;

set role gym_deploy;
grant usage on schema private to gym_member_write, gym_inbox_read, gym_release_publish, gym_op_release;
grant create on schema private to gym_member_write, gym_inbox_read, gym_release_publish, gym_result_read;
grant usage on schema app to gym_member_write, gym_inbox_read;
grant usage on schema api to gym_release_publish;
grant execute on function private.request_actor() to gym_member_write;
grant execute on function private.lock_namespace(text), private.request_lock_key(text, uuid, text, uuid),
  private.lock_request_key(text, uuid, text, uuid), private.command_input_hash(jsonb),
  private.resolve_result(text, uuid, text, uuid, bytea) to gym_member_write;

-- 04. 01의 본인 세 열만 변경한다. 25는 회원 본인의 update_profile 성공만 쓴다.
grant select (id, auth_user_id) on app.members to gym_member_write;
grant update (name, birth_date, gender) on app.members to gym_member_write;
create policy members_profile_read on app.members for select to gym_member_write
  using (auth_user_id = (select a.user_id from private.request_actor() a));
create policy members_profile_update on app.members for update to gym_member_write
  using (auth_user_id = (select a.user_id from private.request_actor() a))
  with check (auth_user_id = (select a.user_id from private.request_actor() a));
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  on app.command_results to gym_member_write;
create policy command_results_profile_read on app.command_results for select to gym_member_write
  using (actor_kind = 'member' and operation = 'update_profile' and actor_id in (select m.id from app.members m));
create policy command_results_profile_insert on app.command_results for insert to gym_member_write
  with check (actor_kind = 'member' and operation = 'update_profile' and actor_id in (select m.id from app.members m)
              and result_code = 'OK' and result_ref = actor_id);

-- 04와 X8이 똑같은 이름·날짜·성별만 해시한다. 나이는 실행 시 판정하므로 생일 전 거절의 X8은 UNKNOWN이다.
create function private.profile_input(p_input jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path = '' as $$
declare
  v_date date;
  -- ProfileInput의 Java 공백과 Unicode White_Space를 DB 로캘에 관계없이 같은 문자 집합으로 제거한다.
  spaces constant text := U&'\0009\000A\000B\000C\000D\001C\001D\001E\001F\0020\0085\00A0\1680'
                       || U&'\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000';
begin
  if p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object'
     or p_input - array['name','birth_date','gender'] <> '{}'::jsonb
     or pg_catalog.jsonb_typeof(p_input -> 'name') is distinct from 'string'
     or pg_catalog.jsonb_typeof(p_input -> 'birth_date') is distinct from 'string'
     or pg_catalog.jsonb_typeof(p_input -> 'gender') is distinct from 'string'
     or p_input ->> 'birth_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'profile_input: 형식 오류' using errcode = 'GA002';
  end if;
  begin
    v_date := (p_input ->> 'birth_date')::date;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'profile_input: 생년월일 오류' using errcode = 'GA002';
  end;
  return private.normalize_signup_input(pg_catalog.btrim(p_input ->> 'name', spaces), v_date,
                                        p_input ->> 'gender', array[]::uuid[]) - 'term_ids';
end $$;
revoke all on function private.profile_input(jsonb) from public;
grant execute on function private.profile_input(jsonb), private.normalize_signup_input(text, date, text, uuid[])
  to gym_member_write, gym_result_read;

-- 28. RLS가 01·08을 직접 읽지 않고 검사 전용 정의자에게 유효한 세션·본인·등록을 확인한다.
-- 전역 예외만 p_center_id가 null이다. 함수 밖에서 역할로 직접 읽으면 DB 문장 시각을 적용한다.
create function private.can_read_notification(p_member_id uuid, p_center_id uuid, p_created_at timestamptz)
  returns boolean language plpgsql stable security invoker set search_path = '' as $$
declare
  t timestamptz;
begin
  -- SET ROLE로 직접 읽을 때는 세션 설정으로 기간이나 만료 검사를 되돌릴 수 없다.
  -- 이 역할로 실행되는 정의자는 list_notifications뿐이며 진입 시마다 t를 덮어쓴다.
  if current_user = session_user or current_user = pg_catalog.current_setting('role') then
    t := pg_catalog.statement_timestamp();
  else
    t := nullif(pg_catalog.current_setting('gym.inbox_at', true), '')::timestamptz;
  end if;
  if t is null or not pg_catalog.isfinite(t) or p_created_at <= t - interval '30 days' then
    return false;
  end if;
  return (select a.member_id = p_member_id from private.check_actor(t,
            case when p_center_id is null then 'member' else 'registered' end, p_center_id) a);
exception when sqlstate 'GA001' or sqlstate 'GA004' or sqlstate 'GA008' then
  return false;
end $$;
revoke all on function private.can_read_notification(uuid, uuid, timestamptz) from public;
grant execute on function private.can_read_notification(uuid, uuid, timestamptz) to gym_inbox_read;
grant select (id, member_id, center_id, kind, title, body, registration_result, class_id, class_date,
              pass_id, announcement_id, created_at, read_at) on app.notifications to gym_inbox_read;
create policy notifications_inbox_read on app.notifications for select to gym_inbox_read
  using (private.can_read_notification(member_id,
           case when kind in ('registration','disconnected') then null else center_id end, created_at));

-- X1. 공통 시각은 공개하지 않는다. 운영자가 O4로 게시하기 전까지 행 없음(HTTP 503).
create table api.app_versions (
  platform text primary key check (platform in ('ios','android')),
  minimum_build integer not null,
  latest_build integer not null,
  store_url text not null check (store_url ~ '\S'),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  check (0 <= minimum_build and minimum_build <= latest_build)
);
create trigger app_versions_set_row_timestamps before insert or update on api.app_versions
  for each row execute function private.set_row_timestamps();
alter table api.app_versions enable row level security;
alter table api.app_versions force row level security;
revoke all on api.app_versions from public;
grant select (platform, minimum_build, latest_build, store_url) on api.app_versions to gym_app, gym_release_publish;
create policy app_versions_public_select on api.app_versions for select to gym_app using (platform in ('ios','android'));
grant insert (platform, minimum_build, latest_build, store_url), update (minimum_build, latest_build, store_url)
  on api.app_versions to gym_release_publish;
create policy app_versions_release_select on api.app_versions for select to gym_release_publish using (true);
create policy app_versions_release_insert on api.app_versions for insert to gym_release_publish with check (true);
create policy app_versions_release_update on api.app_versions for update to gym_release_publish using (true) with check (true);
reset role;

set role gym_actor_check;
grant execute on function private.check_actor(timestamptz, text, uuid) to gym_member_write, gym_inbox_read;
reset role;

set role gym_release_publish;
create function private.release_version(p_platform text, p_minimum_build integer, p_latest_build integer, p_store_url text)
  returns text language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v record;
begin
  if p_platform is null or p_platform not in ('ios','android') or p_minimum_build is null or p_latest_build is null
     or p_minimum_build < 0 or p_minimum_build > p_latest_build or p_store_url is null or p_store_url !~ '\S' then
    raise exception 'release_version: 입력 오류' using errcode = 'GA002';
  end if;
  insert into api.app_versions (platform, minimum_build, latest_build, store_url)
    values (p_platform, p_minimum_build, p_latest_build, p_store_url) on conflict (platform) do nothing;
  if not found then
    select minimum_build, latest_build, store_url into strict v
      from api.app_versions where platform = p_platform for update;
    if v.latest_build > p_latest_build then
      raise exception 'release_version: 최신 빌드 역행' using errcode = 'GA005';
    end if;
    if (v.minimum_build, v.latest_build, v.store_url) is distinct from (p_minimum_build, p_latest_build, p_store_url) then
      update api.app_versions set minimum_build = p_minimum_build, latest_build = p_latest_build, store_url = p_store_url
        where platform = p_platform;
    end if;
  end if;
  return p_platform;
end $$;
revoke all on function private.release_version(text, integer, integer, text) from public;
grant execute on function private.release_version(text, integer, integer, text) to gym_op_release;
reset role;

set role gym_inbox_read;
create function private.list_notifications(p_now timestamptz, p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
  previous_at text := pg_catalog.current_setting('gym.inbox_at', true);
begin
  select * into a from private.check_actor(p_now, case when p_center_id is null then 'member' else 'registered' end,
                                         p_center_id);
  -- RLS도 같은 주입 시각으로 판정한다. 호출자가 설정한 값은 쓰지 않으며 집계 후 복원한다.
  perform pg_catalog.set_config('gym.inbox_at', p_now::text, true);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'notification_id', n.id, 'center_id', n.center_id, 'kind', n.kind, 'title', n.title, 'body', n.body,
           'registration_result', n.registration_result, 'class_id', n.class_id, 'class_date', n.class_date,
           'pass_id', n.pass_id, 'announcement_id', n.announcement_id,
           'created_at', pg_catalog.to_char(n.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
           'read_at', pg_catalog.to_char(n.read_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
           order by n.created_at desc, n.id), '[]'::jsonb) into v
    from app.notifications n
   where n.member_id = a.member_id and n.created_at > p_now - interval '30 days'
     and (n.kind in ('registration','disconnected') or n.center_id = p_center_id);
  perform pg_catalog.set_config('gym.inbox_at', previous_at, true);
  return v;
end $$;
revoke all on function private.list_notifications(timestamptz, uuid) from public;
grant execute on function private.list_notifications(timestamptz, uuid) to gym_app;
reset role;

set role gym_member_write;
create function private.update_profile(p_now timestamptz, p_input jsonb, p_request_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  a record;
  v_input jsonb;
  v_hash bytea;
  v_prev record;
begin
  select * into a from private.check_actor(p_now, 'member', null);
  v_input := private.profile_input(p_input);
  if p_request_id is null or ((v_input ->> 'birth_date')::date + interval '14 years')::date
      > (p_now at time zone 'Asia/Seoul')::date then
    raise exception 'update_profile: 요청 키·나이 오류' using errcode = 'GA002';
  end if;
  v_hash := private.command_input_hash(v_input);
  perform private.lock_request_key('member', a.member_id, 'update_profile', p_request_id);
  perform 1 from app.members m where m.id = a.member_id for no key update;
  perform 1 from private.check_actor(p_now, 'member', null) x where x.member_id = a.member_id;
  if not found then
    raise exception 'update_profile: 주체 변경' using errcode = 'GA001';
  end if;
  select * into v_prev from private.resolve_result('member', a.member_id, 'update_profile', p_request_id, v_hash);
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'update_profile: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    return v_prev.result_ref;
  end if;
  update app.members set name = v_input ->> 'name', birth_date = (v_input ->> 'birth_date')::date,
                         gender = v_input ->> 'gender'
    where id = a.member_id;
  if not found then
    raise exception 'update_profile: 회원 없음' using errcode = 'GA001';
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
    values ('member', a.member_id, 'update_profile', p_request_id, v_hash, 'OK', a.member_id);
  return a.member_id;
end $$;
revoke all on function private.update_profile(timestamptz, jsonb, uuid) from public;
grant execute on function private.update_profile(timestamptz, jsonb, uuid) to gym_app;
reset role;

-- X8. V11의 동작과 권한을 유지하고 회원 전역 update_profile만 추가한다.
set role gym_result_read;
create or replace function private.get_command_result(p_now timestamptz, p_actor_kind text, p_operation text, p_request_id uuid,
                                           p_center_id uuid, p_input jsonb) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_actor uuid;
  v_center uuid := p_center_id;
  v_args jsonb;
  v_hash bytea;
  v_prev record;
  v_given text[];
  v_ids jsonb;
  v_key text;
begin
  if p_now is null or p_request_id is null or p_operation is null or p_actor_kind is null
     or p_actor_kind not in ('member', 'admin') or p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object' then
    raise exception 'get_command_result: 입력 오류' using errcode = 'GA002';
  end if;
  v_kind := case
    when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member_center'
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'create_hold', 'cancel_hold',
                         'end_hold') then 'registered'
    when p_operation = 'disconnect_center' then 'disconnect'
    when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass',
                         'admin_disconnect', 'revoke_pass', 'change_pass_end', 'adjust_uses', 'admin_cancel_hold',
                         'admin_book', 'admin_cancel_booking', 'admin_cancel_wait') then 'admin'
    when p_operation = 'update_profile' then 'profile'
    when p_operation = 'reorder_centers' then 'reorder'
    when p_operation = 'register_device' then 'device' end;
  if v_kind is null then
    -- 03 complete_signup·34 request_withdrawal·알 수 없는 동작(07 2장 3)
    raise exception 'get_command_result: X8 대상 아닌 동작' using errcode = 'GA002';
  end if;
  if (v_kind = 'admin') <> (p_actor_kind = 'admin') then
    raise exception 'get_command_result: 주체 종류 불일치' using errcode = 'GA004';
  end if;

  if v_kind = 'admin' then
    -- 관리자 동작: 그 C 의 현재 유효 A(C 가 없으면 GA002). 키의 주체 id 는 현재 A 다.
    select * into a from private.check_actor(p_now, 'admin', p_center_id);
    v_actor := a.admin_id;
    v_args := private.command_arguments(p_operation, p_input);
    v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', p_center_id::text) || v_args);
  else
    select * into a from private.check_actor(p_now, 'member', null);
    v_actor := a.member_id;
    if v_kind in ('member_center', 'disconnect') then
      if p_center_id is null then
        raise exception 'get_command_result: C 누락' using errcode = 'GA002';
      end if;
      v_args := private.command_arguments(p_operation, p_input);
      v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', p_center_id::text) || v_args);
    elsif v_kind = 'registered' then
      -- 19~25: 원 호출처럼 C 없이 L·B·P·H 의 센터를 찾고 그 센터의 현재 active 등록을 요구한다(사용자 결정 2026-12-21).
      --   command_center 는 주체 본인 active M 의 17·14·16 만 보므로 다른 회원의 B·P·H 와 없는 대상은 모두 GA004 다.
      if p_center_id is not null then
        raise exception 'get_command_result: 19~25 는 C 를 보내지 않음' using errcode = 'GA002';
      end if;
      v_args := private.command_arguments(p_operation, p_input);
      if p_operation in ('book_class', 'join_waitlist') then
        v_center := private.visible_class_center((v_args ->> 'class_id')::uuid);
      else
        v_center := private.command_center(p_operation, v_args);
      end if;
      if v_center is null then
        raise exception 'get_command_result: 대상 없음' using errcode = 'GA004';
      end if;
      perform 1 from private.check_actor(p_now, 'registered', v_center);
      v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', v_center::text) || v_args);
    else
      if p_center_id is not null then
        raise exception 'get_command_result: 전역 동작은 C 가 null' using errcode = 'GA002';
      end if;
      select coalesce(pg_catalog.array_agg(k order by k collate "C"), array[]::text[]) into v_given
        from pg_catalog.jsonb_object_keys(p_input) k;
      if v_kind = 'profile' then
        v_hash := private.command_input_hash(private.profile_input(p_input));
      elsif v_kind = 'reorder' then
        -- 10: {center_ids: 순열 그대로}(V4 reorder_centers 와 같은 해시). NULL·중복·형식 오류는 GA002.
        if v_given <> array['center_ids'] or pg_catalog.jsonb_typeof(p_input -> 'center_ids') <> 'array'
           or exists (select 1 from pg_catalog.jsonb_array_elements(p_input -> 'center_ids') e
                       where pg_catalog.jsonb_typeof(e) <> 'string') then
          raise exception 'get_command_result: 10 입력' using errcode = 'GA002';
        end if;
        begin
          select coalesce(pg_catalog.jsonb_agg(((e #>> '{}')::uuid)::text order by o), '[]'::jsonb) into v_ids
            from pg_catalog.jsonb_array_elements(p_input -> 'center_ids') with ordinality u(e, o);
        exception when invalid_text_representation then
          raise exception 'get_command_result: 10 UUID' using errcode = 'GA002';
        end;
        if (select pg_catalog.count(*) <> pg_catalog.count(distinct x) from pg_catalog.jsonb_array_elements_text(v_ids) x)
        then
          raise exception 'get_command_result: 10 중복' using errcode = 'GA002';
        end if;
        v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_ids', v_ids));
      else
        -- 32: {token,platform,reset} || {session_id: 검증한 현재 S}(V3 register_device 와 같은 해시, 07 2장 1)
        if v_given <> array['platform', 'reset', 'token'] or pg_catalog.jsonb_typeof(p_input -> 'token') <> 'string'
           or pg_catalog.jsonb_typeof(p_input -> 'platform') <> 'string'
           or pg_catalog.jsonb_typeof(p_input -> 'reset') <> 'boolean'
           or pg_catalog.length(pg_catalog.btrim(p_input ->> 'token')) = 0
           or pg_catalog.length(p_input ->> 'token') > 4096 or (p_input ->> 'platform') not in ('ios', 'android') then
          raise exception 'get_command_result: 32 입력' using errcode = 'GA002';
        end if;
        v_hash := private.command_input_hash(pg_catalog.jsonb_build_object(
                    'token', p_input ->> 'token', 'platform', p_input ->> 'platform',
                    'reset', (p_input -> 'reset')::text::boolean)
                  || pg_catalog.jsonb_build_object('session_id', a.session_id));
      end if;
    end if;
  end if;

  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(p_actor_kind, v_actor, p_operation, p_request_id, v_hash) rr;
  if not found then
    if v_kind = 'disconnect' then
      -- 12: 결과가 없을 때만 현재 등록을 요구한다(성공 뒤에는 등록이 없어도 위에서 DONE)
      perform 1 from private.check_actor(p_now, 'registered', p_center_id);
    end if;
    return pg_catalog.jsonb_build_object('state', 'UNKNOWN');
  end if;
  if v_prev.state = 'CONFLICT' then
    raise exception 'get_command_result: 같은 요청 키의 다른 입력' using errcode = 'GA006';
  end if;
  -- 원 호출의 성공 data(07 각 행의 결과 참조 이름). 참조가 제거된 성공은 {}(07 2장 3).
  v_key := case
    when p_operation in ('request_join', 'approve_join', 'reject_join') then 'join_request_id'
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'admin_book',
                         'admin_cancel_booking', 'admin_cancel_wait') then 'booking_id'
    when p_operation in ('create_hold', 'cancel_hold', 'end_hold', 'admin_cancel_hold') then 'hold_id'
    when p_operation = 'create_class_type' then 'class_type_id'
    when p_operation = 'create_class' then 'class_id'
    when p_operation in ('issue_pass', 'revoke_pass', 'change_pass_end', 'adjust_uses') then 'pass_id'
    when p_operation = 'admin_disconnect' then 'center_member_id'
    when p_operation = 'update_profile' then 'member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_member_write, gym_inbox_read, gym_release_publish, gym_result_read;
reset role;

do $$
begin
  execute format('grant gym_deploy, gym_actor_check, gym_result_read, gym_member_write, gym_inbox_read, '
                 'gym_release_publish to %I with inherit false, set false', current_user);
end $$;
