-- 작업 9의 수강권 전용 역할은 journey-9/probe9.py에서 실제 조회로 회수한다.
-- 작업 4 권한 최소성 탐침(postgres 로 실행, 마이그레이션 아님, 한 거래 롤백). 결정 20(독립 검증 D1 반영).
-- 06:46 "소유자는 참조 스키마 USAGE와 실제 사용하는 열·함수만 받는다"를 코드 읽기만이 아니라 실제로 빼 보고 확인한다.
--   대상: 작업 4 가 준 권한 전부를 카탈로그에서 찾는다.
--     열 권한   = 작업 4 의 새 표 9개에 붙은 열 권한 전부 + 새 역할 5개가 다른 표에서 받은 열 권한
--     함수 권한 = 작업 4 의 새 함수(NEWFUNCS·4인자 check_actor)의 EXECUTE 전부 + 새 역할 5개가 받은 함수 EXECUTE
--     스키마    = 새 역할 5개가 받은 스키마 USAGE
--   방법: 권한 하나씩 REVOKE(부여자 역할로, 하위 거래) → 아래 다섯 시나리오 → 하위 거래 롤백. 아무것도 빼지 않은 기준 실행과
--     하나라도 결과가 다르면 쓰이는 권한(NEEDED), 모두 같으면 이 범위 코드가 쓰지 않는 권한(UNUSED, 06:46 위반)이다.
--     REVOKE 뒤 권한이 정말 사라졌는지 has_*_privilege 로 확인한다(부여자가 달라 경고만 나고 남는 경우를 잡는다).
--   시나리오(각각 하위 거래 롤백이라 서로 영향 없음)
--     prov  : gym_op_center 의 provision_center(새 C → 같은 값 → 다른 설정 GT409)·edit_center(바뀐 값 → 같은 값)
--     grant : gym_op_admin 의 grant_admin(새 A → 같은 A → 같은 C·U 새 A GT409)·revoke_admin(회수 → 재호출)·재부여(새 A)
--     member: 회원 N1 의 05(생략·'gtj4')·09, 미완료 U4 의 02·05, 04 매핑만 있는 U9 의 02·09
--     admin : C3 의 A(U5) X3(C3·NULL), C4~C6 의 A(U6) X3(C4·C5), 회수된 A(U7) X3(C3)
--     deploy: 새 함수 소유자 다섯이 배포 때처럼 자기 함수 EXECUTE 를 실행 역할에서 회수했다 다시 부여(결정 20: 06:46 의
--             참조 스키마 USAGE 에는 배포 때 자기 함수 권한 관리를 포함한다. 오케스트레이터 2026-12-17 가)
-- 출력: 판정 W00~W04(stderr), 권한별 상세 PROBE|종류|권한|판정|달라진 시나리오(stdout, 기록용).
-- 커밋되는 변경은 없다. SET ROLE 을 쓰므로 실행기가 연 시험 도구 SET 창 안에서 돈다.
-- 작업 6(2026-12-18) 최소 수정: 탐침 대상에서 작업 6 역할(J6ROLES: gym_notify·gym_device_write)이 받은 권한을 뺐다(이름 한정).
--   그 권한은 작업 6 의 시나리오가 쓰므로 이 다섯 시나리오로 판정하지 않는다. 대응표: docs/backend/evidence/2026-12-18-journey-6.md
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j4-vars.sql
\set n ''
\set NEWTABLES '{app.center_admins,app.center_consents,app.center_members,app.center_settings,app.centers,app.class_types,app.classes,app.join_requests,app.notifications}'
\set NEWFUNCS '{api.list_join_requests,api.list_my_centers,api.search_centers,private.edit_center,private.grant_admin,private.has_member_session,private.is_session_admin,private.is_session_registered,private.list_join_requests_from_session,private.list_my_centers_from_session,private.provision_center,private.revoke_admin,private.search_centers_from_session}'
-- 작업 7 접수·실행 권한은 journey-7/probe.py와 j7-checks.sql에서 별도 검사한다.
\set NEWROLES '{gym_center_provision,gym_admin_grant,gym_admin_read,gym_op_center,gym_op_admin}'
\set J6ROLES '{gym_notify,gym_device_write}'
-- 탐침 전용 고정 UUID·번호(…49xxxx, 정리 대상 범위)
\set UW  '00000000-0000-4000-8000-000000490031'
\set PW  '821000004931'
\set CW  '00000000-0000-4000-8000-000000494131'
\set AW1 '00000000-0000-4000-8000-000000495131'
\set AW2 '00000000-0000-4000-8000-000000495132'
\set AW3 '00000000-0000-4000-8000-000000495133'

begin;
\ir j4-setup.sql
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data)
values (:'UW', 'authenticated', 'authenticated', :'PW', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
select pg_catalog.jsonb_build_object('U1', :'U1', 'S1', :'S1', 'U4', :'U4', 'S4', :'S4', 'U5', :'U5', 'S5', :'S5', 'U6', :'U6', 'S6', :'S6',
         'U7', :'U7', 'S7', :'S7', 'U9', :'U9', 'S9', :'S9', 'C3', :'C3', 'C4', :'C4', 'C5', :'C5',
         'UW', :'UW', 'CW', :'CW', 'AW1', :'AW1', 'AW2', :'AW2', 'AW3', :'AW3')::text as wk \gset

-- 시나리오(postgres 로 호출. 안에서 실행 역할로 바꾸고 끝에 되돌린다)
create function pg_temp.gtj4w_prov(k jsonb) returns text language plpgsql as $f$
declare c uuid := (k->>'CW')::uuid; r text;
begin
  set local role gym_op_center;
  r := private.provision_center(c, 'gtj4 탐침', '탐침로 1', '02-000-4931', '평일', '탐침', 10080, 60, 180, 120, 5)::text;
  r := r || '|' || private.provision_center(c, 'gtj4 탐침', '탐침로 1', '02-000-4931', '평일', '탐침', 10080, 60, 180, 120, 5)::text;
  begin
    perform private.provision_center(c, 'gtj4 탐침', '탐침로 1', '02-000-4931', '평일', '탐침', 10080, 60, 180, 120, 6);
    r := r || '|no409';
  exception when sqlstate 'GT409' then r := r || '|GT409';
  end;
  r := r || '|' || private.edit_center(c, 'gtj4 탐침2', '탐침로 2', '02-000-4932', '주말', '탐침2')::text;
  r := r || '|' || private.edit_center(c, 'gtj4 탐침2', '탐침로 2', '02-000-4932', '주말', '탐침2')::text;
  reset role;
  return r || '|' || (select c2.name || '/' || (c2.updated_at > c2.created_at)::text from app.centers c2 where c2.id = c);
end $f$;

create function pg_temp.gtj4w_grant(k jsonb) returns text language plpgsql as $f$
declare c uuid := (k->>'C3')::uuid; u uuid := (k->>'UW')::uuid; r text;
begin
  set local role gym_op_admin;
  r := private.grant_admin(c, u, (k->>'AW1')::uuid)::text;
  r := r || '|' || private.grant_admin(c, u, (k->>'AW1')::uuid)::text;
  begin
    perform private.grant_admin(c, u, (k->>'AW3')::uuid);
    r := r || '|no409';
  exception when sqlstate 'GT409' then r := r || '|GT409';
  end;
  r := r || '|' || private.revoke_admin(c, (k->>'AW1')::uuid)::text;
  r := r || '|' || private.revoke_admin(c, (k->>'AW1')::uuid)::text;
  r := r || '|' || private.grant_admin(c, u, (k->>'AW2')::uuid)::text;
  reset role;
  return r || '|' || (select pg_catalog.count(*) || '/' || pg_catalog.count(*) filter (where a.revoked_at is null)
                        from app.center_admins a where a.auth_user_id = u);
end $f$;

create function pg_temp.gtj4w_member(k jsonb) returns text language plpgsql as $f$
declare r text;
begin
  perform pg_temp.gtj4_claims((k->>'U1')::uuid, (k->>'S1')::uuid, 'otp', 5);
  set local role authenticated;
  r := api.search_centers(null)::text || api.search_centers('gtj4')::text || api.list_my_centers()::text;
  reset role;
  perform pg_temp.gtj4_claims((k->>'U4')::uuid, (k->>'S4')::uuid, 'otp', 5);
  set local role authenticated;
  r := r || api.signup_status()::text || api.search_centers(null)::text;
  reset role;
  perform pg_temp.gtj4_claims((k->>'U9')::uuid, (k->>'S9')::uuid, 'otp', 5);
  set local role authenticated;
  r := r || api.signup_status()::text || api.list_my_centers()::text;
  reset role;
  return r;
end $f$;

create function pg_temp.gtj4w_admin(k jsonb) returns text language plpgsql as $f$
declare r text;
begin
  perform pg_temp.gtj4_claims((k->>'U5')::uuid, (k->>'S5')::uuid, 'none', 0);
  set local role authenticated;
  r := api.list_join_requests((k->>'C3')::uuid)::text || api.list_join_requests(null)::text;
  reset role;
  perform pg_temp.gtj4_claims((k->>'U6')::uuid, (k->>'S6')::uuid, 'none', 0);
  set local role authenticated;
  r := r || api.list_join_requests((k->>'C4')::uuid)::text || api.list_join_requests((k->>'C5')::uuid)::text;
  reset role;
  perform pg_temp.gtj4_claims((k->>'U7')::uuid, (k->>'S7')::uuid, 'none', 0);
  set local role authenticated;
  r := r || api.list_join_requests((k->>'C3')::uuid)::text;
  reset role;
  return r;
end $f$;

-- 배포: 소유자가 자기 함수 EXECUTE 를 실행 역할에서 회수했다 다시 부여(이 마이그레이션들이 실제로 한 동작, 결과는 권한 유지 여부)
create function pg_temp.gtj4w_deploy(k jsonb) returns text language plpgsql as $f$
begin
  set local role gym_center_provision;
  revoke execute on function private.provision_center(uuid, text, text, text, text, text, integer, integer, integer, integer, integer) from gym_op_center;
  grant execute on function private.provision_center(uuid, text, text, text, text, text, integer, integer, integer, integer, integer) to gym_op_center;
  reset role;
  set local role gym_admin_grant;
  revoke execute on function private.grant_admin(uuid, uuid, uuid) from gym_op_admin;
  grant execute on function private.grant_admin(uuid, uuid, uuid) to gym_op_admin;
  reset role;
  set local role gym_admin_read;
  revoke execute on function private.list_join_requests_from_session(uuid) from authenticated;
  grant execute on function private.list_join_requests_from_session(uuid) to authenticated;
  reset role;
  set local role gym_member_read;
  revoke execute on function private.search_centers_from_session(text) from authenticated;
  grant execute on function private.search_centers_from_session(text) to authenticated;
  reset role;
  set local role gym_actor_check;
  revoke execute on function private.is_session_admin(uuid) from gym_admin_read;
  grant execute on function private.is_session_admin(uuid) to gym_admin_read;
  reset role;
  return pg_catalog.has_function_privilege('gym_op_center', 'private.provision_center(uuid,text,text,text,text,text,integer,integer,integer,integer,integer)', 'EXECUTE')::text
    || '|' || pg_catalog.has_function_privilege('gym_op_admin', 'private.grant_admin(uuid,uuid,uuid)', 'EXECUTE')::text
    || '|' || pg_catalog.has_function_privilege('authenticated', 'private.list_join_requests_from_session(uuid)', 'EXECUTE')::text
    || '|' || pg_catalog.has_function_privilege('authenticated', 'private.search_centers_from_session(text)', 'EXECUTE')::text
    || '|' || pg_catalog.has_function_privilege('gym_admin_read', 'private.is_session_admin(uuid)', 'EXECUTE')::text;
end $f$;
-- 다섯 시나리오를 각각 하위 거래에서 돌리고 되돌린다. 결과는 시나리오별 "이름=md5" 또는 "이름=ERR:SQLSTATE:메시지"
create function pg_temp.gtj4w_run(k jsonb) returns text[] language plpgsql as $f$
declare s text; x text; out text[] := '{}';
begin
  foreach s in array array['prov', 'grant', 'member', 'admin', 'deploy'] loop
    begin
      execute format('select pg_temp.gtj4w_%s($1)', s) into x using k;
      raise exception using errcode = 'GTW02';
    exception
      when sqlstate 'GTW02' then out := out || (s || '=' || pg_catalog.md5(x));
      when others then out := out || (s || '=ERR:' || sqlstate || ':' || pg_catalog.translate(sqlerrm, '|', '/'));
    end;
  end loop;
  return out;
end $f$;

-- 작업 4 가 준 권한 목록(종류, 표시 이름, 부여자, REVOKE 문, 남아 있는지 확인하는 식)
create temp table gtj4w_privs as
select 'column'::text as kind,
       c.oid::regclass::text || '.' || a.attname || ' ' || x.privilege_type || '>' || pg_catalog.pg_get_userbyid(x.grantee) as label,
       pg_catalog.pg_get_userbyid(x.grantee) as grantee, pg_catalog.pg_get_userbyid(x.grantor) as grantor,
       pg_catalog.format('revoke %s (%I) on %s from %I', x.privilege_type, a.attname, c.oid::regclass, pg_catalog.pg_get_userbyid(x.grantee)) as stmt,
       pg_catalog.format('select pg_catalog.has_column_privilege(%L, %L, %L, %L)', pg_catalog.pg_get_userbyid(x.grantee), c.oid::regclass::text, a.attname, x.privilege_type) as still
  from pg_catalog.pg_class c join pg_catalog.pg_attribute a on a.attrelid = c.oid, pg_catalog.aclexplode(a.attacl) x
 where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r' and a.attacl is not null
   and (c.oid::regclass::text = any (:'NEWTABLES'::text[]) or pg_catalog.pg_get_userbyid(x.grantee) = any (:'NEWROLES'::text[]))
   and pg_catalog.pg_get_userbyid(x.grantee) <> all (:'J6ROLES'::text[]) and pg_catalog.pg_get_userbyid(x.grantee) not in ('gym_command_accept','gym_command_exec','gym_class_read','gym_class_count','gym_order_read','gym_link_read','gym_inbox_read','gym_pass_read','gym_past_pass','gym_pass_admin','gym_history_read','gym_calendar_read','gym_roster_read')
union all
select 'function',
       p.oid::regprocedure::text || ' EXECUTE>' || pg_catalog.pg_get_userbyid(x.grantee),
       pg_catalog.pg_get_userbyid(x.grantee), pg_catalog.pg_get_userbyid(x.grantor),
       pg_catalog.format('revoke execute on function %s from %I', p.oid::regprocedure, pg_catalog.pg_get_userbyid(x.grantee)),
       pg_catalog.format('select pg_catalog.has_function_privilege(%L, %L, %L)', pg_catalog.pg_get_userbyid(x.grantee), p.oid::regprocedure::text, 'EXECUTE')
  from pg_catalog.pg_proc p, pg_catalog.aclexplode(p.proacl) x
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and x.privilege_type = 'EXECUTE' and x.grantee <> p.proowner
   -- 작업 7 X8의 관리자·등록 회원 판정. 기존 다섯 시나리오 밖이므로 journey-7/probe.py에서 회수한다.
   -- B1의 두 조회 역할은 b1-calendar에서 열·함수 권한을 별도 회수한다.
   -- 작업 8의 전용 조회·집계는 journey-8/probe8.py에서 별도 회수한다.
   and pg_catalog.pg_get_userbyid(x.grantee) not in ('gym_class_read','gym_class_count','gym_order_read','gym_link_read','gym_inbox_read','gym_pass_read','gym_past_pass','gym_pass_admin','gym_history_read','gym_calendar_read','gym_roster_read')
   and not (p.oid='private.check_actor(uuid,uuid,text,uuid)'::regprocedure and x.grantee='gym_member_read'::regrole)
   and (p.pronamespace::regnamespace::text || '.' || p.proname = any (:'NEWFUNCS'::text[])
        or p.oid = 'private.check_actor(uuid,uuid,text,uuid)'::regprocedure
        or pg_catalog.pg_get_userbyid(x.grantee) = any (:'NEWROLES'::text[]))
   and pg_catalog.pg_get_userbyid(x.grantee) <> all (:'J6ROLES'::text[]) and pg_catalog.pg_get_userbyid(x.grantee) not in ('gym_command_accept','gym_command_exec','gym_class_read','gym_class_count','gym_order_read','gym_link_read','gym_inbox_read','gym_pass_read','gym_past_pass','gym_pass_admin','gym_history_read','gym_calendar_read','gym_roster_read')
union all
select 'schema',
       n.nspname || ' USAGE>' || pg_catalog.pg_get_userbyid(x.grantee),
       pg_catalog.pg_get_userbyid(x.grantee), pg_catalog.pg_get_userbyid(x.grantor),
       pg_catalog.format('revoke usage on schema %I from %I', n.nspname, pg_catalog.pg_get_userbyid(x.grantee)),
       pg_catalog.format('select pg_catalog.has_schema_privilege(%L, %L, %L)', pg_catalog.pg_get_userbyid(x.grantee), n.nspname, 'USAGE')
  from pg_catalog.pg_namespace n, pg_catalog.aclexplode(n.nspacl) x
 where x.privilege_type = 'USAGE' and pg_catalog.pg_get_userbyid(x.grantee) = any (:'NEWROLES'::text[]);

create function pg_temp.gtj4w_probe(k jsonb) returns table (o integer, kind text, label text, grantee text, verdict text, detail text)
  language plpgsql as $f$
declare p record; base text[]; cur text[]; still boolean; d text; i integer; n integer := 0;
begin
  set local client_min_messages = error;   -- 부여자 불일치 경고는 still 확인으로 잡는다
  base := pg_temp.gtj4w_run(k);
  o := 0; kind := 'base'; label := 'baseline'; grantee := '-'; verdict := pg_catalog.array_to_string(base, ';'); detail := '-';
  return next;
  for p in select * from gtj4w_privs order by 1, 2 loop
    n := n + 1;
    cur := null; still := null;
    begin
      if p.grantor <> 'postgres' then
        execute pg_catalog.format('set local role %I', p.grantor);
      end if;
      execute p.stmt;
      reset role;
      execute p.still into still;
      cur := pg_temp.gtj4w_run(k);
      raise exception using errcode = 'GTW01';
    exception
      when sqlstate 'GTW01' then null;
      when others then d := 'probe ERR:' || sqlstate || ':' || sqlerrm;
    end;
    o := n; kind := p.kind; label := p.label; grantee := p.grantee;
    if cur is null then
      verdict := 'PROBE_ERR'; detail := pg_catalog.translate(coalesce(d, '-'), '|', '/');
    elsif still then
      verdict := 'NOT_REVOKED'; detail := p.grantor;
    else
      d := '';
      for i in 1 .. pg_catalog.array_length(base, 1) loop
        if cur[i] is distinct from base[i] then
          d := d || case when d = '' then '' else ', ' end ||
               case when cur[i] like '%=ERR:%' then pg_catalog.left(cur[i], 120) else pg_catalog.split_part(cur[i], '=', 1) || '=결과 다름' end;
        end if;
      end loop;
      verdict := case when d = '' then 'UNUSED' else 'NEEDED' end;
      detail := case when d = '' then '-' else d end;
    end if;
    return next;
  end loop;
end $f$;

create temp table gtj4w_res as select * from pg_temp.gtj4w_probe(:'wk'::jsonb);

-- 권한별 상세(stdout, 기록용)
\pset tuples_only on
\pset format unaligned
select 'PROBE|' || kind || '|' || label || '|' || verdict || '|' || detail from gtj4w_res where kind <> 'base' order by o;
\pset tuples_only off
\pset format aligned

\warn SECTION|W|postgres|작업 4 권한 최소성 탐침(06:46, 권한 하나씩 빼고 시나리오 재실행, 한 거래 롤백)
\warn CHECK|W00|postgres|기준 실행(아무것도 빼지 않음)의 다섯 시나리오에 오류 없음|ALLOW:prov=ok,grant=ok,member=ok,admin=ok,deploy=ok
select pg_catalog.string_agg(pg_catalog.split_part(s, '=', 1) || '=' || case when s like '%=ERR:%' then pg_catalog.substr(s, pg_catalog.strpos(s, '=') + 1) else 'ok' end, ',' order by o2) as n
  from gtj4w_res r, pg_catalog.unnest(pg_catalog.string_to_array(r.verdict, ';')) with ordinality u(s, o2) where r.kind = 'base' \gset
\warn ROWS|:n
\warn CHECK|W01|postgres|탐침한 권한 수(열·함수·스키마)|ALLOW:column=87,function=20,schema=8
select 'column=' || pg_catalog.count(*) filter (where kind = 'column') || ',function=' || pg_catalog.count(*) filter (where kind = 'function')
       || ',schema=' || pg_catalog.count(*) filter (where kind = 'schema') as n from gtj4w_res where kind <> 'base' \gset
\warn ROWS|:n
\warn CHECK|W02|postgres|권한 대상별 탐침 수|ALLOW:authenticated=6,gym_actor_check=8,gym_admin_grant=21,gym_admin_read=20,gym_center_provision=31,gym_member_read=23,gym_op_admin=3,gym_op_center=3
select pg_catalog.string_agg(g || '=' || c, ',' order by g collate "C") as n
  from (select grantee g, pg_catalog.count(*) c from gtj4w_res where kind <> 'base' group by grantee) s \gset
\warn ROWS|:n
\warn CHECK|W03|postgres|빼도 다섯 시나리오가 그대로인 권한(UNUSED, 06:46 위반) 목록|ALLOW:-
select coalesce(pg_catalog.string_agg(label, ',' order by o), '-') as n from gtj4w_res where verdict = 'UNUSED' \gset
\warn ROWS|:n
\warn CHECK|W04|postgres|REVOKE 가 듣지 않았거나 탐침이 멈춘 권한 수|ALLOW:0
select pg_catalog.count(*) as n from gtj4w_res where verdict in ('NOT_REVOKED', 'PROBE_ERR') \gset
\warn ROWS|:n
rollback;
\warn SECTION|END|postgres|끝
