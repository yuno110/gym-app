-- 사용자 결정 2026-12-21. 17의 카드 노출과 13·14의 수업일별 선택 자격은 서로 다르다.
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 역할을 만들 수 있는 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

do $$
begin
  execute format('grant gym_deploy, gym_booking_read, gym_command_exec to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_booking_read;
grant create on schema core to gym_command_exec;
reset role;

-- 22·24·50 및 자동 승격 공통 검사. 수업일이 기간 안이어도 오늘이 시작일 전이면 아직 사용 불가.
set role gym_command_exec;
create or replace function core.check_booking(p_center_id uuid, p_center_member_id uuid, p_class_id uuid, p_pass_id uuid,
                                              p_mode text, p_exclude uuid, p_now timestamptz)
  returns text
  language plpgsql stable security invoker set search_path = '' as $$
declare
  l app.classes;
  p app.passes;
  v_day date;
  v_today date := (p_now at time zone 'Asia/Seoul')::date;
  v_seats integer;
begin
  select * into l from app.classes x where x.id = p_class_id and x.center_id = p_center_id;
  if l.id is null then
    return 'ACCESS_DENIED';
  end if;
  select * into p from app.passes x
   where x.id = p_pass_id and x.center_id = p_center_id and x.center_member_id = p_center_member_id;
  if p.id is null or not exists (select 1 from app.center_members cm where cm.id = p_center_member_id
                                    and cm.center_id = p_center_id and cm.status = 'active') then
    return 'ACCESS_DENIED';
  end if;
  if not l.is_visible then
    return 'ACCESS_DENIED';
  end if;
  if l.cancelled_at is not null then
    return 'STATE_CHANGED';
  end if;
  if exists (select 1 from app.bookings b where b.center_member_id = p_center_member_id and b.class_id = p_class_id
                                            and b.id is distinct from p_exclude and b.status in ('confirmed', 'waiting')) then
    return 'STATE_CHANGED';
  end if;
  if exists (select 1 from app.bookings b join app.classes h on h.center_id = b.center_id and h.id = b.class_id
              where b.center_member_id = p_center_member_id and b.id is distinct from p_exclude
                and (b.status = 'confirmed' or (b.status = 'waiting' and p_now < h.cancel_closes_at))
                and h.starts_at < l.ends_at and l.starts_at < h.ends_at) then
    return 'TIME_CONFLICT';
  end if;
  v_day := (l.starts_at at time zone 'Asia/Seoul')::date;
  if p.revoked_at is not null then
    return 'PASS_REVOKED';
  end if;
  if not exists (select 1 from app.pass_class_types t where t.pass_id = p.id and t.class_type_id = l.class_type_id) then
    return 'PASS_TYPE_MISMATCH';
  end if;
  if v_today < p.starts_on then
    return 'PASS_OUT_OF_PERIOD';
  end if;
  if p_mode = 'admin' then
    if v_day not between p.starts_on and p.ends_on then
      return case when p.ends_on < v_today then 'PASS_EXPIRED' else 'PASS_OUT_OF_PERIOD' end;
    end if;
  else
    if p.ends_on < v_today then
      return 'PASS_EXPIRED';
    end if;
    if v_day not between p.starts_on and p.ends_on then
      return 'PASS_OUT_OF_PERIOD';
    end if;
  end if;
  if exists (select 1 from app.pass_holds h where h.pass_id = p.id and h.cancelled_at is null
                                             and v_day between h.starts_on and h.effective_end) then
    return 'PASS_ON_HOLD';
  end if;
  if p.remaining_uses <= 0 then
    return 'PASS_EXHAUSTED';
  end if;
  if p_mode in ('automatic', 'admin') then
    return null;
  end if;
  if p_now < l.opens_at then
    return 'NOT_OPEN';
  end if;
  if p_now >= l.booking_closes_at then
    return 'BOOKING_CLOSED';
  end if;
  select pg_catalog.count(*)::integer into v_seats from app.bookings b
   where b.class_id = p_class_id and b.status = 'confirmed';
  if p_mode = 'member' and v_seats >= l.capacity then
    return 'CLASS_FULL';
  end if;
  if p_mode = 'wait' then
    if v_seats < l.capacity then
      return 'STATE_CHANGED';
    end if;
    if p_now >= l.cancel_closes_at
       or (select pg_catalog.count(*) from app.bookings b where b.class_id = p_class_id and b.status = 'waiting')
          >= l.wait_capacity then
      return 'WAITLIST_CLOSED';
    end if;
  end if;
  return null;
end $$;
reset role;

-- 13·14. 미만료인 권은 시작 전·소진도 선택지에 표시한다. 기간·잔여·홀딩·종류 사유를 그대로 검사한다.
set role gym_booking_read;
create or replace function private.class_card(p_now timestamptz, p_center_member_id uuid, p_class_id uuid) returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  l record;
  n record;
  v_today date := (p_now at time zone 'Asia/Seoul')::date;
  v_day date;
  v_valid_waits boolean;
  v_bid uuid;
  v_bstatus text;
  v_batt text;
  v_waiting integer;
  v_titles text[];
  v_choices jsonb := '[]'::jsonb;
  v_eligible boolean := false;
  v_action text;
begin
  select x.id, x.class_type_id, k.name class_type_name, x.title, x.description, x.instructor_name, x.starts_at,
         x.ends_at, x.capacity, x.wait_capacity, x.opens_at, x.booking_closes_at, x.cancel_closes_at, x.remind_at,
         x.cancelled_at into l
    from app.classes x join app.class_types k on k.center_id = x.center_id and k.id = x.class_type_id
   where x.id = p_class_id;
  if l.id is null then
    return null;
  end if;
  v_day := (l.starts_at at time zone 'Asia/Seoul')::date;
  v_valid_waits := p_now < l.cancel_closes_at;
  select b.id, b.status, b.attendance into v_bid, v_bstatus, v_batt from app.bookings b
   where b.class_id = l.id and b.center_member_id = p_center_member_id
     and (b.status = 'confirmed' or (b.status = 'waiting' and v_valid_waits));
  select * into n from private.class_counts(l.id, v_bid);
  v_waiting := case when v_valid_waits then n.waiting else 0 end;
  select coalesce(pg_catalog.array_agg(x.title order by x.starts_at, x.id), array[]::text[]) into v_titles
    from app.bookings o join app.classes x on x.id = o.class_id
   where o.center_member_id = p_center_member_id and o.class_id <> l.id
     and (o.status = 'confirmed' or (o.status = 'waiting' and p_now < x.cancel_closes_at))
     and x.starts_at < l.ends_at and l.starts_at < x.ends_at;
  if v_bid is null then
    select coalesce(pg_catalog.jsonb_agg(c.item order by c.ends_on, c.id), '[]'::jsonb), coalesce(pg_catalog.bool_or(c.ok), false)
      into v_choices, v_eligible
      from (
        select p.id, p.ends_on, pg_catalog.cardinality(r.reasons) = 0 ok, pg_catalog.jsonb_build_object(
                 'pass_id', p.id, 'name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
                 'remaining_uses', p.remaining_uses, 'cancels_left', p.cancels_left,
                 'eligible', pg_catalog.cardinality(r.reasons) = 0, 'reasons', pg_catalog.to_jsonb(r.reasons),
                 'blocked_hold', case when h.starts_on is not null then pg_catalog.jsonb_build_object(
                   'starts_on', h.starts_on, 'effective_end', h.effective_end) end,
                 'after_booking', case when pg_catalog.cardinality(r.reasons) = 0 and n.confirmed < l.capacity
                                       then p.remaining_uses - 1 end) item
          from app.passes p
          left join lateral (select hh.starts_on, hh.effective_end from app.pass_holds hh
                              where hh.pass_id = p.id and hh.cancelled_at is null
                                and v_day between hh.starts_on and hh.effective_end
                              order by hh.starts_on, hh.id limit 1) h on true
          cross join lateral (select pg_catalog.array_remove(array[
            case when not exists (select 1 from app.pass_class_types t
                                   where t.pass_id = p.id and t.class_type_id = l.class_type_id)
                 then 'PASS_TYPE_MISMATCH' end,
            case when v_today < p.starts_on or v_day not between p.starts_on and p.ends_on then 'PASS_OUT_OF_PERIOD' end,
            case when h.starts_on is not null then 'PASS_ON_HOLD' end,
            case when p.remaining_uses = 0 then 'PASS_EXHAUSTED' end], null) reasons) r
         where p.center_member_id = p_center_member_id and p.ends_on >= v_today) c;
  end if;
  v_action := case
    when l.cancelled_at is not null then 'cancelled'
    when v_bstatus = 'confirmed' and p_now >= l.starts_at then coalesce(v_batt, 'unchecked')
    when p_now >= l.ends_at then 'finished'
    when v_bid is not null then v_bstatus
    when p_now < l.opens_at then 'not_open'
    when p_now >= l.booking_closes_at then 'booking_closed'
    when pg_catalog.cardinality(v_titles) > 0 then 'conflict'
    when n.confirmed >= l.capacity and (v_waiting >= l.wait_capacity or not v_valid_waits) then 'waitlist_closed'
    when not v_eligible then 'need_pass'
    when n.confirmed >= l.capacity then 'join_waitlist'
    else 'book' end;
  return pg_catalog.jsonb_build_object(
    'class_id', l.id, 'class_type_id', l.class_type_id, 'class_type_name', l.class_type_name, 'title', l.title,
    'description', l.description, 'instructor_name', l.instructor_name,
    'starts_at', private.utc_text(l.starts_at), 'ends_at', private.utc_text(l.ends_at),
    'capacity', l.capacity, 'wait_capacity', l.wait_capacity,
    'opens_at', private.utc_text(l.opens_at), 'booking_closes_at', private.utc_text(l.booking_closes_at),
    'cancel_closes_at', private.utc_text(l.cancel_closes_at), 'remind_at', private.utc_text(l.remind_at),
    'cancelled_at', private.utc_text(l.cancelled_at),
    'confirmed_count', n.confirmed, 'waiting_count', v_waiting,
    'mine', case when v_bid is not null then pg_catalog.jsonb_build_object(
              'booking_id', v_bid, 'status', v_bstatus,
              'rank', case when v_bstatus = 'waiting' then n.rank_no end, 'attendance', v_batt) end,
    'conflict_titles', pg_catalog.to_jsonb(v_titles), 'action', v_action, 'choices', v_choices);
end $$;

-- 17. 아직 시작 전인 권을 포함해 종료일까지, 홀딩 관리 목록은 독립이다. 조회 시 소진일 계산과 원장·사용 이력은 유지한다.
create or replace function private.list_passes(p_now timestamptz, p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  d date := (p_now at time zone 'Asia/Seoul')::date;
  v jsonb;
  h jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  with owned as materialized (
    select p.id, p.name, p.kind, p.starts_on, p.ends_on, p.total_uses, p.remaining_uses, p.cancel_limit,
           p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left,
           private.pass_exhausted_on(p.id, p_now) exhausted
      from app.passes p where p.center_member_id = a.center_member_id and d <= p.ends_on
  ), cards as (
    select o.*, case when exists (select 1 from app.pass_holds s where s.pass_id = o.id and s.cancelled_at is null
                                                                  and d between s.starts_on and s.effective_end)
                       then 'on_hold'
                     when d < o.starts_on then 'upcoming'
                     when o.exhausted is not null then 'exhausted'
                     else 'active' end status
      from owned o
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'pass_id', c.id, 'name', c.name, 'kind', c.kind, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
           'total_uses', c.total_uses, 'remaining_uses', c.remaining_uses, 'cancel_limit', c.cancel_limit,
           'cancels_left', c.cancels_left, 'hold_days_limit', c.hold_days_limit, 'hold_days_left', c.hold_days_left,
           'hold_count_limit', c.hold_count_limit, 'holds_left', c.holds_left,
           'class_type_ids', (select coalesce(pg_catalog.jsonb_agg(t.class_type_id order by t.class_type_id), '[]'::jsonb)
                                from app.pass_class_types t where t.pass_id = c.id),
           'holds', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                       'hold_id', s.id, 'starts_on', s.starts_on, 'requested_end', s.requested_end,
                       'effective_end', s.effective_end, 'status', case
                         when s.cancelled_at is not null then 'cancelled'
                         when s.ended_early_at is not null then 'ended_early'
                         when d < s.starts_on then 'scheduled' when d <= s.effective_end then 'ongoing'
                         else 'ended' end) order by s.starts_on, s.id), '[]'::jsonb)
                       from app.pass_holds s where s.pass_id = c.id),
           'status', c.status, 'history', private.pass_entries(c.id))
           order by (c.status = 'active') desc, c.ends_on, c.id), '[]'::jsonb) into v
    from cards c;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'pass_id', s.pass_id, 'hold_id', s.id, 'starts_on', s.starts_on, 'requested_end', s.requested_end,
           'effective_end', s.effective_end, 'status', case when s.starts_on > d then 'scheduled' else 'ongoing' end)
           order by s.starts_on, s.id), '[]'::jsonb) into h
    from app.pass_holds s join app.passes p on p.id = s.pass_id
   where p.center_member_id = a.center_member_id and s.cancelled_at is null and s.ended_early_at is null
     and s.effective_end >= d;
  return pg_catalog.jsonb_build_object('passes', v, 'manageable_holds', h);
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_booking_read;
revoke create on schema core from gym_command_exec;
reset role;
do $$
begin
  execute format('grant gym_deploy, gym_booking_read, gym_command_exec to %I with inherit false, set false', current_user);
end $$;
