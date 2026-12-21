-- S3·S5. 센터 실행 통로 밖에서 각 정리와 미완료 계정별 독립 거래. 05 9장, 04 21·23·25·31~35.
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 역할을 만들 수 있는 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- 06 배포 기준. 기존 gym_app 로그인과 작업 전용 NOLOGIN 소유자를 구분한다.
do $$
declare
  r text;
begin
  foreach r in array array['gym_auth_prune', 'gym_notification_prune', 'gym_result_prune', 'gym_incomplete_cleanup'] loop
    if not exists (select 1 from pg_catalog.pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif exists (select 1 from pg_catalog.pg_roles where rolname = r and
                   (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication)) then
      raise exception '기존 작업 역할 % 속성 오류', r;
    end if;
  end loop;
end $$;

do $$
begin
  execute format('grant gym_deploy, gym_device_write, gym_auth_prune, gym_notification_prune, gym_result_prune, gym_incomplete_cleanup to %I with inherit false, set true', current_user);
end $$;

set role gym_auth_prune; alter default privileges revoke execute on functions from public; reset role;
set role gym_notification_prune; alter default privileges revoke execute on functions from public; reset role;
set role gym_result_prune; alter default privileges revoke execute on functions from public; reset role;
set role gym_incomplete_cleanup; alter default privileges revoke execute on functions from public; reset role;

set role gym_deploy;
grant usage on schema private to gym_auth_prune, gym_notification_prune, gym_result_prune, gym_incomplete_cleanup;
grant execute on function private.require_job_context() to gym_auth_prune, gym_notification_prune, gym_result_prune,
  gym_incomplete_cleanup;
grant usage on schema app to gym_notification_prune, gym_result_prune, gym_incomplete_cleanup;
grant create on schema private to gym_auth_prune, gym_notification_prune, gym_result_prune, gym_incomplete_cleanup,
  gym_device_write;

-- 기기 교체 후에도 원래 등록 결과의 S를 구별할 수 있어야 한다. 30일 전 세션 소멸도 결과를 지우지 않으므로 FK 없음.
alter table app.command_results add column device_session_id uuid,
  add constraint command_results_device_session_check check
    (device_session_id is null or (actor_kind = 'member' and operation = 'register_device'));
-- 업그레이드 시 남아 있는 23과 연결되는 구버전 결과는 지금 S를 복사한다. 이후 교체·로그아웃해도 판정 가능하다.
-- FORCE RLS를 유지한다. 이 이관 한 문장에만 쓰는 배포 소유자 정책은 같은 거래에서 회수한다.
create policy devices_session_copy on app.push_devices for select to gym_deploy using (true);
create policy results_session_copy_read on app.command_results for select to gym_deploy
  using (operation = 'register_device' and actor_kind = 'member');
create policy results_session_copy on app.command_results for update to gym_deploy
  using (operation = 'register_device' and actor_kind = 'member' and device_session_id is null)
  with check (operation = 'register_device' and actor_kind = 'member' and device_session_id is not null);
update app.command_results r set device_session_id = v.session_id
  from app.push_devices v where r.operation = 'register_device' and r.actor_kind = 'member'
    and r.device_session_id is null and r.result_ref = v.id and r.actor_id = v.member_id;
drop policy results_session_copy on app.command_results;
drop policy results_session_copy_read on app.command_results;
drop policy devices_session_copy on app.push_devices;

create index command_results_created_idx on app.command_results (created_at);
create index auth_refresh_tokens_expires_idx on private.auth_refresh_tokens (expires_at);
grant insert (device_session_id) on app.command_results to gym_device_write;
alter policy command_results_device_write_insert on app.command_results
  with check (actor_kind = 'member' and operation = 'register_device'
    and device_session_id = (select ra.session_id from private.request_actor() ra)
    and actor_id in (select m.id from app.members m
                      where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));

-- 21·25 RLS도 최소 30일을 강제한다. 함수의 t와 DB 시각 중 어느 쪽으로도 기한 전 삭제 불가.
grant select (id, created_at), delete on app.notifications to gym_notification_prune;
create policy notifications_prune_read on app.notifications for select to gym_notification_prune
  using (created_at <= statement_timestamp() - interval '720 hours');
create policy notifications_prune_delete on app.notifications for delete to gym_notification_prune
  using (created_at <= statement_timestamp() - interval '720 hours');
grant select (actor_kind, actor_id, operation, request_id, result_ref, device_session_id, created_at), delete
  on app.command_results to gym_result_prune;
grant select (id, auth_user_id) on app.members to gym_result_prune;
grant select (id, member_id, session_id) on app.push_devices to gym_result_prune;
grant select (id, account_id) on private.auth_sessions to gym_result_prune;
create policy members_result_prune on app.members for select to gym_result_prune using (true);
create policy devices_result_prune on app.push_devices for select to gym_result_prune using (true);
create policy sessions_result_prune on private.auth_sessions for select to gym_result_prune using (true);
grant execute on function private.lock_namespace(text), private.request_lock_key(text, uuid, text, uuid)
  to gym_result_prune;

-- 새 등록은 S 사본, 이전 등록은 현재 V로 S를 찾는다. 교체돼 V도 없으면 회원의 마지막 세션까지 보류한다.
-- 만료 세션은 prune_auth가 32를 실제로 지운 뒤에만 소멸로 본다. 회전과 정리가 경합해 S가 연장돼도 안전하다.
create policy results_prune_read on app.command_results for select to gym_result_prune
  using (created_at <= statement_timestamp() - interval '720 hours' and
    (operation <> 'register_device' or not exists (
       select 1 from app.members m join private.auth_sessions s on s.account_id = m.auth_user_id
         left join app.push_devices v on v.id = command_results.result_ref and v.member_id = m.id
        where m.id = command_results.actor_id
          and s.id = coalesce(command_results.device_session_id, v.session_id, s.id))));
create policy results_prune_delete on app.command_results for delete to gym_result_prune
  using (created_at <= statement_timestamp() - interval '720 hours');

-- 인증 정리 소유자는 판정 시각과 id만 읽는다. 전화번호·IP·토큰·비밀번호·인증번호 해시는 읽지 않는다.
grant select (id, expires_at), delete on private.auth_sessions to gym_auth_prune;
create policy auth_sessions_prune_read on private.auth_sessions for select to gym_auth_prune
  using (expires_at <= statement_timestamp());
create policy auth_sessions_prune_delete on private.auth_sessions for delete to gym_auth_prune
  using (expires_at <= statement_timestamp());
grant select (id, expires_at), delete on private.auth_refresh_tokens to gym_auth_prune;
create policy auth_refresh_tokens_prune_read on private.auth_refresh_tokens for select to gym_auth_prune
  using (expires_at <= statement_timestamp());
create policy auth_refresh_tokens_prune_delete on private.auth_refresh_tokens for delete to gym_auth_prune
  using (expires_at <= statement_timestamp());
grant select (id, sent_at), delete on private.otp_challenges to gym_auth_prune;
create policy otp_challenges_prune_read on private.otp_challenges for select to gym_auth_prune
  using (sent_at <= statement_timestamp() - interval '168 hours');
create policy otp_challenges_prune_delete on private.otp_challenges for delete to gym_auth_prune
  using (sent_at <= statement_timestamp() - interval '168 hours');
grant select (id, failed_at), delete on private.password_failures to gym_auth_prune;
create policy password_failures_prune_read on private.password_failures for select to gym_auth_prune
  using (failed_at <= statement_timestamp() - interval '168 hours');
create policy password_failures_prune_delete on private.password_failures for delete to gym_auth_prune
  using (failed_at <= statement_timestamp() - interval '168 hours');

-- 가입 완료·관리자 권한(회수 이력 포함)과 활동 시각을 DB에서도 강제한다.
grant execute on function private.lock_namespace(text), private.account_lock_key(uuid), private.lock_account(uuid)
  to gym_incomplete_cleanup;
grant select (auth_user_id) on app.members, app.center_admins to gym_incomplete_cleanup;
grant select (id, kind, last_otp_sent_at, last_sign_in_at), delete on private.accounts to gym_incomplete_cleanup;
create policy members_incomplete_check on app.members for select to gym_incomplete_cleanup using (true);
create policy admins_incomplete_check on app.center_admins for select to gym_incomplete_cleanup
  using (auth_user_id is not null);
create policy accounts_incomplete_read on private.accounts for select to gym_incomplete_cleanup
  using (kind = 'member' and greatest(last_otp_sent_at, last_sign_in_at) < statement_timestamp() - interval '1 hour');
create policy accounts_incomplete_delete on private.accounts for delete to gym_incomplete_cleanup
  using (kind = 'member' and greatest(last_otp_sent_at, last_sign_in_at) < statement_timestamp() - interval '1 hour'
    and not exists (select 1 from app.members m where m.auth_user_id = accounts.id)
    and not exists (select 1 from app.center_admins a where a.auth_user_id = accounts.id));
reset role;

-- V4와 같은 32. 원 세션을 결과와 함께 기록한다. 해시·원래 반환값·등록 교체 순서는 유지한다.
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
    insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref,
                                     device_session_id)
    values ('member', v_member, 'register_device', p_request_id, v_hash, 'OK', v_new, s.session_id);
  exception when foreign_key_violation then
    raise exception 'register_device: 세션 없음' using errcode = 'GA001';
  end;
  return v_new;
end $$;
reset role;

-- S3. 21을 id 순으로 지운다. DELETE가 행을 잠근 뒤에도 기한을 검사한다. 17의 생성 표식은 그대로다.
set role gym_notification_prune;
create function private.prune_notifications(p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_id uuid;
  n integer := 0;
begin
  perform private.require_job_context();
  for v_id in select id from app.notifications where created_at <= p_now - interval '720 hours' order by id loop
    delete from app.notifications where id = v_id and created_at <= p_now - interval '720 hours';
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function private.prune_notifications(timestamptz) from public;
grant execute on function private.prune_notifications(timestamptz) to gym_app;
reset role;

-- 같은 R의 변경이 실행 중이면 다음 주기에 다시 찾는다. 재선정 시에는 RLS의 기기 조건도 다시 적용된다.
set role gym_result_prune;
create function private.prune_command_results(p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  r record;
  n integer := 0;
begin
  perform private.require_job_context();
  for r in select actor_kind, actor_id, operation, request_id, created_at from app.command_results
            where created_at <= p_now - interval '720 hours' order by created_at, request_id limit 1000
  loop
    if pg_catalog.pg_try_advisory_xact_lock(private.lock_namespace('request_key'),
        private.request_lock_key(r.actor_kind, r.actor_id, r.operation, r.request_id)) then
      delete from app.command_results x where x.actor_kind = r.actor_kind and x.actor_id = r.actor_id
        and x.operation = r.operation and x.request_id = r.request_id and x.created_at = r.created_at;
      if found then n := n + 1; end if;
    end if;
  end loop;
  return n;
end $$;
revoke all on function private.prune_command_results(timestamptz) from public;
grant execute on function private.prune_command_results(timestamptz) to gym_app;
reset role;

-- 32 삭제 시 23·33·35(password_check)가 연쇄 삭제된다. 33의 회전 전 만료 행과 34·35는 별도 판정한다.
set role gym_auth_prune;
create function private.prune_auth(p_now timestamptz, p_retention_seconds bigint) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  cutoff timestamptz;
  n integer;
  changed integer;
begin
  perform private.require_job_context();
  if p_now is null or not pg_catalog.isfinite(p_now) or p_retention_seconds is null or p_retention_seconds < 604800 then
    raise exception '인증 보관 기간 오류' using errcode = 'GA002';
  end if;
  cutoff := least(p_now, statement_timestamp()) - pg_catalog.make_interval(secs => p_retention_seconds);
  delete from private.auth_sessions where expires_at <= p_now;
  get diagnostics n = row_count;
  delete from private.auth_refresh_tokens where expires_at <= p_now;
  get diagnostics changed = row_count;
  n := n + changed;
  delete from private.otp_challenges where sent_at <= cutoff;
  get diagnostics changed = row_count;
  n := n + changed;
  delete from private.password_failures where failed_at <= cutoff;
  get diagnostics changed = row_count;
  return n + changed;
end $$;
revoke all on function private.prune_auth(timestamptz, bigint) from public;
grant execute on function private.prune_auth(timestamptz, bigint) to gym_app;
reset role;

-- S5. 후보는 계정 UUID만 전달한다. 03·로그인·O3와 같은 U 잠금 뒤 별도 문장으로 모든 조건을 다시 읽는다.
set role gym_incomplete_cleanup;
create function private.incomplete_accounts(p_cutoff timestamptz) returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_job_context();
  return query select a.id from private.accounts a
   where a.kind = 'member' and greatest(a.last_otp_sent_at, a.last_sign_in_at) < p_cutoff
     and not exists (select 1 from app.members m where m.auth_user_id = a.id)
     and not exists (select 1 from app.center_admins x where x.auth_user_id = a.id)
   order by a.id;
end $$;

create function private.cleanup_incomplete(p_account_id uuid, p_cutoff timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
begin
  perform private.require_job_context();
  if p_account_id is null or p_cutoff is null or not pg_catalog.isfinite(p_cutoff) then
    raise exception '미완료 정리 경계 오류' using errcode = 'GA002';
  end if;
  perform private.lock_account(p_account_id);
  delete from private.accounts a
   where a.id = p_account_id and a.kind = 'member' and greatest(a.last_otp_sent_at, a.last_sign_in_at) < p_cutoff
     and not exists (select 1 from app.members m where m.auth_user_id = a.id)
     and not exists (select 1 from app.center_admins x where x.auth_user_id = a.id);
  return case when found then 1 else 0 end;
end $$;
revoke all on function private.incomplete_accounts(timestamptz), private.cleanup_incomplete(uuid, timestamptz)
  from public;
grant execute on function private.incomplete_accounts(timestamptz), private.cleanup_incomplete(uuid, timestamptz)
  to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth_prune, gym_notification_prune, gym_result_prune, gym_incomplete_cleanup,
  gym_device_write;
reset role;

do $$
begin
  execute format('grant gym_deploy, gym_device_write, gym_auth_prune, gym_notification_prune, gym_result_prune, gym_incomplete_cleanup to %I with inherit false, set false', current_user);
end $$;
