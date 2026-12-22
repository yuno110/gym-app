-- V20. U36~38·42~44. 센터 업무별 자격과 51 대조. 37·38·39의 쓰기/열람 경계는 V19 유지.
-- 명단의 개인정보는 이름만 필요하다. 회원 전체 프로필을 읽는 X5 소유자와 분리한다.
do $$
declare a record;
begin
  select * into a from pg_catalog.pg_roles where rolname='gym_roster_read';
  if not found then
    create role gym_roster_read nologin noinherit nobypassrls;
  elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
    raise exception 'gym_roster_read 역할 속성 불일치';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_actor_check, gym_admin_read, gym_link_read, gym_roster_read,
    gym_result_read, gym_command_accept, gym_command_exec to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant usage on schema app, private to gym_roster_read;
grant create on schema private to gym_auth, gym_admin_read, gym_link_read, gym_roster_read,
    gym_result_read, gym_command_accept, gym_command_exec;
grant create on schema core to gym_command_exec;
grant execute on function private.utc_text(timestamptz) to gym_roster_read;

-- 현재 확정 B의 실제 부모와 경고 필요 여부를 함께 대조한다. 표시용 비교값 자체는 권한이 아니다.
create function private.cancel_comparison(c uuid,b uuid,m uuid,l uuid,p uuid,warning boolean) returns text
  language sql immutable strict security invoker set search_path='' as $$
  select encode(sha256(convert_to(jsonb_build_array(c,b,m,l,p,warning)::text,'UTF8')),'hex')
$$;
revoke all on function private.cancel_comparison(uuid,uuid,uuid,uuid,uuid,boolean) from public;
grant execute on function private.cancel_comparison(uuid,uuid,uuid,uuid,uuid,boolean)
  to gym_roster_read, gym_command_exec;

-- 기존 최고 관리자 51은 V10 원문 그대로 정규화한다. 새 51의 두 키는 함께 보내고 해시에도 둘 다 포함한다.
create function private.business_arguments(op text,args jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
begin
  if op='admin_cancel_booking' and args ?| array['cancel_review','warning_confirmed'] then
    if jsonb_typeof(args->'cancel_review') is distinct from 'string'
       or (args->>'cancel_review') collate "C" !~ '^[a-f0-9]{64}$'
       or jsonb_typeof(args->'warning_confirmed') is distinct from 'boolean' then
      raise exception '취소 대조값과 경고 확인값 필요' using errcode='GA002';
    end if;
    return private.command_arguments(op,args - 'cancel_review' - 'warning_confirmed')
        || jsonb_build_object('cancel_review',args->'cancel_review','warning_confirmed',args->'warning_confirmed');
  end if;
  return private.command_arguments(op,args);
end $$;
revoke all on function private.business_arguments(text,jsonb) from public;
grant execute on function private.business_arguments(text,jsonb) to gym_command_accept, gym_result_read;
reset role;

-- check_actor의 기존 admin 분기와 staff_request의 admin_head는 최고 관리자 전용으로 유지한다.
-- 읽기·접수·재검사·X8 및 RLS에서 같은 허용 목록을 사용한다. 미구현 동작은 항상 닫혀 있다.
set role gym_auth;
create function private.business_access(t timestamptz,c uuid,op text) returns uuid
  language sql stable security definer set search_path='' as $$
  select a.id
    from private.request_actor() r
    join private.auth_sessions s on s.account_id=r.user_id and s.id=r.session_id
    join private.admin_memberships m on m.account_id=r.user_id and m.center_id=c and m.active
    join app.center_admins a on a.auth_user_id=m.account_id and a.center_id=c and a.revoked_at is null
   where not s.initial_only and private.admin_live(s,t)
     and not exists(select 1 from private.app_admins p where p.account_id=r.user_id)
     and case
       when op in ('list_join_requests','list_link_candidates','get_approved_link','approve_join','reject_join')
         then m.role='head' or 'application_manage'=any(m.permissions)
       when op='get_center_member' then m.role='head' or 'member_read'=any(m.permissions)
       when op='get_member_passes' then m.role='head' or 'pass_read'=any(m.permissions)
       when op='get_class_roster' then m.role='head' or 'roster_read'=any(m.permissions)
       when op in ('create_class_type','create_class') then m.role='head' or 'class_manage'=any(m.permissions)
       when op in ('issue_pass','revoke_pass') then m.role='head' or 'pass_manage'=any(m.permissions)
       when op='admin_cancel_booking' then m.role='head' or 'booking_manage'=any(m.permissions)
       when op in ('admin_disconnect','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_wait')
         then m.role='head'
       else false end
$$;
create function private.business_actor(t timestamptz,c uuid,op text,args jsonb,
    out account_id uuid,out session_id uuid,out admin_id uuid,out permissions text[])
  language plpgsql stable security definer set search_path='' as $$
declare is_head boolean;
begin
  account_id:=private.staff_actor(t);
  if c is null then raise exception '센터 누락' using errcode='GA002'; end if;
  admin_id:=private.business_access(t,c,op);
  if admin_id is null then raise exception '센터 또는 업무 권한 없음' using errcode='GA004'; end if;
  select r.session_id,m.role='head',case when m.role='head' then private.staff_permissions() else m.permissions end
    into strict session_id,is_head,permissions
    from private.request_actor() r join private.admin_memberships m on m.account_id=r.user_id and m.center_id=c;
  if not is_head and op='admin_cancel_booking'
      and (args ?& array['cancel_review','warning_confirmed']) is not true then
    raise exception '코치는 대조 후 취소 가능' using errcode='GA002';
  end if;
end $$;
revoke all on function private.business_access(timestamptz,uuid,text),
    private.business_actor(timestamptz,uuid,text,jsonb) from public;
grant execute on function private.business_access(timestamptz,uuid,text)
  to gym_admin_read, gym_link_read, gym_roster_read, gym_result_read;
grant execute on function private.business_actor(timestamptz,uuid,text,jsonb)
  to gym_admin_read, gym_link_read, gym_roster_read, gym_result_read, gym_command_accept, gym_command_exec;
revoke execute on function private.admin_head(timestamptz,uuid) from gym_admin_read, gym_link_read, gym_result_read;
reset role;
set role gym_actor_check;
revoke execute on function private.check_actor(timestamptz,text,uuid) from gym_admin_read, gym_link_read;
reset role;

set role gym_deploy;
-- V4·V9의 본인 04와 센터 한정 RLS에 역할별 조건을 겹친다. 앱 관리자·미분류·제한 세션은 항상 제외.
drop policy admin_reads_head_only on app.center_admins;
create policy admin_reads_member on app.center_admins as restrictive for select to gym_admin_read
  using (revoked_at is null and private.business_access(statement_timestamp(),center_id,'get_center_member') is not null);
create policy admin_reads_application on app.center_admins as restrictive for select to gym_link_read
  using (revoked_at is null and private.business_access(statement_timestamp(),center_id,'list_link_candidates') is not null);
create policy admin_reads_pending on app.join_requests as restrictive for select to gym_admin_read
  using (private.business_access(statement_timestamp(),center_id,'list_join_requests') is not null);
create policy admin_reads_consent on app.center_consents as restrictive for select to gym_admin_read
  using (private.business_access(statement_timestamp(),center_id,'list_join_requests') is not null);
create policy admin_reads_pass on app.passes as restrictive for select to gym_admin_read
  using (private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
create policy admin_reads_pass on app.pass_class_types as restrictive for select to gym_admin_read
  using (private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
create policy admin_reads_pass on app.pass_holds as restrictive for select to gym_admin_read
  using (private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
create policy admin_reads_pass on app.pass_ledger as restrictive for select to gym_admin_read
  using (private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
revoke select(wait_no) on app.bookings from gym_admin_read;
revoke select(class_type_id,cancel_closes_at) on app.classes from gym_admin_read;

-- X8의 관리자 행은 현재 A와 정확한 동작으로 한정한다. 직원 변경의 X8은 계속 gym_auth 별도 경로다.
-- 04는 기존 본인 정책과 아래 제한 정책을 모두 통과한다.
grant select(center_id) on app.center_admins to gym_result_read;
create policy admin_reads_results on app.center_admins as restrictive for select to gym_result_read
  using (revoked_at is null and (private.business_access(statement_timestamp(),center_id,'get_center_member')=id
    or private.business_access(statement_timestamp(),center_id,'create_class')=id));
alter policy command_results_result_read_select on app.command_results using (
  (actor_kind='member' and actor_id in (select m.id from app.members m))
  or (actor_kind='admin' and exists(select 1 from app.center_admins a where a.id=command_results.actor_id
    and private.business_access(statement_timestamp(),a.center_id,command_results.operation)=a.id)));

-- 06 신청을 삭제할 때 다른 종류의 동일 UUID 참조(특히 39의 대상 U)를 건드리지 않는다.
alter policy command_results_exec_clear_ref on app.command_results
  using (operation in ('request_join','reject_join') and result_ref in (select j.id from app.join_requests j))
  with check (result_ref is null);
alter policy command_results_exec_select on app.command_results using (
  (actor_kind,actor_id,operation,request_id) in
    (select q.actor_kind,q.actor_id,q.operation,q.request_id from private.pending_commands q)
  or (operation in ('request_join','reject_join') and result_ref in (select j.id from app.join_requests j))
  or (operation='request_join' and result_ref is null and actor_kind='member'
      and actor_id in (select q.actor_id from private.pending_commands q where q.actor_kind='member'))
  or (operation='reject_join' and result_ref is null));

-- X6는 해당 센터의 명단에서만 이름을 대조한다. 대리 취소용 14의 판정 열은 51 권한이 있을 때만 읽는다.
grant select(id,center_id,class_type_id,starts_at,ends_at,cancel_closes_at) on app.classes to gym_roster_read;
grant select(id,center_id,center_member_id,class_id,pass_id,status,wait_no,attendance) on app.bookings to gym_roster_read;
grant select(id,center_id,member_id,status) on app.center_members to gym_roster_read;
grant select(id,name) on app.members to gym_roster_read;
grant select(center_id,center_member_id,snapshot_no,name) on app.member_snapshots to gym_roster_read;
grant select(id,center_id,center_member_id,ends_on,revoked_at) on app.passes to gym_roster_read;
create policy roster_classes on app.classes for select to gym_roster_read using (
  private.business_access(statement_timestamp(),center_id,'get_class_roster') is not null
  or private.business_access(statement_timestamp(),center_id,'admin_cancel_booking') is not null);
create policy roster_bookings on app.bookings for select to gym_roster_read using (
  (status in ('confirmed','waiting') and private.business_access(statement_timestamp(),center_id,'get_class_roster') is not null)
  or (status='confirmed' and private.business_access(statement_timestamp(),center_id,'admin_cancel_booking') is not null));
create policy roster_members on app.center_members for select to gym_roster_read using (
  private.business_access(statement_timestamp(),center_id,'get_class_roster') is not null
  and id in (select b.center_member_id from app.bookings b));
create policy roster_names on app.members for select to gym_roster_read using (
  id in (select m.member_id from app.center_members m where m.status='active'));
create policy roster_snapshots on app.member_snapshots for select to gym_roster_read using (
  center_member_id in (select m.id from app.center_members m where m.status<>'active'));
create policy roster_warnings on app.passes for select to gym_roster_read using (
  private.business_access(statement_timestamp(),center_id,'admin_cancel_booking') is not null
  and id in (select b.pass_id from app.bookings b where b.status='confirmed'));
reset role;

set role gym_link_read;
create or replace function private.list_link_candidates(p_now timestamptz, p_center_id uuid, p_join_request_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform 1 from private.business_actor(p_now,p_center_id,'list_link_candidates',null);
  if p_join_request_id is null then
    raise exception 'list_link_candidates: J 없음' using errcode = 'GA002';
  end if;
  v := core.link_review(p_center_id, p_join_request_id);
  if v is null then
    raise exception 'list_link_candidates: 대기 중 신청 아님' using errcode = 'GA004';
  end if;
  return v;
end $$;

create or replace function private.get_approved_link(p_now timestamptz, p_center_id uuid, p_join_request_id uuid) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v uuid;
begin
  perform 1 from private.business_actor(p_now,p_center_id,'get_approved_link',null);
  if p_join_request_id is null then
    raise exception 'get_approved_link: J 없음' using errcode = 'GA002';
  end if;
  select l.center_member_id into v
    from app.membership_links l join app.join_requests q
      on q.id = l.request_id and q.center_id = l.center_id and q.admin_id = l.admin_id
   where q.id = p_join_request_id and q.center_id = p_center_id and q.status = 'approved';
  if v is null then
    raise exception 'get_approved_link: 승인 이력 없음' using errcode = 'GA004';
  end if;
  return v;
end $$;
reset role;

set role gym_admin_read;
create or replace function private.list_join_requests(p_now timestamptz, p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform 1 from private.business_actor(p_now,p_center_id,'list_join_requests',null);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'join_request_id', j.id, 'requested_at', private.utc_text(j.created_at),
           'consented', exists (select 1 from app.center_consents k
                                 where k.center_id = p_center_id and k.request_id = j.id and k.subject_id = j.member_id),
           'name', m.name, 'birth_date', pg_catalog.to_char(m.birth_date, 'YYYY-MM-DD'), 'gender', m.gender, 'phone', m.phone,
           'profile_version', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_object(
               'center_id', p_center_id, 'join_request_id', j.id, 'name', m.name,
               'birth_date', pg_catalog.to_char(m.birth_date, 'YYYY-MM-DD'), 'gender', m.gender, 'phone', m.phone)::text,
             'UTF8')), 'hex'))
         order by j.created_at, j.id), '[]'::jsonb)
    into v
    from app.join_requests j join app.members m on m.id = j.member_id
   where j.center_id = p_center_id and j.status = 'pending';
  return v;
end $$;
drop function private.get_class_roster(timestamptz,uuid,uuid);
reset role;

set role gym_roster_read;
alter default privileges revoke execute on functions from public;
-- X5에서 수강권 조회 권한 없이도 필요한 경고만 구한다. X6에는 비교값만 옮긴다.
create function private.booking_review(t timestamptz,c uuid,b uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare r record;
begin
  if private.business_access(t,c,'admin_cancel_booking') is null then
    raise exception '예약 관리 권한 필요' using errcode='GA004';
  end if;
  select x.center_member_id,x.class_id,x.pass_id,t >= l.ends_at as note_required,
         (p.revoked_at is not null or p.ends_on < (t at time zone 'Asia/Seoul')::date) as warning
    into strict r
    from app.bookings x join app.classes l on l.id=x.class_id and l.center_id=x.center_id
    join app.passes p on p.id=x.pass_id and p.center_id=x.center_id and p.center_member_id=x.center_member_id
   where x.id=b and x.center_id=c and x.status='confirmed';
  return jsonb_build_object(
    'cancel_review',private.cancel_comparison(c,b,r.center_member_id,r.class_id,r.pass_id,r.warning),
    'warning_required',r.warning,'note_required',r.note_required);
end $$;
revoke all on function private.booking_review(timestamptz,uuid,uuid) from public;
grant execute on function private.booking_review(timestamptz,uuid,uuid) to gym_admin_read;

create function private.get_class_roster(p_now timestamptz,p_center_id uuid,p_class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  l record;
  rights text[];
  confirmed jsonb;
  waiting jsonb;
begin
  select a.permissions into rights from private.business_actor(p_now,p_center_id,'get_class_roster',null) a;
  if p_class_id is null then raise exception '회차 누락' using errcode='GA002'; end if;
  select x.id,x.class_type_id,x.starts_at,x.ends_at,x.cancel_closes_at into l
    from app.classes x where x.id=p_class_id and x.center_id=p_center_id;
  if not found then raise exception '대상 회차 없음' using errcode='GA004'; end if;
  with roster as (
    select b.id,b.status,b.wait_no,jsonb_build_object(
      'booking_id',b.id,'center_member_id',m.id,'status',b.status,'wait_no',b.wait_no::text,'attendance',b.attendance,
      'name',case m.status
        when 'active' then (select u.name from app.members u where u.id=m.member_id)
        when 'withdrawn' then '탈퇴 회원'
        else (select s.name from app.member_snapshots s where s.center_id=m.center_id and s.center_member_id=m.id
               order by s.snapshot_no desc limit 1) end)
      || case when b.status='confirmed' and 'booking_manage'=any(rights)
              then jsonb_build_object('cancel_review',private.booking_review(p_now,p_center_id,b.id)->'cancel_review')
              else '{}'::jsonb end as entry
      from app.bookings b join app.center_members m on m.center_id=b.center_id and m.id=b.center_member_id
     where b.center_id=p_center_id and b.class_id=l.id
       and (b.status='confirmed' or (b.status='waiting' and p_now<l.cancel_closes_at))
  )
  select coalesce(jsonb_agg(entry order by id) filter(where status='confirmed'),'[]'::jsonb),
         coalesce(jsonb_agg(entry order by wait_no) filter(where status='waiting'),'[]'::jsonb)
    into confirmed,waiting from roster;
  return jsonb_build_object('class_id',l.id,'class_type_id',l.class_type_id,'starts_at',private.utc_text(l.starts_at),
    'ends_at',private.utc_text(l.ends_at),'confirmed',confirmed,'waiting',waiting);
end $$;
revoke all on function private.get_class_roster(timestamptz,uuid,uuid) from public;
grant execute on function private.get_class_roster(timestamptz,uuid,uuid) to gym_app;
reset role;

set role gym_admin_read;
create or replace function private.get_center_member(p_now timestamptz, p_center_id uuid, p_center_member_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  m record;
  pr record;
  rights text[];
  v_passes jsonb;
  v_bookings jsonb;
begin
  select a.permissions into rights from private.business_actor(p_now,p_center_id,'get_center_member',null) a;
  if p_center_member_id is null then
    raise exception 'get_center_member: M 없음' using errcode = 'GA002';
  end if;
  select cm.id, cm.member_id, cm.status into m
    from app.center_members cm where cm.id = p_center_member_id and cm.center_id = p_center_id;
  if m.id is null then
    raise exception 'get_center_member: 대상 없음' using errcode = 'GA004';
  end if;
  if m.status = 'active' then
    select x.name, x.birth_date, x.gender, x.phone into pr from app.members x where x.id = m.member_id;
  else
    select s.name, s.birth_date, s.gender, s.phone into pr
      from app.member_snapshots s
     where s.center_id = p_center_id and s.center_member_id = m.id
     order by s.snapshot_no desc limit 1;
  end if;
  if not found then
    raise exception 'get_center_member: 프로필 원본 없음(불변식)' using errcode = '22023';
  end if;
  if 'pass_read'=any(rights) then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'pass_id', p.id, 'name', p.name, 'kind', p.kind, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
             'total_uses', p.total_uses, 'remaining_uses', p.remaining_uses, 'cancel_limit', p.cancel_limit,
             'cancels_left', p.cancels_left, 'hold_days_limit', p.hold_days_limit, 'hold_days_left', p.hold_days_left,
             'hold_count_limit', p.hold_count_limit, 'holds_left', p.holds_left,
             'class_type_ids', (select coalesce(pg_catalog.jsonb_agg(t.class_type_id order by t.class_type_id), '[]'::jsonb)
                                  from app.pass_class_types t where t.pass_id = p.id),
             'holds', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'hold_id', s.id, 'starts_on', s.starts_on, 'requested_end', s.requested_end,
                         'effective_end', s.effective_end, 'status', case
                           when s.cancelled_at is not null then 'cancelled'
                           when s.ended_early_at is not null then 'ended_early'
                           when d < s.starts_on then 'scheduled' when d <= s.effective_end then 'ongoing'
                           else 'ended' end) order by s.starts_on, s.id), '[]'::jsonb)
                         from app.pass_holds s where s.pass_id = p.id),
             'revoked_at', private.utc_text(p.revoked_at), 'history', private.pass_entries(p.id))
             order by p.id), '[]'::jsonb)
      into v_passes
      from app.passes p where p.center_id = p_center_id and p.center_member_id = m.id;
  end if;
  select coalesce(jsonb_agg(
      jsonb_build_object('title',x.title,'starts_at',private.utc_text(x.starts_at),'ends_at',private.utc_text(x.ends_at),
                         'status',b.status,'attendance',b.attendance)
      || case when 'schedule_read'=any(rights) then jsonb_build_object('class_id',x.id) else '{}'::jsonb end
      || case when 'pass_read'=any(rights) then jsonb_build_object('pass_id',b.pass_id) else '{}'::jsonb end
      || case when 'booking_manage'=any(rights) then jsonb_build_object('booking_id',b.id) else '{}'::jsonb end
      || case when 'booking_manage'=any(rights) and b.status='confirmed'
              then private.booking_review(p_now,p_center_id,b.id) else '{}'::jsonb end
      order by x.starts_at,b.id),'[]'::jsonb) into v_bookings
    from app.bookings b join app.classes x on x.id=b.class_id and x.center_id=b.center_id
   where b.center_id=p_center_id and b.center_member_id=m.id;
  return pg_catalog.jsonb_build_object(
    'center_member_id', m.id, 'today', pg_catalog.to_char(d, 'YYYY-MM-DD'), 'status', m.status,
    'name', pr.name, 'birth_date', pg_catalog.to_char(pr.birth_date, 'YYYY-MM-DD'), 'gender', pr.gender,
    'phone', pr.phone, 'bookings', v_bookings)
    || case when v_passes is null then '{}'::jsonb else jsonb_build_object('passes',v_passes) end;
end $$;
reset role;

-- V10 접수와 V15 결과 조회의 회원 경로 및 해시는 유지한다.
set role gym_command_accept;
create or replace function private.accept_command(p_now timestamptz, p_operation text, p_request_id uuid,
                                                  p_center_id uuid, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_args jsonb;
  v_center uuid := p_center_id;
  v_q uuid := pg_catalog.gen_random_uuid();
begin
  v_kind := case when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member'
                 when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'create_hold',
                                      'cancel_hold', 'end_hold') then 'registered'
                 when p_operation = 'disconnect_center' then 'registered_center'
                 when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass',
                                      'admin_disconnect', 'revoke_pass', 'change_pass_end', 'adjust_uses',
                                      'admin_cancel_hold', 'admin_book', 'admin_cancel_booking', 'admin_cancel_wait')
                   then 'admin' end;
  if v_kind is null or p_now is null then
    raise exception 'accept_command: 동작 오류' using errcode = 'GA002';
  end if;
  if v_kind = 'registered' then
    perform 1 from private.check_actor(p_now, 'member', null);
    if p_request_id is null or p_center_id is not null then
      raise exception 'accept_command: R 누락 또는 C 지정' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
    v_center := private.command_center(p_operation, v_args);
    if v_center is null then
      raise exception 'accept_command: 대상 없음' using errcode = 'GA004';
    end if;
    select * into a from private.check_actor(p_now, 'registered', v_center);
    v_kind := 'member';
  elsif v_kind = 'registered_center' then
    select * into a from private.check_actor(p_now, 'registered', p_center_id);
    if p_request_id is null then
      raise exception 'accept_command: R 누락' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
    v_kind := 'member';
  elsif v_kind='admin' then
    select u.*,null::uuid as member_id into a from private.business_actor(p_now,p_center_id,p_operation,p_arguments) u;
    if p_request_id is null then raise exception '요청 키 누락' using errcode='GA002'; end if;
    v_args:=private.business_arguments(p_operation,p_arguments);
  else
    select * into a from private.check_actor(p_now, v_kind, p_center_id);
    if p_request_id is null or p_center_id is null then
      raise exception 'accept_command: R·C 누락' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
  end if;
  insert into private.pending_commands (id, received_at, center_id, actor_kind, actor_id, auth_user_id, session_id,
                                        operation, request_id, arguments)
  values (v_q, p_now, v_center, v_kind, coalesce(a.member_id, a.admin_id), a.account_id, a.session_id,
          p_operation, p_request_id, v_args);
  return v_q;
end $$;
reset role;

set role gym_command_exec;
create or replace function core.recheck_actor(p_now timestamptz,p_actor_kind text,p_actor_id uuid,p_center_id uuid)
  returns void language plpgsql volatile security invoker set search_path='' as $$
declare
  q record;
  a record;
begin
  if p_actor_kind='admin' then
    -- 실행 진입 및 기존 N → C 또는 C 잠금 뒤 같은 거래의 접수 동작과 원 A를 다시 확인한다.
    select x.auth_user_id,x.session_id,x.operation,x.arguments into strict q
      from private.pending_commands x
     where x.xmin=pg_current_xact_id()::xid and x.actor_kind='admin'
       and x.actor_id=p_actor_id and x.center_id=p_center_id and x.received_at=p_now;
    select * into a from private.business_actor(p_now,p_center_id,q.operation,q.arguments);
    if (a.account_id,a.session_id,a.admin_id) is distinct from (q.auth_user_id,q.session_id,p_actor_id) then
      raise exception '센터 업무 주체 변경' using errcode='GA004';
    end if;
  else
    select * into a from private.check_actor(p_now,'member',p_center_id);
    if a.member_id is distinct from p_actor_id then
      raise exception '회원 주체 변경' using errcode='GA001';
    end if;
  end if;
end $$;

create or replace function private.run_command(p_command_id uuid, p_system boolean, out result_ref uuid, out processed integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
begin
  if p_command_id is null or v_handoff is null or v_handoff <> p_command_id::text then
    raise exception 'run_command: 접수 인계 없음' using errcode = '42501';
  end if;
  perform pg_catalog.set_config('gym.command_handoff', '', true);
  select c.id, c.received_at, c.center_id, c.actor_kind, c.actor_id, c.auth_user_id, c.session_id, c.operation,
         c.request_id, c.arguments into q
    from private.pending_commands c where c.id = p_command_id;
  if q.id is null or p_system is distinct from (q.actor_kind = 'system') then
    raise exception 'run_command: 문맥 행 없음' using errcode = '42501';
  end if;
  if p_system then
    perform core.lock_center(q.center_id);
    case q.operation
      when 'expire_waits' then processed := core.expire_waits(q.center_id, q.received_at);
      when 'remind_classes' then processed := core.remind_classes(q.center_id, q.received_at);
      when 'remind_passes' then processed := core.remind_passes(q.center_id, q.received_at);
      else raise exception '센터 작업 범위 밖' using errcode = 'GA004';
    end case;
    delete from private.pending_commands c where c.id = q.id;
    if not found then raise exception '시스템 문맥 정리 실패'; end if;
    return;
  end if;
  perform core.recheck_actor(q.received_at, q.actor_kind, q.actor_id, q.center_id);
  v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', q.center_id::text) || q.arguments);
  perform private.lock_request_key(q.actor_kind, q.actor_id, q.operation, q.request_id);
  -- 동일 요청을 기다리는 동안 회수된 권한으로 이전 성공이나 충돌 여부를 읽지 않는다.
  if q.actor_kind='admin' then
    perform core.recheck_actor(q.received_at,q.actor_kind,q.actor_id,q.center_id);
  end if;
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'run_command: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    delete from private.pending_commands c where c.id = q.id;
    result_ref := v_prev.result_ref;
    return;
  end if;
  if q.operation = 'request_join' then
    v_ref := core.request_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'pending');
  elsif q.operation = 'delete_rejected_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'rejected');
  elsif q.operation = 'approve_join' then
    v_ref := core.approve_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'reject_join' then
    v_ref := core.reject_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'book_class' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, false);
  elsif q.operation = 'join_waitlist' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, true);
  elsif q.operation = 'cancel_booking' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'cancel_wait' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'create_hold' then
    v_ref := core.create_hold(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_hold' then
    v_ref := core.change_own_hold(q.center_id, q.actor_id, q.received_at, q.arguments, false);
  elsif q.operation = 'end_hold' then
    v_ref := core.change_own_hold(q.center_id, q.actor_id, q.received_at, q.arguments, true);
  elsif q.operation = 'create_class_type' then
    v_ref := core.create_class_type(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'create_class' then
    v_ref := core.create_class(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'revoke_pass' then
    v_ref := core.revoke_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'change_pass_end' then
    v_ref := core.change_pass_end(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'adjust_uses' then
    v_ref := core.adjust_uses(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_hold' then
    v_ref := core.admin_cancel_hold(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_book' then
    v_ref := core.admin_book(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_booking' then
    v_ref := core.admin_cancel(q.center_id, q.actor_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'admin_cancel_wait' then
    v_ref := core.admin_cancel(q.center_id, q.actor_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'disconnect_center' then
    v_ref := core.disconnect_center(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_disconnect' then
    v_ref := core.admin_disconnect(q.center_id, q.actor_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  result_ref := v_ref;
end $$;

create or replace function core.admin_cancel(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb,
                                  p_target text)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  b app.bookings;
  v_end timestamptz;
  warning boolean;
  v_note text := p_arguments ->> 'note';
  v_n uuid;
  p app.passes;
  v app.passes;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select * into b from app.bookings x
   where x.id = (p_arguments ->> 'booking_id')::uuid and x.center_id = p_center_id;
  if b.id is null then
    raise exception 'admin_cancel: 다른 센터 또는 없는 예약' using errcode = 'GA004';
  end if;
  if b.status <> p_target then
    raise exception 'admin_cancel: 상태 변화' using errcode = 'GA005';
  end if;
  if p_target = 'confirmed' then
    select l.ends_at into strict v_end from app.classes l where l.id = b.class_id;
    select * into strict p from app.passes x where x.id=b.pass_id and x.center_id=b.center_id
        and x.center_member_id=b.center_member_id for no key update;
    if p_arguments ? 'cancel_review' then
      warning:=p.revoked_at is not null or p.ends_on < (p_now at time zone 'Asia/Seoul')::date;
      if (p_arguments->>'warning_confirmed')::boolean is distinct from warning
         or p_arguments->>'cancel_review' is distinct from
             private.cancel_comparison(b.center_id,b.id,b.center_member_id,b.class_id,b.pass_id,warning) then
        raise exception '대상 또는 경고 재확인 필요' using errcode='GA005';
      end if;
    end if;
    if p_now >= v_end and (v_note is null or v_note ~ '^[[:space:]]*$') then
      raise exception 'admin_cancel: 종료된 수업은 사유 필수' using errcode = 'GA002';
    end if;
  end if;
  update app.bookings x set status = 'cancelled', closed_at = p_now, close_reason = 'admin_cancel'
   where x.id = b.id and x.status = b.status;
  if not found then
    raise exception 'admin_cancel: 취소 실패';
  end if;
  perform core.record_booking_event('admin', p_admin_id, b.id, 'cancel', b, v_note);
  select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
  if p_target = 'confirmed' then
    if p.kind = 'count' then
      v := p;
      v.remaining_uses := p.remaining_uses + 1;
      v.exhausted_on := null;
      perform core.apply_ledger('admin', p_admin_id, 'refund', b.id, 'admin_cancel', p, v);
      perform core.refresh_exhaustion(p.id, p_now);
    end if;
    if v_n is not null then
      perform core.notify(p_center_id, v_n, 'booking_cancelled', b.id, b.class_id, null);
    end if;
    perform core.promote_waitlist(p_center_id, b.class_id, p_now);
  elsif v_n is not null then
    perform core.notify(p_center_id, v_n, 'wait_ended', b.id, b.class_id, null);
  end if;
  return b.id;
end $$;
reset role;

set role gym_result_read;
create or replace function private.get_command_result(p_now timestamptz, p_actor_kind text, p_operation text, p_request_id uuid,
                                           p_center_id uuid, p_input jsonb) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_actor uuid;
  v_center uuid := p_center_id;
  v_args jsonb;
  v_hash bytea;
  v_prev record;
  v_given text[];
  v_ids jsonb;
  v_key text;
begin
  if p_now is null or p_request_id is null or p_operation is null or p_actor_kind is null
     or p_actor_kind not in ('member', 'admin') or p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object' then
    raise exception 'get_command_result: 입력 오류' using errcode = 'GA002';
  end if;
  v_kind := case
    when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member_center'
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'create_hold', 'cancel_hold',
                         'end_hold') then 'registered'
    when p_operation = 'disconnect_center' then 'disconnect'
    when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass',
                         'admin_disconnect', 'revoke_pass', 'change_pass_end', 'adjust_uses', 'admin_cancel_hold',
                         'admin_book', 'admin_cancel_booking', 'admin_cancel_wait') then 'admin'
    when p_operation = 'update_profile' then 'profile'
    when p_operation = 'reorder_centers' then 'reorder'
    when p_operation = 'register_device' then 'device' end;
  if v_kind is null then
    -- 03 complete_signup·34 request_withdrawal·알 수 없는 동작(07 2장 3)
    raise exception 'get_command_result: X8 대상 아닌 동작' using errcode = 'GA002';
  end if;
  if (v_kind = 'admin') <> (p_actor_kind = 'admin') then
    raise exception 'get_command_result: 주체 종류 불일치' using errcode = 'GA004';
  end if;

  if v_kind = 'admin' then
    -- 관리자 동작: 그 C 의 현재 유효 A(C 가 없으면 GA002). 키의 주체 id 는 현재 A 다.
    select * into a from private.business_actor(p_now,p_center_id,p_operation,p_input);
    v_actor := a.admin_id;
    v_args := private.business_arguments(p_operation, p_input);
    v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', p_center_id::text) || v_args);
  else
    select * into a from private.check_actor(p_now, 'member', null);
    v_actor := a.member_id;
    if v_kind in ('member_center', 'disconnect') then
      if p_center_id is null then
        raise exception 'get_command_result: C 누락' using errcode = 'GA002';
      end if;
      v_args := private.command_arguments(p_operation, p_input);
      v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', p_center_id::text) || v_args);
    elsif v_kind = 'registered' then
      -- 19~25: 원 호출처럼 C 없이 L·B·P·H 의 센터를 찾고 그 센터의 현재 active 등록을 요구한다(사용자 결정 2026-12-21).
      --   command_center 는 주체 본인 active M 의 17·14·16 만 보므로 다른 회원의 B·P·H 와 없는 대상은 모두 GA004 다.
      if p_center_id is not null then
        raise exception 'get_command_result: 19~25 는 C 를 보내지 않음' using errcode = 'GA002';
      end if;
      v_args := private.command_arguments(p_operation, p_input);
      if p_operation in ('book_class', 'join_waitlist') then
        v_center := private.visible_class_center((v_args ->> 'class_id')::uuid);
      else
        v_center := private.command_center(p_operation, v_args);
      end if;
      if v_center is null then
        raise exception 'get_command_result: 대상 없음' using errcode = 'GA004';
      end if;
      perform 1 from private.check_actor(p_now, 'registered', v_center);
      v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', v_center::text) || v_args);
    else
      if p_center_id is not null then
        raise exception 'get_command_result: 전역 동작은 C 가 null' using errcode = 'GA002';
      end if;
      select coalesce(pg_catalog.array_agg(k order by k collate "C"), array[]::text[]) into v_given
        from pg_catalog.jsonb_object_keys(p_input) k;
      if v_kind = 'profile' then
        v_hash := private.command_input_hash(private.profile_input(p_input));
      elsif v_kind = 'reorder' then
        -- 10: {center_ids: 순열 그대로}(V4 reorder_centers 와 같은 해시). NULL·중복·형식 오류는 GA002.
        if v_given <> array['center_ids'] or pg_catalog.jsonb_typeof(p_input -> 'center_ids') <> 'array'
           or exists (select 1 from pg_catalog.jsonb_array_elements(p_input -> 'center_ids') e
                       where pg_catalog.jsonb_typeof(e) <> 'string') then
          raise exception 'get_command_result: 10 입력' using errcode = 'GA002';
        end if;
        begin
          select coalesce(pg_catalog.jsonb_agg(((e #>> '{}')::uuid)::text order by o), '[]'::jsonb) into v_ids
            from pg_catalog.jsonb_array_elements(p_input -> 'center_ids') with ordinality u(e, o);
        exception when invalid_text_representation then
          raise exception 'get_command_result: 10 UUID' using errcode = 'GA002';
        end;
        if (select pg_catalog.count(*) <> pg_catalog.count(distinct x) from pg_catalog.jsonb_array_elements_text(v_ids) x)
        then
          raise exception 'get_command_result: 10 중복' using errcode = 'GA002';
        end if;
        v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_ids', v_ids));
      else
        -- 32: {token,platform,reset} || {session_id: 검증한 현재 S}(V3 register_device 와 같은 해시, 07 2장 1)
        if v_given <> array['platform', 'reset', 'token'] or pg_catalog.jsonb_typeof(p_input -> 'token') <> 'string'
           or pg_catalog.jsonb_typeof(p_input -> 'platform') <> 'string'
           or pg_catalog.jsonb_typeof(p_input -> 'reset') <> 'boolean'
           or pg_catalog.length(pg_catalog.btrim(p_input ->> 'token')) = 0
           or pg_catalog.length(p_input ->> 'token') > 4096 or (p_input ->> 'platform') not in ('ios', 'android') then
          raise exception 'get_command_result: 32 입력' using errcode = 'GA002';
        end if;
        v_hash := private.command_input_hash(pg_catalog.jsonb_build_object(
                    'token', p_input ->> 'token', 'platform', p_input ->> 'platform',
                    'reset', (p_input -> 'reset')::text::boolean)
                  || pg_catalog.jsonb_build_object('session_id', a.session_id));
      end if;
    end if;
  end if;

  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(p_actor_kind, v_actor, p_operation, p_request_id, v_hash) rr;
  if not found then
    if v_kind = 'disconnect' then
      -- 12: 결과가 없을 때만 현재 등록을 요구한다(성공 뒤에는 등록이 없어도 위에서 DONE)
      perform 1 from private.check_actor(p_now, 'registered', p_center_id);
    end if;
    return pg_catalog.jsonb_build_object('state', 'UNKNOWN');
  end if;
  if v_prev.state = 'CONFLICT' then
    raise exception 'get_command_result: 같은 요청 키의 다른 입력' using errcode = 'GA006';
  end if;
  -- 원 호출의 성공 data(07 각 행의 결과 참조 이름). 참조가 제거된 성공은 {}(07 2장 3).
  v_key := case
    when p_operation in ('request_join', 'approve_join', 'reject_join') then 'join_request_id'
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'admin_book',
                         'admin_cancel_booking', 'admin_cancel_wait') then 'booking_id'
    when p_operation in ('create_hold', 'cancel_hold', 'end_hold', 'admin_cancel_hold') then 'hold_id'
    when p_operation = 'create_class_type' then 'class_type_id'
    when p_operation = 'create_class' then 'class_id'
    when p_operation in ('issue_pass', 'revoke_pass', 'change_pass_end', 'adjust_uses') then 'pass_id'
    when p_operation = 'admin_disconnect' then 'center_member_id'
    when p_operation = 'update_profile' then 'member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_admin_read, gym_link_read, gym_roster_read,
    gym_result_read, gym_command_accept, gym_command_exec;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_actor_check, gym_admin_read, gym_link_read, gym_roster_read,
    gym_result_read, gym_command_accept, gym_command_exec to %I with inherit false, set false', current_user);
end $$;
