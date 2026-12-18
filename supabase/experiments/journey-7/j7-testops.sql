-- 작업 7 시험 전용 동작(오케스트레이터 결정 2026-12-18 쟁점 1 가). 회원·관리자 접수 업무(작업 8~10)가 아직 없어
-- 실행기가 등록부에 시험 동작 셋을 넣고 실제 26·accept·X7·S1·X8 로 시험한다. postgres 로 실행, 시험 도구 SET 창(gym_deploy) 필요.
--   스키마 gtj7(효과 표, 중복을 세려고 유일 제약 없음), 정규화 core.gtj7_input, 업무 core.gtj7_handler(배포 역할 소유 INVOKER:
--   등록부 규칙상 core·gym_deploy 소유만 등록 가능), 등록 행 gtj7_member(회원)·gtj7_registered(등록 회원)·gtj7_admin(관리자).
--   업무 모드: ok(효과 1·OK), reject(효과를 쓰고 STATE_CHANGED 로 거절 → 효과·준비 변경 롤백), fail(효과 뒤 GT599 예외),
--             hold(advisory 75071 관문에서 대기 뒤 OK), deadline(t ≥ until 이면 BOOKING_CLOSED, 아니면 OK)
-- SQL 시험·탐침은 거래 안에서 \ir 로 만들고 롤백한다(클라우드 포함). 로컬 여러 연결 시험은 커밋하고 프로젝트 로컬 DB를 시드 상태로 초기화한다.
create schema gtj7;
revoke all on schema gtj7 from public;
create table gtj7.effects (
  id          uuid not null default pg_catalog.gen_random_uuid() primary key,
  command_id  uuid not null,
  center_id   uuid not null,
  actor_kind  text not null,
  actor_id    uuid,
  tag         text not null,
  received_at timestamptz not null,
  at          timestamptz not null default pg_catalog.clock_timestamp()
);
grant usage on schema gtj7 to gym_command_exec;
grant select (id), insert (command_id, center_id, actor_kind, actor_id, tag, received_at) on gtj7.effects to gym_command_exec;

set local role gym_deploy;
create function core.gtj7_input(p_input jsonb) returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_keys text[];
  v_until timestamptz;
begin
  select pg_catalog.array_agg(k order by k) into v_keys from pg_catalog.jsonb_object_keys(p_input) k;
  if v_keys is distinct from array['mode', 'tag'] and v_keys is distinct from array['mode', 'tag', 'until'] then
    raise exception 'INVALID_INPUT: 키는 mode·tag(·until)' using errcode = 'GT400';
  end if;
  if pg_catalog.jsonb_typeof(p_input -> 'mode') <> 'string' or pg_catalog.jsonb_typeof(p_input -> 'tag') <> 'string'
     or (p_input ->> 'mode') not in ('ok', 'reject', 'fail', 'hold', 'deadline')
     or ((p_input ->> 'mode') = 'deadline') <> (p_input ? 'until') then
    raise exception 'INVALID_INPUT: mode·tag·until 값' using errcode = 'GT400';
  end if;
  if p_input ? 'until' then
    if pg_catalog.jsonb_typeof(p_input -> 'until') <> 'string' or (p_input ->> 'until') !~ '(Z|[+-][0-9]{2}:?[0-9]{2})$' then
      raise exception 'INVALID_INPUT: until 은 오프셋 있는 시각' using errcode = 'GT400';
    end if;
    v_until := (p_input ->> 'until')::timestamptz;
    return pg_catalog.jsonb_build_object('mode', p_input ->> 'mode', 'tag', p_input ->> 'tag',
             'until', pg_catalog.to_char(v_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  end if;
  return pg_catalog.jsonb_build_object('mode', p_input ->> 'mode', 'tag', p_input ->> 'tag');
end $$;
create function core.gtj7_handler(p_command_id uuid, p_center_id uuid, p_actor_kind text, p_actor_id uuid,
                                  p_at timestamptz, p_arguments jsonb)
  returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_mode text := p_arguments ->> 'mode';
  v_id uuid;
begin
  if v_mode = 'deadline' and p_at >= (p_arguments ->> 'until')::timestamptz then
    return pg_catalog.jsonb_build_object('code', 'BOOKING_CLOSED', 'ref', null);   -- 판정 시각은 언제나 접수 t
  end if;
  if v_mode = 'hold' then
    perform pg_catalog.pg_advisory_xact_lock(75071, 1);   -- 시험 관문(앱 예약 72001~72099 밖)
  end if;
  insert into gtj7.effects (command_id, center_id, actor_kind, actor_id, tag, received_at)
  values (p_command_id, p_center_id, p_actor_kind, p_actor_id, p_arguments ->> 'tag', p_at)
  returning id into v_id;
  if v_mode = 'reject' then
    return pg_catalog.jsonb_build_object('code', 'STATE_CHANGED', 'ref', null);
  elsif v_mode = 'fail' then
    raise exception 'gtj7 업무 실패(주입)' using errcode = 'GT599';
  end if;
  return pg_catalog.jsonb_build_object('code', 'OK', 'ref', v_id);
end $$;
revoke all on function core.gtj7_input(jsonb), core.gtj7_handler(uuid, uuid, text, uuid, timestamptz, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function core.gtj7_input(jsonb), core.gtj7_handler(uuid, uuid, text, uuid, timestamptz, jsonb) to gym_command_exec;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler, result_key) values
  ('gtj7_member', 'member', 'member', 'core.gtj7_input(jsonb)', 'core.gtj7_handler(uuid, uuid, text, uuid, timestamptz, jsonb)', 'effect_id'),
  ('gtj7_registered', 'member', 'registered', 'core.gtj7_input(jsonb)', 'core.gtj7_handler(uuid, uuid, text, uuid, timestamptz, jsonb)', 'effect_id'),
  ('gtj7_admin', 'admin', 'admin', 'core.gtj7_input(jsonb)', 'core.gtj7_handler(uuid, uuid, text, uuid, timestamptz, jsonb)', 'effect_id');
reset role;
