-- 작업 6 로컬 커밋 시험의 업무 거래 한 건(로컬 전용). 별도 연결에서 실행하고 결과는 실행기가 또 다른 연결에서 읽는다(08:25 증거).
-- 업무 거래 = 회원마다 17 확정 + 19 차감 + 18 사건(create) + 21 booked + 24(적격 기기마다). 작업 10 book_class 실행 분기 흉내.
-- -v NS= 회원 N 목록(콜론 구분, 예: N1 또는 N1:N2)  -v BS= 같은 순서의 새 예약 B 목록  -v L= 예약할 회차  -v FAIL=0|1 (1 이면 업무 끝에서 실패 주입, 전체 롤백)
-- (psql 변수는 DO 본문 안에서 펼쳐지지 않으므로 set_config 로 넘긴다)
-- 시험 전용 실행 역할 gtj6_exec 로 실행(j6-http-fixture.sql 이 만든 커밋 역할). 시험 도구 SET 창 필요.
\set ON_ERROR_STOP 1
\set VERBOSITY verbose
begin;
select set_config('gtj6.ns', :'NS', true), set_config('gtj6.bs', :'BS', true), set_config('gtj6.l', :'L', true), set_config('gtj6.fail', :'FAIL', true) \g /dev/null
set local role gtj6_exec;
do $f$
declare
  ns uuid[] := string_to_array(current_setting('gtj6.ns'), ':')::uuid[];
  bs uuid[] := string_to_array(current_setting('gtj6.bs'), ':')::uuid[];
  cf uuid := '00000000-0000-4000-8000-00000069f001';
  lf1 uuid := current_setting('gtj6.l')::uuid;
  i integer; m uuid; p0 app.passes; p1 app.passes;
begin
  for i in 1 .. array_length(ns, 1) loop
    select cm.id into m from app.center_members cm where cm.center_id = cf and cm.member_id = ns[i] and cm.status = 'active';
    select * into p0 from app.passes p where p.center_id = cf and p.center_member_id = m;
    insert into app.bookings (id, center_id, center_member_id, class_id, pass_id, status, confirmed_at, confirmed_via)
    values (bs[i], cf, m, lf1, p0.id, 'confirmed', now(), 'member');
    perform core.record_booking_event('member', null, bs[i], 'create', null::app.bookings, null);
    p1 := p0; p1.remaining_uses := p0.remaining_uses - 1;
    perform core.apply_ledger('member', null, 'debit', bs[i], null, 'debit', null, p0, p1);
    perform core.notify(cf, ns[i], 'booked', bs[i], null, lf1, null, null);
  end loop;
  if current_setting('gtj6.fail') = '1' then
    raise exception 'gtj6: 업무 끝에서 실패 주입' using errcode = 'GT599';
  end if;
end $f$;
reset role;
commit;
\echo TX_DONE
