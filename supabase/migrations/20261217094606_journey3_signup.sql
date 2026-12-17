-- =====================================================================================
-- 8단계 여정 작업 3: 가입
--   표   03 app.term_acceptances(가입 동의, 추가형)
--   함수 03 complete_signup(api INVOKER → private.complete_signup_from_session DEFINER, 소유 gym_signup),
--        core.check_terms(가입·신청 공용 약관 대조), 가입 판정 도우미(normalize_signup_input, request_amr_recent,
--        signup_account_check), 가입 경로 정책용 is_session_account(검사 소유자)
-- 근거: docs/plan/stages/08-backend.md 작업 3 행(:22)과 T01 가입 초기(:81), docs/backend/04(01·02·03·25), 05 1~3절(:99·:103·:105),
--       06 1~3절(:24·:61·:132·:134·:156·:170·:184·:256·:259·:261), 07 2·3절(:65·:66·:101), auth-constraint-design.md 결정 4·6
-- 범위 결정(2026-12-17 오케스트레이터): 처리 순서는 B 안
--     31(Auth FK 행) 쓰기 → U 계정 잠금 → check_actor·auth 읽기 래퍼·약관 재조회 → 01(잠금 뒤 확정 번호)·03·25 삽입
--   (05:75 첫 문장·05:103 과 같고, 05:99·08:22·3.3 ② 의 "01 삽입 → U" 문구와 다른 점은 실행 기록 9절 반영점).
--   최근 SMS 근거는 토큰 amr 의 otp 시각부터 t 까지 10분 이하만 본다(결정 4. auth_session_amr_within 은 쓰지 않음).
--   문서에 코드가 없는 거절의 대응(이메일·다른 로그인 수단·MFA → ACCESS_DENIED, 확정 번호 없음·otp 근거 없음 → REAUTH_REQUIRED,
--   국내 형식 아닌 번호 → INVALID_INPUT, 약관 누락·초과·타 종류·낡음 → TERMS_CHANGED, 01 번호 충돌 → STATE_CHANGED,
--   완료 계정의 새 R 은 기존 N 반환·25 기록)는 실행 기록 결정 표에 있다.
-- 실행 기록: docs/backend/evidence/2026-12-17-journey-3.md
--
-- 실행 주체: postgres. 첫 마이그레이션의 규칙(docs/backend/local-setup.md#migration-rules)을 그대로 따른다.
--   SET 켜기(쓰는 역할만: gym_deploy, gym_actor_check, gym_signup) → 작업 → 끄기(같은 파일·같은 거래).
--   함수를 만드는 소유자에게만 private CREATE 를 임시로 주고 같은 거래에서 회수한다. 새 역할은 없다.
--   gym_signup·gym_actor_check·gym_deploy 의 전역 PUBLIC EXECUTE 기본값 회수는 앞 마이그레이션에서 했다.
--
-- 오류 표기
--   앱 RPC 는 07 1절 봉투 {ok,data,error:{code,retryable}} 를 jsonb 하나로 돌려준다.
--   업무 거절은 내부에서 SQLSTATE GT490(메시지 = 공통 오류 코드)로 올리고 진입점이 봉투로 바꾼다.
--   형식 오류는 작업 2 와 같은 GT400(INVALID_INPUT).
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- [SET 켜기] 이 파일에서 SET ROLE 로 쓰는 역할만. 끝에서 끈다.
grant gym_deploy, gym_actor_check, gym_signup to postgres with inherit false, set true;

-- -------------------------------------------------------------------------------------
-- 1. 스키마 권한: 가입 소유자는 01·02·03·25(app)와 core.check_terms(core)를 쓴다(06:261 core.check_terms 상속)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant usage on schema app, core to gym_signup;

-- -------------------------------------------------------------------------------------
-- 2. 03 term_acceptances(추가형). 가입 시 한 회원이 한 버전에 동의한 기록. subject_id 는 FK 없는 회원 id 사본(04:104-117)
-- -------------------------------------------------------------------------------------
create table app.term_acceptances (
  id          uuid not null default pg_catalog.gen_random_uuid(),
  subject_id  uuid not null,
  term_id     uuid not null,
  accepted_at timestamptz not null,
  created_at  timestamptz not null default pg_catalog.clock_timestamp(),
  constraint term_acceptances_pkey primary key (id),
  constraint term_acceptances_subject_id_term_id_key unique (subject_id, term_id),
  constraint term_acceptances_term_id_fkey foreign key (term_id) references app.terms (id) on delete restrict
);
comment on table app.term_acceptances is
  '03 가입 동의(추가형). complete_signup 이 01 과 한 거래로 쓴다. 일반 열람 없음(06:134). subject_id 는 FK 없는 사본';
alter table app.term_acceptances enable row level security;
alter table app.term_acceptances force row level security;
revoke all on app.term_acceptances from public, anon, authenticated, service_role;

-- -------------------------------------------------------------------------------------
-- 3. 가입 소유자(gym_signup)의 표 권한과 정책. 열은 실제로 쓰는 것만(06:46), 정책은 모두 조건이 있다(06:109·114).
--    정책용 함수는 검사 소유자의 private.is_session_account(4절)·is_session_member(작업 2)다(06:126·184).
-- -------------------------------------------------------------------------------------
-- 01: 가입 I 만(06:132). 조회·갱신 권한 없음. 새 행은 검증된 세션의 U 이고 번호는 그 계정의 확정 번호(06:170 "가입은 U·확정 번호 고정")
grant insert (id, auth_user_id, phone, name, birth_date, gender) on app.members to gym_signup;
-- (정책은 4절에서 정책용 함수를 만든 뒤 만든다)

-- 02: 가입용 두 종류의 현행 판정 열만(06:133 "가입 R", core.check_terms 상속)
grant select (id, kind, effective_at) on app.terms to gym_signup;
create policy terms_signup_select on app.terms
  for select to gym_signup using (kind in ('service', 'privacy'));

-- 03: 추가만(06:134·170). 조회 없음
grant insert (subject_id, term_id, accepted_at) on app.term_acceptances to gym_signup;

-- 25: 가입 결과의 키·해시 대조와 기록(05:99 "기존 R 은 해시 대조", 06:156 공통 RI)
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_signup;

-- -------------------------------------------------------------------------------------
-- 4. 공용 내부 함수(배포 역할 소유 SECURITY INVOKER, 쓰는 정의자에게만 EXECUTE)
-- -------------------------------------------------------------------------------------

-- 가입 입력 정규화(05 2절 4·05:27·05:93, 07:93 Profile). 키 순서·이름 앞뒤 공백·날짜 표기를 통일하고 약관 id 집합은 정렬한다.
-- 공백 이름·허용 외 성별·NULL·약관 id 의 NULL 원소·중복은 GT400(INVALID_INPUT). 약관 개수·종류 판정은 check_terms(TERMS_CHANGED).
create function private.normalize_signup_input(p_name text, p_birth_date date, p_gender text, p_term_ids uuid[])
  returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_name text;
begin
  v_name := pg_catalog.regexp_replace(p_name, '^\s+|\s+$', '', 'g');
  if v_name is null or v_name = '' or p_gender is null or p_gender not in ('male', 'female') or p_birth_date is null then
    raise exception 'INVALID_INPUT: 이름 공백·성별·생년월일' using errcode = 'GT400';
  end if;
  if p_term_ids is null or pg_catalog.array_position(p_term_ids, null) is not null
     or (select pg_catalog.count(*) from pg_catalog.unnest(p_term_ids) x)
        <> (select pg_catalog.count(distinct x) from pg_catalog.unnest(p_term_ids) x) then
    raise exception 'INVALID_INPUT: 약관 id 집합(NULL 원소·중복)' using errcode = 'GT400';
  end if;
  return pg_catalog.jsonb_build_object(
           'name', v_name, 'birth_date', pg_catalog.to_char(p_birth_date, 'YYYY-MM-DD'), 'gender', p_gender,
           'term_ids', (select coalesce(pg_catalog.jsonb_agg(x::text order by x), '[]'::jsonb)
                          from pg_catalog.unnest(p_term_ids) x));
end $$;

-- 최근 인증 근거(결정 4, 06:24, 01-tech-stack 9장): 검증된 JWT(request.jwt.claims)의 amr 에서 해당 방식의 timestamp 가
-- 판정 시각 p_at 기준 p_max_age 이내인지. iat 은 쓰지 않는다. 형식 오류·누락은 false.
create function private.request_amr_recent(p_method text, p_max_age interval, p_at timestamptz) returns boolean
  language plpgsql stable security invoker set search_path = '' as $$
declare
  c jsonb;
begin
  if p_method is null or p_max_age is null or p_at is null then
    return false;
  end if;
  begin
    c := nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb;
    if c is null or pg_catalog.jsonb_typeof(c) <> 'object' or pg_catalog.jsonb_typeof(c -> 'amr') is distinct from 'array' then
      return false;
    end if;
    return exists (
      select 1 from pg_catalog.jsonb_array_elements(c -> 'amr') e
       where pg_catalog.jsonb_typeof(e) = 'object' and e ->> 'method' = p_method
         and pg_catalog.jsonb_typeof(e -> 'timestamp') = 'number'
         and pg_catalog.to_timestamp((e ->> 'timestamp')::double precision) >= p_at - p_max_age);
  exception when others then
    return false;
  end;
end $$;

-- core.check_terms(05:105, 06:261 "가입·신청, 상속"): 02 에서 종류별 effective_at ≤ t 중 최신 id 를 구해 제출 id 집합과 정확히 같은지 본다.
-- 낡은 버전·누락·초과·타 종류·현행 없음은 GT490 TERMS_CHANGED. 같으면 확인된 id(정렬)를 돌려준다.
create function core.check_terms(p_at timestamptz, p_kinds text[], p_term_ids uuid[]) returns uuid[]
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_current uuid[];
  v_given uuid[];
begin
  if p_at is null or p_kinds is null or pg_catalog.cardinality(p_kinds) = 0 then
    raise exception 'check_terms: 판정 시각·종류 필요' using errcode = '22023';
  end if;
  select pg_catalog.array_agg(c order by c) into v_current
    from (select (select t.id from app.terms t
                   where t.kind = k and t.effective_at <= p_at
                   order by t.effective_at desc limit 1) c
            from pg_catalog.unnest(p_kinds) k) s;
  select pg_catalog.array_agg(x order by x) into v_given from pg_catalog.unnest(p_term_ids) x;
  if v_current is null or pg_catalog.array_position(v_current, null) is not null
     or v_given is null or v_given is distinct from v_current then
    raise exception using errcode = 'GT490', message = 'TERMS_CHANGED';
  end if;
  return v_current;
end $$;

-- 가입 계정 판정(05:99 미완료자 검사, 06:24). U 잠금 앞(빠른 거절)과 뒤(새 문장 재조회)에서 같은 함수를 부른다.
-- 순서: 만 14세(INVALID_INPUT) → 토큰 amr otp 10분(REAUTH_REQUIRED) → 확정 번호(없으면 REAUTH_REQUIRED, 국내 형식 아니면 INVALID_INPUT)
--       → 이메일·변경 중 이메일·다른 로그인 수단·MFA(ACCESS_DENIED) → 가입용 현행 약관 두 종류(TERMS_CHANGED).
-- 관리 표시·27·세션은 check_actor 가 본다. 반환 code 가 NULL 이면 통과이고 phone·term_ids 를 쓴다.
create function private.signup_account_check(p_user_id uuid, p_at timestamptz, p_birth_date date, p_term_ids uuid[])
  returns table (code text, phone text, term_ids uuid[])
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_phone text;
  v_terms uuid[];
begin
  if p_user_id is null or p_at is null or p_birth_date is null then
    return query select 'INVALID_INPUT'::text, null::text, null::uuid[];
    return;
  end if;
  -- 만 14세: 한국 날짜 D 기준 생일 + 14년 ≤ D(당일 허용, 하루 전 거절, 05:93)
  if (p_birth_date + interval '14 years')::date > (p_at at time zone 'Asia/Seoul')::date then
    return query select 'INVALID_INPUT'::text, null::text, null::uuid[];
    return;
  end if;
  if not private.request_amr_recent('otp', interval '10 minutes', p_at) then
    return query select 'REAUTH_REQUIRED'::text, null::text, null::uuid[];
    return;
  end if;
  v_phone := private.auth_confirmed_phone(p_user_id);
  if v_phone is null or v_phone = '' then
    return query select 'REAUTH_REQUIRED'::text, null::text, null::uuid[];
    return;
  elsif v_phone !~ '^8210[0-9]{8}$' then
    return query select 'INVALID_INPUT'::text, null::text, null::uuid[];
    return;
  end if;
  if private.auth_has_other_login(p_user_id) or private.auth_has_mfa_factor(p_user_id) then
    return query select 'ACCESS_DENIED'::text, null::text, null::uuid[];
    return;
  end if;
  begin
    v_terms := core.check_terms(p_at, array['privacy', 'service'], p_term_ids);
  exception when sqlstate 'GT490' then
    return query select 'TERMS_CHANGED'::text, null::text, null::uuid[];
    return;
  end;
  return query select null::text, v_phone, v_terms;
end $$;

revoke all on function private.normalize_signup_input(text, date, text, uuid[]),
  private.request_amr_recent(text, interval, timestamptz), core.check_terms(timestamptz, text[], uuid[]),
  private.signup_account_check(uuid, timestamptz, date, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function private.normalize_signup_input(text, date, text, uuid[]),
  private.request_amr_recent(text, interval, timestamptz), core.check_terms(timestamptz, text[], uuid[]),
  private.signup_account_check(uuid, timestamptz, date, uuid[])
   to gym_signup;
-- 작업 2 공용 함수(봉투·요청 주체·해시·기존 결과 확인)를 가입 소유자도 쓴다
grant execute on function private.envelope_ok(jsonb), private.envelope_fail(text), private.request_actor(),
  private.command_input_hash(jsonb), private.resolve_result(text, uuid, text, uuid, bytea)
   to gym_signup;

-- 정의자 함수를 만들 수 있도록 두 소유자에게 잠시 private CREATE(끝에서 회수)
grant create on schema private to gym_actor_check, gym_signup;
reset role;

-- -------------------------------------------------------------------------------------
-- 5. 가입 경로 정책용 함수(검사 소유자 SECURITY DEFINER, 06:184). 행의 U 가 검증된 토큰의 U 이고 그 세션이 check_actor('auth')를
--    통과할 때만 true(NULL·검사 실패·관리자 전용은 false). 일치 여부만 돌려준다.
--    check_actor·is_session_member EXECUTE 도 가입 소유자에게 준다(가입 진입점의 세션 판정, 03·25 정책).
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create function private.is_session_account(p_user_id uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record;
begin
  if p_user_id is null then
    return false;
  end if;
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  if u is distinct from p_user_id then
    return false;
  end if;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'auth') ca;
  return coalesce(a.code is null, false);
end $$;
comment on function private.is_session_account(uuid) is
  '가입 경로 RLS 정책용(06 3절 경로 규칙). 검증된 토큰의 U 가 인자와 같고 check_actor(auth)를 통과할 때만 true';
revoke all on function private.is_session_account(uuid) from public, anon, authenticated, service_role;
grant execute on function private.is_session_account(uuid) to gym_signup;
grant execute on function private.check_actor(uuid, uuid, text), private.is_session_member(uuid) to gym_signup;
reset role;

-- 정책(정책용 함수가 생긴 뒤). 무조건 참은 없다.
set role gym_deploy;
create policy members_signup_insert on app.members
  for insert to gym_signup
  with check (private.is_session_account(auth_user_id) and phone = private.auth_confirmed_phone(auth_user_id));
create policy term_acceptances_signup_insert on app.term_acceptances
  for insert to gym_signup with check (private.is_session_member(subject_id));
create policy command_results_signup_select on app.command_results
  for select to gym_signup
  using (actor_kind = 'member' and operation = 'complete_signup' and private.is_session_member(actor_id));
create policy command_results_signup_insert on app.command_results
  for insert to gym_signup
  with check (actor_kind = 'member' and operation = 'complete_signup' and private.is_session_member(actor_id));
reset role;

-- -------------------------------------------------------------------------------------
-- 6. 03 complete_signup(가입 SECURITY DEFINER, 소유 gym_signup). 05:99·05:103, 06:24, 07:101.
--    t(첫 동작) → 세션(check_actor auth: SESSION_INVALID·ACCESS_DENIED) → 입력 정규화(INVALID_INPUT) →
--    [미완료자] 가입 계정 판정(빠른 거절, 쓰기 전) → 31 쓰기(ON CONFLICT DO NOTHING, U 잠금 전 Auth FK 행) → U 계정 잠금 →
--    새 문장으로 check_actor·가입 계정 판정 재조회 → 01(잠금 뒤 확정 번호)·03(subject_id=N, accepted_at=t)·25 를 한 번에 생성.
--    [완료된 계정(경쟁에서 진 쪽 포함)] 01·03 을 건드리지 않는다. 같은 R 은 해시 대조(같으면 저장 결과, 다르면 REQUEST_CONFLICT),
--    새 R 은 기존 N 을 25 에 기록하고 돌려준다.
--    가입 전용 키는 U 잠금 안에서만 처리한다(05:75). Auth 행은 잠그지 않는다(31 FK 검사의 KEY SHARE 외 명시 잠금 없음).
--    N 생성 전 거절은 25 에 쓰지 않고, 잠금 뒤 거절은 31 쓰기까지 이 블록 전체를 되돌린다.
-- -------------------------------------------------------------------------------------
set role gym_signup;
create function private.complete_signup_from_session(p_name text, p_birth_date date, p_gender text,
                                                     p_term_ids uuid[], p_request_id uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 판정 시각 t(첫 동작)
  u uuid; s uuid; a record; v_chk record; v_prev record;
  v_input jsonb; v_hash bytea; v_member uuid; v_code text; v_constraint text;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'auth') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  if p_request_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  begin
    v_input := private.normalize_signup_input(p_name, p_birth_date, p_gender, p_term_ids);
  exception when sqlstate 'GT400' then
    return private.envelope_fail('INVALID_INPUT');
  end;
  v_hash := private.command_input_hash(v_input);

  if a.member_id is null then
    -- 미완료자 1차 판정(쓰기 전 빠른 거절)
    select c.code, c.phone, c.term_ids into v_chk
      from private.signup_account_check(u, t, (v_input ->> 'birth_date')::date, p_term_ids) c;
    if v_chk.code is not null then
      return private.envelope_fail(v_chk.code);
    end if;
  end if;

  begin
    if a.member_id is null then
      insert into private.accounts (auth_user_id) values (u) on conflict (auth_user_id) do nothing;
    end if;
    perform private.lock_account(u);

    -- 잠금 뒤 새 문장으로 세션·27·관리 표시·01 을 다시 확인한다
    select ca.code, ca.member_id into a from private.check_actor(u, s, 'auth') ca;
    if a.code is not null then
      raise exception using errcode = 'GT490', message = a.code;
    end if;

    if a.member_id is not null then
      select rr.state, rr.result_code, rr.result_ref into v_prev
        from private.resolve_result('member', a.member_id, 'complete_signup', p_request_id, v_hash) rr;
      if found then
        if v_prev.state = 'CONFLICT' then
          return private.envelope_fail('REQUEST_CONFLICT');
        elsif v_prev.result_code <> 'OK' then
          return private.envelope_fail(v_prev.result_code);
        end if;
        return private.envelope_ok(pg_catalog.jsonb_build_object('member_id', v_prev.result_ref));
      end if;
      insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
      values ('member', a.member_id, 'complete_signup', p_request_id, v_hash, 'OK', a.member_id);
      return private.envelope_ok(pg_catalog.jsonb_build_object('member_id', a.member_id));
    end if;

    -- 미완료자 재조회(래퍼·약관). 번호는 잠금 뒤 확정 번호를 쓴다(05:103 순서 규칙의 (가)(나))
    select c.code, c.phone, c.term_ids into v_chk
      from private.signup_account_check(u, t, (v_input ->> 'birth_date')::date, p_term_ids) c;
    if v_chk.code is not null then
      raise exception using errcode = 'GT490', message = v_chk.code;
    end if;

    v_member := pg_catalog.gen_random_uuid();
    insert into app.members (id, auth_user_id, phone, name, birth_date, gender)
    values (v_member, u, v_chk.phone, v_input ->> 'name', (v_input ->> 'birth_date')::date, v_input ->> 'gender');
    insert into app.term_acceptances (subject_id, term_id, accepted_at)
    select v_member, x, t from pg_catalog.unnest(v_chk.term_ids) x;
    insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
    values ('member', v_member, 'complete_signup', p_request_id, v_hash, 'OK', v_member);
    return private.envelope_ok(pg_catalog.jsonb_build_object('member_id', v_member));
  exception
    when sqlstate 'GT490' then
      get stacked diagnostics v_code = message_text;
      return private.envelope_fail(v_code);
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint in ('members_phone_key', 'members_auth_user_id_key') then
        return private.envelope_fail('STATE_CHANGED');   -- 타 번호 점유(05:99)
      end if;
      raise;
    when lock_not_available or deadlock_detected or serialization_failure then
      return private.envelope_fail('TEMPORARILY_UNAVAILABLE');
  end;
end $$;
comment on function private.complete_signup_from_session(text, date, text, uuid[], uuid) is
  '03 complete_signup 진입점(가입 정의자). 31 → U 잠금 → 재조회 → 01·03·25(작업 3 결정 1B)';
revoke all on function private.complete_signup_from_session(text, date, text, uuid[], uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.complete_signup_from_session(text, date, text, uuid[], uuid) to authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 7. api(노출, 배포 역할 소유 SECURITY INVOKER, 얇은 위임). 인자 이름이 RPC 키(startup-api-matrix.md:88)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
create function api.complete_signup(name text, birth_date date, gender text, term_ids uuid[], request_id uuid)
  returns jsonb
  language sql volatile security invoker set search_path = '' as $$
  select private.complete_signup_from_session($1, $2, $3, $4, $5)
$$;
revoke all on function api.complete_signup(text, date, text, uuid[], uuid) from public, anon, authenticated, service_role;
grant execute on function api.complete_signup(text, date, text, uuid[], uuid) to authenticated;

revoke create on schema private from gym_actor_check, gym_signup;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy, gym_actor_check, gym_signup to postgres with inherit false, set false;

-- Data API 스키마 캐시 갱신
notify pgrst, 'reload schema';
