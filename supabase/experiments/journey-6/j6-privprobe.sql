-- 작업 9의 수강권 전용 역할은 journey-9/probe9.py에서 실제 조회로 회수한다.
-- 작업 6 권한 최소성 탐침(postgres 로 실행, 마이그레이션 아님, 한 거래 롤백). 작업 4 의 j4-privprobe.sql 과 같은 방법.
-- 06:46 "소유자는 참조 스키마 USAGE와 실제 사용하는 열·함수만 받는다"를 실제로 빼 보고 확인한다.
--   대상: 작업 6 이 준 권한 전부를 카탈로그에서 찾는다.
--     열 권한   = 작업 6 의 새 표 9개에 붙은 열 권한 전부 + 새 역할 2개가 앞 표에서 받은 열 권한
--     표 권한   = 새 표의 표 단위 권한(23 DELETE)
--     함수 권한 = 작업 6 의 새 함수 EXECUTE 전부 + 새 역할 2개가 받은 함수 EXECUTE
--     스키마    = 새 역할 2개가 받은 스키마 USAGE
--   방법: 권한 하나씩 REVOKE(부여자 역할로, 하위 거래) → 아래 세 시나리오 → 하위 거래 롤백. 기준 실행과 하나라도 결과가 다르면
--     쓰이는 권한(NEEDED), 모두 같으면 이 범위 코드가 쓰지 않는 권한(UNUSED, 06:46 위반)이다. REVOKE 뒤 has_*_privilege 로 확인한다.
--   시나리오(각각 하위 거래 롤백)
--     notify  : 시험 실행 역할의 core.notify 9종(적격 기기 2대·전체 OFF·종류 OFF·미등록·끝난 세션·종료 표식·비활성·등록 결과·해제·
--               폐강·발급) + core.expire_due_waits(wait_ended) 의 21 내용과 24 수
--     register: 32 첫 등록·같은 R·정상 갱신·reset 교체·인계·잘못된 토큰, X8 원 세션·다른 세션(요청 문맥 claims)
--     deploy  : 새 함수 소유자가 배포 때처럼 자기 함수 EXECUTE 를 회수했다 다시 부여(작업 4 결정 20 과 같은 해석)
-- 출력: 판정 WP00~WP04(stderr), 권한별 상세 PROBE|종류|권한|판정|달라진 시나리오(stdout, 기록용).
--   판정 ID 는 j6-checks.sql 의 마감 대기 정리 W01~W08 과 겹치지 않게 WP 로 둔다(독립 검증 의견 O1 반영, 2026-12-18. 기록 13절).
-- 커밋되는 변경은 없다. SET ROLE 을 쓰므로 실행기가 연 시험 도구 SET 창 안에서 돈다.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j6-vars.sql
\set n ''
\set NEWTABLES '{app.booking_events,app.bookings,app.notification_preferences,app.pass_class_types,app.pass_holds,app.pass_ledger,app.passes,app.push_devices,app.push_outbox}'
\set NEWFUNCS '{api.register_device,core.apply_ledger,core.expire_due_waits,core.notify,core.record_booking_event,private.member_session_valid,private.register_device_from_session}'
-- 작업 7 접수·실행 권한은 journey-7/probe.py와 j7-checks.sql에서 별도 검사한다.
\set NEWROLES '{gym_notify,gym_device_write}'

begin;
\ir j6-setup.sql
select pg_catalog.jsonb_build_object('U1', :'U1', 'S1', :'S1', 'S1B', :'S1B', 'U4', :'U4', 'S4', :'S4')::text as wk \gset

-- 시나리오(postgres 로 호출. 안에서 실행 역할로 바꾸고 끝에 되돌린다). 결과는 무작위 id 를 뺀 내용 문자열
create function pg_temp.gtj6w_notify(k jsonb) returns text language plpgsql as $f$
declare r text := ''; c1 uuid := '00000000-0000-4000-8000-000000694001'; c2 uuid := '00000000-0000-4000-8000-000000694002';
  l1 uuid := '00000000-0000-4000-8000-000000699101'; l3 uuid := '00000000-0000-4000-8000-000000699103';
  x text; lp1 uuid;
begin
  select id into lp1 from app.pass_ledger where pass_id = '00000000-0000-4000-8000-00000069a001' and kind = 'issue';
  set local role gtj6_exec;
  foreach x in array array['00000000-0000-4000-8000-000000692001:00000000-0000-4000-8000-00000069b001',
                           '00000000-0000-4000-8000-000000692002:00000000-0000-4000-8000-00000069b002',
                           '00000000-0000-4000-8000-000000692003:00000000-0000-4000-8000-00000069b003',
                           '00000000-0000-4000-8000-000000692004:00000000-0000-4000-8000-00000069b004',
                           '00000000-0000-4000-8000-000000692005:00000000-0000-4000-8000-00000069b005',
                           '00000000-0000-4000-8000-000000692006:00000000-0000-4000-8000-00000069b006',
                           '00000000-0000-4000-8000-000000692007:00000000-0000-4000-8000-00000069b007'] loop
    r := r || coalesce(left(core.notify(c1, split_part(x, ':', 1)::uuid, 'booked', split_part(x, ':', 2)::uuid, null, l1, null, null)::text, 0), 'null') || ';';
  end loop;
  r := r || (core.notify(c1, '00000000-0000-4000-8000-000000692008', 'registration', '00000000-0000-4000-8000-00000069d001', 'approved', null, null, null) is not null)::text;
  r := r || (core.notify(c2, '00000000-0000-4000-8000-000000692008', 'registration', '00000000-0000-4000-8000-00000069d002', 'rejected', null, null, null) is not null)::text;
  r := r || (core.notify(c1, '00000000-0000-4000-8000-000000692007', 'disconnected', '00000000-0000-4000-8000-00000069d003', null, null, null, null) is not null)::text;
  r := r || (core.notify(c1, '00000000-0000-4000-8000-000000692001', 'class_cancelled', l3, null, l3, null, null) is not null)::text;
  r := r || (core.notify(c1, '00000000-0000-4000-8000-000000692001', 'pass_issued', lp1, null, null, '00000000-0000-4000-8000-00000069a001', null) is not null)::text;
  r := r || '|exp=' || core.expire_due_waits(c1, pg_catalog.now(), null);
  reset role;
  return r || '|' || (select pg_catalog.string_agg(f.member_id::text || ':' || f.kind || ':' || f.title || ':' || f.body || ':' || coalesce(f.class_date::text, '-') || ':' ||
                                                    (select pg_catalog.count(*) from app.push_outbox o where o.notification_id = f.id), ';' order by f.member_id, f.event_key)
                        from app.notifications f where f.center_id in (c1, c2));
end $f$;

create function pg_temp.gtj6w_register(k jsonb) returns text language plpgsql as $f$
declare r text; j jsonb; v1 text; v2 text; e text;
begin
  perform pg_temp.gtj6_claims((k->>'U4')::uuid, (k->>'S4')::uuid);
  set local role authenticated;
  j := api.register_device('ExponentPushToken[gtj6-w1]', 'ios', false, '00000000-0000-4000-8000-000000693001');
  v1 := j->'data'->>'device_id'; r := (j->>'ok');
  j := api.register_device('ExponentPushToken[gtj6-w1]', 'ios', false, '00000000-0000-4000-8000-000000693001');
  r := r || '|' || (j->'data'->>'device_id' = v1)::text;
  j := api.register_device('ExponentPushToken[gtj6-w1]', 'android', false, '00000000-0000-4000-8000-000000693002');
  r := r || '|' || (j->'data'->>'device_id' = v1)::text;
  j := api.register_device('ExponentPushToken[gtj6-w1]', 'android', true, '00000000-0000-4000-8000-000000693003');
  v2 := j->'data'->>'device_id'; r := r || '|' || (v2 <> v1)::text;
  j := api.register_device('demo-token', 'ios', false, '00000000-0000-4000-8000-000000693004');
  r := r || '|' || coalesce(j->'error'->>'code', 'ok');
  j := api.get_command_result('register_device', '00000000-0000-4000-8000-000000693001', null,
                              pg_catalog.jsonb_build_object('token', 'ExponentPushToken[gtj6-w1]', 'platform', 'ios', 'reset', false));
  r := r || '|' || coalesce(j->'data'->>'state', j->'error'->>'code') || ':' || coalesce((j->'data'->'result'->>'device_id' = v1)::text, '-');
  reset role;
  perform pg_temp.gtj6_claims((k->>'U1')::uuid, (k->>'S1')::uuid);
  set local role authenticated;
  j := api.register_device('ExponentPushToken[gtj6-w1]', 'ios', false, '00000000-0000-4000-8000-000000693005');
  r := r || '|' || (j->>'ok');
  reset role;
  perform pg_temp.gtj6_claims((k->>'U1')::uuid, (k->>'S1B')::uuid);
  set local role authenticated;
  j := api.get_command_result('register_device', '00000000-0000-4000-8000-000000693005', null,
                              pg_catalog.jsonb_build_object('token', 'ExponentPushToken[gtj6-w1]', 'platform', 'ios', 'reset', false));
  r := r || '|' || coalesce(j->'data'->>'state', j->'error'->>'code');
  reset role;
  return r || '|' || (select pg_catalog.string_agg(d.member_id::text || ':' || d.token || ':' || d.platform || ':' || d.token_kind, ';' order by d.member_id, d.token)
                        from app.push_devices d where d.member_id in ('00000000-0000-4000-8000-000000692001', '00000000-0000-4000-8000-000000692004'));
end $f$;

-- 배포: 소유자가 자기 함수 EXECUTE 를 회수했다 다시 부여(이 마이그레이션이 실제로 한 동작, 결과는 권한 유지 여부)
create function pg_temp.gtj6w_deploy(k jsonb) returns text language plpgsql as $f$
begin
  set local role gym_device_write;
  revoke execute on function private.register_device_from_session(text, text, boolean, uuid) from authenticated;
  grant execute on function private.register_device_from_session(text, text, boolean, uuid) to authenticated;
  reset role;
  set local role gym_notify;
  revoke execute on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) from gtj6_exec;
  grant execute on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) to gtj6_exec;
  reset role;
  set local role gym_actor_check;
  revoke execute on function private.member_session_valid(uuid, uuid) from gym_notify;
  grant execute on function private.member_session_valid(uuid, uuid) to gym_notify;
  reset role;
  return pg_catalog.has_function_privilege('authenticated', 'private.register_device_from_session(text,text,boolean,uuid)', 'EXECUTE')::text
    || '|' || pg_catalog.has_function_privilege('gtj6_exec', 'core.notify(uuid,uuid,text,uuid,text,uuid,uuid,uuid)', 'EXECUTE')::text
    || '|' || pg_catalog.has_function_privilege('gym_notify', 'private.member_session_valid(uuid,uuid)', 'EXECUTE')::text;
end $f$;
-- 세 시나리오를 각각 하위 거래에서 돌리고 되돌린다. 결과는 시나리오별 "이름=md5" 또는 "이름=ERR:SQLSTATE:메시지"
create function pg_temp.gtj6w_run(k jsonb) returns text[] language plpgsql as $f$
declare s text; x text; out text[] := '{}';
begin
  foreach s in array array['notify', 'register', 'deploy'] loop
    begin
      execute format('select pg_temp.gtj6w_%s($1)', s) into x using k;
      raise exception using errcode = 'GTW02';
    exception
      when sqlstate 'GTW02' then out := out || (s || '=' || pg_catalog.md5(x));
      when others then out := out || (s || '=ERR:' || sqlstate || ':' || pg_catalog.translate(sqlerrm, '|', '/'));
    end;
  end loop;
  return out;
end $f$;

-- 작업 6 이 준 권한 목록(종류, 표시 이름, 부여자, REVOKE 문, 남아 있는지 확인하는 식). 시험 역할 gtj6_exec 이 받은 것은 뺀다.
create temp table gtj6w_privs as
select 'column'::text as kind,
       c.oid::regclass::text || '.' || a.attname || ' ' || x.privilege_type || '>' || pg_catalog.pg_get_userbyid(x.grantee) as label,
       pg_catalog.pg_get_userbyid(x.grantee) as grantee, pg_catalog.pg_get_userbyid(x.grantor) as grantor,
       pg_catalog.format('revoke %s (%I) on %s from %I', x.privilege_type, a.attname, c.oid::regclass, pg_catalog.pg_get_userbyid(x.grantee)) as stmt,
       pg_catalog.format('select pg_catalog.has_column_privilege(%L, %L, %L, %L)', pg_catalog.pg_get_userbyid(x.grantee), c.oid::regclass::text, a.attname, x.privilege_type) as still
  from pg_catalog.pg_class c join pg_catalog.pg_attribute a on a.attrelid = c.oid, pg_catalog.aclexplode(a.attacl) x
 where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r' and a.attacl is not null
   and (c.oid::regclass::text = any (:'NEWTABLES'::text[]) or pg_catalog.pg_get_userbyid(x.grantee) = any (:'NEWROLES'::text[]))
   and pg_catalog.pg_get_userbyid(x.grantee) not in ('gtj6_exec','gym_command_accept','gym_command_exec','gym_class_read','gym_class_count','gym_pass_read','gym_past_pass','gym_pass_admin','gym_calendar_read','gym_roster_read','gym_history_read')
union all
select 'table',
       c.oid::regclass::text || ' ' || x.privilege_type || '>' || pg_catalog.pg_get_userbyid(x.grantee),
       pg_catalog.pg_get_userbyid(x.grantee), pg_catalog.pg_get_userbyid(x.grantor),
       pg_catalog.format('revoke %s on %s from %I', x.privilege_type, c.oid::regclass, pg_catalog.pg_get_userbyid(x.grantee)),
       pg_catalog.format('select pg_catalog.has_table_privilege(%L, %L, %L)', pg_catalog.pg_get_userbyid(x.grantee), c.oid::regclass::text, x.privilege_type)
  from pg_catalog.pg_class c, pg_catalog.aclexplode(c.relacl) x
 where c.oid::regclass::text = any (:'NEWTABLES'::text[]) and x.grantee <> c.relowner and pg_catalog.pg_get_userbyid(x.grantee) not in ('gtj6_exec','gym_command_accept','gym_command_exec','gym_class_read','gym_class_count','gym_pass_read','gym_past_pass','gym_pass_admin','gym_history_read')
union all
select 'function',
       p.oid::regprocedure::text || ' EXECUTE>' || pg_catalog.pg_get_userbyid(x.grantee),
       pg_catalog.pg_get_userbyid(x.grantee), pg_catalog.pg_get_userbyid(x.grantor),
       pg_catalog.format('revoke execute on function %s from %I', p.oid::regprocedure, pg_catalog.pg_get_userbyid(x.grantee)),
       pg_catalog.format('select pg_catalog.has_function_privilege(%L, %L, %L)', pg_catalog.pg_get_userbyid(x.grantee), p.oid::regprocedure::text, 'EXECUTE')
  from pg_catalog.pg_proc p, pg_catalog.aclexplode(p.proacl) x
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and x.privilege_type = 'EXECUTE' and x.grantee <> p.proowner and pg_catalog.pg_get_userbyid(x.grantee) not in ('gtj6_exec','gym_command_accept','gym_command_exec','gym_class_read','gym_class_count','gym_pass_read','gym_past_pass','gym_pass_admin','gym_history_read')
   and (p.pronamespace::regnamespace::text || '.' || p.proname = any (:'NEWFUNCS'::text[])
        or pg_catalog.pg_get_userbyid(x.grantee) = any (:'NEWROLES'::text[]))
union all
select 'schema',
       n.nspname || ' USAGE>' || pg_catalog.pg_get_userbyid(x.grantee),
       pg_catalog.pg_get_userbyid(x.grantee), pg_catalog.pg_get_userbyid(x.grantor),
       pg_catalog.format('revoke usage on schema %I from %I', n.nspname, pg_catalog.pg_get_userbyid(x.grantee)),
       pg_catalog.format('select pg_catalog.has_schema_privilege(%L, %L, %L)', pg_catalog.pg_get_userbyid(x.grantee), n.nspname, 'USAGE')
  from pg_catalog.pg_namespace n, pg_catalog.aclexplode(n.nspacl) x
 where x.privilege_type = 'USAGE' and pg_catalog.pg_get_userbyid(x.grantee) = any (:'NEWROLES'::text[]);

create function pg_temp.gtj6w_probe(k jsonb) returns table (o integer, kind text, label text, grantee text, verdict text, detail text)
  language plpgsql as $f$
declare p record; base text[]; cur text[]; still boolean; d text; i integer; n integer := 0;
begin
  set local client_min_messages = error;   -- 부여자 불일치 경고는 still 확인으로 잡는다
  base := pg_temp.gtj6w_run(k);
  o := 0; kind := 'base'; label := 'baseline'; grantee := '-'; verdict := pg_catalog.array_to_string(base, ';'); detail := '-';
  return next;
  for p in select * from gtj6w_privs order by 1, 2 loop
    n := n + 1;
    cur := null; still := null;
    begin
      if p.grantor <> 'postgres' then
        execute pg_catalog.format('set local role %I', p.grantor);
      end if;
      execute p.stmt;
      reset role;
      execute p.still into still;
      cur := pg_temp.gtj6w_run(k);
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

create temp table gtj6w_res as select * from pg_temp.gtj6w_probe(:'wk'::jsonb);

-- 권한별 상세(stdout, 기록용)
\pset tuples_only on
\pset format unaligned
select 'PROBE|' || kind || '|' || label || '|' || verdict || '|' || detail from gtj6w_res where kind <> 'base' order by o;
\pset tuples_only off
\pset format aligned

\warn SECTION|WP|postgres|작업 6 권한 최소성 탐침(06:46, 권한 하나씩 빼고 시나리오 재실행, 한 거래 롤백)
\warn CHECK|WP00|postgres|기준 실행(아무것도 빼지 않음)의 세 시나리오에 오류 없음|ALLOW:notify=ok,register=ok,deploy=ok
select pg_catalog.string_agg(pg_catalog.split_part(s, '=', 1) || '=' || case when s like '%=ERR:%' then pg_catalog.substr(s, pg_catalog.strpos(s, '=') + 1) else 'ok' end, ',' order by o2) as n
  from gtj6w_res r, pg_catalog.unnest(pg_catalog.string_to_array(r.verdict, ';')) with ordinality u(s, o2) where r.kind = 'base' \gset
\warn ROWS|:n
\warn CHECK|WP01|postgres|탐침한 권한 수(열·표·함수·스키마)|ALLOW:column=87,table=1,function=14,schema=5
select 'column=' || pg_catalog.count(*) filter (where kind = 'column') || ',table=' || pg_catalog.count(*) filter (where kind = 'table')
       || ',function=' || pg_catalog.count(*) filter (where kind = 'function') || ',schema=' || pg_catalog.count(*) filter (where kind = 'schema') as n
  from gtj6w_res where kind <> 'base' \gset
\warn ROWS|:n
\warn CHECK|WP02|postgres|권한 대상별 탐침 수|ALLOW:authenticated=2,gym_device_write=43,gym_notify=62
select pg_catalog.string_agg(g || '=' || c, ',' order by g collate "C") as n
  from (select grantee g, pg_catalog.count(*) c from gtj6w_res where kind <> 'base' group by grantee) s \gset
\warn ROWS|:n
\warn CHECK|WP03|postgres|빼도 세 시나리오가 그대로인 권한(UNUSED, 06:46 위반) 목록|ALLOW:-
select coalesce(pg_catalog.string_agg(label, ',' order by o), '-') as n from gtj6w_res where verdict = 'UNUSED' \gset
\warn ROWS|:n
\warn CHECK|WP04|postgres|REVOKE 가 듣지 않았거나 탐침이 멈춘 권한 수|ALLOW:0
select pg_catalog.count(*) as n from gtj6w_res where verdict in ('NOT_REVOKED', 'PROBE_ERR') \gset
\warn ROWS|:n
rollback;
\warn SECTION|END|postgres|끝
