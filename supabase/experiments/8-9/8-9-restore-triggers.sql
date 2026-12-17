-- 복원 뒤 auth 표 트리거 재설치(postgres). pg_dump -n 으로 우리 스키마만 덤프하면 auth.users·auth.sessions 의 트리거는
-- 그 표(auth 스키마) 소속이라 덤프에 들어가지 않는다(8-9 복원 시험 실측). 마이그레이션 11절과 같은 문장이며,
-- 트리거가 없던 동안의 세션 변화는 정기 대조(적용)로 맞춘다. 마이그레이션을 바꾸면 이 파일도 함께 바꾼다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
begin;
create trigger gym_session_mirror_insert after insert on auth.sessions
  for each row execute function private.mirror_session_insert();
create trigger gym_session_mirror_delete after delete on auth.sessions
  for each row execute function private.mirror_session_delete();
create trigger gym_user_mirror_delete after delete on auth.users
  for each row execute function private.mirror_user_delete();
create trigger gym_admin_flag_insert after insert on auth.users
  for each row when (new.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb)
  execute function private.mirror_admin_flag();
create trigger gym_admin_flag_update after update of raw_app_meta_data on auth.users
  for each row when (old.raw_app_meta_data -> 'gym_admin' is distinct from new.raw_app_meta_data -> 'gym_admin')
  execute function private.mirror_admin_flag();
create trigger gym_sync_confirmed_phone after update of phone, phone_confirmed_at on auth.users
  for each row when (old.phone is distinct from new.phone
                     or (old.phone_confirmed_at is null) <> (new.phone_confirmed_at is null))
  execute function private.sync_confirmed_phone();
select 'RECONCILE|' || string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror) from private.reconcile_auth_mirrors(true);
commit;
select 'TRIGGERS_DONE';
