-- 8-8 권한·R-FK·미러 트리거 실험 준비와 정적 확인 (폐기 가능한 시험 객체만, 마이그레이션 아님)
-- 실행: run.ps1 이 postgres 로 로컬과 개발 클라우드에 각각 실행한다(클라우드에는 superuser 가 없음).
-- 표기: \warn CHECK|ID|주체|내용|기대 뒤 문장의 오류·경고·값을 lib.ps1 의 Read-Gt8Checks 로 판정한다.
-- 시험 객체: 스키마 gt88_private·gt88_core, 역할 gt88_*, auth.users·auth.sessions 의 gt88_* 트리거(정리 스크립트가 스키마 CASCADE 로 지움)

\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off

\warn SECTION|0|postgres|시험 역할·스키마
create role gt88_deploy nologin noinherit nobypassrls;   -- 배포 전용 NOLOGIN 표 소유자 대역
create role gt88_mirror nologin noinherit nobypassrls;   -- 세션·관리 표시 미러 트리거 실행 소유자 대역
create role gt88_sync nologin noinherit nobypassrls;     -- 번호 동기화 트리거 실행 소유자 대역
grant gt88_deploy, gt88_mirror, gt88_sync to postgres with inherit false, set true;
create schema gt88_private;
create schema gt88_core;
revoke all on schema gt88_private, gt88_core from public;
grant usage, create on schema gt88_core to gt88_deploy;
grant usage on schema gt88_core to gt88_mirror, gt88_sync;
grant usage, create on schema gt88_private to gt88_mirror, gt88_sync;
grant usage on schema gt88_private to gt88_deploy;   -- W02 가 스키마가 아니라 함수 EXECUTE 에서 거절되는지 보려고

\warn SECTION|A|postgres|auth 스키마·표 권한 부여 가능 여부
\warn CHECK|A01|postgres|우리 역할에 auth 스키마 USAGE 부여(GRANT OPTION 없음)|WARN:01007:no privileges were granted for "auth"
grant usage on schema auth to gt88_mirror;
\warn CHECK|A02|postgres|부여 시도 뒤 우리 역할의 auth USAGE|ALLOW:f
\set n ''
select has_schema_privilege('gt88_mirror', 'auth', 'usage') as n \gset
\warn ROWS|:n
\warn CHECK|A03|postgres|우리 역할에 auth.users TRIGGER 부여(설치자 분리 시도)|WARN:01007:no privileges were granted for "users"
grant trigger on auth.users to gt88_mirror;
\warn CHECK|A04|postgres|우리 역할에 auth.users(id) REFERENCES 부여(R-FK 우회 시도)|WARN:01007:no privileges were granted for column "id" of relation "users"
grant references (id) on auth.users to gt88_deploy;
\warn CHECK|A05|postgres|BYPASSRLS NOLOGIN 역할 생성(차선 ①의 전제)|ALLOW
create role gt88_bypass nologin noinherit bypassrls;

\warn SECTION|D|postgres|auth 표 트리거의 제거 경로(롤백되는 거래 안)
create function gt88_private.noop() returns trigger language plpgsql set search_path = '' as $$ begin return null; end $$;
begin;
create trigger gt88_noop after delete on auth.users for each row execute function gt88_private.noop();
\warn CHECK|D01|postgres|postgres 가 만든 auth.users 트리거를 DROP TRIGGER(표 소유자 아님, 클라우드 1차 실행에서 허용 확인)|ALLOW
drop trigger gt88_noop on auth.users;
rollback;
begin;
create function gt88_private.noop2() returns trigger language plpgsql set search_path = '' as $$ begin return null; end $$;
create trigger gt88_noop2 after delete on auth.users for each row execute function gt88_private.noop2();
\warn CHECK|D02|postgres|트리거 함수를 DROP FUNCTION ... CASCADE(의존 트리거 함께 제거)|ALLOW
drop function gt88_private.noop2() cascade;
\warn CHECK|D03|postgres|CASCADE 뒤 auth.users 의 gt88_noop2 트리거 수|ALLOW:0
\set n ''
select count(*) as n from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'gt88_noop2' \gset
\warn ROWS|:n
rollback;
drop function gt88_private.noop();

\warn SECTION|R|postgres|R-FK: 우리 역할 소유 표의 auth.users FK
\warn CHECK|R01|gt88_deploy|배포 역할이 auth.users FK 를 가진 표를 직접 생성|DENY:42501:permission denied for schema auth
set role gt88_deploy;
create table gt88_core.r_direct (id uuid primary key references auth.users (id) on delete cascade);
reset role;
\warn CHECK|R02|postgres|postgres 가 auth.users FK(ON DELETE CASCADE) 표 생성|ALLOW
create table gt88_core.r_moved (id uuid primary key, constraint r_moved_fk foreign key (id) references auth.users (id) on delete cascade);
\warn CHECK|R03|postgres|그 표의 소유자를 배포 역할로 변경|ALLOW
alter table gt88_core.r_moved owner to gt88_deploy;
\warn CHECK|R04|postgres|소유자 변경 뒤 FK 유지(검증됨 상태 포함)|ALLOW:1
\set n ''
select count(*) as n from pg_constraint where conrelid = 'gt88_core.r_moved'::regclass and contype = 'f' and convalidated \gset
\warn ROWS|:n
\warn CHECK|R05|gt88_deploy|새 소유자가 없는 계정 ID 행 삽입(런타임 FK 검사 실행 여부)|DENY:23503:violates foreign key constraint "r_moved_fk"
set role gt88_deploy;
insert into gt88_core.r_moved values ('00000000-0000-4000-8000-0000000000f1');
reset role;
\warn CHECK|R06|gt88_deploy|새 소유자가 같은 표에 auth.users FK 를 새로 추가(NOT VALID)|DENY:42501:permission denied for schema auth
set role gt88_deploy;
alter table gt88_core.r_moved add constraint r_moved_fk2 foreign key (id) references auth.users (id) not valid;
reset role;
create table gt88_core.r_nv (id uuid primary key);
alter table gt88_core.r_nv add constraint r_nv_fk foreign key (id) references auth.users (id) on delete cascade not valid;
alter table gt88_core.r_nv owner to gt88_deploy;
\warn CHECK|R07|gt88_deploy|postgres 가 NOT VALID 로 만든 FK 를 새 소유자가 VALIDATE(빈 표)|ALLOW
set role gt88_deploy;
alter table gt88_core.r_nv validate constraint r_nv_fk;
reset role;
-- 잠금 대기 시험용: 같은 방식(postgres 생성 → 소유자 변경)의 PK 없는 FK 표
create table gt88_core.r_fkhold (id uuid not null, constraint r_fkhold_fk foreign key (id) references auth.users (id) on delete cascade);
alter table gt88_core.r_fkhold owner to gt88_deploy;
-- 대체안 1: postgres 소유 자체 계정 표가 auth.users 를 참조하고, 배포 역할 소유 표가 그 계정 표를 참조
create table gt88_core.r_account (id uuid primary key, constraint r_account_fk foreign key (id) references auth.users (id) on delete cascade);
grant references (id) on gt88_core.r_account to gt88_deploy;
\warn CHECK|R08|gt88_deploy|대체안 1: 배포 역할 소유 표가 postgres 소유 계정 표를 FK 로 참조|ALLOW
set role gt88_deploy;
create table gt88_core.r_member (id uuid primary key, constraint r_member_fk foreign key (id) references gt88_core.r_account (id) on delete cascade);
reset role;
grant select, insert, delete on gt88_core.r_account to postgres;
set role gt88_deploy;
grant select, insert, delete on gt88_core.r_moved, gt88_core.r_nv, gt88_core.r_member, gt88_core.r_fkhold to postgres;
reset role;

\warn SECTION|M|postgres|미러 DELETE·INSERT 의 SELECT 권한·RLS 정책 조합(합성 함수)
set role gt88_deploy;
create table gt88_core.m_s (session_id uuid primary key, user_id uuid not null);
insert into gt88_core.m_s values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1'),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000b1'),
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000b1');
alter table gt88_core.m_s enable row level security;
alter table gt88_core.m_s force row level security;
grant delete, insert on gt88_core.m_s to gt88_mirror;
create policy m_del on gt88_core.m_s for delete to gt88_mirror using (true);
reset role;
set role gt88_mirror;
create function gt88_private.m_del(s uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from gt88_core.m_s where session_id = s;
  get diagnostics n = row_count;
  return n;
end $$;
create function gt88_private.m_ins(s uuid, u uuid) returns integer language plpgsql security definer set search_path = '' as $$
begin
  insert into gt88_core.m_s (session_id, user_id) values (s, u);
  return 1;
end $$;
reset role;
\warn CHECK|M01|gt88_mirror|DELETE 권한·DELETE 정책만, 조건 열 SELECT 권한 없음|DENY:42501:permission denied for table m_s
select gt88_private.m_del('00000000-0000-4000-8000-0000000000a1');
set role gt88_deploy; grant select (session_id, user_id) on gt88_core.m_s to gt88_mirror; reset role;
\warn CHECK|M02|gt88_mirror|조건 열 SELECT 권한 추가, SELECT 정책 없음(삭제 행 수)|ALLOW:0
\set n ''
select gt88_private.m_del('00000000-0000-4000-8000-0000000000a1') as n \gset
\warn ROWS|:n
set role gt88_deploy; create policy m_sel on gt88_core.m_s for select to gt88_mirror using (true); reset role;
\warn CHECK|M03|gt88_mirror|SELECT 정책 추가(DELETE·SELECT 정책 모두, 삭제 행 수)|ALLOW:1
\set n ''
select gt88_private.m_del('00000000-0000-4000-8000-0000000000a1') as n \gset
\warn ROWS|:n
set role gt88_deploy; drop policy m_del on gt88_core.m_s; reset role;
\warn CHECK|M04|gt88_mirror|DELETE 정책 제거, SELECT 정책만(삭제 행 수)|ALLOW:0
\set n ''
select gt88_private.m_del('00000000-0000-4000-8000-0000000000a2') as n \gset
\warn ROWS|:n
\warn CHECK|M05|gt88_mirror|INSERT 권한만, INSERT WITH CHECK 정책 없음|DENY:42501:new row violates row-level security policy for table "m_s"
select gt88_private.m_ins('00000000-0000-4000-8000-0000000000a9', '00000000-0000-4000-8000-0000000000b9');
set role gt88_deploy; create policy m_ins on gt88_core.m_s for insert to gt88_mirror with check (true); reset role;
\warn CHECK|M06|gt88_mirror|INSERT WITH CHECK 정책 추가|ALLOW:1
\set n ''
select gt88_private.m_ins('00000000-0000-4000-8000-0000000000a9', '00000000-0000-4000-8000-0000000000b9') as n \gset
\warn ROWS|:n

\warn SECTION|L|postgres|최소 권한 역할의 advisory 잠금
\warn CHECK|L01|postgres|gt88_sync 의 pg_advisory_xact_lock(bigint) EXECUTE 권한|ALLOW:t
\set n ''
select has_function_privilege('gt88_sync', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'execute') as n \gset
\warn ROWS|:n
\warn CHECK|L02|gt88_sync|NOLOGIN·NOBYPASSRLS 역할로 pg_advisory_xact_lock 실행|ALLOW
set role gt88_sync;
select pg_advisory_xact_lock(hashtextextended('gt88-l02', 88));
reset role;

\warn SECTION|P|postgres|auth.users.phone 유니크 인덱스
\warn CHECK|P01|postgres|phone 단일 열 유니크 인덱스 수|ALLOW:1
\set n ''
select count(*) as n from pg_index i
 where i.indrelid = 'auth.users'::regclass and i.indisunique and i.indnatts = 1
   and i.indkey[0] = (select attnum from pg_attribute where attrelid = 'auth.users'::regclass and attname = 'phone') \gset
\warn ROWS|:n

\warn SECTION|W|postgres|postgres 소유 auth 읽기 래퍼(판정 불리언만)
create function gt88_private.w_user_exists(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = u and deleted_at is null) $$;
create function gt88_private.w_session_ok(s uuid, u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions where id = s and user_id = u) $$;
create function gt88_private.w_has_factor(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors where user_id = u) $$;
create function gt88_private.w_amr_has(s uuid, m text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_amr_claims where session_id = s and authentication_method = m) $$;
revoke execute on function gt88_private.w_user_exists(uuid), gt88_private.w_session_ok(uuid, uuid),
  gt88_private.w_has_factor(uuid), gt88_private.w_amr_has(uuid, text) from public;
grant execute on function gt88_private.w_user_exists(uuid), gt88_private.w_session_ok(uuid, uuid),
  gt88_private.w_has_factor(uuid), gt88_private.w_amr_has(uuid, text) to gt88_mirror;
\warn CHECK|W01|gt88_mirror|EXECUTE 받은 역할이 래퍼 호출(없는 계정)|ALLOW:f
set role gt88_mirror;
\set n ''
select gt88_private.w_user_exists('00000000-0000-4000-8000-0000000000f1') as n \gset
\warn ROWS|:n
reset role;
\warn CHECK|W02|gt88_deploy|EXECUTE 없는 역할의 래퍼 호출|DENY:42501:permission denied for function w_user_exists
set role gt88_deploy;
select gt88_private.w_user_exists('00000000-0000-4000-8000-0000000000f1');
reset role;

\warn SECTION|T|postgres|세션 미러·관리 표시 미러·번호 동기화 트리거 설치
set role gt88_deploy;
create table gt88_core.s_mirror (session_id uuid primary key, user_id uuid not null);
create table gt88_core.a_mirror (user_id uuid primary key);
create table gt88_core.p_member (id uuid primary key, phone text);
create table gt88_core.ctl (k text primary key);
create table gt88_core.ev (id bigint generated always as identity primary key, ev text not null, uid uuid, sid uuid,
                           info jsonb, at timestamptz not null default clock_timestamp());
alter table gt88_core.s_mirror enable row level security; alter table gt88_core.s_mirror force row level security;
alter table gt88_core.a_mirror enable row level security; alter table gt88_core.a_mirror force row level security;
alter table gt88_core.p_member enable row level security; alter table gt88_core.p_member force row level security;
alter table gt88_core.ctl enable row level security; alter table gt88_core.ctl force row level security;
alter table gt88_core.ev enable row level security; alter table gt88_core.ev force row level security;
-- 29·30 에 해당하는 최소 권한과 정책(04 29·30 처리 문단의 목록)
grant insert, delete, select (session_id, user_id) on gt88_core.s_mirror to gt88_mirror;
create policy s_ins on gt88_core.s_mirror for insert to gt88_mirror with check (true);
create policy s_del on gt88_core.s_mirror for delete to gt88_mirror using (true);
create policy s_sel on gt88_core.s_mirror for select to gt88_mirror using (true);
grant insert, delete, select (user_id) on gt88_core.a_mirror to gt88_mirror;
create policy a_ins on gt88_core.a_mirror for insert to gt88_mirror with check (true);
create policy a_del on gt88_core.a_mirror for delete to gt88_mirror using (true);
create policy a_sel on gt88_core.a_mirror for select to gt88_mirror using (true);
grant select (id, phone), update (phone) on gt88_core.p_member to gt88_sync;
create policy p_sel on gt88_core.p_member for select to gt88_sync using (true);
create policy p_upd on gt88_core.p_member for update to gt88_sync using (true) with check (phone ~ '^8210[0-9]{8}$');
grant select on gt88_core.ctl to gt88_mirror;
create policy c_sel on gt88_core.ctl for select to gt88_mirror using (true);
grant insert on gt88_core.ev to gt88_mirror, gt88_sync;
create policy e_ins on gt88_core.ev for insert to gt88_mirror, gt88_sync with check (true);
-- 관찰·초기 적재·제어용(postgres 는 BYPASSRLS)
grant select, insert, delete on gt88_core.s_mirror, gt88_core.a_mirror, gt88_core.p_member, gt88_core.ctl, gt88_core.ev to postgres;
reset role;

set role gt88_mirror;
create function gt88_private.f_sess_ins() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from gt88_core.ctl where k = 'fail_sess_ins') then
    raise exception 'gt88 forced trigger failure';
  end if;
  insert into gt88_core.s_mirror (session_id, user_id) values (new.id, new.user_id);
  insert into gt88_core.ev (ev, uid, sid) values ('sess_ins', new.user_id, new.id);
  return null;
end $$;
create function gt88_private.f_sess_del() returns trigger language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from gt88_core.s_mirror where session_id = old.id;
  get diagnostics n = row_count;
  insert into gt88_core.ev (ev, uid, sid, info) values ('sess_del', old.user_id, old.id, jsonb_build_object('mirror_rows', n));
  return null;
end $$;
create function gt88_private.f_sess_trunc() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into gt88_core.ev (ev) values ('sess_truncate');
  return null;
end $$;
create function gt88_private.f_users_ins() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.raw_app_meta_data ->> 'gym_admin') = 'true' then
    insert into gt88_core.a_mirror (user_id) values (new.id);
  end if;
  insert into gt88_core.ev (ev, uid) values ('users_ins', new.id);
  return null;
end $$;
create function gt88_private.f_users_admin() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.raw_app_meta_data ->> 'gym_admin') = 'true' then
    insert into gt88_core.a_mirror (user_id) values (new.id) on conflict do nothing;
  else
    delete from gt88_core.a_mirror where user_id = new.id;
  end if;
  insert into gt88_core.ev (ev, uid) values ('admin_upd', new.id);
  return null;
end $$;
-- 관찰 전용: auth.users UPDATE 마다 무엇이 바뀌었는지(값은 남기지 않고 바뀐 키 이름과 여부만)
create function gt88_private.f_users_audit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into gt88_core.ev (ev, uid, info) values ('users_upd', new.id, jsonb_build_object(
    'app_meta_changed', old.raw_app_meta_data is distinct from new.raw_app_meta_data,
    'app_meta_keys', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
                        from jsonb_object_keys(coalesce(old.raw_app_meta_data, '{}'::jsonb) || coalesce(new.raw_app_meta_data, '{}'::jsonb)) k
                       where old.raw_app_meta_data -> k is distinct from new.raw_app_meta_data -> k),
    'phone_changed', old.phone is distinct from new.phone,
    'phone_confirmed_changed', old.phone_confirmed_at is distinct from new.phone_confirmed_at,
    'last_sign_in_changed', old.last_sign_in_at is distinct from new.last_sign_in_at));
  return null;
end $$;
create function gt88_private.f_users_del() returns trigger language plpgsql security definer set search_path = '' as $$
declare n integer; m integer;
begin
  delete from gt88_core.s_mirror where user_id = old.id;
  get diagnostics n = row_count;
  delete from gt88_core.a_mirror where user_id = old.id;
  get diagnostics m = row_count;
  insert into gt88_core.ev (ev, uid, info) values ('users_del', old.id, jsonb_build_object('mirror_rows', n, 'admin_rows', m));
  return null;
end $$;
grant execute on function gt88_private.f_sess_ins(), gt88_private.f_sess_del(), gt88_private.f_sess_trunc(),
  gt88_private.f_users_ins(), gt88_private.f_users_admin(), gt88_private.f_users_audit(), gt88_private.f_users_del() to postgres;
reset role;

set role gt88_sync;
-- 확정 번호 변경만 동기화. NEW/OLD 만 쓰고 auth 를 재조회하지 않는다. 계정 advisory 를 짧은 lock_timeout 으로 기다린다.
create function gt88_private.f_phone_sync() returns trigger language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare t0 timestamptz := clock_timestamp(); n integer;
begin
  if new.phone is distinct from old.phone and new.phone is not null and new.phone_confirmed_at is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.id::text, 88));
    update gt88_core.p_member set phone = new.phone where id = new.id;
    get diagnostics n = row_count;
    insert into gt88_core.ev (ev, uid, info) values ('phone_sync', new.id, jsonb_build_object(
      'wait_ms', round(extract(epoch from clock_timestamp() - t0) * 1000), 'rows', n,
      'lock_timeout', current_setting('lock_timeout')));
  end if;
  return null;
end $$;
grant execute on function gt88_private.f_phone_sync() to postgres;
reset role;

revoke create on schema gt88_private from gt88_mirror, gt88_sync;

\warn CHECK|T01|postgres|트리거 설치·초기 적재를 한 거래로(auth.sessions INSERT·DELETE·TRUNCATE, auth.users INSERT·UPDATE(WHEN)·DELETE·번호 동기화)|ALLOW
begin;
lock table gt88_core.s_mirror in share row exclusive mode;
create trigger gt88_sess_ins after insert on auth.sessions for each row execute function gt88_private.f_sess_ins();
create trigger gt88_sess_del after delete on auth.sessions for each row execute function gt88_private.f_sess_del();
create trigger gt88_sess_trunc after truncate on auth.sessions for each statement execute function gt88_private.f_sess_trunc();
create trigger gt88_users_ins after insert on auth.users for each row execute function gt88_private.f_users_ins();
create trigger gt88_users_admin after update of raw_app_meta_data on auth.users for each row
  when (old.raw_app_meta_data -> 'gym_admin' is distinct from new.raw_app_meta_data -> 'gym_admin')
  execute function gt88_private.f_users_admin();
create trigger gt88_users_audit after update on auth.users for each row execute function gt88_private.f_users_audit();
create trigger gt88_users_del after delete on auth.users for each row execute function gt88_private.f_users_del();
create trigger gt88_phone_sync after update of phone, phone_confirmed_at on auth.users for each row execute function gt88_private.f_phone_sync();
insert into gt88_core.s_mirror (session_id, user_id) select id, user_id from auth.sessions;
commit;
\warn CHECK|T02|postgres|설치된 gt88 트리거 수(auth.users 5, auth.sessions 3)|ALLOW:8
\set n ''
select count(*) as n from pg_trigger where not tgisinternal and tgname like 'gt88\_%'
   and tgrelid in ('auth.users'::regclass, 'auth.sessions'::regclass) \gset
\warn ROWS|:n
\warn CHECK|T03|postgres|초기 적재 뒤 미러 행 수와 auth.sessions 행 수의 차이|ALLOW:0
\set n ''
select (select count(*) from auth.sessions) - (select count(*) from gt88_core.s_mirror) as n \gset
\warn ROWS|:n
\warn SECTION|END|postgres|끝
