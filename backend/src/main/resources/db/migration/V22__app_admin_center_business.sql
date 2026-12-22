-- V22. U46~50. 앱 관리자가 선택한 센터의 최고 관리자 업무 18개(조회 5·변경 13)와 그 변경의 X8을 외부에 연다.
-- 직원(38·04)과 앱 관리자(37) 판정은 private.center_actor 한 곳에서 갈린다. 자격 ID는 A 자리에 넣지 않는다.
-- 선택한 C는 권한 확인 뒤 거래 한정 gym.app_center_id에만 두고, 조회 소유자의 RLS가 그 C의 행만 연다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_admin_read, gym_link_read, gym_roster_read, gym_result_read,
    gym_command_accept, gym_command_entry, gym_command_exec to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth, gym_admin_read, gym_link_read, gym_roster_read, gym_result_read,
    gym_command_accept, gym_command_exec;
grant create on schema core to gym_command_exec;

-- 1. 앱 관리자의 38·46·47·48·51에만 사유와 서버가 계산한 전후 값을 남긴다. 그 밖의 처리와 직원 처리는 세 열이 모두 NULL이다.
--    V21까지 앱 관리자는 나머지 8종만 실행할 수 있었으므로 기존 행은 모두 이 제약을 만족한다.
alter table private.center_actions add column reason text, add column before_value jsonb, add column after_value jsonb,
  add constraint center_actions_change_check check (case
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
grant insert(reason,before_value,after_value) on private.center_actions to gym_command_exec;
-- 사유는 같은 거래의 접수 인자와 같아야 한다.
alter policy center_action_add on private.center_actions with check (
  (id,center_id,actor_kind,actor_account_id,actor_id,operation,occurred_at) in
  (select q.id,q.center_id,q.actor_kind,q.auth_user_id,q.actor_id,q.operation,q.received_at
     from private.pending_commands q where q.xmin=pg_current_xact_id()::xid
       and (q.auth_user_id,q.session_id)=(select user_id,session_id from private.request_actor())
       and center_actions.reason is not distinct from case when q.actor_kind='app_admin' then case
         when q.operation in ('admin_disconnect','revoke_pass','change_pass_end') then q.arguments->>'reason'
         when q.operation in ('adjust_uses','admin_cancel_booking') then q.arguments->>'note' end end));

-- 2. 앱 관리자 입력. 접수와 X8이 같은 함수를 써서 해시가 같다. 사유는 양끝 유니코드 공백(V15와 같은 목록)만 지운다.
--    직원 입력은 business_arguments 그대로이며 reason 키를 받지 않는다.
create function private.app_arguments(op text,args jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  spaces constant text:=U&'\0009\000A\000B\000C\000D\001C\001D\001E\001F\0020\0085\00A0\1680'
                       || U&'\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000';
  k text:=case when op in ('admin_disconnect','revoke_pass','change_pass_end') then 'reason'
               when op in ('adjust_uses','admin_cancel_booking') then 'note' end;
  v text;
begin
  if k is null then return private.business_arguments(op,args); end if;
  if jsonb_typeof(args) is distinct from 'object' or jsonb_typeof(args->k) is distinct from 'string' then
    raise exception '앱 관리자 사유 필요' using errcode='GA002';
  end if;
  v:=btrim(args->>k,spaces);
  if v !~ '[^[:space:]]' then raise exception '앱 관리자 사유 필요' using errcode='GA002'; end if;
  if k='reason' then
    return private.business_arguments(op,args - 'reason') || jsonb_build_object('reason',v);
  end if;
  if op='admin_cancel_booking' and not args ?& array['cancel_review','warning_confirmed'] then
    raise exception '앱 관리자는 대조 후 취소 가능' using errcode='GA002';
  end if;
  return private.business_arguments(op,args || jsonb_build_object('note',v));
end $$;
revoke all on function private.app_arguments(text,jsonb) from public;
grant execute on function private.app_arguments(text,jsonb) to gym_command_accept, gym_result_read;
reset role;

-- 3. 처리자 판정. 직원 판정(business_access·business_actor)은 V20 그대로다.
set role gym_auth;
create or replace function private.app_business_actor(t timestamptz,c uuid,op text,
    out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security definer set search_path='' as $$
begin
  account_id:=private.staff_actor(t);
  if c is null or op is null or op not in ('list_join_requests','list_link_candidates','get_approved_link',
      'get_center_member','get_class_roster','approve_join','reject_join','admin_disconnect','create_class_type','create_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait') then
    raise exception '센터 또는 허용 업무 없음' using errcode='GA004';
  end if;
  select r.session_id,p.qualification_id into session_id,qualification_id
    from private.request_actor() r join private.app_admins p on p.account_id=r.user_id
    join app.centers b on b.id=c
   where p.revoked_at is null and p.granted_at<=t
     and not exists(select 1 from private.admin_memberships m where m.account_id=r.user_id)
     and not exists(select 1 from app.center_admins a where a.auth_user_id=r.user_id and a.revoked_at is null);
  if not found then raise exception '앱 관리자 자격 또는 대상 없음' using errcode='GA004'; end if;
end $$;
-- 37 행이 있으면(회수 포함) 앱 관리자 분기로만 판정하고 직원 분기로 넘기지 않는다. 직원에게만 적용할 조건은 else 쪽에 둔다.
create function private.center_actor(t timestamptz,c uuid,op text,args jsonb,
    out kind text,out account_id uuid,out session_id uuid,out actor_id uuid,out permissions text[])
  language plpgsql stable security definer set search_path='' as $$
begin
  perform set_config('gym.app_center_id','',true);
  if exists(select 1 from private.app_admins p where p.account_id=(select r.user_id from private.request_actor() r)) then
    perform private.staff_actor(t);
    if c is null then raise exception '센터 누락' using errcode='GA002'; end if;
    select 'app_admin',a.account_id,a.session_id,a.qualification_id,private.staff_permissions()
      into strict kind,account_id,session_id,actor_id,permissions from private.app_business_actor(t,c,op) a;
    perform set_config('gym.app_center_id',c::text,true);
  else
    select 'admin',a.account_id,a.session_id,a.admin_id,a.permissions
      into strict kind,account_id,session_id,actor_id,permissions from private.business_actor(t,c,op,args) a;
  end if;
end $$;
-- RLS용. 현재 주체가 유효한 앱 관리자일 때만 이 거래에서 확인한 C와 현재 자격을 준다. 아니면 둘 다 NULL이라 정책이 닫힌다.
-- 부여 시각은 진입 함수가 요청 시각과 이미 대조했다.
create function private.app_business_reader(out center_id uuid,out qualification_id uuid)
  language sql stable security definer set search_path='' as $$
  select nullif(current_setting('gym.app_center_id',true),'')::uuid,p.qualification_id
    from private.request_actor() r
    join private.auth_sessions s on s.account_id=r.user_id and s.id=r.session_id
    join private.app_admins p on p.account_id=r.user_id and p.revoked_at is null
   where nullif(current_setting('gym.app_center_id',true),'') is not null
     and not s.initial_only and private.admin_live(s,statement_timestamp())
     and not exists(select 1 from private.admin_memberships m where m.account_id=r.user_id)
     and not exists(select 1 from app.center_admins a where a.auth_user_id=r.user_id and a.revoked_at is null)
$$;
revoke all on function private.center_actor(timestamptz,uuid,text,jsonb),private.app_business_reader() from public;
grant execute on function private.center_actor(timestamptz,uuid,text,jsonb)
  to gym_admin_read, gym_link_read, gym_roster_read, gym_result_read, gym_command_accept;
grant execute on function private.app_business_reader()
  to gym_admin_read, gym_link_read, gym_roster_read, gym_result_read;
-- 진입 함수는 이제 center_actor로만 판정한다. 잠금 뒤 재검사(gym_command_exec)는 종류별 함수를 그대로 쓴다.
revoke execute on function private.business_actor(timestamptz,uuid,text,jsonb)
  from gym_admin_read, gym_link_read, gym_roster_read, gym_result_read, gym_command_accept;
reset role;

-- 4. 조회 RLS. 앱 관리자 분기는 선택한 C의 행만 허용한다. 직원 분기는 V4·V9·V20 그대로다.
set role gym_deploy;
create policy app_business_read on app.join_requests for select to gym_admin_read
  using (status='pending' and center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.center_consents for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.center_members for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.member_snapshots for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.classes for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.passes for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.pass_class_types for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.pass_holds for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.pass_ledger for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_read on app.bookings for select to gym_admin_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_link on app.join_requests for select to gym_link_read
  using (status in ('pending','approved') and center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_link on app.center_members for select to gym_link_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_link on app.member_snapshots for select to gym_link_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
create policy app_business_link on app.membership_links for select to gym_link_read
  using (center_id=(select r.center_id from private.app_business_reader() r));
-- V20의 업무별 제한 정책(restrictive)에도 같은 C 조건을 더한다.
alter policy admin_reads_pending on app.join_requests using (center_id=(select r.center_id from private.app_business_reader() r)
  or private.business_access(statement_timestamp(),center_id,'list_join_requests') is not null);
alter policy admin_reads_consent on app.center_consents using (center_id=(select r.center_id from private.app_business_reader() r)
  or private.business_access(statement_timestamp(),center_id,'list_join_requests') is not null);
alter policy admin_reads_pass on app.passes using (center_id=(select r.center_id from private.app_business_reader() r)
  or private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
alter policy admin_reads_pass on app.pass_class_types using (center_id=(select r.center_id from private.app_business_reader() r)
  or private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
alter policy admin_reads_pass on app.pass_holds using (center_id=(select r.center_id from private.app_business_reader() r)
  or private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
alter policy admin_reads_pass on app.pass_ledger using (center_id=(select r.center_id from private.app_business_reader() r)
  or private.business_access(statement_timestamp(),center_id,'get_member_passes') is not null);
alter policy roster_classes on app.classes using (center_id=(select r.center_id from private.app_business_reader() r)
  or private.business_access(statement_timestamp(),center_id,'get_class_roster') is not null
  or private.business_access(statement_timestamp(),center_id,'admin_cancel_booking') is not null);
alter policy roster_bookings on app.bookings using (
  (status in ('confirmed','waiting') and (center_id=(select r.center_id from private.app_business_reader() r)
    or private.business_access(statement_timestamp(),center_id,'get_class_roster') is not null))
  or (status='confirmed' and private.business_access(statement_timestamp(),center_id,'admin_cancel_booking') is not null));
alter policy roster_members on app.center_members using (
  (center_id=(select r.center_id from private.app_business_reader() r)
    or private.business_access(statement_timestamp(),center_id,'get_class_roster') is not null)
  and id in (select b.center_member_id from app.bookings b));
alter policy roster_warnings on app.passes using (
  (center_id=(select r.center_id from private.app_business_reader() r)
    or private.business_access(statement_timestamp(),center_id,'admin_cancel_booking') is not null)
  and id in (select b.pass_id from app.bookings b where b.status='confirmed'));

-- X8은 현재 자격 ID의 13개 변경 결과만 읽는다. 회수 뒤 재부여된 자격은 옛 결과에 닿지 않는다.
alter policy command_results_result_read_select on app.command_results using (
  (actor_kind='member' and actor_id in (select m.id from app.members m))
  or (actor_kind='admin' and exists(select 1 from app.center_admins a where a.id=command_results.actor_id
    and private.business_access(statement_timestamp(),a.center_id,command_results.operation)=a.id))
  or (actor_kind='app_admin' and actor_id=(select r.qualification_id from private.app_business_reader() r)
    and operation in ('approve_join','reject_join','admin_disconnect','create_class_type','create_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait')));

-- 5. 실행 RLS. 38의 대상 회원과 51의 예약 사건에 앱 관리자 처리를 더한다(나머지 표는 V21에서 이미 대상 C로 한정).
alter policy members_exec_disconnect_select on app.members
  using (id in (select cm.member_id from app.center_members cm join private.pending_commands q
                  on q.actor_kind in ('admin','app_admin') and q.operation='admin_disconnect' and q.center_id=cm.center_id
                 and cm.id::text=q.arguments->>'center_member_id'));
alter policy members_exec_disconnect_lock on app.members
  using (id in (select cm.member_id from app.center_members cm join private.pending_commands q
                  on q.actor_kind in ('admin','app_admin') and q.operation='admin_disconnect' and q.center_id=cm.center_id
                 and cm.id::text=q.arguments->>'center_member_id'))
  with check (false);
alter policy center_members_exec_disconnect on app.center_members
  using (status='active'
    and ((center_id,member_id) in (select q.center_id,q.actor_id from private.pending_commands q
           where q.actor_kind='member' and q.operation='disconnect_center')
      or (center_id,id::text) in (select q.center_id,q.arguments->>'center_member_id' from private.pending_commands q
           where q.actor_kind in ('admin','app_admin') and q.operation='admin_disconnect')))
  with check (status='disconnected'
    and ((center_id,member_id) in (select q.center_id,q.actor_id from private.pending_commands q
           where q.actor_kind='member' and q.operation='disconnect_center')
      or (center_id,id::text) in (select q.center_id,q.arguments->>'center_member_id' from private.pending_commands q
           where q.actor_kind in ('admin','app_admin') and q.operation='admin_disconnect')));
alter policy member_snapshots_exec_disconnect_insert on app.member_snapshots
  with check (reason='disconnect' and (center_id,center_member_id) in (
    select cm.center_id,cm.id from app.center_members cm join private.pending_commands q on q.center_id=cm.center_id
     where cm.status='active'
       and ((q.actor_kind='member' and q.operation='disconnect_center' and cm.member_id=q.actor_id)
         or (q.actor_kind in ('admin','app_admin') and q.operation='admin_disconnect'
             and cm.id::text=q.arguments->>'center_member_id'))));
alter policy app_booking_event_add on app.booking_events
  with check (actor_kind='app_admin' and (center_id,app_action_id) in
    (select q.center_id,q.id from private.pending_commands q where q.actor_kind='app_admin'
      and q.operation in ('admin_book','admin_cancel_booking','admin_cancel_wait')));
reset role;

-- 6. 조회 진입 함수. 판정 호출만 바꾸고 본문과 응답은 V20·V21 그대로다.
set role gym_link_read;
create or replace function private.list_link_candidates(p_now timestamptz, p_center_id uuid, p_join_request_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform 1 from private.center_actor(p_now,p_center_id,'list_link_candidates',null);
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
  perform 1 from private.center_actor(p_now,p_center_id,'get_approved_link',null);
  if p_join_request_id is null then
    raise exception 'get_approved_link: J 없음' using errcode = 'GA002';
  end if;
  select l.center_member_id into v
    from app.membership_links l join app.join_requests q
      on q.id = l.request_id and q.center_id = l.center_id and q.admin_id is not distinct from l.admin_id
       and q.app_action_id is not distinct from l.app_action_id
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
  perform 1 from private.center_actor(p_now,p_center_id,'list_join_requests',null);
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
  select a.permissions into rights from private.center_actor(p_now,p_center_id,'get_center_member',null) a;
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
set role gym_roster_read;
-- 앱 관리자의 51은 사유가 항상 필수이므로 note_required도 항상 참이다. 비교값에는 영향이 없다.
create or replace function private.booking_review(t timestamptz,c uuid,b uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  r record;
  app boolean:=c is not distinct from (select x.center_id from private.app_business_reader() x);
begin
  if c is null then raise exception '센터 누락' using errcode='GA002'; end if;
  if not app and private.business_access(t,c,'admin_cancel_booking') is null then
    raise exception '예약 관리 권한 필요' using errcode='GA004';
  end if;
  select x.center_member_id,x.class_id,x.pass_id,app or t >= l.ends_at as note_required,
         (p.revoked_at is not null or p.ends_on < (t at time zone 'Asia/Seoul')::date) as warning
    into strict r
    from app.bookings x join app.classes l on l.id=x.class_id and l.center_id=x.center_id
    join app.passes p on p.id=x.pass_id and p.center_id=x.center_id and p.center_member_id=x.center_member_id
   where x.id=b and x.center_id=c and x.status='confirmed';
  return jsonb_build_object(
    'cancel_review',private.cancel_comparison(c,b,r.center_member_id,r.class_id,r.pass_id,r.warning),
    'warning_required',r.warning,'note_required',r.note_required);
end $$;

create or replace function private.get_class_roster(p_now timestamptz,p_center_id uuid,p_class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  l record;
  rights text[];
  confirmed jsonb;
  waiting jsonb;
begin
  select a.permissions into rights from private.center_actor(p_now,p_center_id,'get_class_roster',null) a;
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
reset role;

-- 7. 접수. 종류는 DB가 정하고 26에 직원 A 또는 앱 관리자 자격 ID로 남긴다. V21의 내부 전용 진입점은 없앤다.
set role gym_command_entry;
drop function private.call_app_command(timestamptz,text,uuid,uuid,jsonb);
reset role;
set role gym_command_accept;
drop function private.accept_app_command(timestamptz,text,uuid,uuid,jsonb);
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
    select u.kind,u.account_id,u.session_id,u.actor_id as admin_id,null::uuid as member_id into a
      from private.center_actor(p_now,p_center_id,p_operation,p_arguments) u;
    if p_request_id is null then raise exception '요청 키 누락' using errcode='GA002'; end if;
    v_kind:=a.kind;
    v_args:=case v_kind when 'app_admin' then private.app_arguments(p_operation,p_arguments)
                        else private.business_arguments(p_operation,p_arguments) end;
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

-- 8. 실행. 전후 값은 각 업무가 대상을 잠근 뒤 읽어 거래 한정 값으로 넘기고, run_command가 이력 한 행에 함께 쓴다.
--    잠금 순서(R → 앱 관리자 U·S → 회원 → C)는 바꾸지 않는다.
set role gym_command_exec;
create function core.keep_change(p_before jsonb,p_after jsonb) returns void
  language plpgsql volatile security invoker set search_path='' as $$
begin
  perform set_config('gym.action_change',jsonb_build_object('before',p_before,'after',p_after)::text,true);
end $$;
revoke all on function core.keep_change(jsonb,jsonb) from public;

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

create or replace function core.revoke_pass(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
  p app.passes;
  v app.passes;
  v_entry uuid;
  v_holds jsonb;
  v_bookings jsonb;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if p.revoked_at is not null then
    raise exception 'revoke_pass: 이미 회수' using errcode = 'GA005';
  end if;
  v := p;
  v.revoked_at := p_now;
  v_entry := core.apply_ledger(v_kind, p_admin_id, 'revoke', null, null, 'revoke', null, p, v);
  v_holds := core.close_pass_holds(p_center_id, p.id, 'revoke', p_now);
  v_bookings := core.close_pass_bookings(p_center_id, p.id, null, 'revoke', p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_change_body(p.name, '회수됨(사용 중 → 회수)', v_holds, v_bookings));
  if p_admin_id is null then
    perform core.keep_change(
      jsonb_build_object('revoked_at',private.utc_text(p.revoked_at),'remaining_uses',p.remaining_uses),
      (select jsonb_build_object('revoked_at',private.utc_text(x.revoked_at),'remaining_uses',x.remaining_uses)
         from app.passes x where x.id = p.id));
  end if;
  return p.id;
end $$;

create or replace function core.change_pass_end(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
  d date := (p_now at time zone 'Asia/Seoul')::date;
  p app.passes;
  v app.passes;
  v_new date := (p_arguments ->> 'ends_on')::date;
  v_old date;
  v_entry uuid;
  v_holds jsonb := '[]'::jsonb;
  v_bookings jsonb;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if p.revoked_at is not null then
    perform core.reject('PASS_REVOKED');
  end if;
  v_old := p.ends_on;
  if v_new < p.starts_on or (v_new < v_old and v_new < d) then
    raise exception 'change_pass_end: 종료일' using errcode = 'GA002';
  end if;
  if v_new < v_old then
    v_holds := core.close_pass_holds(p_center_id, p.id, 'shorten', p_now);
    select * into strict p from app.passes x where x.id = p.id for no key update;
  end if;
  v := p;
  v.ends_on := v_new;
  v_entry := core.apply_ledger(v_kind, p_admin_id, 'change_end', null, null, 'change_end', null, p, v);
  if v_new < v_old then
    v_bookings := core.close_pass_bookings(p_center_id, p.id, v_new, 'shorten', p_now);
  end if;
  -- 같은 날짜는 효과가 없으므로 change_end 만 남기고 pass_changed 를 보내지 않는다(작업자 결정, 05 7장)
  if v_new <> v_old then
    perform core.send_pass_changed(p_center_id, p.id, v_entry,
      core.pass_change_body(p.name, '종료일 ' || v_old::text || ' → ' || v_new::text, v_holds, v_bookings));
  end if;
  if p_admin_id is null then
    perform core.keep_change(jsonb_build_object('ends_on',v_old),
      (select jsonb_build_object('ends_on',x.ends_on) from app.passes x where x.id = p.id));
  end if;
  return p.id;
end $$;

create or replace function core.adjust_uses(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
  p app.passes;
  v app.passes;
  v_delta integer := (p_arguments ->> 'delta')::integer;
  v_entry uuid;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if p.revoked_at is not null then
    perform core.reject('PASS_REVOKED');
  end if;
  if p.kind <> 'count' or p.remaining_uses::bigint + v_delta < 0 or p.total_uses::bigint + v_delta > 2147483647 then
    raise exception 'adjust_uses: 횟수권 아님 또는 결과 잔여' using errcode = 'GA002';
  end if;
  v := p;
  v.total_uses := p.total_uses + v_delta;
  v.remaining_uses := p.remaining_uses + v_delta;
  if v.remaining_uses > 0 then
    v.exhausted_on := null;
  end if;
  v_entry := core.apply_ledger(v_kind, p_admin_id, 'adjust', null, null, 'adjust', p_arguments ->> 'note', p, v);
  perform core.refresh_exhaustion(p.id, p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_change_body(p.name, '전체 ' || p.total_uses || '회 → ' || v.total_uses || '회, 잔여 '
                                  || p.remaining_uses || '회 → ' || v.remaining_uses || '회', null, null));
  if p_admin_id is null then
    perform core.keep_change(jsonb_build_object('total_uses',p.total_uses,'remaining_uses',p.remaining_uses),
      (select jsonb_build_object('total_uses',x.total_uses,'remaining_uses',x.remaining_uses)
         from app.passes x where x.id = p.id));
  end if;
  return p.id;
end $$;

create or replace function core.admin_cancel(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb,
                                  p_target text)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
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
  perform core.record_booking_event(v_kind, p_admin_id, b.id, 'cancel', b, v_note);
  select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
  if p_target = 'confirmed' then
    if p.kind = 'count' then
      v := p;
      v.remaining_uses := p.remaining_uses + 1;
      v.exhausted_on := null;
      perform core.apply_ledger(v_kind, p_admin_id, 'refund', b.id, 'admin_cancel', p, v);
      perform core.refresh_exhaustion(p.id, p_now);
    end if;
    if v_n is not null then
      perform core.notify(p_center_id, v_n, 'booking_cancelled', b.id, b.class_id, null);
    end if;
    perform core.promote_waitlist(p_center_id, b.class_id, p_now);
    if p_admin_id is null then
      perform core.keep_change(jsonb_build_object('status',b.status,'remaining_uses',p.remaining_uses),
        (select jsonb_build_object('status',x.status,'remaining_uses',y.remaining_uses)
           from app.bookings x join app.passes y on y.id = p.id where x.id = b.id));
    end if;
  elsif v_n is not null then
    perform core.notify(p_center_id, v_n, 'wait_ended', b.id, b.class_id, null);
  end if;
  return b.id;
end $$;

create or replace function private.run_command(p_command_id uuid, p_system boolean, out result_ref uuid, out processed integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
  v_admin_id uuid;
  v_change jsonb;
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
  if q.actor_kind='app_admin' then
    perform private.lock_app_business_actor(q.received_at);
    perform core.recheck_actor(q.received_at,q.actor_kind,q.actor_id,q.center_id);
  elsif q.actor_kind='admin' then
    v_admin_id:=q.actor_id;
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
  perform pg_catalog.set_config('gym.action_change', '', true);
  if q.operation = 'request_join' then
    v_ref := core.request_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'pending');
  elsif q.operation = 'delete_rejected_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'rejected');
  elsif q.operation = 'approve_join' then
    v_ref := core.approve_join(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'reject_join' then
    v_ref := core.reject_join(q.center_id, v_admin_id, q.received_at, q.arguments);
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
    v_ref := core.create_class_type(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'create_class' then
    v_ref := core.create_class(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'revoke_pass' then
    v_ref := core.revoke_pass(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'change_pass_end' then
    v_ref := core.change_pass_end(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'adjust_uses' then
    v_ref := core.adjust_uses(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_hold' then
    v_ref := core.admin_cancel_hold(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_book' then
    v_ref := core.admin_book(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_booking' then
    v_ref := core.admin_cancel(q.center_id, v_admin_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'admin_cancel_wait' then
    v_ref := core.admin_cancel(q.center_id, v_admin_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'disconnect_center' then
    v_ref := core.disconnect_center(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_disconnect' then
    v_ref := core.admin_disconnect(q.center_id, v_admin_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  if q.actor_kind in ('admin','app_admin') then
    v_change := nullif(pg_catalog.current_setting('gym.action_change', true), '')::jsonb;
    insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,
        reason,before_value,after_value)
      values(q.id,q.center_id,q.actor_kind,q.auth_user_id,q.actor_id,q.operation,v_ref,q.received_at,
        case when v_change is not null then coalesce(q.arguments->>'reason',q.arguments->>'note') end,
        v_change->'before',v_change->'after');
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  result_ref := v_ref;
end $$;
reset role;

-- 9. X8. 관리자 웹의 처리자 종류도 DB가 현재 U·S로 정한다. 권한을 확인한 뒤 입력과 해시를 본다.
set role gym_result_read;
create or replace function private.get_command_result(p_now timestamptz, p_actor_kind text, p_operation text, p_request_id uuid,
                                           p_center_id uuid, p_input jsonb) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_actor uuid;
  v_actor_kind text := p_actor_kind;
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
    -- 관리자 동작: 그 C 의 현재 직원 A 또는 앱 관리자 자격(C 가 없으면 GA002). 다른 종류·옛 자격의 결과는 찾지 않는다.
    select * into a from private.center_actor(p_now,p_center_id,p_operation,p_input);
    v_actor := a.actor_id;
    v_actor_kind := a.kind;
    v_args := case a.kind when 'app_admin' then private.app_arguments(p_operation, p_input)
                          else private.business_arguments(p_operation, p_input) end;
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
    from private.resolve_result(v_actor_kind, v_actor, p_operation, p_request_id, v_hash) rr;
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
revoke create on schema private from gym_auth, gym_admin_read, gym_link_read, gym_roster_read, gym_result_read,
    gym_command_accept, gym_command_exec;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_admin_read, gym_link_read, gym_roster_read, gym_result_read,
    gym_command_accept, gym_command_entry, gym_command_exec to %I with inherit false, set false', current_user);
end $$;
