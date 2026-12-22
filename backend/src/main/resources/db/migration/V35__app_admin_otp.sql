-- V35. 앱 관리자 로그인의 인증 앱(TOTP) 확인, 기기 교체, 서버 초기화, 보안 기록(07 12.5절, U53·56, N-20).
-- · 앱 관리자는 비밀번호가 맞아도 세션을 받지 않는다. 5분짜리 로그인 시도(42)를 받고 번호까지 맞아야 세션이 열린다.
-- · 앱 관리자 세션에는 번호 확인 시각(app_otp_at)이 있어야 한다. 없는 세션은 admin_live가 무효로 본다. V35 전의 세션은 지운다.
-- · 비밀값은 Spring이 AES-256-GCM으로 암호화해 넘긴다. DB는 열쇠를 모르고 암호문과 열쇠 번호만 둔다.
-- · 비교는 V18과 같이 예약 → 거래 밖 비교 → 확정이다. 확정은 계정 잠금 뒤 시도·버전·쓴 번호를 다시 검사한다.
-- · 잠금 순서: 계정 → 아이디 → IP → 세션 → 35 → 42·43. 여러 행을 함께 닫는 일은 계정 잠금 뒤에만 한다.
-- · 직원과 회원의 로그인은 바꾸지 않는다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_auth_prune, gym_op_bootstrap to %I with inherit false, set true',current_user);
end $$;

-- 1. 표 41~44.
set role gym_deploy;
grant create on schema private to gym_auth, gym_auth_prune;

-- 41 현재 등록. 서버 초기화는 비밀값만 지우고 버전은 이어 간다.
create table private.admin_otp (
  account_id uuid primary key references private.accounts(id),
  version integer not null check (version>0),
  secret bytea check (octet_length(secret)=48), -- nonce 12 + 암호문 20 + 인증값 16
  key_no integer check (key_no>0),
  last_step bigint check (last_step>=0),        -- 마지막으로 쓴 번호의 30초 구간. 같거나 이른 구간의 번호는 다시 받지 않는다
  registered_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint admin_otp_registered_check check (num_nonnulls(secret,key_no,last_step,registered_at) in (0,4))
);
comment on table private.admin_otp is '41 앱 관리자 인증 앱 등록. 비밀값은 암호문만 둔다';

-- 42 비밀번호를 통과한 로그인 시도. 등록 전(enroll)이면 확인하지 않은 QR의 비밀값도 여기 둔다.
create table private.admin_otp_challenges (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references private.accounts(id),
  qualification_id uuid not null,
  step text not null check (step in ('enroll','verify')),
  version integer not null check (version>=0), -- 발급 때의 41 버전. 등록이 없었으면 0
  browser_hash bytea not null check (octet_length(browser_hash)=32),
  state text not null default 'open' check (state in ('open','closed')),
  secret bytea check (octet_length(secret)=48),
  key_no integer check (key_no>0),
  expires_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint admin_otp_challenges_sealed_check check ((secret is null)=(key_no is null)
    and (secret is null or (step='enroll' and state='open')))
);
comment on table private.admin_otp_challenges is '42 앱 관리자 로그인 시도. 업무 세션이 아니다';
create index admin_otp_challenges_account_idx on private.admin_otp_challenges(account_id);
create index admin_otp_challenges_browser_idx on private.admin_otp_challenges(browser_hash);
create index admin_otp_challenges_expires_idx on private.admin_otp_challenges(expires_at);

-- 43 기기 교체. 완료·취소 결과는 세션이 끝난 뒤에도 본인이 확인하므로 세션 FK를 두지 않고 삭제 트리거로 후보만 닫는다.
create table private.admin_otp_replacements (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  account_id uuid not null references private.accounts(id),
  qualification_id uuid not null,
  session_id uuid not null,
  version integer not null check (version>0), -- 시작할 때의 41 버전. 완료하면 41은 이 값 + 1이다
  state text not null default 'pending' check (state in ('pending','completed','cancelled','expired')),
  secret bytea check (octet_length(secret)=48),
  key_no integer check (key_no>0),
  expires_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint admin_otp_replacements_sealed_check check (
    (state='pending')=(secret is not null) and (secret is null)=(key_no is null))
);
comment on table private.admin_otp_replacements is '43 인증 앱 기기 교체';
create unique index admin_otp_replacements_pending on private.admin_otp_replacements(account_id) where state='pending';
create index admin_otp_replacements_latest on private.admin_otp_replacements(account_id,seq desc);
create index admin_otp_replacements_session_idx on private.admin_otp_replacements(session_id) where state='pending';
create index admin_otp_replacements_expires_idx on private.admin_otp_replacements(expires_at);

-- 44 앱 관리자 보안 기록(추가형, 1년). 아이디·IP·번호·비밀값은 두지 않는다. 없는 아이디와 직원의 시도도 남기지 않는다.
create table private.admin_security_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null,
  account_id uuid not null references private.accounts(id),
  qualification_id uuid not null,
  operation text not null check (operation in ('login_password','otp_qr','otp_enroll','login_otp','login_lock',
    'replace_start','replace_confirm','replace_cancel','replace_lock','server_recover','server_reset_otp')),
  outcome text not null check (outcome in ('success','failure'))
);
comment on table private.admin_security_events is '44 앱 관리자 로그인·인증 앱·서버 복구 기록';
create index admin_security_events_account_idx on private.admin_security_events(account_id,occurred_at desc,id desc);
create index admin_security_events_time_idx on private.admin_security_events(occurred_at);

do $$ declare x text; begin
  foreach x in array array['admin_otp','admin_otp_challenges','admin_otp_replacements','admin_security_events'] loop
    execute format('alter table private.%I enable row level security',x);
    execute format('alter table private.%I force row level security',x);
    execute format('revoke all on private.%I from public',x);
    if x<>'admin_security_events' then
      execute format('create trigger %I before insert or update on private.%I for each row execute function private.set_row_timestamps()',
        x||'_set_row_timestamps',x);
    end if;
  end loop;
end $$;

grant select, insert(account_id,version,secret,key_no,last_step,registered_at),
  update(version,secret,key_no,last_step,registered_at) on private.admin_otp to gym_auth;
create policy admin_otp_read on private.admin_otp for select to gym_auth using (true);
create policy admin_otp_add on private.admin_otp for insert to gym_auth with check (version=1 and secret is not null);
create policy admin_otp_change on private.admin_otp for update to gym_auth using (true) with check (true);

grant select, insert(account_id,qualification_id,step,version,browser_hash,expires_at), update(state,secret,key_no)
  on private.admin_otp_challenges to gym_auth;
create policy admin_otp_challenge_read on private.admin_otp_challenges for select to gym_auth using (true);
create policy admin_otp_challenge_add on private.admin_otp_challenges for insert to gym_auth with check (state='open' and secret is null);
create policy admin_otp_challenge_change on private.admin_otp_challenges for update to gym_auth using (state='open') with check (true);

grant select, insert(account_id,qualification_id,session_id,version,secret,key_no,expires_at), update(state,secret,key_no)
  on private.admin_otp_replacements to gym_auth;
create policy admin_otp_replacement_read on private.admin_otp_replacements for select to gym_auth using (true);
create policy admin_otp_replacement_add on private.admin_otp_replacements for insert to gym_auth with check (state='pending');
create policy admin_otp_replacement_change on private.admin_otp_replacements for update to gym_auth
  using (state='pending') with check (state<>'pending');

grant insert(occurred_at,account_id,qualification_id,operation,outcome) on private.admin_security_events to gym_auth;
create policy admin_security_event_add on private.admin_security_events for insert to gym_auth with check (
  exists(select 1 from private.app_admins p where p.account_id=admin_security_events.account_id
    and p.qualification_id=admin_security_events.qualification_id and p.revoked_at is null));

-- 정리 소유자는 시각과 상태만 읽는다. 1년은 한국 달력으로 센다.
grant select(id,state,expires_at), update(state,secret,key_no), delete on private.admin_otp_challenges to gym_auth_prune;
create policy admin_otp_challenge_prune_read on private.admin_otp_challenges for select to gym_auth_prune
  using (expires_at<=statement_timestamp());
create policy admin_otp_challenge_prune_close on private.admin_otp_challenges for update to gym_auth_prune
  using (expires_at<=statement_timestamp()) with check (state='closed');
create policy admin_otp_challenge_prune_delete on private.admin_otp_challenges for delete to gym_auth_prune
  using (expires_at<=statement_timestamp()-interval '24 hours');
grant select(id,state,expires_at), update(state,secret,key_no), delete on private.admin_otp_replacements to gym_auth_prune;
create policy admin_otp_replacement_prune_read on private.admin_otp_replacements for select to gym_auth_prune
  using (expires_at<=statement_timestamp());
create policy admin_otp_replacement_prune_close on private.admin_otp_replacements for update to gym_auth_prune
  using (state='pending' and expires_at<=statement_timestamp()) with check (state='expired');
create policy admin_otp_replacement_prune_delete on private.admin_otp_replacements for delete to gym_auth_prune
  using (expires_at<=(statement_timestamp() at time zone 'Asia/Seoul'-interval '1 year') at time zone 'Asia/Seoul');
grant select(id,occurred_at), delete on private.admin_security_events to gym_auth_prune;
create policy admin_security_event_prune_read on private.admin_security_events for select to gym_auth_prune
  using (occurred_at<=(statement_timestamp() at time zone 'Asia/Seoul'-interval '1 year') at time zone 'Asia/Seoul');
create policy admin_security_event_prune_delete on private.admin_security_events for delete to gym_auth_prune
  using (occurred_at<=(statement_timestamp() at time zone 'Asia/Seoul'-interval '1 year') at time zone 'Asia/Seoul');

-- 2. 32에 번호 확인 시각, 35에 교체 실패. 교체 실패는 같은 세션의 비밀번호 확인(D-4) 실패와 따로 센다.
alter table private.auth_sessions add column app_otp_at timestamptz,
  add constraint auth_sessions_app_otp_check check (app_otp_at is null or audience='admin_web');
grant insert(app_otp_at) on private.auth_sessions to gym_auth;
alter policy admin_sessions_insert on private.auth_sessions with check (audience='admin_web' and otp_purpose is null
  and password_verified_at is null and exists(select 1 from private.accounts a where a.id=account_id and a.kind='admin')
  and (app_otp_at is not null)=exists(select 1 from private.app_admins p
    where p.account_id=auth_sessions.account_id and p.revoked_at is null));
alter table private.password_failures drop constraint password_failures_kind_check,
  add constraint password_failures_kind_check check (
    (kind='login' and login_id is null and session_id is null)
 or (kind in ('password_check','otp_replace') and login_id is null and session_id is not null and phone is null and client_ip_hash is null)
 or (kind='admin_login' and phone is null and session_id is null and client_ip_hash is not null
     and (login_id is null or login_id collate "C" ~ '^[a-z0-9._-]{4,30}$')));
reset role;

set role gym_auth;
-- 번호를 확인하지 않고 연 앱 관리자 세션을 끝낸다. 갱신 토큰도 함께 사라진다. 앱 관리자 계정과 비밀번호는 그대로다.
delete from private.auth_sessions where account_id in (select account_id from private.app_admins);

create or replace function private.admin_live(s private.auth_sessions,t timestamptz) returns boolean
  language sql stable security invoker set search_path='' as $$
  select coalesce(s.audience='admin_web' and s.expires_at>t and private.admin_enabled(s.account_id)
    and case when exists(select 1 from private.app_admins a where a.account_id=s.account_id and a.revoked_at is null)
      then s.app_otp_at is not null and s.last_active_at+interval '1 hour'>t
      else s.last_active_at+interval '8 hours'>t end,false)
$$;

-- 3. 내부 도우미.
create function private.app_qualification(u uuid) returns uuid
  language sql stable security invoker set search_path='' as $$
  select p.qualification_id from private.app_admins p where p.account_id=u and p.revoked_at is null
$$;
-- 앱 관리자가 아니면 아무것도 남기지 않는다.
create function private.app_security_event(u uuid,op text,ok boolean,t timestamptz) returns void
  language sql volatile security invoker set search_path='' as $$
  insert into private.admin_security_events(occurred_at,account_id,qualification_id,operation,outcome)
    select t,p.account_id,p.qualification_id,op,case when ok then 'success' else 'failure' end
      from private.app_admins p where p.account_id=u and p.revoked_at is null
$$;
-- 계정 잠금 뒤에만 부른다. one이 있으면 그 시도만, 없으면 계정의 모든 시도를 닫는다.
create function private.app_otp_close(u uuid,one uuid) returns void
  language sql volatile security invoker set search_path='' as $$
  update private.admin_otp_challenges set state='closed',secret=null,key_no=null
    where account_id=u and state='open' and (one is null or id=one)
$$;
-- 만료를 먼저 본다. 끝난 시도와 등록·자격이 바뀐 시도는 구별하지 않는다.
create function private.app_otp_state(c private.admin_otp_challenges,t timestamptz) returns text
  language sql stable security invoker set search_path='' as $$
  select case when c.expires_at<=t then 'expired'
    when c.state='open' and private.app_qualification(c.account_id)=c.qualification_id
      and coalesce((select o.version from private.admin_otp o where o.account_id=c.account_id),0)=c.version then 'ok'
    else 'closed' end
$$;
-- 로그인 잠금. 아이디가 잠기면 그 아이디의 모든 시도, IP만 막히면 이 시도만 닫는다. 계정 잠금 뒤에 부른다.
create function private.app_login_locked(u uuid,login text,challenge uuid,t timestamptz,attempts int,seconds int,ip_window int,ip_max int)
  returns void language plpgsql volatile security invoker set search_path='' as $$
begin
  if private.admin_retry(login,null,null,t,attempts,seconds,ip_window,ip_max,false) is null then
    if challenge is not null then perform private.app_otp_close(u,challenge); end if;
    perform private.app_security_event(u,'login_lock',false,t);
  else
    perform private.app_otp_close(u,null);
    -- 함께 비교하던 요청이 남아 있으면 마지막 요청이 한 번만 적는다.
    if not exists(select 1 from private.password_failures f where f.kind='admin_login' and f.login_id=login
        and f.status='pending' and f.cleared_at is null) then
      perform private.app_security_event(u,'login_lock',false,t);
    end if;
  end if;
end $$;
create function private.app_replace_retry(sid uuid,t timestamptz,attempts int,seconds int,clear_old boolean) returns integer
  language plpgsql volatile security invoker set search_path='' as $$
declare n int; last_failure timestamptz; until_at timestamptz;
begin
  select count(*),max(f.failed_at) into n,last_failure from private.password_failures f
    where f.kind='otp_replace' and f.session_id=sid and f.cleared_at is null;
  if n<attempts then return null; end if;
  until_at:=last_failure+make_interval(secs=>seconds);
  if until_at>t then return ceil(extract(epoch from until_at-t))::integer; end if;
  if clear_old then
    update private.password_failures f set cleared_at=greatest(t,f.failed_at)
      where f.kind='otp_replace' and f.session_id=sid and f.cleared_at is null;
  end if;
  return null;
end $$;
-- 번호 확인까지 마친 앱 관리자 본인. 세션 행을 잠근다.
create function private.app_otp_actor(t timestamptz) returns private.auth_sessions
  language plpgsql volatile security invoker set search_path='' as $$
declare s private.auth_sessions;
begin
  s:=private.admin_actor(t,false);
  if private.app_qualification(s.account_id) is null then raise exception '앱 관리자 전용' using errcode='GA004'; end if;
  return s;
end $$;

-- 세션이 끝나면 그 세션의 교체 후보와 비밀값도 지운다.
create function private.close_otp_replacement() returns trigger
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
begin
  update private.admin_otp_replacements set state='cancelled',secret=null,key_no=null
    where session_id=old.id and state='pending';
  return null;
end $$;
grant execute on function private.close_otp_replacement() to gym_deploy;
reset role;
set role gym_deploy;
create trigger auth_sessions_close_otp after delete on private.auth_sessions
  for each row when (old.audience='admin_web') execute function private.close_otp_replacement();
reset role;
set role gym_auth;
revoke execute on function private.close_otp_replacement() from gym_deploy;

create or replace function private.rotate_app_qualification() returns trigger
  language plpgsql security definer set search_path='' set lock_timeout='2s' as $$
begin
  perform private.lock_account(old.account_id);
  delete from private.auth_sessions where account_id=old.account_id;
  perform private.app_otp_close(old.account_id,null);
  if tg_op='DELETE' then return old; end if;
  if new.revoked_at is null then new.qualification_id:=gen_random_uuid(); end if;
  return new;
end $$;

-- 4. 비밀번호 단계. admin_fail은 앱 관리자의 실패·잠금 기록과 시도 폐기만 더했다.
create or replace function private.admin_fail(attempt uuid,checking boolean,t timestamptz,
    attempts int,seconds int,ip_window int,ip_max int) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; f private.password_failures; u uuid; retry int;
begin
  if checking then s:=private.admin_actor(t,false);
  else
    select k.id into u from private.password_failures x join private.accounts k on k.login_id=x.login_id
      where x.id=attempt and private.app_qualification(k.id) is not null;
    if u is not null then perform private.lock_account(u); end if;
  end if;
  update private.password_failures x set status='failed'
    where x.id=attempt and x.status='pending'
     and ((not checking and x.kind='admin_login') or (checking and x.kind='password_check' and x.session_id=s.id))
    returning * into f;
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  retry:=private.admin_retry(f.login_id,f.client_ip_hash,s.id,t,attempts,seconds,ip_window,ip_max,false);
  if u is not null then
    perform private.app_security_event(u,'login_password',false,t);
    if retry is not null then
      perform private.app_login_locked(u,f.login_id,null,t,attempts,seconds,ip_window,ip_max);
    end if;
  end if;
  return retry;
end $$;

-- 앱 관리자에게는 세션 대신 로그인 시도를 준다. 실패 횟수도 지우지 않는다. 직원과 D-4의 처리는 V18과 같다.
drop function private.admin_finish(uuid,text,boolean,bytea,timestamptz,int);
create function private.admin_finish(attempt uuid,expected text,checking boolean,refresh_hash bytea,
    t timestamptz,ttl int,browser bytea,old_browser bytea,otp_ttl int,
    out account uuid,out sid uuid,out initial boolean,
    out ref uuid,out stage text,out until_at timestamptz,out cipher bytea,out key_ref int)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; f private.password_failures; k private.accounts; u uuid; q uuid; o private.admin_otp;
begin
  if expected is null or t is null or checking is null or ttl is null or ttl<=0
    or (not checking and (octet_length(browser) is distinct from 32 or coalesce(otp_ttl,0)<=0)) then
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
  q:=private.app_qualification(u);
  if q is not null and k.temporary_hash is not null then return; end if;
  account:=u;
  initial:=k.temporary_hash is not null;
  if not checking and old_browser is not null then
    -- 같은 브라우저의 이전 시도를 대체한다.
    update private.admin_otp_challenges set state='closed',secret=null,key_no=null where browser_hash=old_browser and state='open';
  end if;
  if not checking and q is not null then
    select * into o from private.admin_otp x where x.account_id=u;
    stage:=case when o.secret is null then 'enroll' else 'verify' end;
    cipher:=o.secret; key_ref:=o.key_no;
    until_at:=t+make_interval(secs=>otp_ttl);
    insert into private.admin_otp_challenges(account_id,qualification_id,step,version,browser_hash,expires_at)
      values(u,q,stage,coalesce(o.version,0),browser,until_at) returning id into ref;
    perform private.app_security_event(u,'login_password',true,t);
    return;
  end if;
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

-- 비밀번호가 바뀌면 이전 비밀번호로 시작한 로그인 시도도 끝낸다. 나머지는 V18과 같다.
create or replace function private.admin_password(t timestamptz,initial boolean,expected text,h text,window_seconds int)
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
  perform private.app_otp_close(s.account_id,null);
end $$;

-- 5. 로그인의 번호 단계. 거절도 커밋해야 하므로 오류 대신 result로 알린다.
--    ok, denied(다른 브라우저·단계·없는 시도), expired, closed(끝남·교체됨·버전 경합), locked, invalid(번호 불일치).
--    reserve=false는 QR 발급 전 확인이다. 비교하지 않으므로 예약하지 않는다.
create function private.app_otp_begin(challenge uuid,browser bytea,ip bytea,reserve boolean,t timestamptz,
    attempts int,seconds int,ip_window int,ip_max int,
    out result text,out wait int,out attempt uuid,out account uuid,out login text,out stage text,
    out cipher bytea,out key_ref int,out used_step bigint)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare c private.admin_otp_challenges; id_name text;
begin
  if challenge is null or octet_length(browser) is distinct from 32 or octet_length(ip) is distinct from 32 or reserve is null
    or t is null or not coalesce(attempts>0 and seconds>0 and ip_window>0 and ip_max>0,false) then
    raise exception '시도 입력 오류' using errcode='GA002';
  end if;
  select * into c from private.admin_otp_challenges x where x.id=challenge and x.browser_hash=browser;
  if c.id is null then result:='denied'; return; end if;
  select k.login_id into id_name from private.accounts k where k.id=c.account_id;
  perform pg_advisory_xact_lock(private.lock_namespace('admin_id'),hashtext(id_name));
  perform pg_advisory_xact_lock(private.lock_namespace('admin_ip'),private.hash_lock_key(ip));
  wait:=private.admin_retry(id_name,ip,null,t,attempts,seconds,ip_window,ip_max,true);
  if wait is not null then
    result:='locked';
    perform private.app_otp_close(c.account_id,c.id);
    return;
  end if;
  select * into c from private.admin_otp_challenges x where x.id=challenge;
  result:=private.app_otp_state(c,t);
  if result<>'ok' then
    perform private.app_otp_close(c.account_id,c.id);
    return;
  end if;
  if reserve then
    if c.step='enroll' then
      cipher:=c.secret; key_ref:=c.key_no; used_step:=-1;
    else
      select o.secret,o.key_no,o.last_step into cipher,key_ref,used_step from private.admin_otp o where o.account_id=c.account_id;
    end if;
  end if;
  -- 등록된 계정은 QR을 받을 수 없고, QR을 받기 전에는 번호를 확인할 수 없다.
  if (not reserve and c.step<>'enroll') or (reserve and cipher is null) then result:='denied'; return; end if;
  account:=c.account_id; login:=id_name; stage:=c.step;
  if reserve then
    insert into private.password_failures(kind,login_id,client_ip_hash,failed_at) values('admin_login',id_name,ip,t)
      returning id into attempt;
  end if;
end $$;

-- 새 QR의 비밀값. 다시 받으면 이전 값을 덮어쓰고 기한은 그대로다.
create function private.app_otp_candidate(challenge uuid,browser bytea,cipher bytea,key_ref int,t timestamptz,
    out result text,out until_at timestamptz)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare c private.admin_otp_challenges; u uuid;
begin
  if cipher is null or key_ref is null or t is null then raise exception '등록 입력 오류' using errcode='GA002'; end if;
  select x.account_id into u from private.admin_otp_challenges x where x.id=challenge and x.browser_hash=browser and x.step='enroll';
  if u is null then result:='denied'; return; end if;
  perform private.lock_account(u);
  select * into c from private.admin_otp_challenges x where x.id=challenge;
  result:=private.app_otp_state(c,t);
  if result<>'ok' then return; end if;
  update private.admin_otp_challenges set secret=cipher,key_no=key_ref where id=c.id;
  until_at:=c.expires_at;
  perform private.app_security_event(u,'otp_qr',true,t);
end $$;

-- counted=false는 비교하지 못한 예약의 해제다(열쇠 오류).
create function private.app_otp_fail(attempt uuid,challenge uuid,counted boolean,t timestamptz,
    attempts int,seconds int,ip_window int,ip_max int) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare c private.admin_otp_challenges; f private.password_failures; retry int;
begin
  select * into c from private.admin_otp_challenges x where x.id=challenge;
  if c.id is null or counted is null or t is null then raise exception '시도 입력 오류' using errcode='GA002'; end if;
  perform private.lock_account(c.account_id);
  if not counted then
    delete from private.password_failures x where x.id=attempt and x.kind='admin_login' and x.status='pending';
    return null;
  end if;
  update private.password_failures x set status='failed' where x.id=attempt and x.kind='admin_login' and x.status='pending'
    and x.login_id=(select k.login_id from private.accounts k where k.id=c.account_id) returning * into f;
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  perform private.app_security_event(c.account_id,case c.step when 'enroll' then 'otp_enroll' else 'login_otp' end,false,t);
  retry:=private.admin_retry(f.login_id,f.client_ip_hash,null,t,attempts,seconds,ip_window,ip_max,false);
  if retry is not null then
    perform private.app_login_locked(c.account_id,f.login_id,c.id,t,attempts,seconds,ip_window,ip_max);
  end if;
  return retry;
end $$;

-- 번호 소진, 등록 확정, 실패 해제, 세션 발급, 기록을 한 거래로 끝낸다.
-- checked는 Spring이 대조한 암호문이다. 그사이 QR을 다시 받았으면 이전 QR의 번호로 등록하지 않는다.
-- cipher·key_ref는 열쇠를 바꾼 뒤 새 열쇠로 다시 암호화한 값이다. 바꿀 필요가 없으면 NULL이다.
create function private.app_otp_finish(attempt uuid,challenge uuid,browser bytea,number_step bigint,checked bytea,
    cipher bytea,key_ref int,refresh_hash bytea,t timestamptz,ttl int,attempts int,seconds int,ip_window int,ip_max int,
    out result text,out wait int,out account uuid,out sid uuid)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare c private.admin_otp_challenges; o private.admin_otp; u uuid; id_name text;
begin
  if number_step is null or number_step<0 or checked is null or (cipher is null)<>(key_ref is null)
    or octet_length(refresh_hash) is distinct from 32 or t is null or coalesce(ttl,0)<=0 then
    raise exception '시도 입력 오류' using errcode='GA002';
  end if;
  select x.account_id,k.login_id into u,id_name from private.admin_otp_challenges x join private.accounts k on k.id=x.account_id
    where x.id=challenge and x.browser_hash=browser;
  if u is null then raise exception '시도 없음' using errcode='GA002'; end if;
  perform private.lock_account(u);
  perform pg_advisory_xact_lock(private.lock_namespace('admin_id'),hashtext(id_name));
  select * into c from private.admin_otp_challenges x where x.id=challenge for update;
  -- 닫힌 행은 UPDATE 정책에 걸려 FOR UPDATE로 보이지 않는다.
  if c.id is null then result:='closed'; else result:=private.app_otp_state(c,t); end if;
  if result<>'ok' then
    delete from private.password_failures x where x.id=attempt and x.kind='admin_login' and x.status='pending';
    if c.id is not null then perform private.app_otp_close(u,c.id); end if;
    return;
  end if;
  select * into o from private.admin_otp x where x.account_id=u for update;
  if (c.step='enroll' and c.secret is distinct from checked) or (c.step='verify' and o.last_step>=number_step) then
    result:='invalid';
    wait:=private.app_otp_fail(attempt,c.id,true,t,attempts,seconds,ip_window,ip_max);
    return;
  end if;
  delete from private.password_failures x where x.id=attempt and x.kind='admin_login' and x.status='pending' and x.login_id=id_name;
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  if c.step='verify' then
    update private.admin_otp x set last_step=number_step,secret=coalesce(cipher,x.secret),key_no=coalesce(key_ref,x.key_no)
      where x.account_id=u;
    perform private.app_otp_close(u,c.id);
  else
    if o.account_id is null then
      insert into private.admin_otp(account_id,version,secret,key_no,last_step,registered_at)
        values(u,1,c.secret,c.key_no,number_step,t);
    else
      update private.admin_otp x set version=x.version+1,secret=c.secret,key_no=c.key_no,last_step=number_step,registered_at=t
        where x.account_id=u;
    end if;
    perform private.app_otp_close(u,null);
  end if;
  update private.password_failures x set cleared_at=greatest(t,x.failed_at)
    where x.kind='admin_login' and x.login_id=id_name and x.status='failed' and x.cleared_at is null;
  update private.accounts set last_sign_in_at=t where id=u;
  insert into private.auth_sessions(account_id,audience,last_active_at,expires_at,app_otp_at)
    values(u,'admin_web',t,t+make_interval(secs=>ttl),t) returning id into sid;
  insert into private.auth_refresh_tokens(session_id,token_hash,expires_at) values(sid,refresh_hash,t+make_interval(secs=>ttl));
  perform private.app_security_event(u,case c.step when 'enroll' then 'otp_enroll' else 'login_otp' end,true,t);
  account:=u;
end $$;

-- 6. 기기 교체. replacement가 NULL이면 시작(현재 비밀번호), 있으면 새 번호 확인이다.
create function private.app_replace_begin(replacement uuid,expected int,t timestamptz,attempts int,seconds int,
    out result text,out wait int,out attempt uuid,out account uuid,out login text,out password text,out cipher bytea,out key_ref int)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; r private.admin_otp_replacements;
begin
  if t is null or not coalesce(attempts>0 and seconds>0,false) or (replacement is null)<>(expected is null) then
    raise exception '교체 입력 오류' using errcode='GA002';
  end if;
  s:=private.app_otp_actor(t);
  wait:=private.app_replace_retry(s.id,t,attempts,seconds,true);
  if wait is not null then result:='locked'; return; end if;
  if replacement is null then
    select k.password_hash,k.login_id into password,login from private.accounts k where k.id=s.account_id;
  else
    select * into r from private.admin_otp_replacements x where x.id=replacement;
    if r.id is null or r.account_id<>s.account_id or r.session_id<>s.id then result:='denied'; return; end if;
    if r.state<>'pending' or r.expires_at<=t or r.version<>expected then result:='closed'; return; end if;
    cipher:=r.secret; key_ref:=r.key_no;
  end if;
  result:='ok'; account:=s.account_id;
  insert into private.password_failures(kind,session_id,failed_at) values('otp_replace',s.id,t) returning id into attempt;
end $$;

create function private.app_replace_fail(attempt uuid,counted boolean,confirming boolean,t timestamptz,attempts int,seconds int) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; retry int;
begin
  if counted is null or confirming is null then raise exception '교체 입력 오류' using errcode='GA002'; end if;
  s:=private.app_otp_actor(t);
  if not counted then
    delete from private.password_failures x where x.id=attempt and x.kind='otp_replace' and x.session_id=s.id and x.status='pending';
    return null;
  end if;
  update private.password_failures x set status='failed'
    where x.id=attempt and x.kind='otp_replace' and x.session_id=s.id and x.status='pending';
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  perform private.app_security_event(s.account_id,case when confirming then 'replace_confirm' else 'replace_start' end,false,t);
  retry:=private.app_replace_retry(s.id,t,attempts,seconds,false);
  if retry is not null then
    update private.admin_otp_replacements set state='cancelled',secret=null,key_no=null where session_id=s.id and state='pending';
    if not exists(select 1 from private.password_failures f where f.kind='otp_replace' and f.session_id=s.id
        and f.status='pending' and f.cleared_at is null) then
      perform private.app_security_event(s.account_id,'replace_lock',false,t);
    end if;
  end if;
  return retry;
end $$;

-- 비밀번호가 맞으면 계정의 이전 후보를 버리고 새 후보 하나를 둔다. 기존 등록은 그대로다.
create function private.app_replace_start(attempt uuid,expected text,cipher bytea,key_ref int,t timestamptz,ttl int,
    out result text,out ref uuid,out until_at timestamptz,out ver int)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; o private.admin_otp;
begin
  if expected is null or cipher is null or key_ref is null or coalesce(ttl,0)<=0 then
    raise exception '교체 입력 오류' using errcode='GA002';
  end if;
  perform private.lock_account((select user_id from private.request_actor()));
  s:=private.app_otp_actor(t);
  delete from private.password_failures x where x.id=attempt and x.kind='otp_replace' and x.session_id=s.id and x.status='pending';
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  select * into o from private.admin_otp x where x.account_id=s.account_id;
  if o.secret is null or not exists(select 1 from private.accounts k where k.id=s.account_id and k.password_hash=expected) then
    result:='closed'; return;
  end if;
  update private.admin_otp_replacements set state='cancelled',secret=null,key_no=null where account_id=s.account_id and state='pending';
  until_at:=t+make_interval(secs=>ttl); ver:=o.version;
  insert into private.admin_otp_replacements(account_id,qualification_id,session_id,version,secret,key_no,expires_at)
    values(s.account_id,private.app_qualification(s.account_id),s.id,ver,cipher,key_ref,until_at) returning id into ref;
  perform private.app_security_event(s.account_id,'replace_start',true,t);
  result:='ok';
end $$;

-- 등록 교체, 버전 증가, 번호 소진, 다른 세션과 로그인 시도 폐기를 한 거래로 끝낸다. 지금 세션은 남기고 수명을 늘리지 않는다.
create function private.app_replace_confirm(attempt uuid,replacement uuid,expected int,number_step bigint,t timestamptz,
    out result text,out ver int)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; r private.admin_otp_replacements;
begin
  if number_step is null or number_step<0 or expected is null then raise exception '교체 입력 오류' using errcode='GA002'; end if;
  perform private.lock_account((select user_id from private.request_actor()));
  s:=private.app_otp_actor(t);
  delete from private.password_failures x where x.id=attempt and x.kind='otp_replace' and x.session_id=s.id and x.status='pending';
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  select * into r from private.admin_otp_replacements x where x.id=replacement and x.session_id=s.id and x.state='pending' for update;
  if r.id is null or r.expires_at<=t or r.version<>expected or r.qualification_id<>private.app_qualification(s.account_id) then
    result:='closed'; return;
  end if;
  update private.admin_otp o set version=o.version+1,secret=r.secret,key_no=r.key_no,last_step=number_step,registered_at=t
    where o.account_id=s.account_id and o.version=r.version and o.secret is not null returning o.version into ver;
  if not found then result:='closed'; return; end if;
  update private.admin_otp_replacements set state='completed',secret=null,key_no=null where id=r.id;
  delete from private.auth_sessions where account_id=s.account_id and id<>s.id;
  update private.auth_sessions set password_verified_at=null where id=s.id;
  perform private.app_otp_close(s.account_id,null);
  update private.password_failures x set cleared_at=greatest(t,x.failed_at)
    where x.kind='otp_replace' and x.session_id=s.id and x.status='failed' and x.cleared_at is null;
  perform private.app_security_event(s.account_id,'replace_confirm',true,t);
  result:='ok';
end $$;

create function private.app_replace_cancel(replacement uuid,t timestamptz,out result text,out ver int)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; r private.admin_otp_replacements;
begin
  if replacement is null then raise exception '교체 입력 오류' using errcode='GA002'; end if;
  perform private.lock_account((select user_id from private.request_actor()));
  s:=private.app_otp_actor(t);
  select * into r from private.admin_otp_replacements x where x.id=replacement;
  if r.id is null or r.account_id<>s.account_id or r.session_id<>s.id then result:='denied'; return; end if;
  if r.state<>'pending' or r.expires_at<=t then result:='closed'; return; end if;
  update private.admin_otp_replacements set state='cancelled',secret=null,key_no=null where id=r.id;
  select o.version into ver from private.admin_otp o where o.account_id=s.account_id;
  perform private.app_security_event(s.account_id,'replace_cancel',true,t);
  result:='ok';
end $$;

create function private.app_otp_status(t timestamptz,out registered boolean,out ver int,out ref uuid,out phase text,out until_at timestamptz)
  language plpgsql volatile security definer set search_path='' as $$
declare s private.auth_sessions; r private.admin_otp_replacements;
begin
  s:=private.app_otp_actor(t);
  select o.secret is not null,o.version into registered,ver from private.admin_otp o where o.account_id=s.account_id;
  -- 번호를 확인한 세션에는 등록이 있어야 한다.
  if ver is null then raise exception '등록 없음'; end if;
  select * into r from private.admin_otp_replacements x where x.account_id=s.account_id order by x.seq desc limit 1;
  ref:=r.id;
  phase:=case when r.id is null then 'none' when r.state='pending' and r.expires_at<=t then 'expired' else r.state end;
  until_at:=case when phase='pending' then r.expires_at end;
end $$;

-- 7. 운영 CLI. reset_otp가 false인 복구는 등록을 그대로 둔다.
drop function private.bootstrap_app_admin(text,text,boolean);
create function private.bootstrap_app_admin(login text,h text,recover boolean,reset_otp boolean) returns uuid
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare u uuid; t timestamptz:=clock_timestamp();
begin
  if recover is null or reset_otp is null or (reset_otp and not recover) or h is null or h='' then
    raise exception '입력 오류' using errcode='GA002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('bootstrap'),0);
  if recover then
    select k.id into u from private.app_admins a join private.accounts k on k.id=a.account_id
      where a.revoked_at is null and k.login_id=login and k.kind='admin';
    if u is not null then perform private.lock_account(u); end if;
    if u is null or private.app_qualification(u) is null or (select count(*) from private.app_admins where revoked_at is null)<>1 then
      raise exception '단독 앱 관리자만 복구 가능' using errcode='GA005';
    end if;
    update private.accounts set password_hash=h,password_changed_at=t where id=u;
    delete from private.auth_sessions where account_id=u;
    perform private.app_otp_close(u,null);
    if reset_otp then
      update private.admin_otp_replacements set state='cancelled',secret=null,key_no=null where account_id=u and state='pending';
      update private.admin_otp o set version=o.version+1,secret=null,key_no=null,last_step=null,registered_at=null where o.account_id=u;
    end if;
    perform private.app_security_event(u,case when reset_otp then 'server_reset_otp' else 'server_recover' end,true,t);
  else
    if exists(select 1 from private.app_admins) then raise exception '최초 발급만 가능' using errcode='GA005'; end if;
    u := private.new_admin_account(login,h,false,t);
    insert into private.app_admins(account_id,granted_at) values(u,t);
  end if;
  return u;
end $$;
grant execute on function private.bootstrap_app_admin(text,text,boolean,boolean) to gym_op_bootstrap;

grant execute on function
  private.admin_finish(uuid,text,boolean,bytea,timestamptz,int,bytea,bytea,int),
  private.app_otp_begin(uuid,bytea,bytea,boolean,timestamptz,int,int,int,int),
  private.app_otp_candidate(uuid,bytea,bytea,int,timestamptz),
  private.app_otp_fail(uuid,uuid,boolean,timestamptz,int,int,int,int),
  private.app_otp_finish(uuid,uuid,bytea,bigint,bytea,bytea,int,bytea,timestamptz,int,int,int,int,int),
  private.app_replace_begin(uuid,int,timestamptz,int,int),private.app_replace_fail(uuid,boolean,boolean,timestamptz,int,int),
  private.app_replace_start(uuid,text,bytea,int,timestamptz,int),private.app_replace_confirm(uuid,uuid,int,bigint,timestamptz),
  private.app_replace_cancel(uuid,timestamptz),private.app_otp_status(timestamptz) to gym_app;
reset role;

-- 8. 매시 인증 정리에 41~44를 더한다. 만료된 비밀값은 다음 정리에서 지우고, 시도 행은 24시간, 교체와 기록은 1년 뒤 지운다.
set role gym_auth_prune;
create or replace function private.prune_auth(p_now timestamptz, p_retention_seconds bigint) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  cutoff timestamptz;
  year_ago timestamptz;
  n integer;
  changed integer;
begin
  perform private.require_job_context();
  if p_now is null or not pg_catalog.isfinite(p_now) or p_retention_seconds is null or p_retention_seconds < 604800 then
    raise exception '인증 보관 기간 오류' using errcode = 'GA002';
  end if;
  cutoff := least(p_now, statement_timestamp()) - pg_catalog.make_interval(secs => p_retention_seconds);
  year_ago := (least(p_now, statement_timestamp()) at time zone 'Asia/Seoul' - interval '1 year') at time zone 'Asia/Seoul';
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
  update private.admin_otp_challenges set state = 'closed', secret = null, key_no = null where state = 'open' and expires_at <= p_now;
  delete from private.admin_otp_challenges where expires_at <= p_now - interval '24 hours';
  get diagnostics changed = row_count;
  n := n + changed;
  update private.admin_otp_replacements set state = 'expired', secret = null, key_no = null where state = 'pending' and expires_at <= p_now;
  delete from private.admin_otp_replacements where expires_at <= year_ago;
  get diagnostics changed = row_count;
  n := n + changed;
  delete from private.admin_security_events where occurred_at <= year_ago;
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
revoke create on schema private from gym_auth, gym_auth_prune;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_auth_prune, gym_op_bootstrap to %I with inherit false, set false',current_user);
end $$;
