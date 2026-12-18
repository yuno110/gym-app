-- 작업 7의 마감과 작업 10의 회원 변경을 하나의 UPDATE 정책으로 검사한다.
do $$ begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
end $$;
grant gym_deploy to postgres with inherit false, set true;
set role gym_deploy;

drop policy bookings_exec_update on app.bookings;
drop policy booking_lock on app.bookings;

-- FOR [NO KEY] UPDATE도 USING을 거친다. n이 NULL이면 기존 행의 잠금 가능 여부만 검사한다.
-- STABLE은 문장 시작 시점의 b를 읽는다. WITH CHECK는 같은 Q로 b와 새 행 n을 함께 검사한다.
-- 별도 SELECT로 같은 표의 UPDATE 정책 재귀를 피하며 호출자 SELECT 정책과 권한을 그대로 적용한다.
create function core.booking_transition(bid uuid, prior_status text, n app.bookings) returns boolean
language sql stable security invoker set search_path='' as $$
  select exists (
    select from app.bookings b
    join app.classes l on l.center_id=b.center_id and l.id=b.class_id
    join private.pending_commands q on q.center_id=b.center_id
    where b.id=bid and (prior_status is null or b.status=prior_status) and (
      -- 모든 명령의 사전 정리와 S2. 전이 직후에는 사건 기록용 재잠금만 가능하다.
      (l.cancel_closes_at<=q.received_at and (
        (b.status='waiting' and (n is null or
          (n.status='expired' and n.close_reason='deadline' and n.closed_at=q.received_at)))
        or (n is null and b.status='expired' and b.close_reason='deadline' and b.closed_at=q.received_at)))
      or (q.actor_kind='member' and exists (
        select from app.center_members m where m.center_id=b.center_id and m.id=b.center_member_id
          and m.member_id=q.actor_id and m.status='active'
      ) and (
        -- 생성 직후 재잠금. 예약 마감이 취소 마감보다 늦을 수 있다.
        (n is null and q.arguments->>'class_id'=b.class_id::text and q.arguments->>'pass_id'=b.pass_id::text and
          ((q.operation='book_class' and b.status='confirmed' and b.confirmed_via='member' and b.confirmed_at=q.received_at)
           or (q.operation='join_waitlist' and b.status='waiting' and b.waited_at=q.received_at)))
        or (q.arguments->>'booking_id'=b.id::text and l.cancel_closes_at>q.received_at and (
          (((q.operation='cancel_wait' and b.status='waiting') or (q.operation='cancel_booking' and b.status='confirmed'))
           and (n is null or (n.status='cancelled' and n.closed_at=q.received_at and n.close_reason='member_cancel'
             and n.confirmed_at is not distinct from b.confirmed_at and n.confirmed_via is not distinct from b.confirmed_via)))
          or (n is null and q.operation in ('cancel_wait','cancel_booking') and b.status='cancelled'
              and b.closed_at=q.received_at and b.close_reason='member_cancel')
        ))
      ))
      -- 같은 Q가 실제로 확정을 취소한 수업의 빈자리와 선두 대기만 처리한다.
      or (q.operation='cancel_booking' and q.actor_kind='member' and l.cancel_closes_at>q.received_at
        and l.cancelled_at is null and exists (
          select from app.bookings a join app.center_members m on m.id=a.center_member_id and m.center_id=a.center_id
          where a.id::text=q.arguments->>'booking_id' and a.center_id=b.center_id and a.class_id=l.id
            and m.member_id=q.actor_id and m.status='active' and a.status='cancelled'
            and a.confirmed_at is not null and a.close_reason='member_cancel' and a.closed_at=q.received_at
        ) and (
          (b.status='waiting'
            and (select count(*) from app.bookings s where s.class_id=l.id and s.status='confirmed')<l.capacity
            and not exists (select from app.bookings w where w.class_id=l.id and w.status='waiting' and w.wait_no<b.wait_no)
            and (n is null or (n.status='confirmed' and n.confirmed_via='automatic' and n.confirmed_at=q.received_at)
              or (n.status='expired' and n.close_reason='ineligible' and n.closed_at=q.received_at)))
          or (n is null and ((b.status='confirmed' and b.confirmed_via='automatic' and b.confirmed_at=q.received_at)
            or (b.status='expired' and b.close_reason='ineligible' and b.closed_at=q.received_at)))
        ))
    )
  )
$$;
revoke all on function core.booking_transition(uuid,text,app.bookings) from public,anon,authenticated,service_role;
grant execute on function core.booking_transition(uuid,text,app.bookings) to gym_command_exec;
create policy booking_transition on app.bookings for update to gym_command_exec
  using (core.booking_transition(id,status,null))
  with check (core.booking_transition(id,null,bookings));

reset role;
grant gym_deploy to postgres with inherit false, set false;
