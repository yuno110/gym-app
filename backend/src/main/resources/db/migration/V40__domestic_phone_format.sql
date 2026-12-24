-- V40. 회원 번호를 010 뒤 8자리 그대로 저장한다(사용자 결정 2026-12-24). 전에는 82를 붙여 8210 뒤 8자리로 저장했다.
-- · 다섯 표의 기존 번호에서 맨 앞 82를 0으로 바꾼다. 다른 열과 updated_at은 그대로다.
-- · 아직 쓰지 않은 인증번호는 해시에 옛 번호가 들어 있어 틀린 인증번호로 처리된다. 다시 받으면 된다. 발송 횟수 제한은 이어진다.
--   01 조회 제한(36)은 번호의 해시로 세므로 번호별 횟수만 새로 센다. IP별·전체 횟수는 이어진다.
-- · 함수는 최신 본문(V2·V3·V16·V26·V28)에서 번호 형식, 번호 잠금 키, 회원 검색 조건만 바꿨다. 소유자와 실행 권한은 같다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_phone_change, gym_registered_lookup, gym_member_list to %I with inherit false, set true',current_user);
end $$;

-- 1. 저장된 번호와 형식 제약. 강제 RLS 때문에 소유자의 UPDATE는 기존 행을 보지 못하므로 열을 다시 쓰면서 바꾼다(V38과 같다).
--    번호를 쓰는 정책 셋은 열을 바꾸는 동안 지웠다가 같은 조건으로 다시 만든다.
set role gym_deploy;
grant create on schema private to gym_auth, gym_phone_change, gym_registered_lookup, gym_member_list;
drop policy members_signup_insert on app.members;
drop policy members_phone_change_update on app.members;
drop policy accounts_phone_change_update on private.accounts;
alter table private.accounts drop constraint accounts_phone_format_check,
  alter column phone type text using '0'||pg_catalog.substr(phone,3),
  add constraint accounts_phone_format_check check (phone is null or phone ~ '^010[0-9]{8}$');
alter table private.otp_challenges drop constraint otp_challenges_phone_format_check,
  alter column phone type text using '0'||pg_catalog.substr(phone,3),
  add constraint otp_challenges_phone_format_check check (phone ~ '^010[0-9]{8}$');
alter table private.password_failures drop constraint password_failures_phone_format_check,
  alter column phone type text using '0'||pg_catalog.substr(phone,3),
  add constraint password_failures_phone_format_check check (phone is null or phone ~ '^010[0-9]{8}$');
alter table app.members drop constraint members_phone_format,
  alter column phone type text using '0'||pg_catalog.substr(phone,3),
  add constraint members_phone_format check (phone ~ '^010[0-9]{8}$');
alter table app.member_snapshots drop constraint member_snapshots_phone_format,
  alter column phone type text using '0'||pg_catalog.substr(phone,3),
  add constraint member_snapshots_phone_format check (phone ~ '^010[0-9]{8}$');
create policy members_signup_insert on app.members for insert to gym_signup
  with check (auth_user_id = (select ra.user_id from private.request_actor() ra)
              and phone = (select a.phone from private.accounts a
                            where a.id = (select ra.user_id from private.request_actor() ra)));
create policy accounts_phone_change_update on private.accounts for update to gym_phone_change
  using (id = (select ra.user_id from private.request_actor() ra) and kind = 'member')
  with check (id = (select ra.user_id from private.request_actor() ra) and kind = 'member'
              and phone ~ '^010[0-9]{8}$');
create policy members_phone_change_update on app.members for update to gym_phone_change
  using (auth_user_id = (select ra.user_id from private.request_actor() ra))
  with check (auth_user_id = (select ra.user_id from private.request_actor() ra) and phone ~ '^010[0-9]{8}$');
reset role;

-- 2. 인증번호·로그인·번호 변경. 번호 잠금 키는 전과 같이 뒤 8자리 숫자다.
set role gym_auth;
create or replace function private.auth_issue_otp(
    p_phone text, p_purpose text, p_code_hash bytea, p_ip_hash bytea, p_now timestamptz,
    p_ttl_seconds integer, p_resend_seconds integer,
    p_phone_window_seconds integer, p_phone_window_max integer,
    p_ip_window_seconds integer, p_ip_window_max integer,
    p_global_window_seconds integer, p_global_window_max integer,
    p_phone_daily_max integer, p_global_daily_max integer)
  returns table (result text, retry_after_seconds integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_last timestamptz;
  v_oldest timestamptz;
  v_count integer;
  v_wait numeric;
  v_day constant interval := interval '24 hours';
  v_now timestamptz;
begin
  if p_phone is null or p_phone !~ '^010[0-9]{8}$' or p_purpose is null
     or p_purpose not in ('sign_in', 'reset', 'change_phone') or p_code_hash is null or p_now is null
     or p_ttl_seconds is null or p_ttl_seconds <= 0 or p_resend_seconds is null or p_resend_seconds < 0
     or p_phone_window_seconds is null or p_phone_window_max is null
     or p_ip_window_seconds is null or p_ip_window_max is null
     or p_global_window_seconds is null or p_global_window_max is null
     or p_phone_daily_max is null or p_global_daily_max is null
     or (p_ip_hash is not null and pg_catalog.octet_length(p_ip_hash) <> 32) then
    raise exception 'auth_issue_otp: 인자 오류' using errcode = 'GA002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.right(p_phone, 8)::integer);
  if p_ip_hash is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_ip'), private.hash_lock_key(p_ip_hash));
  end if;

  if p_purpose = 'change_phone' then
    perform private.auth_actor_session(p_now, 'member_app', false);
  end if;

  v_now := greatest(p_now,
    (select max(o.sent_at) from private.otp_challenges o
      where o.phone = p_phone and o.sent_at <= p_now + interval '5 minutes'),
    (select max(o.sent_at) from private.otp_challenges o
      where p_ip_hash is not null and o.client_ip_hash = p_ip_hash and o.sent_at <= p_now + interval '5 minutes'));

  select max(o.sent_at) into v_last from private.otp_challenges o
   where o.phone = p_phone and o.purpose = p_purpose and o.sent_at <= v_now;
  if v_last is not null and v_last + pg_catalog.make_interval(secs => p_resend_seconds) > v_now then
    v_wait := extract(epoch from (v_last + pg_catalog.make_interval(secs => p_resend_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;

  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.phone = p_phone and o.sent_at > v_now - pg_catalog.make_interval(secs => p_phone_window_seconds)
     and o.sent_at <= v_now;
  if v_count >= p_phone_window_max then
    v_wait := extract(epoch from (v_oldest + pg_catalog.make_interval(secs => p_phone_window_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.phone = p_phone and o.sent_at > v_now - v_day and o.sent_at <= v_now;
  if v_count >= p_phone_daily_max then
    v_wait := extract(epoch from (v_oldest + v_day - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
  if p_ip_hash is not null then
    select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
     where o.client_ip_hash = p_ip_hash
       and o.sent_at > v_now - pg_catalog.make_interval(secs => p_ip_window_seconds) and o.sent_at <= v_now;
    if v_count >= p_ip_window_max then
      v_wait := extract(epoch from (v_oldest + pg_catalog.make_interval(secs => p_ip_window_seconds) - v_now));
      return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
      return;
    end if;
  end if;
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.sent_at > v_now - pg_catalog.make_interval(secs => p_global_window_seconds) and o.sent_at <= v_now;
  if v_count >= p_global_window_max then
    v_wait := extract(epoch from (v_oldest + pg_catalog.make_interval(secs => p_global_window_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.sent_at > v_now - v_day and o.sent_at <= v_now;
  if v_count >= p_global_daily_max then
    v_wait := extract(epoch from (v_oldest + v_day - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;

  -- 가입 여부 판정은 제한을 통과한 요청에만 한다. 찾기는 가입을 마친 회원(01)의 계정이 있어야 발송한다.
  if p_purpose = 'reset' then
    if not exists (select 1 from private.accounts a join app.members m on m.auth_user_id = a.id
                    where a.phone = p_phone and a.kind = 'member') then
      insert into private.otp_challenges (phone, purpose, outcome, code_hash, client_ip_hash, sent_at, expires_at)
      values (p_phone, p_purpose, 'not_registered', null, p_ip_hash, v_now,
              v_now + pg_catalog.make_interval(secs => p_ttl_seconds));
      return query select 'not_registered'::text, null::integer;
      return;
    end if;
  elsif p_purpose = 'change_phone' then
    if exists (select 1 from private.accounts a where a.phone = p_phone) then
      raise exception 'auth_issue_otp: 이미 등록된 번호' using errcode = 'GA002';
    end if;
  end if;

  insert into private.otp_challenges (phone, purpose, outcome, code_hash, client_ip_hash, sent_at, expires_at)
  values (p_phone, p_purpose, 'sent', p_code_hash, p_ip_hash, v_now,
          v_now + pg_catalog.make_interval(secs => p_ttl_seconds));
  update private.accounts set last_otp_sent_at = v_now where phone = p_phone;
  return query select 'sent'::text, null::integer;
end $$;

create or replace function private.auth_verify_otp(
    p_phone text, p_purpose text, p_code_hash bytea, p_now timestamptz, p_max_attempts integer,
    p_refresh_hash bytea, p_session_ttl_seconds integer)
  returns table (result text, account_id uuid, session_id uuid, session_expires_at timestamptz)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  c private.otp_challenges;
  v_account uuid;
  s record;
begin
  if p_phone is null or p_phone !~ '^010[0-9]{8}$' or p_purpose is null or p_purpose not in ('sign_in', 'reset')
     or p_code_hash is null or p_now is null or p_max_attempts is null or p_max_attempts <= 0 then
    raise exception 'auth_verify_otp: 인자 오류' using errcode = 'GA002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.right(p_phone, 8)::integer);

  -- 행 잠금(FOR UPDATE)을 쓰지 않는다: UPDATE 정책(consumed_at IS NULL)이 잠금 조회에도 적용되어 소진된 최신 건을
  -- 건너뛰고 더 오래된 건을 고르게 되기 때문이다. 같은 번호의 쓰기는 위 번호 잠금으로 이미 직렬화된다.
  select * into c from private.otp_challenges o
   where o.phone = p_phone and o.purpose = p_purpose and o.outcome = 'sent' order by o.sent_at desc limit 1;
  if c.id is null or c.consumed_at is not null then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if c.expires_at <= p_now then
    return query select 'expired'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if c.attempts >= p_max_attempts then
    return query select 'attempts_exceeded'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if c.code_hash <> p_code_hash then
    update private.otp_challenges set attempts = attempts + 1 where id = c.id;
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  update private.otp_challenges set attempts = attempts + 1, consumed_at = p_now where id = c.id;

  select a.id into v_account from private.accounts a where a.phone = p_phone;
  if v_account is null then
    if p_purpose = 'reset' then
      return query select 'not_registered'::text, null::uuid, null::uuid, null::timestamptz;
      return;
    end if;
    -- 가입: 번호가 확인된 계정(비밀번호 없음)을 만든다(01 9장 가입 절차 3, 제안안을 이 단계에서 확정).
    insert into private.accounts (kind, phone) values ('member', p_phone) on conflict do nothing;
    select a.id into v_account from private.accounts a where a.phone = p_phone;
  end if;

  -- 계정 단위 잠금 뒤 재확인(D4). 비밀번호 설정·다른 세션 삭제와 직렬화한다.
  perform private.lock_account(v_account);
  if not exists (select 1 from private.accounts a where a.id = v_account and a.phone = p_phone) then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  select * into s from private.auth_open_session(v_account, p_purpose, false, p_refresh_hash, p_now, p_session_ttl_seconds);
  return query select 'ok'::text, v_account, s.session_id, s.session_expires_at;
end $$;

create or replace function private.auth_login_attempt_begin(
    p_phone text, p_ip_hash bytea, p_now timestamptz, p_max_failures integer, p_lock_seconds integer,
    p_ip_window_seconds integer, p_ip_window_max integer)
  returns table (result text, retry_after_seconds integer, attempt_id uuid)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_count integer;
  v_last timestamptz;
  v_retry integer;
  v_id uuid;
  v_now timestamptz;
begin
  if (p_phone is not null and p_phone !~ '^010[0-9]{8}$')
     or (p_ip_hash is not null and pg_catalog.octet_length(p_ip_hash) <> 32) or p_now is null
     or p_max_failures is null or p_max_failures <= 0 or p_lock_seconds is null or p_lock_seconds <= 0
     or p_ip_window_seconds is null or p_ip_window_seconds <= 0 or p_ip_window_max is null or p_ip_window_max <= 0 then
    raise exception 'auth_login_attempt_begin: 인자 오류' using errcode = 'GA002';
  end if;
  if p_phone is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('login_phone'),
                                             pg_catalog.right(p_phone, 8)::integer);
  end if;
  if p_ip_hash is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('login_ip'), private.hash_lock_key(p_ip_hash));
  end if;
  -- 판정·예약 시각은 잠금을 잡은 뒤의 판정 시각(머리말)이다. 먼저 예약된 행보다 이르지 않다.
  v_now := private.auth_failure_now('login', p_phone, null, p_ip_hash, p_now);
  if p_phone is not null then
    select count(*), max(f.failed_at) into v_count, v_last from private.password_failures f
     where f.kind = 'login' and f.phone = p_phone and f.cleared_at is null and f.failed_at <= v_now;
    if v_count >= p_max_failures and v_last + pg_catalog.make_interval(secs => p_lock_seconds) <= v_now then
      update private.password_failures f set cleared_at = v_now
       where f.kind = 'login' and f.phone = p_phone and f.cleared_at is null and f.failed_at <= v_now;
    end if;
  end if;
  v_retry := private.auth_failure_lock('login', p_phone, null, p_ip_hash, v_now, p_max_failures, p_lock_seconds,
                                       p_ip_window_seconds, p_ip_window_max);
  if v_retry is not null then
    return query select 'locked'::text, v_retry, null::uuid;
    return;
  end if;
  insert into private.password_failures (kind, phone, session_id, client_ip_hash, failed_at)
  values ('login', p_phone, null, p_ip_hash, v_now)
  returning id into v_id;
  return query select 'ok'::text, null::integer, v_id;
end $$;

create or replace function private.auth_change_phone(
    p_phone text, p_code_hash bytea, p_now timestamptz, p_max_attempts integer, p_password_window_seconds integer)
  returns text
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
  c private.otp_challenges;
begin
  if p_phone is null or p_phone !~ '^010[0-9]{8}$' or p_code_hash is null or p_now is null
     or p_max_attempts is null or p_max_attempts <= 0
     or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'auth_change_phone: 인자 오류' using errcode = 'GA002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.right(p_phone, 8)::integer);
  s := private.auth_actor_session(p_now, 'member_app', false);
  if not (s.password_verified_at is not null and s.password_verified_at <= p_now
          and s.password_verified_at > p_now - pg_catalog.make_interval(secs => p_password_window_seconds)) then
    raise exception 'auth_change_phone: 최근 비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  -- 이미 이 계정의 번호면 인증번호를 보지 않고 끝낸다(응답 유실 뒤 재전송). 이 번호로 바꾸는 거래는 위 번호 잠금으로 직렬화된다
  if exists (select 1 from private.accounts a where a.id = s.account_id and a.phone = p_phone) then
    return 'unchanged';
  end if;
  -- 잠금 없이 읽는다(V2 auth_verify_otp 와 같은 이유. 같은 번호의 쓰기는 번호 잠금으로 직렬화됨)
  select * into c from private.otp_challenges o
   where o.phone = p_phone and o.purpose = 'change_phone' and o.outcome = 'sent' order by o.sent_at desc limit 1;
  if c.id is null or c.consumed_at is not null then
    return 'invalid';
  end if;
  if c.expires_at <= p_now then
    return 'expired';
  end if;
  if c.attempts >= p_max_attempts then
    return 'attempts_exceeded';
  end if;
  if c.code_hash <> p_code_hash then
    update private.otp_challenges set attempts = attempts + 1 where id = c.id;
    return 'invalid';
  end if;
  update private.otp_challenges set attempts = attempts + 1, consumed_at = p_now where id = c.id;
  perform private.change_phone(p_phone, p_now, p_password_window_seconds);
  return 'ok';
end $$;
reset role;

set role gym_phone_change;
create or replace function private.change_phone(p_phone text, p_now timestamptz, p_password_window_seconds integer)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_kind text;
begin
  if p_phone is null or p_phone !~ '^010[0-9]{8}$' or p_now is null then
    raise exception 'change_phone: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  perform private.lock_account(s.account_id);
  select * into s from private.actor_session(p_now);
  if not private.is_recent(s.password_verified_at, p_password_window_seconds, p_now) then
    raise exception 'change_phone: 최근 비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  select a.kind into v_kind from private.accounts a where a.id = s.account_id;
  if v_kind is distinct from 'member' then
    raise exception 'change_phone: 회원 계정 아님' using errcode = 'GA001';
  end if;
  -- 미완료 계정을 포함해 어느 계정·회원이든 그 번호를 쓰면 변경하지 않는다. 가입 완료 여부는 구별하지 않는다
  if exists (select 1 from private.accounts a where a.phone = p_phone)
     or exists (select 1 from app.members m where m.phone = p_phone) then
    raise exception 'change_phone: 이미 등록된 번호' using errcode = 'GA024';
  end if;
  begin
    update private.accounts set phone = p_phone where id = s.account_id;
    -- 회원 행이 없는 계정은 31 만 바꾼다(05 3장)
    update app.members set phone = p_phone where auth_user_id = s.account_id;
  exception when unique_violation then
    raise exception 'change_phone: 이미 등록된 번호' using errcode = 'GA024';
  end;
end $$;
reset role;

-- 3. 01 가입 여부.
set role gym_registered_lookup;
create or replace function private.is_registered(p_phone text, p_phone_hash bytea, p_ip_hash bytea, p_now timestamptz,
    p_phone_window integer, p_phone_max integer, p_ip_window integer, p_ip_max integer,
    p_global_window integer, p_global_max integer, p_phone_daily integer, p_global_daily integer,
    out registered boolean, out retry_after_seconds integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  t timestamptz;
  retry_at timestamptz;
begin
  if p_phone is null or p_phone !~ '^010[0-9]{8}$'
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
reset role;

-- 4. Y1 회원 검색. 등록 중이면 현재 값, 연결이 끝났으면 최신 사본의 번호에 이어져 있는 숫자로 찾는다.
set role gym_member_list;
create or replace function private.query_center_members(t timestamptz,c uuid,name_part text,digits text,states text[]) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  part text:=lower(btrim(name_part));
  data jsonb;
  broken bigint;
begin
  perform private.center_reader(t,c,'query_center_members');
  if part='' or digits collate "C" !~ '^[0-9]{1,12}$' or cardinality(states)=0 or array_position(states,null) is not null
      or not states <@ array['active','disconnected','withdrawn']
      or (select count(distinct x) from unnest(states) x)<>cardinality(states) then
    raise exception '회원 검색 조건 오류' using errcode='GA002';
  end if;
  with p as (
    select m.id,m.status,coalesce(n.name,s.name) as name,coalesce(n.phone,s.phone) as phone,coalesce(n.birth_date,s.birth_date) as birth_date
      from app.center_members m
      left join app.members n on m.status='active' and n.id=m.member_id
      left join (select distinct on (z.center_member_id) z.center_member_id,z.name,z.phone,z.birth_date
                   from app.member_snapshots z where z.center_id=c order by z.center_member_id,z.snapshot_no desc) s
        on m.status<>'active' and s.center_member_id=m.id
     where m.center_id=c and (states is null or m.status=any(states))
  )
  select count(*) filter(where p.name is null),coalesce(jsonb_agg(jsonb_build_object('centerMemberId',p.id,'status',p.status,
      'name',p.name,'phone',p.phone,'birthDate',to_char(p.birth_date,'YYYY-MM-DD')) order by p.name collate "C",p.id)
      filter(where (part is null or strpos(lower(p.name),part)>0)
        and (digits is null or strpos(p.phone,digits)>0)),'[]'::jsonb)
    into broken,data from p;
  if broken>0 then raise exception 'query_center_members: 프로필 원본 없음(불변식)' using errcode='22023'; end if;
  return data;
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_phone_change, gym_registered_lookup, gym_member_list;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_phone_change, gym_registered_lookup, gym_member_list to %I with inherit false, set false',current_user);
end $$;
