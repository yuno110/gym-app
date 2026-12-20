-- =====================================================================================
-- V1 기준선(골격 단계 일부): 역할 골격, 스키마, 공통 시각 트리거 함수, advisory 잠금 규약
-- 근거: docs/backend/spring-migration-decision.md D4·D15, docs/backend/06-security.md 2절 배포 기준·역할 표,
--       docs/backend/local-setup.md 마이그레이션 작성 규칙
-- 옛 이관 대응: supabase/migrations/20261217035041_first_migration_role_base.sql 1~4절에서 Supabase 부분
--       (anon·authenticated 부여, 미러·래퍼·번호 동기화 역할, postgres 소유 예외)을 뺐다.
--       객체별 줄 대응은 backend/docs/flyway-migration-map.md.
-- 이번 범위 밖: 업무 표(01~28)·인증 표(31~34)·업무 함수·정책. 다음 V 파일에서 더한다.
--
-- 실행 주체: 배포(마이그레이션) 계정. 로컬은 컨테이너 superuser(postgres)다. superuser 를 가정하지 않고
--   쓰되, 관리형 DB의 관리 역할로 같은 결과가 나는지는 재검증 필요(D6 뒤)로 표시한 곳에서 다시 확인한다.
-- Flyway 는 이 파일을 한 거래로 적용한다(PostgreSQL 기본). 생성·회수·선별 부여를 같은 거래에 둔다.
--
-- 이름
--   스키마  api(앱 진입 함수, invoker) / app(업무 표) / private(비노출 진입점·내부 함수·인증 표) / core(업무 함수 전용, 지금은 비어 있음)
--   역할    gym_deploy  배포 전용 NOLOGIN 소유자(스키마·표·invoker 함수·잠금 함수)
--           gym_signup  complete_signup 소유자(잠금 함수 EXECUTE). 함수는 인증 단계에서 만든다
--           gym_app     Spring 접속 역할(LOGIN 은 환경 준비 단계가 준다. backend/docker/initdb 참고)
--   나머지 06 역할 표의 역할(gym_incomplete_cleanup, gym_command_exec 등)은 그 역할이 소유할 함수를 만드는 V 파일에서 더한다.
--
-- SET 옵션 규칙(사용자 결정 2026-12-17: 배포할 때만 SET TRUE. 06 배포 거래의 SET)
--   켜기: SET ROLE 이 필요한 구간 바로 앞에서 grant <gym 역할> to <배포 계정> with inherit false, set true;
--   작업: SET ROLE 로 소유자를 정해 객체를 만들고 기본 권한을 바꾼다. 구간 끝은 reset role;
--   끄기: 같은 파일(같은 거래) 안에서 grant <같은 역할> to <배포 계정> with inherit false, set false;
--   로컬 superuser 는 구성원 관계 없이도 SET ROLE 할 수 있어 이 켜기·끄기가 없어도 동작한다. 관리형 DB의
--   비 superuser 관리 역할에서 켜기·끄기와 ADMIN 행이 전환 전 Supabase 실측(8-9)처럼 동작하는지는 재검증 필요(D6 뒤).
-- =====================================================================================

-- 0. 실행 계정 확인(local-setup 작성 규칙: 파일 첫 문장에서 배포 계정인지 확인)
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
-- 1. 역할(클러스터 공용이므로 있으면 속성만 확인)
--    재검증 필요(D6 뒤): 관리형 DB는 관리 역할이 superuser 가 아니고 CREATEROLE 만 가질 수 있다.
--    그때 CREATE ROLE 의 자동 ADMIN 행, NOBYPASSRLS 지정 가능 여부, 이미 있는 역할의 처리가 로컬과 같은지 확인한다.
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_deploy', 'gym_signup'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 %의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;

  -- Spring 접속 역할. 로그인과 암호는 환경 준비 단계(로컬은 docker/initdb)가 준다. 없으면 NOLOGIN 으로 만들어
  -- 권한 부여가 실패하지 않게 하고, 로그인은 환경 준비 단계에서 ALTER ROLE 로 켠다.
  select rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
    from pg_catalog.pg_roles where rolname = 'gym_app';
  if not found then
    create role gym_app nologin noinherit nobypassrls;
  elsif a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
    raise exception '기존 역할 gym_app 의 속성이 NOINHERIT·NOBYPASSRLS·NOSUPERUSER·NOCREATEROLE·NOCREATEDB 기준과 다름';
  end if;
end $$;

-- [SET 켜기] 아래 SET ROLE 구간(1~4절)에서만 SET TRUE. 4절 끝에서 끈다(머리 주석의 규칙).
do $$
begin
  execute format('grant gym_deploy, gym_signup to %I with inherit false, set true', current_user);
end $$;

-- 함수 생성 역할별 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2). 스키마 단위 회수로는 전역값이 취소되지 않는다.
-- FOR ROLE 지정은 그 역할의 권한 상속(INHERIT)이 필요하므로(전환 전 8-9 실측 42501) 역할마다 SET ROLE 로 바꾼다.
-- 재검증 필요(D6 뒤): 관리형 DB 관리 역할에서 같은 42501 동작인지.
set role gym_deploy; alter default privileges revoke execute on functions from public; reset role;
set role gym_signup; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 스키마(배포 역할 소유). 우리 마이그레이션은 public 에 객체를 만들지 않는다.
-- -------------------------------------------------------------------------------------
create schema api authorization gym_deploy;
create schema app authorization gym_deploy;
create schema private authorization gym_deploy;
create schema core authorization gym_deploy;

-- 이후 스키마 권한·객체 생성은 소유자인 배포 역할로 한다.
set role gym_deploy;
revoke all on schema api, app, private, core from public;
-- Spring 접속 역할은 api USAGE(06 배포 기준 3). app(공지 열)·private 진입점은 해당 기능을 만들 때 정한다. core 는 사용 금지.
grant usage on schema api to gym_app;
-- 가입 경로 소유자: private USAGE(06 역할 표)
grant usage on schema private to gym_signup;

-- -------------------------------------------------------------------------------------
-- 3. 공통 시각 트리거 함수(06 2절: 변경형에만, 비노출 SECURITY INVOKER)
-- -------------------------------------------------------------------------------------
create function private.set_row_timestamps() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.updated_at := new.created_at;
  else
    new.created_at := old.created_at;
    new.updated_at := pg_catalog.clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function private.set_row_timestamps() from public;

-- -------------------------------------------------------------------------------------
-- 4. advisory 잠금 이름 공간과 키 규약(D4, 05 계정 잠금 규약)
--    두 int4 키 형식 pg_advisory_xact_lock(이름 공간, 키)만 쓴다. 이 형식은 pg_locks 에서 objsubid=2 로
--    단일 bigint 키(objsubid=1)와 공간이 나뉜다. 이름 공간 값은 72001~72099 를 이 앱에 예약한다.
--      account      72001  키 = 계정 UUID 의 앞 32비트(16진 8자리)를 int4 로. 해시 함수 버전에 의존하지 않는다.
--      request_key  72002  키 = (actor_kind, actor_id, operation, R) 해시. 함수는 요청 결과 표(25)를 만들 때 더한다.
--    키 충돌은 대기만 늘리고 판정은 전체 키로 한다(05 2절).
-- -------------------------------------------------------------------------------------
create function private.lock_namespace(p_name text) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select case p_name when 'account' then 72001 when 'request_key' then 72002 end
$$;
revoke all on function private.lock_namespace(text) from public;

create function private.account_lock_key(p_user_id uuid) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select ('x' || pg_catalog.left(pg_catalog.replace(p_user_id::text, '-', ''), 8))::bit(32)::integer
$$;
revoke all on function private.account_lock_key(uuid) from public;

-- U 계정 잠금. NULL 이면 잠그지 않고 넘어가는 일이 없도록 오류로 끝낸다.
create function private.lock_account(p_user_id uuid) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_user_id is null then
    raise exception 'lock_account: 계정 ID 가 NULL' using errcode = '22004';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('account'), private.account_lock_key(p_user_id));
end $$;
revoke all on function private.lock_account(uuid) from public;

-- 잠금 함수 세 개 EXECUTE: 계정 잠금이 필요한 소유자만(06 함수 표). 지금은 gym_signup. 실행 통로·번호 변경·정리
-- 소유자는 그 역할을 만드는 V 파일에서 같은 방식으로 더한다. Spring 접속 역할에는 주지 않는다.
grant execute on function private.lock_namespace(text), private.account_lock_key(uuid), private.lock_account(uuid)
  to gym_signup;
reset role;

-- [SET 끄기] SET ROLE 구간 끝. 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_signup to %I with inherit false, set false', current_user);
end $$;
