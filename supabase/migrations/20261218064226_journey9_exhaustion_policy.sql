-- 06:121 회원 원장 범위. 0회 발급은 45가 즉시 exhausted_on을 기록한다.
-- 지연 중 조회에서 다시 찾을 사건은 마지막 음수 조정 또는 차감뿐이다.
do $$
begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
end $$;
grant gym_deploy,gym_class_read to postgres with inherit false,set true;
set role gym_deploy;
alter policy zero_event on app.pass_ledger
  using(kind in ('adjust','debit') and uses_delta<0 and exists(
    select from app.passes p where p.id=pass_id and p.remaining_uses=0));
grant create on schema private to gym_class_read;
reset role;
set role gym_class_read;
create or replace function private.pass_zero_day(pid uuid) returns date
language sql stable security definer set search_path='' as $$
  select (created_at at time zone 'Asia/Seoul')::date from app.pass_ledger
  where pass_id=pid and kind in ('adjust','debit') and uses_delta<0
  order by entry_no desc limit 1
$$;
reset role;
set role gym_deploy;
revoke create on schema private from gym_class_read;
reset role;
grant gym_deploy,gym_class_read to postgres with inherit false,set false;
notify pgrst,'reload schema';
