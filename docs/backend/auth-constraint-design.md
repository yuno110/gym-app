# Supabase auth 스키마 권한 제약에 따른 가입·권한 부여 설계 (결정과 조사 보고)

> **폐기(역사 기록).** 2026-12-20 Spring Boot 전환과 자체 인증 결정으로 이 문서의 결정은 더 이상 현재 기준이 아니다([결정 기록](spring-migration-decision.md) 6절). 결정 1·2·5·7은 폐기, 3(매 요청 세션 검사)·4(최근 인증 가입 10분·탈퇴 5분)는 자체 세션 표 기준으로 유지, 6(계정 advisory 잠금과 잠금 뒤 재확인)은 유지(D4)한다. 아래 본문은 수정하지 않고 보존한다.

[06 권한](06-security.md) · [05 함수](05-database-functions.md) · [03 DB 설계](03-database-design.md) · [01 로그인 방식](../foundation/01-tech-stack.md#9-로그인-방식) · [8단계 작업 순서](../plan/stages/08-backend.md#auth-constraint-follow-up) · [로컬 준비](local-setup.md) · [8-6·8-7 실행 기록](evidence/2026-12-17-privileges-auth.md)

8-7 로컬 실험에서 확인한 Supabase auth 스키마 권한 제약([실행 기록](evidence/2026-12-17-privileges-auth.md) 4.9의 8-7-a~d)에 대해 설계 대안을 조사하고 사용자가 결정한 기록이다. 맨 위의 결정 상태가 현재 기준이다. 그 아래 조사 보고는 결정의 근거로 보존한 원문이다.

<a id="decision"></a>

## 결정 상태

- 결정일: 2026-12-17. 사용자가 아래 조사 보고(독립 검증 통과본)의 4.2절 쟁점에 대해 결정했다.
- 반영 문서: [06 권한](06-security.md), [05 함수](05-database-functions.md), [03 DB 설계](03-database-design.md), [01 9·10장](../foundation/01-tech-stack.md#9-로그인-방식), [8단계 작업 순서](../plan/stages/08-backend.md#auth-constraint-follow-up), [로컬 준비](local-setup.md). 04는 이후 커밋 3cf024b에서 [29 세션 미러·30 관리 표시 미러](04-table-specification.md#s29)를 추가해 반영했다. 3cced6f까지의 이 반영에서는 07을 고치지 않았고, 07은 8-8 이후 반영(아래)에서 고쳤다.
- 아래 표의 줄 인용(예: 06:47)은 조사 보고와 같이 커밋 48a499f 기준이다.
- 2026-12-17 8-8 클라우드 대조([실행 기록](evidence/2026-12-17-cloud-compare.md))를 마친 뒤 사용자가 그 기록 9절의 결정 필요 사항을 정했다. 결정 5의 `lock_timeout` 값과 결정 7의 R-FK 방안·복원 방식을 아래 표에 갱신했고, 나머지는 [8-8 이후 결정](#after-cloud-compare)에 있다. 반영 문서는 [06 배포 기준](06-security.md#rows)·[백업 복원](06-security.md#restore), [04 31 자체 계정 표](04-table-specification.md#s31), [05 번호 동기화](05-database-functions.md), [03 ERD](03-database-design.md), [로컬 준비](local-setup.md#cloud-diff), [01 9·10장](../foundation/01-tech-stack.md#인증번호와-비밀번호-설정), [8단계 작업 순서](../plan/stages/08-backend.md#auth-constraint-follow-up), [07 번호 변경의 HTTP 500 재시도 안내](07-api-specification.md#auth)다.

| 번호 | 결정 | 조사 보고 근거 |
|---|---|---|
| 1 | 매 요청 세션 확인(W1)은 ⑤ 세션 미러로 한다. `postgres`가 `auth.sessions` AFTER INSERT·AFTER DELETE와 `auth.users` AFTER DELETE 트리거를 설치하고, NOLOGIN·NOBYPASSRLS 최소 권한 소유자의 트리거 함수가 OLD/NEW만 써서 앱 소유 미러 표에 반영한다. 트리거가 실패하면 로그인·로그아웃·비밀번호 변경·찾기·계정 삭제가 실패할 위험과 초기 적재·정기 대조 운영을 감수한다 | [3.1 ⑤](#alternatives), [3.5](#session-mirror), 4.2-1 |
| 2 | 06:47의 BYPASSRLS 금지에 대한 예외를 지정 경로로 한정해 명시한다. 가입 상태·가입 완료의 MFA·amr(06:24), 미완료 정리의 MFA(06:36), 필요 시 탈퇴 amr 확인에 한해 auth 관리 객체 읽기 전용 래퍼를 둔다. 래퍼는 `postgres` 소유, 비노출 private, 정적 SQL이며 판정값만 반환한다. 확정 번호 원값은 complete_signup 전용 래퍼만 반환한다. EXECUTE는 지정 소유자에게만 준다. 관리자 부여(05:123, 06:23)는 예외가 아니다. `auth.users` 관리 표시 미러(AFTER INSERT, 관리 표시 키 `WHEN` 조건의 AFTER UPDATE)로 처리한다 | [3.6](#auth-read), 4.2-2 |
| 3 | 01 9장의 "모든 요청 세션 검사"(01:423)를 유지한다. ⑥(짧은 JWT + 민감 동작만 검사)은 채택하지 않는다 | [3.5](#session-mirror), 4.2-3 |
| 4 | 최근 인증 허용 시간은 토큰 amr에서 해당 방식의 timestamp부터 DB 현재 시각까지의 경과로 판정한다(iat를 쓰지 않는다). 가입 완료는 `otp` 10분, 탈퇴 접수는 `password` 5분이다. 8-7 초안을 그대로 확정했다 | [실행 기록](evidence/2026-12-17-privileges-auth.md) 4.10 |
| 5 | 판정 래퍼는 불리언만 반환한다. 확정 번호 원값은 complete_signup 소유자만 EXECUTE하는 별도 래퍼 하나로만 반환한다. 번호 동기화 트리거는 계정 advisory 잠금 대기에 짧은 `lock_timeout`을 두어, 시간을 넘기면 번호 변경을 실패시키고 사용자가 재시도한다. **값은 2초로 확정했다(2026-12-17, 8-8 측정 뒤).** 넘으면 Auth가 번호 변경을 HTTP 500 `unexpected_failure`로 실패시키고 롤백하며(번호·회원 표 불변), 앱은 이 응답을 재시도 안내로 처리한다. 대기하는 동안 같은 사용자의 다른 Auth 요청도 함께 늦어지므로 이 값은 그 지연의 상한이기도 하다 | 4.2-5, 4.2-6, [8-8 기록](evidence/2026-12-17-cloud-compare.md) 4.2·9절 결정 1 |
| 6 | `auth.users` 행 잠금 규칙은 ③ 자체 advisory 잠금(계정 단위)과 잠금 뒤 재확인 직렬화로 대체한다. 앱은 Auth 행을 잠그지 않는다 | [3.3](#lock-order), 4.1 |
| 7 | **R-FK는 8-8에서 사실로 확인됐다**(배포 역할은 auth.users FK를 직접 만들거나 추가할 수 없고 `postgres`도 그 권한을 넘겨줄 수 없음). **대체안 1로 확정했다(2026-12-17).** `postgres` 소유 자체 계정 표([04의 31](04-table-specification.md#s31))만 auth.users FK를 갖고 01·04는 이 표를 참조하며, 06:44의 표 소유자 원칙에는 이 한 표만 예외로 둔다. 8-8에서 함께 시험한 "생성 후 소유자 변경"과 대체안 2·3은 택하지 않았다. **복원 방식은 (나)로 정했다.** 평소에는 `postgres`의 배포 역할 구성원 INHERIT를 FALSE로 두어 06:46을 유지한다. 복원 작업 때만 스키마와 배포 역할의 스키마 권한을 먼저 만들고 INHERIT를 TRUE로 켠 뒤 복원하며, 원본과 소유자·FK·인덱스·ACL·행 수를 대조한 다음 INHERIT를 FALSE로 되돌리고 `pg_auth_members`로 확인한다. **이 복원 작업 동안에는 06:46이 일시적으로 완화된다.** 켜고 끄는 순서는 8-9에서 시험했다(2026-12-17). 순서는 맞았고, 함수 소유자 역할의 private CREATE·INHERIT 임시 부여, auth 표 트리거 재설치와 정기 대조, 복원 대상 역할의 SET 임시 TRUE를 더해야 원본과 같게 복원됐다(완화 범위가 그 역할들과 SET까지 넓어짐, [8-9 기록](evidence/2026-12-17-first-migration.md) 5절, [06 백업 복원](06-security.md#restore)). 31의 auth.users FK 삭제 동작은 8-9에서 ON DELETE CASCADE로 정했다(01·04가 참조하는 동안 Auth 삭제는 여전히 실패, [04의 31](04-table-specification.md#s31)) | [3.3](#lock-order) "R-FK가 맞을 때", 4.2-4, [8-8 기록](evidence/2026-12-17-cloud-compare.md) 4.3(R01~R08, 덤프·복원 X1~X8)·8절 6·9절 결정 2 |

<a id="after-cloud-compare"></a>

**8-8 결과와 이후 결정**(2026-12-17)

8-8 확인 항목 1~9의 결과는 [8-8 기록](evidence/2026-12-17-cloud-compare.md) 4절에 있다. 래퍼 판정, auth USAGE 부여 무효, 트리거 설치, 세션 미러(로그인·로그아웃·비밀번호 변경·계정 삭제·초기 적재·실패 응답), 잠금 전제와 교착 0건, 최소 권한 소유자의 `pg_advisory_xact_lock`, 관리 표시 미러(`raw_app_meta_data`)가 양쪽에서 통과했다. 미입증은 Auth 자체 세션 정리, 비밀번호 찾기 경로, MFA 요소가 있는 계정의 래퍼 판정, Edge 전용 연결이다(같은 기록 7절). 같은 기록 9절의 결정 1·2는 위 결정 5·7에 넣었고, 나머지 결정은 다음과 같다.

- 클라우드 문자 재요청 간격(9절 결정 3): 문서 기준 60초로 맞춘다. 개발 클라우드 실측은 5초였다. 적용은 문자 업체 연결 전까지 한다. 8-9에서 확인한 적용 방법: 대시보드 Rate Limits에는 SMS 사용자별 재요청 간격 칸이 없고, Management API의 Auth 설정 갱신이나 `config push`(`auth.sms.max_frequency`)로만 적용할 수 있다. 둘 다 액세스 토큰이 필요하고 `config push`는 다른 설정도 함께 바꿀 수 있다. 아직 적용하지 않았고 적용에는 오케스트레이터 확인이 필요하다([8-9 기록](evidence/2026-12-17-first-migration.md) 6절, [01 9장](../foundation/01-tech-stack.md#인증번호와-비밀번호-설정)).
- 클라우드 Data API 노출 스키마(결정 4): 8-9에서 api 스키마를 만든 **직후** 노출 스키마를 api만으로 바꿨다(2026-12-17, REST 406 `PGRST106`, [8-9 기록](evidence/2026-12-17-first-migration.md) 6절). api가 없을 때 바꾸면 REST가 503 `PGRST002`가 되므로 새 프로젝트도 이 순서를 지킨다.
- public 기본 권한 차이(결정 5): 그대로 두고, 같은 회수 SQL을 로컬과 클라우드에서 실행해 대조했다. 우리 객체는 같음 118, 다름 3은 이 public 기본 권한 차이 그대로다(2026-12-17, [8-9 기록](evidence/2026-12-17-first-migration.md) 7절).
- 노출된 클라우드 비밀값(결정 6): DB 비밀번호와 secret 키는 지금 교체하지 않는다. 실데이터 투입 전(베타·운영 준비 전) 교체를 다시 권고하는 확인 항목을 [8단계](../plan/stages/08-backend.md#auth-constraint-follow-up)에 남긴다.

<a id="after-first-migration"></a>

**8-9 첫 마이그레이션 반영**(2026-12-17)

- 아래 조사 보고 [4.4절](#next-steps)의 "8-9 첫 마이그레이션" 목록 1~5는 모두 첫 마이그레이션(`supabase/migrations/20261217035041_first_migration_role_base.sql`)에 들어갔다. 1 래퍼 다섯 개, 2 29·30·트리거 다섯 개·초기 적재·정기 대조 `private.reconcile_auth_mirrors`, 3 advisory 이름 공간·키 규약, 4 대체안 1의 31과 01(04의 FK는 08 여정 작업 4에서 04를 만들 때), 5 번호 동기화 트리거 설치 절차다. 결과와 근거는 [8-9 실행 기록](evidence/2026-12-17-first-migration.md)에 있다. 4.4의 원문은 조사 보고 보존 대상이라 고치지 않았다.
- 예시 이름 `core.*`는 쓰지 않았다. `core`는 업무 함수 전용이라(04 공통 규칙) 29~31은 `private.auth_session_mirror`·`private.auth_admin_flag_mirror`·`private.accounts`로 정했다. 역할·함수·트리거·정책 이름은 [06 역할 표](06-security.md#roles)와 [06 내부 실행 목록](06-security.md#calls)에 있다.
- **SET 옵션(사용자 결정 2026-12-17): 배포할 때만 SET TRUE.** `postgres`의 `gym_*` 구성원은 평소 INHERIT·SET 모두 FALSE이고, 마이그레이션 거래 안에서 `SET ROLE` 구간 동안만 SET을 켰다 끈다(켜기 → 작업 → 끄기). 복원 동안은 INHERIT와 함께 복원 대상 역할만 켠다. 처음 판의 상시 SET TRUE는 채택하지 않았다. 06:46은 그대로 두고 예외를 배포 거래 안의 SET 일시 허용과 복원 작업 동안의 INHERIT·SET 일시 완화로 적었다([06 배포 기준 3](06-security.md#rows), [배포 거래의 SET](06-security.md#deploy-set), [로컬 준비의 작성 규칙](local-setup.md#migration-rules)).
- 남은 확인은 [8단계 8-9 이후 확인 항목](../plan/stages/08-backend.md#auth-constraint-follow-up)에 있다.

## 조사 보고 머리말

- 작성 2026-12-17. 독립 검증의 지적을 세 차례 반영한 뒤 검증을 통과했다(끝의 "수정 이력").
- 대상: 커밋 `48a499fe384f1e2fc0d214df0af36a0189606e9e`(48a499f)
- 읽은 자료(모두 `git show 48a499f:<경로>`): `docs/backend/06-security.md`, `05-database-functions.md`, `03-database-design.md`, `04-table-specification.md`, `local-setup.md`, `docs/plan/stages/08-backend.md`, `docs/foundation/01-tech-stack.md`, `docs/backend/evidence/2026-12-17-privileges-auth.md`, `supabase/experiments/8-7-auth.sql`
- 저장소 파일은 바꾸지 않았고, 로컬 Supabase를 실행하거나 DB에 접속하지 않았다. 아래 줄 번호는 모두 48a499f 기준이다.
- **줄 인용 기준 대조.** 이 문서를 추가한 기준 커밋 a868b36과 48a499f를 `git diff 48a499f a868b36`으로 비교했다. `docs/backend`의 03~07, `local-setup.md`, `docs/plan/stages/08-backend.md`는 차이가 없다. `docs/foundation/01-tech-stack.md`는 10절 표에 한 행(약관 공개 사이트 W 호스팅, 588줄)만 추가됐으므로 587줄 이전 인용(01:417~423 등)은 a868b36에서도 같은 줄이다. 결정을 반영한 뒤의 문서는 줄 번호가 바뀌었으므로 원문 줄은 `git show 48a499f:<경로>`로 확인한다.
- 저장소로 옮기면서 작업 흔적(작업자 식별자, 임시 파일 경로와 수정 전 사본 이름, 자기 해시 안내)을 지우고 링크용 앵커(`<a id>`)만 추가했다. 그 밖의 본문은 원문 그대로다.

---

## 0. 쉬운 요약

1. Supabase가 관리하는 로그인 계정 표(`auth.users`, `auth.sessions`)는 우리가 만드는 최소 권한 역할로는 읽지도 잠그지도 못한다. 로컬 실험에서 확인했고, Supabase 공식 지원 문서(D1)도 클라우드에서 같다고 적는다.
2. 설계 문서의 "로그인 계정 행을 먼저 잠그라"는 규칙은 우리 쪽 계정 단위 잠금(advisory)과 잠금 뒤 재확인으로 바꾸기를 추천한다. 이 방식은 D1이 auth 행 잠금 대신 먼저 권하는 방식이고, 번호 동기화의 정확성은 DB의 FK 자동 잠금 동작에 기대지 않는다(그 동작은 교착이 없는지 확인할 때만 쓰며 8-8에서 실측한다).
3. 매 요청 세션 확인은 로그인 표를 직접 읽지 않아도 된다. 세션이 생기고 지워질 때 트리거로 우리 표에 사본을 남기는 "세션 미러"로 풀 수 있다. 그러면 관리자급(`postgres`) 읽기 예외는 사본으로 만들 수 없는 MFA·인증 이력(amr)이 필요한 가입 상태 확인·가입 완료와 미완료 정리(필요하면 탈퇴의 인증 이력 확인)로만 줄어든다. 관리자 부여에 필요한 관리 표시는 로그인 계정 표가 바뀔 때 트리거로 사본에 남겨 예외 없이 처리한다. 다만 로그인 처리 안에 우리 트리거가 들어가므로, 트리거가 실패하면 로그인이 막히는 위험을 감수할지 사용자가 정해야 한다. 또 설계 문서가 "비용이 작아서" 택한 "모든 요청 세션 검사"(01:423)를 그대로 둘지, 짧은 토큰 만료 + 민감 동작만 검사(⑥)로 바꿀지도 다시 묻는다(이 보고서는 유지를 권한다, 4.2-3).
4. 새 위험도 있다. D1은 우리 역할이 소유한 표는 `auth.users`를 FK로 참조할 수 없다고 적는다. 사실이면 "계정 삭제를 FK가 마지막으로 막는다"는 안전망이 사라지므로, `postgres`가 소유한 자체 계정 표를 사이에 두는 등의 대체안이 필요하다(8-8에서 확인).
5. Spring Boot에 빗대면 이렇다. 남의 라이브러리 테이블에 `SELECT ... FOR UPDATE`를 걸지 않고 "사용자 ID 단위 락"으로 동시성을 처리한다. 외부 테이블 변화는 이벤트 리스너로 우리 쪽 사본 테이블에 반영해 매 요청은 그 사본을 읽고, 사본으로 만들 수 없는 정보만 가입 같은 드문 경로에서 읽기 전용 리포지토리로 직접 읽는 구조다.

---

## 1. 영향받는 요구가 막으려는 것 (원문 정리)

| ID | 막으려는 위협·경합 | 원문 근거 | 현재 설계의 수단 | 제약 영향 |
|---|---|---|---|---|
| W1 | **끊긴 로그인의 토큰 재사용.** 로그아웃·비밀번호 변경·계정 삭제 뒤에도 만료 전 JWT는 Data API를 통과한다 | 06:16, 06:22, 06:35, 01:417~423(9장), evidence 4.7(W10·Z01~Z06) | check_actor가 매 요청마다 `auth.sessions`(id=S, user_id=U)와 `auth.users`를 대조 | (a)(b). NOBYPASSRLS 검사 소유자는 0행을 봐서 정상 세션도 거짓이 된다(V02). 매 요청 경로라 **가입 설계와 무관하게 세션 존재를 알 수단(직접 읽기 또는 미러, 3.5)이 필요하다** |
| W2 | **가입 중복·덮어쓰기.** 두 기기가 동시에 complete_signup을 호출한다 | 06:24 "완료된 본인 N만 재사용하고 덮어쓰지 않는다", 05:99, 03:178 | Auth 원행 FOR UPDATE → U 잠금 → 01 재조회 | (c) |
| W3 | **가입과 번호 확정 변경의 경합.** 01.phone이 옛 번호로 남는다 | 05:103, 06:218, 06:305(T03 "가입 경합 양 순서의 최신값 일치") | 가입은 Auth 원행을 잡고, 번호 변경은 Auth UPDATE가 그 행을 잡는다. 둘 다 U 잠금 뒤 새 문장에서 Auth와 01을 재조회한다 | (c)(d). 원행 잠금도, 트리거 안의 Auth 재조회도 불가 |
| W4 | **잠금 순서 역전 교착.** 가입의 FK 검사가 Auth 원행을 기다리는 동안 반대쪽이 U를 기다린다 | 05:75 "해당 행 → U 계정 잠금 → 01", 05:103 "역순이 없다", 06:247 | Auth 원행을 항상 U보다 먼저 잡는다 | (c). 원행을 먼저 잡을 수 없으면 순서 규칙을 다시 짜야 한다 |
| W5 | **가입과 미완료 정리·탈퇴 삭제 대기(27)의 경합.** 삭제 대기 중인 원 U가 가입을 완료하거나, 정리 대상 판정 직후 가입한다 | 04:79 "complete_signup은 계정 단위로 27과 직렬화", 04:686, 06:259, 06:260 "U 잠금 후 번호 전용 계정·가입 부재·관리 표시와 매핑 부재·활동을 재검사", T17(06:319) | U 계정 잠금 안에서 27 부재·01 부재를 재검사 | 원행 잠금 자체는 아니지만 "원행 → U" 순서에 묶여 있다. 정리의 재검사 재료(번호 전용 계정 등)는 auth 읽기다 |
| W6 | **가입과 관리자 부여의 경합.** 한 계정이 회원과 관리자 자격을 함께 가진다 | 06:23, 05:99(관리 표시·관리 권한 부재 검사), 05:123(grant_admin: "Auth 원행 잠금·관리자 표시 확인 → U 잠금 → 27 부재 → 05 잠금 → 04 검사") | 두 경로 모두 Auth 원행 → U 순서 | (c) |
| W7 | **권한 부여와 계정 삭제의 경합.** 삭제 중인 계정에 04를 새로 쓰거나 FK가 남는다 | 05:123 "계정 파기 전 회수하고 auth_user_id를 비운다", 04:131~133, 05:103 마지막 문장 | Auth FK를 새로 쓰는 작업은 원행 우선 규칙을 적용 | (c) |
| W8 | **회수와 진행 중 관리자 요청의 경합.** 회수 뒤에도 옛 A로 실행된다 | 06:248 "회수는 Auth 원행·U·05를 같은 순서로 잡고" | 원행 → U → 05 | (c). 다만 실제 직렬화는 U·05 잠금과 재검사가 맡는다 |
| W9 | **트리거 권한 남용.** 설치 자격으로 helper를 호출하거나, Auth 갱신 역할이 앱 쓰기 권한을 얻는다 | 06:216, 06:217, 06:201~202, T03 "설치자·실행자 권한 분리" | 설치자와 실행 소유자를 분리하고, 실행 소유자에게 auth 최소 열 SELECT | (d). 설치자는 `postgres`만 가능(C05). 실행 소유자의 auth 재조회 불가(S01) |
| W10 | **관리 객체 변경 금지와 최소 권한.** 앱 마이그레이션으로 Supabase 관리 스키마의 소유자·RLS·권한을 바꾸지 않는다. 요청 처리에 BYPASSRLS를 쓰지 않는다. 미확정 동작을 권한 확대로 대체하지 않는다 | 06:30, 06:47, 06:339, local-setup:86 | NOLOGIN·NOBYPASSRLS 용도별 소유자 | (a)(b)(c)가 이 원칙과 정면으로 부딪친다 |

정리하면 W1은 **세션 존재를 아는** 문제다. 매 요청에 필요하지만, auth 표를 요청 중에 직접 읽는 것만이 방법은 아니다(3.5의 세션 미러). W2~W8은 **직렬화(잠금 순서)** 문제다. W9는 **트리거 설치·실행 권한** 문제다. 지금 설계는 세 문제를 모두 "Auth 원행 잠금 + 최소 권한 소유자의 auth 표 읽기"로 풀었다. 제약 (a)~(d)는 그 두 수단을 동시에 막는다. 가입·정리 검사에는 세션 외의 auth 정보(MFA·인증 이력 등)도 필요하며, 이 일부는 미러로도 얻을 수 없다(3.6).

---

## 2. 공식 근거 (확인일 2026-12-17)

| # | 출처 URL | 확인한 내용(요지·짧은 인용) | 관련 제약 |
|---|---|---|---|
| D1 | https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema | `GRANT USAGE ON SCHEMA auth`는 경고만 남기고 "On hosted Supabase, that grant has no effect". 이유는 `postgres`가 auth 스키마 USAGE를 GRANT OPTION 없이 가졌기 때문이다. auth 스키마는 `supabase_admin`, 표·함수는 `supabase_auth_admin` 소유다. `postgres`는 superuser가 아니며 두 역할이 될 수도 없다. **권장 우회(Option 1): 직접 관리하는 스키마(private)에 `postgres` 소유 SECURITY DEFINER 함수를 두고, auth.uid() 또는 auth.users·auth.sessions의 좁은 읽기를 감싼 뒤 EXECUTE만 부여한다.** Option 2는 `request.jwt.claims`의 sub를 직접 읽는 것, Option 3은 `GRANT authenticated TO my_role`(authenticated 권한 전체 상속)이다. **잠금:** "If you need to lock rows in `auth.users` or `auth.sessions`, use your own tables or advisory locks", "Locking Auth-managed rows can interfere with Supabase Auth.", "If you have to lock them, use a `security definer` function, as in Option 1". **FK:** "A foreign key to auth.users needs access to the auth schema, so a table that a custom role owns can't have one.", "If you need `references` on `auth.users(id)`, create your own user or profile table in a schema you control" | (a)(b), 클라우드 동작이 로컬과 같다는 근거. 추천안의 읽기 방식 근거. **③(advisory 직렬화)의 직접 근거**이자 ②(definer 원행 잠금)가 가능하지만 차선이라는 근거. **FK 소유자 새 위험(R-FK)** |
| D2 | https://supabase.com/changelog/34270-restricting-access-on-auth-storage-and-realtime-schemas-on-april-21-2025 | 2025-04-21부터 auth 스키마에서 표·함수 생성·삭제, 인덱스 생성, API 역할 권한 회수가 금지됐다. 허용으로 남은 것: "Create RLS policies and database triggers on the following tables:" 중 auth 표는 `auth.audit_log_entries`, `auth.identities`, `auth.refresh_tokens`, `auth.sessions`, `auth.users` 다섯 개뿐이다(MFA 관련 표는 목록에 없다). "Create foreign keys referencing tables in the `auth`, `storage`, and `realtime` schemas"도 허용이다. 우리 객체는 public이나 자체 스키마로 옮기라고 권한다 | (d). 트리거 설치 자체는 클라우드에서도 가능하다. **`auth.sessions` 트리거도 허용되어 세션 미러(⑤)가 가능하다.** MFA 표는 트리거 대상이 아니다(3.6). 06:30의 "관리 객체 정책을 바꾸지 않는다"는 우리 결정이지 플랫폼 금지는 아니다(정책 생성은 허용됨) |
| D3 | https://supabase.com/docs/guides/auth/managing-user-data | auth 스키마는 자동 API에 노출되지 않는다. `auth.users` 트리거 예시는 `security definer set search_path = ''`, AFTER INSERT다. "A function created in the Dashboard or by a migration is owned by `postgres`, which bypasses Row Level Security." "If the trigger fails, it could block signups." FK 예시는 `references auth.users on delete cascade`다(우리 설계는 cascade를 쓰지 않는다, 01 9장). 사용자 삭제는 "cascades to `auth.sessions`"이고, 이미 발급된 토큰은 취소하지 못한다. 대응으로 "**Bound it:** keep the access token (JWT) expiry short", "**Close it for sensitive operations:** validate the `session_id` claim against the `auth.sessions` table on those operations"를 권하며, 검사는 "only on the requests where you perform it"에만 효과가 있다고 적는다 | (d) 트리거 실패 영향, `postgres`의 RLS 우회. **⑥(짧은 JWT + 민감 동작만 세션 검사)의 공식 근거.** 세션 행이 사용자 삭제와 함께 지워진다는 근거(⑤의 사용자 존재 판정) |
| D4 | https://supabase.com/docs/guides/database/postgres/roles | `postgres`는 "admin privileges"를 가진 기본 역할이다. `supabase_auth_admin`은 Auth가 접속해 마이그레이션하는 역할이고 권한 범위는 auth 스키마다. `service_role`은 RLS를 우회한다 | 역할 구분 |
| D5 | https://supabase.com/docs/guides/database/postgres/row-level-security | `service_role`은 bypassrls를 가진다. "You can also create new Postgres Roles which can bypass Row Level Security"라며 `alter role "role_name" with bypassrls;`를 안내하고, "**Never** share login credentials for any Postgres Role with this privilege."라고 경고한다. SECURITY DEFINER 함수는 노출 스키마에 두지 말고 `search_path = ''`, 비노출 `private` 스키마, `revoke ... from public` 뒤 선별 grant 하라고 권한다 | 대안 ①·② 운영 주의. ①의 BYPASSRLS 역할 생성 경로 |
| D6 | https://supabase.com/kb/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted | 사용자 정의 역할은 PUBLIC에서 권한을 받는다(noinherit와 무관). "Don't grant the role membership in `postgres` or in other Supabase roles". 구성원은 그 역할의 권한을 전부 상속한다 | 대안 ①의 anon 구성원 우회 위험 |
| D7 | https://supabase.com/docs/guides/auth/auth-hooks | 훅 종류는 Before User Created, Custom Access Token, Send SMS, Send Email(Free/Pro), MFA·Password Verification Attempt(Teams/Enterprise)다. Postgres 함수와 HTTP(Edge) 구현을 모두 지원한다. 실행 역할은 `supabase_auth_admin`이고 거래 안에서 실행된다. 제한 시간은 Postgres 2초, HTTP 5초다. SECURITY DEFINER 대신 명시적 grant를 권장한다. **"after user created" 훅은 없다** | 대안 ④ |
| D8 | https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook | 사용자 행을 삽입하기 직전에 실행되며 오류를 반환하면 가입을 거절한다. 페이로드는 `user`(id, phone, email, app_metadata, identities 등)다. 호출 시점에는 사용자가 DB에 없다 | 대안 ④. 가입 **완료**(01 생성) 시점과는 다르다 |
| D9 | https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook | 새 JWT를 발급할 때마다(갱신 `token_refresh` 포함) 실행되어 claims를 바꾼다. 필수 claims는 session_id·phone 등이다 | 대안 ④. 토큰에 넣은 값은 발급 시점 값이라 늦게 반영된다 |
| D10 | https://www.postgresql.org/docs/17/explicit-locking.html | UPDATE는 "a unique index on them that can be used in a foreign key"인 열을 바꾸면 FOR UPDATE를, 그 외에는 FOR NO KEY UPDATE를 잡는다. FOR KEY SHARE는 FOR UPDATE와만 충돌한다. 거래 단위 advisory 잠금은 거래가 끝나면 자동으로 풀린다. 교착은 자동 감지되어 한쪽이 중단되며, 방지책은 일관된 잠금 순서다 | 대안 ③ 교착 분석 |
| D11 | https://www.postgresql.org/docs/17/sql-select.html | "FOR NO KEY UPDATE, FOR UPDATE, FOR SHARE or FOR KEY SHARE requires UPDATE privilege as well" | (c). 공유 잠금(FOR KEY SHARE)도 최소 권한 역할로는 불가 |

D1이 가장 중요하다. 로컬 실험의 (b)가 클라우드에서도 같다는 공식 확인이고, Supabase가 권하는 해법이 **`postgres` 소유 SECURITY DEFINER의 좁은 읽기 래퍼**라는 점이다. 또 D1은 auth 행 잠금이 필요하면 **자체 표나 advisory 잠금을 먼저 쓰라**고 하고, 꼭 잠가야 할 때만 Option 1 방식의 SECURITY DEFINER 함수를 쓰라고 한다. 이것이 ③의 직접 근거다. D1의 FK 문장은 이번 4.9에 없는 **새 위험**이다(3.3·5.4 참고).

공식 문서에서 확인하지 못한 것도 있다. FK 검사가 참조 행에 FOR KEY SHARE를 잡고 PK 표 소유자 권한으로 실행된다는 동작은 PostgreSQL 구현(ri_triggers)에서 알려진 내용이지만 D10 본문에는 없다. advisory 잠금 함수의 실행 권한(PUBLIC 기본 허용 여부)도 공식 문서에서 확인하지 못했다. 두 가지 모두 8-8에서 실측해야 한다. 다만 ③에서 번호 동기화의 정확성은 첫 번째 동작에 의존하지 않는다(3.3).

---

## 3. 대안 비교

<a id="alternatives"></a>

### 3.1 대안 정의

직렬화(W2~W8)와 auth 읽기 방식을 함께 정하는 대안 ①~④와, W1(세션 검사)만의 수단인 ⑤·⑥이 있다. ⑤·⑥은 ①~④ 중 하나와 결합해 쓴다.

- **① BYPASSRLS 전용 소유자.** 검사·가입 함수 소유자를 NOLOGIN·**BYPASSRLS**로 만들고 auth 표 필요 열 SELECT만 준다. auth USAGE는 `anon` 구성원(INHERIT TRUE, SET FALSE)으로 얻는다(실험 C10 방식). BYPASSRLS로도 UPDATE 권한은 생기지 않으므로 **원행 잠금(c)은 여전히 불가능하다.** 따라서 직렬화는 ②나 ③과 섞어야 한다.
- **② `postgres` 소유 SECURITY DEFINER(원설계 유지).** auth 읽기 함수와 원행 잠금 함수를 `postgres`가 소유한다(실험 L02로 잠금 확인). 트리거 함수도 `postgres` 소유로 두면 재조회가 가능하다. 05:103의 순서 규칙을 그대로 쓴다.
- **③ 자체 잠금 직렬화 + auth 읽기 전용 래퍼(추천의 직렬화 부분).** `auth.users`를 잠그지 않는다. 계정 단위 `pg_advisory_xact_lock(계정 이름 공간, U)`과 잠금 뒤 재조회로 직렬화한다(D1 "use your own tables or advisory locks"). auth 표 읽기가 필요한 곳은 비노출 `private`의 **읽기 전용·정적 SQL·불리언/최소 값 반환** 래퍼로만 읽는다. 래퍼 소유자는 `postgres`다(D1 Option 1). 같은 직렬화 위에 래퍼 소유자만 ①로 바꾼 ③′도 가능하다. 트리거 함수는 최소 권한 소유자가 갖고 **NEW 값만** 쓴다(auth 재조회 없음). 설치자는 `postgres`다. W1에 래퍼를 쓸지 ⑤를 쓸지는 3.5에서 따로 비교한다.
- **④ Auth Hook / Edge Function 이관.** (i) Before User Created 훅으로 계정 생성 전 거절, (ii) Custom Access Token 훅으로 가입 판정 재료를 JWT에 싣기, (iii) 가입 완료를 Edge Function으로 옮기는 방식이다. (iii)에서 Edge는 `GET /auth/v1/user`로 세션 유효성을, Admin API로 계정 사실을 얻어 서버 전용 DB 진입점에 넘긴다.
- **⑤ 세션 미러 트리거(W1 수단).** `postgres`가 `auth.sessions` AFTER INSERT·AFTER DELETE와 `auth.users` AFTER DELETE에 트리거를 설치한다(D2 허용). 트리거 함수 소유자는 NOLOGIN·NOBYPASSRLS 최소 권한 역할이며 **OLD/NEW만** 써서 앱 소유 미러 표(예: `core.auth_session_mirror(session_id, user_id)`)에 행을 넣고 지운다. auth 표를 다시 읽지 않는다. check_actor는 이 미러 표를 자기 NOBYPASSRLS 소유자 권한으로 읽어 (S,U) 존재를 판정한다. 세션 행은 사용자 삭제 시 함께 지워지므로(D3) 미러에 (S,U)가 있으면 U도 존재한다. `auth.users` DELETE 트리거는 그 연쇄가 빠지는 경우를 대비한 보조다.
- **⑥ 짧은 JWT 만료 + 민감 동작만 세션 검사(W1 수단).** D3의 권장 방식이다. 액세스 토큰 만료를 짧게 두고, `auth.sessions` 대조는 민감 동작에만 한다. 민감 동작의 대조 수단으로는 래퍼나 ⑤가 여전히 필요하다.

### 3.2 비교표 (①~④)

| 항목 | ① BYPASSRLS 소유자 | ② postgres 소유 definer(원설계) | ③ 자체 잠금 + 읽기 래퍼(추천) | ④ Hook / Edge |
|---|---|---|---|---|
| **06 원칙 충돌** | 06:47 정면 충돌(요청 처리 경로에 BYPASSRLS). 06:46은 "권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다"이다. anon은 소유자가 아니라 문언상 직접 위반은 아니지만, 상속으로 권한을 넓히는 경로라 취지와 긴장한다(D6). 06:339 충돌(권한 확대). 정도: **중~상** | 06:47 충돌(`postgres`는 RLS를 우회하고 관리자 권한을 가짐, D3·D4). 06:44 "소유자=배포 전용 NOLOGIN"과 06:339 충돌. 잠금까지 맡기므로 예외 범위가 가장 넓다. 정도: **상** | 06:47 충돌은 **auth 읽기 래퍼로 한정**된다(읽기 전용, 정적 SQL, 반환은 판정값만, EXECUTE는 지정 소유자에게만). W1을 ⑤로 풀면 래퍼는 가입·정리 등 지정 경로로 더 좁아진다(부여는 관리 표시 미러, 3.6). 앱 표는 기존 NOBYPASSRLS 소유자·FORCE RLS를 유지한다. 06:60의 "관리 권한 없이 불가능하면 재검토"에 정확히 해당한다. 정도: **하~중**(명시 예외 필요) | (i)은 충돌 없음. (ii)는 토큰에 실은 판정 재료가 06:11이 근거에서 뺀 "오래된 JWT 안의 센터 목록"과 같은 범주가 되고, 세션 소멸 판정에는 06:268(서명 유효기간이 남은 토큰은 DB에서 별도 차단)·06:339(세션 검사 생략으로 대체 금지) 때문에 쓸 수 없다. (iii)은 Edge용 DB 역할이 사용자 대신 판정 재료를 넣어 05:72 "서버가 사용자의 권한을 대신 얻지 않는다"와 긴장. **W1은 ④로 풀리지 않아 ⑤나 래퍼가 별도로 필요** |
| **W1 세션 검사** | 해결(V01 상당. ①은 실험 C10·C11에서 허용 열만 확인) | 해결 | 래퍼(`private.auth_session_valid(U,S)`) 또는 ⑤로 해결. 3.5 비교 | 미해결. 매 요청 Edge 경유는 비현실적 |
| **W2 가입 중복** | 직렬화 수단 별도 필요 | 해결(원행 → U) | 해결. 01 U(auth_user_id) 유니크 + U advisory 재조회로 기존 N 반환 | (iii) DB 진입점이 ③과 같은 방식이면 해결 |
| **W3 가입↔번호 변경** | 별도 필요 | 해결(원설계. 트리거 재조회 포함) | 해결. 정확성은 U advisory + 재조회 + 트리거의 후행 갱신으로 보장되고 FK 잠금에 의존하지 않는다(3.3). 남는 위험: 교착 0건과 대기 방향은 실측 필요 | Admin API 읽기는 DB 거래 밖이라 반영이 늦을 수 있다. 트리거와 보정이 따로 필요 |
| **W4 교착** | 설계에 따라 다름 | 원행 우선 규칙으로 해결. 단 Auth 자체 거래(로그인 시 last_sign_in_at 갱신 등)가 앱 잠금을 기다리게 된다(L03: Auth 응답 4.1초 지연) | Auth 행을 명시적으로 잡지 않는다. "U advisory를 잡은 뒤 Auth FK 행을 새로 쓰지 않는다"는 규칙으로 순환을 막는다(3.3). FK 검사의 KEY SHARE는 대기 방향 분석에만 쓴다 | Edge 호출 간 직렬화를 DB로 위임 |
| **W5 27 경합** | 별도 | 해결 | 해결. 정리·탈퇴·가입이 모두 U advisory 뒤 01·27을 재검사한다. Auth 삭제는 01·04의 FK(NO ACTION)가 막고, 삭제가 먼저면 FK 위반으로 가입이 실패한다. **단 R-FK가 맞으면 이 FK 안전망이 없어진다(3.3)** | (iii) 동일 |
| **W6 가입↔부여** | 별도 | 해결 | 해결. grant_admin이 04 삽입 → U advisory → 01·27 재검사, 가입은 01 삽입 → U advisory → 04·관리 표시 재검사. 늦은 쪽이 상대를 보고 롤백한다 | 동일 |
| **W7 부여↔삭제** | 별도 | 해결 | 해결. 한쪽이 다른 쪽의 커밋·롤백을 기다릴 뿐 순환 대기는 아니다(FK의 KEY SHARE와 Auth DELETE의 FOR UPDATE가 충돌). 부여가 먼저면 FK 때문에 삭제가 실패하고 재시도 전에 회수된다. 삭제가 먼저면 부여가 FK 위반이 된다. **R-FK가 맞으면 3.3의 대체안이 필요하다** | 동일 |
| **W8 회수** | 영향 없음 | 원설계 | 원행만 빼고 U → 05 순서 유지(06:248). 실질 직렬화는 원래 U·05가 맡았다 | - |
| **W9 트리거** | 설치자 `postgres`. 실행 소유자 BYPASSRLS면 재조회 가능하나 Auth 거래 안에서 BYPASSRLS 실행 | 설치자·실행자 모두 `postgres`(분리 없음) | 설치자 `postgres`(플랫폼 제약, 배포 시점 1회). 실행 소유자는 최소 권한 NOBYPASSRLS, auth 권한 0, 01 phone UPDATE만. 재조회가 필요 없다(Auth 거래가 그 행을 잡고 있어 NEW가 최신) | (i)·(ii)는 트리거를 대체하지 못한다. after-created 훅 없음(D7) |
| **구현 복잡도** | 중. 역할 속성·anon 구성원 관리, 직렬화는 별도 | **하.** 문서 그대로 | 중. 래퍼 몇 개, advisory 키 규약, 경로별 "FK 행 쓰기 → U → 재검사" 순서 시험. ⑤를 쓰면 미러 표·트리거 3개 추가 | 상. Edge·서명 검증·재시도·DB 진입점 이중화 |
| **로컬·클라우드 차이** | D5가 `alter role ... with bypassrls`로 BYPASSRLS 역할을 만드는 방법을 안내하므로 클라우드에서도 `postgres`가 만들 수 있을 가능성이 높으나 실측 전이다. anon 권한은 플랫폼이 바꿀 수 있다 | D1이 "If you have to lock them, use a security definer function, as in Option 1"이라고 적어 `postgres` 소유 definer로 클라우드에서도 잠글 수 있음을 공식 문서가 전제한다. 다만 같은 문서가 자체 표나 advisory를 먼저 쓰라고 하고 "Locking Auth-managed rows can interfere with Supabase Auth"라고 경고한다. 실제 잠금은 8-8에서 확인 | 래퍼는 D1 공식 권장, advisory는 D1이 먼저 권하는 잠금 방식이라 클라우드에서 같을 가능성이 높다. 트리거 설치는 D2로 허용. advisory는 순수 PG | 훅은 로컬 `auth.hook.*`와 대시보드 설정이 따로 있다. HTTP 훅은 서명·5초 제한 |
| **Spring Boot 이식성** | 낮음. Supabase 역할 구조에 의존 | 낮음. Supabase 내부 표 잠금 의미에 의존 | **높음.** 직렬화는 앱 표·advisory라 Spring의 전용 역할(06:237)에서 그대로 쓴다. auth 의존은 래퍼 함수 집합(⑤면 미러 트리거 포함) 한곳으로 모인다 | 중. Edge 로직을 Spring 서비스로 옮기면 Admin API 호출은 재사용 가능. DB 직렬화는 따로 필요 |
| **운영 위험** | anon에 나중에 붙는 권한(8-6-f: public 객체 자동 부여)이 BYPASSRLS로 증폭된다 | 앱 거래가 Auth 행을 오래 잡으면 Auth 요청(로그인·갱신)이 밀린다. `postgres` 소유 함수의 코드 결함이 곧 관리자 권한 사고가 된다 | 래퍼 코드 결함 위험(정적 SQL·반환값 최소화로 줄임). advisory 키 충돌(이름 공간 분리). 번호 변경 트리거가 U advisory를 기다리는 동안 Auth 거래가 길어진다(특히 탈퇴처럼 U를 오래 쥐는 거래, 3.3) | 훅 장애가 곧 전체 가입·로그인 장애가 된다(D3·D7). 2·5초 제한 |

<a id="lock-order"></a>

### 3.3 ③의 순서 규칙과 정확성 근거

**규칙.**

- **Auth FK 행을 쓰는 경로(가입 01, 부여 04)**: ① 쓰기 전 판정용으로 래퍼를 1차 조회한다(빠른 거절용. 부여의 관리 표시는 래퍼 대신 관리 표시 미러를 읽고 ④의 재조회도 같다, 3.6). ② **FK 행 INSERT**(가입은 `ON CONFLICT (auth_user_id) DO NOTHING`)를 한다. ③ `pg_advisory_xact_lock(계정 이름 공간, U)`을 잡는다. ④ READ COMMITTED 새 문장으로 래퍼·01·04·27을 재조회한다. 번호가 바뀌었으면 01.phone을 보정하고, 27·관리 표시·04·미확정 번호 등 거절 조건이면 거래 전체를 롤백한다. ⑤ 05 등 나머지는 기존 순서(U → 01 → 05)대로 잡는다.
- **번호 동기화 트리거**: 확정 번호·확정 상태가 바뀐 경우에만 U advisory를 잡는다. 그 뒤 VOLATILE 함수의 새 문장으로 01을 찾아 NEW.phone으로 갱신한다. Auth 거래가 그 행을 잡고 있으므로 NEW가 최신이고, auth 재조회는 필요 없다(→ (d) 해소).
- **정리·탈퇴·회수**: Auth 행을 잡지 않고 U advisory → 01 → 05 순서로 진행한다. 27 삽입·04 회수 뒤 Auth 삭제는 거래 밖에서 하고, FK가 마지막 안전망이 된다(R-FK가 맞으면 아래 대체안).

**정확성(01.phone이 최신 확정 번호와 같아짐)은 FK 잠금 없이도 유지된다.** 가입과 번호 변경 트리거는 둘 다 같은 U advisory를 잡은 뒤에야 01과 Auth 값을 새 문장으로 읽고 쓴다. (가) 트리거가 먼저 잡으면, 그때 가입의 01은 아직 커밋 전이라 트리거는 0건을 갱신한다. advisory는 Auth 거래 커밋 때 풀리고, 그 뒤 가입이 새 문장으로 래퍼를 재조회하므로 새 번호를 보고 01.phone을 보정한다. (나) 가입이 먼저 잡으면, 가입은 커밋 전인 Auth 변경을 보지 못하고 옛 번호로 커밋한다. 그 뒤 advisory를 얻은 트리거가 새 문장에서 커밋된 01을 보고 NEW.phone으로 갱신한다. 어느 순서든 결과가 맞고, FK 검사가 무슨 잠금을 잡는지와 무관하다. 확정 상태만 바뀌는 NO KEY UPDATE 경로도 (나)와 같다.

**FK 잠금에 관한 전제는 교착 회피와 대기 방향 분석에만 쓴다.** 전제는 두 가지다. (1) `auth.users.phone`에 유니크 인덱스가 있어 확정 번호를 바꾸는 Auth UPDATE가 FOR UPDATE를 잡는다(D10, Auth 공개 스키마 기준 추정). (2) 01·04 INSERT의 FK 검사는 참조 행에 FOR KEY SHARE를 잡는다(PG 구현 동작). 두 전제가 맞으면 FK 행 쓰기(②)가 진행 중인 번호 변경 Auth 거래를 기다릴 수 있다. 이 대기는 **U advisory를 잡기 전에만** 생기고, 트리거는 Auth 행을 가진 채 U advisory를 기다린다. "advisory를 가진 쪽이 Auth 행을 기다리는" 경로가 없으므로 순환이 생기지 않는다. 반대로 advisory를 먼저 잡고 FK 행을 쓰면 교착이 생길 수 있다. 05:103이 원행을 먼저 잡게 한 이유가 이것이며, 이 규칙은 그 의도를 원행 잠금 없이 유지한다. 전제가 틀려 FK 검사가 Auth 거래를 기다리지 않더라도 위 정확성 논증은 그대로이고, 대기가 줄 뿐이다. 전제와 다른 방향의 잠금(예: FK 검사가 더 강한 잠금을 잡음)이 실측되면 "advisory 보유 중 Auth 행 대기 없음" 조건을 다시 확인해야 한다.

**R-FK가 맞을 때.** D1은 "a table that a custom role owns can't have one"(auth.users FK)이라고 적는다. 06:44는 "테이블과 스키마는 배포 전용 NOLOGIN 역할 소유"이므로, 문장이 사실이면 01·04는 auth.users FK를 가질 수 없다. 이때 영향은 다음과 같다.

- W5·W7의 **"FK 마지막 안전망"이 사라진다.** Auth 삭제는 우리 advisory를 거치지 않으므로, 가입은 래퍼 재조회, 부여는 관리 표시 미러 재조회 뒤 커밋하기 전에 Auth 삭제가 끝나면 01·04가 없는 U를 가리킨 채 남을 수 있다. 우리 정리·탈퇴 경로가 시작한 삭제는 27 재검사로 막히지만, 그 밖의 삭제(대시보드 등)는 막지 못한다. ③의 FK 행 쓰기 단계는 대기 효과를 잃지만, 위 정확성 논증에는 영향이 없다.
- **대체안 1(추천 후보): `postgres` 소유 자체 계정 표.** D1의 권고("create your own user or profile table in a schema you control")대로, 비노출 스키마에 `postgres`가 소유하고 auth.users FK(NO ACTION)를 가진 최소 계정 표(예: `core.accounts(auth_user_id)`)를 두고, 01·04는 이 표를 FK로 참조한다(우리 스키마 안의 표라 배포 역할 소유 표도 참조 가능). 안전망은 유지된다. 06:44에는 "이 한 표만 `postgres` 소유"라는 예외가 생기며, FORCE RLS와 지정 함수 소유자에게만 선별 권한을 주는 기존 원칙을 적용한다. 계정 표 행의 생성·삭제 경로가 늘어난다.
- **대체안 2: 01·04를 `postgres` 소유로 두고 함수 소유자에게 선별 grant.** 06:44 예외가 핵심 표 둘로 넓어지고, 소유자가 BYPASSRLS를 가진 관리자급이 된다. 대체안 1보다 예외가 넓다.
- **대체안 3: ⑤의 `auth.users` DELETE 트리거로 대신 막기.** 그 트리거가 U advisory를 잡고 01·04가 남아 있으면 오류를 내 Auth 삭제를 막는 방식이다(FK NO ACTION 대체). FK 없이 안전망을 되살리지만, Auth 삭제 거래 안의 앱 로직이 늘고 트리거 실패가 곧 삭제 실패가 된다.
- `postgres`가 FK를 만든 뒤 표 소유자를 배포 역할로 바꾸는 방안은 FK가 유지되는지, 이후 재검증·덤프 복원이 가능한지 8-8에서 확인한다(4.4).

**남는 위험.**

1. 확정 상태만 바뀌는 NO KEY UPDATE는 KEY SHARE와 충돌하지 않으므로 위 (나) 경로를 탄다. 결과는 맞지만 시험에 넣는다.
2. **탈퇴처럼 U advisory를 오래 쥐는 거래가 Auth 번호 변경 응답을 지연시킨다.** 탈퇴(06:259)는 U와 01을 잡은 뒤 여러 05를 잠그고 다수 행을 삭제하는 긴 거래다. 그동안 같은 U의 번호 변경 트리거는 Auth 거래 안에서 기다리므로 Auth 응답이 늦어지거나 시간 초과로 번호 변경이 실패할 수 있다(L03의 4.1초 지연과 같은 성격). 트리거에 `lock_timeout`을 두어 번호 변경을 실패시키고 재시도하게 할지, 기다리게 할지 정해야 하며 8-8에서 측정한다. ⑤의 세션 미러 트리거는 advisory를 잡지 않으므로 로그인은 이 영향을 받지 않는다.
3. Auth 삭제 경로가 FK 위반으로 실패할 때 재시도·회수 순서는 기존 S5 설계(04:686)에 맡긴다.

### 3.4 ④를 단독 대안으로 쓰기 어려운 이유

- Before User Created(D8)는 **Auth 계정 생성** 전에만 실행된다. 우리 경합은 Auth 계정이 생긴 뒤, 비밀번호 설정 다음의 **01 생성**(complete_signup)에서 생긴다. 이 훅은 공개 이메일 가입 거절(local-setup:73) 용도로는 유효하지만 W2~W8을 풀지 못한다.
- Custom Access Token(D9)은 발급 시점 값을 토큰에 싣는다. 06:11은 "오래된 JWT 안의 센터 목록" 등을 근거로 쓰지 않는다고 정했고, 훅으로 실은 판정 재료도 같은 성격이다. 세션 소멸 판정은 06:268(서명 유효기간이 남은 토큰은 DB에서 별도 차단)과 06:339(세션 검사 생략으로 대체 금지)에 따라 토큰 값으로 대신할 수 없다.
- after-created 훅은 없다(D7). Edge 경유는 W1(매 요청 세션 검사)을 대체하지 못한다. DB 거래 밖에서 읽은 Auth 값으로 경합을 막지도 못하고, 결국 ③의 DB 직렬화가 다시 필요하다.

<a id="session-mirror"></a>

### 3.5 W1(세션 검사) 수단 비교

| 항목 | 매 요청 `postgres` 래퍼(원 보고서 ③안) | ① BYPASSRLS 검사 소유자 | ⑤ 세션 미러 트리거 | ⑥ 짧은 JWT + 민감 동작만 검사 |
|---|---|---|---|---|
| 06:47 충돌 | 매 요청 경로에 `postgres` 소유 definer 예외 | 매 요청 경로에 BYPASSRLS | **없음.** 요청 경로는 NOBYPASSRLS 소유자가 앱 미러 표만 읽는다. 트리거 실행 소유자도 NOBYPASSRLS | 민감 동작 경로에만 래퍼 또는 ⑤ |
| W1 보장 범위 | 매 요청 즉시 차단 | 매 요청 즉시 차단 | 매 요청 즉시 차단. 미러 변경이 Auth 거래와 함께 커밋·롤백되어 시간차가 없다. 단 timebox·비활동·not_after로 만료된 세션은 즉시 지워지지 않고 Auth cleanup이 24~72시간 뒤 일괄 DELETE하므로 그때까지 미러에 남는다(원설계의 `auth.sessions` 직접 읽기와 같은 한계) | 민감 동작만 즉시. 나머지 요청은 만료까지 끊긴 토큰이 통과(기본 1시간, 01:417). 01:419~421의 "먼저 넣은 사람" 토큰도 만료까지 통한다 |
| 현 설계와 정합 | 01:423 유지 | 01:423 유지 | 01:423 유지(읽는 표만 바뀜) | **현 설계상 기각.** 01:423은 "조회 한 번이라 비용이 작아서 모든 요청에 써요", 06:339는 "기존 미확정 동작을 … 세션 검사 생략으로 대체하지 않는다"이다 |
| 로그인 경로 영향 | 없음 | 없음 | 로그인(세션 INSERT)·로그아웃·비밀번호 변경·계정 삭제(세션 DELETE)의 Auth 거래에 한 행 쓰기가 추가된다. **트리거가 실패하면 로그인·로그아웃이 실패한다**(D3 "could block signups"와 같은 원리) | 없음(⑤와 결합 시 ⑤와 같음) |
| 고유 위험 | 래퍼 결함이 매 요청 관리자급 실행 사고 | anon 상속 증폭(D6), 자격 유출 시 RLS 무력(D5) | ⑴ 설치 전 세션의 **초기 적재**: 트리거 생성과 같은 거래에서 `postgres`가 1회 적재해야 한다. ⑵ **불일치**: Auth가 트리거를 우회해 세션을 지우면(TRUNCATE, `session_replication_role=replica`, 복원 등) 미러에 남은 행이 끊긴 세션을 유효로 판정한다(허용 쪽 오류). 반대로 미러 INSERT가 누락되면(초기 적재 누락, 트리거를 우회한 세션 생성 등) 정상 세션이 거절된다(닫힌 쪽 오류: 사용자가 로그인 직후 요청을 거절당한다). 두 방향 모두 정기 대조와 `postgres` 정리 작업이 필요하다. ⑶ 미러 표가 세션 ID를 담은 앱 표가 되므로 비노출·FORCE RLS로 관리한다. ⑷ 06:35 "auth.sessions … Auth만 수행. 앱 FK 없음"에 트리거 의존이 새로 생긴다(06:30의 소유자·RLS·권한 불변은 지킨다) | 민감 동작 분류 오류 시 무방비. 짧은 만료는 토큰 갱신 빈도를 늘린다 |
| 공식 근거 | D1 Option 1 | D5 | D2(auth.sessions·auth.users 트리거 허용), D3(세션 연쇄 삭제) | D3("Bound it", "Close it for sensitive operations") |

판단: ⑤는 06:47 예외 없이 W1을 매 요청 즉시 보장하는 유일한 수단이다. 대가는 로그인 경로의 트리거 의존과 불일치 관리다. ⑥은 공식 권장이지만 현 설계(01:423·06:339)가 명시적으로 배제한다. 다만 01 9장이 모든 요청 검사를 택한 근거는 **비용**이었고, 이제 그 비용이 권한 예외나 로그인 트리거로 커졌으므로 사용자에게 다시 물을 쟁점으로 남긴다(4.2).

<a id="auth-read"></a>

### 3.6 가입·정리 검사의 auth 읽기(미러로 대신할 수 없는 부분)

W1을 ⑤로 풀어도 가입·정리·부여 검사에는 세션 외 auth 정보가 필요하다(06:24, 06:34~36, 06:260, 05:123). D2가 트리거를 허용하는 auth 표는 다섯 개뿐이라 일부는 미러를 만들 수 없다.

| 필요한 재료 | 원문 | 원천(Auth 공개 스키마 기준 추정, 8-8 확인) | D2 트리거 허용 | 수단 |
|---|---|---|---|---|
| 확정 번호·확인 상태, 이메일·변경 중 이메일, 관리 표시(app_metadata), confirmation_sent_at·last_sign_in_at | 06:24, 06:34, 06:260, 05:123 | `auth.users` | 허용 | 관리 표시는 관리자 부여용으로 미러한다(아래). 나머지 열은 미러도 가능하나 열이 많고 last_sign_in_at은 로그인마다 바뀌어 트리거 부담이 크다. 가입·정리에서는 어차피 MFA 때문에 래퍼를 쓰므로 지정 경로의 래퍼 읽기가 단순하다 |
| 다른 로그인 수단 | 06:24, 06:36, 06:260 | `auth.identities` | 허용 | 미러 가능 또는 래퍼 |
| MFA 등록 여부 | 06:24, 06:36 | `auth.mfa_factors` | **목록에 없음** | 미러 불가 → **읽기 예외 필요** |
| 최근 SMS 인증 근거(amr) | 06:24, 06:259(탈퇴) | `auth.mfa_amr_claims`(세션별 인증 방식) | **목록에 없음** | 미러 불가. JWT의 amr로 판정할지는 미정(local-setup:89) → 미정인 동안 **읽기 예외가 필요할 수 있음** |

따라서 06:47 예외는 "매 요청"이 아니라 다음 **지정 경로의 `postgres` 소유 읽기 전용 래퍼**로 줄일 수 있다.

- 가입 상태 판정·가입 완료(signup_status, complete_signup; 06:24)
- 미완료 정리의 선정·재검사(06:260, MFA는 06:36)
- 탈퇴 접수의 amr 확인(06:259). Edge가 Auth 서버 확인만으로 판정하기로 하면 제외할 수 있다

check_actor(매 요청)는 예외 밖에 둔다.

**관리자 부여는 예외 밖에서 미러로 처리한다(추천).** grant_admin(05:123)과 관리자 전용 판정(06:23)에 필요한 auth 정보는 `auth.users`의 app_metadata 관리 표시뿐이고, `auth.users`는 D2 트리거 허용 표다. 트리거 대상은 `auth.users` AFTER INSERT(표시를 가진 관리자 계정 발급)와 AFTER UPDATE(`WHEN`으로 관리 표시 값이 바뀐 경우만. 열 이름은 Auth 공개 스키마 기준 `raw_app_meta_data`로 추정)이며, 최소 권한 실행 소유자가 NEW 값만으로 앱 미러 표(예: `core.auth_admin_flag_mirror(user_id)`)에 행을 넣고 지운다. 계정 삭제 시 행은 ⑤의 `auth.users` AFTER DELETE 트리거가 함께 지운다. grant_admin은 1차 확인과 U advisory 뒤 재조회를 이 미러로 한다(3.3). 위험: 트리거가 실패하면 운영자의 관리 표시 변경·관리자 계정 발급이 실패하고, Auth가 app_metadata의 provider 등 다른 키도 바꾸므로 `WHEN` 조건을 관리 표시 키로 좁혀야 로그인 경로에 부담이 없으며, ⑤와 같이 초기 적재와 정기 대조가 필요하다(8-8 확인).

---

<a id="recommendation"></a>

## 4. 추천안: ③ 자체 잠금 직렬화 + ⑤ 세션 미러 + 지정 경로 한정 `postgres` 소유 auth 읽기 래퍼

원 보고서의 추천(③, W1을 매 요청 래퍼로 해결)에서 **W1 수단을 ⑤로 바꾸고 래퍼 예외를 지정 경로로 줄였다.** ⑤를 채택하지 않으면 원래 안(매 요청 래퍼)이 차선이다.

### 4.1 이유

1. W1은 ⑤로 BYPASSRLS나 `postgres` 권한 없이 매 요청 즉시 보장할 수 있다(3.5). 그러면 06:47 예외는 미러로 만들 수 없는 MFA·amr이 필요한 지정 경로, 곧 가입 상태·가입 완료(06:24의 MFA·amr)와 미완료 정리(06:36의 MFA), 필요 시 탈퇴 amr 확인의 읽기 래퍼로 줄어든다. 관리자 부여(05:123, 06:23)는 관리 표시만 필요하고 `auth.users`가 D2 트리거 허용 표이므로 예외에서 빼고 관리 표시 미러로 처리한다(3.6). ②는 잠금·트리거·읽기를 모두 `postgres`에 맡겨 예외가 가장 넓고, ①은 anon 상속과 BYPASSRLS 증폭이 생긴다.
2. advisory 직렬화는 D1이 auth 행 잠금 대신 먼저 권하는 방식이다("use your own tables or advisory locks"). ②의 원행 잠금도 D1상 `security definer` 함수로 가능하지만 같은 문서가 "Locking Auth-managed rows can interfere with Supabase Auth"라고 경고하고, 로컬 L03에서도 Auth 응답 4.1초 지연이 관찰됐다. 래퍼는 D1 Option 1 그대로다.
3. 앱 거래가 Auth 행을 잡지 않는다. 남는 지연 위험은 번호 변경 트리거가 U advisory를 기다리는 경우뿐이며(3.3 남는 위험 2), 세션 미러 트리거는 advisory를 잡지 않아 로그인에는 이 지연이 없다.
4. 직렬화가 앱 표와 advisory 잠금에 있어 Spring Boot 전환 시 그대로 옮길 수 있다.
5. 번호 동기화와 세션 미러 트리거 모두 OLD/NEW만 쓰고 최소 권한 소유자로 실행된다. 06:216의 "Auth 갱신 역할에 앱 쓰기 권한을 추가하지 않는다"를 유지한다.

### 4.2 사용자 결정이 필요한 것

1. **(필수) W1 수단으로 ⑤ 세션 미러를 채택할지.** 채택하면 로그인·로그아웃·비밀번호 변경·찾기(01:417의 세션 삭제)·계정 삭제의 Auth 거래에 우리 트리거가 들어가며, 트리거가 실패하면 그 동작이 실패한다. 초기 적재와 정기 대조 작업도 운영해야 한다. 채택하지 않으면 매 요청 경로에 `postgres` 소유 읽기 래퍼 예외(원 보고서 안)가 필요하다.
2. **(필수) 06:47의 예외를 "지정 경로(가입 상태·가입 완료의 MFA·amr(06:24), 미완료 정리의 MFA(06:36), 필요 시 탈퇴 amr 확인)의 auth 관리 객체 읽기 전용 래퍼(`postgres` 소유, 비노출 private, 정적 SQL, 판정값만 반환(확정 번호 원값은 complete_signup 전용 래퍼만 반환, 4.2-5), EXECUTE는 지정 소유자만)"로 명시할지.** 관리자 부여(05:123, 06:23)는 예외에 넣지 않고 `auth.users` 관리 표시 미러로 처리한다(3.6). 승인하지 않으면 06:24의 MFA·amr 검사를 구현할 방법이 없다. 차선은 ①(해당 래퍼 소유자를 BYPASSRLS + anon 구성원으로)이다. 1에서 ⑤를 택하지 않으면 이 예외에 check_actor(매 요청)가 더해진다.
3. **(재질문 쟁점) 01 9장의 "모든 요청 세션 검사"를 유지할지.** 01:423이 모든 요청 검사를 택한 근거는 "비용이 작아서"였는데, 이제 그 대가가 1의 트리거 의존이나 매 요청 권한 예외다. ⑥(짧은 JWT + 민감 동작만 검사, D3 권장)으로 바꾸면 매 요청 수단은 필요 없지만 일반 요청은 만료까지 끊긴 토큰이 통과하고 01:423·06:339 개정이 필요하다. 이 보고서는 현 설계에 따라 ⑥을 추천하지 않지만, 판단 근거가 바뀌었으므로 다시 묻는다.
4. **(8-8 결과에 따라) R-FK가 사실로 확인되면 FK 대체안.** 추천은 대체안 1(`postgres` 소유 자체 계정 표를 01·04가 참조, 06:44에 한 표 예외)이다. 대체안 2(01·04를 `postgres` 소유)나 3(auth.users DELETE 트리거로 막기)도 있다(3.3).
5. **(선택) 래퍼가 원값(번호)을 반환할지, 판정 불리언만 반환할지.** 번호 보정에는 확정 번호 원값이 필요하다. **권고:** 판정 래퍼는 불리언만 반환하고, 확정 번호 원값은 complete_signup 소유자만 EXECUTE할 수 있는 별도 래퍼 하나로만 반환한다. 근거는 06:36의 "해당 U의 존재 여부만 산출" 원칙과 3.3 ④의 번호 보정 필요다.
6. **(선택) 번호 변경 트리거의 advisory 대기 정책.** `lock_timeout`으로 실패·재시도시킬지, 탈퇴 등 긴 거래가 끝날 때까지 기다릴지(3.3 남는 위험 2). **권고:** 트리거 안에 짧은 `lock_timeout`을 두어 번호 변경을 실패시키고 사용자가 재시도하게 한다(값은 8-8 측정으로 정함). 근거는 대기 중에도 Auth 거래가 그 `auth.users` 행을 쥐고 있어 같은 사용자의 다른 Auth 요청까지 밀리고(L03의 4.1초 지연), 번호 변경은 드물고 재시도가 쉬운 사용자 동작이라는 점이다.

### 4.3 채택 시 고칠 문서 위치(48a499f 기준)와 방향

| 위치 | 고칠 방향 |
|---|---|
| 06-security.md:30 | "검사 함수 소유자에게 필요한 열만 주는 후보" → "auth 읽기는 지정 경로의 `postgres` 소유 읽기 전용 래퍼만, 해당 소유자는 래퍼 EXECUTE만. 세션 존재는 미러 표로 판정. auth 스키마 USAGE·열 권한은 부여할 수 없음(D1, evidence 8-7-a·b)". 관리 객체의 소유자·RLS·권한은 바꾸지 않고 D2가 허용한 트리거만 둔다고 보충 |
| 06-security.md:34 | auth.users 행: "원행 잠금은 하지 않는다. FK 행 쓰기와 U advisory로 직렬화(4절)". 트리거는 재조회 없이 NEW만 쓴다. FK 대상은 R-FK 결과에 따름 |
| 06-security.md:35 | auth.sessions 행: 직접 읽기 없음. INSERT·DELETE 미러 트리거(OLD/NEW만)로 앱 미러 표에 반영, check_actor는 미러 표로 (S,U) 대조 |
| 06-security.md:36 | 로그인 수단·MFA 관리 객체: 지정 경로 래퍼로만 존재 여부 산출 |
| 06-security.md:44 | R-FK가 사실이면 "자체 계정 표 한 개는 `postgres` 소유" 예외와 그 권한 경계 명시 |
| 06-security.md:47 | BYPASSRLS 금지 원칙은 유지하고, 지정 경로 래퍼 한정 예외와 그 경계(읽기 전용·정적 SQL·반환 최소(확정 번호 원값은 complete_signup 전용 래퍼만 반환, 4.2-5)·EXECUTE 대상·매 요청 경로 제외)를 명시 |
| 06-security.md:60 마지막 두 문장 | auth.users 원행 잠금 검토 문장 → "플랫폼 제약으로 최소 권한 잠금 불가(8-7-c). D1 권고대로 4절 advisory 순서 규칙으로 대체" |
| 06-security.md:22 | check_actor의 Auth 대조는 세션 미러 표 경유라고 보충 |
| 06-security.md:23 | 관리자 전용 판정의 "운영자가 관리하는 app_metadata 표시" 확인은 `auth.users` 직접 읽기 대신 관리 표시 미러 표(3.6)로 한다고 보충 |
| 06-security.md:201·202 | sync_confirmed_phone 소유자는 최소 권한 NOBYPASSRLS, auth 권한 없음, NEW만 사용. U advisory를 잡은 뒤 private.sync_member_phone 호출. advisory 대기 정책(4.2-6) 명시 |
| 06-security.md:216 | 설치자 = `postgres`(TRIGGER 부여 불가, evidence C05). 분리 대상은 "설치자 ≠ 실행 소유자"로 축소. 설치자→실행 함수 EXECUTE 부여 절차(evidence O02) 명시. 세션 미러 트리거 3개와 관리 표시 미러 트리거(`auth.users` AFTER INSERT·AFTER UPDATE, 3.6)도 같은 원칙 |
| 06-security.md:217 | 실행 소유자 권한에서 auth USAGE·auth.users SELECT 제거. private USAGE·sync_member_phone EXECUTE·01 열 권한만. 세션 미러·관리 표시 미러 트리거의 실행 소유자는 auth 권한 없이 OLD/NEW만 쓰고, 각 미러 표의 INSERT·DELETE 등 최소 권한만 |
| 06-security.md:218 | "Auth가 원행을 잠근 뒤 … Auth와 01을 다시 읽는다" → "Auth 거래의 행 잠금 아래 NEW가 최신이므로 U advisory 뒤 01만 새 문장으로 읽는다" |
| 06-security.md:247 | 잠금 순서에서 "필요한 Auth 원행" 제거. "Auth FK 행을 새로 쓰는 경로는 FK 행 쓰기 → U advisory → 재검사, U를 잡은 뒤 Auth FK 행을 새로 쓰지 않는다" 추가 |
| 06-security.md:248 | 회수: "Auth 원행·U·05" → "U·05" |
| 06-security.md:305 (T03) | "설치자·실행자 권한 분리" → "설치자(`postgres`)·실행 소유자 분리". 가입·번호 변경 양 순서와 **확정 상태만 변경**, 교착 0건 시험 추가. 세션 미러의 로그인·로그아웃·삭제 반영과 트리거 실패 시 동작 시험 추가 |
| 06-security.md:339 | 문장 유지, 4.2 결정으로 승인된 예외만 허용한다고 보충(⑥을 택하면 문장 개정) |
| 01-tech-stack.md:423 | 세션 확인 수단이 미러 표라고 보충. 4.2-3에서 ⑥을 택하면 "모든 요청" 문장과 근거를 개정 |
| 05-database-functions.md:75 | "Auth 원행을 잠그거나 FK로 새로 참조할 작업은 해당 행 → U → 01" → "FK 행 쓰기 → U advisory → 재검사 → 01". "U 이후 Auth FK 행을 새로 쓰지 않는다" |
| 05-database-functions.md:99 | complete_signup: "Auth 원행과 U 잠금 후" → "01 삽입(ON CONFLICT) → U advisory → 래퍼·27·04 재조회, 거절 시 롤백·기존 N 반환" |
| 05-database-functions.md:101 | 트리거 설명에 U advisory·NEW만 사용 추가 |
| 05-database-functions.md:103 | 단락 전체를 3.3의 순서 규칙, 정확성 논증, 교착이 없는 이유로 교체. 마지막 문장의 FK 안전망은 R-FK 결과에 따름 |
| 05-database-functions.md:123 | grant_admin 순서 "Auth 원행 잠금·관리자 표시 확인 → U → 27 → 05 → 04" → "관리 표시 미러 확인(3.6) → 04 삽입 → U advisory → 관리 표시 미러·01·27 재검사 → 05 잠금 → 중복 검사" |
| 03-database-design.md:179 | 의미 변경 없음. 필요하면 "Auth가 확정한 새 값(NEW)으로" 한 구절만 보충 |
| 04-table-specification.md:79·686 | "계정 단위로 27과 직렬화"는 U advisory로 충족되므로 유지. 잠금 이름 공간만 05와 맞춘다 |
| 04-table-specification.md:131~133 | R-FK가 사실이면 01·04의 FK 대상을 자체 계정 표로 바꾸는 방향 반영 |
| 08-backend.md:21 (작업 3) | "N 생성 전에는 Auth 원행과 U를 먼저 잠근다" → "01 삽입 뒤 U advisory로 재검사한다(05 3절)" |
| 08-backend.md:10 | 대조 항목에 "auth 읽기 래퍼, 세션 미러 트리거, FK 대상 표 소유자, 트리거 설치자" 추가 |
| local-setup.md:79 | 대조 항목 "Auth 조회·원행 잠금·트리거 설치 권한" → "지정 경로 래퍼의 Auth 조회, auth.users·auth.sessions 트리거 설치 권한, auth.users FK를 가질 수 있는 표 소유자, advisory 잠금 실행 권한"(원행 잠금 항목 제거) |
| local-setup.md:83 | 용도별 NOBYPASSRLS 소유자 원칙에 지정 경로 auth 읽기 래퍼 예외 명시(R-FK 대체안 1이면 계정 표 예외도) |
| local-setup.md:86 | "최소 권한 잠금 전용 소유자의 원행 잠금 경합" → "미러 표 기반 세션 판정과 로그인·로그아웃·삭제 반영, 래퍼 판정 + 가입·번호 변경·부여·정리의 advisory 순서 경합과 교착 0건, 일반 사용자 래퍼·미러 표 직접 접근 거절" |
| evidence 2026-12-17-privileges-auth.md | 기록 파일이므로 고치지 않는다. 결정 기록은 새 evidence나 결정 문서로 남긴다 |

<a id="next-steps"></a>

### 4.4 8단계 남은 작업에 미치는 영향

- **8-8 클라우드 대조**에 다음 항목을 넣는다.
  1. `postgres` 소유 SECURITY DEFINER 래퍼의 auth.users·auth.sessions·MFA 관련 표 판정(D1 확인)과 MFA·amr 원천 표 이름
  2. auth USAGE 부여 무효
  3. `postgres`의 auth.users·**auth.sessions** 트리거 설치(D2)
  4. **세션 미러**: 로그인·로그아웃·비밀번호 변경·계정 삭제·Auth 자체 세션 정리 때 트리거가 모두 실행되는지(TRUNCATE·`session_replication_role` 사용 여부 포함), 로그인 지연, 트리거 실패 시 Auth 응답, 초기 적재 절차
  5. auth.users.phone 유니크 인덱스 존재와 확정 번호 변경 시 FOR UPDATE/KEY SHARE 대기 실측(교착 0건 확인용. 정확성은 이 결과와 무관, 3.3)
  6. 최소 권한 트리거 소유자의 `pg_advisory_xact_lock` 실행 가능 여부
  7. 트리거가 advisory에서 기다릴 때 Auth 응답 지연·시간 초과. 특히 탈퇴 거래가 U를 쥔 동안의 번호 변경
  8. **R-FK**: 배포 전용 NOLOGIN 역할이 소유한 표에 auth.users FK를 만들 수 있는지(D1은 불가라고 적음). `postgres`가 만든 뒤 소유자를 바꾸는 방안의 FK 유지·재검증·런타임 검사 동작. 불가면 4.2-4의 대체안 1 시험
  9. **관리 표시 미러**(3.6): app_metadata의 실제 열 이름(`raw_app_meta_data` 추정), AFTER UPDATE의 `WHEN` 조건을 관리 표시 키로 좁혔을 때 provider 등 다른 키 변경에는 실행되지 않는지, 로그인 시 Auth가 app_metadata를 갱신하는 빈도

  ①을 차선으로 남기면 클라우드의 BYPASSRLS 역할 생성(D5의 `alter role ... with bypassrls`) 가능 여부도 넣는다.
- **8-9 첫 마이그레이션**: 역할·권한 기반 마이그레이션에 다음이 들어가야 한다.
  1. `private` 래퍼(소유자 `postgres`, `search_path=''`, PUBLIC EXECUTE 회수, 지정 경로 소유자에게만 EXECUTE)
  2. 세션 미러 표, 미러 트리거 3개(설치자 `postgres`, 실행 소유자 최소 권한), 같은 거래 안의 초기 적재, 정기 대조 작업. 관리 표시 미러 표와 `auth.users` INSERT·UPDATE 트리거(3.6)도 같은 원칙
  3. advisory 잠금 이름 공간 상수와 키 생성 규약
  4. 01·04의 FK 생성 방식(R-FK 결과에 따름, 대체안 1이면 자체 계정 표 포함)
  5. 번호 동기화 트리거 설치 절차(`postgres`가 설치, 실행 소유자가 설치자에게 EXECUTE 부여)

  4.2-1·2의 결정과 R-FK 확인 전에는 01·04와 check_actor 마이그레이션을 확정하지 않는다. 08:10의 "의존 마이그레이션 보류"와 같은 취지다.

---

## 5. 확인하지 못한 범위

1. **클라우드 실측 없음.** 개발 클라우드 프로젝트가 없어 D1의 클라우드 동작을 공식 문서로만 확인했다. 래퍼 판정, `postgres`의 auth.users 잠금(②), BYPASSRLS 역할 생성(①), auth.sessions 트리거 설치(⑤)는 클라우드에서 미확인이다.
2. **③의 FK 잠금 전제 미실측.** auth.users.phone 유니크 인덱스 유무와 번호 변경 UPDATE의 잠금 모드, FK 검사의 FOR KEY SHARE와 PK 소유자 권한 실행은 PostgreSQL 구현과 Auth 공개 스키마 기준 추정이다. 공식 문서(D10)는 UPDATE 잠금 규칙만 확인해 준다. 로컬 DB 접속 금지라 카탈로그도 보지 못했다. 이 전제는 교착 회피·대기 방향 분석에만 쓰이며, 번호 동기화 정확성은 advisory·재조회·트리거 후행 갱신으로 유지된다(3.3).
3. **advisory 잠금 함수 권한.** 최소 권한 소유자(특히 Auth 거래 안의 트리거)가 `pg_advisory_xact_lock`을 실행할 수 있는지 공식 문서로 확인하지 못했다.
4. **R-FK(새 위험).** D1의 "custom role이 소유한 표는 auth.users FK를 가질 수 없다"는 문장을 로컬 실험이 다루지 않았다. 실험 스크립트는 `postgres`로 실행되고(8-7-auth.sql:3), 시험 표 `gt87_core.members`는 `postgres`가 만들었으며 auth.users FK가 없다(8-7-auth.sql:94~97). 06:44의 "표는 배포 전용 NOLOGIN 역할 소유"와 충돌할 수 있고, 사실이면 W5·W7의 FK 안전망이 사라진다. 대체안은 3.3에 적었다.
5. **Auth 내부 거래 동작.** Auth가 번호 변경 시 어떤 UPDATE 문을 몇 번 실행하는지, 세션을 어떤 문장으로 만들고 지우는지(⑤의 트리거가 모든 경우에 실행되는지), 트리거 실패나 대기 시 Auth의 시간 초과와 오류 응답은 확인하지 않았다(06:218 롤백 시험도 미실행, evidence 4.8 말미와 같음).
6. **MFA·amr 원천 표.** `auth.mfa_factors`·`auth.mfa_amr_claims`라는 이름과 내용은 Auth 공개 스키마 기준 추정이다. JWT의 amr로 06:24 판정을 할 수 있는지는 local-setup:89에서 미정이다.
7. **Before User Created 훅의 적용 경로.** 전화 OTP 자동 생성, Admin createUser에도 실행되는지 D8 본문에 명시되지 않았다.
8. Supabase 공식 문서는 웹 가져오기 도구로 읽었다. 인용은 요지 위주이며, 문서는 이후 바뀔 수 있다(확인일 2026-12-17).

---

## 수정 이력

2026-12-17 1차 수정. 줄 번호는 1차 수정 전 원본 기준이다(저장소에는 최종본만 보존했다).

| 번호 | 지적 | 반영 |
|---|---|---|
| 결함 1 | 0절 15줄·4.1절 113줄·4.2절 121줄의 "W1 때문에 어떤 대안이든 06:47 예외가 필요하다"는 단정이 성립하지 않는다. 세션 미러와 짧은 JWT 대안 누락 | 3.1에 ⑤ 세션 미러 트리거·⑥ 짧은 JWT + 민감 동작만 검사를 정의했다. 3.5에 W1 수단 비교(위험: 로그인 지연·트리거 실패 시 로그인 차단·초기 적재·불일치·정리)를 추가했다. ⑥은 01:423·06:339로 현 설계상 기각하되 01 9장 근거가 비용이었으므로 재질문 쟁점으로 표시했다. 3.6에 MFA·amr 표가 D2 트리거 허용 목록에 없어 가입 전용 읽기 예외가 남는다는 검토를 추가하고 예외 범위를 지정 경로로 다시 정리했다. 1절 W1 행·정리 문단, 3.2 06 원칙·W1·복잡도 칸, 4절 제목·4.1·4.2(결정 1~3), 4.3, 4.4를 이에 맞게 고쳤다. **추천 변경:** ③ + 매 요청 래퍼 → ③ + ⑤ 세션 미러 + 지정 경로 한정 래퍼 |
| 결함 2 | 3.2절 85줄 "D1은 읽기만 언급"이 틀렸다 | D1 행에 잠금 문장 세 개를 인용하고 ③의 직접 근거로 표시했다. 2절 D1 설명 문단에 추가했다. 3.2 ② 로컬·클라우드 칸과 4.1 이유 2를 고쳤다 |
| 결함 3 | 미실측 전제와 R-FK가 틀릴 때의 대체 경로 없음(3.3절 91·99줄, 4.4절 164줄, 5.4절 182줄) | 3.3을 재구성해 정확성이 advisory·재조회·트리거 후행 갱신으로 FK 잠금 없이 유지되고 전제는 교착 회피·대기 방향에만 쓰인다는 논증을 넣었다. R-FK가 맞을 때 W5·W7 안전망 상실과 06:44 충돌, 대체안 1~3과 06:44 영향을 적었다. 탈퇴처럼 U advisory를 오래 쥐는 거래의 Auth 번호 변경 응답 지연 위험을 남는 위험 2로 추가했다. 3.2 W3·W4·W5·W7 칸, 4.2 결정 4·6, 4.4 항목 5·7·8, 5.2·5.4를 맞췄다 |
| 결함 4 | 0절 요약이 FK 자동 잠금을 확정 수단처럼 쓰고 R-FK를 말하지 않으며 결함 1의 단정을 담음 | 0절을 5문장으로 다시 썼다(advisory+재확인, FK 잠금은 교착 확인용, 세션 미러와 남는 예외 범위, R-FK, Spring 비유) |
| 경미 1 | 55줄 "(5.3 참고)" | "(3.3·5.4 참고)"로 고쳤다 |
| 경미 2 | 74·104줄의 06:11 일반화 | 06:11 원문 범위("오래된 JWT 안의 센터 목록" 등)로 좁히고 세션 소멸 근거는 06:268·06:339로 옮겼다(3.2 ④ 칸, 3.4) |
| 경미 3 | 74줄 06:46 인용 | 원문 "권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다"로 고치고 anon 구성원과의 관계를 취지상 긴장으로 정리했다 |
| 경미 4 | W5(28줄)에 06:260 누락 | W5 원문 근거에 06:260을 추가했다 |
| 경미 5 | 4.3에 local-setup.md:79 누락 | 4.3에 local-setup.md:79 행을 추가했다 |
| 경미 6 | 5.4 "시험 표 생성자 미확인" | 8-7-auth.sql:3(postgres 실행)과 :94~97(FK 없음)로 확인된 사실로 고쳤다 |
| 경미 7 | 81줄 "서로 기다린다" | "한쪽이 다른 쪽의 커밋·롤백을 기다릴 뿐 순환 대기는 아니다"로 고쳤다 |
| 경미 8 | D5의 alter role with bypassrls 안내를 85줄 ① 서술에 반영 | D5 행에 `alter role "role_name" with bypassrls;`와 자격 공유 금지 경고를 인용하고, 3.2 ① 로컬·클라우드 칸과 4.4에 반영했다 |

### 2차 수정

2026-12-17 2차 수정. 줄 번호는 2차 수정 전 원본 기준이다.

| 번호 | 지적 | 반영 |
|---|---|---|
| A | 오케스트레이터 결정: 관리자 부여(05:123, 06:23)는 `auth.users` app_metadata 관리 표시만 필요하고 `auth.users`는 D2 트리거 허용 표이므로 예외 경로에서 빼고 미러로 처리 | 0절 15줄, 4.1-1(167줄), 4.2-2(176줄)에서 예외 경로를 가입 상태·가입 완료(06:24 MFA·amr), 미완료 정리(06:36 MFA), 필요 시 탈퇴 amr로 한정했다. 3.6 목록(152~157줄)에서 관리자 부여를 빼고 관리 표시 미러의 트리거 대상(`auth.users` AFTER INSERT, 관리 표시 변화 `WHEN` 조건의 AFTER UPDATE)과 위험을 추가했다. 모순 방지를 위해 3.6 145줄 수단 칸, 3.2 79줄 ③ 칸, 3.3 98줄 ①, 4.3 207줄(05:123), 4.4 233줄(8-9 항목 2)을 맞췄다 |
| B | 0절에 4.2-3 재질문 쟁점이 없음 | 0절 3항 끝에 01:423의 모든 요청 세션 검사 유지 여부와 ⑥ 전환 쟁점, 보고서 권고(유지)를 한 문장 추가했다 |
| 경미 1 | 4.2-1(175줄) 트리거 실패 영향에 비밀번호 변경·찾기 누락 | "비밀번호 변경·찾기(01:417의 세션 삭제)"를 추가했다 |
| 경미 2 | 4.2-5·4.2-6에 권고안 없음 | 4.2-5: 판정 래퍼는 불리언만, 확정 번호 원값은 complete_signup 전용 별도 래퍼(근거 06:36, 3.3 ④). 4.2-6: 짧은 `lock_timeout`으로 실패·재시도(근거 Auth 행 보유 중 대기, L03, 번호 변경의 드묾) |
| 경미 3 | 미러 INSERT 누락의 닫힌 쪽 오류 누락 | 3.5 고유 위험 ⑵(134줄)에 허용 쪽 오류와 나란히 추가했다 |
| 경미 4 | 미러 판정 범위에 만료 세션 지연 삭제 누락 | 3.5 W1 보장 범위의 ⑤ 칸(131줄)에 timebox·비활동·not_after 만료 세션은 cleanup이 24~72시간 뒤 일괄 DELETE하며 원설계 직접 읽기와 같은 한계라고 추가했다 |

### 3차 수정

2026-12-17 3차 수정. 줄 번호는 3차 수정 전 원본 기준이다. 다른 내용은 바꾸지 않았다.

| 번호 | 지적 | 반영 |
|---|---|---|
| (a) | 3.3 R-FK 단락(109줄)의 "가입·부여가 래퍼 재조회 뒤"가 99·159줄(부여는 관리 표시 미러 재조회)과 어긋남 | "가입은 래퍼 재조회, 부여는 관리 표시 미러 재조회 뒤 커밋하기 전에"로 고쳤다 |
| (b) | 4.2-2(178줄) "판정값만 반환"과 4.3 06:47 행(193줄) "반환 최소"가 4.2-5(181줄)의 확정 번호 원값 래퍼와 어긋남 | 두 곳에 "확정 번호 원값은 complete_signup 전용 래퍼만 반환, 4.2-5"를 넣었다 |
| (c) | 4.3에 06:23(관리자 전용 판정의 app_metadata 확인) 행이 없고, 06:216·06:217 행(197·198줄)에 관리 표시 미러 트리거와 그 실행 소유자 권한이 없음 | 06:22 행 다음에 06:23 행(관리 표시 미러로 확인)을 추가했다. 06:216 행에 관리 표시 미러 트리거(`auth.users` AFTER INSERT·AFTER UPDATE)를, 06:217 행에 세션 미러·관리 표시 미러 실행 소유자의 권한(auth 권한 없음, OLD/NEW만, 각 미러 표 INSERT·DELETE 등 최소)을 넣었다. 줄 번호는 `git show 48a499f:docs/backend/06-security.md`로 확인했다(23·216·217줄) |
| (d) | 4.4 8-8 목록(223~230줄)에 관리 표시 미러 확인 항목이 없음 | 항목 9(실제 열 이름, 관리 표시 키 `WHEN` 조건, 로그인 시 app_metadata 갱신 빈도)를 추가했다 |

> 2026-12-20 백엔드를 Spring Boot + 관리형 PostgreSQL로 전환하기로 결정했다([결정 기록](spring-migration-decision.md)). 이 문서는 Supabase auth 스키마 제약을 전제로 한 결정이라 폐기했으며, 역사 기록으로 보존한다(맨 위 표시 참고).
