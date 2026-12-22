-- V25. 센터 정지·복구와 회원·직원·승격 연계. 기존 센터는 모두 운영 중(active)·상태 버전 1이 된다.
-- · 상태 변경은 V24의 센터 전용 경로(center_command·center_result)에 두 동작을 더한다. 잠금 순서는 결과 키 → U → S → C 그대로다.
-- · 막는 검사는 C를 잠근 뒤 새 실행만 지나는 자리에 둔다. 처리자 판정(center_actor·staff_manager)과 접수에는 넣지 않는다.
--   거기서 거절하면 직원 조회·X8과 정지 전에 성공한 요청의 재전송까지 막힌다. 상태는 잠금과 다른 문장에서 읽는다.
-- · 승격은 모든 경로가 거치는 core.promote_waitlist 한 곳에서 멈춘다. 마감 종료(expire_waits)와 정기 작업은 그대로다.
-- · 회원 응답에는 상태 값 대신 기능별 가능 여부만 준다. 오류도 공통 STATE_CHANGED(GA005)이고 까닭을 구별하지 않는다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_center_provision, gym_member_read, gym_booking_read, gym_command_exec
    to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth, gym_center_provision, gym_member_read, gym_booking_read, gym_command_exec;
grant create on schema core to gym_command_exec;

-- 1. 상태와 전용 버전. 기본값이 있는 열 추가라 기존 행의 다른 값(updated_at 포함)은 바뀌지 않는다.
alter table app.centers
  add column status text not null default 'active',
  add column status_version integer not null default 1,
  add constraint centers_status_check check (status in ('active','suspended')),
  add constraint centers_status_version_check check (status_version>=1);
comment on column app.centers.status is '운영 중(active)·정지(suspended). 앱 관리자의 정지·복구만 바꾼다. 회원 응답에 그대로 싣지 않는다';
comment on column app.centers.status_version is '상태가 바뀔 때마다 1씩 오르는 정지·복구 전용 버전. 기본 정보 수정과는 무관하다';
grant select(status,status_version),update(status,status_version) on app.centers to gym_center_provision;
grant select(status,status_version) on app.centers to gym_auth;
grant select(status) on app.centers to gym_command_exec, gym_member_read;
grant select(id,status) on app.centers to gym_booking_read;
create policy centers_booking_read_select on app.centers for select to gym_booking_read
  using (id in (select cm.center_id from app.center_members cm));

-- 2. 이력. 정지·복구는 사유와 전후 상태·버전이 필수다. 나머지 동작의 조건은 V22·V24 그대로다.
alter table private.center_actions drop constraint center_actions_operation_check,
  drop constraint center_actions_platform_check, drop constraint center_actions_change_check,
  add constraint center_actions_operation_check check (operation in ('approve_join','reject_join','admin_disconnect',
    'create_class_type','create_class','issue_pass','revoke_pass','change_pass_end','adjust_uses',
    'admin_cancel_hold','admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance',
    'create_center','edit_center','suspend_center','resume_center')),
  add constraint center_actions_platform_check check (
    operation not in ('create_center','edit_center','suspend_center','resume_center')
    or (actor_kind='app_admin' and target_id=center_id)),
  add constraint center_actions_change_check check (case
    when operation in ('suspend_center','resume_center') then
      num_nonnulls(reason,before_value,after_value)=3 and reason ~ '[^[:space:]]'
      and jsonb_typeof(before_value)='object' and jsonb_typeof(after_value)='object'
      and before_value ?& array['center_status','status_version'] and after_value ?& array['center_status','status_version']
      and (before_value - array['center_status','status_version'])='{}'
      and (after_value - array['center_status','status_version'])='{}'
      and before_value->>'center_status'=case operation when 'suspend_center' then 'active' else 'suspended' end
      and after_value->>'center_status'=case operation when 'suspend_center' then 'suspended' else 'active' end
      and (after_value->>'status_version')::integer=(before_value->>'status_version')::integer+1
    when actor_kind='app_admin' and operation in ('admin_disconnect','revoke_pass','change_pass_end','adjust_uses',
        'admin_cancel_booking') then
      num_nonnulls(reason,before_value,after_value)=3 and reason ~ '[^[:space:]]'
      and jsonb_typeof(before_value)='object' and jsonb_typeof(after_value)='object'
      and case operation
        when 'admin_disconnect' then before_value ?& array['status'] and after_value ?& array['status']
          and (before_value - array['status'])='{}' and (after_value - array['status'])='{}'
        when 'revoke_pass' then before_value ?& array['revoked_at','remaining_uses']
          and after_value ?& array['revoked_at','remaining_uses']
          and (before_value - array['revoked_at','remaining_uses'])='{}'
          and (after_value - array['revoked_at','remaining_uses'])='{}'
        when 'change_pass_end' then before_value ?& array['ends_on'] and after_value ?& array['ends_on']
          and (before_value - array['ends_on'])='{}' and (after_value - array['ends_on'])='{}'
        when 'adjust_uses' then before_value ?& array['total_uses','remaining_uses']
          and after_value ?& array['total_uses','remaining_uses']
          and (before_value - array['total_uses','remaining_uses'])='{}'
          and (after_value - array['total_uses','remaining_uses'])='{}'
        else before_value ?& array['status','remaining_uses'] and after_value ?& array['status','remaining_uses']
          and (before_value - array['status','remaining_uses'])='{}'
          and (after_value - array['status','remaining_uses'])='{}' end
    else num_nonnulls(reason,before_value,after_value)=0 end);
grant insert(reason,before_value,after_value) on private.center_actions to gym_auth;
alter policy platform_action_add on private.center_actions with check (
  actor_account_id=(select user_id from private.request_actor())
  and operation in ('create_center','edit_center','suspend_center','resume_center')
  and private.staff_result_scope(actor_kind,actor_id,operation));

-- 3. 복구의 승격도 탈퇴 정리(V6)처럼 system 문맥 행 하나로 대상 C를 좁힌다.
alter policy pending_commands_exec_cleanup_insert on private.pending_commands
  with check (actor_kind='system' and operation in ('withdrawal_cleanup','resume_center') and center_id is not null);
reset role;

-- 4. 상태 변경. 센터 표의 쓰기는 운영 명령과 같은 소유자에만 둔다. 버전이 다르거나 이미 목표 상태면 GA005다.
set role gym_center_provision;
create function private.set_center_status(c uuid,expected integer,target text,out before_value jsonb,out after_value jsonb)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare b record;
begin
  if c is null or expected is null or target is null or target not in ('active','suspended') then
    raise exception '상태 변경 입력 오류' using errcode='GA002';
  end if;
  perform 1 from app.centers x where x.id=c for no key update;
  if not found then raise exception '센터 없음' using errcode='GA002'; end if;
  select x.status,x.status_version into strict b from app.centers x where x.id=c;
  if b.status_version<>expected or b.status=target then
    raise exception '센터 상태 또는 버전 변경' using errcode='GA005';
  end if;
  update app.centers x set status=target,status_version=x.status_version+1 where x.id=c;
  before_value:=jsonb_build_object('center_status',b.status,'status_version',b.status_version);
  after_value:=jsonb_build_object('center_status',target,'status_version',b.status_version+1);
end $$;
revoke all on function private.set_center_status(uuid,integer,text) from public;
grant execute on function private.set_center_status(uuid,integer,text) to gym_auth;
reset role;

-- 5. 실행 통로. 상태 읽기는 처리 문맥(26)의 C만 보인다. 보이지 않으면 조용히 통과하지 않고 오류로 끝낸다.
set role gym_command_exec;
create function core.center_active(p_center_id uuid) returns boolean
  language plpgsql volatile security invoker set search_path='' as $$
declare v text;
begin
  select c.status into v from app.centers c where c.id=p_center_id;
  if v is null then raise exception 'center_active: 센터 상태를 읽지 못함'; end if;
  return v='active';
end $$;
create function core.require_active_center(p_center_id uuid) returns void
  language plpgsql volatile security invoker set search_path='' as $$
begin
  if not core.center_active(p_center_id) then
    raise exception '지금 할 수 없는 동작' using errcode='GA005';
  end if;
end $$;
revoke all on function core.center_active(uuid),core.require_active_center(uuid) from public;

-- 5-1. 승격(V5). 정지 중이면 어떤 원인의 빈자리도 채우지 않고 대기 순서를 그대로 둔다.
create or replace function core.promote_waitlist(p_center_id uuid, p_class_id uuid, p_now timestamptz) returns integer
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  l app.classes;
  b app.bookings;
  v_n uuid;
  v_count integer := 0;
begin
  if not core.center_active(p_center_id) then
    return 0;
  end if;
  select * into strict l from app.classes x where x.center_id = p_center_id and x.id = p_class_id;
  if l.cancelled_at is not null or p_now >= l.cancel_closes_at then
    return 0;
  end if;
  for b in select bk.* from app.bookings bk where bk.class_id = p_class_id and bk.status = 'waiting'
            order by bk.wait_no loop
    exit when (select pg_catalog.count(*) from app.bookings x where x.class_id = p_class_id and x.status = 'confirmed')
              >= l.capacity;
    select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
    if core.check_booking(p_center_id, b.center_member_id, p_class_id, b.pass_id, 'automatic', b.id, p_now) is not null then
      update app.bookings x set status = 'expired', closed_at = p_now, close_reason = 'ineligible'
       where x.id = b.id and x.status = 'waiting';
      if not found then
        raise exception 'promote_waitlist: 탈락 처리 실패';
      end if;
      perform core.record_booking_event('system', b.id, 'expire', b);
      if v_n is not null then
        perform core.notify(p_center_id, v_n, 'wait_ended', b.id, p_class_id, null);
      end if;
    else
      update app.bookings x set status = 'confirmed', confirmed_at = p_now, confirmed_via = 'automatic'
       where x.id = b.id and x.status = 'waiting';
      if not found then
        raise exception 'promote_waitlist: 승격 실패';
      end if;
      perform core.record_booking_event('system', b.id, 'promote', b);
      perform core.consume_pass(b.id, 'system', 'promote', p_now);
      if v_n is not null then
        perform core.notify(p_center_id, v_n, 'promoted', b.id, p_class_id, null);
      end if;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- 5-2. 직원의 센터 업무 변경 13개. 앱 관리자는 A가 NULL이라 통과한다.
create or replace function core.prepare_admin(p_center_id uuid, p_admin_id uuid, p_now timestamptz) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'admin', p_admin_id, p_center_id);
  if p_admin_id is not null then
    perform core.require_active_center(p_center_id);
  end if;
  perform core.expire_waits(p_center_id, p_now);
end $$;

create or replace function core.lock_pending_join(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_join_request_id uuid)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_n uuid;
begin
  select j.member_id into v_n from app.join_requests j
   where j.id = p_join_request_id and j.center_id = p_center_id and j.status = 'pending';
  if v_n is null then
    raise exception 'lock_pending_join: 대기 중 신청 아님' using errcode = 'GA005';
  end if;
  perform 1 from app.members m where m.id = v_n for no key update;
  if not found then
    raise exception 'lock_pending_join: 신청자 없음' using errcode = 'GA005';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'admin', p_admin_id, p_center_id);
  if p_admin_id is not null then
    perform core.require_active_center(p_center_id);
  end if;
  if not exists (select 1 from app.join_requests j
                  where j.id = p_join_request_id and j.center_id = p_center_id and j.status = 'pending'
                    and j.member_id = v_n)
     or not exists (select 1 from app.center_consents k
                     where k.center_id = p_center_id and k.request_id = p_join_request_id and k.subject_id = v_n) then
    raise exception 'lock_pending_join: 신청·동의 변화' using errcode = 'GA005';
  end if;
  return v_n;
end $$;

create or replace function core.admin_disconnect(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_m uuid := (p_arguments ->> 'center_member_id')::uuid;
  v_n uuid;
  v_now_n uuid;
  v jsonb;
  v_before jsonb;
begin
  select cm.member_id into v_n from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m;
  if not found then
    raise exception 'admin_disconnect: 이 센터의 회원 아님' using errcode = 'GA004';
  end if;
  if v_n is not null then
    perform 1 from app.members m where m.id = v_n for no key update;
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'admin', p_admin_id, p_center_id);
  if p_admin_id is not null then
    perform core.require_active_center(p_center_id);
  end if;
  select cm.member_id into v_now_n from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m;
  if v_now_n is distinct from v_n then
    raise exception 'admin_disconnect: 대상 회원 변화' using errcode = 'GA005';
  end if;
  select jsonb_build_object('status',cm.status) into v_before
    from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m;
  v := core.disconnect(p_center_id, v_m, p_now);
  perform core.notify_disconnected(p_center_id, v_n, (v ->> 'snapshot_id')::uuid);
  if p_admin_id is null then
    perform core.keep_change(v_before,(select jsonb_build_object('status',cm.status)
      from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m));
  end if;
  return v_m;
end $$;

-- 5-3. 회원의 새 등록·재신청(06), 새 예약·대기(22·24), 홀딩(19~21). 07·08·11·12·23·25는 막지 않는다.
create or replace function core.request_join(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_terms uuid[];
  v_j uuid;
begin
  perform 1 from app.members m where m.id = p_member_id for no key update;
  if not found then
    raise exception 'request_join: 회원 없음' using errcode = 'GA001';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'member', p_member_id, p_center_id);
  if not private.head_issued(p_center_id) then
    raise exception 'request_join: 신청할 수 없는 센터' using errcode = 'GA004';
  end if;
  perform core.require_active_center(p_center_id);
  if exists (select 1 from app.center_members cm
              where cm.center_id = p_center_id and cm.member_id = p_member_id and cm.status = 'active')
     or exists (select 1 from app.join_requests j
                 where j.center_id = p_center_id and j.member_id = p_member_id and j.status = 'pending') then
    raise exception 'request_join: 이미 등록·신청 중' using errcode = 'GA005';
  end if;
  v_terms := core.check_terms(p_now, array['center_share'], array[(p_arguments ->> 'term_id')::uuid]);
  update app.join_requests j set rejection_card_ended_at = greatest(p_now, j.resolved_at)
   where j.center_id = p_center_id and j.member_id = p_member_id and j.status = 'rejected'
     and j.rejection_card_ended_at is null;
  insert into app.join_requests (center_id, member_id, status) values (p_center_id, p_member_id, 'pending')
  returning id into v_j;
  insert into app.center_consents (request_id, center_id, subject_id, term_id, accepted_at)
  values (v_j, p_center_id, p_member_id, v_terms[1], p_now);
  return v_j;
end $$;

create or replace function core.book_class(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb,
                                p_waiting boolean)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_cm uuid;
  v_l uuid := (p_arguments ->> 'class_id')::uuid;
  v_p uuid := (p_arguments ->> 'pass_id')::uuid;
  v_code text;
  v_no bigint;
  v_b uuid;
begin
  v_cm := core.prepare_member(p_center_id, p_member_id, p_now);
  perform core.require_active_center(p_center_id);
  v_code := core.check_booking(p_center_id, v_cm, v_l, v_p, case when p_waiting then 'wait' else 'member' end, null,
                               p_now);
  if v_code is not null then
    perform core.reject(v_code);
  end if;
  if p_waiting then
    select coalesce(pg_catalog.max(b.wait_no), 0) + 1 into v_no from app.bookings b where b.class_id = v_l;
    insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, wait_no, waited_at)
    values (p_center_id, v_cm, v_l, v_p, 'waiting', v_no, p_now)
    returning id into v_b;
  else
    insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, confirmed_at, confirmed_via)
    values (p_center_id, v_cm, v_l, v_p, 'confirmed', p_now, 'member')
    returning id into v_b;
  end if;
  perform core.record_booking_event('member', v_b, 'create', null);
  if not p_waiting then
    perform core.consume_pass(v_b, 'member', 'debit', p_now);
    perform core.notify(p_center_id, p_member_id, 'booked', v_b, v_l, null);
  end if;
  return v_b;
end $$;

create or replace function core.member_pass(p_center_id uuid, p_member_id uuid, p_pass_id uuid, p_now timestamptz)
  returns app.passes
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_cm uuid;
  p app.passes;
begin
  v_cm := core.prepare_member(p_center_id, p_member_id, p_now);
  perform core.require_active_center(p_center_id);
  select * into p from app.passes x where x.id = p_pass_id and x.center_id = p_center_id for no key update;
  if p.id is null or p.center_member_id <> v_cm then
    raise exception 'member_pass: 본인 권 아님' using errcode = 'GA004';
  end if;
  if p.revoked_at is not null then
    perform core.reject('PASS_REVOKED');
  end if;
  return p;
end $$;

-- 5-4. 복구. 호출자(center_command)가 C를 잠그고 상태를 active로 바꾼 뒤 부른다. 마감된 대기를 먼저 끝내고, 취소 마감 전이며
--      대기가 남은 미폐강 회차만 (시작, L) 순으로 한 번씩 승격한다.
create function private.resume_waitlists(p_center_id uuid,p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path='' as $$
declare
  v_q uuid:=gen_random_uuid();
  v_class uuid;
  n integer:=0;
begin
  if p_center_id is null or p_now is null then
    raise exception 'resume_waitlists: 인자 오류' using errcode='22023';
  end if;
  if exists(select 1 from private.pending_commands q where q.xmin=pg_current_xact_id()::xid) then
    raise exception 'resume_waitlists: 같은 거래에 다른 문맥 행이 있음' using errcode='42501';
  end if;
  insert into private.pending_commands(id,received_at,center_id,actor_kind,operation,request_id,arguments)
    values(v_q,p_now,p_center_id,'system','resume_center',gen_random_uuid(),'{}');
  perform core.expire_waits(p_center_id,p_now);
  for v_class in select l.id from app.classes l
      where l.center_id=p_center_id and l.cancelled_at is null and p_now<l.cancel_closes_at
        and exists(select 1 from app.bookings b where b.class_id=l.id and b.status='waiting')
      order by l.starts_at,l.id loop
    n:=n+core.promote_waitlist(p_center_id,v_class,p_now);
  end loop;
  delete from private.pending_commands q where q.id=v_q;
  if not found then raise exception 'resume_waitlists: 문맥 행 정리 실패'; end if;
  return n;
end $$;
revoke all on function private.resume_waitlists(uuid,timestamptz) from public;
grant execute on function private.resume_waitlists(uuid,timestamptz) to gym_auth;
reset role;

-- 6. 앱 관리자의 센터 전용 경로와 직원 관리.
set role gym_auth;
grant execute on function private.head_issued(uuid) to gym_booking_read;
create or replace function private.staff_result_scope(kind text,actor uuid,op text) returns boolean
  language sql stable security invoker set search_path='' as $$
  select case
    when kind='app_admin' and op in ('issue_head','reset_head','create_center','edit_center',
        'suspend_center','resume_center','issue_coach','replace_coach_permissions','reset_coach','deactivate_coach','reactivate_coach') then exists(
      select 1 from private.app_admins p where p.account_id=(select user_id from private.request_actor())
        and p.qualification_id=actor and p.revoked_at is null
        and (op in ('issue_head','reset_head','create_center','edit_center','suspend_center','resume_center')
          or private.staff_app_center() is not null))
    when kind='admin' and op in ('issue_coach','replace_coach_permissions','reset_coach','deactivate_coach',
                                'reactivate_coach') then exists(
      select 1 from app.center_admins a join private.admin_memberships m
        on m.account_id=a.auth_user_id and m.center_id=a.center_id and m.role='head' and m.active
      where a.id=actor and a.auth_user_id=(select user_id from private.request_actor()) and a.revoked_at is null)
    else false end
$$;

create or replace function private.platform_center(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
  perform 1 from private.app_actor(t);
  select jsonb_build_object('centerId',b.id,'name',b.name,'address',b.address,'phone',b.phone,
      'openingHours',b.opening_hours,'description',b.description,'headIssued',private.head_issued(b.id),
      'centerStatus',b.status,'statusVersion',b.status_version)
    into v from app.centers b where b.id=c;
  if v is null then raise exception '센터 없음' using errcode='GA002'; end if;
  return v;
end $$;

create or replace function private.center_request(t timestamptz,op text,c uuid,r uuid,args jsonb,
    out account uuid,out actor uuid,out digest bytea,out previous uuid)
  language plpgsql stable security invoker set search_path='' as $$
declare
  texts constant jsonb:='{"name":100,"address":200,"phone":50,"openingHours":500,"description":2000}';
  settings constant text[]:=array['openBeforeMin','bookBeforeMin','cancelBeforeMin','remindBeforeMin','waitCapacity'];
  spaces constant text:=U&'\0009\000A\000B\000C\000D\001C\001D\001E\001F\0020\0085\00A0\1680'
                       || U&'\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000';
  keys text[]; k text; prior record; normalized jsonb:=args;
begin
  select a.account_id,a.qualification_id into strict account,actor from private.app_actor(t) a;
  if r is null or op is null or op not in ('create_center','edit_center','suspend_center','resume_center') or (c is null)<>(op='create_center')
      or jsonb_typeof(args) is distinct from 'object' then
    raise exception '잘못된 요청' using errcode='GA002';
  end if;
  if op in ('suspend_center','resume_center') then
    if args-array['expectedStatusVersion','reason']<>'{}'::jsonb
        or jsonb_typeof(args->'expectedStatusVersion') is distinct from 'number'
        or (args->>'expectedStatusVersion') !~ '^[1-9][0-9]{0,9}$'
        or (args->>'expectedStatusVersion')::bigint>2147483647 then
      raise exception '상태 버전 오류' using errcode='GA002';
    end if;
    normalized:=jsonb_set(args,'{reason}',to_jsonb(private.app_reason(args->'reason')));
  else
    keys:=array(select jsonb_object_keys(texts)) || case when op='create_center' then settings else '{}' end;
    if not args ?& keys or args-keys<>'{}'::jsonb then
      raise exception '항목 누락 또는 알 수 없는 항목' using errcode='GA002';
    end if;
    for k in select jsonb_object_keys(texts) loop
      if jsonb_typeof(args->k)<>'string' or char_length(args->>k)>(texts->>k)::integer then
        raise exception '기본 정보 오류' using errcode='GA002';
      end if;
    end loop;
    if btrim(args->>'name',spaces)='' then raise exception '공백 이름' using errcode='GA002'; end if;
  end if;
  if op='create_center' then
    foreach k in array settings loop
      if jsonb_typeof(args->k)<>'number' or (args->>k) !~ '^[0-9]{1,10}$' or (args->>k)::bigint>2147483647 then
        raise exception '설정 오류' using errcode='GA002';
      end if;
    end loop;
    if (args->>'remindBeforeMin')::integer<1
        or (args->>'openBeforeMin')::integer<=(args->>'bookBeforeMin')::integer then
      raise exception '설정 범위' using errcode='GA002';
    end if;
  elsif not exists(select 1 from app.centers b where b.id=c) then
    raise exception '센터 없음' using errcode='GA002';
  end if;
  -- 생성의 C는 해시에 넣지 않는다. 같은 요청의 재전송은 먼저 만든 C를 찾는다.
  digest:=private.command_input_hash(jsonb_build_object('centerId',c)||normalized);
  select * into prior from private.resolve_result('app_admin',actor,op,r,digest);
  if found then
    if prior.state='CONFLICT' then raise exception '다른 요청' using errcode='GA006'; end if;
    previous:=prior.result_ref;
  end if;
end $$;

create or replace function private.center_command(t timestamptz,op text,c uuid,r uuid,args jsonb) returns uuid
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare first record; q record; center uuid; reason text; before_value jsonb; after_value jsonb;
begin
  select * into strict first from private.center_request(t,op,c,r,args);
  perform private.lock_request_key('app_admin',first.actor,op,r);
  perform private.lock_account(first.account);
  perform private.admin_actor(t,false);
  select * into strict q from private.center_request(t,op,c,r,args);
  if q.actor<>first.actor then raise exception '주체 변경' using errcode='GA004'; end if;
  if q.previous is not null then return q.previous; end if;
  if op='create_center' then
    center:=private.provision_center(gen_random_uuid(),args->>'name',args->>'address',args->>'phone',
      args->>'openingHours',args->>'description',(args->>'openBeforeMin')::integer,(args->>'bookBeforeMin')::integer,
      (args->>'cancelBeforeMin')::integer,(args->>'remindBeforeMin')::integer,(args->>'waitCapacity')::integer);
  elsif op in ('suspend_center','resume_center') then
    reason:=private.app_reason(args->'reason');
    select s.before_value,s.after_value into strict before_value,after_value from private.set_center_status(c,
      (args->>'expectedStatusVersion')::integer,case op when 'suspend_center' then 'suspended' else 'active' end) s;
    -- 상태를 운영 중으로 바꾼 같은 거래에서 채운다. 실패하면 상태·버전부터 결과까지 모두 되돌아간다.
    if op='resume_center' then perform private.resume_waitlists(c,t); end if;
    center:=c;
  else
    center:=private.edit_center(c,args->>'name',args->>'address',args->>'phone',args->>'openingHours',
      args->>'description');
  end if;
  insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
    values('app_admin',q.actor,op,r,q.digest,'OK',center);
  insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,
      reason,before_value,after_value)
    values(gen_random_uuid(),center,'app_admin',q.account,q.actor,op,center,t,reason,before_value,after_value);
  return center;
end $$;

create or replace function private.staff_read(t timestamptz,scope text,c uuid,target uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t); data jsonb; m private.admin_memberships; app boolean;
begin
  if scope in ('centers','accounts') then
    if not exists(select 1 from private.app_admins p where p.account_id=u and p.revoked_at is null) then
      raise exception '앱 관리자 전용' using errcode='GA004';
    end if;
    if scope='centers' then
      select jsonb_agg(jsonb_build_object('centerId',b.id,'name',b.name,'address',b.address,
        'headIssued',exists(select 1 from private.admin_memberships h where h.center_id=b.id and h.role='head'),
        'centerStatus',b.status,'statusVersion',b.status_version)
        order by b.name,b.id) into data from app.centers b;
    else
      select jsonb_agg(jsonb_build_object('accountId',k.id,'loginId',k.login_id,
        'role',coalesce(h.role,'app_admin'),'centerId',h.center_id,'version',h.version)
        order by k.login_id,k.id) into data
      from private.accounts k left join private.admin_memberships h on h.account_id=k.id
      left join private.app_admins p on p.account_id=k.id
      where k.kind='admin' and (target is null or k.id=target)
        and ((h.role='head' and p.account_id is null) or
             (h.account_id is null and p.account_id is not null and p.revoked_at is null));
      if target is not null and data is null then raise exception '대상 없음' using errcode='GA002'; end if;
    end if;
  elsif scope in ('coaches','history') then
    app:=exists(select 1 from private.app_admins p where p.account_id=u);
    if app then
      perform 1 from private.staff_manager(t,c);
    else
      select h.* into m from private.admin_memberships h join app.center_admins a
        on a.auth_user_id=h.account_id and a.center_id=h.center_id and a.revoked_at is null
        where h.account_id=u and h.active and h.center_id=c;
      if m.account_id is null or (m.role<>'head' and (scope<>'history' or not 'history_read'=any(m.permissions))) then
        raise exception '권한 없음' using errcode='GA004';
      end if;
    end if;
    if scope='coaches' then
      select jsonb_agg(jsonb_build_object('accountId',k.id,'loginId',k.login_id,'active',h.active,
        'permissions',h.permissions,'version',h.version) order by k.login_id,k.id) into data
      from private.admin_memberships h join private.accounts k on k.id=h.account_id
      where h.center_id=c and h.role='coach' and (target is null or k.id=target);
      if target is not null and data is null then raise exception '범위 밖' using errcode='GA004'; end if;
    else
      -- 39의 직원 처리는 모두 최고 관리자가 했다(V19 발급 권한). 앱 관리자 행에는 역할만 준다.
      select jsonb_agg(jsonb_build_object('occurredAt',e.occurred_at,'operation',e.operation)
        || case e.actor_kind when 'admin' then jsonb_build_object('actorRole','head','actorLoginId',k.login_id)
             else jsonb_build_object('actorRole','app_admin') end
        || case when app or m.role='head' then jsonb_build_object('accountId',e.target_id) else '{}'::jsonb end
        order by e.occurred_at desc,e.id desc) into data
      from private.staff_events e join private.accounts k on k.id=e.actor_account_id where e.center_id=c;
    end if;
  else raise exception '미등록 조회' using errcode='GA002';
  end if;
  if target is not null then return data->0; end if;
  return coalesce(data,'[]'::jsonb);
end $$;

-- V23 정의에 직원(최고 관리자)의 새 변경만 막는 검사를 더한다. 기존 결과를 돌려준 뒤에 본다.
create or replace function private.staff_command(t timestamptz,op text,c uuid,r uuid,args jsonb,h text,
    out account_id uuid,out issued boolean)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  start_req record; q record; stored private.admin_memberships; saved private.admin_memberships;
  must_change boolean; action text; before_value jsonb; after_value jsonb;
  needs_hash boolean:=op in ('issue_head','reset_head','issue_coach','reset_coach','reactivate_coach');
begin
  select * into start_req from private.staff_request(t,op,c,r,args,false);
  if (h is not null)<>needs_hash or h='' then raise exception '발급값 오류' using errcode='GA002'; end if;
  perform private.lock_request_key(start_req.kind,start_req.actor,op,r);
  perform private.lock_account(least(start_req.issuer,start_req.target));
  if start_req.target is not null then
    perform private.lock_account(greatest(start_req.issuer,start_req.target));
  end if;
  perform private.admin_actor(t,false);
  perform 1 from app.centers b where b.id=start_req.center for no key update;
  if not found then raise exception '센터 접근 불가' using errcode='GA004'; end if;
  select * into q from private.staff_request(t,op,c,r,args,false);
  if q.actor<>start_req.actor then raise exception '주체 변경' using errcode='GA004'; end if;
  if q.previous is not null then
    account_id:=q.previous;
    issued:=false;
    return;
  end if;
  if q.kind='admin' and (select b.status from app.centers b where b.id=q.center) is distinct from 'active' then
    raise exception '직원 변경 불가 상태' using errcode='GA005';
  end if;
  issued:=needs_hash;
  if q.target is null then
    account_id:=private.issue_center_admin(q.center,args->>'loginId',
        case when op='issue_head' then 'head' else 'coach' end,h,t);
    if op='issue_coach' then
      update private.admin_memberships m set permissions=q.perms where m.account_id=staff_command.account_id;
    end if;
    saved.version:=1;
  else
    account_id:=q.target;
    select m.* into stored from private.admin_memberships m where m.account_id=q.target and m.version=q.ver;
    if not found or stored.active=(op='reactivate_coach') then
      raise exception '버전 또는 상태 변경' using errcode='GA005';
    end if;
    -- 앱 관리자의 재활성화는 권한 집합이 달라질 때만 권한 변경으로 보고 사유를 받는다.
    if q.kind='app_admin' and op='reactivate_coach'
        and (q.reason is null)<>(q.perms @> stored.permissions and q.perms <@ stored.permissions) then
      raise exception '권한 변경과 사유 불일치' using errcode='GA002';
    end if;
    select k.temporary_hash is not null into strict must_change from private.accounts k where k.id=q.target;
    if op<>'replace_coach_permissions' then
      action:=case op when 'deactivate_coach' then 'deactivate' when 'reactivate_coach' then 'reactivate' else 'reset' end;
      perform private.reset_center_admin(q.center,q.target,action,h,t);
    end if;
    update private.admin_memberships m set permissions=coalesce(q.perms,m.permissions),version=m.version+1
      where m.account_id=q.target and m.version=q.ver returning m.* into saved;
    if not found then raise exception '버전 변경' using errcode='GA005'; end if;
    if q.reason is not null then
      before_value:=jsonb_build_object('version',stored.version) || case
        when op in ('reset_head','reset_coach') then jsonb_build_object('password_change_required',must_change)
        when op='deactivate_coach' then jsonb_build_object('active',stored.active)
        else jsonb_build_object('permissions',stored.permissions) end;
      select k.temporary_hash is not null into strict must_change from private.accounts k where k.id=q.target;
      after_value:=jsonb_build_object('version',saved.version) || case
        when op in ('reset_head','reset_coach') then jsonb_build_object('password_change_required',must_change)
        when op='deactivate_coach' then jsonb_build_object('active',saved.active)
        else jsonb_build_object('permissions',saved.permissions) end;
    end if;
  end if;
  insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
    values(q.kind,q.actor,op,r,q.digest,'OK',account_id);
  insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,version,
      reason,before_value,after_value)
    values(t,q.center,q.issuer,q.kind,q.actor,op,account_id,saved.version,q.reason,before_value,after_value);
end $$;

-- Y3. 반환 열이 늘어 새로 만들고 실행 권한을 다시 준다.
drop function private.admin_centers(timestamptz);
create function private.admin_centers(t timestamptz)
  returns table(center_id uuid,center_name text,admin_id uuid,role text,permissions text[],version integer,
    center_status text,status_version integer)
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t);
begin
  return query select c.id,c.name,a.id,m.role,
    case when m.role='head' then private.staff_permissions() else m.permissions end,m.version,c.status,c.status_version
    from private.admin_memberships m
    join app.center_admins a on a.center_id=m.center_id and a.auth_user_id=m.account_id and a.revoked_at is null
    join app.centers c on c.id=m.center_id
    where m.account_id=u and m.active and not exists(select 1 from private.app_admins p where p.account_id=u);
end $$;
revoke all on function private.admin_centers(timestamptz) from public;
grant execute on function private.admin_centers(timestamptz) to gym_app;
reset role;

-- 7. 회원 조회. 05·09에 기능별 가능 여부를 더한다. 끊기·신청 취소·거절 카드 삭제는 센터 상태와 무관하다.
set role gym_member_read;
create or replace function private.search_centers(p_now timestamptz, p_query text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_q text;
  v_data jsonb;
begin
  select * into a from private.check_actor(p_now, 'member', null);
  v_q := pg_catalog.lower(pg_catalog.btrim(p_query));
  if v_q = '' then
    v_q := null;
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'center_id', c.id, 'can_request_join', c.status = 'active'
             and not exists (select 1 from app.center_members m
                              where m.center_id = c.id and m.member_id = a.member_id and m.status = 'active')
             and not exists (select 1 from app.join_requests j
                              where j.center_id = c.id and j.member_id = a.member_id and j.status = 'pending'),
           'name', c.name, 'address', c.address, 'phone', c.phone,
           'opening_hours', c.opening_hours, 'description', c.description,
           'status', case
             when exists (select 1 from app.center_members m
                           where m.center_id = c.id and m.member_id = a.member_id and m.status = 'active') then 'active'
             when exists (select 1 from app.join_requests j
                           where j.center_id = c.id and j.member_id = a.member_id and j.status = 'pending') then 'pending'
             when exists (select 1 from app.join_requests j
                           where j.center_id = c.id and j.member_id = a.member_id and j.status = 'rejected'
                             and j.rejection_card_ended_at is null) then 'rejected'
             else 'none' end)
         order by c.name collate "C", c.id), '[]'::jsonb)
    into v_data
    from app.centers c
   where (v_q is null or pg_catalog.strpos(pg_catalog.lower(c.name), v_q) > 0)
     and private.head_issued(c.id);
  return v_data;
end $$;

create or replace function private.list_my_centers(p_now timestamptz) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'member', null);
  select pg_catalog.jsonb_build_object(
           'active', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'center_id', c.id, 'name', c.name, 'address', c.address, 'phone', c.phone,
                      'opening_hours', c.opening_hours, 'description', c.description,
                      'can_browse_classes', c.status = 'active', 'can_read_announcements', c.status = 'active',
                      'can_book', c.status = 'active', 'can_manage_holds', c.status = 'active', 'can_disconnect', true,
                      'has_unread', exists (
                        select 1 from app.notifications n
                         where n.member_id = a.member_id and n.center_id = m.center_id and n.read_at is null
                           and n.created_at > p_now - interval '30 days'
                           and n.kind not in ('registration', 'disconnected')))
                    order by m.sort_order, m.center_id)
               from app.center_members m join app.centers c on c.id = m.center_id
              where m.member_id = a.member_id and m.status = 'active'), '[]'::jsonb),
           'requests', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'join_request_id', j.id, 'center_id', j.center_id, 'name', c.name, 'status', j.status,
                      'can_cancel_request', j.status = 'pending', 'can_delete_request', j.status = 'rejected',
                      'can_request_again', c.status = 'active' and private.head_issued(c.id))
                    order by j.created_at desc, j.id)
               from app.join_requests j join app.centers c on c.id = j.center_id
              where j.member_id = a.member_id
                and (j.status = 'pending' or (j.status = 'rejected' and j.rejection_card_ended_at is null))), '[]'::jsonb),
           'global_unread', exists (
             select 1 from app.notifications n
              where n.member_id = a.member_id and n.read_at is null and n.created_at > p_now - interval '30 days'
                and n.kind in ('registration', 'disconnected')),
           'today', pg_catalog.to_char((p_now at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'))
    into v;
  return v;
end $$;
reset role;

set role gym_booking_read;
create function private.member_center_active(p_center_id uuid) returns boolean
  language plpgsql stable security invoker set search_path='' as $$
declare v text;
begin
  select c.status into v from app.centers c where c.id=p_center_id;
  if v is null then raise exception 'member_center_active: 센터 상태를 읽지 못함'; end if;
  return v='active';
end $$;
revoke all on function private.member_center_active(uuid) from public;

-- 7-1. 13은 정지 중이면 닫는다. 14는 본인의 확정(지난 것 포함)·유효 대기가 있는 회차만 연다.
create or replace function private.list_classes(p_now timestamptz, p_center_id uuid, p_day date) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  if p_day is null or p_day not between date '0001-01-01' and date '9999-12-30' then
    raise exception 'list_classes: 날짜' using errcode = 'GA002';
  end if;
  if not private.member_center_active(p_center_id) then
    raise exception 'list_classes: 지금 열 수 없음' using errcode = 'GA005';
  end if;
  select coalesce(pg_catalog.jsonb_agg(private.class_card(p_now, a.center_member_id, x.id) order by x.starts_at, x.id),
                  '[]'::jsonb) into v
    from app.classes x
   where x.center_id = p_center_id and x.is_visible
     and x.starts_at >= (p_day::timestamp at time zone 'Asia/Seoul')
     and x.starts_at < ((p_day + 1)::timestamp at time zone 'Asia/Seoul');
  return v;
end $$;

create or replace function private.get_class_options(p_now timestamptz, p_class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_center uuid;
  v_open boolean;
  l record;
  card jsonb;
  v_status text;
  v_selected uuid;
  v_used text;
  v_waiting_pass jsonb;
  v_block text;
  p record;
begin
  perform 1 from private.check_actor(p_now, 'member', null);
  if p_class_id is null then
    raise exception 'get_class_options: L 없음' using errcode = 'GA002';
  end if;
  select x.center_id into v_center from app.classes x where x.id = p_class_id and x.is_visible;
  if v_center is null then
    raise exception 'get_class_options: 대상 없음' using errcode = 'GA004';
  end if;
  select * into a from private.check_actor(p_now, 'registered', v_center);
  select x.booking_closes_at, x.cancel_closes_at into l from app.classes x where x.id = p_class_id;
  card := private.class_card(p_now, a.center_member_id, p_class_id);
  v_status := card #>> '{mine,status}';
  v_open := private.member_center_active(v_center);
  if v_status is null and not v_open then
    raise exception 'get_class_options: 지금 열 수 없음' using errcode = 'GA005';
  end if;
  if v_status is null then
    select (e ->> 'pass_id')::uuid into v_selected
      from pg_catalog.jsonb_array_elements(card -> 'choices') with ordinality c(e, i)
     where (e ->> 'eligible')::boolean order by i limit 1;
  else
    select s.id, s.name, s.kind, s.remaining_uses, s.cancel_limit, s.cancels_left into p
      from app.bookings b join app.passes s on s.id = b.pass_id where b.id = (card #>> '{mine,booking_id}')::uuid;
    v_selected := p.id;
    v_used := p.name;
    if p.id is null and v_status = 'confirmed' then
      -- 회수권은 이 소유자가 읽지 못한다(미회수 14 만). 지난 확정이면 이름만 전용 R 로 읽는다(06 14~16 행).
      v_used := private.past_pass_name(p_now, (card #>> '{mine,booking_id}')::uuid);
    end if;
    if v_status = 'waiting' and p.id is not null then
      v_waiting_pass := pg_catalog.jsonb_build_object('kind', p.kind, 'remaining_uses', p.remaining_uses,
        'cancel_limit', p.cancel_limit, 'cancels_left', p.cancels_left,
        'after_booking', case when p.remaining_uses > 0 then p.remaining_uses - 1 end);
    elsif v_status = 'confirmed' then
      v_block := case when p_now >= l.cancel_closes_at then 'CANCEL_CLOSED'
                      when p.cancels_left = 0 then 'CANCEL_LIMIT_EXCEEDED' end;
    end if;
  end if;
  return card || pg_catalog.jsonb_build_object(
    'as_of', private.utc_text(p_now), 'booking_closed', p_now >= l.booking_closes_at,
    'cancel_closed', p_now >= l.cancel_closes_at, 'selected_pass_id', v_selected, 'used_pass_name', v_used,
    'waiting_pass', v_waiting_pass, 'cancel_block', v_block, 'can_rebook', v_open and p_now < l.booking_closes_at,
    'can_cancel_booking', v_status is not distinct from 'confirmed' and v_block is null,
    'can_cancel_wait', v_status is not distinct from 'waiting',
    'can_auto_confirm', v_open and v_status is not distinct from 'waiting' and card ->> 'cancelled_at' is null);
end $$;

-- 7-2. 11. 끊은 뒤 지금 다시 신청할 수 있는지를 함께 알린다.
create or replace function private.preview_disconnect(p_now timestamptz, p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  with s as (
    select b.id, b.status, x.id as class_id, x.title, x.starts_at, x.ends_at, x.cancel_closes_at, p.kind as pass_kind,
           pg_catalog.jsonb_build_object('booking_id', b.id, 'class_id', x.id, 'title', x.title,
                                         'starts_at', private.utc_text(x.starts_at), 'ends_at', private.utc_text(x.ends_at),
                                         'status', b.status) as slot,
           case when b.status = 'confirmed' and p_now < x.cancel_closes_at then 'cancel'
                when b.status = 'waiting' and p_now < x.cancel_closes_at then 'end_wait'
                when b.status = 'confirmed' and p_now < x.starts_at then 'keep' end as bucket
      from app.bookings b
      join app.classes x on x.id = b.class_id
      left join app.passes p on p.id = b.pass_id
     where b.center_member_id = a.center_member_id and b.status in ('confirmed', 'waiting'))
  select pg_catalog.jsonb_build_object(
           'cancel', coalesce(pg_catalog.jsonb_agg(s.slot order by s.starts_at, s.class_id)
                                filter (where s.bucket = 'cancel'), '[]'::jsonb),
           'end_wait', coalesce(pg_catalog.jsonb_agg(s.slot order by s.starts_at, s.class_id)
                                  filter (where s.bucket = 'end_wait'), '[]'::jsonb),
           'keep', coalesce(pg_catalog.jsonb_agg(s.slot order by s.starts_at, s.class_id)
                              filter (where s.bucket = 'keep'), '[]'::jsonb),
           'cancel_count', pg_catalog.count(*) filter (where s.bucket = 'cancel'),
           'wait_count', pg_catalog.count(*) filter (where s.bucket = 'end_wait'),
           'keep_count', pg_catalog.count(*) filter (where s.bucket = 'keep'),
           'can_request_again', private.member_center_active(p_center_id) and private.head_issued(p_center_id),
           'refund_uses', pg_catalog.count(*) filter (where s.bucket = 'cancel' and s.pass_kind = 'count'))
    into v
    from s;
  return v;
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_center_provision, gym_member_read, gym_booking_read, gym_command_exec;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_center_provision, gym_member_read, gym_booking_read, gym_command_exec
    to %I with inherit false, set false', current_user);
end $$;
