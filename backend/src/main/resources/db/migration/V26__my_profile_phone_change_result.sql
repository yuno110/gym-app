-- V26. 회원 내 정보 조회(X2 get_profile)와 번호 변경(A6)의 거절 구별. 표와 자료는 바꾸지 않는다.
-- · X2는 가입을 마친 회원 본인의 01 행만 읽는다. 센터 연결·정지 여부와 무관하고 내부 ID는 돌려주지 않는다.
-- · A6에서 번호 점유는 GA024(PHONE_TAKEN)다. 인증번호가 맞은 뒤에만 점유를 검사하므로 틀린 인증번호로는 알 수 없다.
--   오류라서 인증번호 소진과 시도 횟수는 전과 같이 함께 롤백된다. 오입력은 값(invalid)으로 돌려주고 시도 횟수를 커밋한다.
-- · 이미 본인 번호면 값 unchanged(PHONE_UNCHANGED)다. 세션과 최근 비밀번호 확인 뒤, 인증번호를 보기 전에 판정한다.
--   본인 번호는 X2로 읽을 수 있는 값이라 새로 드러나는 것이 없고 인증번호와 시도 횟수를 건드리지 않는다.
-- · 두 함수의 나머지 본문, 서명, 소유자, EXECUTE는 V3 그대로다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_phone_change, gym_member_read to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth, gym_phone_change, gym_member_read;
-- 01의 본인 행 정책(V4 members_member_read_select)은 그대로 쓰고 읽을 열만 더한다.
grant select (name, birth_date, gender, phone) on app.members to gym_member_read;
reset role;

-- 1. X2
set role gym_member_read;
create function private.get_profile(p_now timestamptz,
    out name text, out birth_date date, out gender text, out phone text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
begin
  select * into a from private.check_actor(p_now, 'member', null);
  select m.name, m.birth_date, m.gender, m.phone into strict name, birth_date, gender, phone
    from app.members m where m.id = a.member_id;
end $$;
revoke all on function private.get_profile(timestamptz) from public;
grant execute on function private.get_profile(timestamptz) to gym_app;
reset role;

-- 2. A6
set role gym_phone_change;
create or replace function private.change_phone(p_phone text, p_now timestamptz, p_password_window_seconds integer)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_kind text;
begin
  if p_phone is null or p_phone !~ '^8210[0-9]{8}$' or p_now is null then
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

set role gym_auth;
create or replace function private.auth_change_phone(
    p_phone text, p_code_hash bytea, p_now timestamptz, p_max_attempts integer, p_password_window_seconds integer)
  returns text
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
  c private.otp_challenges;
begin
  if p_phone is null or p_phone !~ '^8210[0-9]{8}$' or p_code_hash is null or p_now is null
     or p_max_attempts is null or p_max_attempts <= 0
     or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'auth_change_phone: 인자 오류' using errcode = 'GA002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.substr(p_phone, 5)::integer);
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

set role gym_deploy;
revoke create on schema private from gym_auth, gym_phone_change, gym_member_read;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_phone_change, gym_member_read to %I with inherit false, set false', current_user);
end $$;
