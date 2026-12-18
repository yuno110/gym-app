set local role gym_deploy;
grant update(status,sort_order,disconnected_at) on app.center_members to postgres;
reset role;
-- 날짜 경계와 상태 조합 전용 합성 행. 실제 예약·출석 쓰기 경로는 사용하지 않는다.
select gen_random_uuid() a1,gen_random_uuid() a2,gen_random_uuid() a3,gen_random_uuid() a4,
       gen_random_uuid() a5,gen_random_uuid() a6,gen_random_uuid() a7,gen_random_uuid() a8 \gset
insert into app.classes(id,center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,
  capacity,wait_capacity,opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
select v.id,center_id,class_type_id,title,description,instructor_name,t,t+interval '30 minutes',
  2,2,t-interval '4 days',t-interval '2 hours',t-interval '1 hour',t-interval '10 minutes',v.visible
from app.classes cross join (values
  (:'a1'::uuid,0,true),(:'a2'::uuid,1,true),(:'a3'::uuid,2,true),(:'a4'::uuid,3,true),
  (:'a5'::uuid,4,true),(:'a6'::uuid,48,true),(:'a7'::uuid,72,true),(:'a8'::uuid,24,false)
) v(id,h,visible)
cross join lateral (select ((:'d'::date+2)::timestamp at time zone 'Asia/Seoul')+h*interval '1 hour' as t) clock
where classes.id=:'l';

insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via,
  attendance,checked_at,checked_by)
select :'C',:'ma',v.id,:'pa','confirmed',now(),'member',v.mark,
  case when mark is not null then now() end,case when mark is not null then :'teacher'::uuid end
from (values (:'a1'::uuid,'absent'),(:'a2'::uuid,'present'),(:'a3'::uuid,'present'),
             (:'a4'::uuid,null),(:'a7'::uuid,null),(:'a8'::uuid,null)) v(id,mark);

-- B와 순번을 반대 순서로 두며 bigint를 JS 안전 정수 밖에서도 검사한다.
insert into app.bookings(id,center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at)
values ('00000000-0000-4000-8000-000000b10002',:'C',:'ma',:'a6',:'pa','waiting',2,now()),
       ('00000000-0000-4000-8000-000000b10001',:'C',:'mb',:'a6',:'pb','waiting',9007199254740993,now()),
       (gen_random_uuid(),:'C',:'ma',:'a5',:'pa','waiting',1,now());
insert into app.bookings(id,center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via,
  wait_no,waited_at,attendance,checked_at,checked_by)
values ('00000000-0000-4000-8000-000000b10004',:'C',:'ma',:'l',:'pa','confirmed',now(),'member',
         null,null,null,null,null),
       ('00000000-0000-4000-8000-000000b10003',:'C',:'mb',:'l',:'pb','confirmed',now(),'automatic',
         7,now(),'present',now(),:'teacher');
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at,
  closed_at,close_reason)
values (:'C',:'ma',:'a6',:'pa','expired',1,now(),now(),'ineligible');
insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via,
  closed_at,close_reason,attendance,checked_at,checked_by)
values (:'C',:'ma',:'a6',:'pa','cancelled',now(),'member',now(),'admin_cancel','absent',now(),:'teacher');

-- 같은 문장 시각으로 경계를 고정하고 변경 후 다음 내부 문장에서 실제 authenticated RPC를 읽는다.
create function pg_temp.boundary(c uuid, lesson uuid, w uuid, u uuid, s uuid, au uuid, sa uuid,
                                 delta interval) returns void language plpgsql as $$
declare t timestamptz:=statement_timestamp(); d0 date:=(t at time zone 'Asia/Seoul')::date;
  future date:=d0+10; start_w timestamptz:=future::timestamp at time zone 'Asia/Seoul';
  active boolean:=delta>interval '0'; card jsonb;
begin
  update app.classes set starts_at=t+delta,ends_at=t+delta+interval '1 hour',opens_at=t-interval '1 day',
    booking_closes_at=t-interval '2 hours',cancel_closes_at=t-interval '1 hour',remind_at=t-interval '5 minutes'
    where id=lesson;
  update app.classes set starts_at=start_w,ends_at=start_w+interval '1 hour',opens_at=t-interval '1 day',
    booking_closes_at=t-interval '1 hour',cancel_closes_at=t+delta,remind_at=start_w-interval '5 minutes'
    where id=w;
  perform pg_temp.gtj7_claims(u,s);
  set local role authenticated;
  select v into strict card from jsonb_array_elements(api.list_my_bookings(c,d0-1,d0+2)->'data') v
    where v->>'class_id'=lesson::text;
  perform pg_temp.expect('b1-start-'||delta,(card->>'period')=case when active then 'upcoming' else 'past' end
    and api.get_calendar(c,((t+delta) at time zone 'Asia/Seoul')::date,
      ((t+delta) at time zone 'Asia/Seoul')::date+1)#>>'{data,0,marks,0}'='confirmed');
  perform pg_temp.expect('b1-cut-calendar-'||delta,api.get_calendar(c,future,future+1)->'data'=
    case when active then jsonb_build_array(jsonb_build_object('day',future,'marks',array['waiting']))
      else '[]'::jsonb end);
  reset role;
  perform pg_temp.gtj7_claims(au,sa);
  set local role authenticated;
  perform pg_temp.expect('b1-cut-roster-'||delta,
    jsonb_array_length(api.get_class_roster(c,w)#>'{data,waiting}')=case when active then 2 else 0 end
    and jsonb_array_length(api.get_class_roster(c,lesson)#>'{data,confirmed}')=2);
  reset role;
end $$;
