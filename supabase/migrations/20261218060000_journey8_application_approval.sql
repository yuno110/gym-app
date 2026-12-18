-- 08:27 신청·승인. 접수는 26, 실행은 기존 X7/S1, 결과는 25/X8.
do $$
declare r text;
begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
  foreach r in array array['gym_link_read','gym_inbox_read','gym_order_read','gym_class_count','gym_class_read'] loop
    if not exists(select from pg_catalog.pg_roles where rolname=r) then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif exists(select from pg_catalog.pg_roles where rolname=r and
      (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb)) then
      raise exception 'invalid role %',r;
    end if;
  end loop;
end $$;
grant gym_command_exec,gym_deploy,gym_order_read,gym_class_count,gym_class_read,gym_link_read,gym_inbox_read,gym_actor_check
  to postgres with inherit false, set true;
set role gym_link_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_inbox_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_order_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_class_count;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_class_read;
alter default privileges revoke execute on functions from public;
reset role;
set role gym_deploy;
grant usage on schema app,private to gym_link_read,gym_inbox_read,gym_order_read,gym_class_count,gym_class_read;
grant create on schema private to gym_order_read,gym_class_count,gym_class_read,gym_link_read,gym_inbox_read;
grant usage on schema core to gym_link_read;
grant execute on function private.request_actor(),private.envelope_ok(jsonb),private.envelope_fail(text)
  to gym_link_read,gym_inbox_read;
reset role;
set role gym_actor_check;
grant execute on function private.check_actor(uuid,uuid,text,uuid) to gym_link_read,gym_inbox_read;
grant execute on function private.is_session_admin(uuid) to gym_link_read;
grant execute on function private.is_session_member(uuid),private.is_session_registered(uuid),
  private.check_actor(uuid,uuid,text) to gym_inbox_read;
reset role;
set role gym_deploy;

create table app.member_snapshots (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null references app.centers(id) on delete restrict,
  center_member_id uuid not null,
  name text not null check(length(regexp_replace(name,'\s','','g'))>0),
  phone text not null check(phone ~ '^8210[0-9]{8}$'),
  birth_date date not null,
  gender text not null check(gender in ('male','female')),
  captured_at timestamptz not null,
  reason text not null check(reason in ('disconnect','withdrawal')),
  snapshot_no bigint not null check(snapshot_no>0),
  created_at timestamptz not null default clock_timestamp(),
  unique(center_id,center_member_id,id), unique(center_member_id,snapshot_no),
  foreign key(center_id,center_member_id) references app.center_members(center_id,id) on delete restrict
);
create table app.membership_links (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null references app.centers(id) on delete restrict,
  request_id uuid not null unique,
  center_member_id uuid not null,
  admin_id uuid not null,
  mode text not null check(mode in ('new','reconnect','restore')),
  previous_snapshot_id uuid,
  linked_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  check((mode='new')=(previous_snapshot_id is null)),
  foreign key(center_id,request_id) references app.join_requests(center_id,id) on delete restrict,
  foreign key(center_id,admin_id) references app.center_admins(center_id,id) on delete restrict,
  foreign key(center_id,center_member_id) references app.center_members(center_id,id) on delete restrict,
  foreign key(center_id,center_member_id,previous_snapshot_id)
    references app.member_snapshots(center_id,center_member_id,id) on delete restrict
);
create index membership_links_history on app.membership_links(center_member_id,linked_at desc);
alter table app.member_snapshots enable row level security;
alter table app.member_snapshots force row level security;
alter table app.membership_links enable row level security;
alter table app.membership_links force row level security;

grant select(member_id,status,sort_order) on app.center_members to gym_order_read;
create policy order_active on app.center_members for select to gym_order_read using(status='active');
reset role;
set role gym_order_read;
create function private.max_active_order(n uuid) returns integer
  language sql stable security definer set search_path='' as $$
  select coalesce(max(sort_order),0) from app.center_members where member_id=n and status='active'
$$;
grant execute on function private.max_active_order(uuid) to gym_command_exec;
reset role;
set role gym_deploy;

-- 실행자는 U·S가 없는 S1에서도 동작한다. 대상은 선두 Q의 검증된 C,N/A와 업무 조건에서 결정한다.
grant select(id,kind,effective_at) on app.terms to gym_command_exec;
create policy join_terms on app.terms for select to gym_command_exec using(kind='center_share');
grant execute on function core.check_terms(timestamptz,text[],uuid[]) to gym_command_exec;
grant select(name,phone,birth_date,gender) on app.members to gym_command_exec;
grant select(id,center_id,member_id,status,rejection_card_ended_at,admin_id),
  insert(center_id,member_id,status), update(status,admin_id,resolved_at,rejection_card_ended_at)
  on app.join_requests to gym_command_exec;
create policy join_exec_read on app.join_requests for select to gym_command_exec
  using(member_id is not null and exists(select from private.pending_commands q
    where q.center_id=join_requests.center_id and
      ((q.operation='request_join' and q.actor_id=join_requests.member_id)
        or (q.operation='approve_join' and q.arguments->>'join_request_id'=join_requests.id::text))));
create policy join_apply on app.join_requests for insert to gym_command_exec with check(status='pending' and exists(select from private.pending_commands q
    where q.operation='request_join' and q.center_id=join_requests.center_id and q.actor_id=join_requests.member_id));
create policy join_decide on app.join_requests for update to gym_command_exec
  using(status='pending' or (status='rejected' and rejection_card_ended_at is null))
  with check((status='approved' and admin_id is not null and resolved_at is not null)
    or (status='rejected' and rejection_card_ended_at is not null));
grant select(center_id,request_id,subject_id),insert(center_id,request_id,subject_id,term_id,accepted_at)
  on app.center_consents to gym_command_exec;
create policy consent_read on app.center_consents for select to gym_command_exec
  using(exists(select from app.join_requests j where j.id=request_id and j.center_id=center_consents.center_id
               and j.member_id=subject_id and j.status='pending'));
create policy consent_apply on app.center_consents for insert to gym_command_exec
  with check(exists(select from app.join_requests j where j.id=request_id and j.center_id=center_consents.center_id
               and j.member_id=subject_id and j.status='pending'));
grant select(status),insert(center_id,member_id,status,approved_at,sort_order),
  update(member_id,status,approved_at,sort_order,disconnected_at,withdrawn_at) on app.center_members to gym_command_exec;
create policy link_new on app.center_members for insert to gym_command_exec with check(status='active');
create policy link_back on app.center_members for update to gym_command_exec
  using(status in ('disconnected','withdrawn')) with check(status='active');
grant select(center_id,id,status,member_id) on app.center_members to gym_link_read;
create policy link_candidates on app.center_members for select to gym_link_read
  using(status in ('disconnected','withdrawn') and private.is_session_admin(center_id));
grant select(id,center_id,center_member_id,snapshot_no,name,phone,birth_date) on app.member_snapshots
  to gym_command_exec,gym_link_read;
create policy snapshots_review on app.member_snapshots for select to gym_link_read
  using(private.is_session_admin(center_id) and exists(select from app.center_members m
    where m.center_id=member_snapshots.center_id and m.id=center_member_id));
create policy snapshots_exec on app.member_snapshots for select to gym_command_exec
  using(exists(select from app.center_members m where m.center_id=member_snapshots.center_id
    and m.id=center_member_id and m.status in ('disconnected','withdrawn')));
grant insert(center_id,request_id,center_member_id,admin_id,mode,previous_snapshot_id,linked_at)
  on app.membership_links to gym_command_exec;
create policy link_record on app.membership_links for insert to gym_command_exec
  with check(exists(select from app.join_requests j join app.center_members m on m.center_id=j.center_id
    and m.member_id=j.member_id and m.status='active' where j.center_id=membership_links.center_id
    and j.id=request_id and j.status='approved' and j.admin_id=membership_links.admin_id and m.id=center_member_id));
grant select(id,center_id,member_id,status,admin_id) on app.join_requests to gym_link_read;
create policy review_pending on app.join_requests for select to gym_link_read
  using(status='pending' and private.is_session_admin(center_id));
grant select(id,name,birth_date,gender,phone) on app.members to gym_link_read;
create policy review_profile on app.members for select to gym_link_read
  using(exists(select from app.join_requests j where j.member_id=members.id and j.status='pending'));
create policy approved_read on app.join_requests for select to gym_link_read
  using(status='approved' and private.is_session_admin(center_id));
grant select(center_id,request_id,center_member_id,admin_id) on app.membership_links to gym_link_read;
create policy link_read on app.membership_links for select to gym_link_read
  using(private.is_session_admin(center_id));

create function core.link_review(c uuid,j uuid) returns jsonb
  language sql stable security invoker set search_path='' as $$
  with applicant as (
    select m.id,m.phone,m.name,m.birth_date,
      encode(sha256(convert_to(jsonb_build_object('center_id',c,'join_request_id',j,'name',m.name,
        'birth_date',to_char(m.birth_date,'YYYY-MM-DD'),'gender',m.gender,'phone',m.phone)::text,'UTF8')),'hex') version
    from app.join_requests q join app.members m on m.id=q.member_id
    where q.center_id=c and q.id=j and q.status='pending'
  ), prior as (
    select m.id from app.center_members m join applicant a on m.member_id=a.id
    where m.center_id=c and m.status='disconnected'
  ), candidates as (
    select m.id,jsonb_build_object('center_member_id',m.id,'previous_snapshot_id',s.id,
      'name_matches',regexp_replace(s.name,'\s','','g')=regexp_replace(a.name,'\s','','g'),
      'birth_date_matches',s.birth_date=a.birth_date) item
    from applicant a cross join app.center_members m
    cross join lateral (select x.id,x.name,x.phone,x.birth_date from app.member_snapshots x
      where x.center_id=c and x.center_member_id=m.id order by x.snapshot_no desc limit 1) s
    where m.center_id=c and (m.id in (select id from prior)
      or (not exists(select from prior) and m.status='withdrawn' and s.phone=a.phone))
  ), payload as (
    select jsonb_build_object('profile_version',a.version,'mode',case when exists(select from prior) then 'reconnect'
      when exists(select from candidates) then 'restore' else 'new' end,
      'candidates',coalesce((select jsonb_agg(item order by id) from candidates),'[]'::jsonb)) data from applicant a
  )
  select data || jsonb_build_object('review',encode(sha256(convert_to(data::text,'UTF8')),'hex')) from payload
$$;
grant execute on function core.link_review(uuid,uuid) to gym_link_read,gym_command_exec;
-- 승인 실행에도 회원 잠금이 선행한다. 01이 읽을 수 있는 범위는 대기 중인 승인 신청자로 제한.
create policy applicant_read on app.members for select to gym_command_exec using(exists(
  select from private.pending_commands q join app.join_requests j on j.center_id=q.center_id
    and j.id=(q.arguments->>'join_request_id')::uuid
  where q.operation='approve_join' and j.status='pending' and j.member_id=members.id));
create policy applicant_lock on app.members for update to gym_command_exec using(exists(
  select from private.pending_commands q join app.join_requests j on j.center_id=q.center_id
    and j.id=(q.arguments->>'join_request_id')::uuid
  where q.operation='approve_join' and j.status='pending' and j.member_id=members.id)) with check(false);

create function core.request_join_input(x jsonb) returns jsonb
  language plpgsql stable security invoker set search_path='' as $$
begin
  if x-'term_id'<>'{}' or jsonb_typeof(x->'term_id') is distinct from 'string' then
    raise exception 'term' using errcode='GT400';
  end if;
  return jsonb_build_object('term_id',(x->>'term_id')::uuid);
end $$;
create function core.approve_join_input(x jsonb) returns jsonb
  language plpgsql stable security invoker set search_path='' as $$
declare
  m uuid := (x->>'center_member_id')::uuid;
  s uuid := (x->>'previous_snapshot_id')::uuid;
begin
  if x-array['join_request_id','mode','review','center_member_id','previous_snapshot_id','confirmed']<>'{}'
    or x->>'join_request_id' is null or coalesce(x->>'mode','') not in ('new','reconnect','restore')
    or jsonb_typeof(x->'review') is distinct from 'string' or btrim(x->>'review')=''
    or x->'confirmed' is distinct from 'true'::jsonb
    or (m is null)<>(s is null) or (m is null)<>(x->>'mode'='new') then
    raise exception 'approval' using errcode='GT400';
  end if;
  return x || jsonb_build_object('join_request_id',(x->>'join_request_id')::uuid,
    'center_member_id',m,'previous_snapshot_id',s);
end $$;
create function core.request_join(q uuid,c uuid,k text,n uuid,t timestamptz,x jsonb) returns jsonb
  language plpgsql volatile security invoker set search_path='' as $$
declare j uuid; term uuid := (x->>'term_id')::uuid;
begin
  if exists(select from app.center_members where center_id=c and member_id=n and status='active')
    or exists(select from app.join_requests where center_id=c and member_id=n and status='pending') then
    return jsonb_build_object('code','STATE_CHANGED');
  end if;
  begin
    perform core.check_terms(t,array['center_share'],array[term]);
  exception when sqlstate 'GT490' then
    return jsonb_build_object('code','TERMS_CHANGED');
  end;
  update app.join_requests set rejection_card_ended_at=t
    where center_id=c and member_id=n and status='rejected' and rejection_card_ended_at is null;
  insert into app.join_requests(center_id,member_id,status) values(c,n,'pending') returning id into j;
  insert into app.center_consents(center_id,request_id,subject_id,term_id,accepted_at) values(c,j,n,term,t);
  return jsonb_build_object('code','OK','ref',j);
end $$;

create function core.approve_join(q uuid,c uuid,k text,a uuid,t timestamptz,x jsonb) returns jsonb
  language plpgsql volatile security invoker set search_path='' as $$
declare
  j uuid := (x->>'join_request_id')::uuid;
  m uuid := (x->>'center_member_id')::uuid;
  s uuid := (x->>'previous_snapshot_id')::uuid;
  choice text := x->>'mode';
  changed jsonb := jsonb_build_object('code','STATE_CHANGED');
  n uuid; v jsonb; pos integer;
begin
  select member_id into n from app.join_requests where center_id=c and id=j and status='pending';
  if n is null or not exists(select from app.center_consents where center_id=c and request_id=j and subject_id=n)
    or exists(select from app.center_members where center_id=c and member_id=n and status='active') then
    return changed;
  end if;
  v := core.link_review(c,j);
  if v is null or v->>'review' is distinct from x->>'review'
    or (choice='new' and v->>'mode'='reconnect')
    or (choice<>'new' and (choice<>v->>'mode' or not exists(
      select from jsonb_array_elements(v->'candidates') z
      where z->>'center_member_id'=m::text and z->>'previous_snapshot_id'=s::text))) then
    return changed;
  end if;
  pos := private.max_active_order(n)+1;
  update app.join_requests set status='approved',resolved_at=t,admin_id=a
    where id=j and center_id=c and member_id=n and status='pending';
  if not found then return changed; end if;
  if choice='new' then
    insert into app.center_members(center_id,member_id,status,approved_at,sort_order)
      values(c,n,'active',t,pos) returning id into m;
  else
    update app.center_members set member_id=n,status='active',approved_at=t,sort_order=pos,
      disconnected_at=null,withdrawn_at=null where id=m and center_id=c and
      ((choice='reconnect' and status='disconnected' and member_id=n)
        or (choice='restore' and status='withdrawn' and member_id is null));
    if not found then return changed; end if;
  end if;
  insert into app.membership_links(center_id,request_id,center_member_id,admin_id,mode,previous_snapshot_id,linked_at)
    values(c,j,m,a,choice,s,t);
  perform core.notify(c,n,'registration',j,'approved',null,null,null);
  return jsonb_build_object('code','OK','ref',j);
end $$;
grant execute on function core.request_join_input(jsonb),core.approve_join_input(jsonb),
  core.request_join(uuid,uuid,text,uuid,timestamptz,jsonb),core.approve_join(uuid,uuid,text,uuid,timestamptz,jsonb)
  to gym_command_exec;
insert into private.command_operations(operation,actor_kind,required_role,normalizer,handler,result_key) values
 ('request_join','member','member','core.request_join_input(jsonb)','core.request_join(uuid,uuid,text,uuid,timestamptz,jsonb)','join_request_id'),
 ('approve_join','admin','admin','core.approve_join_input(jsonb)','core.approve_join(uuid,uuid,text,uuid,timestamptz,jsonb)','join_request_id');

create function api.request_join(center_id uuid,term_id uuid,request_id uuid) returns jsonb
  language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('request_join',$3,$1,jsonb_build_object('term_id',$2))
$$;
create function api.approve_join(center_id uuid,join_request_id uuid,mode text,review text,center_member_id uuid,
  previous_snapshot_id uuid,confirmed boolean,request_id uuid) returns jsonb
  language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('approve_join',$8,$1,jsonb_build_object(
    'join_request_id',$2,'mode',$3,'review',$4,'center_member_id',$5,'previous_snapshot_id',$6,'confirmed',$7))
$$;
grant execute on function api.request_join(uuid,uuid,uuid),api.approve_join(uuid,uuid,text,text,uuid,uuid,boolean,uuid)
  to authenticated;
reset role;
set role gym_link_read;
create function private.list_link_candidates_from_session(c uuid,j uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare err text; v jsonb;
begin
  select a.code into err from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'admin',c) a;
  if err='SESSION_INVALID' then return private.envelope_fail(err); end if;
  if c is null or j is null then return private.envelope_fail('INVALID_INPUT'); end if;
  if err is not null then return private.envelope_fail(err); end if;
  v := core.link_review(c,j);
  if v is null then return private.envelope_fail('ACCESS_DENIED'); end if;
  return private.envelope_ok(v);
end $$;
grant execute on function private.list_link_candidates_from_session(uuid,uuid) to authenticated;
create function private.get_approved_link_from_session(c uuid,j uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare err text; v jsonb;
begin
  select a.code into err from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'admin',c) a;
  if err='SESSION_INVALID' then return private.envelope_fail(err); end if;
  if c is null or j is null then return private.envelope_fail('INVALID_INPUT'); end if;
  if err is not null then return private.envelope_fail(err); end if;
  select jsonb_build_object('center_member_id',l.center_member_id) into v
    from app.membership_links l join app.join_requests q on q.id=l.request_id
      and q.center_id=l.center_id and q.admin_id=l.admin_id
    where q.id=j and q.center_id=c and q.status='approved';
  if v is null then return private.envelope_fail('ACCESS_DENIED'); end if;
  return private.envelope_ok(v);
end $$;
grant execute on function private.get_approved_link_from_session(uuid,uuid) to authenticated;
reset role;
set role gym_deploy;
create policy inbox_read on app.notifications for select to gym_inbox_read
  using(private.is_session_member(member_id) and created_at>statement_timestamp()-interval '30 days'
    and (kind in ('registration','disconnected') or private.is_session_registered(center_id)));
grant select(id,title,body,registration_result,class_id,class_date,pass_id,announcement_id,member_id,center_id,kind,created_at,read_at)
  on app.notifications to gym_inbox_read;
reset role;
set role gym_inbox_read;
create function private.list_notifications_from_session(c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare a record; u uuid; s uuid; v jsonb;
begin
  select r.user_id,r.session_id into u,s from private.request_actor() r;
  if c is null then
    select b.code,b.member_id into a from private.check_actor(u,s,'member') b;
  else
    select b.code,b.member_id into a from private.check_actor(u,s,'registered',c) b;
  end if;
  if a.code is not null then return private.envelope_fail(a.code); end if;
  select coalesce(jsonb_agg(jsonb_build_object('notification_id',id,'center_id',center_id,
    'kind',kind,'title',title,'body',body,'registration_result',registration_result,'class_id',class_id,
    'class_date',class_date,'pass_id',pass_id,'announcement_id',announcement_id,
    'created_at',to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'read_at',to_char(read_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
    order by created_at desc,id),'[]'::jsonb) into v from app.notifications
    where member_id=a.member_id and created_at>statement_timestamp()-interval '30 days'
      and (kind in ('registration','disconnected') or center_id=c);
  return private.envelope_ok(v);
end $$;
grant execute on function private.list_notifications_from_session(uuid) to authenticated;
reset role;
set role gym_actor_check;
grant execute on function private.is_session_registered(uuid),private.check_actor(uuid,uuid,text,uuid)
  to gym_class_read,gym_class_count;
reset role;
set role gym_deploy;
grant execute on function private.request_actor() to gym_class_read,gym_class_count;
grant execute on function private.envelope_ok(jsonb),private.envelope_fail(text) to gym_class_read;
grant select(id,center_id,is_visible,cancel_closes_at) on app.classes to gym_class_count,gym_class_read;
grant select(class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,wait_capacity,
  opens_at,booking_closes_at,remind_at,cancelled_at) on app.classes to gym_class_read;
create policy class_visible on app.classes for select to gym_class_count,gym_class_read
  using(is_visible and private.is_session_registered(center_id));
grant select(center_id,id,name) on app.class_types to gym_class_read;
create policy class_kind on app.class_types for select to gym_class_read using(private.is_session_registered(center_id));
grant select(center_id,class_id,center_member_id,status,wait_no) on app.bookings to gym_class_count;
grant select(id,center_id,class_id,center_member_id,status,attendance,pass_id) on app.bookings to gym_class_read;
create policy class_aggregate on app.bookings for select to gym_class_count
  using(exists(select from app.classes l where l.center_id=bookings.center_id and l.id=class_id
    and (status='confirmed' or (status='waiting' and l.cancel_closes_at>statement_timestamp()))));
create policy my_schedule on app.bookings for select to gym_class_read
  using(exists(select from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',bookings.center_id) a
    where a.center_member_id=bookings.center_member_id)
    and exists(select from app.classes l where l.center_id=bookings.center_id and l.id=class_id
    and (status='confirmed' or (status='waiting' and l.cancel_closes_at>statement_timestamp()))));
grant select(id,center_id,center_member_id,name,starts_on,ends_on,remaining_uses,cancels_left,revoked_at,exhausted_on)
  on app.passes to gym_class_read;
create policy class_pass on app.passes for select to gym_class_read
  using(revoked_at is null and exists(select from private.request_actor() r,
    private.check_actor(r.user_id,r.session_id,'registered',passes.center_id) a
    where a.center_member_id=passes.center_member_id));
grant select(center_id,pass_id,class_type_id) on app.pass_class_types to gym_class_read;
grant select(center_id,pass_id,starts_on,effective_end,cancelled_at) on app.pass_holds to gym_class_read;
create policy class_eligible on app.pass_class_types for select to gym_class_read
  using(exists(select from app.passes p where p.id=pass_id and p.center_id=pass_class_types.center_id));
create policy class_holds on app.pass_holds for select to gym_class_read
  using(exists(select from app.passes p where p.id=pass_id and p.center_id=pass_holds.center_id));
reset role;
set role gym_class_count;
create function private.class_counts(c uuid,l uuid) returns table(confirmed integer,waiting integer,position_no integer)
  language sql stable security definer set search_path='' as $$
  with valid as (
    select b.status,b.wait_no,b.center_member_id=a.center_member_id mine
    from private.request_actor() r,private.check_actor(r.user_id,r.session_id,'registered',c) a,
      app.bookings b join app.classes x on x.center_id=b.center_id and x.id=b.class_id
    where a.code is null and b.center_id=c and b.class_id=l and x.is_visible
      and (b.status='confirmed' or (b.status='waiting' and x.cancel_closes_at>statement_timestamp()))
  ), own as (select wait_no from valid where mine and status='waiting')
  select (count(*) filter(where status='confirmed'))::int,(count(*) filter(where status='waiting'))::int,
    case when exists(select from own) then 1+(count(*) filter(where status='waiting' and wait_no<(select wait_no from own)))::int end
  from valid
$$;
grant execute on function private.class_counts(uuid,uuid) to gym_class_read;
reset role;
set role gym_class_read;
create function private.list_classes_from_session(c uuid,d date) returns jsonb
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
          coalesce(p.exhausted_on,(select (max(z.starts_at) at time zone 'Asia/Seoul')::date
            from mine z where z.pass_id=p.id and z.status='confirmed'),today)>today-30)
    ) opts
    where l.center_id=c and l.is_visible and l.starts_at>=d::timestamp at time zone 'Asia/Seoul'
      and l.starts_at<(d+1)::timestamp at time zone 'Asia/Seoul'
  )
  select coalesce(jsonb_agg(card order by starts_at,id),'[]'::jsonb) into v from cards;
  return private.envelope_ok(v);
end $$;
grant execute on function private.list_classes_from_session(uuid,date) to authenticated;
reset role;
set role gym_deploy;
create function api.list_classes(center_id uuid,day date) returns jsonb
  language sql stable security invoker set search_path='' as $$
  select private.list_classes_from_session($1,$2)
$$;
grant execute on function api.list_classes(uuid,date) to authenticated;
create function api.list_notifications(center_id uuid) returns jsonb
  language sql stable security invoker set search_path='' as $$
  select private.list_notifications_from_session($1)
$$;
grant execute on function api.list_notifications(uuid) to authenticated;
create function api.list_link_candidates(center_id uuid,join_request_id uuid) returns jsonb
  language sql stable security invoker set search_path='' as $$
  select private.list_link_candidates_from_session($1,$2)
$$;
grant execute on function api.list_link_candidates(uuid,uuid) to authenticated;
create function api.get_approved_link(center_id uuid,join_request_id uuid) returns jsonb
  language sql stable security invoker set search_path='' as $$
  select private.get_approved_link_from_session($1,$2)
$$;
grant execute on function api.get_approved_link(uuid,uuid) to authenticated;

grant create on schema private to gym_command_exec;
reset role;
set role gym_command_exec;
-- 작업 7 본문 중 01 선행 잠금에 승인 분기만 추가
create or replace function private.execute_command(p_command_id uuid, p_mode text) returns jsonb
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
        elsif v_q.operation='approve_join' then
          perform 1 from app.members m join app.join_requests j on j.member_id=m.id
            where j.center_id=v_q.center_id and j.status='pending'
              and j.id=(v_q.arguments->>'join_request_id')::uuid for no key update of m;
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

reset role;
set role gym_deploy;
revoke create on schema private from gym_command_exec,gym_order_read,gym_class_count,gym_class_read,gym_link_read,gym_inbox_read;
reset role;
grant gym_command_exec,gym_deploy,gym_order_read,gym_class_count,gym_class_read,gym_link_read,gym_inbox_read,gym_actor_check
  to postgres with inherit false,set false;
notify pgrst,'reload schema';
