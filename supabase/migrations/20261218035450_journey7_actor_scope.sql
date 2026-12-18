-- 작업 7. 로그인 문맥과 사본을 같은 분기에서 대조한다.
do $$ begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
end $$;
grant gym_deploy to postgres with inherit false, set true;
set role gym_deploy;
alter policy pending_commands_accept_insert on private.pending_commands with check (
  case when actor_kind='system' then
    operation='expire_waits' and arguments='{}'::jsonb and actor_id is null and auth_user_id is null and session_id is null
  else exists (
    select 1 from private.request_actor() ra, private.command_spec(pending_commands.operation) spec
    where ra.user_id=pending_commands.auth_user_id and ra.session_id=pending_commands.session_id
      and spec.actor_kind=pending_commands.actor_kind
      and case spec.required_role
        when 'member' then exists (
          select 1 from private.check_actor(ra.user_id,ra.session_id,'member') a
          where a.code is null and a.member_id=pending_commands.actor_id)
        when 'registered' then exists (
          select 1 from private.check_actor(ra.user_id,ra.session_id,'registered',pending_commands.center_id) a
          where a.code is null and a.member_id=pending_commands.actor_id)
        when 'admin' then exists (
          select 1 from private.check_actor(ra.user_id,ra.session_id,'admin',pending_commands.center_id) a
          where a.code is null and a.admin_id=pending_commands.actor_id)
        else false end)
  end);
reset role;
grant gym_deploy to postgres with inherit false, set false;
