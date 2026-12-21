-- =====================================================================================
-- V8 센터 연결 해제 명령: 회원 11 preview_disconnect·12 disconnect_center, 관리자 38 admin_disconnect와
--   관리자 해제 요약 알림(21 disconnected). V6 공용 정리 core.close_member_bookings 를 해제 경로에 연결한다
--   (V4·V5 머리 주석의 "다음 단계 연결 지점: 11·12·38(core.disconnect)", V6 머리 주석 "11·12·38 은 run_command 안에서
--   08 을 disconnected 로 바꾼 뒤 reason='disconnect' 로 부른다").
-- 근거: docs/foundation/02-requirements.md 4.9 "센터 연결 해제"·4.10 센터 연결 끊기,
--       docs/backend/04-table-specification.md 08·09 처리·21 disconnected 행·"연결 해제와 탈퇴",
--       05-database-functions.md 2장 4(잠금 순서 "신청·승인·해제는 대상 회원부터")·6(해제의 본인 마감 대기 알림 억제)·
--       4장 preview_disconnect 행·5장 "해제와 탈퇴", 06-security.md 3절 11·12·38 행·내부 함수 표(core.disconnect),
--       07-api-specification.md 1장 경로 대응표 11·12·38, 4장 11·12 행과 그 아래 문단, 6장 disconnected 행, 7장 38 행
--
-- 정한 것(문서 그대로)
--   - 11 preview_disconnect(C) 등록 조회: t 기준 취소 마감 전 확정(cancel)·유효 대기(endWait), 취소 마감은 지났으나 아직
--     시작 전인 확정(keep)을 시작·L 순 Slot 으로, 각 배열 길이와 횟수권 복구 합(refundUses)을 준다. 실행 보장 없는 예상치다.
--   - 12 disconnect_center(C) 등록 변경 → OK, 38 admin_disconnect(M) 관리자 변경 → M. 둘 다 active 에 한하고 공용
--     core.disconnect 로 01 의 네 값을 09(reason=disconnect, snapshot_no=기존 최대+1)에 복사한 뒤 08 을 disconnected
--     (N 유지, sort_order NULL, disconnected_at=t)로 바꾸고 V6 core.close_member_bookings(C,M,'disconnect',t)를 부른다.
--     취소 한도 0 도 복구하고 한도는 쓰지 않으며, 마감 후 확정은 남고, 본인 건별 알림은 없고, 다른 승격자는 일반 규칙이다.
--   - 38 만 요약 알림 한 건(21 disconnected, 사건 키 = disconnected:이번 해제의 09 사본 id)을 남긴다. 본문은 취소·복구된
--     일정과 복구 횟수, 끝난 대기, 마감 후 남은 일정과 건수를 나눠 적는다(07 6장 disconnected 행). 12 는 알림이 없다.
--   - 잠금 순서(05 2장 4): 대상 회원 01(FOR NO KEY UPDATE) → 센터 05 → 주체 재검사 → 08 재조회. 38 은 M 의 회원 N 을 먼저
--     찾아 01 을 잡고, 센터를 잡은 뒤 M 의 회원이 바뀌었으면(그 사이 탈퇴·복구) 새 회원 잠금을 요구하지 않고 GA005 로 멈춘다.
--   - 거절: 12 는 접수에서 그 C 의 active 등록을 요구하고(06 3절 "등록 접수") 잠금 뒤 등록이 사라졌으면 GA004(권한), 38 은
--     다른 센터·없는 M 은 GA004(존재를 숨김), 이미 disconnected·withdrawn 은 GA005(07 7장 "active만, 종료 경합은 상태").
--   - 멱등: 실행 통로 그대로(같은 키·같은 해시는 저장 결과, 다른 해시는 GA006). 12 의 같은 R 재전송은 접수의 등록 검사가
--     먼저라 성공 뒤에는 GA004 다(07 2장 3 "회원 변경의 UNKNOWN 은 현재 권한이 확인될 때만 같은 R 재전송", 22~25 와 같다).
--     동시에 들어온 같은 R 은 요청 키 잠금 뒤 저장 결과를 받는다. 38 은 관리 권한이 남으므로 같은 R 이 같은 M 을 받는다.
--
-- 이번에 만들지 않은 것(근거와 함께 대응표 V8 절에 적음)
--   - 24 발송 대기 중단 private.skip_disconnected_push(07 8장 I4, 06 5절): 24 push_outbox 표가 아직 없다(대응표 "미이식",
--     21 생성 뒤 24 는 "다음 단계 연결 지점"). 24 를 만드는 단계가 이 해제 분기에 연결한다(다음 단계 연결 지점).
--   - 해제 중 일반 알림 숨김·재승인 뒤 복원(28·29·30 조회): 알림 조회가 아직 없다. 새 일반 알림은 V5 core.notify 가
--     M 비활성이면 만들지 않으므로 해제 중 생성 0건은 이미 지켜진다.
--   - 회수권(46 미구현)의 미리보기 복구 수: 11 의 소유자(gym_booking_read)는 미회수 14 만 읽는다. 지금은 회수 경로가 없어
--     모든 권이 보인다. 회수(46)를 만드는 단계가 11 의 refundUses 에 회수된 횟수권을 넣는다(다음 단계 연결 지점).
--
-- V2~V7 규약을 따른다(V4 머리 주석과 같음). 새 역할·새 SQLSTATE·새 advisory 이름 공간은 없다. V1~V7 은 고치지 않고 V5 의
--   command_arguments·run_command·accept_command 는 같은 서명의 CREATE OR REPLACE 로 다시 정의한다(소유자·EXECUTE 유지).
-- =====================================================================================

-- 0. 실행 계정 확인(V1 과 같은 규칙)
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 역할을 만들 수 있는 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE.
do $$
begin
  execute format('grant gym_deploy, gym_notify, gym_command_accept, gym_command_exec, gym_booking_read to %I '
                 'with inherit false, set true', current_user);
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 소유자별 표 권한과 정책(06 테이블별 적용표·내부 정책. 대상은 같은 거래의 26 행의 C·동작·주체·인자로 좁힌다)
--    정책 안에서 같은 표를 다시 읽지 않도록(재귀 정책) 08 의 대상은 26 행과의 행 비교로만 적는다.
-- -------------------------------------------------------------------------------------
set role gym_deploy;

-- 1-1. 실행 소유자 gym_command_exec
-- 01: 38 의 대상 M 의 회원 N(잠금·사본용 프로필). 12 는 V4 의 "회원 동작은 주체 N" 정책 그대로다.
create policy members_exec_disconnect_select on app.members for select to gym_command_exec
  using (id in (select cm.member_id from app.center_members cm join private.pending_commands q
                  on q.actor_kind = 'admin' and q.operation = 'admin_disconnect' and q.center_id = cm.center_id
                 and cm.id::text = q.arguments ->> 'center_member_id'));
create policy members_exec_disconnect_lock on app.members for update to gym_command_exec
  using (id in (select cm.member_id from app.center_members cm join private.pending_commands q
                  on q.actor_kind = 'admin' and q.operation = 'admin_disconnect' and q.center_id = cm.center_id
                 and cm.id::text = q.arguments ->> 'center_member_id'))
  with check (false);
-- 08: 해제 전이 active → disconnected 만, 12 는 주체 N 의 그 C 행, 38 은 인자 M(열 권한은 V4 4-11 그대로)
create policy center_members_exec_disconnect on app.center_members for update to gym_command_exec
  using (status = 'active'
         and ((center_id, member_id) in (select q.center_id, q.actor_id from private.pending_commands q
                                          where q.actor_kind = 'member' and q.operation = 'disconnect_center')
              or (center_id, id::text) in (select q.center_id, q.arguments ->> 'center_member_id'
                                             from private.pending_commands q
                                            where q.actor_kind = 'admin' and q.operation = 'admin_disconnect')))
  with check (status = 'disconnected'
              and ((center_id, member_id) in (select q.center_id, q.actor_id from private.pending_commands q
                                               where q.actor_kind = 'member' and q.operation = 'disconnect_center')
                   or (center_id, id::text) in (select q.center_id, q.arguments ->> 'center_member_id'
                                                  from private.pending_commands q
                                                 where q.actor_kind = 'admin' and q.operation = 'admin_disconnect')));
-- 09: 해제 사본 추가(아직 active 인 대상 M 만, reason=disconnect). 읽기는 V4 4-11 그대로(대상 센터).
grant insert (center_id, center_member_id, name, phone, birth_date, gender, captured_at, reason, snapshot_no)
   on app.member_snapshots to gym_command_exec;
create policy member_snapshots_exec_disconnect_insert on app.member_snapshots for insert to gym_command_exec
  with check (reason = 'disconnect'
              and (center_id, center_member_id) in (
                select cm.center_id, cm.id from app.center_members cm join private.pending_commands q
                    on q.center_id = cm.center_id
                 where cm.status = 'active'
                   and ((q.actor_kind = 'member' and q.operation = 'disconnect_center' and cm.member_id = q.actor_id)
                        or (q.actor_kind = 'admin' and q.operation = 'admin_disconnect'
                            and cm.id::text = q.arguments ->> 'center_member_id'))));

-- 1-2. 알림 생성 소유자 gym_notify: 38 요약의 원인(09 사본·08 해제 시각)과 본문 재료(17 종료 시각·원인·권, 14 종류)
grant select (id, center_id, center_member_id, captured_at, reason) on app.member_snapshots to gym_notify;
create policy member_snapshots_notify_select on app.member_snapshots for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q));
grant select (disconnected_at) on app.center_members to gym_notify;
grant select (pass_id, closed_at, close_reason) on app.bookings to gym_notify;
--   21 추가 정책은 V4·V5 와 같이 같은 거래 26 행의 C 로만 좁힌다(gym_notify 는 26 의 center_id 열만 읽는다. 원인 대조는
--   core.notify_disconnected 가 09 사본·08 해제 시각으로 한다). 같은 표의 다른 INSERT 정책과 OR 로 묶이므로 이 정책에서
--   읽을 수 없는 열을 쓰면 다른 종류의 알림 추가까지 42501 이 된다.
create policy notifications_notify_insert_disconnected on app.notifications for insert to gym_notify
  with check (kind = 'disconnected' and center_id in (select q.center_id from private.pending_commands q));

-- 진입 함수 소유자가 private·core 에 함수를 만들 수 있도록 같은 거래 안에서 CREATE 를 임시로 준다(local-setup 작성 규칙).
grant create on schema private to gym_command_accept, gym_command_exec, gym_booking_read;
grant create on schema core to gym_notify, gym_command_exec;

-- -------------------------------------------------------------------------------------
-- 2. 실행 통로 인자 정규화 다시 정의(V5 3-1 과 같은 서명·소유자 gym_deploy). V4·V5 동작은 그대로 두고 12·38 을 더한다.
-- -------------------------------------------------------------------------------------
create or replace function private.command_arguments(p_operation text, p_arguments jsonb) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v_keys text[];
  v_given text[];
  v_mode text;
  v_m uuid;
  v_s uuid;
  v_ids uuid[];
  v_n integer;
  v_start timestamptz;
  v_end timestamptz;
  v_on date;
  v_off date;
  v_kind text;
begin
  v_keys := case p_operation
    when 'request_join' then array['term_id']
    when 'cancel_join' then array['join_request_id']
    when 'delete_rejected_join' then array['join_request_id']
    when 'reject_join' then array['join_request_id']
    when 'approve_join' then array['center_member_id', 'confirmed', 'join_request_id', 'mode', 'previous_snapshot_id',
                                   'review']
    when 'book_class' then array['class_id', 'pass_id']
    when 'join_waitlist' then array['class_id', 'pass_id']
    when 'cancel_booking' then array['booking_id']
    when 'cancel_wait' then array['booking_id']
    when 'create_class_type' then array['name']
    when 'create_class' then array['capacity', 'class_type_id', 'description', 'ends_at', 'instructor_name', 'is_visible',
                                   'starts_at', 'title', 'wait_capacity']
    when 'issue_pass' then array['cancel_limit', 'center_member_id', 'class_type_ids', 'ends_on', 'hold_count_limit',
                                 'hold_days_limit', 'kind', 'name', 'starts_on', 'total_uses']
    when 'disconnect_center' then array[]::text[]
    when 'admin_disconnect' then array['center_member_id']
    end;
  if v_keys is null or p_arguments is null or pg_catalog.jsonb_typeof(p_arguments) <> 'object' then
    raise exception 'command_arguments: 동작 또는 인자 형식' using errcode = 'GA002';
  end if;
  select coalesce(pg_catalog.array_agg(k order by k collate "C"), array[]::text[]) into v_given
    from pg_catalog.jsonb_object_keys(p_arguments) k;
  if v_given <> v_keys then
    raise exception 'command_arguments: 인자 키' using errcode = 'GA002';
  end if;
  begin
    if p_operation = 'request_join' then
      if pg_catalog.jsonb_typeof(p_arguments -> 'term_id') <> 'string' then
        raise exception 'term_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('term_id', ((p_arguments ->> 'term_id')::uuid)::text);
    elsif p_operation in ('cancel_join', 'delete_rejected_join', 'reject_join') then
      if pg_catalog.jsonb_typeof(p_arguments -> 'join_request_id') <> 'string' then
        raise exception 'join_request_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('join_request_id', ((p_arguments ->> 'join_request_id')::uuid)::text);
    elsif p_operation = 'approve_join' then
      -- 36 approve_join(V4 와 같음)
      v_mode := p_arguments ->> 'mode';
      v_m := (p_arguments ->> 'center_member_id')::uuid;
      v_s := (p_arguments ->> 'previous_snapshot_id')::uuid;
      if pg_catalog.jsonb_typeof(p_arguments -> 'join_request_id') <> 'string'
         or v_mode is null or v_mode not in ('new', 'reconnect', 'restore')
         or pg_catalog.jsonb_typeof(p_arguments -> 'review') <> 'string'
         or pg_catalog.btrim(p_arguments ->> 'review') = ''
         or p_arguments -> 'confirmed' is distinct from 'true'::jsonb
         or pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') not in ('string', 'null')
         or pg_catalog.jsonb_typeof(p_arguments -> 'previous_snapshot_id') not in ('string', 'null')
         or (v_m is null) <> (v_s is null) or (v_m is null) <> (v_mode = 'new') then
        raise exception 'approve_join 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object(
        'join_request_id', ((p_arguments ->> 'join_request_id')::uuid)::text, 'mode', v_mode,
        'review', p_arguments ->> 'review', 'center_member_id', v_m::text, 'previous_snapshot_id', v_s::text,
        'confirmed', true);
    elsif p_operation in ('book_class', 'join_waitlist') then
      -- 22·24 (L,P)
      if pg_catalog.jsonb_typeof(p_arguments -> 'class_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string' then
        raise exception 'class_id·pass_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('class_id', ((p_arguments ->> 'class_id')::uuid)::text,
                                           'pass_id', ((p_arguments ->> 'pass_id')::uuid)::text);
    elsif p_operation in ('cancel_booking', 'cancel_wait') then
      -- 23·25 (B)
      if pg_catalog.jsonb_typeof(p_arguments -> 'booking_id') <> 'string' then
        raise exception 'booking_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('booking_id', ((p_arguments ->> 'booking_id')::uuid)::text);
    elsif p_operation = 'disconnect_center' then
      -- 12 disconnect_center(C): 인자 없음(C 는 경로, 대상은 주체 본인의 그 센터 M)
      return '{}'::jsonb;
    elsif p_operation = 'admin_disconnect' then
      -- 38 admin_disconnect(M)
      if pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') <> 'string' then
        raise exception 'center_member_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('center_member_id', ((p_arguments ->> 'center_member_id')::uuid)::text);
    elsif p_operation = 'create_class_type' then
      -- 40 (name:s) 공백 이름은 입력 오류, 동명 허용(07 7장)
      if pg_catalog.jsonb_typeof(p_arguments -> 'name') <> 'string'
         or pg_catalog.length(pg_catalog.btrim(p_arguments ->> 'name')) = 0 then
        raise exception 'name' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('name', p_arguments ->> 'name');
    elsif p_operation = 'create_class' then
      -- 41 NewLesson(07 7장). 시각은 오프셋 필수 RFC 3339, 시작의 한국 시각은 9999-12-31 자정 미만(07 1장 배타 상한).
      --   정원 양수, 대기 정원 NULL(센터 기본값) 또는 0 이상. 시작 < 종료와 네 시각 순서는 create_class·CHECK 가 본다.
      if pg_catalog.jsonb_typeof(p_arguments -> 'class_type_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'title') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'description') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'instructor_name') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'is_visible') <> 'boolean'
         or pg_catalog.jsonb_typeof(p_arguments -> 'starts_at') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'ends_at') <> 'string'
         or (p_arguments ->> 'starts_at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$'
         or (p_arguments ->> 'ends_at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then
        raise exception 'create_class 인자' using errcode = 'GA002';
      end if;
      v_start := (p_arguments ->> 'starts_at')::timestamptz;
      v_end := (p_arguments ->> 'ends_at')::timestamptz;
      if (v_start at time zone 'Asia/Seoul') >= timestamp '9999-12-31 00:00:00' or v_start >= v_end then
        raise exception 'create_class 시각' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object(
        'class_type_id', ((p_arguments ->> 'class_type_id')::uuid)::text,
        'title', p_arguments ->> 'title', 'description', p_arguments ->> 'description',
        'instructor_name', p_arguments ->> 'instructor_name', 'is_visible', p_arguments -> 'is_visible',
        'starts_at', private.utc_text(v_start), 'ends_at', private.utc_text(v_end),
        'capacity', private.json_integer(p_arguments -> 'capacity', 1, false),
        'wait_capacity', private.json_integer(p_arguments -> 'wait_capacity', 0, true));
    end if;
    -- 45 issue_pass Issue(07 7장): active M, 시작 ≤ 종료(≤ 9999-12-31), 한도·전체 0 이상, count 는 전체 필수,
    --   unlimited 는 전체 NULL, 같은 C 의 K 한 개 이상(중복·NULL 원소는 입력 오류). 취소 한도 NULL 은 무제한.
    v_kind := p_arguments ->> 'kind';
    if pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') <> 'string'
       or pg_catalog.jsonb_typeof(p_arguments -> 'name') <> 'string'
       or pg_catalog.length(pg_catalog.btrim(p_arguments ->> 'name')) = 0
       or pg_catalog.jsonb_typeof(p_arguments -> 'kind') <> 'string' or v_kind not in ('count', 'unlimited')
       or pg_catalog.jsonb_typeof(p_arguments -> 'starts_on') <> 'string'
       or pg_catalog.jsonb_typeof(p_arguments -> 'ends_on') <> 'string'
       or (p_arguments ->> 'starts_on') !~ '^\d{4}-\d{2}-\d{2}$' or (p_arguments ->> 'ends_on') !~ '^\d{4}-\d{2}-\d{2}$'
       or pg_catalog.jsonb_typeof(p_arguments -> 'class_type_ids') <> 'array'
       or (v_kind = 'count') <> (pg_catalog.jsonb_typeof(p_arguments -> 'total_uses') = 'number') then
      raise exception 'issue_pass 인자' using errcode = 'GA002';
    end if;
    v_on := (p_arguments ->> 'starts_on')::date;
    v_off := (p_arguments ->> 'ends_on')::date;
    if v_on > v_off or exists (select 1 from pg_catalog.jsonb_array_elements(p_arguments -> 'class_type_ids') e
                                where pg_catalog.jsonb_typeof(e) <> 'string') then
      raise exception 'issue_pass 기간·종류' using errcode = 'GA002';
    end if;
    select pg_catalog.array_agg(x order by x), pg_catalog.count(distinct x) into v_ids, v_n
      from (select (e #>> '{}')::uuid x from pg_catalog.jsonb_array_elements(p_arguments -> 'class_type_ids') e) z;
    if v_ids is null or v_n <> pg_catalog.cardinality(v_ids) then
      raise exception 'issue_pass 종류 집합' using errcode = 'GA002';
    end if;
    return pg_catalog.jsonb_build_object(
      'center_member_id', ((p_arguments ->> 'center_member_id')::uuid)::text, 'name', p_arguments ->> 'name',
      'kind', v_kind, 'starts_on', v_on::text, 'ends_on', v_off::text,
      'total_uses', private.json_integer(p_arguments -> 'total_uses', 0, v_kind = 'unlimited'),
      'cancel_limit', private.json_integer(p_arguments -> 'cancel_limit', 0, true),
      'hold_days_limit', private.json_integer(p_arguments -> 'hold_days_limit', 0, false),
      'hold_count_limit', private.json_integer(p_arguments -> 'hold_count_limit', 0, false),
      'class_type_ids', (select pg_catalog.jsonb_agg(x::text order by x) from pg_catalog.unnest(v_ids) x));
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
                  or numeric_value_out_of_range then
    raise exception 'command_arguments: UUID·시각·날짜·정수 형식' using errcode = 'GA002';
  end;
end $$;

reset role;

-- -------------------------------------------------------------------------------------
-- 3. 38 요약 알림 core.notify_disconnected(C, N, 09 사본 id)(소유 gym_notify, SECURITY DEFINER. 04 21 disconnected 행,
--    07 6장 disconnected 행, 02 4.9·4.10 "관리자가 끊는 경우"). 사건 키 = disconnected:사본 id(해제 한 번에 사본 하나).
--    같은 키가 있으면 기존 id. 원인은 이 C 의 reason=disconnect 사본과 그 M 이 수신자 N 의 disconnected(해제 시각 = 사본 시각)
--    인지 대조한다(아니면 불변식 오류 22023). 연결 예외 종류라 active 검사는 없다.
--    본문 재료는 호출자가 넘기지 않고 다시 읽는다: 이번 해제 시각 t 에 disconnect 로 닫힌 M 의 확정(취소·복구)과 대기(종료),
--    t 뒤에 시작하는 남은 확정(마감 후 유지). 일정은 "M월 D일 (요일) HH:MI 제목"(V5 core.notify 와 같은 꼴), 시작·L 순.
--    제목 "센터 연결 해제"는 02 용어 표의 알림 이름이다. 본문 문장은 확정 문구가 없어 이 단계의 임시 문구다(보고에 적음).
--    다음 단계 연결 지점: 22 설정·24 발송 대기(V5 core.notify 와 같음).
-- -------------------------------------------------------------------------------------
set role gym_notify;
create function core.notify_disconnected(p_center_id uuid, p_member_id uuid, p_snapshot_id uuid)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_center_name text;
  s record;
  v_cancelled text[];
  v_refunded integer;
  v_ended text[];
  v_kept text[];
  v_body text;
begin
  if p_center_id is null or p_member_id is null or p_snapshot_id is null then
    raise exception 'notify_disconnected: 인자 오류' using errcode = '22023';
  end if;
  v_key := 'disconnected:' || p_snapshot_id::text;
  select n.id into v_id from app.notifications n where n.member_id = p_member_id and n.event_key = v_key;
  if found then
    return v_id;
  end if;
  select c.name into v_center_name from app.centers c where c.id = p_center_id;
  if v_center_name is null then
    raise exception 'notify_disconnected: 발생 센터 없음' using errcode = '22023';
  end if;
  select x.center_member_id, x.captured_at into s from app.member_snapshots x
   where x.id = p_snapshot_id and x.center_id = p_center_id and x.reason = 'disconnect';
  if s.center_member_id is null or not exists (
       select 1 from app.center_members cm
        where cm.center_id = p_center_id and cm.id = s.center_member_id and cm.member_id = p_member_id
          and cm.status = 'disconnected' and cm.disconnected_at = s.captured_at) then
    raise exception 'notify_disconnected: 해제 원인(09 disconnect 사본·08 disconnected)이 없음' using errcode = '22023';
  end if;

  with slot as (
    select b.status, b.close_reason, b.closed_at, l.starts_at, p.kind as pass_kind,
           pg_catalog.to_char(l.starts_at at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일"') || ' ('
             || (array['일', '월', '화', '수', '목', '금', '토'])[
                  pg_catalog.date_part('dow', l.starts_at at time zone 'Asia/Seoul')::integer + 1]
             || ') ' || pg_catalog.to_char(l.starts_at at time zone 'Asia/Seoul', 'HH24:MI') || ' ' || l.title as label,
           l.id as class_id
      from app.bookings b
      join app.classes l on l.center_id = b.center_id and l.id = b.class_id
      left join app.passes p on p.center_id = b.center_id and p.id = b.pass_id
     where b.center_id = p_center_id and b.center_member_id = s.center_member_id)
  select pg_catalog.array_agg(x.label order by x.starts_at, x.class_id)
           filter (where x.status = 'cancelled' and x.close_reason = 'disconnect' and x.closed_at = s.captured_at),
         pg_catalog.count(*) filter (where x.status = 'cancelled' and x.close_reason = 'disconnect'
                                       and x.closed_at = s.captured_at and x.pass_kind = 'count')::integer,
         pg_catalog.array_agg(x.label order by x.starts_at, x.class_id)
           filter (where x.status = 'expired' and x.close_reason = 'disconnect' and x.closed_at = s.captured_at),
         pg_catalog.array_agg(x.label order by x.starts_at, x.class_id)
           filter (where x.status = 'confirmed' and x.starts_at > s.captured_at)
    into v_cancelled, v_refunded, v_ended, v_kept
    from slot x;

  v_body := v_center_name || ' 연결이 해제됐어요.';
  if v_cancelled is not null then
    v_body := v_body || ' 취소된 예약 ' || pg_catalog.cardinality(v_cancelled) || '건'
              || case when v_refunded > 0 then '(횟수 ' || v_refunded || '회 복구)' else '' end
              || ': ' || pg_catalog.array_to_string(v_cancelled, ', ') || '.';
  end if;
  if v_ended is not null then
    v_body := v_body || ' 끝난 대기 ' || pg_catalog.cardinality(v_ended) || '건: '
              || pg_catalog.array_to_string(v_ended, ', ') || '.';
  end if;
  if v_kept is not null then
    v_body := v_body || ' 취소 마감이 지나 남은 예약 ' || pg_catalog.cardinality(v_kept) || '건: '
              || pg_catalog.array_to_string(v_kept, ', ') || '. 수업에 오지 않으면 결석으로 기록돼요.';
  end if;
  insert into app.notifications (member_id, center_id, kind, event_key, title, body)
  values (p_member_id, p_center_id, 'disconnected', v_key, '센터 연결 해제', v_body)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function core.notify_disconnected(uuid, uuid, uuid) from public;
grant execute on function core.notify_disconnected(uuid, uuid, uuid) to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 4. 해제 업무 함수(core.*, 소유 gym_command_exec, SECURITY INVOKER — run_command 안에서만 실행된다)
-- -------------------------------------------------------------------------------------
set role gym_command_exec;

-- 4-1. 공용 해제 core.disconnect(C, M, t) → 정리 결과(05 5장 "core.disconnect(M,reason) → 취소·유지 목록", 06 내부 함수 표).
--      호출자가 대상 회원 01 → 센터 05 를 잡고 주체를 다시 확인한 뒤 부른다. 없는 M 은 GA004, active 가 아니면 GA005
--      ("중복 종료는 STATE_CHANGED"). 01 의 네 값(번호 포함)을 09(reason=disconnect, snapshot_no=기존 최대+1, captured_at=t)에
--      복사 → 08 disconnected(N 유지, sort_order NULL, disconnected_at=t) → V6 core.close_member_bookings(C,M,'disconnect',t).
--      M 이 먼저 비활성이 되므로 정리 첫 단계의 마감 대기 종료에서도 본인 알림이 생기지 않는다(05 2장 6 의 suppress 효과).
--      결과: close_member_bookings 의 jsonb 에 snapshot_id·member_id 를 더한다.
create function core.disconnect(p_center_id uuid, p_center_member_id uuid, p_now timestamptz) returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  cm record;
  m record;
  v_no bigint;
  v_snapshot uuid;
begin
  if p_center_id is null or p_center_member_id is null or p_now is null then
    raise exception 'disconnect: 인자 오류' using errcode = '22023';
  end if;
  select x.id, x.member_id, x.status into cm from app.center_members x
   where x.center_id = p_center_id and x.id = p_center_member_id;
  if cm.id is null then
    raise exception 'disconnect: 없는 센터 회원' using errcode = 'GA004';
  end if;
  if cm.status <> 'active' then
    raise exception 'disconnect: 이미 끝난 연결' using errcode = 'GA005';
  end if;
  select x.name, x.phone, x.birth_date, x.gender into m from app.members x where x.id = cm.member_id;
  if m.name is null then
    raise exception 'disconnect: 회원 프로필을 읽지 못함';
  end if;
  select coalesce(pg_catalog.max(x.snapshot_no), 0) + 1 into v_no from app.member_snapshots x
   where x.center_member_id = cm.id;
  insert into app.member_snapshots (center_id, center_member_id, name, phone, birth_date, gender, captured_at, reason,
                                    snapshot_no)
  values (p_center_id, cm.id, m.name, m.phone, m.birth_date, m.gender, p_now, 'disconnect', v_no)
  returning id into v_snapshot;
  update app.center_members x set status = 'disconnected', sort_order = null, disconnected_at = p_now
   where x.id = cm.id and x.center_id = p_center_id and x.status = 'active';
  if not found then
    raise exception 'disconnect: 08 해제 실패';
  end if;
  return core.close_member_bookings(p_center_id, cm.id, 'disconnect', p_now)
         || pg_catalog.jsonb_build_object('snapshot_id', v_snapshot::text, 'member_id', cm.member_id::text);
end $$;

-- 4-2. 12 disconnect_center(C) → OK(07 4장). 회원 01 → 센터 05 → 주체 재검사 → 그 C 의 active M 재조회(사라졌으면 GA004,
--      07 "종료 경합은 상태 또는 권한") → 공용 해제. 본인 알림은 없다(02 4.10 "건마다 알림을 만들지 않고", 07 "38만 요약").
create function core.disconnect_center(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_cm uuid;
begin
  perform 1 from app.members m where m.id = p_member_id for no key update;
  if not found then
    raise exception 'disconnect_center: 회원 없음' using errcode = 'GA001';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'member', p_member_id, p_center_id);
  v_cm := core.registered_member(p_center_id, p_member_id);
  perform core.disconnect(p_center_id, v_cm, p_now);
  return null;
end $$;

-- 4-3. 38 admin_disconnect(M) → M(07 7장). 인자 M 의 회원 N 을 찾아 01 → 센터 05 → 관리자 재검사 → 08 재조회.
--      이 C 의 M 이 아니면 GA004(존재를 숨김). 센터를 잡은 뒤 M 의 회원이 처음 읽은 N 과 다르면(그 사이 탈퇴·복구) 새 회원
--      잠금을 요구하지 않고 GA005. active 가 아니면 공용 해제가 GA005. 성공하면 요약 알림 한 건을 남긴다.
create function core.admin_disconnect(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_m uuid := (p_arguments ->> 'center_member_id')::uuid;
  v_n uuid;
  v_now_n uuid;
  v jsonb;
begin
  select cm.member_id into v_n from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m;
  if not found then
    raise exception 'admin_disconnect: 이 센터의 회원 아님' using errcode = 'GA004';
  end if;
  if v_n is not null then
    perform 1 from app.members m where m.id = v_n for no key update;
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'admin', p_admin_id, p_center_id);
  select cm.member_id into v_now_n from app.center_members cm where cm.center_id = p_center_id and cm.id = v_m;
  if v_now_n is distinct from v_n then
    raise exception 'admin_disconnect: 대상 회원 변화' using errcode = 'GA005';
  end if;
  v := core.disconnect(p_center_id, v_m, p_now);
  perform core.notify_disconnected(p_center_id, v_n, (v ->> 'snapshot_id')::uuid);
  return v_m;
end $$;

revoke all on function core.disconnect(uuid, uuid, timestamptz), core.disconnect_center(uuid, uuid, timestamptz, jsonb),
  core.admin_disconnect(uuid, uuid, timestamptz, jsonb) from public;

-- -------------------------------------------------------------------------------------
-- 5. run_command(Q) 다시 정의(V5 9절, 같은 서명이라 CREATE OR REPLACE 로 소유자·EXECUTE 유지). 12·38 분기를 더한다.
-- -------------------------------------------------------------------------------------
create or replace function private.run_command(p_command_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
begin
  if p_command_id is null or v_handoff is null or v_handoff <> p_command_id::text then
    raise exception 'run_command: 접수 인계 없음' using errcode = '42501';
  end if;
  perform pg_catalog.set_config('gym.command_handoff', '', true);
  select c.id, c.received_at, c.center_id, c.actor_kind, c.actor_id, c.auth_user_id, c.session_id, c.operation,
         c.request_id, c.arguments into q
    from private.pending_commands c where c.id = p_command_id;
  if q.id is null then
    raise exception 'run_command: 문맥 행 없음' using errcode = '42501';
  end if;
  perform core.recheck_actor(q.received_at, q.actor_kind, q.actor_id, q.center_id);
  v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', q.center_id::text) || q.arguments);
  perform private.lock_request_key(q.actor_kind, q.actor_id, q.operation, q.request_id);
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'run_command: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    delete from private.pending_commands c where c.id = q.id;
    return v_prev.result_ref;
  end if;
  if q.operation = 'request_join' then
    v_ref := core.request_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'pending');
  elsif q.operation = 'delete_rejected_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'rejected');
  elsif q.operation = 'approve_join' then
    v_ref := core.approve_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'reject_join' then
    v_ref := core.reject_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'book_class' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, false);
  elsif q.operation = 'join_waitlist' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, true);
  elsif q.operation = 'cancel_booking' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'cancel_wait' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'create_class_type' then
    v_ref := core.create_class_type(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'create_class' then
    v_ref := core.create_class(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'disconnect_center' then
    v_ref := core.disconnect_center(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_disconnect' then
    v_ref := core.admin_disconnect(q.center_id, q.actor_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  return v_ref;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 6. accept_command 다시 정의(V5 10절, 같은 서명). 12 는 경로의 C 에서 그 C 의 active 등록을 접수에서 요구하고
--    (check_actor registered, 아니면 GA004), 38 은 해당 C 의 admin 이다.
-- -------------------------------------------------------------------------------------
set role gym_command_accept;
create or replace function private.accept_command(p_now timestamptz, p_operation text, p_request_id uuid,
                                                  p_center_id uuid, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_args jsonb;
  v_center uuid := p_center_id;
  v_q uuid := pg_catalog.gen_random_uuid();
begin
  v_kind := case when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member'
                 when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait') then 'registered'
                 when p_operation = 'disconnect_center' then 'registered_center'
                 when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass',
                                      'admin_disconnect')
                   then 'admin' end;
  if v_kind is null or p_now is null then
    raise exception 'accept_command: 동작 오류' using errcode = 'GA002';
  end if;
  if v_kind = 'registered' then
    perform 1 from private.check_actor(p_now, 'member', null);
    if p_request_id is null or p_center_id is not null then
      raise exception 'accept_command: R 누락 또는 C 지정' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
    v_center := private.command_center(p_operation, v_args);
    if v_center is null then
      raise exception 'accept_command: 대상 없음' using errcode = 'GA004';
    end if;
    select * into a from private.check_actor(p_now, 'registered', v_center);
    v_kind := 'member';
  elsif v_kind = 'registered_center' then
    -- 12: C 는 경로로 받고 그 C 의 active 등록을 접수에서 요구한다(06 3절 "등록 접수", 07 4장 "종료 경합은 상태 또는 권한")
    select * into a from private.check_actor(p_now, 'registered', p_center_id);
    if p_request_id is null then
      raise exception 'accept_command: R 누락' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
    v_kind := 'member';
  else
    select * into a from private.check_actor(p_now, v_kind, p_center_id);
    if p_request_id is null or p_center_id is null then
      raise exception 'accept_command: R·C 누락' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
  end if;
  insert into private.pending_commands (id, received_at, center_id, actor_kind, actor_id, auth_user_id, session_id,
                                        operation, request_id, arguments)
  values (v_q, p_now, v_center, v_kind, coalesce(a.member_id, a.admin_id), a.account_id, a.session_id,
          p_operation, p_request_id, v_args);
  return v_q;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 7. 11 preview_disconnect(C)(소유 gym_booking_read, SECURITY DEFINER STABLE. 05 4장, 07 4장 11 행과 그 아래 문단).
--    세션(GA001) → 그 C 의 등록(GA004·GA008) → 같은 문장에서 본인 M 의 확정·유효 대기를 t 로 나눈다.
--    cancel: 확정이고 t < 취소 마감, endWait: 대기이고 t < 취소 마감(마감 대기는 정리 대상이라 빠진다),
--    keep: 확정이고 취소 마감 ≤ t < 시작(시작한 과거 기록은 건수에서 뺀다). 각 Slot 은 시작·L 순.
--    refundUses 는 cancel 중 횟수권 건수(close_member_bookings 의 복구와 같은 판정). 실행 보장은 없다(12 가 다시 판정).
-- -------------------------------------------------------------------------------------
set role gym_booking_read;
create function private.preview_disconnect(p_now timestamptz, p_center_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  with s as (
    select b.id, b.status, x.id as class_id, x.title, x.starts_at, x.ends_at, x.cancel_closes_at, p.kind as pass_kind,
           pg_catalog.jsonb_build_object('booking_id', b.id, 'class_id', x.id, 'title', x.title,
                                         'starts_at', private.utc_text(x.starts_at), 'ends_at', private.utc_text(x.ends_at),
                                         'status', b.status) as slot,
           case when b.status = 'confirmed' and p_now < x.cancel_closes_at then 'cancel'
                when b.status = 'waiting' and p_now < x.cancel_closes_at then 'end_wait'
                when b.status = 'confirmed' and p_now < x.starts_at then 'keep' end as bucket
      from app.bookings b
      join app.classes x on x.id = b.class_id
      left join app.passes p on p.id = b.pass_id
     where b.center_member_id = a.center_member_id and b.status in ('confirmed', 'waiting'))
  select pg_catalog.jsonb_build_object(
           'cancel', coalesce(pg_catalog.jsonb_agg(s.slot order by s.starts_at, s.class_id)
                                filter (where s.bucket = 'cancel'), '[]'::jsonb),
           'end_wait', coalesce(pg_catalog.jsonb_agg(s.slot order by s.starts_at, s.class_id)
                                  filter (where s.bucket = 'end_wait'), '[]'::jsonb),
           'keep', coalesce(pg_catalog.jsonb_agg(s.slot order by s.starts_at, s.class_id)
                              filter (where s.bucket = 'keep'), '[]'::jsonb),
           'cancel_count', pg_catalog.count(*) filter (where s.bucket = 'cancel'),
           'wait_count', pg_catalog.count(*) filter (where s.bucket = 'end_wait'),
           'keep_count', pg_catalog.count(*) filter (where s.bucket = 'keep'),
           'refund_uses', pg_catalog.count(*) filter (where s.bucket = 'cancel' and s.pass_kind = 'count'))
    into v
    from s;
  return v;
end $$;
revoke all on function private.preview_disconnect(timestamptz, uuid) from public;
grant execute on function private.preview_disconnect(timestamptz, uuid) to gym_app;
reset role;

-- private·core CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_command_accept, gym_command_exec, gym_booking_read;
revoke create on schema core from gym_notify, gym_command_exec;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_notify, gym_command_accept, gym_command_exec, gym_booking_read to %I '
                 'with inherit false, set false', current_user);
end $$;
