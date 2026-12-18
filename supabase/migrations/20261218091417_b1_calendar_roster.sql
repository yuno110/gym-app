-- 15와 X6은 조회 주체와 허용 열이 달라 소유자와 행 정책을 각각 둔다.
do $$
declare r text;
begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
  foreach r in array array['gym_calendar_read','gym_roster_read'] loop
    if not exists(select from pg_roles where rolname=r) then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif exists(select from pg_roles where rolname=r and
      (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication)) then
      raise exception 'invalid role %',r;
    end if;
  end loop;
end $$;
grant gym_calendar_read,gym_roster_read,gym_actor_check,gym_deploy to postgres with inherit false,set true;
set role gym_calendar_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_roster_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_actor_check;
grant execute on function private.check_actor(uuid,uuid,text,uuid) to gym_calendar_read,gym_roster_read;
grant execute on function private.is_session_registered(uuid) to gym_calendar_read;
grant execute on function private.is_session_admin(uuid) to gym_roster_read;
reset role;
set role gym_deploy;
grant usage on schema app,private to gym_calendar_read,gym_roster_read;
grant create on schema private to gym_calendar_read,gym_roster_read;
grant execute on function private.request_actor(),private.envelope_ok(jsonb),private.envelope_fail(text)
  to gym_calendar_read,gym_roster_read;
grant execute on function private.utc_text(timestamptz) to gym_roster_read;

grant select(center_id,id,starts_at,cancel_closes_at) on app.classes to gym_calendar_read,gym_roster_read;
grant select(class_type_id,ends_at) on app.classes to gym_roster_read;
grant select(center_id,class_id,center_member_id,status,attendance) on app.bookings to gym_calendar_read,gym_roster_read;
grant select(id,pass_id,wait_no) on app.bookings to gym_roster_read;

create policy calendar_lesson on app.classes for select to gym_calendar_read
  using(is_visible and private.is_session_registered(center_id));
create policy calendar_booking on app.bookings for select to gym_calendar_read
  using(exists(select from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',bookings.center_id) a
    where a.code is null and a.center_member_id=bookings.center_member_id)
    and exists(select from app.classes l where l.center_id=bookings.center_id and l.id=bookings.class_id
      and (bookings.status='confirmed' or (bookings.status='waiting' and statement_timestamp()<l.cancel_closes_at))));
create policy roster_lesson on app.classes for select to gym_roster_read
  using(private.is_session_admin(center_id));
-- 소속 확인은 같은 C와 L을 가진 classes의 강제 RLS를 거친다.
create policy roster_booking on app.bookings for select to gym_roster_read
  using(exists(select from app.classes l where l.center_id=bookings.center_id and l.id=bookings.class_id
    and (bookings.status='confirmed' or (bookings.status='waiting' and statement_timestamp()<l.cancel_closes_at))));
reset role;

set role gym_calendar_read;
create function private.get_calendar_from_session(c uuid,f date,u date) returns jsonb
language plpgsql stable security definer set search_path='' set jit=off as $$
declare a record; v jsonb;
begin
  select chk.code,chk.center_member_id into a from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',c) chk;
  if a.code='SESSION_INVALID' then return private.envelope_fail(a.code); end if;
  if c is null or f is null or u is null or f>=u or f<date '0001-01-01' or u>date '9999-12-31' then
    return private.envelope_fail('INVALID_INPUT'); end if;
  if a.code is not null then return private.envelope_fail(a.code); end if;

  with marks as (
    select distinct (l.starts_at at time zone 'Asia/Seoul')::date as day,
      coalesce(b.attendance,b.status) as mark
    from app.bookings b join app.classes l on l.center_id=b.center_id and l.id=b.class_id
    where b.center_id=c and b.center_member_id=a.center_member_id
      and l.starts_at>=f::timestamp at time zone 'Asia/Seoul'
      and l.starts_at<u::timestamp at time zone 'Asia/Seoul'
  ), days as (
    select day,(array_agg(mark order by array_position(array['present','absent','confirmed','waiting'],mark)))[1:3] as marks
    from marks group by day
  )
  select coalesce(jsonb_agg(jsonb_build_object('day',day,'marks',marks) order by day),'[]') into v from days;
  return private.envelope_ok(v);
end $$;
grant execute on function private.get_calendar_from_session(uuid,date,date) to authenticated;
reset role;

set role gym_roster_read;
create function private.get_class_roster_from_session(c uuid,l uuid) returns jsonb
language plpgsql stable security definer set search_path='' set jit=off as $$
declare e text; v jsonb;
begin
  select a.code into e from private.request_actor() r,private.check_actor(r.user_id,r.session_id,'admin',c) a;
  if e='SESSION_INVALID' then return private.envelope_fail(e); end if;
  if c is null or l is null then return private.envelope_fail('INVALID_INPUT'); end if;
  if e is not null then return private.envelope_fail(e); end if;

  select jsonb_build_object('class_id',x.id,'class_type_id',x.class_type_id,
    'starts_at',private.utc_text(x.starts_at),'ends_at',private.utc_text(x.ends_at),
    'confirmed',coalesce(s.confirmed,'[]'),'waiting',coalesce(s.waiting,'[]'))
  into v from app.classes x cross join lateral (
    select jsonb_agg(item order by id) filter(where status='confirmed') as confirmed,
      jsonb_agg(item order by wait_no) filter(where status='waiting') as waiting
    from (
      select b.id,b.status,b.wait_no,jsonb_build_object('booking_id',b.id,'center_member_id',b.center_member_id,
        'pass_id',b.pass_id,'status',b.status,'wait_no',b.wait_no::text,'attendance',b.attendance) as item
      from app.bookings b where b.center_id=x.center_id and b.class_id=x.id
    ) rows_for_class
  ) s where x.center_id=c and x.id=l;
  if v is null then return private.envelope_fail('ACCESS_DENIED'); end if;
  return private.envelope_ok(v);
end $$;
grant execute on function private.get_class_roster_from_session(uuid,uuid) to authenticated;
reset role;

set role gym_deploy;
revoke create on schema private from gym_calendar_read,gym_roster_read;
create function api.get_calendar(center_id uuid,from_date date,until_date date) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.get_calendar_from_session($1,$2,$3)
$$;
create function api.get_class_roster(center_id uuid,class_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.get_class_roster_from_session($1,$2)
$$;
grant execute on function api.get_calendar(uuid,date,date),api.get_class_roster(uuid,uuid) to authenticated;
reset role;
grant gym_calendar_read,gym_roster_read,gym_actor_check,gym_deploy to postgres with inherit false,set false;
notify pgrst,'reload schema';
