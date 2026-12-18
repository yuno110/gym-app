-- 작업 9. 역할 재사용은 로컬 reset에서만 기존 속성을 확인한 뒤 허용한다.
do $$
declare r text;
begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
  foreach r in array array['gym_pass_read','gym_pass_admin','gym_past_pass','gym_history_read'] loop
    if not exists(select from pg_roles where rolname=r) then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif exists(select from pg_roles where rolname=r and
      (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb)) then
      raise exception 'invalid role %',r;
    end if;
  end loop;
end $$;
grant gym_pass_read,gym_pass_admin,gym_past_pass,gym_history_read,gym_actor_check,gym_notify,gym_deploy,gym_class_read
  to postgres with inherit false,set true;
set role gym_pass_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_pass_admin;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_past_pass;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_history_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_deploy;
grant usage on schema app,private to gym_pass_read,gym_pass_admin,gym_past_pass,gym_history_read;
grant create on schema private to gym_pass_read,gym_pass_admin,gym_past_pass,gym_history_read,gym_class_read;
grant execute on function private.request_actor() to gym_pass_read,gym_pass_admin,gym_past_pass,gym_history_read;
grant execute on function private.envelope_ok(jsonb),private.envelope_fail(text) to gym_pass_read,gym_pass_admin;
reset role;
set role gym_actor_check;
grant execute on function private.check_actor(uuid,uuid,text,uuid) to gym_pass_read,gym_pass_admin,gym_past_pass,gym_history_read;
grant execute on function private.is_session_admin(uuid) to gym_pass_admin;
reset role;
set role gym_deploy;
grant select(kind,starts_on,ends_on,total_uses) on app.passes to gym_notify;
grant create on schema core to gym_notify;
reset role;
set role gym_notify;
create or replace function core.notify(p_center_id uuid, p_member_id uuid, p_kind text, p_source_id uuid,
                            p_registration_result text, p_class_id uuid, p_pass_id uuid, p_announcement_id uuid)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_center_name text;
  v_m uuid;
  v_active boolean;
  v_title text;
  v_body text;
  v_class_date date;
  v_at timestamp;
  v_when text;
  v_code integer;
  v_push boolean;
  b record;
  l record;
  p record;
  g record;
begin
  if p_center_id is null or p_member_id is null or p_kind is null or p_source_id is null then
    raise exception 'notify: 필수 인자 없음' using errcode = '22023';
  end if;
  if p_kind not in ('registration', 'disconnected', 'booked', 'promoted', 'booking_cancelled', 'wait_ended',
                    'class_cancelled', 'pass_issued', 'pass_changed') then
    raise exception 'notify: 이 단계에서 지원하지 않는 종류 %', p_kind using errcode = '22023';
  end if;
  -- 종류별 필수 묶음 외 참조는 NULL(04:542)
  if p_announcement_id is not null
     or (p_kind = 'registration') <> (p_registration_result is not null)
     or (p_registration_result is not null and p_registration_result not in ('approved', 'rejected'))
     or (p_kind in ('booked', 'promoted', 'booking_cancelled', 'wait_ended', 'class_cancelled')) <> (p_class_id is not null)
     or (p_kind in ('pass_issued', 'pass_changed')) <> (p_pass_id is not null) then
    raise exception 'notify: % 의 참조 묶음이 맞지 않음', p_kind using errcode = '22023';
  end if;

  v_key := p_kind || ':' || p_source_id::text;
  select n.id into v_id from app.notifications n where n.member_id = p_member_id and n.event_key = v_key;
  if found then
    return v_id;
  end if;

  if not exists (select 1 from app.members m where m.id = p_member_id) then
    raise exception 'notify: 수신 회원 없음' using errcode = 'GT500';
  end if;
  select c.name into v_center_name from app.centers c where c.id = p_center_id;
  if not found then
    raise exception 'notify: 발생 센터 없음' using errcode = 'GT500';
  end if;

  if p_kind = 'registration' then
    if not exists (select 1 from app.join_requests j where j.center_id = p_center_id and j.member_id = p_member_id
                                                    and j.status = p_registration_result) then
      raise exception 'notify: 등록 결과의 원인(06 결정)이 없음' using errcode = 'GT500';
    end if;
    v_active := true;
    v_title := case p_registration_result when 'approved' then '등록 승인' else '등록 거절' end;
    v_body := v_center_name || ' 등록이 ' || case p_registration_result when 'approved' then '승인' else '거절' end || '됐어요.';
  elsif p_kind = 'disconnected' then
    if not exists (select 1 from app.center_members cm where cm.center_id = p_center_id and cm.member_id = p_member_id
                                                       and cm.status = 'disconnected') then
      raise exception 'notify: 해제 원인(08 disconnected)이 없음' using errcode = 'GT500';
    end if;
    v_active := true;
    v_title := '연결 해제';
    v_body := v_center_name || ' 연결이 해제됐어요.';
  elsif p_kind in ('booked', 'promoted', 'booking_cancelled', 'wait_ended') then
    select bk.center_member_id, bk.class_id, bk.status, bk.confirmed_at, bk.confirmed_via into b
      from app.bookings bk where bk.center_id = p_center_id and bk.id = p_source_id;
    if not found or b.class_id <> p_class_id then
      raise exception 'notify: 예약 원인이 없거나 회차가 다름' using errcode = 'GT500';
    end if;
    if not coalesce(case p_kind
         when 'booked' then b.status = 'confirmed' and b.confirmed_via in ('member', 'admin')
         when 'promoted' then b.status = 'confirmed' and b.confirmed_via = 'automatic'
         when 'booking_cancelled' then b.status = 'cancelled' and b.confirmed_at is not null
         else b.status in ('expired', 'cancelled') and b.confirmed_at is null end, false) then
      raise exception 'notify: % 와 예약 상태가 맞지 않음', p_kind using errcode = 'GT500';
    end if;
    v_m := b.center_member_id;
  elsif p_kind = 'class_cancelled' then
    if p_source_id <> p_class_id then
      raise exception 'notify: 폐강 원인은 회차 id' using errcode = 'GT500';
    end if;
    if not exists (select 1 from app.classes x where x.center_id = p_center_id and x.id = p_class_id and x.cancelled_at is not null) then
      raise exception 'notify: 폐강되지 않은 회차' using errcode = 'GT500';
    end if;
    select bk.center_member_id into v_m
      from app.bookings bk join app.center_members cm on cm.center_id = bk.center_id and cm.id = bk.center_member_id
     where bk.center_id = p_center_id and bk.class_id = p_class_id and cm.member_id = p_member_id
     order by bk.id limit 1;
    if v_m is null then
      raise exception 'notify: 폐강 회차에 수신자의 예약·대기가 없음' using errcode = 'GT500';
    end if;
  else  -- pass_issued, pass_changed: 원인 = 대표 19.id
    select lg.kind into g from app.pass_ledger lg
     where lg.center_id = p_center_id and lg.id = p_source_id and lg.pass_id = p_pass_id;
    if not found or not coalesce(case p_kind when 'pass_issued' then g.kind = 'issue'
                                    else g.kind in ('adjust', 'change_end', 'revoke', 'hold_cancel') end, false) then
      raise exception 'notify: 수강권 원인(19)이 없거나 종류가 맞지 않음' using errcode = 'GT500';
    end if;
    select ps.center_member_id, ps.name, ps.kind, ps.starts_on, ps.ends_on, ps.total_uses into p from app.passes ps where ps.center_id = p_center_id and ps.id = p_pass_id;
    v_m := p.center_member_id;
  end if;

  if p_kind not in ('registration', 'disconnected') then
    -- 원인의 M 이 수신자 N 의 것인지(아니면 불변식 오류), 그 M 이 active 인지(아니면 0건)
    if not exists (select 1 from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m
                                                       and cm.member_id = p_member_id) then
      raise exception 'notify: 원인의 센터 회원이 수신자와 다름' using errcode = 'GT500';
    end if;
    v_active := exists (select 1 from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m
                                                            and cm.member_id = p_member_id and cm.status = 'active');
    if not v_active then
      return null;
    end if;
    if p_class_id is not null then
      select x.title, x.starts_at into l from app.classes x where x.center_id = p_center_id and x.id = p_class_id;
      v_at := l.starts_at at time zone 'Asia/Seoul';
      v_class_date := v_at::date;
      v_when := pg_catalog.to_char(v_at, 'FMMM"월" FMDD"일"') || ' ('
                || (array['일', '월', '화', '수', '목', '금', '토'])[pg_catalog.date_part('dow', v_at)::integer + 1]
                || ') ' || pg_catalog.to_char(v_at, 'HH24:MI') || ' ' || l.title;
      v_title := case p_kind when 'booked' then '예약 확정' when 'promoted' then '대기 예약 확정'
                             when 'booking_cancelled' then '예약 취소' when 'wait_ended' then '대기 종료' else '수업 폐강' end;
      v_body := v_when || case p_kind when 'booked' then ' 예약이 확정됐어요.' when 'promoted' then ' 대기가 예약으로 확정됐어요.'
                                      when 'booking_cancelled' then ' 예약이 취소됐어요.' when 'wait_ended' then ' 대기가 끝났어요.'
                                      else ' 수업이 폐강됐어요.' end;
    else
      v_code := pg_catalog.ascii(pg_catalog.right(p.name, 1));
      v_title := case p_kind when 'pass_issued' then '새 수강권' else '수강권 변경' end;
      v_body := p.name || case when p_kind = 'pass_changed' then ' 정보가 바뀌었어요.'
                               when v_code between 44032 and 55203 and (v_code - 44032) % 28 = 0 then '가 등록됐어요.'
                               when v_code between 44032 and 55203 then '이 등록됐어요.'
                               else '이(가) 등록됐어요.' end;
      if p_kind='pass_issued' then
        v_body := v_body || ' ' || case p.kind when 'count' then '횟수권 '||p.total_uses||'회' else '기간권 무제한' end
          || ' (' || to_char(p.starts_on,'YYYY-MM-DD') || ' ~ ' || to_char(p.ends_on,'YYYY-MM-DD') || ')';
      end if;
    end if;
  end if;

  insert into app.notifications (member_id, center_id, kind, event_key, title, body, registration_result,
                                 class_id, class_date, pass_id)
  values (p_member_id, p_center_id, p_kind, v_key, v_title, v_body, p_registration_result,
          p_class_id, v_class_date, p_pass_id)
  returning id into v_id;

  select m.push_enabled into v_push from app.members m where m.id = p_member_id;
  if v_push and coalesce((select np.enabled from app.notification_preferences np
                           where np.member_id = p_member_id and np.kind = p_kind), true) then
    insert into app.push_outbox (member_id, notification_id, device_id, available_at)
    select p_member_id, v_id, d.id, pg_catalog.clock_timestamp()
      from app.push_devices d
     where d.member_id = p_member_id and private.member_session_valid(p_member_id, d.session_id)
     order by d.id;
  end if;
  return v_id;
end $$;
comment on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) is
  '21 알림과 적격 기기별 24 생성(05:312-327). 작업 6 지원 9종. 호출자는 C 잠금 아래 업무 거래 안에서 부른다';
revoke all on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) from public, anon, authenticated, service_role;
reset role;
set role gym_deploy;
revoke create on schema core from gym_notify;

-- 14행 전체는 apply_ledger의 이전/이후 행 대조와 잠금에 필요하다.
grant select(id,center_id) on app.class_types to gym_command_exec;
grant select(id,center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,revoked_at,total_uses,
  remaining_uses,cancel_limit,cancels_left,hold_days_limit,hold_days_left,hold_count_limit,holds_left,
  exhausted_on,limit_unit,limit_count,created_at,updated_at) on app.passes to gym_command_exec;
grant insert(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,total_uses,remaining_uses,
  cancel_limit,cancels_left,hold_days_limit,hold_days_left,hold_count_limit,holds_left),
  update(exhausted_on) on app.passes to gym_command_exec;
grant insert(center_id,pass_id,class_type_id) on app.pass_class_types to gym_command_exec;
grant insert(center_id,pass_id,booking_id,hold_id,entry_no,kind,total_delta,uses_delta,cancels_delta,
  hold_days_delta,holds_delta,old_end,new_end,actor_kind,admin_id,reason_code,note),
  select(id,pass_id,entry_no,total_delta,uses_delta,cancels_delta,hold_days_delta,holds_delta,created_at)
  on app.pass_ledger to gym_command_exec;
create policy issue_kind on app.class_types for select to gym_command_exec
  using(exists(select from private.pending_commands q where q.center_id=class_types.center_id and q.operation='issue_pass'));
create policy issue_insert on app.passes for insert to gym_command_exec
  with check(exists(select from private.pending_commands q join app.center_members m on m.center_id=q.center_id
    where q.center_id=passes.center_id and q.operation='issue_pass' and q.actor_id=issued_by
      and m.id=center_member_id and m.status='active' and m.id=(q.arguments->>'center_member_id')::uuid));
create policy issue_read on app.passes for select to gym_command_exec
  using(exists(select from private.pending_commands q where q.center_id=passes.center_id and q.operation='issue_pass'
    and q.actor_id=issued_by and passes.center_member_id=(q.arguments->>'center_member_id')::uuid));
create policy issue_exhaust on app.passes for update to gym_command_exec
  using(exists(select from private.pending_commands q where q.center_id=passes.center_id and q.operation='issue_pass'
    and q.actor_id=issued_by and passes.center_member_id=(q.arguments->>'center_member_id')::uuid));
create policy issue_types on app.pass_class_types for insert to gym_command_exec
  with check(exists(select from app.passes p where p.id=pass_id and p.center_id=pass_class_types.center_id));
create policy issue_entry on app.pass_ledger for insert to gym_command_exec
  with check(kind='issue' and actor_kind='admin' and exists(select from app.passes p
    where p.id=pass_id and p.center_id=pass_ledger.center_id and p.issued_by=admin_id));
create policy issue_entries on app.pass_ledger for select to gym_command_exec
  using(exists(select from app.passes p where p.id=pass_id and p.center_id=pass_ledger.center_id));
create policy exhaustion_booking on app.bookings for select to gym_command_exec
  using(status='confirmed' and exists(select from app.passes p where p.id=pass_id and p.center_id=bookings.center_id));

-- 거래 t의 미래 확정 여부와 실제 원장 기록일을 구분한다.
create function core.refresh_exhaustion(pid uuid,t timestamptz) returns date
language plpgsql volatile security invoker set search_path='' as $$
declare p app.passes; last_start timestamptz; exhausted date;
begin
  select * into strict p from app.passes where id=pid for no key update;
  if p.remaining_uses=0 then
    select max(l.starts_at) into last_start from app.bookings b join app.classes l on l.id=b.class_id
      and l.center_id=b.center_id where b.pass_id=pid and b.status='confirmed';
    if last_start is null or last_start<=t then
      select (created_at at time zone 'Asia/Seoul')::date into strict exhausted from (
        select entry_no,created_at,uses_delta,sum(uses_delta) over(order by entry_no) balance
        from app.pass_ledger where pass_id=pid
      ) z where balance=0 and (entry_no=1 or uses_delta<0) order by entry_no desc limit 1;
      exhausted:=greatest(exhausted,(last_start at time zone 'Asia/Seoul')::date);
    end if;
  end if;
  if p.exhausted_on is distinct from exhausted then
    update app.passes set exhausted_on=exhausted where id=pid;
    if not found then raise exception 'exhaustion write' using errcode='GT500'; end if;
  end if;
  return exhausted;
end $$;

create function core.issue_pass_input(x jsonb) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare ids uuid[]; key text; n int;
begin
  x:=jsonb_build_object('total_uses',null,'cancel_limit',null)||x;
  if x-array['center_member_id','name','kind','starts_on','ends_on','total_uses','cancel_limit',
    'hold_days_limit','hold_count_limit','class_type_ids']<>'{}'
    or jsonb_typeof(x->'class_type_ids') is distinct from 'array' then
    raise exception 'issue keys' using errcode='GT400';
  end if;
  foreach key in array array['center_member_id','name','kind','starts_on','ends_on'] loop
    if jsonb_typeof(x->key) is distinct from 'string' then raise exception 'text' using errcode='GT400'; end if;
  end loop;
  foreach key in array array['total_uses','cancel_limit','hold_days_limit','hold_count_limit'] loop
    if key in ('total_uses','cancel_limit') and x->key='null' then continue; end if;
    if jsonb_typeof(x->key) is distinct from 'number' or (x->>key)::integer<0 then
      raise exception 'limit' using errcode='GT400';
    end if;
  end loop;
  select array_agg(v::uuid order by v::uuid),count(distinct v::uuid) into ids,n
    from jsonb_array_elements_text(x->'class_type_ids') v;
  if n=0 or n<>cardinality(ids) or x->>'name' !~ '[^[:space:]]' or x->>'kind' not in ('count','unlimited')
     or (x->>'kind'='count')<>(x->>'total_uses' is not null)
     or x->>'starts_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or x->>'ends_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or (x->>'starts_on')::date>(x->>'ends_on')::date then raise exception 'issue' using errcode='GT400'; end if;
  return x||jsonb_build_object('class_type_ids',ids,'center_member_id',(x->>'center_member_id')::uuid);
end $$;

create function core.issue_pass(q uuid,c uuid,k text,a uuid,t timestamptz,x jsonb) returns jsonb
language plpgsql volatile security invoker set search_path='' as $$
declare
  m uuid:=(x->>'center_member_id')::uuid; n uuid; p app.passes; entry uuid;
  uses int:=(x->>'total_uses')::int; cancels int:=(x->>'cancel_limit')::int;
  days int:=(x->>'hold_days_limit')::int; holds int:=(x->>'hold_count_limit')::int;
begin
  select member_id into n from app.center_members where center_id=c and id=m and status='active';
  if n is null or exists(select from jsonb_array_elements_text(x->'class_type_ids') v
    where not exists(select from app.class_types where center_id=c and id=v::uuid)) then
    return '{"code":"ACCESS_DENIED"}';
  end if;
  insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,total_uses,remaining_uses,
    cancel_limit,cancels_left,hold_days_limit,hold_days_left,hold_count_limit,holds_left)
    values(c,m,a,x->>'name',x->>'kind',(x->>'starts_on')::date,(x->>'ends_on')::date,
      uses,uses,cancels,cancels,days,days,holds,holds) returning * into p;
  insert into app.pass_class_types(center_id,pass_id,class_type_id)
    select c,p.id,v::uuid from jsonb_array_elements_text(x->'class_type_ids') v;
  entry:=core.apply_ledger(k,a,'issue',null,null,'issue',null,null,p);
  perform core.refresh_exhaustion(p.id,t);
  perform core.notify(c,n,'pass_issued',entry,null,null,p.id,null);
  return jsonb_build_object('code','OK','ref',p.id);
end $$;
grant execute on function core.issue_pass_input(jsonb),core.issue_pass(uuid,uuid,text,uuid,timestamptz,jsonb),
  core.apply_ledger(text,uuid,text,uuid,uuid,text,text,app.passes,app.passes),
  core.refresh_exhaustion(uuid,timestamptz) to gym_command_exec;
insert into private.command_operations(operation,actor_kind,required_role,normalizer,handler,result_key)
  values('issue_pass','admin','admin','core.issue_pass_input(jsonb)','core.issue_pass(uuid,uuid,text,uuid,timestamptz,jsonb)','pass_id');

create function api.issue_pass(center_id uuid,center_member_id uuid,name text,kind text,starts_on date,ends_on date,
  total_uses int,cancel_limit int,hold_days_limit int,hold_count_limit int,class_type_ids uuid[],request_id uuid)
returns jsonb language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('issue_pass',$12,$1,jsonb_build_object(
    'center_member_id',$2,'name',$3,'kind',$4,'starts_on',$5,'ends_on',$6,'total_uses',$7,
    'cancel_limit',$8,'hold_days_limit',$9,'hold_count_limit',$10,'class_type_ids',$11))
$$;
grant execute on function api.issue_pass(uuid,uuid,text,text,date,date,int,int,int,int,uuid[],uuid) to authenticated;

-- 세션의 M과 미회수 권만 읽는다. 지난 회수권과 이력의 조인은 별도 소유자다.
grant select(id,center_id,center_member_id) on app.passes to gym_pass_read,gym_history_read;
grant select(id) on app.passes to gym_past_pass;
create policy owned_pass on app.passes for select to gym_pass_read,gym_history_read
  using(revoked_at is null and exists(select from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',passes.center_id) a
    where a.center_member_id=passes.center_member_id));
grant select(name,kind,starts_on,ends_on,total_uses,remaining_uses,cancel_limit,cancels_left,
  hold_days_limit,hold_days_left,hold_count_limit,holds_left,exhausted_on) on app.passes to gym_pass_read;
grant select(kind,cancel_limit) on app.passes to gym_class_read;
grant select(center_id,pass_id,class_type_id) on app.pass_class_types to gym_pass_read,gym_pass_admin;
grant select(center_id,pass_id,id,starts_on,requested_end,effective_end,cancelled_at,ended_early_at)
  on app.pass_holds to gym_pass_read,gym_pass_admin;
create policy pass_types_read on app.pass_class_types for select to gym_pass_read,gym_pass_admin
  using(exists(select from app.passes p where p.id=pass_id and p.center_id=pass_class_types.center_id));
create policy pass_holds_read on app.pass_holds for select to gym_pass_read,gym_pass_admin
  using(exists(select from app.passes p where p.id=pass_id and p.center_id=pass_holds.center_id));
grant select(center_id,pass_id,booking_id,kind,entry_no,created_at,uses_delta) on app.pass_ledger to gym_history_read,gym_pass_admin;
create policy pass_entries on app.pass_ledger for select to gym_history_read,gym_pass_admin
  using(kind in ('debit','refund','adjust') and exists(select from app.passes p
    where p.id=pass_id and p.center_id=pass_ledger.center_id));
grant select(center_id,pass_id,id,class_id,status) on app.bookings to gym_history_read;
grant select(center_id,center_member_id,pass_id,class_id) on app.bookings to gym_past_pass;
grant select(center_id,id,is_visible,starts_at) on app.classes to gym_history_read;
grant select(center_id,id) on app.classes to gym_past_pass;
grant select(title,ends_at) on app.classes to gym_history_read;
create policy history_booking on app.bookings for select to gym_history_read
  using(status in ('confirmed','cancelled') and exists(select from app.pass_ledger g
    where g.center_id=bookings.center_id and g.pass_id=bookings.pass_id and g.booking_id=bookings.id
      and g.kind in ('debit','refund'))
    and exists(select from app.passes p where p.id=bookings.pass_id and p.center_member_id=bookings.center_member_id));
create policy history_lesson on app.classes for select to gym_history_read
  using(is_visible and exists(select from app.bookings b where b.center_id=classes.center_id and b.class_id=classes.id));
grant select(name) on app.passes to gym_past_pass;
create policy past_lesson on app.classes for select to gym_past_pass
  using(is_visible and starts_at<=statement_timestamp() and exists(select from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',classes.center_id) a where a.code is null));
create policy past_booking on app.bookings for select to gym_past_pass
  using(status='confirmed' and exists(select from app.classes l where l.id=class_id and l.center_id=bookings.center_id)
    and exists(select from private.request_actor() r, private.check_actor(r.user_id,r.session_id,'registered',bookings.center_id) a
      where a.center_member_id=bookings.center_member_id));
create policy past_name on app.passes for select to gym_past_pass
  using(revoked_at is not null and exists(select from app.bookings b where b.center_id=passes.center_id
    and b.center_member_id=passes.center_member_id and b.pass_id=passes.id));

-- X5의 현재 프로필 및 종료 사본. 회원 조회 정책과 공유하지 않는다.
grant select(id,center_id,member_id,status) on app.center_members to gym_pass_admin;
grant select(id,name,phone,birth_date,gender) on app.members to gym_pass_admin;
grant select(center_id,center_member_id,snapshot_no,name,phone,birth_date,gender) on app.member_snapshots to gym_pass_admin;
grant select(id,center_id,center_member_id,revoked_at,name,kind,starts_on,ends_on,total_uses,remaining_uses,
  cancel_limit,cancels_left,hold_days_limit,hold_days_left,hold_count_limit,holds_left) on app.passes to gym_pass_admin;
grant select(id,center_id,center_member_id,class_id,pass_id,status,attendance) on app.bookings to gym_pass_admin;
grant select(id,center_id,starts_at,ends_at,is_visible,title) on app.classes to gym_pass_admin;
create policy admin_cm on app.center_members for select to gym_pass_admin using(private.is_session_admin(center_id));
create policy admin_profile on app.members for select to gym_pass_admin
  using(exists(select from app.center_members m where m.member_id=members.id and m.status='active'));
create policy admin_previous on app.member_snapshots for select to gym_pass_admin
  using(exists(select from app.center_members m where m.id=center_member_id and m.center_id=member_snapshots.center_id
    and m.status<>'active'));
create policy admin_pass on app.passes for select to gym_pass_admin using(private.is_session_admin(center_id));
create policy admin_booking on app.bookings for select to gym_pass_admin using(private.is_session_admin(center_id));
create policy admin_lesson on app.classes for select to gym_pass_admin using(private.is_session_admin(center_id));

-- 마지막 차감·조정으로 0이 된 날짜. 0회 발급은 거래 안에서 소진일이 이미 기록된다.
grant select(pass_id,kind,uses_delta,entry_no,created_at) on app.pass_ledger to gym_class_read;
create policy zero_event on app.pass_ledger for select to gym_class_read
  using(kind in ('issue','adjust','debit') and exists(select from app.passes p where p.id=pass_id and p.remaining_uses=0));
reset role;
set role gym_class_read;
create function private.pass_zero_day(pid uuid) returns date language sql stable security definer set search_path='' as $$
  select (created_at at time zone 'Asia/Seoul')::date from app.pass_ledger
  where pass_id=pid and (kind='issue' or uses_delta<0) order by entry_no desc limit 1
$$;
grant execute on function private.pass_zero_day(uuid) to gym_pass_read;
create or replace function private.list_classes_from_session(c uuid,d date) returns jsonb
  language plpgsql stable security definer set search_path='' set jit=off as $$
declare
  t timestamptz := statement_timestamp();
  today date := (t at time zone 'Asia/Seoul')::date;
  a record; v jsonb;
begin
  select chk.code,chk.center_member_id into a from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',c) chk;
  if a.code='SESSION_INVALID' then return private.envelope_fail(a.code); end if;
  if c is null or d is null or d not between date '0001-01-01' and date '9999-12-30' then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if a.code is not null then return private.envelope_fail(a.code); end if;
  with mine as (
    select b.id,b.class_id,b.status,b.attendance,b.pass_id,x.starts_at,x.ends_at,x.title
    from app.bookings b join app.classes x on x.center_id=b.center_id and x.id=b.class_id
    where b.center_id=c and b.center_member_id=a.center_member_id and x.is_visible
      and (b.status='confirmed' or (b.status='waiting' and x.cancel_closes_at>t))
  ), cards as (
    select l.id,l.starts_at,jsonb_build_object(
      'class_id',l.id,'class_type_id',l.class_type_id,'class_type_name',k.name,'title',l.title,
      'description',l.description,'instructor_name',l.instructor_name,'capacity',l.capacity,'wait_capacity',l.wait_capacity,
      'starts_at',to_char(l.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'ends_at',to_char(l.ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'opens_at',to_char(l.opens_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'booking_closes_at',to_char(l.booking_closes_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'cancel_closes_at',to_char(l.cancel_closes_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'remind_at',to_char(l.remind_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'cancelled_at',to_char(l.cancelled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'confirmed_count',num.confirmed,'waiting_count',num.waiting,
      'mine',case when b.id is not null then jsonb_build_object('booking_id',b.id,'status',b.status,
        'rank',num.position_no,'attendance',b.attendance) end,
      'conflict_titles',clash.titles,'choices',coalesce(opts.items,'[]'::jsonb),
      'action',case
        when l.cancelled_at is not null then 'cancelled'
        when b.status='confirmed' and t>=l.starts_at then coalesce(b.attendance,'unchecked')
        when t>=l.ends_at then 'finished'
        when b.id is not null then b.status
        when t<l.opens_at then 'not_open'
        when t>=l.booking_closes_at then 'booking_closed'
        when cardinality(clash.titles)>0 then 'conflict'
        when num.confirmed>=l.capacity and (num.waiting>=l.wait_capacity or t>=l.cancel_closes_at) then 'waitlist_closed'
        when not coalesce(opts.eligible,false) then 'need_pass'
        when num.confirmed>=l.capacity then 'join_waitlist' else 'book' end) card
    from app.classes l join app.class_types k on k.center_id=l.center_id and k.id=l.class_type_id
    left join mine b on b.class_id=l.id
    cross join lateral private.class_counts(c,l.id) num
    cross join lateral (select array(select x.title from mine x where x.class_id<>l.id
      and x.starts_at<l.ends_at and l.starts_at<x.ends_at order by x.starts_at,x.class_id) titles) clash
    cross join lateral (
      select bool_or(cardinality(r.reasons)=0) eligible,jsonb_agg(jsonb_build_object(
        'pass_id',p.id,'name',p.name,'starts_on',p.starts_on,'ends_on',p.ends_on,
        'remaining_uses',p.remaining_uses,'cancels_left',p.cancels_left,'eligible',cardinality(r.reasons)=0,
        'reasons',r.reasons,'blocked_hold',case when h.starts_on is not null then
          jsonb_build_object('starts_on',h.starts_on,'effective_end',h.effective_end) end,
        'after_booking',case when cardinality(r.reasons)=0 and num.confirmed<l.capacity then p.remaining_uses-1 end)
        order by p.ends_on,p.id) items
      from app.passes p left join app.pass_holds h on h.center_id=c and h.pass_id=p.id
        and h.cancelled_at is null and d between h.starts_on and h.effective_end
      cross join lateral (select array_remove(array[
        case when not exists(select from app.pass_class_types pt where pt.center_id=c and pt.pass_id=p.id
          and pt.class_type_id=l.class_type_id) then 'PASS_TYPE_MISMATCH' end,
        case when d not between p.starts_on and p.ends_on then 'PASS_OUT_OF_PERIOD' end,
        case when h.starts_on is not null then 'PASS_ON_HOLD' end,
        case when p.remaining_uses=0 then 'PASS_EXHAUSTED' end],null) reasons) r
      where b.id is null and p.center_id=c and p.center_member_id=a.center_member_id and p.revoked_at is null
        and p.ends_on>=today and (p.remaining_uses is distinct from 0 or
          coalesce(p.exhausted_on,greatest(private.pass_zero_day(p.id),(select (max(z.starts_at) at time zone 'Asia/Seoul')::date
            from mine z where z.pass_id=p.id and z.status='confirmed')),today)>today-30)
    ) opts
    where l.center_id=c and l.is_visible and l.starts_at>=d::timestamp at time zone 'Asia/Seoul'
      and l.starts_at<(d+1)::timestamp at time zone 'Asia/Seoul'
  )
  select coalesce(jsonb_agg(card order by starts_at,id),'[]'::jsonb) into v from cards;
  return private.envelope_ok(v);
end $$;

reset role;
set role gym_past_pass;
create function private.past_name(l uuid) returns text language sql stable security definer set search_path='' as $$
  select p.name from app.bookings b join app.passes p on p.id=b.pass_id where b.class_id=l
$$;
grant execute on function private.past_name(uuid) to gym_class_read;
reset role;
set role gym_deploy;
revoke usage on schema private from gym_past_pass;
create function private.utc_text(t timestamptz) returns text language sql stable security invoker set search_path='' as $$
  select to_char(t at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
$$;
grant execute on function private.utc_text(timestamptz) to gym_class_read,gym_pass_admin,gym_history_read;
create function private.pass_entries(pid uuid) returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind',g.kind,'created_at',private.utc_text(g.created_at),
    'delta',g.uses_delta,'lesson',case when l.id is not null then jsonb_build_object('title',l.title,
      'starts_at',private.utc_text(l.starts_at),'ends_at',private.utc_text(l.ends_at)) end)
    order by g.entry_no desc),'[]')
  from app.pass_ledger g left join app.bookings b on b.center_id=g.center_id and b.id=g.booking_id
    and b.pass_id=g.pass_id and g.kind in ('debit','refund') and b.status in ('confirmed','cancelled')
  left join app.classes l on l.center_id=b.center_id and l.id=b.class_id and l.is_visible
  where g.pass_id=pid and g.kind in ('debit','refund','adjust')
$$;
grant execute on function private.pass_entries(uuid) to gym_history_read,gym_pass_admin;
reset role;
set role gym_history_read;
create function private.owned_entries(pid uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select private.pass_entries(pid) from app.passes where id=pid
$$;
grant execute on function private.owned_entries(uuid) to gym_pass_read;
reset role;
set role gym_deploy;
create function private.pass_base(pid uuid,d date) returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('pass_id',p.id,'name',p.name,'kind',p.kind,'starts_on',p.starts_on,'ends_on',p.ends_on,
    'total_uses',p.total_uses,'remaining_uses',p.remaining_uses,'cancel_limit',p.cancel_limit,'cancels_left',p.cancels_left,
    'hold_days_limit',p.hold_days_limit,'hold_days_left',p.hold_days_left,'hold_count_limit',p.hold_count_limit,
    'holds_left',p.holds_left,'class_type_ids',array(select class_type_id from app.pass_class_types
      where center_id=p.center_id and pass_id=p.id order by class_type_id),
    'holds',coalesce((select jsonb_agg(jsonb_build_object('hold_id',h.id,'starts_on',h.starts_on,
      'requested_end',h.requested_end,'effective_end',h.effective_end,'status',case
      when h.cancelled_at is not null then 'cancelled' when h.ended_early_at is not null then 'ended_early'
      when d<h.starts_on then 'scheduled' when d<=h.effective_end then 'ongoing' else 'ended' end)
      order by h.starts_on,h.id) from app.pass_holds h where h.center_id=p.center_id and h.pass_id=p.id),'[]'))
  from app.passes p where p.id=pid
$$;
grant execute on function private.pass_base(uuid,date) to gym_pass_read,gym_pass_admin;
reset role;

set role gym_class_read;
create function private.last_confirmation(pid uuid) returns timestamptz language sql stable security definer set search_path='' as $$
  select max(l.starts_at) from app.bookings b join app.classes l on l.id=b.class_id
  where b.pass_id=pid and b.status='confirmed'
$$;
grant execute on function private.last_confirmation(uuid) to gym_pass_read;

create function private.get_class_options_from_session(lid uuid) returns jsonb
language plpgsql stable security definer set search_path='' set jit=off as $$
declare
  t timestamptz:=statement_timestamp(); c uuid; d date; card jsonb; selected uuid; used text;
  info jsonb; block text; closed boolean; booking boolean; state text; p record; e text;
begin
  select a.code into e from private.request_actor() r, private.check_actor(r.user_id,r.session_id,'member') a;
  if e is not null then return private.envelope_fail(e); end if;
  if lid is null then return private.envelope_fail('INVALID_INPUT'); end if;
  select center_id,(starts_at at time zone 'Asia/Seoul')::date,t>=cancel_closes_at,t>=booking_closes_at
    into c,d,closed,booking from app.classes where id=lid;
  if not found then return private.envelope_fail('ACCESS_DENIED'); end if;
  select v into card from jsonb_array_elements(private.list_classes_from_session(c,d)->'data') v
    where v->>'class_id'=lid::text;
  if card is null then return private.envelope_fail('ACCESS_DENIED'); end if;
  state:=card#>>'{mine,status}';
  if state is null then
    select (v->>'pass_id')::uuid into selected from jsonb_array_elements(card->'choices') with ordinality a(v,i)
      where (v->>'eligible')::boolean order by i limit 1;
  else
    select s.id,s.name,s.kind,s.remaining_uses,s.cancel_limit,s.cancels_left into p
      from app.bookings b join app.passes s on s.id=b.pass_id where b.id=(card#>>'{mine,booking_id}')::uuid;
    selected:=p.id;
    used:=coalesce(p.name,private.past_name(lid));
    if state='waiting' and selected is not null then
      info:=jsonb_build_object('kind',p.kind,'remaining_uses',p.remaining_uses,'cancel_limit',p.cancel_limit,
        'cancels_left',p.cancels_left,'after_booking',case when p.remaining_uses>0 then p.remaining_uses-1 end);
    elsif state='confirmed' then
      block:=case when closed then 'CANCEL_CLOSED' when p.cancels_left=0 then 'CANCEL_LIMIT_EXCEEDED' end;
    end if;
  end if;
  return private.envelope_ok(card||jsonb_build_object('as_of',private.utc_text(t),'booking_closed',booking,
    'cancel_closed',closed,'selected_pass_id',selected,'used_pass_name',used,'waiting_pass',info,
    'cancel_block',block,'can_rebook',not booking));
end $$;

create function private.list_my_bookings_from_session(c uuid,f date,u date) returns jsonb
language plpgsql stable security definer set search_path='' set jit=off as $$
declare a record; v jsonb;
begin
  select chk.code,chk.center_member_id into a from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',c) chk;
  if a.code='SESSION_INVALID' then return private.envelope_fail(a.code); end if;
  if c is null or f is null or u is null or f>=u or f<date '0001-01-01' or u>date '9999-12-31' then
    return private.envelope_fail('INVALID_INPUT'); end if;
  if a.code is not null then return private.envelope_fail(a.code); end if;
  select coalesce(jsonb_agg(jsonb_build_object('booking_id',b.id,'class_id',l.id,'title',l.title,
    'starts_at',private.utc_text(l.starts_at),'ends_at',private.utc_text(l.ends_at),'status',b.status,
    'attendance',b.attendance,'period',case when statement_timestamp()<l.starts_at then 'upcoming' else 'past' end)
    order by l.starts_at,l.id),'[]') into v
    from app.bookings b join app.classes l on l.id=b.class_id and l.center_id=b.center_id
    where b.center_id=c and b.center_member_id=a.center_member_id
    and l.starts_at>=f::timestamp at time zone 'Asia/Seoul' and l.starts_at<u::timestamp at time zone 'Asia/Seoul';
  return private.envelope_ok(v);
end $$;
reset role;
set role gym_actor_check;
grant execute on function private.check_actor(uuid,uuid,text) to gym_class_read,gym_pass_read;
reset role;
set role gym_pass_read;
create function private.list_passes_from_session(c uuid) returns jsonb
language plpgsql stable security definer set search_path='' set jit=off as $$
declare t timestamptz:=statement_timestamp(); d date:=(t at time zone 'Asia/Seoul')::date; a record; v jsonb; h jsonb;
begin
  select chk.code,chk.center_member_id into a from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',c) chk;
  if a.code='SESSION_INVALID' then return private.envelope_fail(a.code); end if;
  if c is null then return private.envelope_fail('INVALID_INPUT'); end if;
  if a.code is not null then return private.envelope_fail(a.code); end if;
  with owned as materialized (
    select p.id,p.starts_on,p.ends_on,case when p.remaining_uses=0 then coalesce(p.exhausted_on,
      case when coalesce(private.last_confirmation(p.id),t)<=t then greatest(private.pass_zero_day(p.id),
        (private.last_confirmation(p.id) at time zone 'Asia/Seoul')::date) end) end exhausted
    from app.passes p where p.center_id=c and p.center_member_id=a.center_member_id
  ), cards as (
    select id,ends_on,case when d>ends_on then 'expired' when exists(select from app.pass_holds s
      where s.pass_id=owned.id and s.cancelled_at is null and d between s.starts_on and s.effective_end) then 'on_hold'
      when d<starts_on then 'upcoming' when exhausted is not null then 'exhausted' else 'active' end status
    from owned where ends_on>=d-30 and (exhausted is null or exhausted>d-30)
  )
  select coalesce(jsonb_agg(private.pass_base(id,d)||jsonb_build_object('status',status,'history',private.owned_entries(id))
    order by (status='active') desc,ends_on,id),'[]') into v from cards;
  select coalesce(jsonb_agg(jsonb_build_object('pass_id',pass_id,'hold_id',id,'starts_on',starts_on,
    'requested_end',requested_end,'effective_end',effective_end,'status',case when starts_on>d then 'scheduled' else 'ongoing' end)
    order by starts_on,id),'[]') into h from app.pass_holds
    where center_id=c and cancelled_at is null and ended_early_at is null and effective_end>=d;
  return private.envelope_ok(jsonb_build_object('passes',v,'manageable_holds',h));
end $$;

create function private.get_pass_history_from_session(pid uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e text; v jsonb;
begin
  select a.code into e from private.request_actor() r, private.check_actor(r.user_id,r.session_id,'member') a;
  if e is not null then return private.envelope_fail(e); end if;
  if pid is null then return private.envelope_fail('INVALID_INPUT'); end if;
  v:=private.owned_entries(pid);
  if v is null then return private.envelope_fail('ACCESS_DENIED'); end if;
  return private.envelope_ok(v);
end $$;
reset role;
set role gym_pass_admin;
create function private.get_center_member_from_session(c uuid,m uuid) returns jsonb
language plpgsql stable security definer set search_path='' set jit=off as $$
declare d date:=(statement_timestamp() at time zone 'Asia/Seoul')::date; e text; v jsonb; ps jsonb; bs jsonb;
begin
  select a.code into e from private.request_actor() r,private.check_actor(r.user_id,r.session_id,'admin',c) a;
  if e='SESSION_INVALID' then return private.envelope_fail(e); end if;
  if c is null or m is null then return private.envelope_fail('INVALID_INPUT'); end if;
  if e is not null then return private.envelope_fail(e); end if;
  select jsonb_build_object('center_member_id',cm.id,'status',cm.status,'today',d,
    'name',coalesce(n.name,s.name),'gender',coalesce(n.gender,s.gender),
    'phone',coalesce(n.phone,s.phone),'birth_date',coalesce(n.birth_date,s.birth_date))
    into v from app.center_members cm left join app.members n on cm.status='active' and n.id=cm.member_id
    left join lateral (select name,phone,birth_date,gender from app.member_snapshots
      where center_id=c and center_member_id=m order by snapshot_no desc limit 1) s on cm.status<>'active'
    where cm.id=m and cm.center_id=c;
  if v is null or v->>'name' is null then return private.envelope_fail('ACCESS_DENIED'); end if;
  select coalesce(jsonb_agg(private.pass_base(id,d)||jsonb_build_object('revoked_at',private.utc_text(revoked_at),
    'history',private.pass_entries(id)) order by id),'[]') into ps from app.passes where center_id=c and center_member_id=m;
  select coalesce(jsonb_agg(jsonb_build_object('booking_id',b.id,'class_id',l.id,'pass_id',b.pass_id,
    'starts_at',private.utc_text(l.starts_at),'ends_at',private.utc_text(l.ends_at),'status',b.status,
    'attendance',b.attendance) order by l.starts_at,b.id),'[]') into bs
    from app.bookings b join app.classes l on l.id=b.class_id where b.center_id=c and b.center_member_id=m;
  return private.envelope_ok(v||jsonb_build_object('passes',ps,'bookings',bs));
end $$;
reset role;
set role gym_class_read;
grant execute on function private.get_class_options_from_session(uuid) to authenticated;
reset role;
set role gym_deploy;
create function api.get_class_options(class_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.get_class_options_from_session($1)
$$;
grant execute on function api.get_class_options(uuid) to authenticated;
reset role;
set role gym_class_read;
grant execute on function private.list_my_bookings_from_session(uuid,date,date) to authenticated;
reset role;
set role gym_deploy;
create function api.list_my_bookings(center_id uuid,from_date date,until_date date) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.list_my_bookings_from_session($1,$2,$3)
$$;
grant execute on function api.list_my_bookings(uuid,date,date) to authenticated;
reset role;
set role gym_pass_read;
grant execute on function private.list_passes_from_session(uuid) to authenticated;
reset role;
set role gym_deploy;
create function api.list_passes(center_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.list_passes_from_session($1)
$$;
grant execute on function api.list_passes(uuid) to authenticated;
reset role;
set role gym_pass_read;
grant execute on function private.get_pass_history_from_session(uuid) to authenticated;
reset role;
set role gym_deploy;
create function api.get_pass_history(pass_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.get_pass_history_from_session($1)
$$;
grant execute on function api.get_pass_history(uuid) to authenticated;
reset role;
set role gym_pass_admin;
grant execute on function private.get_center_member_from_session(uuid,uuid) to authenticated;
reset role;
set role gym_deploy;
create function api.get_center_member(center_id uuid,center_member_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.get_center_member_from_session($1,$2)
$$;
grant execute on function api.get_center_member(uuid,uuid) to authenticated;
reset role;
set role gym_deploy;
revoke create on schema private from gym_pass_read,gym_pass_admin,gym_past_pass,gym_history_read,gym_class_read;
reset role;
grant gym_pass_read,gym_pass_admin,gym_past_pass,gym_history_read,gym_actor_check,gym_notify,gym_deploy,gym_class_read
  to postgres with inherit false,set false;
notify pgrst,'reload schema';
