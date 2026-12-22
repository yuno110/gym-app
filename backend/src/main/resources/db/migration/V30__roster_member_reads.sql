-- V30. 수업 명단(X6)과 회원 상세(X5)가 예약이 쌓일수록 느려지던 문제를 고친다. 누가 무엇을 볼 수 있는지와 두 응답은 그대로다.
-- · 권한 판정: 행마다 부르던 business_access를 V28의 reading_center로 바꿔 한 조회에서 한 번만 한다.
--   직원은 활성 소속 센터 하나, 앱 관리자는 이 거래에서 고른 센터 하나만 열리므로 열리는 행은 같다.
-- · 읽는 범위: 바깥 행과 이어지지 않아 모든 센터의 행을 읽던 in (select …)을 이어진 exists로 바꿔 기존 인덱스를 쓴다.
-- · 대리 취소 대조값: 예약마다 부르던 booking_review가 예약 여러 건을 한 번에 계산한다.
-- 표·열·인덱스·자료와 HTTP 계약은 바꾸지 않는다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_admin_read, gym_roster_read to %I with inherit false, set true',current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_admin_read, gym_roster_read;
reset role;
set role gym_auth;
grant execute on function private.reading_center(text) to gym_admin_read, gym_roster_read;
reset role;

-- 1. 명단 소유자(X6와 대리 취소 대조값). 명단 조회와 예약 관리는 지금처럼 따로 판정한다.
set role gym_deploy;
alter policy roster_classes on app.classes using (center_id=(select private.reading_center('get_class_roster'))
  or center_id=(select private.reading_center('admin_cancel_booking')));
alter policy roster_bookings on app.bookings using (
  (status in ('confirmed','waiting') and center_id=(select private.reading_center('get_class_roster')))
  or (status='confirmed' and center_id=(select private.reading_center('admin_cancel_booking'))));
alter policy roster_members on app.center_members using (center_id=(select private.reading_center('get_class_roster'))
  and exists(select 1 from app.bookings b where b.center_member_id=center_members.id));
alter policy roster_names on app.members using (
  exists(select 1 from app.center_members m where m.member_id=members.id and m.status='active'));
alter policy roster_snapshots on app.member_snapshots using (
  exists(select 1 from app.center_members m where m.id=member_snapshots.center_member_id and m.status<>'active'));
alter policy roster_warnings on app.passes using (center_id=(select private.reading_center('admin_cancel_booking'))
  and exists(select 1 from app.bookings b where b.pass_id=passes.id and b.status='confirmed'));

-- 2. 회원 상세 소유자(X5). 현재 프로필은 대기 중 신청자와 등록 회원만, 수강권 네 표는 수강권 조회 권한이 있을 때만 열린다.
alter policy members_admin_read_select on app.members using (
  exists(select 1 from app.join_requests j where j.member_id=members.id and j.status='pending'));
alter policy members_admin_read_center_select on app.members using (
  exists(select 1 from app.center_members m where m.member_id=members.id and m.status='active'));
alter policy admin_reads_pass on app.passes using (center_id=(select private.reading_center('get_member_passes')));
alter policy admin_reads_pass on app.pass_class_types using (center_id=(select private.reading_center('get_member_passes')));
alter policy admin_reads_pass on app.pass_holds using (center_id=(select private.reading_center('get_member_passes')));
alter policy admin_reads_pass on app.pass_ledger using (center_id=(select private.reading_center('get_member_passes')));
reset role;

-- 3. 확정 예약 여러 건의 대조값·경고·사유 필요 여부를 예약 ID별로 준다. 한 건이라도 읽지 못하면 전부 거절한다.
--    앱 관리자의 51은 사유가 항상 필수이므로 note_required도 항상 참이다. 비교값에는 영향이 없다.
set role gym_roster_read;
drop function private.booking_review(timestamptz,uuid,uuid);
create function private.booking_review(t timestamptz,c uuid,ids uuid[]) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  v jsonb;
  n integer;
  app boolean:=c is not distinct from (select x.center_id from private.app_business_reader() x);
begin
  if c is null then raise exception '센터 누락' using errcode='GA002'; end if;
  if not app and private.business_access(t,c,'admin_cancel_booking') is null then
    raise exception '예약 관리 권한 필요' using errcode='GA004';
  end if;
  select coalesce(jsonb_object_agg(r.id,jsonb_build_object(
           'cancel_review',private.cancel_comparison(c,r.id,r.center_member_id,r.class_id,r.pass_id,r.warning),
           'warning_required',r.warning,'note_required',r.note_required)),'{}'::jsonb),count(*)
    into v,n
    from (select x.id,x.center_member_id,x.class_id,x.pass_id,app or t >= l.ends_at as note_required,
                 (p.revoked_at is not null or p.ends_on < (t at time zone 'Asia/Seoul')::date) as warning
            from app.bookings x join app.classes l on l.id=x.class_id and l.center_id=x.center_id
            join app.passes p on p.id=x.pass_id and p.center_id=x.center_id and p.center_member_id=x.center_member_id
           where x.id=any(ids) and x.center_id=c and x.status='confirmed') r;
  if n is distinct from cardinality(ids) then
    raise exception '확정 예약 대조 실패' using errcode='P0002';
  end if;
  return v;
end $$;
revoke all on function private.booking_review(timestamptz,uuid,uuid[]) from public;
grant execute on function private.booking_review(timestamptz,uuid,uuid[]) to gym_admin_read;

-- 4. X6와 X5. V22 본문에서 대조값을 한 번에 받는 부분만 바꾼다.
--    enable_seqscan=off: 회원 수가 적으면 계획기가 "금방 나올 것"으로 보고 예약 표를 앞에서부터 훑는다.
--    방금 예약한 회원은 표의 끝에 있어 그때마다 모든 센터의 예약을 지난다. 두 조회는 늘 인덱스로 찾게 한다.
create or replace function private.get_class_roster(p_now timestamptz,p_center_id uuid,p_class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path='' set enable_seqscan=off as $$
declare
  l record;
  rights text[];
  confirmed jsonb;
  waiting jsonb;
  reviews jsonb;
begin
  select a.permissions into rights from private.center_actor(p_now,p_center_id,'get_class_roster',null) a;
  if p_class_id is null then raise exception '회차 누락' using errcode='GA002'; end if;
  select x.id,x.class_type_id,x.starts_at,x.ends_at,x.cancel_closes_at into l
    from app.classes x where x.id=p_class_id and x.center_id=p_center_id;
  if not found then raise exception '대상 회차 없음' using errcode='GA004'; end if;
  if 'booking_manage'=any(rights) then
    reviews:=private.booking_review(p_now,p_center_id,array(select b.id from app.bookings b
      where b.center_id=p_center_id and b.class_id=l.id and b.status='confirmed'));
  end if;
  with roster as (
    select b.id,b.status,b.wait_no,jsonb_build_object(
      'booking_id',b.id,'center_member_id',m.id,'status',b.status,'wait_no',b.wait_no::text,'attendance',b.attendance,
      'name',case m.status
        when 'active' then (select u.name from app.members u where u.id=m.member_id)
        when 'withdrawn' then '탈퇴 회원'
        else (select s.name from app.member_snapshots s where s.center_id=m.center_id and s.center_member_id=m.id
               order by s.snapshot_no desc limit 1) end)
      || case when b.status='confirmed' and 'booking_manage'=any(rights)
              then jsonb_build_object('cancel_review',reviews->b.id::text->'cancel_review')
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

set role gym_admin_read;
create or replace function private.get_center_member(p_now timestamptz, p_center_id uuid, p_center_member_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' set enable_seqscan = off as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  m record;
  pr record;
  rights text[];
  v_passes jsonb;
  v_bookings jsonb;
  reviews jsonb;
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
  if 'booking_manage'=any(rights) then
    reviews:=private.booking_review(p_now,p_center_id,array(select b.id from app.bookings b
      where b.center_id=p_center_id and b.center_member_id=m.id and b.status='confirmed'));
  end if;
  select coalesce(jsonb_agg(
      jsonb_build_object('title',x.title,'starts_at',private.utc_text(x.starts_at),'ends_at',private.utc_text(x.ends_at),
                         'status',b.status,'attendance',b.attendance)
      || case when 'schedule_read'=any(rights) then jsonb_build_object('class_id',x.id) else '{}'::jsonb end
      || case when 'pass_read'=any(rights) then jsonb_build_object('pass_id',b.pass_id) else '{}'::jsonb end
      || case when 'booking_manage'=any(rights) then jsonb_build_object('booking_id',b.id) else '{}'::jsonb end
      || case when 'booking_manage'=any(rights) and b.status='confirmed'
              then reviews->b.id::text else '{}'::jsonb end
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

set role gym_deploy;
revoke create on schema private from gym_admin_read, gym_roster_read;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_admin_read, gym_roster_read to %I with inherit false, set false',current_user);
end $$;
