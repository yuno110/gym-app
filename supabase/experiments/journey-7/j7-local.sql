-- 로컬 폐기용 스택에서만 실행. 인증된 로컬 세션의 실제 RPC 진입점.
set local role gym_deploy;
create function api.gtj7_member(request_id uuid, center_id uuid, input jsonb) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select private.submit_command_from_session('gtj7_member', request_id, center_id, input)
$$;
create function api.gtj7_sleep() returns boolean
language plpgsql volatile security invoker set search_path='' as $$
begin
  perform pg_catalog.pg_sleep(2);
  return true;
end $$;
revoke all on function api.gtj7_member(uuid,uuid,jsonb),api.gtj7_sleep() from public, anon, service_role;
grant execute on function api.gtj7_member(uuid,uuid,jsonb),api.gtj7_sleep() to authenticated;
reset role;
notify pgrst, 'reload schema';
