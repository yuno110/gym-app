-- =====================================================================================
-- 8단계 여정 작업 7: 공통 접수와 복구
--   표   26 private.pending_commands(접수 대기) + 작업 5 인계 열 epoch·accept_seq,
--        private.command_operations(동작 등록부), private.command_control(멈춤·재시작·시계 감시 통제 한 행),
--        private.command_center_state(센터별 마지막 실행 (t, vxid) = 역전 검출 D1·D2), 25 created_at 색인
--   함수 접수 private.accept(상속)·private.submit_command_from_session(회원·관리자 일반 접수 진입점),
--        S2 private.expire_waits(C)·expire_waits_centers()(시스템 접수, 마감 대기 정리),
--        실행 거래 private.execute_command(Q)(선두·관찰·요청 키·계정·회원·센터 잠금·D1·재검사·마감 정리·업무·결과·Q 제거),
--        X7 process_command, S1 drain_next()·drain_commands(절차)·watch_clock(), X8 접수 건 확장(command_lookup),
--        운영자 halt_commands·resume_commands(ORDER_UNCERTAIN 격리 처리)·command_status, 25 정리 prune_command_results
-- 근거: docs/plan/stages/08-backend.md:26(작업 7)·:31, docs/backend/04-table-specification.md:621-669(25·26),
--       05-database-functions.md:58-85(2절 접수·실행·순서 불명)·:344-353(9절 작업), 06-security.md:157·176·186·237·238·250·251·
--       280-288·305-309, 07-api-specification.md:52-68(2절)·:82(TEMPORARILY_UNAVAILABLE)·:350-351(S1·S2)
-- 범위 결정(2026-12-18 오케스트레이터, 쟁점 1~10 모두 권고안): 동작 등록부(업무 함수는 regprocedure, 문자열로 받은 이름을
--   SQL 에 넣지 않음, 쓰기는 배포 역할만·읽기는 실행 소유자만), 실제 등록 동작은 S2 시스템 expire_waits 하나(회원·관리자
--   경로는 실행기의 시험 전용 동작으로 시험), Cron 등록 없음(수동 실행), DB 설정 변경 없음, ORDER_UNCERTAIN(retryable=false),
--   재시작 뒤 운영자 재개, 실행 소유자는 실제 호출 경로가 쓰는 권한만, 탈퇴는 26 형태·장벽만(S1 은 실행하지 않음),
--   운영 코드에 시험용 시계 보정 장치 없음, 25 보관 30일(사용자 결정 2026-12-18) 예외 두 종류.
-- 사용자 결정(2026-12-18): 실행 거래 lock_timeout 2초(넘으면 실행 거래 전체 롤백, Q·t 유지, X7·S1 재실행) → execute_command 의
--   함수 설정 lock_timeout = '2s'. 25 보관 30일 → prune_command_results.
-- 실행 기록: docs/backend/evidence/2026-12-18-journey-7.md
--
-- 실행 주체: postgres. 첫 마이그레이션의 규칙(docs/backend/local-setup.md#migration-rules)을 그대로 따른다.
--   SET 켜기(이 파일에서 SET ROLE 로 쓰는 역할만) → 작업 → 끄기(같은 파일·같은 거래). 새 함수 소유자는 SET ROLE 뒤 전역 PUBLIC
--   EXECUTE 기본값을 회수한다. 정의자 함수를 만드는 소유자에게만 private CREATE 를 임시로 주고 같은 거래에서 회수한다.
--   앞 마이그레이션 8개는 고치지 않는다(X8 은 본문만 교체, 서명·소유·ACL 유지).
--
-- 새 역할(모두 NOLOGIN·NOINHERIT·NOBYPASSRLS)
--   함수 소유자(정의자)
--     gym_command_accept   접수용(06:186 "검사와 26 추가만, 실행 권한 없음"). submit_command_from_session, expire_waits(C), 선별 함수
--     gym_command_exec     실행용(06:251 실행 전용). 등록부를 읽는 유일한 역할. X7·S1·실행 거래·X8 조회 도우미·운영자 재개
--     gym_result_prune     25 정리(06:176 결과 삭제). 30일 경과 행만
--   서버·운영 실행 역할(06:280 각 행은 별도 역할이 전용 정의자만 실행)
--     gym_op_drain         S1 예약 실행기: drain_commands·drain_next·watch_clock
--     gym_op_center_jobs   S2 센터 작업: expire_waits·expire_waits_centers
--     gym_op_commands      운영자: halt_commands·resume_commands·command_status
--     gym_op_prune_results 25 정리 작업: prune_command_results
--
-- 오류 표기: 앱 RPC 는 07 1절 봉투. 업무 거절 코드는 등록된 업무 함수가 {"code":..,"ref":..} 로 돌려준다.
--   ORDER_UNCERTAIN(새 코드, retryable=false): 역행 격리 대상(운영자 재개 때 효과 없이 최종 처리). 07 오류 표 반영점.
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 역할(있으면 속성만 확인)
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_command_accept', 'gym_command_exec', 'gym_result_prune',
                           'gym_op_drain', 'gym_op_center_jobs', 'gym_op_commands', 'gym_op_prune_results'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 %의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
end $$;

-- [SET 켜기] 이 파일에서 SET ROLE 로 쓰는 역할만. 끝에서 끈다.
grant gym_deploy, gym_actor_check, gym_member_read, gym_notify, gym_command_accept, gym_command_exec, gym_result_prune
   to postgres with inherit false, set true;
-- 실행 역할은 SET ROLE 하지 않지만 다른 gym 역할과 같은 평소 상태(명시 행 INHERIT·SET FALSE)를 둔다.
grant gym_op_drain, gym_op_center_jobs, gym_op_commands, gym_op_prune_results to postgres with inherit false, set false;

-- 함수를 만드는 새 역할별 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2, SET ROLE 뒤 실행)
set role gym_command_accept; alter default privileges revoke execute on functions from public; reset role;
set role gym_command_exec;   alter default privileges revoke execute on functions from public; reset role;
set role gym_result_prune;   alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 스키마 권한
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant usage on schema private to gym_command_accept, gym_command_exec, gym_result_prune,
                                 gym_op_drain, gym_op_center_jobs, gym_op_commands, gym_op_prune_results;
grant usage on schema app to gym_command_accept, gym_command_exec, gym_result_prune;
grant usage on schema core to gym_command_exec;

-- -------------------------------------------------------------------------------------
-- 3. 표
-- -------------------------------------------------------------------------------------

-- 동작 등록부(변경형). 접수 동작마다 주체 종류·필요 판정·입력 정규화 함수·업무 함수·결과 키.
--   업무·정규화 함수는 regprocedure(OID)로 저장한다. 실행기는 OID 를 PostgreSQL 이 만든 한정 이름으로만 바꿔 부르고 값은 모두
--   매개변수로 넘긴다(요청에서 온 문자열이 SQL 문에 들어가지 않음). 등록 가능한 함수는 command_function_ok 가 정한다.
--   regprocedure 열은 pg_dump 가 이름·서명으로 옮기지만 pg_upgrade 는 이 형식이 있는 표를 거절한다(PostgreSQL pg_upgrade 문서의
--   reg* 제한). 주 버전 업그레이드 전 처리는 실행 기록 인계에 둔다.
create table private.command_operations (
  operation     text not null,
  actor_kind    text not null,
  required_role text,
  normalizer    regprocedure not null,
  handler       regprocedure not null,
  result_key    text,
  created_at    timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at    timestamptz not null,
  constraint command_operations_pkey primary key (operation),
  constraint command_operations_operation_check check (
    operation ~ '^[a-z][a-z0-9_]{0,62}$'
    and operation not in ('request_withdrawal', 'update_profile', 'register_device', 'remove_device', 'complete_signup')),
  constraint command_operations_actor_check check (
    (actor_kind = 'system' and required_role is null)
    or (actor_kind = 'member' and required_role in ('member', 'registered'))
    or (actor_kind = 'admin' and required_role = 'admin')),
  constraint command_operations_result_key_check check (result_key is null or result_key ~ '^[a-z][a-z0-9_]{0,62}$')
);
comment on table private.command_operations is
  '접수 동작 등록부(작업 7). 쓰기는 배포 역할만, 읽기는 실행 소유자만. 업무·정규화 함수는 core 의 배포 역할 소유 INVOKER 고정 서명만';

-- 통제 한 행(변경형): 멈춤 상태·이유·시각, 재시작 검출 epoch(작업 5 결정 7), 역행 격리 경계(접수 순번), 시계 감시 고점
create table private.command_control (
  id                integer not null default 1,
  halted            boolean not null default false,
  halt_reason       text,
  halted_at         timestamptz,
  epoch             timestamptz not null,
  suspect_after_seq bigint,
  clock_hwm         timestamptz,
  clock_hwm_seq     bigint,
  resumed_at        timestamptz,
  created_at        timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at        timestamptz not null,
  constraint command_control_pkey primary key (id),
  constraint command_control_single check (id = 1),
  constraint command_control_halt_check check (
    (halted and halt_reason is not null and halted_at is not null)
    or (not halted and halt_reason is null and halted_at is null and suspect_after_seq is null)),
  constraint command_control_hwm_pair check ((clock_hwm is null) = (clock_hwm_seq is null)),
  constraint command_control_seq_check check ((suspect_after_seq is null or suspect_after_seq >= 0)
                                               and (clock_hwm_seq is null or clock_hwm_seq >= 0))
);
comment on table private.command_control is '접수·실행 통제 한 행(작업 7, 05:83-85). 멈춤·재시작 epoch·역행 격리 경계·시계 고점';

-- 센터별 마지막 실행 (t, vxid, epoch)(변경형). 접수 D2·실행 D1 역전 검출(작업 5 결정 8)
create table private.command_center_state (
  center_id         uuid not null,
  last_received_at  timestamptz not null,
  last_arrival_vxid text not null,
  last_epoch        timestamptz not null,
  created_at        timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at        timestamptz not null,
  constraint command_center_state_pkey primary key (center_id),
  constraint command_center_state_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict
);
comment on table private.command_center_state is '센터별 마지막 실행 순서 쌍(작업 7). 역전 검출 D1·D2 전용';

-- 접수 순번(시계와 무관하게 늘어나는 값, 역행 격리 경계 전용. 정렬에는 쓰지 않는다: 05:83)
create sequence private.command_accept_seq as bigint minvalue 1 no cycle;

-- 26 접수 대기(추가형). 04:648-667 의 열 + 작업 5 인계(epoch, accept_seq). 업무·세션 FK·요청 키 U 없음(04:662),
-- 센터 FK 없음(04:28 "26의 대상은 사본")
create table private.pending_commands (
  id                 uuid not null default pg_catalog.gen_random_uuid(),
  received_at        timestamptz not null,
  arrival_vxid       text not null,
  observed_vxids     text[] not null,
  epoch              timestamptz not null,
  accept_seq         bigint not null,
  center_id          uuid,
  actor_kind         text not null,
  actor_id           uuid,
  auth_user_id       uuid,
  session_id         uuid,
  reauthenticated_at timestamptz,
  operation          text not null,
  request_id         uuid not null,
  arguments          jsonb not null,
  created_at         timestamptz not null default pg_catalog.clock_timestamp(),
  constraint pending_commands_pkey primary key (id),
  constraint pending_commands_accept_seq_key unique (accept_seq),
  constraint pending_commands_actor_kind_check check (actor_kind in ('member', 'admin', 'system')),
  constraint pending_commands_actor_check check (
    (actor_kind = 'system' and actor_id is null and auth_user_id is null and session_id is null)
    or (actor_kind <> 'system' and actor_id is not null and auth_user_id is not null and session_id is not null)),
  constraint pending_commands_withdrawal_check check (
    (operation = 'request_withdrawal' and actor_kind = 'member' and reauthenticated_at is not null and center_id is null)
    or (operation <> 'request_withdrawal' and reauthenticated_at is null and center_id is not null)),
  constraint pending_commands_operation_not_blank check (pg_catalog.length(pg_catalog.btrim(operation)) > 0),
  constraint pending_commands_arguments_object check (pg_catalog.jsonb_typeof(arguments) = 'object'),
  constraint pending_commands_arrival_vxid_not_blank check (pg_catalog.length(pg_catalog.btrim(arrival_vxid)) > 0),
  constraint pending_commands_observed_vxids_check check (
    pg_catalog.array_ndims(observed_vxids) is null
    or (pg_catalog.array_ndims(observed_vxids) = 1 and pg_catalog.array_position(observed_vxids, null) is null
        and not ('' = any (observed_vxids)))),
  constraint pending_commands_accept_seq_check check (accept_seq > 0)
);
create index pending_commands_center_order_idx
  on private.pending_commands (center_id, received_at, arrival_vxid collate "C");
create index pending_commands_key_order_idx
  on private.pending_commands (actor_kind, actor_id, operation, request_id, received_at, arrival_vxid collate "C");
create index pending_commands_order_idx
  on private.pending_commands (received_at, arrival_vxid collate "C");
comment on table private.pending_commands is
  '26 접수 대기(추가형, 04:644). epoch·accept_seq 는 작업 5 인계(재시작 검출·역행 격리 경계, 정렬에 쓰지 않음)';

-- 25 보관 30일 정리용 색인(사용자 결정 2026-12-18, 작업 5 결정 6)
create index command_results_created_at_idx on app.command_results (created_at);

create trigger command_operations_set_row_timestamps before insert or update on private.command_operations
  for each row execute function private.set_row_timestamps();
create trigger command_control_set_row_timestamps before insert or update on private.command_control
  for each row execute function private.set_row_timestamps();
create trigger command_center_state_set_row_timestamps before insert or update on private.command_center_state
  for each row execute function private.set_row_timestamps();

-- 통제 행은 RLS 를 켜기 전에 소유자로 넣는다(배포 시점의 postmaster 시작 시각이 첫 epoch)
insert into private.command_control (id, epoch) values (1, pg_catalog.pg_postmaster_start_time());

alter table private.command_operations enable row level security;
alter table private.command_operations force row level security;
alter table private.command_control enable row level security;
alter table private.command_control force row level security;
alter table private.command_center_state enable row level security;
alter table private.command_center_state force row level security;
alter table private.pending_commands enable row level security;
alter table private.pending_commands force row level security;
revoke all on private.command_operations, private.command_control, private.command_center_state, private.pending_commands
  from public, anon, authenticated, service_role;
revoke all on sequence private.command_accept_seq from public, anon, authenticated, service_role;

-- -------------------------------------------------------------------------------------
-- 4. 등록부 검사(배포 역할 소유 INVOKER). 등록 가능한 함수: core 스키마, 배포 역할 소유, SECURITY INVOKER, 함수(prokind f),
--    한 값 jsonb 반환, search_path='' 고정, 고정 서명. 정규화는 (jsonb) IMMUTABLE·STABLE, 업무는
--    (uuid Q, uuid C, text 주체 종류, uuid 주체, timestamptz t, jsonb 인자) VOLATILE. 실행기도 부를 때마다 다시 본다.
-- -------------------------------------------------------------------------------------
create function private.command_function_ok(p_proc regprocedure, p_kind text) returns boolean
  language sql stable security invoker set search_path = '' as $$
  select coalesce((
    select p.proowner = 'gym_deploy'::regrole and not p.prosecdef and p.prokind = 'f' and not p.proretset
           and p.prorettype = 'jsonb'::regtype and p.pronamespace = 'core'::regnamespace
           and coalesce(p.proconfig @> array['search_path=""'], false)
           and case p_kind   -- proargtypes(oidvector)는 0부터 세므로 1부터 세는 배열로 바꿔 비교한다
                 when 'normalizer' then array(select pg_catalog.unnest(p.proargtypes::oid[])) = array['jsonb'::regtype]::oid[]
                                        and p.provolatile in ('i', 's')
                 when 'handler' then array(select pg_catalog.unnest(p.proargtypes::oid[]))
                                       = array['uuid'::regtype, 'uuid'::regtype, 'text'::regtype, 'uuid'::regtype,
                                               'timestamptz'::regtype, 'jsonb'::regtype]::oid[]
                                     and p.provolatile = 'v'
                 else false end
      from pg_catalog.pg_proc p where p.oid = p_proc), false)
$$;
revoke all on function private.command_function_ok(regprocedure, text) from public, anon, authenticated, service_role;
grant execute on function private.command_function_ok(regprocedure, text) to gym_command_exec;

create function private.command_operations_check() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  if not private.command_function_ok(new.normalizer, 'normalizer') then
    raise exception '등록부: 정규화 함수 %는 등록할 수 없음(core·배포 역할 소유·INVOKER·search_path·서명 (jsonb)→jsonb)', new.normalizer
      using errcode = '22023';
  end if;
  if not private.command_function_ok(new.handler, 'handler') then
    raise exception '등록부: 업무 함수 %는 등록할 수 없음(core·배포 역할 소유·INVOKER·VOLATILE·search_path·고정 서명)', new.handler
      using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.command_operations_check() from public, anon, authenticated, service_role;
create trigger command_operations_check before insert or update on private.command_operations
  for each row execute function private.command_operations_check();

-- -------------------------------------------------------------------------------------
-- 5. S2 expire_waits 의 등록 함수(core, 배포 역할 소유 INVOKER). 마감 대기 정리 자체는 실행 거래의 사전 정리
--    (core.expire_due_waits, 05:78)가 하므로 업무 함수는 성공 코드만 돌려준다(두 번째 정리는 0건: 05:349).
-- -------------------------------------------------------------------------------------
create function core.cmd_expire_waits_input(p_input jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path = '' as $$
begin
  if p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object' or p_input <> '{}'::jsonb then
    raise exception 'INVALID_INPUT: expire_waits 인자는 빈 객체' using errcode = 'GT400';
  end if;
  return '{}'::jsonb;
end $$;
create function core.cmd_expire_waits(p_command_id uuid, p_center_id uuid, p_actor_kind text, p_actor_id uuid,
                                      p_at timestamptz, p_arguments jsonb)
  returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_actor_kind <> 'system' or p_actor_id is not null or p_center_id is null or p_at is null then
    raise exception 'cmd_expire_waits: 시스템 문맥 오류' using errcode = 'GT500';
  end if;
  return pg_catalog.jsonb_build_object('code', 'OK', 'ref', null);
end $$;
revoke all on function core.cmd_expire_waits_input(jsonb),
  core.cmd_expire_waits(uuid, uuid, text, uuid, timestamptz, jsonb) from public, anon, authenticated, service_role;
grant execute on function core.cmd_expire_waits_input(jsonb),
  core.cmd_expire_waits(uuid, uuid, text, uuid, timestamptz, jsonb) to gym_command_exec;

-- 등록부(정책을 만들기 전에 소유자로 넣는다. 이후 쓰기는 아래 배포 정책으로)
create policy command_operations_deploy_all on private.command_operations
  for all to gym_deploy using (true) with check (true);
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler, result_key)
values ('expire_waits', 'system', null, 'core.cmd_expire_waits_input(jsonb)',
        'core.cmd_expire_waits(uuid, uuid, text, uuid, timestamptz, jsonb)', null);

-- -------------------------------------------------------------------------------------
-- 6. 표 권한과 정책. 무조건 참은 정책만으로 대상을 정할 수 없는 내부 전용 역할(실행·접수 소유자의 내부 판정)뿐이다(06:109).
--    회원 경로 조회 역할에는 새 무조건 참 정책이 없다.
-- -------------------------------------------------------------------------------------
-- 등록부: 실행 소유자 읽기
grant select (operation, actor_kind, required_role, normalizer, handler, result_key)
   on private.command_operations to gym_command_exec;
create policy command_operations_exec_select on private.command_operations for select to gym_command_exec using (true);

-- 통제 행: 접수 소유자 읽기(멈춤·epoch), 실행 소유자 읽기·갱신
grant select (id, halted, epoch) on private.command_control to gym_command_accept;
create policy command_control_accept_select on private.command_control for select to gym_command_accept using (true);
grant select (id, halted, halt_reason, halted_at, epoch, suspect_after_seq, clock_hwm, clock_hwm_seq, resumed_at),
      update (halted, halt_reason, halted_at, epoch, suspect_after_seq, clock_hwm, clock_hwm_seq, resumed_at)
   on private.command_control to gym_command_exec;
create policy command_control_exec_select on private.command_control for select to gym_command_exec using (true);
create policy command_control_exec_update on private.command_control for update to gym_command_exec
  using (true) with check (id = 1);

-- 센터별 마지막 실행: 접수 소유자 읽기(D2), 실행 소유자 읽기·추가·갱신(D1)
grant select (center_id, last_received_at) on private.command_center_state to gym_command_accept;
create policy command_center_state_accept_select on private.command_center_state for select to gym_command_accept using (true);
grant select (center_id, last_received_at, last_arrival_vxid, last_epoch),
      insert (center_id, last_received_at, last_arrival_vxid, last_epoch),
      update (last_received_at, last_arrival_vxid, last_epoch)
   on private.command_center_state to gym_command_exec;
create policy command_center_state_exec_select on private.command_center_state for select to gym_command_exec using (true);
create policy command_center_state_exec_insert on private.command_center_state for insert to gym_command_exec with check (true);
create policy command_center_state_exec_update on private.command_center_state for update to gym_command_exec
  using (true) with check (true);

-- 접수 순번: 접수 소유자 nextval, 실행 소유자 현재 값 읽기(시계 감시 경계)
grant usage on sequence private.command_accept_seq to gym_command_accept;
grant select on sequence private.command_accept_seq to gym_command_exec;

-- 26: 접수 소유자 추가(주체 행은 검증된 토큰의 U·S 와 같아야 함, 시스템 행은 주체·계정·세션 없음),
--     실행 소유자 읽기·잠금(UPDATE USING true, WITH CHECK false: 06:110)·삭제(06:157 실행 RD 해당 Q)
grant insert (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id, auth_user_id,
              session_id, reauthenticated_at, operation, request_id, arguments)
   on private.pending_commands to gym_command_accept;
create policy pending_commands_accept_insert on private.pending_commands for insert to gym_command_accept
  with check ((actor_kind = 'system' and actor_id is null and auth_user_id is null and session_id is null)
              or (actor_kind in ('member', 'admin')
                  and auth_user_id = (select ra.user_id from private.request_actor() ra)
                  and session_id = (select ra.session_id from private.request_actor() ra)));
grant select (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id, auth_user_id,
              session_id, reauthenticated_at, operation, request_id, arguments, created_at),
      update (id), delete
   on private.pending_commands to gym_command_exec;
create policy pending_commands_exec_select on private.pending_commands for select to gym_command_exec using (true);
create policy pending_commands_exec_lock on private.pending_commands for update to gym_command_exec
  using (true) with check (false);
create policy pending_commands_exec_delete on private.pending_commands for delete to gym_command_exec using (true);

-- 25: 실행 소유자 키 조회·결과 추가(회원·관리자 결과만, 시스템·탈퇴는 25 를 만들지 않음: 05:78, 06:309)
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_command_exec;
create policy command_results_exec_select on app.command_results for select to gym_command_exec using (true);
create policy command_results_exec_insert on app.command_results for insert to gym_command_exec
  with check (actor_kind in ('member', 'admin'));
-- 25: 정리 소유자. 30일 경과 행만 보이고 지울 수 있다(사용자 결정 2026-12-18, 06:176 정리 대상)
grant select (actor_kind, actor_id, operation, result_code, result_ref, created_at), delete
   on app.command_results to gym_result_prune;
create policy command_results_prune_select on app.command_results for select to gym_result_prune
  using (created_at < pg_catalog.clock_timestamp() - interval '30 days');
create policy command_results_prune_delete on app.command_results for delete to gym_result_prune
  using (created_at < pg_catalog.clock_timestamp() - interval '30 days');
-- 25 정리의 예외 판정: 01 의 계정, 29 세션 미러(검사 전용 기초 정책과 같은 판정 열만)
grant select (id, auth_user_id) on app.members to gym_result_prune;
create policy members_prune_select on app.members for select to gym_result_prune using (true);
grant select (session_id, user_id) on private.auth_session_mirror to gym_result_prune;
create policy session_mirror_prune_select on private.auth_session_mirror for select to gym_result_prune using (true);

-- 01·05 잠금(실행 소유자, 06:110 최소 열 UPDATE·USING true·WITH CHECK false). 05 존재 확인(접수 소유자)
grant select (id), update (id) on app.members to gym_command_exec;
create policy members_exec_select on app.members for select to gym_command_exec using (true);
create policy members_exec_lock on app.members for update to gym_command_exec using (true) with check (false);
grant select (id), update (id) on app.centers to gym_command_exec;
create policy centers_exec_select on app.centers for select to gym_command_exec using (true);
create policy centers_exec_lock on app.centers for update to gym_command_exec using (true) with check (false);
grant select (id) on app.centers to gym_command_accept;
create policy centers_accept_select on app.centers for select to gym_command_accept using (true);

-- 마감 대기 정리(사전 정리·S2): 실행 소유자가 상속 함수 core.expire_due_waits·record_booking_event 로 쓴다.
--   17 은 상속 함수의 select * 때문에 전 열 SELECT(작업 6 인계 8, 결정 표), 쓰기는 expired/deadline 만(정적 조건)
grant select (id, center_id, cancel_closes_at, starts_at) on app.classes to gym_command_exec;
create policy classes_exec_select on app.classes for select to gym_command_exec using (true);
grant select (id, center_id, center_member_id, class_id, pass_id, status, wait_no, waited_at, confirmed_at, confirmed_via,
              reminder_created_at, closed_at, close_reason, attendance, checked_at, checked_by, created_at, updated_at),
      update (status, closed_at, close_reason) on app.bookings to gym_command_exec;
create policy bookings_exec_select on app.bookings for select to gym_command_exec using (true);
create policy bookings_exec_update on app.bookings for update to gym_command_exec
  using (true) with check (status = 'expired' and close_reason = 'deadline');
grant select (id, booking_id, event_no),
      insert (center_id, center_member_id, booking_id, event_no, event_kind, from_status, to_status, old_pass_id, new_pass_id,
              old_attendance, new_attendance, actor_kind, admin_id, reason_code, note)
   on app.booking_events to gym_command_exec;
create policy booking_events_exec_select on app.booking_events for select to gym_command_exec using (true);
create policy booking_events_exec_insert on app.booking_events for insert to gym_command_exec
  with check (actor_kind = 'system' and event_kind = 'expire' and admin_id is null);
grant select (id, center_id, member_id) on app.center_members to gym_command_exec;
create policy center_members_exec_select on app.center_members for select to gym_command_exec using (true);
-- S2 선별·접수 전 확인(접수 소유자): 도래한 대기가 있는 센터
grant select (id, center_id, cancel_closes_at) on app.classes to gym_command_accept;
create policy classes_accept_select on app.classes for select to gym_command_accept using (true);
grant select (center_id, class_id, status) on app.bookings to gym_command_accept;
create policy bookings_accept_select on app.bookings for select to gym_command_accept using (true);

-- 공용 내부 함수(배포 역할 소유)
grant execute on function private.request_actor(), private.envelope_ok(jsonb), private.envelope_fail(text)
   to gym_command_accept, gym_command_exec;
grant execute on function private.command_input_hash(jsonb), private.resolve_result(text, uuid, text, uuid, bytea),
  private.lock_request_key(text, uuid, text, uuid), private.request_lock_key(text, uuid, text, uuid),
  private.lock_account(uuid), private.lock_namespace(text), private.account_lock_key(uuid)
   to gym_command_exec;
grant execute on function core.expire_due_waits(uuid, timestamptz, uuid),
  core.record_booking_event(text, uuid, uuid, text, app.bookings, text) to gym_command_exec;

-- 정의자 함수를 만들 수 있도록 소유자들에게 잠시 private CREATE(끝에서 회수)
grant create on schema private to gym_command_accept, gym_command_exec, gym_result_prune, gym_member_read;
reset role;

-- 검사 함수(검사 소유자 소유)와 알림 생성 함수(알림 소유자 소유) EXECUTE
set role gym_actor_check;
grant execute on function private.check_actor(uuid, uuid, text), private.check_actor(uuid, uuid, text, uuid)
   to gym_command_accept, gym_command_exec;
grant execute on function private.check_actor(uuid, uuid, text, uuid) to gym_member_read;
reset role;
set role gym_notify;
grant execute on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 7. 실행 소유자 함수(gym_command_exec)
-- -------------------------------------------------------------------------------------
set role gym_command_exec;

-- 멈춤 기록. 첫 멈춤의 이유·시각은 유지하고 격리 경계는 더 이른 값으로 남긴다(작업 5 j5 halt 와 같음)
create function private.command_halt(p_reason text, p_suspect_after_seq bigint) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_reason is null or p_reason !~ '^[a-z_]{1,40}$' then
    raise exception 'command_halt: 이유 형식' using errcode = '22023';
  end if;
  update private.command_control c
     set halted = true,
         halt_reason = case when c.halted then c.halt_reason else p_reason end,
         halted_at = case when c.halted then c.halted_at else pg_catalog.clock_timestamp() end,
         suspect_after_seq = case when p_suspect_after_seq is null then c.suspect_after_seq
                                  when c.suspect_after_seq is null then p_suspect_after_seq
                                  else least(c.suspect_after_seq, p_suspect_after_seq) end
   where c.id = 1;
  if not found then
    raise exception 'command_halt: 통제 행 없음' using errcode = 'GT500';
  end if;
end $$;

-- 등록부 조회(접수 소유자·X8 소유자가 동작의 주체 종류·필요 판정을 안다. 함수 OID 는 돌려주지 않음)
create function private.command_spec(p_operation text)
  returns table (actor_kind text, required_role text, result_key text)
  language sql stable security definer set search_path = '' as $$
  select o.actor_kind, o.required_role, o.result_key from private.command_operations o where o.operation = p_operation
$$;

-- 입력 정규화(등록된 정규화 함수). 형식 오류는 GT400(INVALID_INPUT)
create function private.command_normalize(p_operation text, p_input jsonb) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_fn regprocedure;
  v_out jsonb;
begin
  select o.normalizer into v_fn from private.command_operations o where o.operation = p_operation;
  if v_fn is null then
    raise exception 'INVALID_INPUT: 등록되지 않은 동작' using errcode = 'GT400';
  end if;
  if not private.command_function_ok(v_fn, 'normalizer') then
    raise exception 'command_normalize: 등록 함수가 기준을 벗어남' using errcode = 'GT500';
  end if;
  if p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object' then
    raise exception 'INVALID_INPUT: 입력은 객체' using errcode = 'GT400';
  end if;
  begin
    -- 문장 틀은 상수이고 함수 자리는 등록 OID 를 PostgreSQL 이 만든 한정 이름(regproc)뿐, 값은 매개변수다
    execute pg_catalog.format('select %s($1)', v_fn::oid::regproc) into v_out using p_input;
  exception when data_exception then
    raise exception 'INVALID_INPUT: 입력 값' using errcode = 'GT400';
  end;
  if v_out is null or pg_catalog.jsonb_typeof(v_out) <> 'object' or v_out ? 'center_id' then
    raise exception 'command_normalize: 정규화 결과 형식' using errcode = 'GT500';
  end if;
  return v_out;
end $$;

-- 주체 재검사(현재 권한). 회원 'member' 는 3인자, 'registered'·'admin' 은 해당 C 로 4인자. 통과면 code NULL 과 주체 ID
create function private.command_actor_now(p_required_role text, p_user_id uuid, p_session_id uuid, p_center_id uuid)
  returns table (code text, actor_id uuid)
  language plpgsql stable security invoker set search_path = '' as $$
declare
  a record;
begin
  if p_required_role = 'member' then
    select ca.code, ca.member_id into a from private.check_actor(p_user_id, p_session_id, 'member') ca;
    return query select a.code, a.member_id;
  elsif p_required_role = 'registered' then
    select ca.code, ca.member_id into a from private.check_actor(p_user_id, p_session_id, 'registered', p_center_id) ca;
    return query select a.code, a.member_id;
  elsif p_required_role = 'admin' then
    select ca.code, ca.admin_id into a from private.check_actor(p_user_id, p_session_id, 'admin', p_center_id) ca;
    return query select a.code, a.admin_id;
  else
    raise exception 'command_actor_now: 판정 %', p_required_role using errcode = '22023';
  end if;
end $$;

-- 입력 해시(05:77): 정규화 인자 + 원 C. 같은 키의 다른 C·다른 인자는 REQUEST_CONFLICT
create function private.command_hash(p_center_id uuid, p_arguments jsonb) returns bytea
  language sql stable security invoker set search_path = '' as $$
  select private.command_input_hash(p_arguments || pg_catalog.jsonb_build_object('center_id', p_center_id))
$$;

-- 실행 거래(05:72-79). 같은 거래에서 업무·결과·Q 제거를 함께 커밋한다. 반환(내부 값)
--   {state:PENDING, why}      관찰 대상 보유 중·선행 건·잠금 대기 초과(2초)·교착 등 → Q·t 유지, 다시 실행
--   {state:HALTED, reason}    멈춤(재시작·역전·쌍 충돌)
--   {state:DONE, code:OK, data, prep}   성공(회원·관리자는 25 OK)
--   {state:FAILED, code}      최종 업무 거절(25 에 코드, 준비 변경 취소)·REQUEST_CONFLICT·저장된 거절
--   {state:DISCARDED, code}   인증·권한 상실(효과·25 없이 순서대로 폐기, 05:78)
--   {state:GONE}              Q 없음(다른 실행자가 먼저 끝냄)
--   {state:FORWARD}           탈퇴 Q(Edge 전용, 여기서는 실행하지 않음)
-- 함수 설정 lock_timeout 2초(사용자 결정 2026-12-18): 넘으면 이 블록 전체 롤백 → PENDING(retry)
create function private.execute_command(p_command_id uuid, p_mode text) returns jsonb
  language plpgsql volatile security invoker set search_path = '' set lock_timeout = '2s' as $$
declare
  v_epoch timestamptz := pg_catalog.pg_postmaster_start_time();
  v_ctl record;
  v_q private.pending_commands;
  v_spec record;
  v_held integer;
  v_last record;
  v_now record;
  v_hash bytea;
  v_prev record;
  v_prep integer := 0;
  v_res jsonb;
  v_code text;
  v_ref uuid;
  v_data jsonb := '{}'::jsonb;
  v_state text;
begin
  if p_mode is null or p_mode not in ('caller', 'server') then
    raise exception 'execute_command: 방식 %', p_mode using errcode = '22023';
  end if;
  select c.halted, c.halt_reason, c.epoch into v_ctl from private.command_control c where c.id = 1;
  if not found then
    raise exception 'execute_command: 통제 행 없음' using errcode = 'GT500';
  end if;
  if v_ctl.epoch is distinct from v_epoch then
    perform private.command_halt('restart_detected', null);
    return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'restart_detected');
  end if;
  if v_ctl.halted then
    return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', v_ctl.halt_reason);
  end if;
  select * into v_q from private.pending_commands q where q.id = p_command_id;
  if not found then
    return pg_catalog.jsonb_build_object('state', 'GONE');
  end if;
  if v_q.operation = 'request_withdrawal' then
    return pg_catalog.jsonb_build_object('state', 'FORWARD');   -- 탈퇴는 Edge 전용(05:72, 07:350)
  end if;
  -- 관찰 대상이 아직 보유 중이면 행 잠금 없이 미룬다(05:74). 이전 epoch 의 목록은 재시작으로 모두 끝났다(작업 5 V03)
  if v_q.epoch = v_epoch and pg_catalog.cardinality(v_q.observed_vxids) > 0 then
    select count(*) into v_held from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.virtualxid = any (v_q.observed_vxids);
    if v_held > 0 then
      return pg_catalog.jsonb_build_object('state', 'PENDING', 'why', 'observed');
    end if;
  end if;
  -- 선행 건(READ COMMITTED 새 문장): 같은 센터, 같은 요청 키(다른 센터 포함), 앞선 전체 탈퇴
  if exists (select 1 from private.pending_commands p
              where (p.received_at < v_q.received_at
                     or (p.received_at = v_q.received_at and p.arrival_vxid collate "C" < v_q.arrival_vxid collate "C"))
                and (p.center_id = v_q.center_id
                     or (p.actor_kind = v_q.actor_kind and p.actor_id is not distinct from v_q.actor_id
                         and p.operation = v_q.operation and p.request_id = v_q.request_id)
                     or p.operation = 'request_withdrawal')) then
    return pg_catalog.jsonb_build_object('state', 'PENDING', 'why', 'head');
  end if;
  select o.actor_kind, o.required_role, o.handler, o.result_key into v_spec
    from private.command_operations o where o.operation = v_q.operation;
  if not found or v_spec.actor_kind <> v_q.actor_kind then
    raise exception 'execute_command: 등록되지 않은 동작이 큐에 있음(운영 확인)' using errcode = 'GT500';
  end if;
  if not private.command_function_ok(v_spec.handler, 'handler') then
    raise exception 'execute_command: 등록 업무 함수가 기준을 벗어남(운영 확인)' using errcode = 'GT500';
  end if;
  v_hash := private.command_hash(v_q.center_id, v_q.arguments);

  begin
    -- 선두만 잠그고 새 문장으로 존재·선두를 다시 본다(05:74). 사라졌으면 GONE
    perform 1 from private.pending_commands q where q.id = p_command_id for update;
    if not found then
      return pg_catalog.jsonb_build_object('state', 'GONE');
    end if;
    if exists (select 1 from private.pending_commands p
                where p.id <> v_q.id
                  and (p.received_at < v_q.received_at
                       or (p.received_at = v_q.received_at and p.arrival_vxid collate "C" < v_q.arrival_vxid collate "C"))
                  and (p.center_id = v_q.center_id
                       or (p.actor_kind = v_q.actor_kind and p.actor_id is not distinct from v_q.actor_id
                           and p.operation = v_q.operation and p.request_id = v_q.request_id)
                       or p.operation = 'request_withdrawal')) then
      return pg_catalog.jsonb_build_object('state', 'PENDING', 'why', 'head');
    end if;
    -- 정렬 쌍 충돌(같은 (t, vxid))이면 Q 로 동률을 깨지 않고 멈춘다(05:83)
    if exists (select 1 from private.pending_commands p
                where p.id <> v_q.id and p.received_at = v_q.received_at and p.arrival_vxid = v_q.arrival_vxid) then
      perform private.command_halt('pair_collision', null);
      return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'pair_collision');
    end if;
    -- 실행 때 역전 검출 D1(작업 5 결정 8): 이미 실행한 같은 센터 (t, vxid) 보다 앞서거나 같으면 순서 불명 → 멈춤.
    -- 같은 센터의 실행은 선두 규칙으로 하나씩만 일어나므로 센터 잠금 전에 읽어도 된다(중복·폐기 경로도 이 검사를 거친다)
    select s.last_received_at, s.last_arrival_vxid, s.last_epoch into v_last
      from private.command_center_state s where s.center_id = v_q.center_id;
    if found and (v_q.received_at < v_last.last_received_at
                  or (v_q.received_at = v_last.last_received_at
                      and (v_q.epoch <> v_last.last_epoch
                           or v_q.arrival_vxid collate "C" <= v_last.last_arrival_vxid collate "C"))) then
      perform private.command_halt('inversion_at_execute', null);
      return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'inversion_at_execute');
    end if;

    if v_q.actor_kind <> 'system' then
      -- 저장된 U·S·주체·대상 확인(05:75). 인증·권한 상실은 효과·결과 없이 폐기(05:78, 06:308)
      select an.code, an.actor_id into v_now
        from private.command_actor_now(v_spec.required_role, v_q.auth_user_id, v_q.session_id, v_q.center_id) an;
      if v_now.code is not null or v_now.actor_id is distinct from v_q.actor_id then
        delete from private.pending_commands q where q.id = v_q.id;
        v_state := 'DISCARDED';
        v_code := coalesce(v_now.code, 'ACCESS_DENIED');
      else
        -- 요청 키(72002) → 기존 결과(중복이면 마감·승격도 재실행하지 않음: 05:77)
        perform private.lock_request_key(v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id);
        select rr.state, rr.result_code, rr.result_ref into v_prev
          from private.resolve_result(v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id, v_hash) rr;
        if found then
          delete from private.pending_commands q where q.id = v_q.id;
          if v_prev.state = 'CONFLICT' then
            v_state := 'FAILED'; v_code := 'REQUEST_CONFLICT';
          elsif v_prev.result_code <> 'OK' then
            v_state := 'FAILED'; v_code := v_prev.result_code;
          else
            v_state := 'DONE'; v_code := 'OK'; v_ref := v_prev.result_ref;
          end if;
        end if;
      end if;
    end if;

    if v_state is null then
      -- 계정(72001) → 회원 01 → 센터 05(05:75·76, 06:306)
      if v_q.actor_kind <> 'system' then
        perform private.lock_account(v_q.auth_user_id);
        if v_q.actor_kind = 'member' then
          perform 1 from app.members m where m.id = v_q.actor_id for no key update;
        end if;
      end if;
      perform 1 from app.centers c where c.id = v_q.center_id for no key update;
      if not found then
        raise exception 'execute_command: 센터 없음(운영 확인)' using errcode = 'GT500';
      end if;
      -- 잠금 뒤 새 문장으로 주체를 다시 본다(05:76)
      if v_q.actor_kind <> 'system' then
        select an.code, an.actor_id into v_now
          from private.command_actor_now(v_spec.required_role, v_q.auth_user_id, v_q.session_id, v_q.center_id) an;
        if v_now.code is not null or v_now.actor_id is distinct from v_q.actor_id then
          delete from private.pending_commands q where q.id = v_q.id;
          v_state := 'DISCARDED';
          v_code := coalesce(v_now.code, 'ACCESS_DENIED');
        end if;
      end if;
    end if;

    if v_state is null then
      -- 마감 정리(t 기준) + 업무를 하위 거래로: 최종 업무 거절이면 준비 변경까지 되돌린다(05:78)
      begin
        v_prep := core.expire_due_waits(v_q.center_id, v_q.received_at, null);
        execute pg_catalog.format('select %s($1, $2, $3, $4, $5, $6)', v_spec.handler::oid::regproc) into v_res
          using v_q.id, v_q.center_id, v_q.actor_kind, v_q.actor_id, v_q.received_at, v_q.arguments;
        v_code := v_res ->> 'code';
        if v_res is null or pg_catalog.jsonb_typeof(v_res) <> 'object' or v_code is null or v_code !~ '^[A-Z][A-Z_]{1,39}$'
           or (v_res ? 'ref' and pg_catalog.jsonb_typeof(v_res -> 'ref') not in ('string', 'null')) then
          raise exception 'execute_command: 업무 함수 결과 형식' using errcode = 'GT500';
        end if;
        if v_code <> 'OK' then
          raise exception using errcode = 'GT4BR', message = v_code;   -- 준비 변경과 업무 효과를 함께 되돌린다
        end if;
        v_ref := (v_res ->> 'ref')::uuid;
        if v_q.actor_kind <> 'system' then
          insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
          values (v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id, v_hash, 'OK', v_ref);
        end if;
        v_state := 'DONE';
      exception
        when sqlstate 'GT4BR' then
          v_code := sqlerrm;
          v_prep := 0;
          v_ref := null;
          if v_q.actor_kind <> 'system' then
            insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
            values (v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id, v_hash, v_code, null);
          end if;
          v_state := 'FAILED';
        when unique_violation then
          -- 결과 삽입 충돌 등: 업무까지 되돌리고(이 블록) 앞선 결과를 다시 본다(05:79)
          if v_q.actor_kind = 'system' then
            raise;
          end if;
          select rr.state, rr.result_code, rr.result_ref into v_prev
            from private.resolve_result(v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id, v_hash) rr;
          if not found then
            raise;
          end if;
          v_prep := 0;
          if v_prev.state = 'CONFLICT' then
            v_state := 'FAILED'; v_code := 'REQUEST_CONFLICT';
          elsif v_prev.result_code <> 'OK' then
            v_state := 'FAILED'; v_code := v_prev.result_code;
          else
            v_state := 'DONE'; v_code := 'OK'; v_ref := v_prev.result_ref;
          end if;
      end;
      delete from private.pending_commands q where q.id = v_q.id;
    end if;

    -- 실행(성공·거절·중복·폐기)한 순서를 센터별로 남긴다(D1·D2)
    insert into private.command_center_state (center_id, last_received_at, last_arrival_vxid, last_epoch)
    values (v_q.center_id, v_q.received_at, v_q.arrival_vxid, v_q.epoch)
    on conflict (center_id) do update
       set last_received_at = excluded.last_received_at, last_arrival_vxid = excluded.last_arrival_vxid,
           last_epoch = excluded.last_epoch;
  exception when lock_not_available or deadlock_detected or serialization_failure then
    -- 일시 실패: 실행 거래 전체를 되돌리고 Q·t 를 그대로 둔다(05:79, 사용자 결정 lock_timeout 2초)
    return pg_catalog.jsonb_build_object('state', 'PENDING', 'why', 'retry', 'sqlstate', sqlstate);
  end;

  if v_state = 'DONE' and v_spec.result_key is not null and v_ref is not null then
    v_data := pg_catalog.jsonb_build_object(v_spec.result_key, v_ref);
  end if;
  return pg_catalog.jsonb_build_object('state', v_state, 'code', v_code, 'data', v_data, 'prep', v_prep);
end $$;

-- X7 process_command(07:60, 06:237): 본인 일반 접수의 원 세션만. 없는 Q·타인·시스템·탈퇴는 모두 ACCESS_DENIED
create function private.process_command_from_session(p_command_id uuid) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid; s uuid; v_q record; v_role text; v_now record; r jsonb;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  if p_command_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  select q.actor_kind, q.actor_id, q.auth_user_id, q.session_id, q.operation, q.center_id into v_q
    from private.pending_commands q where q.id = p_command_id;
  if not found or v_q.actor_kind not in ('member', 'admin') or v_q.operation = 'request_withdrawal'
     or u is null or s is null or v_q.auth_user_id <> u or v_q.session_id <> s then
    return private.envelope_fail('ACCESS_DENIED');
  end if;
  select o.required_role into v_role from private.command_operations o where o.operation = v_q.operation;
  if v_role is null then
    return private.envelope_fail('ACCESS_DENIED');
  end if;
  select an.code, an.actor_id into v_now from private.command_actor_now(v_role, u, s, v_q.center_id) an;
  if v_now.code is not null then
    return private.envelope_fail(v_now.code);
  elsif v_now.actor_id is distinct from v_q.actor_id then
    return private.envelope_fail('ACCESS_DENIED');
  end if;
  r := private.execute_command(p_command_id, 'caller');
  return case r ->> 'state'
    when 'DONE' then private.envelope_ok(pg_catalog.jsonb_build_object('state', 'DONE', 'result', r -> 'data'))
    when 'FAILED' then private.envelope_fail(r ->> 'code')
    when 'DISCARDED' then private.envelope_fail(r ->> 'code')
    when 'GONE' then private.envelope_fail('ACCESS_DENIED')
    else private.envelope_ok(pg_catalog.jsonb_build_object('state', 'PENDING')) end;
end $$;

-- X8 의 접수 건 조회(06:238): X8 소유자가 현재 권한으로 주체를 확인한 뒤 부른다. 25(키·해시) → 26(같은 키) 순
--   {state:DONE,data} / {state:FAILED,code} / {state:CONFLICT} / {state:PENDING} / {state:UNKNOWN} / {state:INVALID}
create function private.command_lookup(p_actor_kind text, p_actor_id uuid, p_center_id uuid, p_operation text,
                                       p_request_id uuid, p_input jsonb)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_spec record; v_args jsonb; v_prev record;
begin
  select o.actor_kind, o.result_key into v_spec from private.command_operations o where o.operation = p_operation;
  if not found or v_spec.actor_kind is distinct from p_actor_kind or p_actor_kind not in ('member', 'admin')
     or p_actor_id is null or p_center_id is null or p_request_id is null then
    return pg_catalog.jsonb_build_object('state', 'INVALID');
  end if;
  begin
    v_args := private.command_normalize(p_operation, p_input);
  exception when sqlstate 'GT400' then
    return pg_catalog.jsonb_build_object('state', 'INVALID');
  end;
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(p_actor_kind, p_actor_id, p_operation, p_request_id, private.command_hash(p_center_id, v_args)) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      return pg_catalog.jsonb_build_object('state', 'CONFLICT');
    elsif v_prev.result_code <> 'OK' then
      return pg_catalog.jsonb_build_object('state', 'FAILED', 'code', v_prev.result_code);
    end if;
    return pg_catalog.jsonb_build_object('state', 'DONE', 'data',
             case when v_spec.result_key is not null and v_prev.result_ref is not null
                  then pg_catalog.jsonb_build_object(v_spec.result_key, v_prev.result_ref) else '{}'::jsonb end);
  end if;
  if exists (select 1 from private.pending_commands q
              where q.actor_kind = p_actor_kind and q.actor_id = p_actor_id and q.operation = p_operation
                and q.request_id = p_request_id) then
    return pg_catalog.jsonb_build_object('state', 'PENDING');
  end if;
  return pg_catalog.jsonb_build_object('state', 'UNKNOWN');
end $$;

-- 시계 감시(작업 5 인계 4): 기록된 고점보다 시계가 작으면 역행. 고점 이후 접수 순번을 격리 대상으로 멈춘다.
--   S1 이 실행할 때마다 한 번(짧은 거래로 끝낸다). 운영 코드에 시험용 시계 보정 장치는 없다(결정 9).
create function private.watch_clock() returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_ctl record;
  v_seq bigint;
begin
  select c.halted, c.clock_hwm, c.clock_hwm_seq into v_ctl from private.command_control c where c.id = 1 for update;
  if not found then
    raise exception 'watch_clock: 통제 행 없음' using errcode = 'GT500';
  end if;
  if v_ctl.clock_hwm is not null and v_now < v_ctl.clock_hwm then
    perform private.command_halt('clock_regression', v_ctl.clock_hwm_seq);
    return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'clock_regression',
             'behind_ms', pg_catalog.round(extract(epoch from (v_ctl.clock_hwm - v_now)) * 1000));
  end if;
  select case when s.is_called then s.last_value else 0 end into v_seq from private.command_accept_seq s;
  update private.command_control c set clock_hwm = v_now, clock_hwm_seq = v_seq where c.id = 1;
  return pg_catalog.jsonb_build_object('state', case when v_ctl.halted then 'HALTED' else 'OK' end);
end $$;

-- S1 한 단계(05:348, 07:350): 센터별 선두 후보를 도착 순으로 보고 첫 번째로 실행된 한 건의 결과를 돌려준다.
--   관찰 대상 보유·선행·잠금 대기 초과는 그대로 두고 다음 센터 선두를 본다(장애 건을 건너뛰지 않음: 같은 센터 뒤 건은 막힌다).
--   탈퇴 선두는 실행하지 않고 둔다(Edge 전달은 후속). 한 호출 = 한 실행 거래
create function private.drain_next() returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  c record;
  r jsonb;
  v_pending integer := 0;
  v_forward integer := 0;
begin
  for c in
    select h.id from (
      (select distinct on (q.center_id) q.id, q.received_at, q.arrival_vxid
         from private.pending_commands q where q.center_id is not null
        order by q.center_id, q.received_at, q.arrival_vxid collate "C")
      union all
      (select q.id, q.received_at, q.arrival_vxid from private.pending_commands q
        where q.operation = 'request_withdrawal'
        order by q.received_at, q.arrival_vxid collate "C" limit 1)) h
     order by h.received_at, h.arrival_vxid collate "C"
  loop
    r := private.execute_command(c.id, 'server');
    if r ->> 'state' in ('DONE', 'FAILED', 'DISCARDED') then
      return r || pg_catalog.jsonb_build_object('command_id', c.id);
    elsif r ->> 'state' = 'HALTED' then
      return r;
    elsif r ->> 'state' = 'FORWARD' then
      v_forward := v_forward + 1;
    elsif r ->> 'state' = 'PENDING' then
      v_pending := v_pending + 1;
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('state', 'IDLE', 'pending', v_pending, 'forward', v_forward);
end $$;

-- 운영자 멈춤(05:85 "쓰기 진입을 막고"). 격리 경계(접수 순번)를 줄 수 있다
create function private.halt_commands(p_reason text, p_suspect_after_seq bigint) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.command_halt(coalesce(p_reason, 'operator'), p_suspect_after_seq);
  return pg_catalog.jsonb_build_object('state', 'HALTED');
end $$;

-- 운영자 재개(05:85, 작업 5 결정 10). 주 DB, 시계가 기록된 최대 t·시계 고점을 지났을 때만. 격리 대상(경계보다 큰 접수 순번)은
-- 'reject_uncertain' 처분으로 ORDER_UNCERTAIN 최종 결과(회원·관리자 25, 효과 없음) 또는 시스템 건 제거 뒤 재개한다.
create function private.resume_commands(p_disposition text) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ctl record;
  v_hwm timestamptz;
  v_q private.pending_commands;
  v_n integer := 0;
  v_seq bigint;
  v_now timestamptz;
begin
  select c.halted, c.halt_reason, c.epoch, c.suspect_after_seq, c.clock_hwm into v_ctl
    from private.command_control c where c.id = 1 for update;
  if not found then
    raise exception 'resume_commands: 통제 행 없음' using errcode = 'GT500';
  end if;
  if not v_ctl.halted then
    return pg_catalog.jsonb_build_object('state', 'NOT_HALTED');
  end if;
  if pg_catalog.pg_is_in_recovery() then
    return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'in_recovery');
  end if;
  select pg_catalog.max(x) into v_hwm from (
    select pg_catalog.max(s.last_received_at) as x from private.command_center_state s
    union all
    select pg_catalog.max(q.received_at) from private.pending_commands q
     where v_ctl.suspect_after_seq is null or q.accept_seq <= v_ctl.suspect_after_seq
    union all
    select v_ctl.clock_hwm) m;
  v_now := pg_catalog.clock_timestamp();
  if v_hwm is not null and v_now <= v_hwm then
    return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'clock_behind_hwm',
             'behind_ms', pg_catalog.round(extract(epoch from (v_hwm - v_now)) * 1000));
  end if;
  if v_ctl.suspect_after_seq is not null then
    if p_disposition is distinct from 'reject_uncertain' then
      return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'suspects_need_disposition',
               'suspects', (select count(*) from private.pending_commands q where q.accept_seq > v_ctl.suspect_after_seq));
    end if;
    for v_q in select * from private.pending_commands q where q.accept_seq > v_ctl.suspect_after_seq
                order by q.accept_seq for update loop
      if v_q.actor_kind in ('member', 'admin') then
        perform private.lock_request_key(v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id);
        insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
        values (v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id,
                private.command_hash(v_q.center_id, v_q.arguments), 'ORDER_UNCERTAIN', null)
        on conflict (actor_kind, actor_id, operation, request_id) do nothing;   -- 먼저 확정된 결과는 그대로
      end if;
      delete from private.pending_commands q where q.id = v_q.id;
      v_n := v_n + 1;
    end loop;
  elsif p_disposition is not null then
    return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'no_suspects');
  end if;
  select case when s.is_called then s.last_value else 0 end into v_seq from private.command_accept_seq s;
  update private.command_control c
     set halted = false, halt_reason = null, halted_at = null, suspect_after_seq = null,
         epoch = pg_catalog.pg_postmaster_start_time(), resumed_at = pg_catalog.clock_timestamp(),
         clock_hwm = pg_catalog.clock_timestamp(), clock_hwm_seq = v_seq
   where c.id = 1;
  return pg_catalog.jsonb_build_object('state', 'RESUMED', 'rejected_uncertain', v_n, 'prev_reason', v_ctl.halt_reason);
end $$;

-- 운영자 상태 조회(값은 비식별: 수·시각·이유만)
create function private.command_status() returns jsonb
  language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
           'halted', c.halted, 'halt_reason', c.halt_reason, 'halted_at', c.halted_at,
           'epoch_matches', c.epoch = pg_catalog.pg_postmaster_start_time(),
           'suspect_after_seq', c.suspect_after_seq, 'clock_hwm', c.clock_hwm,
           'pending', (select count(*) from private.pending_commands),
           'pending_suspect', (select count(*) from private.pending_commands q
                                where c.suspect_after_seq is not null and q.accept_seq > c.suspect_after_seq),
           'oldest_received_at', (select pg_catalog.min(q.received_at) from private.pending_commands q))
    from private.command_control c where c.id = 1
$$;

revoke all on function private.command_halt(text, bigint), private.command_spec(text), private.command_normalize(text, jsonb),
  private.command_actor_now(text, uuid, uuid, uuid), private.command_hash(uuid, jsonb),
  private.execute_command(uuid, text), private.process_command_from_session(uuid),
  private.command_lookup(text, uuid, uuid, text, uuid, jsonb), private.watch_clock(), private.drain_next(),
  private.halt_commands(text, bigint), private.resume_commands(text), private.command_status()
  from public, anon, authenticated, service_role;
grant execute on function private.command_halt(text, bigint), private.command_spec(text), private.command_normalize(text, jsonb)
   to gym_command_accept;
grant execute on function private.command_spec(text), private.command_lookup(text, uuid, uuid, text, uuid, jsonb)
   to gym_member_read;
grant execute on function private.process_command_from_session(uuid) to authenticated;
grant execute on function private.watch_clock(), private.drain_next() to gym_op_drain;
grant execute on function private.halt_commands(text, bigint), private.resume_commands(text), private.command_status()
   to gym_op_commands;
reset role;

-- -------------------------------------------------------------------------------------
-- 8. 접수 소유자 함수(gym_command_accept)와 상속 접수 함수
-- -------------------------------------------------------------------------------------
-- private.accept(05:65-68, 06:250 상속): 호출한 진입점이 첫 동작으로 읽은 t 를 받는다(외부에서 부를 수 없음: EXECUTE 는
--   접수 소유자만). 멈춤·재시작 확인 → 시계가 t 를 지날 때까지(100ms 넘으면 역행으로 멈춤, D3) → 자기 virtualxid 하나 →
--   자기 외 virtualxid 배타 보유자 전체 관찰 → 같은 센터 마지막 실행 t 이하면 멈춤(D2) → 접수 순번 → 26 추가.
--   관찰 실패·자기 값 불명은 접수하지 않는다(05:68). 반환(내부 값): {state:ACCEPTED,command_id} / {state:HALTED,reason} /
--   {state:FAILED,reason}
set role gym_deploy;
create function private.accept(p_t timestamptz, p_operation text, p_request_id uuid, p_center_id uuid, p_actor_kind text,
                               p_actor_id uuid, p_user_id uuid, p_session_id uuid, p_reauth timestamptz, p_arguments jsonb)
  returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_epoch timestamptz := pg_catalog.pg_postmaster_start_time();
  v_ctl record;
  v_wait0 timestamptz;
  v_self text;
  v_selfn integer;
  v_obs text[];
  v_last timestamptz;
  v_seq bigint;
  v_id uuid := pg_catalog.gen_random_uuid();
begin
  if p_t is null or p_operation is null or p_request_id is null or p_actor_kind is null or p_arguments is null then
    raise exception 'accept: 필수 인자 없음' using errcode = '22004';
  end if;
  select c.halted, c.epoch into v_ctl from private.command_control c where c.id = 1;
  if not found then
    raise exception 'accept: 통제 행 없음' using errcode = 'GT500';
  end if;
  if v_ctl.epoch is distinct from v_epoch then
    perform private.command_halt('restart_detected', null);
    return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'restart_detected');
  end if;
  if v_ctl.halted then
    return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'halted');
  end if;
  -- DB 시계가 t 를 지난 뒤 관찰한다(05:66). 100ms 안에 지나지 않으면 시계 역행으로 보고 멈춘다(D3)
  v_wait0 := pg_catalog.clock_timestamp();
  loop
    exit when pg_catalog.clock_timestamp() > p_t;
    if pg_catalog.clock_timestamp() - v_wait0 > interval '100 milliseconds' then
      perform private.command_halt('clock_regression_at_accept', null);
      return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'clock_regression_at_accept');
    end if;
  end loop;
  begin
    select count(*), pg_catalog.min(l.virtualxid) into v_selfn, v_self
      from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.pid = pg_catalog.pg_backend_pid();
    select coalesce(pg_catalog.array_agg(l.virtualxid order by l.virtualxid), '{}') into v_obs
      from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted
       and l.pid is distinct from pg_catalog.pg_backend_pid();
  exception when others then
    return pg_catalog.jsonb_build_object('state', 'FAILED', 'reason', 'observe_failed');
  end;
  if v_selfn <> 1 or v_self is null or pg_catalog.btrim(v_self) = '' then
    return pg_catalog.jsonb_build_object('state', 'FAILED', 'reason', 'self_unknown');
  end if;
  -- 접수 때 역전 검출 D2: 이미 실행된 같은 센터 건보다 t 가 늦지 않으면 시계 역행 또는 관찰 누락이다
  if p_center_id is not null then
    select s.last_received_at into v_last from private.command_center_state s where s.center_id = p_center_id;
    if v_last is not null and p_t <= v_last then
      perform private.command_halt('inversion_at_accept', null);
      return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'inversion_at_accept');
    end if;
  end if;
  v_seq := pg_catalog.nextval('private.command_accept_seq');
  insert into private.pending_commands (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind,
                                        actor_id, auth_user_id, session_id, reauthenticated_at, operation, request_id, arguments)
  values (v_id, p_t, v_self, v_obs, v_epoch, v_seq, p_center_id, p_actor_kind, p_actor_id, p_user_id, p_session_id, p_reauth,
          p_operation, p_request_id, p_arguments);
  return pg_catalog.jsonb_build_object('state', 'ACCEPTED', 'command_id', v_id);
end $$;
revoke all on function private.accept(timestamptz, text, uuid, uuid, text, uuid, uuid, uuid, timestamptz, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.accept(timestamptz, text, uuid, uuid, text, uuid, uuid, uuid, timestamptz, jsonb)
   to gym_command_accept;
reset role;

set role gym_command_accept;
-- 회원·관리자 일반 접수 진입점(05:65, 06:185·186·305). 첫 동작 t → 등록부의 주체 종류·판정 → 현재 세션·권한 → R·C →
--   센터 존재 → 입력 정규화(동작별 허용 인자만) → accept. 성공 data {state:ACCEPTED,command_id}(07:64).
--   각 동작의 api RPC(작업 8~10)가 고정 동작명으로 이 함수를 부른다.
create function private.submit_command_from_session(p_operation text, p_request_id uuid, p_center_id uuid, p_input jsonb)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 판정 시각 t(첫 동작)
  u uuid; s uuid; v_spec record; v_now record; v_args jsonb; r jsonb;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select cs.actor_kind, cs.required_role into v_spec from private.command_spec(p_operation) cs;
  if not found or v_spec.actor_kind = 'system' then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if v_spec.required_role <> 'member' and p_center_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if v_spec.required_role = 'member' then
    select ca.code, ca.member_id as actor_id into v_now from private.check_actor(u, s, 'member') ca;
  elsif v_spec.required_role = 'registered' then
    select ca.code, ca.member_id as actor_id into v_now from private.check_actor(u, s, 'registered', p_center_id) ca;
  else
    select ca.code, ca.admin_id as actor_id into v_now from private.check_actor(u, s, 'admin', p_center_id) ca;
  end if;
  if v_now.code is not null then
    return private.envelope_fail(v_now.code);
  end if;
  if p_request_id is null or p_center_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if not exists (select 1 from app.centers c where c.id = p_center_id) then
    return private.envelope_fail('ACCESS_DENIED');
  end if;
  begin
    v_args := private.command_normalize(p_operation, p_input);
  exception when sqlstate 'GT400' then
    return private.envelope_fail('INVALID_INPUT');
  end;
  begin
    r := private.accept(t, p_operation, p_request_id, p_center_id, v_spec.actor_kind, v_now.actor_id, u, s, null, v_args);
  exception when lock_not_available or deadlock_detected or serialization_failure then
    return private.envelope_fail('TEMPORARILY_UNAVAILABLE');
  end;
  if r ->> 'state' = 'ACCEPTED' then
    return private.envelope_ok(pg_catalog.jsonb_build_object('state', 'ACCEPTED', 'command_id', r -> 'command_id'));
  end if;
  return private.envelope_fail('TEMPORARILY_UNAVAILABLE');   -- 멈춤·관찰 실패: 접수 미확정(새 t 로 재전송 가능)
end $$;

-- S2 expire_waits(C)(05:349, 07:351, 06:288): 첫 동작 t, 그 시각에 도래한 대기가 있으면 시스템 R 로 접수. 없으면 0건
create function private.expire_waits(p_center_id uuid) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 판정 시각 t(첫 동작)
begin
  if p_center_id is null then
    raise exception 'expire_waits: 센터 없음' using errcode = '22004';
  end if;
  if not exists (select 1 from app.bookings b join app.classes x on x.center_id = b.center_id and x.id = b.class_id
                  where b.center_id = p_center_id and b.status = 'waiting' and x.cancel_closes_at <= t) then
    return pg_catalog.jsonb_build_object('state', 'NONE');
  end if;
  return private.accept(t, 'expire_waits', pg_catalog.gen_random_uuid(), p_center_id, 'system', null, null, null, null,
                        '{}'::jsonb);
end $$;

-- S2 선별(06:280 작업 전용 선별 함수): 지금 도래한 대기가 있는 센터
create function private.expire_waits_centers() returns setof uuid
  language sql stable security definer set search_path = '' as $$
  select distinct b.center_id from app.bookings b join app.classes x on x.center_id = b.center_id and x.id = b.class_id
   where b.status = 'waiting' and x.cancel_closes_at <= pg_catalog.clock_timestamp()
   order by 1
$$;
revoke all on function private.submit_command_from_session(text, uuid, uuid, jsonb), private.expire_waits(uuid),
  private.expire_waits_centers() from public, anon, authenticated, service_role;
grant execute on function private.submit_command_from_session(text, uuid, uuid, jsonb) to authenticated;
grant execute on function private.expire_waits(uuid), private.expire_waits_centers() to gym_op_center_jobs;
reset role;

-- -------------------------------------------------------------------------------------
-- 9. 25 정리(gym_result_prune, 사용자 결정 2026-12-18 30일). 한 번에 p_limit 건까지(긴 거래가 접수 관찰 대상이 되지 않게).
--    30일이 지나도 남기는 것: register_device 결과는 그 회원의 세션이 하나라도 남은 동안(04:639 "해당 세션이 유효한 동안"의
--    보수적 상위 집합: 25 에 S 가 없다), remove_device 종료 표식은 표시한 세션이 미러에 남은 동안(check_actor 가 이 표식으로
--    끊긴 세션을 막으므로 지우면 세션이 되살아난다: 05:36·06:22)
-- -------------------------------------------------------------------------------------
set role gym_result_prune;
create function private.prune_command_results(p_limit integer) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'prune_command_results: 한 번 정리 건수는 1~10000' using errcode = '22023';
  end if;
  with victims as (
    select r.actor_kind, r.actor_id, r.operation, r.request_id from app.command_results r
     where r.created_at < pg_catalog.clock_timestamp() - interval '30 days'
       and not (r.operation = 'register_device' and r.actor_kind = 'member'
                and exists (select 1 from app.members m join private.auth_session_mirror sm on sm.user_id = m.auth_user_id
                             where m.id = r.actor_id))
       and not (r.operation = 'remove_device' and r.result_code = 'OK'
                and exists (select 1 from private.auth_session_mirror sm where sm.session_id = r.result_ref))
     order by r.created_at
     limit p_limit)
  delete from app.command_results d using victims v
   where d.actor_kind = v.actor_kind and d.actor_id = v.actor_id and d.operation = v.operation and d.request_id = v.request_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.prune_command_results(integer) from public, anon, authenticated, service_role;
grant execute on function private.prune_command_results(integer) to gym_op_prune_results;
reset role;

-- -------------------------------------------------------------------------------------
-- 10. S1 절차(배포 역할 소유 SECURITY INVOKER). Q 별 별도 실행 거래(05:348)를 위해 한 건마다 COMMIT 한다.
--     COMMIT 하는 절차는 SECURITY DEFINER·SET 절을 둘 수 없어(PostgreSQL CREATE PROCEDURE) search_path 를 고정하지 않고
--     모든 이름·연산자를 스키마로 한정한다. 권한이 없는 INVOKER 라 부르는 역할(gym_op_drain)의 권한으로만 돈다.
--     시작 때 시계 감시 한 번, 그 뒤 IDLE·HALTED 가 나오거나 건수·시간 한도까지 drain_next 를 반복한다.
-- -------------------------------------------------------------------------------------
set role gym_deploy;
create procedure private.drain_commands(p_max_commands integer, p_max_ms integer)
  language plpgsql security invoker as $$
declare
  v_start timestamptz := pg_catalog.clock_timestamp();
  v_r jsonb;
  v_n integer := 0;
begin
  if p_max_commands is null or p_max_commands operator(pg_catalog.<) 1
     or p_max_ms is null or p_max_ms operator(pg_catalog.<) 1 then
    raise exception 'drain_commands: 한도는 1 이상' using errcode = '22023';
  end if;
  v_r := private.watch_clock();
  commit;
  loop
    exit when v_n operator(pg_catalog.>=) p_max_commands
           or pg_catalog.clock_timestamp() operator(pg_catalog.-) v_start
              operator(pg_catalog.>) pg_catalog.make_interval(secs => p_max_ms operator(pg_catalog./) 1000.0);
    v_r := private.drain_next();
    commit;
    exit when (v_r operator(pg_catalog.->>) 'state') operator(pg_catalog.=) any (array['IDLE', 'HALTED']);
    v_n := v_n operator(pg_catalog.+) 1;
  end loop;
end $$;
revoke all on procedure private.drain_commands(integer, integer) from public, anon, authenticated, service_role;
grant execute on procedure private.drain_commands(integer, integer) to gym_op_drain;

-- X7 api(노출, 배포 역할 소유 SECURITY INVOKER, 얇은 위임). 인자 이름이 RPC 키(07:60 Q = command_id)
create function api.process_command(command_id uuid) returns jsonb
  language sql volatile security invoker set search_path = '' as $$
  select private.process_command_from_session($1)
$$;
revoke all on function api.process_command(uuid) from public, anon, authenticated, service_role;
grant execute on function api.process_command(uuid) to authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 11. X8 get_command_result: 접수 건 확장(본문만 교체, 소유 gym_member_read, 07:61·05:60·06:238).
--     즉시 변경(update_profile·register_device)과 알 수 없는 동작은 이전 본문 그대로다.
--     접수 동작: 원 C 필수 → 등록부의 판정으로 현재 권한(회원 N·등록 M·관리자 A(C)) → R → command_lookup
--     (25 키·해시 → DONE/실패/REQUEST_CONFLICT, 26 만 있으면 PENDING, 둘 다 없으면 UNKNOWN). 관리자 키는 현재 유효 A 다(07:68).
-- -------------------------------------------------------------------------------------
set role gym_member_read;
create or replace function private.get_command_result_from_session(p_operation text, p_request_id uuid, p_center_id uuid, p_input jsonb)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record; v_input jsonb; v_prev record; v_hash bytea;
  v_kind text; v_role text; v_actor uuid; r jsonb;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  if p_operation is not null and p_operation not in ('update_profile', 'register_device') then
    select cs.actor_kind, cs.required_role into v_kind, v_role from private.command_spec(p_operation) cs;
  end if;

  if v_kind is null or v_kind = 'system' then
    -- 즉시 변경 결과(작업 2·6 본문 그대로)
    select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
    if a.code is not null then
      return private.envelope_fail(a.code);
    end if;
    if p_operation is null or p_request_id is null or p_operation not in ('update_profile', 'register_device') then
      return private.envelope_fail('INVALID_INPUT');
    end if;
    if p_center_id is not null then           -- 전역 동작은 C 가 null 이어야 한다(07 2절 X8)
      return private.envelope_fail('INVALID_INPUT');
    end if;
    begin
      v_input := private.normalize_command_input(p_operation, p_input);
    exception when sqlstate 'GT400' then
      return private.envelope_fail('INVALID_INPUT');
    end;
    v_hash := case when p_operation = 'register_device'
                   then private.command_input_hash(v_input || pg_catalog.jsonb_build_object('session_id', s))
                   else private.command_input_hash(v_input) end;
    select rr.state, rr.result_code, rr.result_ref into v_prev
      from private.resolve_result('member', a.member_id, p_operation, p_request_id, v_hash) rr;
    if not found then
      return private.envelope_ok(pg_catalog.jsonb_build_object('state', 'UNKNOWN'));
    end if;
    if v_prev.state = 'CONFLICT' then
      return private.envelope_fail('REQUEST_CONFLICT');
    end if;
    if v_prev.result_code <> 'OK' then
      return private.envelope_fail(v_prev.result_code);
    end if;
    return private.envelope_ok(pg_catalog.jsonb_build_object(
             'state', 'DONE', 'result', private.command_result_data(p_operation, v_prev.result_ref)));
  end if;

  -- 접수 동작(작업 7)
  if p_center_id is null then                 -- 센터 업무는 원 C 필수(07:61)
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if v_role = 'member' then
    select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
    v_actor := a.member_id;
  elsif v_role = 'registered' then
    select ca.code, ca.member_id into a from private.check_actor(u, s, 'registered', p_center_id) ca;
    v_actor := a.member_id;
  else
    select ca.code, ca.admin_id into a from private.check_actor(u, s, 'admin', p_center_id) ca;
    v_actor := a.admin_id;
  end if;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  if p_request_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  r := private.command_lookup(v_kind, v_actor, p_center_id, p_operation, p_request_id, p_input);
  return case r ->> 'state'
    when 'DONE' then private.envelope_ok(pg_catalog.jsonb_build_object('state', 'DONE', 'result', r -> 'data'))
    when 'FAILED' then private.envelope_fail(r ->> 'code')
    when 'CONFLICT' then private.envelope_fail('REQUEST_CONFLICT')
    when 'PENDING' then private.envelope_ok(pg_catalog.jsonb_build_object('state', 'PENDING'))
    when 'UNKNOWN' then private.envelope_ok(pg_catalog.jsonb_build_object('state', 'UNKNOWN'))
    else private.envelope_fail('INVALID_INPUT') end;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 12. 끝: 임시 private CREATE 회수 → SET 끄기
-- -------------------------------------------------------------------------------------
set role gym_deploy;
revoke create on schema private from gym_command_accept, gym_command_exec, gym_result_prune, gym_member_read;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy, gym_actor_check, gym_member_read, gym_notify, gym_command_accept, gym_command_exec, gym_result_prune
   to postgres with inherit false, set false;

-- Data API 스키마 캐시 갱신
notify pgrst, 'reload schema';
