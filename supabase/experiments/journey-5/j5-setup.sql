-- 8단계 여정 작업 5 · 신청 전 순서 실험 모형 (로컬 전용, 마이그레이션 아님)
-- 05-database-functions.md 2절(:65~79 접수·실행 거래, :83~85 순서가 불명확할 때)을 본뜬 시험 전용 객체다.
-- 실행: supabase_admin(로컬 superuser). 끝에 j5-cleanup.sql 로 모두 지우고 잔여 0 을 확인한다.
--   역할   gtj5_owner (NOLOGIN·NOSUPERUSER, pg_monitor·pg_read_all_stats 비구성원) — 관찰을 하는 DEFINER 함수의 소유자
--   스키마 gtj5 (표·함수), 임시 진입 함수 api.gtj5_* (PostgREST 경로 측정용, anon 실행)
-- 모형이 실제 설계와 다른 점(기록 2절에 정리)
--   · t 는 gtj5.now_t() = clock_timestamp() + ctl.clock_offset 로 읽는다(시계 역행 주입용, 쟁점 3 가).
--   · 26 에 없는 열을 더했다: epoch(접수 때 pg_postmaster_start_time), accept_seq(접수 순번, 역행 격리 경계용).
--   · 25 의 주체 키 대신 (op, request_id) 로 결과 키를 본뜬다. 같은 키 선행·전체 탈퇴 장벽은 모형에 없다(센터 범위만).
\set ON_ERROR_STOP 1
\set VERBOSITY verbose
\pset pager off

create role gtj5_owner nologin nosuperuser noinherit nocreatedb nocreaterole;
create schema gtj5 authorization gtj5_owner;
revoke all on schema gtj5 from public;
grant usage on schema gtj5 to postgres, anon;

set role gtj5_owner;

-- 제어 한 행: 멈춤 상태·시계 보정·관찰 방식(음성 대조·실패 주입)·epoch·역행 격리 경계
create table gtj5.ctl (
  id int primary key default 1 check (id = 1),
  clock_offset interval not null default '0',
  observe_mode text not null default 'all' check (observe_mode in ('all', 'none', 'fail', 'noself')),
  halted boolean not null default false,
  halt_reason text,
  halted_at timestamptz,
  epoch timestamptz not null,
  suspect_after_seq bigint
);
insert into gtj5.ctl (epoch) values (pg_catalog.pg_postmaster_start_time());

-- 센터(05 잠금 대상)와 마감 D(closes_at, 취소·대기 마감)·오픈(opens_at), 마지막 실행 (t, vxid) 기록
create table gtj5.centers (
  id int primary key,
  closes_at timestamptz,
  opens_at timestamptz,
  work_ms int not null default 0,
  last_exec_t timestamptz,
  last_exec_vxid text,
  last_exec_epoch timestamptz
);
create table gtj5.members (id int primary key);
create table gtj5.bookings (
  id int primary key,
  center_id int not null references gtj5.centers (id),
  member_id int not null,
  status text not null check (status in ('confirmed', 'waiting', 'cancelled', 'expired')),
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);
create table gtj5.booking_events (
  id bigserial primary key,
  booking_id int not null,
  kind text not null,
  command_id uuid not null,
  at timestamptz not null default pg_catalog.clock_timestamp()
);

create sequence gtj5.accept_seq;
create sequence gtj5.exec_seq;

-- 26 접수 대기 모형
create table gtj5.pending (
  id uuid primary key,
  received_at timestamptz not null,
  arrival_vxid text not null,
  observed_vxids text[] not null,
  epoch timestamptz not null,
  accept_seq bigint not null,
  center_id int not null references gtj5.centers (id),
  op text not null,
  request_id uuid not null,
  member_id int,
  args jsonb not null default '{}',
  label text,
  accept_pid int not null,
  observed_at timestamptz not null,
  inserted_at timestamptz not null
);
create index pending_head_idx on gtj5.pending (center_id, received_at, arrival_vxid collate "C");

-- 25 요청 결과 + 실행 기록 모형(명령마다 한 행, 같은 키 재전송은 dup_of)
create table gtj5.results (
  command_id uuid primary key,
  center_id int not null,
  op text not null,
  request_id uuid not null,
  member_id int,
  label text,
  received_at timestamptz not null,
  arrival_vxid text not null,
  epoch timestamptz not null,
  accept_seq bigint not null,
  observed_count int not null,
  inserted_at timestamptz not null,
  result_code text not null,
  dup_of uuid,
  exec_seq bigint not null,
  exec_started_at timestamptz not null,
  lock_acquired_at timestamptz not null,
  executed_at timestamptz not null,
  exec_pid int not null
);
create unique index results_key_idx on gtj5.results (op, request_id) where dup_of is null;

-- 업무 효과(중복 검출을 위해 유일 제약을 두지 않는다)
create table gtj5.effects (
  command_id uuid not null,
  center_id int not null,
  kind text not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);
create table gtj5.events (
  id bigserial primary key,
  at timestamptz not null default pg_catalog.clock_timestamp(),
  kind text not null,
  detail jsonb not null default '{}'
);
-- 감시(시계) 표본 중 이상만 남긴다
create table gtj5.ticks (
  id bigserial primary key,
  at timestamptz not null default pg_catalog.clock_timestamp(),
  prev_t timestamptz not null,
  cur_t timestamptz not null,
  prev_seq bigint not null,
  note text not null
);
-- 배경 virtualxid 보유자 표본(관찰 비용·상주 거래 측정)
create table gtj5.holder_samples (
  sample_no int not null,
  sampled_at timestamptz not null,
  virtualxid text,
  pid int,
  usename text,
  application_name text,
  backend_type text,
  xact_age_ms numeric
);

-- 재시작 뒤 새 거래의 가상 ID 표본(재사용 확인용)
create table gtj5.vx_post (v text not null, phase text not null default 'post', at timestamptz not null default pg_catalog.clock_timestamp());

-- 시험 전용 시계(05:366 시계 제어는 시험 환경에서만). 보정 0 이면 clock_timestamp() 와 같다.
create function gtj5.now_t() returns timestamptz
language sql volatile set search_path = '' as $$
  select pg_catalog.clock_timestamp() + (select c.clock_offset from gtj5.ctl c where c.id = 1)
$$;

-- 정지 지점: 관문(advisory 75001, 앱 예약 72001~72099 밖) 또는 밀리초 대기
create function gtj5.stall(p_gate int, p_ms int) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if p_gate is not null then perform pg_catalog.pg_advisory_xact_lock(75001, p_gate); end if;
  if coalesce(p_ms, 0) > 0 then perform pg_catalog.pg_sleep(p_ms / 1000.0); end if;
end $$;

create function gtj5.rid(p_client int, p_k int, p_tag text) returns uuid
language sql immutable set search_path = '' as $$
  select pg_catalog.md5(p_tag || ':' || p_client || ':' || p_k)::uuid
$$;

create function gtj5.halt(p_reason text, p_detail jsonb, p_suspect_after_seq bigint default null) returns void
language plpgsql volatile set search_path = '' as $$
begin
  -- 첫 멈춤의 이유·시각은 유지하고, 역행 격리 경계는 다른 검출기가 먼저 멈췄어도 더 이른 값으로 남긴다
  update gtj5.ctl set halted = true,
         halt_reason = case when halted then halt_reason else p_reason end,
         halted_at = case when halted then halted_at else pg_catalog.clock_timestamp() end,
         suspect_after_seq = case when p_suspect_after_seq is null then suspect_after_seq
                                  when suspect_after_seq is null then p_suspect_after_seq
                                  else least(suspect_after_seq, p_suspect_after_seq) end
   where id = 1;
  insert into gtj5.events (kind, detail) values ('halt:' || p_reason, p_detail);
end $$;

-- 접수(05:65~68). opts: stall(after_t|before_insert|before_commit), gate, stall_ms
create function gtj5.accept(p_center int, p_op text, p_request uuid, p_member int, p_args jsonb, p_label text, p_opts jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_t timestamptz := gtj5.now_t();          -- 첫 동작(05:65)
  v_ctl gtj5.ctl%rowtype;
  v_self text;
  v_selfn int;
  v_obs text[];
  v_obs_at timestamptz;
  v_seq bigint;
  v_id uuid := pg_catalog.gen_random_uuid();
  v_last timestamptz;
  v_wait0 timestamptz;
  v_stall text := p_opts ->> 'stall';
  v_gate int := (p_opts ->> 'gate')::int;
  v_ms int := (p_opts ->> 'stall_ms')::int;
begin
  if v_stall = 'after_t' then perform gtj5.stall(v_gate, v_ms); end if;
  select * into v_ctl from gtj5.ctl where id = 1;
  if v_ctl.epoch is distinct from pg_catalog.pg_postmaster_start_time() then
    perform gtj5.halt('restart_detected', pg_catalog.jsonb_build_object('at', 'accept', 'old_epoch', v_ctl.epoch));
    return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', 'restart_detected', 't', v_t);
  end if;
  if v_ctl.halted then
    return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', v_ctl.halt_reason, 't', v_t);
  end if;
  -- DB 시계가 t 를 지난 뒤 관찰한다(05:66). 100ms 안에 지나지 않으면 시계 역행으로 보고 멈춘다(D3)
  v_wait0 := pg_catalog.clock_timestamp();
  loop
    exit when gtj5.now_t() > v_t;
    if pg_catalog.clock_timestamp() - v_wait0 > interval '100 milliseconds' then
      perform gtj5.halt('clock_regression_at_accept', pg_catalog.jsonb_build_object('t', v_t, 'now_t', gtj5.now_t()));
      return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', 'clock_regression_at_accept', 't', v_t);
    end if;
  end loop;
  if v_ctl.observe_mode = 'fail' then
    raise exception using errcode = 'GT5O1', message = 'gtj5 관찰 실패(주입): 접수 미확정';
  end if;
  select count(*), pg_catalog.min(l.virtualxid) into v_selfn, v_self
    from pg_catalog.pg_locks l
   where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.pid = pg_catalog.pg_backend_pid();
  if v_ctl.observe_mode = 'noself' then v_selfn := 0; end if;
  if v_selfn <> 1 then
    raise exception using errcode = 'GT5O2', message = 'gtj5 자기 가상 ID 불명: 접수 미확정';
  end if;
  if v_ctl.observe_mode = 'none' then
    v_obs := '{}';                            -- 음성 대조군 전용(관찰 끔)
  else
    select coalesce(pg_catalog.array_agg(l.virtualxid order by l.virtualxid), '{}') into v_obs
      from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted
       and l.pid is distinct from pg_catalog.pg_backend_pid();
  end if;
  v_obs_at := pg_catalog.clock_timestamp();
  if v_stall = 'before_insert' then perform gtj5.stall(v_gate, v_ms); end if;
  -- 접수 때 역전 검출(D2): 이미 실행된 같은 센터 건보다 t 가 늦지 않으면 시계 역행 또는 관찰 누락이다
  select c.last_exec_t into v_last from gtj5.centers c where c.id = p_center;
  if not found then raise exception using errcode = 'GT5C1', message = 'gtj5 센터 없음'; end if;
  if v_last is not null and v_t <= v_last then
    perform gtj5.halt('inversion_at_accept',
      pg_catalog.jsonb_build_object('center', p_center, 't', v_t, 'last_exec_t', v_last));
    return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', 'inversion_at_accept', 't', v_t);
  end if;
  v_seq := pg_catalog.nextval('gtj5.accept_seq');
  insert into gtj5.pending (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, op, request_id,
                            member_id, args, label, accept_pid, observed_at, inserted_at)
  values (v_id, v_t, v_self, v_obs, pg_catalog.pg_postmaster_start_time(), v_seq, p_center, p_op, p_request,
          p_member, coalesce(p_args, '{}'), p_label, pg_catalog.pg_backend_pid(), v_obs_at, pg_catalog.clock_timestamp());
  if v_stall = 'before_commit' then perform gtj5.stall(v_gate, v_ms); end if;
  return pg_catalog.jsonb_build_object('status', 'ACCEPTED', 'id', v_id, 't', v_t, 'vxid', v_self,
                                       'observed', pg_catalog.cardinality(v_obs), 'seq', v_seq);
end $$;

-- t 기준 마감 대기 정리(05:78 5단계, 05:349 expire_waits)
create function gtj5.expire_waits(p_center int, p_t timestamptz, p_cmd uuid) returns int
language plpgsql volatile set search_path = '' as $$
declare v_n int := 0; v_b record;
begin
  for v_b in
    select b.id from gtj5.bookings b join gtj5.centers c on c.id = b.center_id
     where b.center_id = p_center and b.status = 'waiting' and c.closes_at <= p_t order by b.id
  loop
    update gtj5.bookings set status = 'expired', updated_at = pg_catalog.clock_timestamp() where id = v_b.id;
    insert into gtj5.booking_events (booking_id, kind, command_id) values (v_b.id, 'expired', p_cmd);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- 업무 모형. 판정 시각은 언제나 접수 t(실행 시각이 아님)
create function gtj5.apply(p gtj5.pending) returns text
language plpgsql volatile set search_path = '' as $$
declare v_c gtj5.centers%rowtype; v_n int; v_w int;
begin
  select * into v_c from gtj5.centers where id = p.center_id;
  if p.op = 'work' then
    if v_c.work_ms > 0 then perform pg_catalog.pg_sleep(v_c.work_ms / 1000.0); end if;
    insert into gtj5.effects (command_id, center_id, kind) values (p.id, p.center_id, 'work');
    return 'OK';
  elsif p.op = 'deadline' then
    if p.received_at >= v_c.closes_at then return 'CLOSED'; end if;
    insert into gtj5.effects (command_id, center_id, kind) values (p.id, p.center_id, 'deadline');
    return 'OK';
  elsif p.op = 'cancel' then
    perform gtj5.expire_waits(p.center_id, p.received_at, p.id);
    if p.received_at >= v_c.closes_at then return 'CANCEL_CLOSED'; end if;
    update gtj5.bookings set status = 'cancelled', updated_at = pg_catalog.clock_timestamp()
     where id = (p.args ->> 'booking')::int and center_id = p.center_id and member_id = p.member_id and status = 'confirmed';
    get diagnostics v_n = row_count;
    if v_n = 0 then return 'STATE_CHANGED'; end if;
    insert into gtj5.booking_events (booking_id, kind, command_id) values ((p.args ->> 'booking')::int, 'cancelled', p.id);
    insert into gtj5.effects (command_id, center_id, kind) values (p.id, p.center_id, 'cancel');
    select b.id into v_w from gtj5.bookings b where b.center_id = p.center_id and b.status = 'waiting' order by b.id limit 1;
    if v_w is not null then
      update gtj5.bookings set status = 'confirmed', updated_at = pg_catalog.clock_timestamp() where id = v_w;
      insert into gtj5.booking_events (booking_id, kind, command_id) values (v_w, 'promoted', p.id);
      insert into gtj5.effects (command_id, center_id, kind) values (p.id, p.center_id, 'promote');
    end if;
    return 'OK';
  elsif p.op = 'expire' then
    v_n := gtj5.expire_waits(p.center_id, p.received_at, p.id);
    return 'OK:' || v_n;
  elsif p.op = 'book' then
    if v_c.opens_at is not null and p.received_at < v_c.opens_at then return 'NOT_OPEN'; end if;
    if p.received_at >= v_c.closes_at then return 'CLOSED'; end if;
    insert into gtj5.effects (command_id, center_id, kind) values (p.id, p.center_id, 'book');
    return 'OK';
  end if;
  raise exception using errcode = 'GT5C2', message = 'gtj5 알 수 없는 동작';
end $$;

-- 실행(05:74~79). opts: stall(after_key_lock|after_member_lock), gate, stall_ms, fail(after_effect), lock_timeout_ms
create function gtj5.execute(p_id uuid, p_opts jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_start timestamptz := pg_catalog.clock_timestamp();
  v_ctl gtj5.ctl%rowtype;
  v_p gtj5.pending%rowtype;
  v_r gtj5.results%rowtype;
  v_c gtj5.centers%rowtype;
  v_held int;
  v_head uuid;
  v_dups int;
  v_locked timestamptz;
  v_code text;
  v_dup uuid;
  v_seq bigint;
  v_stall text := p_opts ->> 'stall';
  v_gate int := (p_opts ->> 'gate')::int;
  v_ms int := (p_opts ->> 'stall_ms')::int;
begin
  select * into v_r from gtj5.results where command_id = p_id;
  if found then return pg_catalog.jsonb_build_object('status', 'DONE', 'code', v_r.result_code, 'again', true); end if;
  select * into v_p from gtj5.pending where id = p_id;
  if not found then return pg_catalog.jsonb_build_object('status', 'GONE'); end if;
  select * into v_ctl from gtj5.ctl where id = 1;
  if v_ctl.epoch is distinct from pg_catalog.pg_postmaster_start_time() then
    perform gtj5.halt('restart_detected', pg_catalog.jsonb_build_object('at', 'execute', 'old_epoch', v_ctl.epoch));
    return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', 'restart_detected');
  end if;
  if v_ctl.halted then return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', v_ctl.halt_reason); end if;
  -- 관찰 대상이 아직 보유 중이면 행 잠금 없이 미룬다. 이전 epoch 의 거래는 재시작으로 모두 끝났다
  if v_p.epoch = pg_catalog.pg_postmaster_start_time() and pg_catalog.cardinality(v_p.observed_vxids) > 0 then
    select count(*) into v_held from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.virtualxid = any (v_p.observed_vxids);
    if v_held > 0 then return pg_catalog.jsonb_build_object('status', 'PENDING', 'why', 'observed', 'held', v_held); end if;
  end if;
  -- READ COMMITTED 새 문장으로 선두 대조
  select q.id into v_head from gtj5.pending q where q.center_id = v_p.center_id
   order by q.received_at, q.arrival_vxid collate "C" limit 1;
  if v_head is distinct from p_id then return pg_catalog.jsonb_build_object('status', 'PENDING', 'why', 'head'); end if;
  if p_opts ? 'lock_timeout_ms' then
    perform pg_catalog.set_config('lock_timeout', (p_opts ->> 'lock_timeout_ms') || 'ms', true);
  end if;
  perform 1 from gtj5.pending where id = p_id for update;
  if not found then return pg_catalog.jsonb_build_object('status', 'GONE'); end if;
  select q.id into v_head from gtj5.pending q where q.center_id = v_p.center_id
   order by q.received_at, q.arrival_vxid collate "C" limit 1;
  if v_head is distinct from p_id then return pg_catalog.jsonb_build_object('status', 'PENDING', 'why', 'head_recheck'); end if;
  -- 정렬 쌍 충돌(같은 (t, vxid))이면 Q 로 동률을 깨지 않고 멈춘다(05:83)
  select count(*) into v_dups from gtj5.pending q
   where q.center_id = v_p.center_id and q.received_at = v_p.received_at and q.arrival_vxid = v_p.arrival_vxid;
  if v_dups > 1 then
    perform gtj5.halt('pair_collision', pg_catalog.jsonb_build_object('center', v_p.center_id, 't', v_p.received_at));
    return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', 'pair_collision');
  end if;
  -- 요청 키(모형 이름 공간 75002) → 회원 → 센터 순서(05:75·76. 작업 6 단계 보강에서 줄 번호만 정정)
  perform pg_catalog.pg_advisory_xact_lock(75002, pg_catalog.hashtext(v_p.op || ':' || v_p.request_id::text));
  if v_stall = 'after_key_lock' then perform gtj5.stall(v_gate, v_ms); end if;
  if v_p.member_id is not null then
    insert into gtj5.members (id) values (v_p.member_id) on conflict (id) do nothing;
    perform 1 from gtj5.members where id = v_p.member_id for no key update;
  end if;
  if v_stall = 'after_member_lock' then perform gtj5.stall(v_gate, v_ms); end if;
  select * into v_c from gtj5.centers where id = v_p.center_id for no key update;
  v_locked := pg_catalog.clock_timestamp();
  -- 실행 때 역전 검출(D1): 이미 실행한 같은 센터 (t, vxid) 보다 앞서면 순서 불명 → 멈춤
  if v_c.last_exec_t is not null and (v_p.received_at < v_c.last_exec_t
      or (v_p.received_at = v_c.last_exec_t and v_p.arrival_vxid collate "C" <= v_c.last_exec_vxid collate "C")) then
    perform gtj5.halt('inversion_at_execute', pg_catalog.jsonb_build_object('center', v_p.center_id, 't', v_p.received_at,
                      'last_exec_t', v_c.last_exec_t));
    return pg_catalog.jsonb_build_object('status', 'HALTED', 'reason', 'inversion_at_execute');
  end if;
  select r.command_id, r.result_code into v_dup, v_code from gtj5.results r
   where r.op = v_p.op and r.request_id = v_p.request_id and r.dup_of is null;
  if v_dup is null then
    v_code := gtj5.apply(v_p);
  end if;
  if p_opts ->> 'fail' = 'after_effect' then
    raise exception using errcode = 'GT5F1', message = 'gtj5 실행 실패(주입): 전체 롤백, Q·t 유지';
  end if;
  v_seq := pg_catalog.nextval('gtj5.exec_seq');
  insert into gtj5.results (command_id, center_id, op, request_id, member_id, label, received_at, arrival_vxid, epoch,
                            accept_seq, observed_count, inserted_at, result_code, dup_of, exec_seq, exec_started_at,
                            lock_acquired_at, executed_at, exec_pid)
  values (v_p.id, v_p.center_id, v_p.op, v_p.request_id, v_p.member_id, v_p.label, v_p.received_at, v_p.arrival_vxid,
          v_p.epoch, v_p.accept_seq, pg_catalog.cardinality(v_p.observed_vxids), v_p.inserted_at, v_code, v_dup, v_seq,
          v_start, v_locked, pg_catalog.clock_timestamp(), pg_catalog.pg_backend_pid());
  update gtj5.centers set last_exec_t = v_p.received_at, last_exec_vxid = v_p.arrival_vxid, last_exec_epoch = v_p.epoch
   where id = v_p.center_id;
  delete from gtj5.pending where id = p_id;
  return pg_catalog.jsonb_build_object('status', 'DONE', 'code', v_code, 'dup', v_dup is not null);
end $$;

-- S1 모형: 센터 선두 한 건만 한 거래에서 실행(05:348 drain_commands, Q 별 별도 거래)
create function gtj5.drain_one(p_center int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_head uuid;
begin
  select q.id into v_head from gtj5.pending q where q.center_id = p_center
   order by q.received_at, q.arrival_vxid collate "C" limit 1;
  if v_head is null then return pg_catalog.jsonb_build_object('status', 'EMPTY'); end if;
  return gtj5.execute(v_head, '{}'::jsonb) || pg_catalog.jsonb_build_object('id', v_head);
end $$;

-- X8 모형: 결과 키로 DONE / PENDING / UNKNOWN
create function gtj5.x8(p_op text, p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_code text;
begin
  select r.result_code into v_code from gtj5.results r where r.op = p_op and r.request_id = p_request and r.dup_of is null;
  if found then return pg_catalog.jsonb_build_object('state', 'DONE', 'code', v_code); end if;
  if exists (select 1 from gtj5.pending q where q.op = p_op and q.request_id = p_request) then
    return pg_catalog.jsonb_build_object('state', 'PENDING');
  end if;
  return pg_catalog.jsonb_build_object('state', 'UNKNOWN');
end $$;

-- 시계 감시: 짧은 창마다 시계를 연속으로 읽어 감소(역행)를 찾는다. 창 사이에 커밋해 오래 쥐지 않는다.
-- 찾으면 직전 표본의 접수 순번을 역행 격리 경계로 남기고 멈춘다(05:83). INVOKER(거래 제어 때문)
create procedure gtj5.watchdog(p_windows int, p_window_ms int)
language plpgsql as $$   -- SET 절이 있으면 COMMIT 할 수 없어 search_path 를 고정하지 않고 모든 이름을 한정한다
declare
  v_prev_t timestamptz;
  v_prev_seq bigint;
  v_t timestamptz;
  v_seq bigint;
  v_end timestamptz;
  i int;
begin
  for i in 1 .. p_windows loop
    v_end := pg_catalog.clock_timestamp() + pg_catalog.make_interval(secs => p_window_ms / 1000.0);
    loop
      select s.last_value into v_seq from gtj5.accept_seq s;
      v_t := gtj5.now_t();
      if v_prev_t is not null and v_t < v_prev_t then
        insert into gtj5.ticks (prev_t, cur_t, prev_seq, note) values (v_prev_t, v_t, v_prev_seq, 'regression');
        perform gtj5.halt('clock_regression', pg_catalog.jsonb_build_object('prev_t', v_prev_t, 'cur_t', v_t,
                          'step_ms', pg_catalog.round(extract(epoch from (v_prev_t - v_t)) * 1000, 3)), v_prev_seq);
      end if;
      v_prev_t := v_t;
      v_prev_seq := v_seq;
      exit when pg_catalog.clock_timestamp() >= v_end;
      perform pg_catalog.pg_sleep(0.001);
    end loop;
    commit;
  end loop;
end $$;

-- 운영자 재개(05:85). 단일 주 DB, epoch, 시계가 기록된 최대 t 를 지났는지 확인한 뒤
-- 역행 격리 대상(accept_seq > suspect_after_seq)은 ORDER_UNCERTAIN 최종 결과로 처리하고 멈춤을 푼다.
create function gtj5.operator_resume(p_disposition text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ctl gtj5.ctl%rowtype;
  v_hwm timestamptz;
  v_q gtj5.pending%rowtype;
  v_n int := 0;
  v_seq bigint;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  select * into v_ctl from gtj5.ctl where id = 1 for update;
  if not v_ctl.halted then return pg_catalog.jsonb_build_object('status', 'NOT_HALTED'); end if;
  if pg_catalog.pg_is_in_recovery() then return pg_catalog.jsonb_build_object('status', 'REFUSED', 'why', 'in_recovery'); end if;
  select greatest(max(c.last_exec_t), (select max(q.received_at) from gtj5.pending q
                             where v_ctl.suspect_after_seq is null or q.accept_seq <= v_ctl.suspect_after_seq))
    into v_hwm from gtj5.centers c;
  if v_hwm is not null and gtj5.now_t() <= v_hwm then
    return pg_catalog.jsonb_build_object('status', 'REFUSED', 'why', 'clock_behind_hwm',
           'behind_ms', pg_catalog.round(extract(epoch from (v_hwm - gtj5.now_t())) * 1000));
  end if;
  if v_ctl.suspect_after_seq is not null then
    if p_disposition is distinct from 'reject_uncertain' then
      return pg_catalog.jsonb_build_object('status', 'REFUSED', 'why', 'suspects_need_disposition');
    end if;
    for v_q in select * from gtj5.pending where accept_seq > v_ctl.suspect_after_seq order by accept_seq loop
      v_seq := pg_catalog.nextval('gtj5.exec_seq');
      insert into gtj5.results (command_id, center_id, op, request_id, member_id, label, received_at, arrival_vxid, epoch,
                                accept_seq, observed_count, inserted_at, result_code, dup_of, exec_seq, exec_started_at,
                                lock_acquired_at, executed_at, exec_pid)
      values (v_q.id, v_q.center_id, v_q.op, v_q.request_id, v_q.member_id, v_q.label, v_q.received_at, v_q.arrival_vxid,
              v_q.epoch, v_q.accept_seq, pg_catalog.cardinality(v_q.observed_vxids), v_q.inserted_at, 'ORDER_UNCERTAIN',
              null, v_seq, v_now, v_now, pg_catalog.clock_timestamp(), pg_catalog.pg_backend_pid());
      delete from gtj5.pending where id = v_q.id;
      v_n := v_n + 1;
    end loop;
    -- 격리 대상이 이미 실행됐을 수 있으면(멈춤 전 실행) 센터 기록을 그대로 두고 보고만 한다
  end if;
  update gtj5.ctl set halted = false, halt_reason = null, halted_at = null, suspect_after_seq = null,
         epoch = pg_catalog.pg_postmaster_start_time() where id = 1;
  insert into gtj5.events (kind, detail) values ('resume', pg_catalog.jsonb_build_object('rejected_uncertain', v_n,
         'prev_reason', v_ctl.halt_reason, 'prev_epoch', v_ctl.epoch));
  return pg_catalog.jsonb_build_object('status', 'RESUMED', 'rejected_uncertain', v_n, 'prev_reason', v_ctl.halt_reason);
end $$;

-- 배경 virtualxid 보유자 표본(관찰 대상이 평소 얼마나 있나)
create procedure gtj5.sample_holders(p_samples int, p_interval_ms int)
language plpgsql as $$   -- watchdog 과 같은 이유로 SET 절 없음
declare i int;
begin
  for i in 1 .. p_samples loop
    insert into gtj5.holder_samples
    select i, pg_catalog.clock_timestamp(), l.virtualxid, l.pid, a.usename::text, a.application_name, a.backend_type,
           pg_catalog.round(extract(epoch from (pg_catalog.clock_timestamp() - a.xact_start)) * 1000, 1)
      from pg_catalog.pg_locks l left join pg_catalog.pg_stat_activity a on a.pid = l.pid
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.pid is distinct from pg_catalog.pg_backend_pid();
    if not found then
      insert into gtj5.holder_samples (sample_no, sampled_at) values (i, pg_catalog.clock_timestamp());
    end if;
    commit;
    perform pg_catalog.pg_sleep(p_interval_ms / 1000.0);
  end loop;
end $$;

-- 관찰 조회 비용: 접수와 같은 관찰 문장을 n 번 실행한 평균(마이크로초)
create function gtj5.observe_cost(p_n int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_t0 timestamptz; v_obs text[]; i int; v_holders int; v_locks int;
begin
  select count(*) into v_locks from pg_catalog.pg_locks;
  v_t0 := pg_catalog.clock_timestamp();
  for i in 1 .. p_n loop
    select coalesce(pg_catalog.array_agg(l.virtualxid order by l.virtualxid), '{}') into v_obs
      from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted
       and l.pid is distinct from pg_catalog.pg_backend_pid();
  end loop;
  return pg_catalog.jsonb_build_object('n', p_n, 'avg_us',
         pg_catalog.round(extract(epoch from (pg_catalog.clock_timestamp() - v_t0)) * 1000000 / p_n, 1),
         'holders', pg_catalog.cardinality(v_obs), 'pg_locks_rows', v_locks,
         'backends', (select count(*) from pg_catalog.pg_stat_activity));
end $$;

reset role;

-- 권한: 클라이언트(postgres)와 PostgREST anon 은 진입 함수만 실행한다. 표 직접 접근은 주지 않는다.
revoke all on all functions in schema gtj5 from public;
revoke all on all procedures in schema gtj5 from public;
grant execute on function gtj5.accept(int, text, uuid, int, jsonb, text, jsonb), gtj5.execute(uuid, jsonb),
  gtj5.drain_one(int), gtj5.x8(text, uuid), gtj5.rid(int, int, text), gtj5.now_t(), gtj5.observe_cost(int) to postgres, anon;
grant execute on procedure gtj5.watchdog(int, int), gtj5.sample_holders(int, int) to postgres;
grant execute on function gtj5.halt(text, jsonb, bigint) to postgres;  -- watchdog(INVOKER)이 부른다
grant select on gtj5.accept_seq to postgres;
grant select, insert on gtj5.ticks, gtj5.holder_samples to postgres;
grant insert on gtj5.vx_post to postgres;
grant usage on sequence gtj5.ticks_id_seq to postgres;
grant select on gtj5.ctl to postgres;                                  -- now_t()(INVOKER) 가 보정값을 읽는다
grant update (halted, halt_reason, halted_at, suspect_after_seq) on gtj5.ctl to postgres;  -- watchdog 의 halt
grant insert on gtj5.events to postgres;
grant usage on sequence gtj5.events_id_seq to postgres;

-- PostgREST 경로 측정용 임시 진입 함수(INVOKER, anon 실행). 끝 정리에서 지운다
create function api.gtj5_accept(p_center int, p_op text, p_request uuid, p_label text, p_opts jsonb) returns jsonb
language sql volatile set search_path = '' as $$
  select gtj5.accept(p_center, p_op, p_request, null, '{}'::jsonb, p_label, coalesce(p_opts, '{}'::jsonb))
$$;
create function api.gtj5_execute(p_id uuid) returns jsonb
language sql volatile set search_path = '' as $$ select gtj5.execute(p_id, '{}'::jsonb) $$;
create function api.gtj5_clock() returns timestamptz
language sql volatile set search_path = '' as $$ select pg_catalog.clock_timestamp() $$;
-- 풀을 채우는 잠자는 요청. DB 에 들어온 시각을 돌려준다(풀 동시 실행 수 측정)
create function api.gtj5_sleep(p_ms int) returns timestamptz
language plpgsql volatile set search_path = '' as $$
declare v_in timestamptz := pg_catalog.clock_timestamp();
begin
  perform pg_catalog.pg_sleep(p_ms / 1000.0);
  return v_in;
end $$;
revoke all on function api.gtj5_accept(int, text, uuid, text, jsonb), api.gtj5_execute(uuid), api.gtj5_clock(),
  api.gtj5_sleep(int) from public;
grant execute on function api.gtj5_accept(int, text, uuid, text, jsonb), api.gtj5_execute(uuid), api.gtj5_clock(),
  api.gtj5_sleep(int) to anon;
notify pgrst, 'reload schema';
\echo gtj5 setup done
