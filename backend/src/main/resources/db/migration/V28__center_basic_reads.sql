-- V28. 관리자 웹 기본 조회 세 개. Y6 수업 종류 list_class_types, Y1 회원 목록·검색 query_center_members, Y2 수업 일정 list_center_classes.
-- · 권한은 Y6 pass_read·pass_manage·class_manage 중 하나, Y1 member_read, Y2 schedule_read다. 최고 관리자와 센터를 고른 앱 관리자는 모두 쓴다.
-- · 소유자 둘은 자기 조회에 필요한 열만 읽고, 행은 현재 세션에서 확인한 센터 하나로 좁힌다. gym_app에는 세 함수의 EXECUTE만 준다.
-- · 센터 상태(정지)는 보지 않는다. 표와 인덱스는 바꾸지 않는다.
do $$
declare
  r text;
  a record;
begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  foreach r in array array['gym_member_list','gym_class_list'] loop
    select * into a from pg_catalog.pg_roles where rolname=r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '% 역할 속성 불일치',r;
    end if;
  end loop;
  execute format('grant gym_deploy, gym_auth, gym_member_list, gym_class_list to %I with inherit false, set true',current_user);
end $$;
set role gym_member_list; alter default privileges revoke execute on functions from public; reset role;
set role gym_class_list; alter default privileges revoke execute on functions from public; reset role;
set role gym_deploy;
grant usage on schema app, private to gym_member_list, gym_class_list;
grant create on schema private to gym_auth, gym_member_list, gym_class_list;
grant execute on function private.utc_text(timestamptz) to gym_class_list;
reset role;

-- 1. 처리자 판정. V20 business_access와 V23 app_business_actor의 허용 목록에 세 조회만 더하고 나머지 조건은 그대로다.
set role gym_auth;
create or replace function private.business_access(t timestamptz,c uuid,op text) returns uuid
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
       when op in ('get_center_member','query_center_members') then m.role='head' or 'member_read'=any(m.permissions)
       when op='get_member_passes' then m.role='head' or 'pass_read'=any(m.permissions)
       when op='get_class_roster' then m.role='head' or 'roster_read'=any(m.permissions)
       when op='list_center_classes' then m.role='head' or 'schedule_read'=any(m.permissions)
       when op='list_class_types' then m.role='head' or m.permissions && array['pass_read','pass_manage','class_manage']
       when op in ('create_class_type','create_class') then m.role='head' or 'class_manage'=any(m.permissions)
       when op in ('issue_pass','revoke_pass') then m.role='head' or 'pass_manage'=any(m.permissions)
       when op='admin_cancel_booking' then m.role='head' or 'booking_manage'=any(m.permissions)
       when op in ('admin_disconnect','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_wait')
         then m.role='head'
       else false end
$$;
create or replace function private.app_business_actor(t timestamptz,c uuid,op text,
    out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.staff_actor(t);
  if c is null or op is null or op not in ('list_join_requests','list_link_candidates','get_approved_link',
      'get_center_member','get_class_roster','list_class_types','query_center_members','list_center_classes',
      'approve_join','reject_join','admin_disconnect','create_class_type','create_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait') then
    raise exception '센터 또는 허용 업무 없음' using errcode='GA004';
  end if;
  select a.account_id,a.session_id,a.qualification_id into strict account_id,session_id,qualification_id
    from private.app_center_actor(t,c) a;
end $$;
-- RLS용. 현재 세션이 이 조회를 할 수 있는 센터 하나, 없으면 NULL이라 닫힌다. 직원은 소속 센터, 앱 관리자는 이 거래에서 확인해 둔 C다.
create function private.reading_center(op text) returns uuid
  language plpgsql stable security definer set search_path='' as $$
declare c uuid; u uuid;
begin
  select r.center_id into c from private.app_business_reader() r;
  if c is not null then return c; end if;
  select r.user_id into u from private.request_actor() r;
  select m.center_id into c from private.admin_memberships m where m.account_id=u and m.active;
  if c is null or private.business_access(statement_timestamp(),c,op) is null then return null; end if;
  return c;
end $$;
-- 세 조회의 입구. 요청 시각으로 자격을 확인한 뒤, 행 정책도 같은 센터를 여는지 본다.
-- 두 판정의 시각이 어긋나 세션이 그 사이에 끝났으면 빈 목록 대신 세션 종료로 답한다.
create function private.center_reader(t timestamptz,c uuid,op text) returns void
  language plpgsql stable security definer set search_path='' as $$
begin
  perform 1 from private.center_actor(t,c,op,null);
  if private.reading_center(op) is distinct from c then
    raise exception '조회 중 세션 종료' using errcode='GA001';
  end if;
end $$;
revoke all on function private.reading_center(text),private.center_reader(timestamptz,uuid,text) from public;
grant execute on function private.reading_center(text),private.center_reader(timestamptz,uuid,text)
  to gym_member_list, gym_class_list;
reset role;

-- 2. 열 권한과 RLS. 성별·가입 계정·예약자·수강권은 두 역할 모두 읽지 못한다.
set role gym_deploy;
grant select(id,center_id,member_id,status) on app.center_members to gym_member_list;
grant select(id,name,phone,birth_date) on app.members to gym_member_list;
grant select(center_id,center_member_id,snapshot_no,name,phone,birth_date) on app.member_snapshots to gym_member_list;
create policy member_list on app.center_members for select to gym_member_list
  using (center_id=(select private.reading_center('query_center_members')));
create policy member_list on app.members for select to gym_member_list
  using (id in (select m.member_id from app.center_members m where m.status='active'));
create policy member_list on app.member_snapshots for select to gym_member_list
  using (center_id=(select private.reading_center('query_center_members')));
grant select(id,center_id,name,created_at) on app.class_types to gym_class_list;
grant select(id,center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,wait_capacity,opens_at,
  booking_closes_at,cancel_closes_at,remind_at,is_visible,cancelled_at) on app.classes to gym_class_list;
grant select(center_id,class_id,status) on app.bookings to gym_class_list;
create policy class_list on app.class_types for select to gym_class_list
  using (center_id=(select private.reading_center('list_class_types'))
    or center_id=(select private.reading_center('list_center_classes')));
create policy class_list on app.classes for select to gym_class_list
  using (center_id=(select private.reading_center('list_center_classes')));
create policy class_list on app.bookings for select to gym_class_list
  using (status in ('confirmed','waiting') and center_id=(select private.reading_center('list_center_classes')));
reset role;

-- 3. Y6. 그 센터의 모든 종류. 이름은 겹칠 수 있어 만든 시각을 함께 준다.
set role gym_class_list;
create function private.list_class_types(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.center_reader(t,c,'list_class_types');
  return (select coalesce(jsonb_agg(jsonb_build_object('classTypeId',k.id,'name',k.name,'createdAt',private.utc_text(k.created_at))
      order by k.name collate "C",k.id),'[]'::jsonb) from app.class_types k where k.center_id=c);
end $$;

-- 4. Y2. 기간(한국 날짜, 시작 포함·끝 제외, 최대 93일)과 수업 ID 집합(최대 100개) 중 하나로 찾는다. 미노출과 폐강도 준다.
--    인원은 X6과 같은 기준이다: 확정 전부와 취소 마감 전의 대기. 센터의 수업을 한 번 읽고 예약도 한 번에 센다.
create function private.list_center_classes(t timestamptz,c uuid,from_date date,until_date date,ids uuid[]) returns jsonb
  language plpgsql stable security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare
  since timestamptz:=from_date::timestamp at time zone 'Asia/Seoul';
  until timestamptz:=until_date::timestamp at time zone 'Asia/Seoul';
  data jsonb;
  found_count bigint;
begin
  perform private.center_reader(t,c,'list_center_classes');
  if ids is null then
    if from_date is null or until_date is null or from_date>=until_date or until_date-from_date>93 then
      raise exception '수업 조회 기간 오류' using errcode='GA002';
    end if;
  elsif from_date is not null or until_date is not null or cardinality(ids) not between 1 and 100
      or array_position(ids,null) is not null or (select count(distinct x) from unnest(ids) x)<>cardinality(ids) then
    raise exception '수업 조회 ID 오류' using errcode='GA002';
  end if;
  with l as materialized (
    select x.id,x.center_id,x.class_type_id,x.title,x.description,x.instructor_name,x.starts_at,x.ends_at,x.capacity,x.wait_capacity,
        x.opens_at,x.booking_closes_at,x.cancel_closes_at,x.remind_at,x.is_visible,x.cancelled_at
      from app.classes x
     where x.center_id=c and (ids is null or x.id=any(ids))
       and (since is null or x.starts_at>=since) and (until is null or x.starts_at<until)
  ), n as (
    select b.class_id,count(*) filter(where b.status='confirmed') as confirmed,count(*) filter(where b.status='waiting') as waiting
      from app.bookings b
     where b.center_id=c and b.class_id=any(array(select l.id from l)) and b.status in ('confirmed','waiting')
     group by b.class_id
  )
  select count(*),coalesce(jsonb_agg(jsonb_build_object(
      'classId',l.id,'classTypeId',l.class_type_id,'classTypeName',k.name,'title',l.title,'description',l.description,
      'instructorName',l.instructor_name,'startsAt',private.utc_text(l.starts_at),'endsAt',private.utc_text(l.ends_at),
      'capacity',l.capacity,'waitCapacity',l.wait_capacity,'opensAt',private.utc_text(l.opens_at),
      'bookingClosesAt',private.utc_text(l.booking_closes_at),'cancelClosesAt',private.utc_text(l.cancel_closes_at),
      'remindAt',private.utc_text(l.remind_at),'cancelledAt',private.utc_text(l.cancelled_at),'isVisible',l.is_visible,
      'confirmedCount',coalesce(n.confirmed,0),
      'waitingCount',case when t<l.cancel_closes_at then coalesce(n.waiting,0) else 0 end)
      order by l.starts_at,l.id),'[]'::jsonb)
    into found_count,data
    from l join app.class_types k on k.center_id=l.center_id and k.id=l.class_type_id left join n on n.class_id=l.id;
  -- 다른 센터의 수업과 없는 수업이 하나라도 섞이면 어느 것인지 알리지 않고 전부 거절한다.
  if ids is not null and found_count<>cardinality(ids) then
    raise exception '수업 조회 대상 없음' using errcode='GA004';
  end if;
  return jsonb_build_object('today',to_char(t at time zone 'Asia/Seoul','YYYY-MM-DD'),'asOf',private.utc_text(t),'classes',data);
end $$;
revoke all on function private.list_class_types(timestamptz,uuid),
  private.list_center_classes(timestamptz,uuid,date,date,uuid[]) from public;
grant execute on function private.list_class_types(timestamptz,uuid),
  private.list_center_classes(timestamptz,uuid,date,date,uuid[]) to gym_app;
reset role;

-- 5. Y1. 등록 중이면 현재 값, 연결이 끝났으면 최신 사본으로 찾고 보여 준다. 끝난 회원의 지금 이름·번호는 읽을 수도 없다.
--    strpos라 %·_·\도 글자 그대로다. 번호는 저장 값 8210…과 국내 표기 010… 어느 쪽에 이어져 있어도 맞다.
set role gym_member_list;
create function private.query_center_members(t timestamptz,c uuid,name_part text,digits text,states text[]) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  part text:=lower(btrim(name_part));
  data jsonb;
  broken bigint;
begin
  perform private.center_reader(t,c,'query_center_members');
  if part='' or digits collate "C" !~ '^[0-9]{1,12}$' or cardinality(states)=0 or array_position(states,null) is not null
      or not states <@ array['active','disconnected','withdrawn']
      or (select count(distinct x) from unnest(states) x)<>cardinality(states) then
    raise exception '회원 검색 조건 오류' using errcode='GA002';
  end if;
  with p as (
    select m.id,m.status,coalesce(n.name,s.name) as name,coalesce(n.phone,s.phone) as phone,coalesce(n.birth_date,s.birth_date) as birth_date
      from app.center_members m
      left join app.members n on m.status='active' and n.id=m.member_id
      left join (select distinct on (z.center_member_id) z.center_member_id,z.name,z.phone,z.birth_date
                   from app.member_snapshots z where z.center_id=c order by z.center_member_id,z.snapshot_no desc) s
        on m.status<>'active' and s.center_member_id=m.id
     where m.center_id=c and (states is null or m.status=any(states))
  )
  select count(*) filter(where p.name is null),coalesce(jsonb_agg(jsonb_build_object('centerMemberId',p.id,'status',p.status,
      'name',p.name,'phone',p.phone,'birthDate',to_char(p.birth_date,'YYYY-MM-DD')) order by p.name collate "C",p.id)
      filter(where (part is null or strpos(lower(p.name),part)>0)
        and (digits is null or strpos(p.phone,digits)>0 or strpos('0'||substr(p.phone,3),digits)>0)),'[]'::jsonb)
    into broken,data from p;
  if broken>0 then raise exception 'query_center_members: 프로필 원본 없음(불변식)' using errcode='22023'; end if;
  return data;
end $$;
revoke all on function private.query_center_members(timestamptz,uuid,text,text,text[]) from public;
grant execute on function private.query_center_members(timestamptz,uuid,text,text,text[]) to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_member_list, gym_class_list;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_member_list, gym_class_list to %I with inherit false, set false',current_user);
end $$;
