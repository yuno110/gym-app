-- V39. 8단계 마무리: 확정된 회원 알림 문구, 센터 시간 값의 1년 상한, 승격·대기 정리의 조회 범위.
-- · 2026-12-23에 확정한 문장을 새로 만드는 알림에만 쓴다. 이미 저장된 알림은 고치지 않는다. 폐강·대기 종료·지난 수업 기록·대신 홀딩·
--   센터 연결 해제·등록 결과·새 공지의 문장은 그대로다.
-- · 본문은 60자를 넘으면 이름만 줄여 날짜와 결과를 남긴다. 이름은 일곱 글자까지 남긴다(V32와 같다).
-- · 39와 AM4의 네 시간 값은 최대 525,600분이다. 기존 결과를 찾은 뒤에 검사하므로 이미 끝난 요청의 재전송과 X8은 원래 결과다.
-- 이미 있던 함수는 V12·V14·V21·V22·V25·V31·V34의 최신 본문에서 필요한 줄만 바꿨다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_notify, gym_command_exec to %I with inherit false, set true',current_user);
end $$;

set role gym_deploy;
grant create on schema private to gym_auth;
grant create on schema core to gym_command_exec, gym_notify;
-- 센터의 대기만 바로 찾는다. 없으면 관리자 변경마다 도는 expire_waits가 센터의 지난 수업이나 예약 표를 모두 읽는다.
create index bookings_center_waiting_idx on app.bookings (center_id, class_id) where status = 'waiting';
reset role;

-- 1. 알림 문장.
set role gym_notify;
-- 이름 끝소리에 맞는 조사. 한글로 끝나지 않으면 둘 다 쓴다(V5부터의 방식).
create function core.particle(p_name text, p_closed text, p_open text) returns text
  language sql immutable security invoker set search_path = '' as $$
  select case when c between 44032 and 55203 then case when (c - 44032) % 28 = 0 then p_open else p_closed end
              else p_closed || '(' || p_open || ')' end
    from (select pg_catalog.ascii(pg_catalog.right(p_name, 1)) c) x
$$;
-- 연도는 기준 날짜의 연도와 다를 때만 쓴다. 기준은 오늘이거나 같은 문장의 앞 날짜다.
create function core.notice_day(p_day date, p_base date) returns text
  language sql immutable security invoker set search_path = '' as $$
  select pg_catalog.to_char(p_day, case when pg_catalog.date_part('year', p_day) = pg_catalog.date_part('year', p_base)
    then 'FMMM"월 "FMDD"일"' else 'FMYYYY"년 "FMMM"월 "FMDD"일"' end)
$$;
create function core.fit_name(p_name text, p_rest text) returns text
  language sql immutable security invoker set search_path = '' as $$
  select case when pg_catalog.length(p_name) > n then pg_catalog.left(p_name, n - 1) || '…' else p_name end
    from (select greatest(7, 60 - pg_catalog.length(p_rest)) n) x
$$;
-- 수업 시각 "1월 14일 (목) 19:00"과 이름, 결과를 잇는다.
create function core.class_notice(p_at timestamp, p_title text, p_tail text) returns text
  language plpgsql immutable security invoker set search_path = '' as $$
declare
  v_when text := pg_catalog.to_char(p_at, 'FMMM"월" FMDD"일"') || ' ('
    || (array['일', '월', '화', '수', '목', '금', '토'])[pg_catalog.date_part('dow', p_at)::integer + 1]
    || ') ' || pg_catalog.to_char(p_at, 'HH24:MI') || ' ';
begin
  return v_when || core.fit_name(p_title, v_when || p_tail) || p_tail;
end $$;
revoke all on function core.particle(text,text,text),core.notice_day(date,date),core.fit_name(text,text),
  core.class_notice(timestamp,text,text) from public;
grant execute on function core.particle(text,text,text),core.notice_day(date,date),core.fit_name(text,text) to gym_command_exec;

create or replace function core.notify(p_center_id uuid, p_member_id uuid, p_kind text, p_source_id uuid, p_class_id uuid,
                            p_pass_id uuid)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_cm uuid;
  v_ok boolean;
  v_at timestamp;
  v_when text;
  v_title text;
  v_body text;
  v_date date;
  b record;
  l record;
  p record;
  v_ledger_kind text;
  v_past boolean := false;
  v_tail text;
begin
  if p_center_id is null or p_member_id is null or p_source_id is null or p_kind is null
     or p_kind not in ('booked', 'promoted', 'booking_cancelled', 'wait_ended', 'class_cancelled', 'pass_issued')
     or (p_kind = 'pass_issued') <> (p_pass_id is not null) or (p_kind = 'pass_issued') = (p_class_id is not null) then
    raise exception 'notify: 이 단계에서 지원하지 않는 인자' using errcode = '22023';
  end if;
  -- 폐강의 원인은 예약이지만 사건 키는 수업이다. 같은 회원에게 한 건만 남는다.
  v_key := p_kind || ':' || case when p_kind = 'class_cancelled' then p_class_id else p_source_id end::text;
  select n.id into v_id from app.notifications n where n.member_id = p_member_id and n.event_key = v_key;
  if found then
    return v_id;
  end if;
  if p_kind = 'pass_issued' then
    select g.kind into v_ledger_kind from app.pass_ledger g
     where g.center_id = p_center_id and g.id = p_source_id and g.pass_id = p_pass_id;
    if v_ledger_kind is distinct from 'issue' then
      raise exception 'notify: 발급 원인(19 issue)이 없음' using errcode = '22023';
    end if;
    select ps.center_member_id, ps.name, ps.kind, ps.starts_on, ps.ends_on, ps.total_uses into p
      from app.passes ps where ps.center_id = p_center_id and ps.id = p_pass_id;
    v_cm := p.center_member_id;
  else
    select bk.center_member_id, bk.class_id, bk.status, bk.confirmed_at, bk.confirmed_via, bk.closed_at,
           bk.close_reason into b
      from app.bookings bk where bk.center_id = p_center_id and bk.id = p_source_id;
    if b.class_id is distinct from p_class_id then
      raise exception 'notify: 예약 원인이 없거나 회차가 다름' using errcode = '22023';
    end if;
    v_ok := case p_kind
      when 'booked' then b.status = 'confirmed' and b.confirmed_via in ('member', 'admin')
      when 'promoted' then b.status = 'confirmed' and b.confirmed_via = 'automatic'
      when 'booking_cancelled' then b.status = 'cancelled' and b.confirmed_at is not null
      when 'class_cancelled' then b.status in ('expired', 'cancelled') and b.close_reason = 'class_cancel'
      else b.status in ('expired', 'cancelled') and b.confirmed_at is null end;
    if not coalesce(v_ok, false) then
      raise exception 'notify: % 와 예약 상태가 맞지 않음', p_kind using errcode = '22023';
    end if;
    v_cm := b.center_member_id;
  end if;
  if not exists (select 1 from app.center_members cm
                  where cm.center_id = p_center_id and cm.id = v_cm and cm.member_id = p_member_id) then
    raise exception 'notify: 원인의 센터 회원이 수신자와 다름' using errcode = '22023';
  end if;
  if not exists (select 1 from app.center_members cm
                  where cm.center_id = p_center_id and cm.id = v_cm and cm.status = 'active') then
    return null;
  end if;
  if p_class_id is not null then
    select x.title, x.starts_at, x.ends_at into l from app.classes x where x.center_id = p_center_id and x.id = p_class_id;
    v_at := l.starts_at at time zone 'Asia/Seoul';
    v_date := v_at::date;
    if p_kind in ('wait_ended', 'class_cancelled') then
      -- 확정 문장. 60자를 넘으면 문장 끝이 남도록 수업 이름만 줄인다.
      v_title := case p_kind when 'wait_ended' then '대기 종료' else '수업 폐강' end;
      v_when := pg_catalog.to_char(v_at, 'FMMM"월" FMDD"일" ');
      v_tail := case p_kind when 'wait_ended' then ' 대기가 끝났어요.' else ' 수업이 폐강됐어요.' end;
      v_body := v_when || case when pg_catalog.length(v_when || l.title || v_tail) > 60
                    then pg_catalog.left(l.title, 59 - pg_catalog.length(v_when || v_tail)) || '…' else l.title end || v_tail;
    else
      -- 끝난 수업의 대리 예약·취소는 지난 기록이라고 알린다(02 4.9절). 처리 시각은 예약 행의 확정·종료 시각이다.
      v_past := case p_kind when 'booked' then b.confirmed_via = 'admin' and b.confirmed_at >= l.ends_at
                            when 'booking_cancelled' then b.close_reason = 'admin_cancel' and b.closed_at >= l.ends_at
                            else false end;
      v_when := case when v_past then pg_catalog.to_char(v_at, 'FMMM"월" FMDD"일"') || ' ('
                || (array['일', '월', '화', '수', '목', '금', '토'])[pg_catalog.date_part('dow', v_at)::integer + 1]
                || ') ' || pg_catalog.to_char(v_at, 'HH24:MI') || ' ' || l.title end;
      v_title := case p_kind when 'booked' then case when v_past then '지난 수업 기록이 추가됐어요' else '예약 확정' end
                             when 'promoted' then '대기 예약 확정'
                             else case when v_past then '지난 수업 기록이 취소됐어요' else '예약 취소' end end;
      v_body := case when not v_past then core.class_notice(v_at, l.title, case p_kind
                       when 'booked' then ' 예약이 확정됐어요.' when 'promoted' then ' 대기가 예약으로 바뀌었어요.'
                       else ' 예약이 취소됐어요.' end)
                     when pg_catalog.length(v_when) > 60 then pg_catalog.left(v_when, 59) || '…' else v_when end;
    end if;
  else
    v_title := '새 수강권';
    v_tail := core.particle(p.name, '이', '가') || ' 등록됐어요. '
              || core.notice_day(p.starts_on, (pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date)
              || case when p.ends_on = p.starts_on then ' 하루' else '~' || core.notice_day(p.ends_on, p.starts_on) end
              || '(' || case p.kind when 'count' then p.total_uses || '회' else '횟수 제한 없음' end || ')';
    v_body := core.fit_name(p.name, v_tail) || v_tail;
  end if;
  insert into app.notifications (member_id, center_id, kind, event_key, title, body, class_id, class_date, pass_id)
  values (p_member_id, p_center_id, p_kind, v_key, v_title, v_body, p_class_id, v_date, p_pass_id)
  returning id into v_id;
  return v_id;
end $$;

create or replace function core.remind_classes(p_center uuid, p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  stored timestamptz;
  n integer := 0;
begin
  for r in
    select b.id, m.member_id, l.id class_id, l.title, l.starts_at, l.starts_at at time zone 'Asia/Seoul' local_start
      from app.bookings b join app.classes l on l.id = b.class_id
      join app.center_members m on m.id = b.center_member_id
     where b.center_id = p_center and b.status = 'confirmed' and b.reminder_created_at is null
       and l.cancelled_at is null and b.confirmed_at <= l.remind_at and m.status = 'active'
       and m.approved_at <= l.remind_at and l.remind_at <= p_now and p_now < l.starts_at
     order by l.starts_at, b.id
  loop
    if pg_catalog.clock_timestamp() >= r.starts_at then continue; end if;
    begin
      insert into app.notifications(member_id, center_id, kind, event_key, title, body, class_id, class_date, push_before)
      values (r.member_id, p_center, 'class_reminder', 'class_reminder:' || r.id, '수업 시작 전 알림',
              core.class_notice(r.local_start, r.title, ' 수업이 있어요.'),
              r.class_id, r.local_start::date, r.starts_at)
      returning created_at into stored;
      if stored >= r.starts_at then
        raise exception '수업 시작 경과' using errcode = 'GJ001';
      end if;
      update app.bookings set reminder_created_at = stored
       where id = r.id and status = 'confirmed' and reminder_created_at is null;
      if not found then raise exception '수업 알림 생성 표식 불일치'; end if;
      n := n + 1;
    exception when sqlstate 'GJ001' then
      continue;
    end;
  end loop;
  return n;
end $$;

create or replace function core.remind_passes(p_center uuid, p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  stored timestamptz;
  d date := (p_now at time zone 'Asia/Seoul')::date;
  n integer := 0;
  v_tail text;
begin
  for r in
    select p.id, p.name, p.ends_on, m.member_id, 'pass_expiring:' || p.id || ':' ||
           pg_catalog.to_char(p.ends_on, 'YYYY-MM-DD') event_key
      from app.passes p join app.center_members m on m.id = p.center_member_id
     where p.center_id = p_center and p.revoked_at is null and p.ends_on = d + 5 and m.status = 'active'
     order by p.id
  loop
    if exists (select 1 from app.notifications f where f.member_id = r.member_id and f.event_key = r.event_key) then
      continue;
    end if;
    if (pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date <> d then exit; end if;
    v_tail := core.particle(r.name, '은', '는') || ' ' || core.notice_day(r.ends_on, d) || '까지 쓸 수 있어요.';
    begin
      insert into app.notifications(member_id, center_id, kind, event_key, title, body, pass_id)
      values (r.member_id, p_center, 'pass_expiring', r.event_key, '수강권 만료 임박',
              core.fit_name(r.name, v_tail) || v_tail, r.id)
      returning created_at into stored;
      if (stored at time zone 'Asia/Seoul')::date <> d then
        raise exception '만료 예고 날짜 경과' using errcode = 'GJ002';
      end if;
      n := n + 1;
    exception when sqlstate 'GJ002' then
      exit;
    end;
  end loop;
  return n;
end $$;
reset role;

set role gym_command_exec;
-- 46~49의 수강권 변경 알림. 정리된 예약과 대기는 0건이면 쓰지 않는다. 정리된 홀딩과 복구 횟수는 17·18에서 본다.
create function core.pass_notice(p_name text, p_change text, p_detail text, p_bookings jsonb) returns text
  language plpgsql immutable security invoker set search_path = '' as $$
declare
  v_cancelled integer := coalesce(pg_catalog.jsonb_array_length(p_bookings -> 'cancelled'), 0);
  v_ended integer := coalesce(pg_catalog.jsonb_array_length(p_bookings -> 'ended_waits'), 0);
  v_tail text := p_change || coalesce(' ' || nullif(pg_catalog.concat_ws(', ', p_detail,
    case when v_cancelled > 0 then '예약 ' || v_cancelled || '건 취소' end,
    case when v_ended > 0 then '대기 ' || v_ended || '건 종료' end), ''), '');
begin
  return core.fit_name(p_name, v_tail) || v_tail;
end $$;
revoke all on function core.pass_notice(text,text,text,jsonb) from public;

create or replace function core.revoke_pass(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
  p app.passes;
  v app.passes;
  v_entry uuid;
  v_bookings jsonb;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if p.revoked_at is not null then
    raise exception 'revoke_pass: 이미 회수' using errcode = 'GA005';
  end if;
  v := p;
  v.revoked_at := p_now;
  v_entry := core.apply_ledger(v_kind, p_admin_id, 'revoke', null, null, 'revoke', null, p, v);
  perform core.close_pass_holds(p_center_id, p.id, 'revoke', p_now);
  v_bookings := core.close_pass_bookings(p_center_id, p.id, null, 'revoke', p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_notice(p.name, core.particle(p.name, '이', '가') || ' 회수됐어요.', null, v_bookings));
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
    perform core.close_pass_holds(p_center_id, p.id, 'shorten', p_now);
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
      core.pass_notice(p.name, ' 종료일이 바뀌었어요.', core.notice_day(v_old, d) || ' → ' || core.notice_day(v_new, v_old), v_bookings));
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
    core.pass_notice(p.name, ' 횟수가 바뀌었어요.', '남은 횟수 ' || p.remaining_uses || '회 → ' || v.remaining_uses || '회', null));
  if p_admin_id is null then
    perform core.keep_change(jsonb_build_object('total_uses',p.total_uses,'remaining_uses',p.remaining_uses),
      (select jsonb_build_object('total_uses',x.total_uses,'remaining_uses',x.remaining_uses)
         from app.passes x where x.id = p.id));
  end if;
  return p.id;
end $$;

create or replace function core.admin_cancel_hold(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
  d date := (p_now at time zone 'Asia/Seoul')::date;
  h record;
  p app.passes;
  v app.passes;
  v_days integer;
  v_entry uuid;
  v_bookings jsonb;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select x.id, x.center_id, x.pass_id, x.starts_on, x.requested_end, x.effective_end, x.cancelled_at, x.ended_early_at into h
    from app.pass_holds x where x.id = (p_arguments ->> 'hold_id')::uuid and x.center_id = p_center_id;
  if h.id is null then
    raise exception 'admin_cancel_hold: 다른 센터 또는 없는 홀딩' using errcode = 'GA004';
  end if;
  select * into strict p from app.passes x where x.id = h.pass_id for no key update;
  select x.id, x.center_id, x.pass_id, x.starts_on, x.requested_end, x.effective_end, x.cancelled_at, x.ended_early_at into strict h
    from app.pass_holds x where x.id = h.id;
  if p.revoked_at is not null or h.cancelled_at is not null or h.ended_early_at is not null or h.effective_end < d then
    raise exception 'admin_cancel_hold: 상태 변화' using errcode = 'GA005';
  end if;
  v_days := h.requested_end - h.starts_on + 1;
  update app.pass_holds x set cancelled_at = p_now, ended_by = v_kind, admin_id = p_admin_id,
    app_action_id = core.app_action(p_center_id,p_admin_id) where x.id = h.id;
  v := p;
  v.hold_days_left := p.hold_days_left + v_days;
  v.holds_left := p.holds_left + 1;
  v.ends_on := p.ends_on - v_days;
  v_entry := core.apply_ledger(v_kind, p_admin_id, 'hold_cancel', null, h.id, 'hold_cancel', null, p, v);
  v_bookings := core.close_pass_bookings(p_center_id, p.id, v.ends_on, 'hold_cancel', p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_notice(p.name, ' 홀딩이 취소됐어요.',
                     '종료일 ' || core.notice_day(p.ends_on, d) || ' → ' || core.notice_day(v.ends_on, p.ends_on), v_bookings));
  return h.id;
end $$;
drop function core.pass_change_body(text,text,jsonb,jsonb);

-- 2. 센터 시간 값의 상한.
create or replace function core.update_center_settings(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  n record;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select * into strict n from pg_catalog.jsonb_to_record(p_arguments)
    as x(open_before_min integer, book_before_min integer, cancel_before_min integer, remind_before_min integer, wait_capacity integer);
  -- 상한은 1년이다. 전에 저장된 더 큰 값은 그대로 다시 보내면 받고, 바꾸는 칸만 막는다.
  if exists (select 1 from app.center_settings s where s.center_id = p_center_id
               and (n.open_before_min > 525600 and n.open_before_min <> s.open_before_min
                    or n.book_before_min > 525600 and n.book_before_min <> s.book_before_min
                    or n.cancel_before_min > 525600 and n.cancel_before_min <> s.cancel_before_min
                    or n.remind_before_min > 525600 and n.remind_before_min <> s.remind_before_min)) then
    raise exception 'update_center_settings: 1년 초과' using errcode = 'GA002';
  end if;
  update app.center_settings s set open_before_min = n.open_before_min, book_before_min = n.book_before_min,
         cancel_before_min = n.cancel_before_min, remind_before_min = n.remind_before_min, wait_capacity = n.wait_capacity
   where s.center_id = p_center_id
     and (s.open_before_min, s.book_before_min, s.cancel_before_min, s.remind_before_min, s.wait_capacity)
         is distinct from (n.open_before_min, n.book_before_min, n.cancel_before_min, n.remind_before_min, n.wait_capacity);
  if not found then
    if exists (select 1 from app.center_settings s where s.center_id = p_center_id) then
      raise exception 'update_center_settings: 같은 값' using errcode = 'GA002';
    end if;
    raise exception 'update_center_settings: 센터 설정 없음';
  end if;
  return p_center_id;
end $$;

-- 3. 겹침 검사는 그 센터의 예약과 수업만 본다. 결과는 같다.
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
              where b.center_id = p_center_id and h.center_id = p_center_id
                and b.center_member_id = p_center_member_id and b.id is distinct from p_exclude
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

set role gym_auth;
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
    if greatest((args->>'openBeforeMin')::integer,(args->>'bookBeforeMin')::integer,(args->>'cancelBeforeMin')::integer,
        (args->>'remindBeforeMin')::integer)>525600 then
      raise exception '설정 1년 초과' using errcode='GA002';
    end if;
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
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth;
revoke create on schema core from gym_command_exec, gym_notify;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_notify, gym_command_exec to %I with inherit false, set false',current_user);
end $$;
