-- 관리자 계정·소속·발급. V16까지의 계정·A는 그대로 두고 역할을 추정하지 않는다.
do $$
declare a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '배포 계정 필요';
  end if;
  select * into a from pg_catalog.pg_roles where rolname='gym_op_bootstrap';
  if not found then
    create role gym_op_bootstrap nologin noinherit nobypassrls;
  elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreatedb or a.rolcreaterole then
    raise exception 'gym_op_bootstrap 역할 속성 오류';
  end if;
  execute format('grant gym_op_bootstrap to %I with inherit false, set false', current_user);
  execute format('grant gym_deploy, gym_auth, gym_admin_grant, gym_actor_check to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant usage on schema private to gym_op_bootstrap;
grant usage on schema app to gym_auth;
grant create on schema private to gym_auth, gym_admin_grant, gym_actor_check;

-- 37 앱 관리자 자격과 38 일반 소속. U를 새로 만들 때만 한쪽에 등록한다.
create table private.app_admins (
  account_id uuid primary key references private.accounts(id),
  granted_at timestamptz not null,
  revoked_at timestamptz check (revoked_at >= granted_at)
);
create table private.admin_memberships (
  account_id uuid primary key references private.accounts(id),
  center_id uuid not null references app.centers(id),
  role text not null check (role in ('head','coach')),
  active boolean not null default true check (active or role = 'coach')
);
create unique index one_center_head on private.admin_memberships(center_id) where role='head';
alter table private.app_admins enable row level security;
alter table private.app_admins force row level security;
alter table private.admin_memberships enable row level security;
alter table private.admin_memberships force row level security;
revoke all on private.app_admins,private.admin_memberships from public;
grant select, insert(account_id,granted_at) on private.app_admins to gym_auth;
grant select, insert(account_id,center_id,role), update(active) on private.admin_memberships to gym_auth;
create policy app_admin_read on private.app_admins for select to gym_auth using (true);
create policy app_admin_create on private.app_admins for insert to gym_auth with check (revoked_at is null);
create policy membership_read on private.admin_memberships for select to gym_auth using (true);
create policy membership_create on private.admin_memberships for insert to gym_auth with check (active);
create policy membership_state on private.admin_memberships for update to gym_auth using (role='coach') with check (role='coach');
grant select (account_id,center_id,active) on private.admin_memberships to gym_admin_grant;
create policy membership_grant_check on private.admin_memberships for select to gym_admin_grant using (active);
grant select (id,center_id,auth_user_id,revoked_at) on app.center_admins to gym_auth;
grant select (id,name) on app.centers to gym_auth;
create policy admin_self_read on app.center_admins for select to gym_auth
  using (auth_user_id=(select ra.user_id from private.request_actor() ra) and revoked_at is null);
create policy admin_center_read on app.centers for select to gym_auth
  using (exists(select 1 from app.center_admins a where a.center_id=centers.id));

-- 임시값이 있으면 이전 본 비밀번호는 재사용 대조에만 쓴다. 비활성화 시 임시값과 세션 모두 제거.
alter table private.accounts
  add column temporary_hash text,
  add column temporary_until timestamptz,
  add column temporary_used_at timestamptz,
  add constraint admin_temporary_check check (
    (temporary_hash is null and temporary_until is null and temporary_used_at is null)
    or (kind='admin' and temporary_hash is not null and temporary_until is not null
        and (temporary_used_at is null or temporary_used_at < temporary_until)));
alter table private.accounts add constraint admin_login_format
  check (login_id is null or login_id collate "C" ~ '^[a-z0-9._-]{4,30}$') not valid;
alter table private.auth_sessions add column initial_only boolean not null default false
  check (not initial_only or (audience='admin_web' and password_verified_at is null));
grant insert (login_id,password_hash,password_changed_at,temporary_hash,temporary_until),
      update (temporary_hash,temporary_until,temporary_used_at) on private.accounts to gym_auth;
grant insert (initial_only) on private.auth_sessions to gym_auth;
create policy admin_accounts_insert on private.accounts for insert to gym_auth
  with check (kind='admin' and (password_hash is null) <> (temporary_hash is null));
create policy admin_accounts_update on private.accounts for update to gym_auth using (kind='admin') with check (kind='admin');
create policy admin_sessions_insert on private.auth_sessions for insert to gym_auth
  with check (audience='admin_web' and otp_purpose is null and password_verified_at is null
              and exists(select 1 from private.accounts a where a.id=account_id and a.kind='admin'));

alter table private.password_failures add column login_id text;
alter table private.password_failures drop constraint password_failures_kind_check;
alter table private.password_failures add constraint password_failures_kind_check check (
    (kind='login' and login_id is null and session_id is null)
 or (kind='password_check' and login_id is null and session_id is not null and phone is null and client_ip_hash is null)
 or (kind='admin_login' and phone is null and session_id is null and client_ip_hash is not null
     and (login_id is null or login_id collate "C" ~ '^[a-z0-9._-]{4,30}$')));
create index admin_failure_idx on private.password_failures(login_id,failed_at)
  where kind='admin_login' and cleared_at is null;
grant insert(login_id) on private.password_failures to gym_auth;
create or replace function private.lock_namespace(p_name text) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select case p_name when 'account' then 72001 when 'request_key' then 72002 when 'otp_phone' then 72003
                     when 'login_phone' then 72004 when 'login_ip' then 72005 when 'otp_ip' then 72006
                     when 'push_token' then 72007 when 'phone_status' then 72008
                     when 'admin_id' then 72009 when 'admin_ip' then 72010 when 'bootstrap' then 72011 end
$$;
reset role;

-- O3도 이미 지정된 활성 소속만 허용한다. 회수는 기존과 같고 재부여 때 새 A가 필요하다.
set role gym_admin_grant;
create or replace function private.grant_admin(p_center_id uuid, p_user_id uuid, p_admin_id uuid) returns uuid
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
  if not exists(select 1 from private.admin_memberships m where m.account_id=p_user_id
               and m.center_id=p_center_id and m.active) then
    if not exists(select 1 from private.accounts k where k.id=p_user_id) then
      raise exception '없는 계정' using errcode='GA002';
    end if;
    raise exception '일치하는 소속 없음' using errcode='GA005';
  end if;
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

grant execute on function private.grant_admin(uuid,uuid,uuid) to gym_auth;
reset role;
set role gym_auth;

-- 기존 미분류 계정은 역할과 관계없이 새 로그인 대상에서 제외한다. A가 회수된 소속 계정은 AM2·빈 Y3만 가능하다.
create function private.admin_enabled(u uuid) returns boolean
  language sql stable security invoker set search_path='' as $$
  select exists(select 1 from private.accounts k where k.id=u and k.kind='admin')
    and (exists(select 1 from private.app_admins a where a.account_id=u and a.revoked_at is null)
      or exists(select 1 from private.admin_memberships m where m.account_id=u and m.active))
$$;

create function private.admin_live(s private.auth_sessions,t timestamptz) returns boolean
  language sql stable security invoker set search_path='' as $$
  select coalesce(s.audience='admin_web' and s.expires_at>t and private.admin_enabled(s.account_id)
    and s.last_active_at + case when exists(select 1 from private.app_admins a where a.account_id=s.account_id
      and a.revoked_at is null) then interval '1 hour' else interval '8 hours' end > t,false)
$$;

create function private.admin_head(t timestamptz,c uuid) returns boolean
  language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.request_actor() r
    join private.auth_sessions s on s.account_id=r.user_id and s.id=r.session_id
    join private.admin_memberships m on m.account_id=r.user_id
    where m.center_id=c and m.active and m.role='head' and not s.initial_only and private.admin_live(s,t)
      and not exists(select 1 from private.app_admins p where p.account_id=r.user_id))
$$;
grant execute on function private.admin_head(timestamptz,uuid) to gym_actor_check, gym_admin_read, gym_link_read, gym_result_read;

-- 인증 내부 전용. 로그인 성공·갱신과 별개로 모든 본인 변경에서 재검사한다.
create function private.admin_actor(t timestamptz,initial boolean) returns private.auth_sessions
  language plpgsql volatile security invoker set search_path='' as $$
declare s private.auth_sessions;
begin
  s := private.auth_actor_session(t,'admin_web',true);
  if not private.admin_live(s,t) then raise exception '세션 없음' using errcode='GA001'; end if;
  if initial is not null and s.initial_only <> initial then raise exception '변경 단계 오류' using errcode='GA004'; end if;
  return s;
end $$;

-- 업그레이드 이전 아이디(혼합 대소문자·공백 포함)도 재사용하지 않는다. 새 계정끼리의 경합은 기존 고유 인덱스가 보장한다.
create function private.new_admin_account(login text,h text,temporary boolean,t timestamptz) returns uuid
  language plpgsql volatile security invoker set search_path='' as $$
declare u uuid;
begin
  if login is null or login collate "C" !~ '^[a-z0-9._-]{4,30}$' or h is null or h='' or t is null then
    raise exception '관리자 입력 오류' using errcode='GA002';
  end if;
  if exists(select 1 from private.accounts k where lower(regexp_replace(k.login_id,'^\s+|\s+$','','g') collate "C")=login) then
    raise exception '아이디 중복' using errcode='GA005';
  end if;
  insert into private.accounts(kind,login_id,password_hash,password_changed_at,temporary_hash,temporary_until)
    values('admin',login,case when not temporary then h end,case when not temporary then t end,
            case when temporary then h end,case when temporary then t+interval '24 hours' end)
    returning id into u;
  return u;
exception when unique_violation then raise exception '아이디 중복' using errcode='GA005';
end $$;

-- 최초 발급·단독 복구만. 운영 CLI가 실제 실행 시 입력받아 해시를 넘긴다.
create function private.bootstrap_app_admin(login text,h text,recover boolean) returns uuid
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare u uuid; t timestamptz:=clock_timestamp();
begin
  if recover is null or h is null or h='' then raise exception '입력 오류' using errcode='GA002'; end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('bootstrap'),0);
  if recover then
    select k.id into u from private.app_admins a join private.accounts k on k.id=a.account_id
      where a.revoked_at is null and k.login_id=login and k.kind='admin';
    if u is null or (select count(*) from private.app_admins where revoked_at is null)<>1 then
      raise exception '단독 앱 관리자만 복구 가능' using errcode='GA005';
    end if;
    perform private.lock_account(u);
    update private.accounts set password_hash=h,password_changed_at=t where id=u;
    delete from private.auth_sessions where account_id=u;
  else
    if exists(select 1 from private.app_admins) then raise exception '최초 발급만 가능' using errcode='GA005'; end if;
    u := private.new_admin_account(login,h,false,t);
    insert into private.app_admins(account_id,granted_at) values(u,t);
  end if;
  return u;
end $$;
grant execute on function private.bootstrap_app_admin(text,text,boolean) to gym_op_bootstrap;

-- 공개 진입점 아님. 향후 AM·ST에서 성공 이력과 결과를 함께 저장할 때 호출한다.
-- 발급자 U를 먼저 잠근 뒤 세션·역할 및 현재 A를 확인한다. 대상은 새 계정 또는 하위 역할뿐이다.
create function private.check_issuer(c uuid,target_role text,t timestamptz) returns void
  language plpgsql volatile security invoker set search_path='' as $$
declare s private.auth_sessions;
begin
  perform private.lock_account((select user_id from private.request_actor()));
  s:=private.admin_actor(t,false);
  if target_role='head' and exists(select 1 from private.app_admins a where a.account_id=s.account_id and a.revoked_at is null)
     or target_role='coach' and private.admin_head(t,c)
        and exists(select 1 from app.center_admins a where a.center_id=c and a.auth_user_id=s.account_id and a.revoked_at is null)
  then return; end if;
  raise exception '발급 권한 없음' using errcode='GA004';
end $$;

create function private.issue_center_admin(c uuid,login text,target_role text,h text,t timestamptz) returns uuid
  language plpgsql volatile security invoker set search_path='' set lock_timeout='2s' as $$
declare u uuid;
begin
  perform private.check_issuer(c,target_role,t);
  u:=private.new_admin_account(login,h,true,t);
  insert into private.admin_memberships(account_id,center_id,role) values(u,c,target_role);
  perform private.grant_admin(c,u,gen_random_uuid());
  return u;
exception
  when unique_violation then raise exception '소속 중복' using errcode='GA005';
  when foreign_key_violation then raise exception '없는 센터' using errcode='GA002';
end $$;

-- reset은 활성 계정, deactivate/reactivate는 코치 전용이다. 비활성 상태에서는 본 비밀번호 대조도 하지 않는다.
create function private.reset_center_admin(c uuid,u uuid,action text,h text,t timestamptz) returns void
  language plpgsql volatile security invoker set search_path='' set lock_timeout='2s' as $$
declare m private.admin_memberships;
begin
  select * into m from private.admin_memberships where account_id=u and center_id=c;
  perform private.check_issuer(c,m.role,t);
  perform private.lock_account(u);
  select * into m from private.admin_memberships where account_id=u and center_id=c;
  if action is null or action not in ('reset','deactivate','reactivate') or m.role='head' and action<>'reset'
     or (action='deactivate') <> (h is null) or h='' then
    raise exception '잘못된 초기화 요청' using errcode='GA002';
  end if;
  if m.active=(action='reactivate') then raise exception '활성 상태 변경' using errcode='GA005'; end if;
  if action<>'reset' then update private.admin_memberships set active=(action='reactivate') where account_id=u; end if;
  delete from private.auth_sessions where account_id=u;
  update private.accounts set temporary_hash=h,temporary_until=case when h is not null then t+interval '24 hours' end,
    temporary_used_at=null where id=u;
end $$;
reset role;
set role gym_actor_check;
create or replace function private.check_actor(p_now timestamptz, p_required text, p_center_id uuid,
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
    if not private.admin_head(p_now,p_center_id) then
      raise exception '최고 관리자 전용' using errcode='GA004';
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
reset role;
set role gym_deploy;
-- 조회 소유자의 기존 U별 04 정책에도 동일한 역할·센터·세션 조건을 더한다.
create policy admin_reads_head_only on app.center_admins as restrictive for select
  to gym_admin_read, gym_link_read, gym_result_read
  using (revoked_at is null and private.admin_head(statement_timestamp(),center_id));
revoke create on schema private from gym_auth, gym_admin_grant, gym_actor_check;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_admin_grant, gym_actor_check to %I with inherit false, set false', current_user);
end $$;
