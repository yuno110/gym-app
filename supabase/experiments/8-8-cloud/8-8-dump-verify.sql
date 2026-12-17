-- 8-8 덤프·복원 시험 상태 확인. 원본(덤프 전)과 복원 뒤에 같은 SQL 을 실행해 FACT|키|값 을 비교한다.
-- 런타임 확인은 모두 롤백되는 거래 안에서 하고, 오류는 SQLSTATE 로만 남긴다.
\set ON_ERROR_STOP 0
\pset tuples_only on
\pset format unaligned
\pset pager off

-- 표 존재·소유자
select 'FACT|owner|' || coalesce((select string_agg(c.relname || '=' || pg_get_userbyid(c.relowner), ',' order by c.relname)
  from pg_class c where c.relnamespace = 'gt88_core'::regnamespace and c.relkind = 'r'), '(없음)');
-- FK(참조 대상·ON DELETE·검증 여부)
select 'FACT|fk|' || coalesce((select string_agg(conrelid::regclass::text || '>' || confrelid::regclass::text || ':' || confdeltype::text || ':' || convalidated, ',' order by conname)
  from pg_constraint where connamespace = 'gt88_core'::regnamespace and contype = 'f'), '(없음)');
-- 인덱스(PK 포함)
select 'FACT|index|' || coalesce((select string_agg(indexrelid::regclass::text, ',' order by indexrelid::regclass::text)
  from pg_index where indrelid in (select oid from pg_class where relnamespace = 'gt88_core'::regnamespace)), '(없음)');
-- 표 권한(ACL)과 스키마 권한
select 'FACT|acl|' || coalesce((select string_agg(c.relname || '=' || coalesce(array_to_string(c.relacl, ' '), '-'), ',' order by c.relname)
  from pg_class c where c.relnamespace = 'gt88_core'::regnamespace and c.relkind = 'r'), '(없음)');
select 'FACT|colacl|' || coalesce((select string_agg(c.relname || '.' || a.attname || '=' || array_to_string(a.attacl, ' '), ',' order by c.relname, a.attname)
  from pg_attribute a join pg_class c on c.oid = a.attrelid
 where c.relnamespace = 'gt88_core'::regnamespace and a.attacl is not null), '(없음)');
select 'FACT|schema|' || coalesce((select pg_get_userbyid(nspowner) || ' ' || coalesce(array_to_string(nspacl, ' '), '-')
  from pg_namespace where nspname = 'gt88_core'), '(없음)');
-- 데이터
select 'FACT|rows|' || (select count(*) from gt88_core.r_moved) || '|' || (select count(*) from gt88_core.r_account) || '|'
  || (select count(*) from gt88_core.r_member) || '|' || (select count(*) from gt88_core.r_plain);

-- 런타임: 배포 역할로 없는 계정 ID 삽입(FK 검사), 대체안 1 의 두 단계, 계정 삭제 연쇄
\set VERBOSITY sqlstate
begin;
set local role gt88_deploy;
\warn RT|moved_missing
insert into gt88_core.r_moved values ('00000000-0000-4000-8000-0000000088f1');
rollback;
begin;
set local role gt88_deploy;
\warn RT|member_missing
insert into gt88_core.r_member values ('00000000-0000-4000-8000-0000000088f1');
rollback;
begin;
\warn RT|account_missing
insert into gt88_core.r_account values ('00000000-0000-4000-8000-0000000088f1');
rollback;
begin;
delete from auth.users where id = '00000000-0000-4000-8000-0000000088d1';
select 'FACT|cascade|' || (select count(*) from gt88_core.r_moved) || '|' || (select count(*) from gt88_core.r_account) || '|'
  || (select count(*) from gt88_core.r_member);
rollback;
\warn RT|end
