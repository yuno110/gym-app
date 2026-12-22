-- 관리자 로그인·잠금·본인 인증. 주체는 거래 한정 설정, 시각은 Spring Clock.
do $$ begin
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth;
reset role;
set role gym_auth;

-- 35의 예약도 실패로 센다. 관리자 아이디와 IP는 회원 로그인과 별개다.
create function private.admin_retry(login text,ip bytea,sid uuid,t timestamptz,
    attempts int,seconds int,ip_window int,ip_max int,clear_old boolean) returns integer
  language plpgsql volatile security invoker set search_path='' as $$
declare n int; last_failure timestamptz; oldest timestamptz; until_at timestamptz;
begin
  select count(*),max(f.failed_at) into n,last_failure from private.password_failures f
   where ((f.kind='admin_login' and f.login_id=login) or (f.kind='password_check' and f.session_id=sid))
     and f.cleared_at is null;
  if n>=attempts then
    until_at:=last_failure+make_interval(secs=>seconds);
    if clear_old and until_at<=t then
      update private.password_failures f set cleared_at=t where f.cleared_at is null
       and ((f.kind='admin_login' and f.login_id=login) or (f.kind='password_check' and f.session_id=sid));
    end if;
  end if;
  if ip is not null then
    select count(*),min(f.failed_at) into n,oldest from private.password_failures f
      where f.kind='admin_login' and f.client_ip_hash=ip and f.failed_at>t-make_interval(secs=>ip_window);
    if n>=ip_max then until_at:=greatest(until_at,oldest+make_interval(secs=>ip_window)); end if;
  end if;
  if until_at>t then return ceil(extract(epoch from until_at-t))::integer; end if;
  return null;
end $$;

-- 비밀번호 비교는 예약 커밋 뒤 Spring에서 한다. 없는 아이디·만료·비활성·사용한 임시값은 해시 없이 같은 경로.
create function private.admin_begin(login text,ip bytea,checking boolean,t timestamptz,
    attempts int,seconds int,ip_window int,ip_max int,
    out attempt uuid,out candidate text,out retry int)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; k private.accounts;
begin
  if t is null or checking is null or not coalesce(attempts>0 and seconds>0 and ip_window>0 and ip_max>0,false)
    or (checking and (ip is not null or login is not null)) or (not checking and octet_length(ip) is distinct from 32)
  then raise exception '시도 입력 오류' using errcode='GA002'; end if;
  if checking then
    s:=private.admin_actor(t,false);
  else
    if login is not null then perform pg_advisory_xact_lock(private.lock_namespace('admin_id'),hashtext(login)); end if;
    perform pg_advisory_xact_lock(private.lock_namespace('admin_ip'),private.hash_lock_key(ip));
  end if;
  retry:=private.admin_retry(login,ip,s.id,t,attempts,seconds,ip_window,ip_max,true);
  if retry is not null then return; end if;
  insert into private.password_failures(kind,login_id,client_ip_hash,session_id,failed_at)
    values(case when checking then 'password_check' else 'admin_login' end,login,ip,s.id,t)
    returning id into attempt;
  select * into k from private.accounts a where a.kind='admin' and (a.login_id=login or a.id=s.account_id);
  if k.id is not null and private.admin_enabled(k.id) then
    if k.temporary_hash is null then candidate:=k.password_hash;
    elsif not checking and k.temporary_until>t and k.temporary_used_at is null then candidate:=k.temporary_hash;
    end if;
  end if;
end $$;

create function private.admin_fail(attempt uuid,checking boolean,t timestamptz,
    attempts int,seconds int,ip_window int,ip_max int) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; f private.password_failures;
begin
  if checking then s:=private.admin_actor(t,false); end if;
  update private.password_failures x set status='failed'
    where x.id=attempt and x.status='pending'
     and ((not checking and x.kind='admin_login') or (checking and x.kind='password_check' and x.session_id=s.id))
    returning * into f;
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  return private.admin_retry(f.login_id,f.client_ip_hash,s.id,t,attempts,seconds,ip_window,ip_max,false);
end $$;

-- 비교한 해시 및 계정 상태를 다시 확인한다. 임시값 소진과 제한 세션 생성은 한 계정 잠금 안에서 한 번만.
create function private.admin_finish(attempt uuid,expected text,checking boolean,refresh_hash bytea,
    t timestamptz,ttl int,out account uuid,out sid uuid,out initial boolean)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; f private.password_failures; k private.accounts; u uuid;
begin
  if expected is null or t is null or checking is null or ttl is null or ttl<=0 then
    raise exception '시도 입력 오류' using errcode='GA002';
  end if;
  if checking then
    select r.user_id into u from private.request_actor() r;
    perform private.lock_account(u);
    s:=private.admin_actor(t,false);
  end if;
  delete from private.password_failures x where x.id=attempt and x.status='pending'
    and ((not checking and x.kind='admin_login') or (checking and x.kind='password_check' and x.session_id=s.id))
    returning * into f;
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  if not checking then
    select a.id into u from private.accounts a where a.login_id=f.login_id;
    if u is null then return; end if;
    perform private.lock_account(u);
  end if;
  select * into k from private.accounts a where a.id=u;
  if not private.admin_enabled(u) or coalesce(k.temporary_hash,k.password_hash) is distinct from expected
    or (k.temporary_hash is not null and (checking or k.temporary_used_at is not null or k.temporary_until<=t))
  then return; end if;
  account:=u;
  initial:=k.temporary_hash is not null;
  if checking then
    sid:=s.id;
    update private.auth_sessions set password_verified_at=t where id=s.id;
  else
    update private.accounts set last_sign_in_at=t,temporary_used_at=case when initial then t end where id=u;
    insert into private.auth_sessions(account_id,audience,last_active_at,expires_at,initial_only)
      values(u,'admin_web',t,t+case when initial then interval '10 minutes' else make_interval(secs=>ttl) end,initial)
      returning id into sid;
    if not initial then
      insert into private.auth_refresh_tokens(session_id,token_hash,expires_at) values(sid,refresh_hash,t+make_interval(secs=>ttl));
    end if;
  end if;
  update private.password_failures x set cleared_at=greatest(t,x.failed_at)
    where x.cleared_at is null and x.status='failed' and x.kind=f.kind
      and (x.login_id=f.login_id or x.session_id=f.session_id);
end $$;

-- 만료 삭제는 빈 결과로 반환해 거절 응답 전에 커밋한다. 접근 토큰으로 인증한 요청만 활동으로 센다.
create function private.admin_touch(t timestamptz) returns boolean
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions;
begin
  select x.* into s from private.auth_sessions x join private.request_actor() r
    on x.account_id=r.user_id and x.id=r.session_id where x.audience='admin_web' for update of x;
  if s.id is null then return null; end if;
  if not private.admin_live(s,t) then
    delete from private.auth_sessions where id=s.id;
    return null;
  end if;
  if s.last_active_at<t then update private.auth_sessions set last_active_at=t where id=s.id; end if;
  return s.initial_only;
end $$;

create function private.admin_rotate(h bytea,next_hash bytea,t timestamptz,ttl int,
    out account uuid,out sid uuid,out initial boolean)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; token private.auth_refresh_tokens; expiry timestamptz;
begin
  if t is null or ttl is null or ttl<=0 then raise exception '갱신 입력 오류' using errcode='GA002'; end if;
  select * into token from private.auth_refresh_tokens where token_hash=h;
  select * into s from private.auth_sessions where id=token.session_id and audience='admin_web' for update;
  if s.id is null or s.initial_only then return; end if;
  if not private.admin_live(s,t) or token.used_at is not null then
    delete from private.auth_sessions where id=s.id;
    return;
  end if;
  if token.expires_at<=t then return; end if;
  update private.auth_refresh_tokens set used_at=t where id=token.id and used_at is null;
  if not found then
    delete from private.auth_sessions where id=s.id;
    return;
  end if;
  expiry:=t+make_interval(secs=>ttl);
  insert into private.auth_refresh_tokens(session_id,token_hash,expires_at) values(s.id,next_hash,expiry);
  update private.auth_sessions set expires_at=expiry where id=s.id;
  account:=s.account_id; sid:=s.id; initial:=false;
end $$;

create function private.admin_password_state(t timestamptz,initial boolean,
    out actual text,out temporary text,out verified timestamptz)
  language plpgsql volatile security definer set search_path='' as $$
declare s private.auth_sessions;
begin
  s:=private.admin_actor(t,initial);
  select a.password_hash,a.temporary_hash,s.password_verified_at into actual,temporary,verified
    from private.accounts a where a.id=s.account_id;
end $$;

create function private.admin_password(t timestamptz,initial boolean,expected text,h text,window_seconds int)
  returns void language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions;
begin
  if initial is null or h is null or h='' or window_seconds is null or window_seconds<=0 then
    raise exception '입력 오류' using errcode='GA002';
  end if;
  perform private.lock_account((select user_id from private.request_actor()));
  s:=private.admin_actor(t,initial);
  if not initial and (s.password_verified_at is null or s.password_verified_at>t
      or s.password_verified_at<=t-make_interval(secs=>window_seconds)) then
    raise exception '재인증 필요' using errcode='GA003';
  end if;
  update private.accounts set password_hash=h,password_changed_at=t,temporary_hash=null,
    temporary_until=null,temporary_used_at=null where id=s.account_id and coalesce(temporary_hash,password_hash)=expected
    and initial=(temporary_used_at is not null);
  if not found then raise exception '비밀번호 변경됨' using errcode='GA005'; end if;
  delete from private.auth_sessions where account_id=s.account_id and (initial or id<>s.id);
  if not initial then update private.auth_sessions set password_verified_at=null where id=s.id; end if;
end $$;

create function private.admin_logout(t timestamptz) returns void
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions;
begin
  s:=private.admin_actor(t,null);
  delete from private.auth_sessions where id=s.id;
end $$;

create function private.admin_identity(t timestamptz,out account_id uuid,out login_id text,out app_admin boolean)
  language plpgsql volatile security definer set search_path='' as $$
declare s private.auth_sessions;
begin
  s:=private.admin_actor(t,false);
  select k.id,k.login_id,exists(select 1 from private.app_admins p where p.account_id=k.id and p.revoked_at is null)
    into account_id,login_id,app_admin from private.accounts k where k.id=s.account_id;
end $$;
create function private.admin_centers(t timestamptz)
  returns table(center_id uuid,center_name text,admin_id uuid,role text)
  language plpgsql volatile security definer set search_path='' as $$
declare s private.auth_sessions;
begin
  s:=private.admin_actor(t,false);
  return query select c.id,c.name,a.id,m.role from private.admin_memberships m
    join app.center_admins a on a.center_id=m.center_id and a.auth_user_id=m.account_id and a.revoked_at is null
    join app.centers c on c.id=m.center_id
    where m.account_id=s.account_id and m.active
      and not exists(select 1 from private.app_admins p where p.account_id=s.account_id);
end $$;

grant execute on function private.admin_begin(text,bytea,boolean,timestamptz,int,int,int,int),
  private.admin_fail(uuid,boolean,timestamptz,int,int,int,int),
  private.admin_finish(uuid,text,boolean,bytea,timestamptz,int),
  private.admin_touch(timestamptz),private.admin_rotate(bytea,bytea,timestamptz,int),
  private.admin_password_state(timestamptz,boolean),private.admin_password(timestamptz,boolean,text,text,int),
  private.admin_logout(timestamptz),private.admin_identity(timestamptz),private.admin_centers(timestamptz) to gym_app;

-- V2의 두 진입점은 회원 전용이다. 사용된 관리자 토큰을 회원 API에 보내도 관리자 세션을 지우지 않는다.
create or replace function private.auth_current_session(p_now timestamptz, p_audience text)
  returns table (account_id uuid, session_id uuid, account_kind text, otp_purpose text,
                 otp_verified_at timestamptz, password_verified_at timestamptz, session_expires_at timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.auth_sessions;
  v_kind text;
begin
  if p_audience is distinct from 'member_app' then raise exception '회원 전용' using errcode='GA001'; end if;
  s := private.auth_actor_session(p_now, p_audience, false);
  select a.kind into v_kind from private.accounts a where a.id = s.account_id;
  if v_kind is null or (p_audience = 'member_app' and v_kind <> 'member') then
    raise exception 'auth_current_session: 계정 종류 불일치' using errcode = 'GA001';
  end if;
  if s.last_active_at < p_now - interval '1 minute' then
    update private.auth_sessions set last_active_at = p_now where id = s.id;
  end if;
  return query select s.account_id, s.id, v_kind, s.otp_purpose, s.otp_verified_at, s.password_verified_at, s.expires_at;
end $$;
create or replace function private.auth_rotate_refresh(
    p_token_hash bytea, p_new_hash bytea, p_now timestamptz, p_ttl_seconds integer)
  returns table (result text, account_id uuid, session_id uuid, session_expires_at timestamptz)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  t private.auth_refresh_tokens;
  s private.auth_sessions;
  v_expires timestamptz;
  v_marked integer;
begin
  if p_token_hash is null or p_new_hash is null or p_now is null or p_ttl_seconds is null or p_ttl_seconds <= 0 then
    raise exception 'auth_rotate_refresh: 인자 오류' using errcode = 'GA002';
  end if;
  -- 잠금 없이 읽는다(UPDATE 정책 used_at IS NULL 이 FOR UPDATE 에도 적용되어 쓰인 토큰이 보이지 않게 되므로).
  select r.* into t from private.auth_refresh_tokens r join private.auth_sessions u on u.id=r.session_id
    where r.token_hash=p_token_hash and u.audience='member_app';
  if t.id is null then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if t.used_at is not null then
    delete from private.auth_sessions x where x.id = t.session_id;
    return query select 'reused'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  select * into s from private.auth_sessions x where x.id = t.session_id for update;
  if s.id is null or t.expires_at <= p_now or s.expires_at <= p_now or s.audience <> 'member_app' then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  v_expires := p_now + pg_catalog.make_interval(secs => p_ttl_seconds);
  -- 조건부 갱신으로 한 번만 쓴다. 동시에 같은 토큰을 쓴 다른 요청이 먼저 커밋했으면 0건이고 재사용으로 본다.
  update private.auth_refresh_tokens set used_at = p_now where id = t.id and used_at is null;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    delete from private.auth_sessions x where x.id = t.session_id;
    return query select 'reused'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  insert into private.auth_refresh_tokens (session_id, token_hash, expires_at) values (s.id, p_new_hash, v_expires);
  update private.auth_sessions set expires_at = v_expires, last_active_at = p_now where id = s.id;
  return query select 'ok'::text, s.account_id, s.id, v_expires;
end $$;

reset role;
set role gym_deploy;
revoke create on schema private from gym_auth;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set false', current_user);
end $$;
