-- 01 공개 가입 여부 조회. J2의 01.phone 존재 검사 앞에 독립된 속도 제한을 둔다(사용자 결정 2026-12-21).
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
  select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
    from pg_catalog.pg_roles where rolname = 'gym_registered_lookup';
  if not found then
    create role gym_registered_lookup nologin noinherit nobypassrls;
  elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
    raise exception '기존 gym_registered_lookup 역할 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름';
  end if;
  execute format('grant gym_deploy, gym_registered_lookup, gym_auth_prune to %I with inherit false, set true', current_user);
end $$;
set role gym_registered_lookup; alter default privileges revoke execute on functions from public; reset role;

set role gym_deploy;
grant usage on schema private, app to gym_registered_lookup;
grant create on schema private to gym_registered_lookup, gym_auth_prune;

-- 36의 조회·정리만 같은 잠금을 사용한다. OTP·로그인과는 독립적이다.
create or replace function private.lock_namespace(p_name text) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select case p_name when 'account' then 72001 when 'request_key' then 72002 when 'otp_phone' then 72003
                     when 'login_phone' then 72004 when 'login_ip' then 72005 when 'otp_ip' then 72006
                     when 'push_token' then 72007 when 'phone_status' then 72008 end
$$;
grant execute on function private.lock_namespace(text) to gym_registered_lookup, gym_auth_prune;

-- 인증 표 36. 허용한 조회 한 번당 한 행. 번호·IP 원문, 가입 여부, 계정 및 세션 ID를 저장하지 않는다.
create table private.phone_status_lookups (
  id uuid primary key default gen_random_uuid(),
  phone_hash bytea not null check (pg_catalog.octet_length(phone_hash) = 32),
  client_ip_hash bytea not null check (pg_catalog.octet_length(client_ip_hash) = 32),
  checked_at timestamptz not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index phone_status_checked_idx on private.phone_status_lookups (checked_at desc);
alter table private.phone_status_lookups enable row level security;
alter table private.phone_status_lookups force row level security;
revoke all on private.phone_status_lookups from public;
grant select (phone) on app.members to gym_registered_lookup;
create policy members_registered_lookup_select on app.members for select to gym_registered_lookup using (true);
grant select (phone_hash, client_ip_hash, checked_at), insert (phone_hash, client_ip_hash, checked_at)
  on private.phone_status_lookups to gym_registered_lookup;
create policy phone_status_lookup_read on private.phone_status_lookups for select to gym_registered_lookup using (true);
create policy phone_status_lookup_insert on private.phone_status_lookups for insert to gym_registered_lookup with check (true);
grant select (checked_at), delete on private.phone_status_lookups to gym_auth_prune;
create policy phone_status_prune_read on private.phone_status_lookups for select to gym_auth_prune
  using (checked_at <= statement_timestamp() - interval '24 hours');
create policy phone_status_prune_delete on private.phone_status_lookups for delete to gym_auth_prune
  using (checked_at <= statement_timestamp() - interval '24 hours');
reset role;

set role gym_registered_lookup;
create function private.is_registered(p_phone text, p_phone_hash bytea, p_ip_hash bytea, p_now timestamptz,
    p_phone_window integer, p_phone_max integer, p_ip_window integer, p_ip_max integer,
    p_global_window integer, p_global_max integer, p_phone_daily integer, p_global_daily integer,
    out registered boolean, out retry_after_seconds integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  t timestamptz;
  retry_at timestamptz;
begin
  if p_phone is null or p_phone !~ '^8210[0-9]{8}$'
     or pg_catalog.octet_length(p_phone_hash) is distinct from 32
     or pg_catalog.octet_length(p_ip_hash) is distinct from 32
     or p_now is null or not pg_catalog.isfinite(p_now)
     or not coalesce(p_phone_window between 1 and 86400 and p_ip_window between 1 and 86400
                     and p_global_window between 1 and 86400 and p_phone_max > 0 and p_ip_max > 0
                     and p_global_max > 0 and p_phone_daily > 0 and p_global_daily > 0, false) then
    raise exception 'is_registered: 입력 오류' using errcode = 'GA002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('phone_status'), 0);
  -- 주입 시각과 잠금 획득 순서가 달라도 앞선 조회를 빠뜨리지 않는다(V3과 같은 5분 오차 한계).
  select greatest(p_now, pg_catalog.max(checked_at)) into t from private.phone_status_lookups
    where checked_at <= p_now + interval '5 minutes';

  -- 24시간 안의 허용 건(전체 기본 상한 5000)에서 각 상한 번째 최신 시각을 구한다.
  -- 상한에 못 미친 창은 NULL이다. 여러 창이 동시에 차면 가장 늦게 풀리는 창을 안내한다.
  select greatest(
      by_phone[p_phone_max] + pg_catalog.make_interval(secs => p_phone_window),
      by_phone[p_phone_daily] + interval '24 hours',
      by_ip[p_ip_max] + pg_catalog.make_interval(secs => p_ip_window),
      total[p_global_max] + pg_catalog.make_interval(secs => p_global_window),
      total[p_global_daily] + interval '24 hours')
    into retry_at
    from (select pg_catalog.array_agg(checked_at order by checked_at desc) filter (where phone_hash = p_phone_hash) as by_phone,
                 pg_catalog.array_agg(checked_at order by checked_at desc) filter (where client_ip_hash = p_ip_hash) as by_ip,
                 pg_catalog.array_agg(checked_at order by checked_at desc) as total
            from private.phone_status_lookups
           where checked_at > t - interval '24 hours' and checked_at <= t) limits;
  if retry_at > t then
    retry_after_seconds := pg_catalog.ceil(extract(epoch from retry_at - p_now))::integer;
    return;
  end if;
  insert into private.phone_status_lookups (phone_hash, client_ip_hash, checked_at)
    values (p_phone_hash, p_ip_hash, t);
  registered := exists (select 1 from app.members m where m.phone = p_phone);
end $$;
revoke all on function private.is_registered(text, bytea, bytea, timestamptz, integer, integer, integer, integer,
                                            integer, integer, integer, integer) from public;
grant execute on function private.is_registered(text, bytea, bytea, timestamptz, integer, integer, integer, integer,
                                               integer, integer, integer, integer) to gym_app;
reset role;

-- 기존 매시간 작업. 34·35의 7일 이상 보관과 독립적으로 36만 24시간 경과 시 삭제한다.
set role gym_auth_prune;
create or replace function private.prune_auth(p_now timestamptz, p_retention_seconds bigint) returns integer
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
  n := n + changed;
  -- 먼저 대기 중인 조회가 자기 판정 시각에 유효한 행을 셀 때까지 36의 경계 행을 지우지 않는다.
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('phone_status'), 0);
  delete from private.phone_status_lookups where checked_at <= least(p_now, statement_timestamp()) - interval '24 hours';
  get diagnostics changed = row_count;
  return n + changed;
end $$;
revoke all on function private.prune_auth(timestamptz, bigint) from public;
grant execute on function private.prune_auth(timestamptz, bigint) to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_registered_lookup, gym_auth_prune;
reset role;
do $$
begin
  execute format('grant gym_deploy, gym_registered_lookup, gym_auth_prune to %I with inherit false, set false', current_user);
end $$;
