-- 작업 10. 접수 거래와 실행 거래를 구분한다.
do $$ begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
end $$;
grant gym_deploy,gym_notify,gym_command_accept to postgres with inherit false,set true;
set role gym_deploy;
grant create on schema core to gym_notify;
grant create on schema private to gym_command_accept;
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
      v_body := case when p_kind='class_cancelled' then v_when || ' 수업이 폐강됐어요.'
                     when length(v_when)>60 then left(v_when,59)||'…' else v_when end;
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
reset role;
set role gym_deploy;
revoke create on schema core from gym_notify;
create or replace function core.apply_ledger(p_actor_kind text, p_admin_id uuid, p_kind text, p_booking_id uuid, p_hold_id uuid,
                                  p_reason_code text, p_note text, p_before app.passes, p_after app.passes)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  c app.passes;
  d_total integer; d_uses integer; d_cancels integer; d_hdays integer; d_holds integer;
  v_old_end date; v_new_end date;
  v_ok boolean;
  v_no bigint;
  v_id uuid;
  n integer;
  s record;
begin
  if p_actor_kind is null or p_actor_kind not in ('member', 'admin', 'system')
     or (p_actor_kind = 'admin') <> (p_admin_id is not null) then
    raise exception 'apply_ledger: 처리자 문맥 오류' using errcode = 'GT500';
  end if;
  if p_after.id is null or p_kind is null then
    raise exception 'apply_ledger: 대상 수강권·종류 없음' using errcode = 'GT500';
  end if;
  select * into c from app.passes p where p.id = p_after.id for no key update;
  if not found then
    raise exception 'apply_ledger: 대상 수강권 없음' using errcode = 'GT500';
  end if;
  -- 발급 뒤 바꾸지 않는 열(05 7절: 시작일·허용 종류·홀딩 및 취소 한도 변경은 회수 후 재발급)
  if (p_after.center_id, p_after.center_member_id, p_after.issued_by, p_after.name, p_after.kind, p_after.starts_on,
      p_after.cancel_limit, p_after.hold_days_limit, p_after.hold_count_limit, p_after.limit_unit, p_after.limit_count)
     is distinct from
     (c.center_id, c.center_member_id, c.issued_by, c.name, c.kind, c.starts_on,
      c.cancel_limit, c.hold_days_limit, c.hold_count_limit, c.limit_unit, c.limit_count) then
    raise exception 'apply_ledger: 발급 뒤 바꾸지 않는 열이 다름' using errcode = 'GT500';
  end if;
  if (p_kind in ('debit', 'refund', 'cancel_use')) <> (p_booking_id is not null)
     or (p_kind in ('hold', 'hold_cancel', 'hold_end')) <> (p_hold_id is not null) then
    raise exception 'apply_ledger: % 의 원인 ID 가 맞지 않음', p_kind using errcode = 'GT500';
  end if;

  if p_kind = 'issue' then
    if p_before.id is not null then
      raise exception 'apply_ledger: 발급은 이전 행이 없어야 함' using errcode = 'GT500';
    end if;
    if (c.total_uses, c.remaining_uses, c.cancels_left, c.hold_days_left, c.holds_left, c.ends_on, c.revoked_at, c.exhausted_on)
       is distinct from
       (p_after.total_uses, p_after.remaining_uses, p_after.cancels_left, p_after.hold_days_left, p_after.holds_left,
        p_after.ends_on, p_after.revoked_at, p_after.exhausted_on)
       or c.remaining_uses is distinct from c.total_uses or c.cancels_left is distinct from c.cancel_limit
       or c.hold_days_left <> c.hold_days_limit or c.holds_left <> c.hold_count_limit or c.revoked_at is not null then
      raise exception 'apply_ledger: 발급 행은 잔여 = 한도인 새 행이어야 함' using errcode = 'GT500';
    end if;
    d_total := coalesce(c.total_uses, 0); d_uses := coalesce(c.remaining_uses, 0); d_cancels := coalesce(c.cancels_left, 0);
    d_hdays := c.hold_days_left; d_holds := c.holds_left;
    v_old_end := null; v_new_end := c.ends_on;
  else
    if p_before.id is distinct from c.id then
      raise exception 'apply_ledger: 이전 행이 대상 수강권과 다름' using errcode = 'GT500';
    end if;
    if (c.total_uses, c.remaining_uses, c.cancels_left, c.hold_days_left, c.holds_left, c.ends_on, c.revoked_at, c.exhausted_on)
       is distinct from
       (p_before.total_uses, p_before.remaining_uses, p_before.cancels_left, p_before.hold_days_left, p_before.holds_left,
        p_before.ends_on, p_before.revoked_at, p_before.exhausted_on) then
      raise exception 'apply_ledger: 현재 14 가 이전 행과 다름' using errcode = 'GT500';
    end if;
    d_total := coalesce(p_after.total_uses, 0) - coalesce(p_before.total_uses, 0);
    d_uses := coalesce(p_after.remaining_uses, 0) - coalesce(p_before.remaining_uses, 0);
    d_cancels := coalesce(p_after.cancels_left, 0) - coalesce(p_before.cancels_left, 0);
    d_hdays := p_after.hold_days_left - p_before.hold_days_left;
    d_holds := p_after.holds_left - p_before.holds_left;
    v_ok := case p_kind
      when 'debit' then c.kind = 'count' and d_total = 0 and d_uses = -1 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
      when 'refund' then c.kind = 'count' and d_total = 0 and d_uses = 1 and d_cancels in (0, -1) and d_hdays = 0 and d_holds = 0
      when 'cancel_use' then c.kind = 'unlimited' and d_total = 0 and d_uses = 0 and d_cancels = -1 and d_hdays = 0 and d_holds = 0
      when 'adjust' then c.kind = 'count' and d_total = d_uses and d_total <> 0 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
      when 'hold' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays < 0 and d_holds = -1
                       and p_after.ends_on = p_before.ends_on - d_hdays
      when 'hold_cancel' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays > 0 and d_holds = 1
                              and (p_before.ends_on - p_after.ends_on) in (0, d_hdays)
      when 'hold_end' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays >= 0 and d_holds = 0
                           and (p_before.ends_on - p_after.ends_on) in (0, d_hdays)
      when 'change_end' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
      when 'revoke' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_hdays = 0 and d_holds = 0
                         and p_before.revoked_at is null and p_after.revoked_at is not null
      else false end
      -- 종료일은 change_end·홀딩만, 회수 시각은 revoke 만 바꾼다
      and (p_kind in ('change_end', 'hold', 'hold_cancel', 'hold_end') or p_after.ends_on = p_before.ends_on)
      and (p_kind = 'revoke' or p_after.revoked_at is not distinct from p_before.revoked_at);
    if not coalesce(v_ok, false) then
      raise exception 'apply_ledger: % 의 실제 차이가 델타 형식과 맞지 않음', p_kind using errcode = 'GT500';
    end if;
    -- 복구 전 같은 권·예약의 차감 확인(04:474)
    if p_kind = 'refund' and not exists (select 1 from app.pass_ledger l
                                          where l.pass_id = c.id and l.booking_id = p_booking_id and l.kind = 'debit') then
      raise exception 'apply_ledger: 복구할 차감이 없음' using errcode = 'GT500';
    end if;
    if p_kind in ('change_end', 'hold', 'hold_cancel', 'hold_end') then
      v_old_end := p_before.ends_on; v_new_end := p_after.ends_on;
    end if;
    if p_kind in ('debit','refund','cancel_use') then
      update app.passes set remaining_uses=p_after.remaining_uses,cancels_left=p_after.cancels_left,
        exhausted_on=p_after.exhausted_on
      where id=c.id;
    else
    update app.passes p
       set total_uses = p_after.total_uses, remaining_uses = p_after.remaining_uses, cancels_left = p_after.cancels_left,
           hold_days_left = p_after.hold_days_left, holds_left = p_after.holds_left, ends_on = p_after.ends_on,
           revoked_at = p_after.revoked_at, exhausted_on = p_after.exhausted_on
     where p.id = c.id;
    end if;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception 'apply_ledger: 14 갱신 수가 1이 아님' using errcode = 'GT500';
    end if;
  end if;

  select coalesce(pg_catalog.max(l.entry_no), 0) + 1 into v_no from app.pass_ledger l where l.pass_id = c.id;
  insert into app.pass_ledger (center_id, pass_id, booking_id, hold_id, entry_no, kind, total_delta, uses_delta,
                               cancels_delta, hold_days_delta, holds_delta, old_end, new_end, actor_kind, admin_id,
                               reason_code, note)
  values (c.center_id, c.id, p_booking_id, p_hold_id, v_no, p_kind, d_total, d_uses, d_cancels, d_hdays, d_holds,
          v_old_end, v_new_end, p_actor_kind, p_admin_id, p_reason_code, p_note)
  returning id into v_id;

  -- 검산: 발급부터 다섯 델타 합 중 14 에 적용되는 열만 현재 값과 대조
  select coalesce(pg_catalog.sum(l.total_delta), 0) as t, coalesce(pg_catalog.sum(l.uses_delta), 0) as u,
         coalesce(pg_catalog.sum(l.cancels_delta), 0) as cn, coalesce(pg_catalog.sum(l.hold_days_delta), 0) as hd,
         coalesce(pg_catalog.sum(l.holds_delta), 0) as h
    into s from app.pass_ledger l where l.pass_id = c.id;
  select * into c from app.passes p where p.id = c.id;
  if (c.kind = 'count' and (s.t <> c.total_uses or s.u <> c.remaining_uses))
     or (c.kind = 'unlimited' and (s.t <> 0 or s.u <> 0))
     or (c.cancel_limit is not null and s.cn <> c.cancels_left) or (c.cancel_limit is null and s.cn <> 0)
     or s.hd <> c.hold_days_left or s.h <> c.holds_left then
    raise exception 'apply_ledger: 원장 합계와 14 현재 값이 다름' using errcode = 'GT500';
  end if;
  return v_id;
end $$;

-- 접수 시 부모를 찾는 권한. 원래 S2 마감 선별과 분리한다.
grant select(id,center_member_id) on app.bookings to gym_command_accept;
create policy accept_lesson on app.classes for select to gym_command_accept using (
  exists(select from private.request_actor() r,private.check_actor(r.user_id,r.session_id,'registered',classes.center_id) a
    where a.code is null));
create policy accept_booking on app.bookings for select to gym_command_accept using (
  exists(select from private.request_actor() r,private.check_actor(r.user_id,r.session_id,'registered',bookings.center_id) a
    where a.code is null and a.center_member_id=bookings.center_member_id));
grant select(center_id,remaining_uses,exhausted_on) on app.passes to gym_command_accept;
create policy accept_zero on app.passes for select to gym_command_accept using(remaining_uses=0 and exhausted_on is null);
create policy accept_refresh on private.pending_commands for insert to gym_command_accept with check(
  operation='refresh_exhausted_passes' and actor_kind='system' and arguments='{}' and actor_id is null
  and auth_user_id is null and session_id is null);

grant select(class_type_id,ends_at,capacity,wait_capacity,opens_at,booking_closes_at,is_visible,cancelled_at)
  on app.classes to gym_command_exec;
grant select(pass_id,class_type_id) on app.pass_class_types to gym_command_exec;
grant select(pass_id,starts_on,effective_end,cancelled_at) on app.pass_holds to gym_command_exec;
grant select(booking_id,kind) on app.pass_ledger to gym_command_exec;
grant update(remaining_uses,cancels_left) on app.passes to gym_command_exec;
grant insert(center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at,confirmed_at,confirmed_via),
  update(confirmed_at,confirmed_via) on app.bookings to gym_command_exec;

create policy booking_pass on app.passes for select to gym_command_exec using(exists(
  select from private.pending_commands q where q.center_id=passes.center_id and
    ((q.operation='refresh_exhausted_passes' and remaining_uses=0)
     or (q.operation in ('book_class','join_waitlist','cancel_booking') and
       (passes.id=(q.arguments->>'pass_id')::uuid or q.operation='cancel_booking')))));
create policy booking_balance on app.passes for update to gym_command_exec using(exists(
  select from private.pending_commands q where q.center_id=passes.center_id and
    ((q.operation='refresh_exhausted_passes' and remaining_uses=0)
     or q.operation='cancel_booking' or (q.operation='book_class' and passes.id=(q.arguments->>'pass_id')::uuid))));
create policy booking_types on app.pass_class_types for select to gym_command_exec
  using(exists(select from app.passes where id=pass_id));
create policy booking_holds on app.pass_holds for select to gym_command_exec
  using(exists(select from app.passes where id=pass_id));
create policy booking_scope on app.bookings for select to gym_command_exec using(exists(
  select from private.pending_commands q where q.center_id=bookings.center_id and
    q.operation in ('book_class','join_waitlist','cancel_booking','cancel_wait')));
create policy booking_new on app.bookings for insert to gym_command_exec with check(exists(
  select from private.pending_commands q join app.center_members m on m.center_id=q.center_id and m.member_id=q.actor_id
    where q.center_id=bookings.center_id and m.id=bookings.center_member_id and m.status='active'
    and (q.arguments->>'class_id')::uuid=bookings.class_id and (q.arguments->>'pass_id')::uuid=bookings.pass_id
    and ((q.operation='book_class' and bookings.status='confirmed' and confirmed_via='member')
      or (q.operation='join_waitlist' and bookings.status='waiting'))));
-- record_booking_event는 전이 직후 행을 FOR NO KEY UPDATE로 다시 읽는다.
create policy booking_lock on app.bookings for update to gym_command_exec using(exists(
  select from private.pending_commands q where q.center_id=bookings.center_id
  and (q.operation in ('book_class','cancel_booking') or
    (q.operation='cancel_wait' and bookings.id=(q.arguments->>'booking_id')::uuid))))
  with check(exists(select from private.pending_commands q where q.center_id=bookings.center_id and
    ((q.operation='cancel_booking' and ((status='confirmed' and confirmed_via='automatic') or
      (status='expired' and close_reason='ineligible'))) or
     (q.operation in ('cancel_booking','cancel_wait') and bookings.id=(q.arguments->>'booking_id')::uuid
       and status='cancelled' and close_reason='member_cancel'))));
create policy booking_event on app.booking_events for insert to gym_command_exec with check(
  admin_id is null and ((actor_kind='member' and event_kind in ('create','cancel'))
  or (actor_kind='system' and event_kind='promote')) and exists(
    select from app.bookings b where b.id=booking_id and b.status=to_status));
create policy booking_entry on app.pass_ledger for insert to gym_command_exec with check(
  admin_id is null and exists(select from app.bookings b where b.id=booking_id and b.pass_id=pass_ledger.pass_id
    and ((pass_ledger.kind='debit' and b.status='confirmed' and
      ((actor_kind='system' and b.confirmed_via='automatic') or (actor_kind='member' and b.confirmed_via='member')))
      or (pass_ledger.kind in ('refund','cancel_use') and actor_kind='member' and b.status='cancelled'
        and b.close_reason='member_cancel'))));

create function core.booking_input(x jsonb) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  if x->>'class_id' is null or x->>'pass_id' is null or x-array['class_id','pass_id']<>'{}' then
    raise exception 'invalid' using errcode='GT400';
  end if;
  return jsonb_build_object('class_id',(x->>'class_id')::uuid,'pass_id',(x->>'pass_id')::uuid);
exception when invalid_text_representation then raise exception 'invalid' using errcode='GT400';
end $$;
create function core.cancel_input(x jsonb) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  if x->>'booking_id' is null or x-'booking_id'<>'{}' then raise exception 'invalid' using errcode='GT400'; end if;
  return jsonb_build_object('booking_id',(x->>'booking_id')::uuid);
exception when invalid_text_representation then raise exception 'invalid' using errcode='GT400';
end $$;

create function core.check_booking(c uuid,m uuid,lid uuid,pid uuid,mode text,excluded uuid,t timestamptz)
returns text language plpgsql stable security invoker set search_path='' as $$
declare l record; p app.passes; d date; seats int;
begin
  select class_type_id,starts_at,ends_at,capacity,wait_capacity,opens_at,booking_closes_at,cancel_closes_at,
    is_visible,cancelled_at into strict l from app.classes where id=lid and center_id=c;
  select * into p from app.passes where id=pid and center_member_id=m and center_id=c;
  if not found or not exists(select from app.center_members where id=m and center_id=c and status='active') then
    return 'ACCESS_DENIED';
  end if;
  if not l.is_visible or l.cancelled_at is not null then return 'STATE_CHANGED'; end if;
  if exists(select from app.bookings b where b.center_member_id=m and b.class_id=lid
      and b.id is distinct from excluded and b.status in ('confirmed','waiting')) then return 'STATE_CHANGED'; end if;
  if exists(select from app.bookings b join app.classes h on h.id=b.class_id where b.center_member_id=m
      and b.id is distinct from excluded and (b.status='confirmed' or (b.status='waiting' and t<h.cancel_closes_at))
      and h.starts_at<l.ends_at and l.starts_at<h.ends_at) then return 'TIME_CONFLICT'; end if;
  d:=(l.starts_at at time zone 'Asia/Seoul')::date;
  if p.revoked_at is not null then return 'PASS_REVOKED'; end if;
  if not exists(select from app.pass_class_types where pass_id=pid and class_type_id=l.class_type_id) then
    return 'PASS_TYPE_MISMATCH';
  end if;
  if p.ends_on<(t at time zone 'Asia/Seoul')::date then return 'PASS_EXPIRED'; end if;
  if d not between p.starts_on and p.ends_on then return 'PASS_OUT_OF_PERIOD'; end if;
  if exists(select from app.pass_holds where pass_id=pid and cancelled_at is null and d between starts_on and effective_end)
    then return 'PASS_ON_HOLD'; end if;
  if p.remaining_uses<=0 then return 'PASS_EXHAUSTED'; end if;
  if mode='automatic' then return null; end if;
  if t<l.opens_at then return 'NOT_OPEN'; end if;
  if t>=l.booking_closes_at then return 'BOOKING_CLOSED'; end if;
  select count(*) into seats from app.bookings where class_id=lid and status='confirmed';
  if mode='member' and seats>=l.capacity then return 'CLASS_FULL'; end if;
  if mode='wait' then
    if seats<l.capacity then return 'STATE_CHANGED'; end if;
    if t>=l.cancel_closes_at or (select count(*) from app.bookings where class_id=lid and status='waiting')>=l.wait_capacity
      then return 'WAITLIST_CLOSED'; end if;
  end if;
  return null;
end $$;

create function core.booking_effect(b app.bookings,n uuid,action text,t timestamptz)
returns void language plpgsql volatile security invoker set search_path='' as $$
declare p app.passes; updated app.passes; entry text; actor text:='member';
begin
  select * into strict p from app.passes where id=b.pass_id for no key update;
  updated:=p;
  if action='booking_cancelled' then
    updated.remaining_uses:=p.remaining_uses+1;
    updated.exhausted_on:=null;
    updated.cancels_left:=p.cancels_left-1;
    entry:=case when p.kind='count' then 'refund' when p.cancels_left is not null then 'cancel_use' end;
  elsif p.kind='count' then
    updated.remaining_uses:=p.remaining_uses-1;
    entry:='debit';
    if action='promoted' then actor:='system'; end if;
  end if;
  if entry is not null then
    perform core.apply_ledger(actor,null,entry,b.id,null,
      case action when 'promoted' then 'promote' when 'booking_cancelled' then 'member_cancel' else 'debit' end,
      null,p,updated);
    perform core.refresh_exhaustion(p.id,t);
  end if;
  perform core.notify(b.center_id,n,action,b.id,null,b.class_id,null,null);
end $$;

create function core.promote_waitlist(c uuid,lid uuid,t timestamptz) returns uuid[]
language plpgsql volatile security invoker set search_path='' as $$
declare b app.bookings; n uuid; cap int; changed uuid[]:='{}';
begin
  select capacity into cap from app.classes where center_id=c and id=lid and cancelled_at is null and t<cancel_closes_at;
  if not found then return changed; end if;
  for b in select * from app.bookings where class_id=lid and status='waiting' order by wait_no loop
    exit when (select count(*) from app.bookings where class_id=lid and status='confirmed')>=cap;
    select member_id into strict n from app.center_members where id=b.center_member_id and center_id=c;
    if core.check_booking(c,b.center_member_id,lid,b.pass_id,'automatic',b.id,t) is not null then
      update app.bookings set status='expired',closed_at=t,close_reason='ineligible' where id=b.id and status='waiting';
      if not found then raise exception 'expire' using errcode='GT500'; end if;
      perform core.record_booking_event('system',null,b.id,'expire',b,null);
      if n is not null then perform core.notify(c,n,'wait_ended',b.id,null,lid,null,null); end if;
    else
      update app.bookings set status='confirmed',confirmed_at=t,confirmed_via='automatic' where id=b.id and status='waiting';
      if not found then raise exception 'promote' using errcode='GT500'; end if;
      perform core.record_booking_event('system',null,b.id,'promote',b,null);
      perform core.booking_effect(b,n,'promoted',t);
    end if;
    changed:=array_append(changed,b.id);
  end loop;
  return changed;
end $$;

create function core.close_bookings(b app.bookings,n uuid,t timestamptz) returns void
language plpgsql volatile security invoker set search_path='' as $$
begin
  update app.bookings set status='cancelled',closed_at=t,close_reason='member_cancel' where id=b.id and status=b.status;
  if not found then raise exception 'cancel' using errcode='GT500'; end if;
  perform core.record_booking_event('member',null,b.id,'cancel',b,null);
  if b.status='confirmed' then
    perform core.booking_effect(b,n,'booking_cancelled',t);
    perform core.promote_waitlist(b.center_id,b.class_id,t);
  end if;
end $$;

create function core.booking_command(q uuid,c uuid,k text,n uuid,t timestamptz,x jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare op text; m uuid; b app.bookings; lid uuid:=(x->>'class_id')::uuid; pid uuid:=(x->>'pass_id')::uuid;
  err text; waiting boolean; seq bigint;
begin
  select operation into strict op from private.pending_commands where id=q and actor_id=n and center_id=c and actor_kind=k;
  select id into strict m from app.center_members where center_id=c and member_id=n and status='active';
  if op in ('book_class','join_waitlist') then
    waiting:=op='join_waitlist';
    err:=core.check_booking(c,m,lid,pid,case when waiting then 'wait' else 'member' end,null,t);
    if err is not null then return jsonb_build_object('code',err); end if;
    if waiting then select coalesce(max(wait_no),0)+1 into seq from app.bookings where class_id=lid; end if;
    insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at,confirmed_at,confirmed_via)
      values(c,m,lid,pid,case when waiting then 'waiting' else 'confirmed' end,seq,case when waiting then t end,
        case when not waiting then t end,case when not waiting then 'member' end) returning * into b;
    perform core.record_booking_event('member',null,b.id,'create',null,null);
    if not waiting then perform core.booking_effect(b,n,'booked',t); end if;
  else
    select * into b from app.bookings where id=(x->>'booking_id')::uuid and center_id=c and center_member_id=m;
    if not found then return '{"code":"ACCESS_DENIED"}'; end if;
    if (op='cancel_wait' and b.status<>'waiting') or (op='cancel_booking' and b.status<>'confirmed') then
      return '{"code":"STATE_CHANGED"}';
    end if;
    if op='cancel_booking' then
      if exists(select from app.classes where id=b.class_id and t>=cancel_closes_at) then return '{"code":"CANCEL_CLOSED"}'; end if;
      if exists(select from app.passes where id=b.pass_id and cancels_left=0) then return '{"code":"CANCEL_LIMIT_EXCEEDED"}'; end if;
    end if;
    perform core.close_bookings(b,n,t);
  end if;
  return jsonb_build_object('code','OK','ref',b.id);
end $$;

create function core.refresh_exhausted_passes(q uuid,c uuid,k text,a uuid,t timestamptz,x jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare pid uuid;
begin
  if k<>'system' or a is not null or x<>'{}' then raise exception 'system only' using errcode='GT500'; end if;
  for pid in select id from app.passes where center_id=c and remaining_uses=0 and exhausted_on is null order by id loop
    perform core.refresh_exhaustion(pid,t);
  end loop;
  return '{"code":"OK","ref":null}';
end $$;
grant execute on function core.refresh_exhausted_passes(uuid,uuid,text,uuid,timestamptz,jsonb),
  core.booking_input(jsonb),core.cancel_input(jsonb),core.booking_command(uuid,uuid,text,uuid,timestamptz,jsonb),
  core.check_booking(uuid,uuid,uuid,uuid,text,uuid,timestamptz),core.booking_effect(app.bookings,uuid,text,timestamptz),
  core.promote_waitlist(uuid,uuid,timestamptz),core.close_bookings(app.bookings,uuid,timestamptz) to gym_command_exec;

insert into private.command_operations(operation,actor_kind,required_role,normalizer,handler,result_key)
select op,'member','registered',case when op like 'cancel_%' then 'core.cancel_input(jsonb)'::regprocedure
  else 'core.booking_input(jsonb)'::regprocedure end,
  'core.booking_command(uuid,uuid,text,uuid,timestamptz,jsonb)'::regprocedure,'booking_id'
from unnest(array['book_class','cancel_booking','join_waitlist','cancel_wait']) op;
insert into private.command_operations(operation,actor_kind,required_role,normalizer,handler,result_key)
values('refresh_exhausted_passes','system',null,'core.cmd_expire_waits_input(jsonb)',
  'core.refresh_exhausted_passes(uuid,uuid,text,uuid,timestamptz,jsonb)',null);

create function api.book_class(class_id uuid,pass_id uuid,request_id uuid) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('book_class',$3,null,jsonb_build_object('class_id',$1,'pass_id',$2))
$$;
create function api.join_waitlist(class_id uuid,pass_id uuid,request_id uuid) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('join_waitlist',$3,null,jsonb_build_object('class_id',$1,'pass_id',$2))
$$;
create function api.cancel_booking(booking_id uuid,request_id uuid) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('cancel_booking',$2,null,jsonb_build_object('booking_id',$1))
$$;
create function api.cancel_wait(booking_id uuid,request_id uuid) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('cancel_wait',$2,null,jsonb_build_object('booking_id',$1))
$$;
grant execute on function api.book_class(uuid,uuid,uuid),api.join_waitlist(uuid,uuid,uuid),
  api.cancel_booking(uuid,uuid),api.cancel_wait(uuid,uuid) to authenticated;
reset role;
set role gym_command_accept;
create function private.refresh_exhausted_passes_centers() returns setof uuid
language sql stable security definer set search_path='' as $$
  select distinct center_id from app.passes where remaining_uses=0 and exhausted_on is null order by center_id
$$;
create function private.refresh_exhausted_passes(c uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare t timestamptz:=clock_timestamp();
begin
  if c is null then raise exception 'center' using errcode='22004'; end if;
  if not exists(select from app.passes where center_id=c and remaining_uses=0 and exhausted_on is null) then
    return '{"state":"NONE"}';
  end if;
  return private.accept(t,'refresh_exhausted_passes',gen_random_uuid(),c,'system',null,null,null,null,'{}');
end $$;
grant execute on function private.refresh_exhausted_passes_centers(),private.refresh_exhausted_passes(uuid)
  to gym_op_center_jobs;
create or replace function private.submit_command_from_session(p_operation text, p_request_id uuid, p_center_id uuid, p_input jsonb)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 판정 시각 t(첫 동작)
  u uuid; s uuid; v_spec record; v_now record; v_args jsonb; r jsonb;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select cs.actor_kind, cs.required_role into v_spec from private.command_spec(p_operation) cs;
  if not found or v_spec.actor_kind = 'system' then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if p_operation in ('book_class','join_waitlist','cancel_booking','cancel_wait') then
    select ca.code into v_now from private.check_actor(u,s,'member') ca;
    if v_now.code is not null then return private.envelope_fail(v_now.code); end if;
    begin
      v_args:=private.command_normalize(p_operation,p_input);
    exception when sqlstate 'GT400' then return private.envelope_fail('INVALID_INPUT');
    end;
    if p_operation in ('book_class','join_waitlist') then
      select center_id into p_center_id from app.classes where id=(v_args->>'class_id')::uuid;
    else
      select b.center_id into p_center_id from app.bookings b,private.check_actor(u,s,'registered',b.center_id) a
        where b.id=(v_args->>'booking_id')::uuid and a.code is null and b.center_member_id=a.center_member_id;
    end if;
    if p_center_id is null then return private.envelope_fail('ACCESS_DENIED'); end if;
  end if;
  if v_spec.required_role <> 'member' and p_center_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if v_spec.required_role = 'member' then
    select ca.code, ca.member_id as actor_id into v_now from private.check_actor(u, s, 'member') ca;
  elsif v_spec.required_role = 'registered' then
    select ca.code, ca.member_id as actor_id into v_now from private.check_actor(u, s, 'registered', p_center_id) ca;
  else
    select ca.code, ca.admin_id as actor_id into v_now from private.check_actor(u, s, 'admin', p_center_id) ca;
  end if;
  if v_now.code is not null then
    return private.envelope_fail(v_now.code);
  end if;
  if p_request_id is null or p_center_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if not exists (select 1 from app.centers c where c.id = p_center_id) then
    return private.envelope_fail('ACCESS_DENIED');
  end if;
  begin
    v_args := private.command_normalize(p_operation, p_input);
  exception when sqlstate 'GT400' then
    return private.envelope_fail('INVALID_INPUT');
  end;
  begin
    r := private.accept(t, p_operation, p_request_id, p_center_id, v_spec.actor_kind, v_now.actor_id, u, s, null, v_args);
  exception when lock_not_available or deadlock_detected or serialization_failure then
    return private.envelope_fail('TEMPORARILY_UNAVAILABLE');
  end;
  if r ->> 'state' = 'ACCEPTED' then
    return private.envelope_ok(pg_catalog.jsonb_build_object('state', 'ACCEPTED', 'command_id', r -> 'command_id'));
  end if;
  return private.envelope_fail('TEMPORARILY_UNAVAILABLE');   -- 멈춤·관찰 실패: 접수 미확정(새 t 로 재전송 가능)
end $$;
reset role;
set role gym_deploy;
revoke create on schema private from gym_command_accept;
reset role;
grant gym_deploy,gym_notify,gym_command_accept to postgres with inherit false,set false;
