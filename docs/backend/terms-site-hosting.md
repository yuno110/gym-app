# D9 약관 공개 사이트 W 호스팅 방식 조사 보고서

> **결정 상태**
>
> - 확정일: 2026-12-17 (사용자 확정)
> - 확정 내용: 4절 추천안 **(d) 정적 호스팅 + 요청 시각에 현행 약관을 고르는 경량 함수**를 채택한다. 불변 HTML과 manifest는 정적 파일로 두고, `/terms/{kind}/current.json`만 함수가 `effective_at ≤ 요청 시각`인 `confirmed` 최신 항목을 골라 응답한다.
> - 미확정 사항:
>   - 호스팅 공급자: 관리자 웹 배포 위치와 함께 결정한다. Cloudflare Workers Static Assets는 확인한 예시다.
>   - 약관 개정 시 게시 운영 세부 절차: O1 관리자 약관 게시 기능 설계 때 확정한다(4.3·5절).
>   - 약관 문구 작성: 별도 작업이다.
> - 문서 반영: 반영 완료(2026-12-17, 브랜치 `feature/pre-migration-decisions`의 커밋 "docs: 약관 공개 사이트 W 호스팅 결정 반영"). 5절 표의 01·07·05·04·06·03·로컬 준비·08·12·14 위치를 결정대로 고쳤다. 결정 기록 시점에는 01 10절 표와 `docs/README.md` 색인만 반영했었다. 회원 앱 문서(screen-flows·startup-api-matrix)는 동작 변경이 없어 고치지 않았고, `docs/README.md` 색인(로컬 준비의 새 절)은 이번에 갱신하지 않았다. 위 미확정 사항은 그대로 미확정이다.
> - 반영 차이: 4.1 이유 4와 5절 06 행은 CI의 terms 대조에 terms 읽기 전용 역할을 두는 안을 적었으나, 06에는 직접 권한 규칙에 따라 그 역할 대신 02의 대조 열만 반환하는 전용 함수(이름 미정)를 약관 대조 작업(CI)에 주는 것으로 반영했다.

- 기준: main 커밋 `3e55c56` (`git show 3e55c56:<경로>`로 읽음. 저장소 파일은 수정하지 않음)
- 조사일: 2026-12-17
- 수정 기준: main 커밋 `c31438a`. `3e55c56` 대비 변경은 `AGENTS.md`뿐이고 docs는 같아서 줄 번호가 그대로 유효하다. 수정 내용은 맨 아래 "수정 이력"에 있다.
- 줄 번호 인용 기준: `c31438a`의 문서다. 저장소에 옮긴 시점의 main `8ab3b80`과 비교하면 인용한 문서 가운데 `docs/foundation/01-tech-stack.md`와 `docs/backend/local-setup.md`만 내용이 다르다. 01 줄 번호는 `8ab3b80` 기준으로 고쳤고(요금 단계 261~268줄, 계정과 비용 306~317줄, 10절 575·587줄), local-setup.md는 줄 번호를 인용하지 않는다.
- 이 보고서는 조사와 제안만 담는다. 결정은 맨 위 "결정 상태"를 따른다.

---

## 0. 요약

- **핵심 발견 1**: Supabase **Storage와 Edge Functions는 기본 도메인(`*.supabase.co`)에서 HTML을 `text/plain`으로 바꿔 내보낸다**(공식 문서 명시). 07이 요구하는 "text/html 원문"을 (b)·(c) 단독으로는 충족하지 못한다. Edge Functions의 HTML은 유료 플랜의 커스텀 도메인 애드온(월 $10, Pro 이상)에서만 허용되고, 공식 문서는 커스텀 도메인도 "프런트엔드 호스팅용이 아니다"라고 적는다.
- **핵심 발견 2**: 무료 플랜의 Storage CDN은 Basic CDN이다. 덮어쓴 파일의 CDN 자동 무효화(Smart CDN)와 수동 퍼지는 **Pro 이상**에서만 된다. 공개 버킷의 `current.json`을 덮어쓰는 방식은 무료 플랜에서 갱신이 늦게 반영될 수 있다.
- **핵심 발견 3**: 시행일이 미래인 버전을 미리 올려 두는 경우, `current.json`을 게시 때 정적으로 만들면 시행 시각에 다시 배포해야 한다. 그 사이에 DB의 `core.check_terms`(요청 시각 t 기준)와 W가 다른 버전을 현행으로 보는 구간이 생긴다. 앱은 TERMS_CHANGED → W 재조회 → 같은 옛 버전 → TERMS_CHANGED를 반복하며 가입·신청이 막힌다.
- **추천: (d) 정적 호스팅 + 요청 시각에 현행을 고르는 경량 함수.** 불변 HTML과 버전 목록(manifest)은 정적 파일로 두고, `/terms/{kind}/current.json`만 같은 호스트의 작은 함수가 manifest에서 `effective_at ≤ 지금`인 최신 건을 골라 응답한다. 원본은 저장소의 약관 폴더 하나로 두고, 여기서 O1 `publish_terms` 입력과 정적 사이트를 함께 만든다. 근거와 반영할 곳은 4·5절에 있다.
- **게시 순서는 선택지 A "W 먼저"와 확정 표시를 추천한다.** manifest 항목마다 DB 등록 확인 여부 `confirmed`를 두고, W 선택 함수는 `confirmed: true` 항목만 현행 후보로 삼는다. 순서는 (1) W에 미확정 항목과 HTML 배포 → (2) O1 `publish_terms`로 DB 행 생성 → (3) 두 쪽 대조 → (4) W에 `confirmed: true` 배포다. DB 생성이 실패하면 아무 조치가 없어도 W와 DB가 함께 옛 버전을 유지한다(자동 차단). 남는 위험은 DB 생성 뒤 (4) 확정 배포가 t까지 실패하는 경우로, t 이후 재시도가 성공할 때까지 W와 DB의 현행이 어긋난다. DB 행이 있는 미확정 항목에는 확정 표시 변경만 t 이후에도 허용해 재시도로 복구한다(4.3).

---

## 1. 문서에서 뽑은 W 요구사항

| ID | 요구사항 | 출처 (3e55c56) |
|---|---|---|
| R1 | **엔드포인트 두 개**: GET `/terms/{kind}/current.json`, GET `/terms/{kind}/{term_id}.html`. `kind` ∈ {service, privacy, center_share} | 07 21줄(전송 규칙 W 행), 106줄, 98줄 |
| R2 | **현행 판정**: 해당 종류 중 `effective_at ≤ 서버 현재 시각`인 최신 한 건. 시각 기준은 W 서버 | 07 106줄 |
| R3 | **current.json 형식**: `application/json` `{kind, version, effective_at, term_id, document_url}` | 07 106줄 |
| R4 | **불변 원문**: `document_url`은 **같은 사이트**의 `/terms/{kind}/{term_id}.html`에 해당하는 **변경되지 않는 HTTPS 주소** | 07 106줄, 04 92줄("변경되지 않는 공개 원문 주소") |
| R5 | **원문 형식**: `text/html`, head에 `kind`·`version`·`effective_at`·`term_id`를 같은 이름의 `<meta name content>`로 싣는다 | 07 106줄 |
| R6 | **앱 검증**: 요청 종류·주소·네 값 일치 확인. 누락·불일치·전송 실패면 동의를 막고 현행본부터 다시 읽는다. 두 원문 버전이 다르면 동의 중단(T01) | 07 106줄·478줄, startup-api-matrix 48줄, screen-flows 94줄·154줄 |
| R7 | **DB와 같은 판정**: 서버 `core.check_terms`가 t 기준 `effective_at ≤ t` 최신과 대조해 낡은 버전은 TERMS_CHANGED. W와 DB의 현행 판정이 일치해야 재동의 반복이 끝난다 | 05 105줄, 07 77줄·101줄(03 complete_signup의 TERMS_CHANGED)·174줄(06 request_join의 TERMS_CHANGED)·106줄("서버는 t 기준으로 현행 여부를 재판정"), 06 83줄 |
| R8 | **term_id = DB `terms.id`**: O1 `publish_terms(id:u, …)`가 id를 입력으로 받고 "W의 term_id=id로 버전 원문과 현행 메타데이터 게시" | 07 346줄, 05 121줄·105줄 |
| R9 | **공개 범위**: W는 공개 웹이다. Supabase 키와 인증을 보내지 않는다. `terms` 테이블과 DB 원문 조회는 공개하지 않는다 ("공개 DB 조회는 추가하지 않는다") | 07 21줄·23줄, 06 24줄, 05 105줄 |
| R10 | **쓰기 권한**: 게시는 약관 운영 담당(O1) 전용. 센터 관리자에게 편집 권한 없음. 담당 묶음별 역할 분리 | 07 346줄, 06 226줄, 04 98줄, 12-admin-web 9줄("약관 게시와 앱 버전 관리는 O1·O4로 분리") |
| R11 | **추가 전용·보존**: 원문 변경은 새 행·새 버전으로만. 동의가 참조하는 기존 원문 유지. `(kind, version)`, `(kind, effective_at)` 고유. `is_required`는 항상 true | 03 169줄, 04 86~98줄, 05 105줄·121줄, 06 117줄 |
| R12 | **미래 시행 버전**: `effective_at`은 "운영자가 지정한 적용 시각"이라 미래 값을 허용한다. 시각이 되면 현행이 자동으로 바뀌어야 한다(R2 판정이 요청 시각 기준이므로) | 04 93줄, 07 106줄 |
| R13 | **캐시**: 문서에 W 전용 규칙은 없다. 07 27·29줄의 일반 원칙(잘림·파싱 실패는 성공으로 캐시하지 않음, 동의 원문은 로그 제외)만 있다. R2·R6을 지키려면 current.json은 오래 캐시하면 안 되고 불변 HTML은 오래 캐시해도 된다(추론) | 07 27·29줄 |
| R14 | **사용처**: 가입 1 약관 보기(AUTH-05), 센터 제공 동의 시트(CTR-05, 매 신청), 앱 정보의 약관 원문(SET-13·14). 앱 시작 화면 대조표 33·60줄 | screen-flows 17·23·35·94·154·223줄, startup-api-matrix 33·48·60·65줄 |
| R15 | **동의 기록 연결**: 앱이 표시한 원문의 term_id를 03 `complete_signup(…, [service_id, privacy_id], R)`, 06 `request_join(C, center_share_id, R)`로 보낸다. `term_acceptances`·`center_consents`가 `term_id`로 `terms`를 참조한다 | 05 99·105줄, 03 81·82·170·189줄, 04 110~113·191줄 |
| R16 | **로그 마스킹**: 동의 원문은 로그·추적에서 제외 | 07 29줄, 06 291줄 |
| R17 | **8단계 작업 2 시험 준비**: "O1과 웹 W로 … 현행 약관 세 종류를 준비"하고 8단계 후반에 "W 버전 불일치"를 재현한다. 로컬에서 W가 떠 있어야 한다 | 08 20·38줄 |
| R18 | **출시**: 스토어 제출 전 "약관과 처리방침 URL"을 직접 확인. 브라우저에서 열리는 공개 HTML이 필요하다(추론) | 14-release 11줄, 02 276줄(SET-14) |
| R19 | **현재 문서의 공백**: 01 1절 구성도(12~24줄)와 저장소 구조(34~47줄)에 W가 없다. 01 10절에 "관리자 웹 배포 위치 미정"(587줄)과 "계정 삭제 요청 웹 페이지 미정"(575줄)이 있다. 01 6절은 Storage를 "파일 업로드" 용도로만 적는다(194줄) | 01 |

**문서 간 불일치(참고)**: 04 99줄의 예시 `document_url = https://example.org/terms/v1`은 07 106줄의 형식 `/terms/{kind}/{term_id}.html`과 다르다. 채택안을 반영할 때 함께 고치는 것이 좋다.

---

## 2. 방식별 비교

### 2.1 방식 정의

- **(a) 정적 호스팅 + 게시 때 current.json 생성**: 관리자 웹과 같은(또는 같은 종류의) 정적 호스팅에 `terms/{kind}/{id}.html`과 `terms/{kind}/current.json`을 빌드해 올린다. 현행 선택은 **빌드 시각** 기준이다.
- **(b) Supabase Storage 공개 버킷**: `terms` 공개 버킷에 HTML과 `current.json`을 올린다. 주소는 `https://<ref>.supabase.co/storage/v1/object/public/<bucket>/terms/...`.
- **(c) Supabase Edge Function이 DB terms를 읽어 응답**: `verify_jwt=false`인 공개 함수 `terms`가 `/functions/v1/terms/{kind}/current.json`과 `.../{id}.html`을 처리한다. 원문 HTML은 DB나 함수 번들 또는 Storage에서 읽는다.
- **(d) 추가안, 정적 호스팅 + 요청 시각 선택 함수**: 불변 HTML과 전체 버전 목록 `terms/manifest.json`은 정적 파일로 둔다. `/terms/*/current.json` 경로만 같은 호스트의 경량 함수(예: Cloudflare Workers Static Assets의 `run_worker_first`)가 받아 manifest에서 `effective_at ≤ now` 최신을 계산한다. DB에 접속하지 않고 비밀도 없다. manifest와 DB `terms`는 저장소의 같은 원본에서 만든다.

### 2.2 비교표

| 항목 | (a) 정적 + 게시 때 생성 | (b) Storage 공개 버킷 | (c) Edge Function + DB | (d) 정적 + 요청 시각 선택 함수 (추천) |
|---|---|---|---|---|
| R1 경로 형태 | ✅ 그대로 | △ `/storage/v1/object/public/<bucket>/` 접두 아래에 둠 | △ `/functions/v1/terms/` 접두 아래에서 라우팅 | ✅ 그대로 |
| R2·R12 시행 시각 자동 전환 | ❌ 빌드 시각 기준. 시행 시각에 재배포가 필요하다(예약 CI). GitHub Actions `schedule`은 최소 5분 간격이고 부하 시 지연·누락될 수 있으며, 60일 활동이 없으면 비활성화된다 | ❌ 덮어쓰기 작업이 필요하다(pg_cron→Edge→업로드). 무료 플랜은 CDN 무효화·퍼지가 없어 TTL만큼 늦다 | ✅ 요청마다 DB에서 `effective_at ≤ now()`. `check_terms`와 같은 데이터·규칙 | ✅ 요청마다 manifest에서 계산. 미래 버전을 미리 올려 두면 시각에 맞춰 자동 전환 |
| R3 JSON | ✅ | ✅ (`application/json` 업로드) | ✅ | ✅ |
| R4·R5 불변 text/html 원문 | ✅ | ❌ 공식: "For security, HTML files are returned as plain text" | ❌ 기본 도메인에서 text/html은 text/plain으로 바뀐다. 커스텀 도메인(유료)에서만 허용되고 그것도 "프런트엔드 호스팅용 아님" | ✅ |
| R7 DB 판정과 일치 | △ 재배포 전까지 어긋남 → TERMS_CHANGED 반복 | △ 덮어쓰기와 캐시 지연만큼 어긋남 | ✅ 같은 테이블 | ✅ **게시 규칙 준수 전제**. 같은 원본의 같은 시각 값을 쓰고, 선택 함수는 DB 등록을 확인한 확정 항목만 현행으로 본다. W 배포 실패나 DB 행 미생성은 확정이 안 되므로 두 쪽 모두 옛 버전을 유지한다(자동 차단). 남는 불일치: ① 두 서버의 시계 차이(수 초). ② DB 행 생성 뒤 확정 배포가 t까지 실패하면 t부터 재시도 성공까지 DB는 새 버전, W는 옛 버전이라 해당 종류의 가입·신청이 TERMS_CHANGED로 막힌다. 확정 표시 변경은 t 이후에도 허용해 재시도로 해소하고, 마감 감시 알림과 앱 재조회 제한으로 피해를 줄인다. ③ DB 행 값이 W로 맞출 수 없게 잘못 만들어지면 정정 항목 시행까지 같은 차단이 생긴다(4.3) |
| R9 공개 범위 | ✅ DB와 무관 | ✅ 공개 버킷. 버킷 전체 목록 노출 정책에 주의 | △ terms를 직접 공개하진 않지만 공개 함수가 DB 접속 자격을 가진다. 전용 읽기 역할 필요 | ✅ DB와 무관, 비밀 없음 |
| R10 쓰기 권한 통제 | ✅ Git 리뷰 + 배포 토큰을 O1 담당만 보유 | △ `storage.objects` RLS(INSERT만, UPDATE·DELETE 없음)로 불변 보장 가능. 하지만 current.json 덮어쓰기에 UPDATE 권한이 필요해 불변성과 충돌. 예약 전환에 secret key를 쓰면 01 "secret key는 S5 삭제 전용 환경에만"과 충돌 | ✅ O1 `publish_terms`가 유일한 쓰기 경로. 함수는 읽기 전용 역할 | ✅ (a)와 같음. 함수에 비밀이 없다 |
| R11 보존 | ✅ 파일을 지우지 않는 규칙 + Git 이력 | ✅ RLS로 삭제 금지 가능 | ✅ DB 추가 전용 | ✅ manifest는 추가 전용이다. 배포 전 해시 대조(4.2)가 확정 항목과 HTML의 수정, 모든 삭제를 찾아 배포를 막는다. 미확정 항목에는 철회·확정 표시만 허용한다(4.2·4.3). Git 이력은 보조 증거로만 쓴다 |
| R13 캐시 | current.json 캐시 헤더는 호스트 설정에 달림 | 업로드 시 `cacheControl`(기본 약 1시간). 무료 플랜은 덮어써도 CDN이 즉시 갱신되지 않음 | 함수가 헤더를 직접 정함(`no-store`) | 함수가 current.json에 `no-store`, HTML은 정적 파일에 `immutable` 장기 캐시 |
| R18 스토어용 처리방침 URL | ✅ 브라우저에서 렌더링 | ❌ plain text로 보임 | ❌ plain text로 보임 | ✅ |
| 로컬 재현(`supabase start`) | ✅ Supabase와 무관. 생성 스크립트 + 아무 정적 서버(PC IP로 폰 접속) | ✅ 로컬 스택에 Storage 포함(54321). 로컬의 HTML→text/plain 동작은 미확인 | ✅ `supabase start`가 모든 함수를 `localhost:54321/functions/v1/<이름>`으로 서빙, `functions serve`로 핫 리로드. 로컬 HTML 변환 여부는 미확인 | ✅ Supabase와 무관. 공급자 로컬 런타임(예: `wrangler dev`, 미확인) 또는 같은 선택 로직의 작은 Node 서버 |
| 미래 전환 시험 | 재배포를 흉내 내야 함 | 덮어쓰기 작업 필요 | 시각을 바꾼 시드로 즉시 | manifest에 미래 시각 건을 넣고 시계를 주입해 즉시 |
| 비용(무료 기준) | 정적 호스팅 무료 등급이면 0원 | Storage 1GB·egress 5GB+캐시 5GB 안에서 0원 | 호출 월 500,000건 안에서 0원. HTML이 필요하면 Pro $25 + 커스텀 도메인 $10/월 | 예: Cloudflare Workers 무료 = 함수 요청 하루 100,000건, 정적 자산 요청은 무료·무제한 (주1) |
| 운영 부담 | 미래 시행마다 예약 배포를 관리하고 실패를 감시 | 버킷 정책·캐시·예약 작업과 secret key 관리 | 함수 배포·DB 역할 관리. **무료 프로젝트는 1주 미사용 시 일시정지 → W도 멈춤**(베타 기간) | 함수 수십 줄, 배포는 정적 사이트와 같이. 공급자 계정 하나 추가 |
| Spring Boot 전환 시 이식성 | ✅ 백엔드와 독립 | △ Supabase Storage 주소에 묶임(S3 호환이지만 URL이 바뀜 → document_url 불변 요구와 충돌) | △ Spring 컨트롤러로 옮기기는 쉽지만 W 주소가 `supabase.co/functions/v1`이면 주소가 바뀜 → 기존 document_url 불변 깨짐 | ✅ 백엔드와 독립. 호스트를 바꿔도 같은 도메인이면 URL 유지 |
| 보안(그 밖) | 호스트 계정·배포 토큰 보호 | 공개 버킷에 임의 HTML/SVG가 올라가지 않게 `allowed_mime_types` 제한 필요 | 공개 함수라 남용 호출이 쿼터를 소모. DB 접속 자격 보호 | 공개 함수지만 DB·비밀이 없어 피해 범위가 작다. 쿼터 초과 시 current.json 오류 → 앱은 동의 중단(R6)으로 안전하게 실패 |
| 종합 | 조건부. 미래 시행을 금지하거나 예약 배포를 견딜 수 있으면 가능 | **부적합**. HTML 요건과 무료 CDN 갱신 문제 | **단독으로는 부적합**. JSON만 맡기기엔 좋지만 HTML·같은 사이트 요건 때문에 프록시가 추가로 필요 | **적합** |

> 주1 (d 비용): Cloudflare 공식 요금 문서의 Workers 표 각주에는 "requests served from the Worker's cache are billed at the same per-request rate as requests that invoke the Worker"라고 적혀 있다. CPU 시간은 캐시 미스·우회 때만 과금된다. 따라서 Workers Caching을 켜도 current.json 요청 수는 줄지 않고, 캐시 응답도 요청 요금과 무료 플랜의 하루 요청 한도에 들어간다. 이 설계는 current.json을 `no-store`로 두므로 캐시를 쓰지 않는다. 같은 공급자의 Static Assets 요금 문서는 무료 플랜에서 `run_worker_first` 경로가 한도를 넘으면 정적 서빙으로 넘어가지 않고 429를 준다고 적는다. 이때 앱은 R6에 따라 동의를 막는다. (https://developers.cloudflare.com/workers/platform/pricing/ , https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ , 확인 2026-12-17)

> 변형 (c′) "정적 호스팅이 HTML을 서빙하고 `/terms/*/current.json`만 Supabase Edge로 리라이트(프록시)"도 가능하다. DB가 단일 진실 원천이 되는 장점이 있지만, 호스트의 외부 리라이트 기능에 의존하고 무료 프로젝트 일시정지·Edge 장애가 W 장애로 이어진다. 홉이 두 개라 (d)보다 복잡하다. 이 변형의 리라이트 기능은 공급자별로 확인하지 않았다.

---

## 3. 외부 근거 (확인일 모두 2026-12-17)

Supabase 공식 문서는 각 페이지의 `.md` 판으로 읽었다.

| 근거 | URL | 확인한 내용 |
|---|---|---|
| Edge Functions 제한 | https://supabase.com/docs/guides/functions/limits | "Serving of HTML content is only supported with custom domains (Otherwise GET requests that return text/html will be rewritten to text/plain)" |
| Edge Functions 라우팅 | https://supabase.com/docs/guides/functions/http-methods | 한 함수에서 경로별 라우팅 가능(URLPattern 예). "HTML content is not supported … designed for APIs and data processing, not serving web pages" |
| Storage 빠른 시작 | https://supabase.com/docs/guides/storage/quickstart | "For security, HTML files are returned as plain text." |
| 커스텀 도메인 | https://supabase.com/docs/guides/platform/custom-domains (페이지 갱신일 2026-11-25) | 유료 플랜의 유료 애드온. "A custom domain isn't intended for hosting frontend apps, including through Edge Functions." 프로젝트당 하나 |
| 커스텀 도메인 요금 | https://supabase.com/docs/guides/platform/manage-your-usage/custom-domains | $0.0137/시간(월 $10), Spend Cap 대상 아님 |
| Storage CDN | https://supabase.com/docs/guides/storage/cdn/fundamentals | 공개 버킷은 권한 검사 없이 CDN 캐시 적중률이 높다. 오래 요청이 없으면 노드에서 밀려날 수 있다 |
| Smart CDN | https://supabase.com/docs/guides/storage/cdn/smart-cdn | 변경 시 자동 무효화(최대 60초)는 Pro 이상. 자주 바뀌는 파일은 다른 경로에 올리라고 권장. 브라우저 TTL은 `cacheControl`(기본 약 1시간) |
| CDN 퍼지 | https://supabase.com/docs/guides/storage/cdn/purge-cdn-cache | 퍼지는 Pro 이상이고 secret key가 필요하다 |
| 공개 버킷 URL | https://supabase.com/docs/guides/storage/serving/downloads | `https://[project_id].supabase.co/storage/v1/object/public/[bucket]/[asset-name]` |
| Storage 접근 제어 | https://supabase.com/docs/guides/storage/security/access-control | 공개 버킷 다운로드는 정책 없이 누구에게나. 쓰기는 `storage.objects` RLS. 버킷 전체 select 정책은 목록 노출 |
| 표준 업로드 | https://supabase.com/docs/guides/storage/uploads/standard-uploads | 같은 경로 덮어쓰기는 `upsert`(x-upsert)와 SELECT·UPDATE 정책이 필요. INSERT만 있으면 덮어쓰기 거부 → 불변 보장에 활용 가능 |
| 버킷 기본 | https://supabase.com/docs/guides/storage/buckets/fundamentals | 업로드 크기·허용 콘텐츠 유형을 버킷별로 제한 |
| Edge 함수 설정 | https://supabase.com/docs/guides/functions/function-configuration | `config.toml`의 `[functions.<이름>] verify_jwt = false` |
| Edge 인증 | https://supabase.com/docs/guides/functions/auth | 기본 `verify_jwt = true`. 진짜 공개 함수는 `auth: 'none'` + `verify_jwt = false`면 익명 호출 가능 |
| Edge 로컬 개발 | https://supabase.com/docs/guides/functions/development-environment | `supabase start`가 DB·Auth·Storage·Edge 런타임을 띄우고 `http://localhost:54321/functions/v1/<이름>`으로 서빙. `functions serve`는 핫 리로드 |
| 로컬 개발 | https://supabase.com/docs/guides/local-development | 로컬 스택에 Postgres·Auth·Storage 포함. 기본 포트로는 PC당 하나 |
| Edge 요금 | https://supabase.com/docs/guides/functions/pricing | Free 500,000건/월, Pro 2백만 포함 후 $2/백만 |
| 요금·쿼터 | https://supabase.com/docs/guides/platform/billing-on-supabase , https://supabase.com/pricing | Free: egress 5GB + 캐시 egress 5GB, Storage 1GB, Edge 500,000, Basic CDN, 1주 미사용 시 일시정지, 활성 프로젝트 2개 |
| Cloudflare Workers 요금 | https://developers.cloudflare.com/workers/platform/pricing/ | Free: 요청 100,000/일, 호출당 CPU 10ms. "Requests to static assets are free and unlimited." Workers Caching의 캐시 응답도 Worker 호출과 같은 요청 요금 대상이고 CPU만 빠진다(주1) |
| Cloudflare Static Assets 과금 | https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ | 무료 플랜에서 `run_worker_first` 경로는 항상 Worker를 호출하고, 한도를 넘으면 정적 서빙으로 넘어가지 않고 429를 준다 |
| Cloudflare Static Assets | https://developers.cloudflare.com/workers/static-assets/ | 일치하는 정적 파일은 Worker 없이 서빙. `run_worker_first`로 특정 경로만 Worker가 먼저 처리 |
| Cloudflare Pages 제한 | https://developers.cloudflare.com/pages/platform/limits/ | Free 사이트당 파일 20,000개 |
| GitHub Actions schedule | https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows | 최소 5분 간격, 부하 시 지연·누락 가능, 공개 저장소는 60일 활동이 없으면 자동 비활성화 |

참고(비공식, 보조 근거로만 씀): Supabase GitHub Discussion #2557(2021, 스태프가 Storage HTML을 plain text로 바꾸는 이유 설명), #39110(2025, Storage의 index.html이 text/plain으로 서빙된다는 보고).

---

## 4. 추천안: (d) 정적 호스팅 + 요청 시각 선택 함수

### 4.1 이유

1. **R4·R5·R18 충족**: 불변 `text/html` 원문과 스토어용 처리방침 URL을 무료로 그대로 서빙할 수 있다. (b)·(c)는 공식 문서상 기본 도메인에서 HTML을 plain text로 바꾼다.
2. **R2·R7·R12 충족**: 현행은 요청 시각에 정해진다. 미래 시행 버전을 미리 올려 두면 시각에 맞춰 자동 전환되고, 예약 배포나 덮어쓰기, 캐시 무효화가 필요 없다. DB `check_terms`와 같은 `effective_at` 값을 쓴다. 선택 함수는 DB 등록을 확인한 확정 항목만 현행 후보로 삼으므로, DB 행 생성이 실패하면 W와 DB가 함께 옛 버전을 유지한다(자동 차단, 4.3). **남는 위험**: DB 행 생성 뒤 확정 배포가 t까지 실패하면 t부터 재시도 성공까지 DB는 새 버전, W는 옛 버전이라 해당 종류의 가입·신청이 TERMS_CHANGED로 막힌다. 확정 표시 변경은 DB 행이 있는 미확정 항목에 t 이후에도 허용하는 유일한 변경이라 재시도로 해소하고, 마감 감시 알림과 앱의 재조회 횟수·간격 제한으로 피해를 줄인다. DB 행 값이 W로 맞출 수 없게 잘못 만들어지는 경우도 정정 항목 시행까지 같은 차단이 생긴다. 이 밖에는 두 서버의 시계 차이(수 초)만 남는다.
3. **R8과 잘 맞음**: O1이 `id`를 입력으로 받는 설계라 저장소의 약관 원본에서 UUID를 먼저 정하고, 그 값으로 DB와 W를 함께 만들 수 있다.
4. **R9·R10·보안**: W에 DB 접속이나 비밀이 없다. 쓰기는 Git 리뷰와 배포 권한(O1 담당)으로 통제한다. 다만 4.2의 W·DB 대조와 4.3의 마감 점검은 CI가 DB `terms`를 읽어야 한다. **terms 읽기 전용 역할을 따로 두고 그 자격만 CI에 준다는 전제에서** 01의 secret key 최소화 원칙과 충돌하지 않는다(5절 06 행).
5. **로컬·시험**: `supabase start`와 독립적으로 뜨고, 선택 함수에 시각을 주입하면 08 작업 2와 8단계 후반의 "W 버전 불일치"와 미래 전환을 바로 재현할 수 있다.
6. **이식성**: Supabase 주소에 묶이지 않으므로 Spring Boot로 바꾸거나 Supabase 프로젝트를 옮겨도 W 주소(=동의 기록이 가리키는 document_url)가 유지된다. 무료 Supabase 프로젝트가 일시정지돼도 약관 열람은 유지된다.
7. **겹치는 미결 항목 해소**: 01 10절의 "관리자 웹 배포 위치"(정적 파일 배포)와 "계정 삭제 요청 웹 페이지"(공개 웹)를 같은 정적 호스팅 계정에서 다룰 수 있다. 다만 W는 공개, 관리자 웹은 로그인 전용이므로 **사이트(도메인 또는 하위 도메인)는 분리**하는 것을 권한다.

공급자는 예시로 Cloudflare Workers Static Assets를 확인했다(정적 무료·무제한, 함수 하루 100,000건). 같은 구조(정적 + 경로별 함수)를 제공하는 다른 호스트로 바꿔도 설계는 같다. 공급자는 관리자 웹 배포 위치와 함께 정하기를 제안한다.

### 4.2 제안 구조 (구현 설계 초안, 확정 아님)

```
gym-app/
└─ terms-site/                 약관 공개 사이트 W
   ├─ content/{kind}/{id}.html 원문 원본(meta 4개 포함). 삭제 금지, 수정 금지(미확정은 철회·확정만, 4.2 해시 대조)
   ├─ manifest.json            [{id, kind, version, effective_at, confirmed, withdrawn_at?}] 추가 전용
   ├─ scripts/                 manifest → (1) 정적 출력 (2) O1 publish_terms 입력/시드 SQL 생성 (3) 배포 전 해시 대조 (4) W·DB 일치 검사
   └─ worker/                  /terms/*/current.json 만 처리하는 선택 함수(시각 주입 가능, confirmed: true이고 철회되지 않은 항목만 후보)
```

- **배포 전 해시 대조(scripts (3))**: 배포 직전에 **직전 배포 산출물**(저장소에 남긴 배포 기록 또는 호스트 API로 받은 배포본)의 `manifest.json`과 각 HTML의 sha256을 새 빌드와 비교한다. 공개 주소로 받은 CDN 캐시본은 기준으로 쓰지 않는다. 아래 규칙을 어기면 배포를 중단하고 O1 담당에게 알린다.
  - manifest 항목과 HTML 파일은 삭제할 수 없다.
  - **확정 항목**(직전 배포본에서 `confirmed: true`)은 HTML과 manifest 필드가 모두 그대로여야 한다. `confirmed`를 false로 되돌리거나 철회할 수도 없다.
  - **미확정 항목**은 두 가지 변경만 허용한다. (i) 철회(`withdrawn_at` 추가): 그 id의 DB 행이 없을 때. (ii) 확정(`confirmed` false → true): 그 id의 DB 행이 있고 DB 행·manifest·HTML meta가 같을 때. 확정은 t 이후에도 허용한다. 조건은 scripts (4)가 DB를 읽어 확인한다. 철회된 항목은 더 바꿀 수 없다.
  - 새 항목은 `confirmed: false`로만 추가한다.

- `current.json`: `Cache-Control: no-store`(또는 매우 짧게). 해당 종류에 현행 건이 없으면 404/503 → 앱은 R6에 따라 동의를 막는다.
- `manifest.json`: 철회·확정 때마다 바뀌므로 `Cache-Control: no-store`. 선택 함수는 공개 CDN을 거치지 않고 같은 배포본의 manifest를 읽는다(함수 번들에 넣거나 정적 자산 바인딩으로 읽음. 공급자 동작은 구현 때 확인).
- HTML: `Cache-Control: public, max-age=31536000, immutable`, `Content-Type: text/html; charset=utf-8`.
- `document_url = {W_BASE}/terms/{kind}/{id}.html`. `W_BASE`는 앱 환경 변수(예: `EXPO_PUBLIC_TERMS_BASE_URL`)로 두고, 로컬에서는 PC 내부 IP를 쓴다.

### 4.3 게시 순서와 실패 처리 (채택 시 결정 필요)

W와 DB 중 한쪽만 먼저 현행이 되면 TERMS_CHANGED가 반복된다. DB `terms`는 **추가형**이라 게시한 행을 고치거나 지울 수 없다. 04 86·96줄은 추가형과 U(kind, effective_at)를, 04 25줄은 "추가형은 수정하지 않는다"를, 06 83·117줄은 "운영 RI 새 버전만", "약관과 가입 동의는 추가만"을, 05 105줄은 "약관 URL·버전 교체는 새 행으로만"을 적는다. 그래서 순서를 정할 때는 각 단계가 실패했을 때 무엇을 되돌릴 수 있는지를 함께 봐야 한다. 아래에서 t는 새 버전의 `effective_at`이다. 이 절은 W 호스팅 결정에 필요한 수준의 운영 규칙 초안이다. 여유·마감 간격 수치, 알림 채널, 담당자 같은 세부 절차는 O1 관리자 약관 게시 기능 설계 때 확정한다(5절).

**공통 규칙**

1. **시행 여유**: 새 버전의 t는 **게시 작업 시각 + 여유(예: 1시간 이상)**로 하고 즉시 시행은 금지한다. 예외는 아래 두 가지뿐이며 scripts가 기계적으로 판정한다.
   - (가) **최초 게시**: 해당 kind의 manifest 항목(철회 포함)이 0건이고 DB `terms`의 해당 kind 행이 0건일 때만. scripts가 두 쪽을 조회해 판정한다. 이때 t를 게시 시각이나 과거로 둘 수 있고, 게시 순서(확정 표시 포함)는 그대로 따른다.
   - (나) **로컬·시험**: 배포 대상 설정값(W 배포 호스트, `publish_terms`를 부를 DB 프로젝트)이 운영 W 호스트와 운영 DB 프로젝트가 아닐 때만. 사람이 붙이는 환경 표시가 아니라 배포 대상 설정값으로 판정하며, 한쪽이라도 운영이면 예외가 아니다. 08 작업 2의 시험 준비(20줄)와 8단계 후반의 "W 버전 불일치" 재현(38줄)이 여기에 해당한다. 미래 전환은 W 선택 함수에 시각을 주입하고 DB 시드의 `effective_at`을 시험 실행 시각 기준으로 계산해 재현한다.
2. **게시 마감과 감시**: 게시 마감은 t − 여유(예: t − 30분)다. 게시 스크립트는 단계별 완료 시각을 남긴다. 마감 시각에 예약 점검이 W·DB 대조를 다시 실행하고, 통과하지 못했으면 O1 담당과 운영 담당에게 알린다. GitHub Actions `schedule`은 지연·누락될 수 있으므로(3절) 마감에는 그 지연보다 긴 여유를 둔다. 마감 전에 점검 결과가 오지 않으면 실패로 본다.
3. **시계 차이**: 시행 시각 직후 두 서버의 시계 차이로 생기는 짧은 불일치는 앱의 재조회로 해소한다. 앱의 TERMS_CHANGED 재조회에는 횟수·간격 제한을 둔다(무한 반복 방지). 제한에 걸리면 동의를 중단하고 다시 시도하도록 안내한다.
4. **사전 고지**: 사전 고지 기간(법정 공지 기간 등)은 이 조사 범위 밖이다. 미래 시행 건을 미리 게시할 수 있으므로 공지와 독립적으로 운영할 수 있다.

**선택지 A "W 먼저" (추천)**

1. 저장소에 원문 HTML과 `confirmed: false` manifest 항목을 추가하고 리뷰한다.
2. W를 배포한다(미확정). 선택 함수는 확정 항목만 후보로 삼으므로 이 항목은 t 이후에도 current.json에 나오지 않는다.
3. 1차 대조: 배포된 manifest와 HTML meta가 저장소 원본과 같은지 확인한다.
4. O1 `publish_terms`로 DB 행을 만든다. 입력은 scripts가 같은 manifest에서 만들고, 호출 전에 입력 미리보기를 manifest와 대조한다.
5. 최종 대조: DB 행의 (id, kind, version, document_url, effective_at), W manifest 항목, HTML meta가 모두 같은지 확인한다.
6. 확정: `confirmed: true`로 바꿔 W를 배포하고 배포본을 확인한다. 마감(t − 여유)까지 끝낸다.

A의 실패 처리:

- **2·3·4 실패(W 배포·대조 실패, DB 생성 실패·거절, 예: U(kind, effective_at) 충돌)**: 항목이 미확정이므로 아무 조치가 없어도 W와 DB가 함께 옛 버전을 유지한다(자동 차단). 마감 전이면 다시 시도한다. 내용을 바꿔야 하거나 마감을 넘기면 재게시는 **원 항목 철회 + 새 id·새 t**로만 한다(새 t에도 규칙 1 적용).
- **5 불일치(DB 행 값이 W와 다름)**: 확정하지 않는다. DB 행은 되돌릴 수 없으므로 W 원 항목은 미확정으로 두고, 새 id·새 t(그 DB 행의 t보다 뒤, 규칙 1 적용)의 정정 항목을 같은 순서로 게시한다. 그 DB 행이 DB에서 현행인 구간(그 행의 t부터 정정 항목의 t까지)은 W가 옛 버전을 내보내므로 해당 종류의 가입·신청이 TERMS_CHANGED로 막힌다. 4단계의 입력 자동 생성과 미리보기 대조로 이 경우를 줄인다.
- **6 실패(확정 배포 실패)**: DB 행은 이미 있으므로 t가 지나면 DB는 새 버전, W는 옛 버전이 된다. 확정 표시 변경은 DB 행이 있는 미확정 항목에 t 이후에도 허용하는 유일한 변경이므로 재시도로 해소한다. 불일치 구간은 재시도 성공까지이며, 마감 감시 알림(규칙 2)과 앱의 TERMS_CHANGED 재조회 횟수·간격 제한(규칙 3)으로 피해를 줄인다.

**미확정 항목의 철회와 근거 (A안)**

- 철회는 미확정 항목 중 그 id의 DB 행이 없는 것에 한해 t 전후와 관계없이 허용한다. manifest 항목을 지우지 않고 `withdrawn_at`만 추가하며 HTML 파일도 지우지 않는다. 철회한 id는 재사용하지 않는다.
- **근거**: 미확정 항목은 t 이후에도 동의 기록이 가리킬 수 없다.
  - 앱은 그 항목을 받지 않는다. 선택 함수는 확정 항목만 현행으로 내보내고(4.2), 앱은 current.json에서 시작해 원문을 연다(07 106줄).
  - DB 행이 없으므로 서버도 그 id로 동의를 만들 수 없다. `term_acceptances`·`center_consents`의 F(term_id) → terms(04 113·191줄)가 그 id를 가리킬 수 없다.
  - 따라서 04 98줄 "동의가 참조하는 원문을 보존한다"와 07 106줄 "불변 HTTPS 주소"와 충돌하지 않는다. DB 행은 A안의 어느 실패에서도 수정·삭제하지 않으므로 04·06의 추가형 규칙과도 충돌하지 않는다.
- DB 행이 있는 미확정 항목(5 불일치·6 실패)은 철회하지 않는다. DB에서는 t에 현행이 되므로, W에서 철회하면 불일치가 굳는다.
- **문서와 어긋나는 부분**: 07 346줄 O1은 "publish_terms … → W의 term_id=id로 … 게시" 순서로 적혀 있어 DB 먼저로 읽힌다. A안을 채택하면 이 문구를 고쳐야 한다. 또 W의 확정 표시·철회는 현재 문서에 없다. 반영 위치는 5절에 있다.

**선택지 B "DB 먼저"**

1. 저장소에 추가하고 리뷰한다. 2. O1 `publish_terms`로 DB 행을 만든다. 3. W를 배포한다. 4. 최종 대조하고 확정 표시를 배포한다. W 배포는 게시 마감(t − 여유)까지 끝내야 한다.

B의 실패 처리:

- **2 실패**: 아무것도 게시되지 않았다. 다시 시도하거나 t를 바꾼다.
- **3·4 실패(W 배포·대조 실패)**: DB 행은 이미 있고 되돌릴 수 없으며, t가 되면 반드시 현행이 된다. 마감까지 자동 재시도(예: 간격을 두고 정해진 횟수)를 하고, 실패할 때마다 O1·운영 담당에게 알린다. 마감을 넘기면 시행을 미룰 방법이 없다. 같은 종류의 다른 행은 이 행을 덮을 수 없고 DB 행은 철회할 수 없기 때문이다. t부터 W 복구 때까지 해당 종류의 가입(service·privacy) 또는 센터 신청(center_share)은 TERMS_CHANGED로 막힌다. 대응은 장애 공지, W 복구 최우선, 복구 후 즉시 최종 대조다. 대조가 값 불일치(W를 DB에 맞출 수 없는 경우)로 실패하면 A의 5 불일치와 같은 정정 항목 절차(새 id·새 t)를 따른다.

**추천: A.** 되돌릴 수 있는 W를 먼저 하고 되돌릴 수 없는 DB를 마지막에 둔다. A는 DB 생성 전 실패가 확정 표시로 자동 차단되어 앱 장애가 생기지 않는다. B는 W 배포 실패가 t에 가입·신청 장애로 바로 이어진다. A에 남는 위험은 두 가지이고, 둘 다 해당 종류의 가입·신청을 막는다. 하나는 6단계 확정 배포 실패로, t부터 재시도 성공까지 막히며 확정 재시도·마감 알림·앱 재조회 제한으로 줄인다. 다른 하나는 4단계의 DB 값 오기로, 정정 항목 시행까지 막히며 입력 자동 생성과 미리보기 대조로 줄인다. A에서는 미래 시행 원문이 t 전에 공개 주소와 manifest에 나타나는데, 사전 고지와 같은 성격이라 문제로 보지 않는다(법률 검토는 범위 밖).

### 4.4 대안 순위

- 차선: (a). 단, "미래 시행 금지 + 시행 시각에 수동·예약 배포"를 감수하고 4.3의 여유를 더 길게 둬야 한다.
- 비추천: (b)(HTML 요건, 무료 CDN 갱신), (c) 단독(HTML 요건, 유료 커스텀 도메인 필요, 주소 이식성).

---

## 5. 채택 시 문서에 반영할 곳 (문서는 고치지 않았음)

| 파일 | 절·위치 | 반영 내용 |
|---|---|---|
| `docs/foundation/01-tech-stack.md` | 1절 구성도(12~24줄)·표(27~32줄) | W(약관 공개 사이트)를 Supabase 밖 정적 호스팅으로 추가하고 한 줄 이유를 적음 |
| 〃 | 저장소 구조(34~47줄) | `terms-site/` 폴더와 역할 추가 |
| 〃 | 6절 구성 요소(194줄) | Storage는 W 원문에 쓰지 않는다는 이유(HTML plain text) 명시(선택) |
| 〃 | 6절 요금 단계(261~268줄)·7절 계정과 비용(306~317줄) | 정적 호스팅 공급자 계정과 무료 한도 추가 |
| 〃 | 10절 표(575·587줄) | "약관 공개 사이트 W 호스팅" 결정 행 추가. 관리자 웹 배포 위치·계정 삭제 요청 웹 페이지와 공급자를 함께 정한다는 메모 |
| `docs/backend/07-api-specification.md` | 1절 전송 규칙 W 행(21줄)·23줄 | W 기준 주소(환경 변수), Content-Type, current.json no-store·HTML immutable 캐시 규칙 |
| 〃 | 3절 W 설명(106줄) | 현행 없음 응답, 시계 차이와 재조회 횟수 제한, 같은 사이트 규칙 유지. 확정(`confirmed: true`)이고 철회되지 않은 항목만 현행 후보. 확정 항목은 수정 금지, 미확정 항목은 철회·확정만 허용(4.2·4.3) |
| 〃 | 8절 O1 행(346줄) | **현재 문구("publish_terms … → W의 term_id=id로 … 게시")가 DB 먼저 순서로 읽혀 추천 A안과 어긋난다.** 4.3의 게시 순서(A: W에 미확정 항목 배포 → 대조 → publish_terms → 최종 대조 → 확정 배포)로 고친다. 게시 마감(t − 여유) 감시, 실패 시 철회·재게시·알림, `effective_at` 여유 규칙과 두 예외(최초 게시·로컬·시험)의 판정 조건도 적는다 |
| 〃 | 10절 검증표 T01(478줄 부근)·출시 전 확인(509줄~) | 미래 시행 버전 자동 전환, W·DB 대조, HTML meta 검증 시험 추가 |
| `docs/backend/05-database-functions.md` | 3절 check_terms 설명(105줄), 제한된 운영 작업 publish_terms(121줄) | id를 저장소 원본에서 정하는 절차, 게시 순서(A: W 다음 DB), 미래 시행 허용. publish_terms 입력은 manifest에서 생성하고 호출 전 미리보기 대조 |
| `docs/backend/04-table-specification.md` | 02 terms(84~99줄) | 99줄 예시 `document_url`을 `/terms/service/{id}.html` 형식으로 맞춤. `effective_at` 여유 규칙(DB CHECK로 할지 운영 규칙으로 할지). 최초 게시·로컬·시험 예외가 있으므로 DB CHECK로 강제하면 예외를 막는다는 점도 고려. 추가형이라 DB 행은 시행 전에도 철회·정정할 수 없다는 점을 4.3 A안과 연결. DB에 시행 전 철회 기능(예: 철회 시각 열과 check_terms 제외)을 둘지는 별도 결정이 필요하다. 이 보고서는 두지 않는 전제로 4.3의 정정 항목 절차를 적었다 |
| `docs/backend/06-security.md` | 1절(24줄), 운영과 서버 진입점(220~232줄) | W 배포 권한을 O1 담당으로 한정, W에 Supabase 키·DB 자격 없음. 게시 파일 삭제 금지, 확정 항목 수정 금지, 미확정 항목의 철회·확정 허용 범위, 배포 전 해시 대조(4.2). 운영 역할 표(20줄)와 운영·서버 진입점(220~232줄)에 CI의 W·DB 대조와 마감 점검용 **terms 읽기 전용 역할**(terms SELECT만, secret key 아님)을 추가. 83·117줄의 DB 추가형 규칙은 A안과 충돌하지 않아 고칠 필요가 없다 |
| `docs/backend/03-database-design.md` | 3.1(173줄) | "공개 웹 페이지"를 W 호스팅 결정으로 연결 |
| `docs/backend/local-setup.md` | 새 절 | 로컬 W 실행(포트, 폰 접속용 PC IP·방화벽), 시드와 manifest 일치 확인 |
| `docs/plan/stages/08-backend.md` | 첫 마이그레이션 전에(9~13줄), 작업 2 행(20줄) | 로컬 W 준비를 선행 조건으로 추가. 증거에 "current.json·HTML meta·미래 전환·W/DB 대조" 추가. 작업 2의 시험 준비와 로컬 시드는 4.3 규칙 1의 로컬·시험 예외(배포 대상 설정값으로 판정)로 즉시 시행을 허용한다고 명시. 게시 순서 A의 실패 처리(DB 생성 실패 시 자동 차단, 확정 배포 재시도) 시험 추가 |
| `docs/plan/stages/12-admin-web.md` | 9줄 부근 | 배포 위치를 W와 같은 공급자로 할지 연결(사이트는 분리) |
| `docs/plan/stages/14-release.md` | 11줄 | 스토어 제출용 약관·처리방침 URL = W의 현행 HTML 주소(고정 별칭을 둘지 결정) |
| `docs/member-app/screen-flows.md`, `startup-api-matrix.md` | 94·154·223줄, 33·48·60줄 | 동작 변경 없음. TERMS_CHANGED 재조회 횟수 제한을 정하면 그 문구만 반영 |
| O1 관리자 약관 게시 기능 설계 (07 8절 O1 행 346줄, `docs/plan/stages/12-admin-web.md` 9줄 부근) | 설계 때 확정할 항목 | 시행 여유와 게시 마감 간격 수치, 마감 점검 알림 채널, O1·운영 담당자. 확정 배포 실패 시 재시도 간격·횟수와 앱 TERMS_CHANGED 재조회 제한 값. DB 값 오기 때 정정 항목의 t를 정하는 기준(막히는 구간 최소화) |
| `docs/README.md` | 색인 | 새 절이나 문서를 추가하면 색인 갱신 |

---

## 6. 확인하지 못한 범위

1. **실제 동작 시험 없음**: 어떤 방식도 배포하거나 로컬에서 돌려 보지 않았다. 응답 헤더와 Content-Type은 공식 문서 기준이다.
2. 로컬 `supabase start`의 Storage·Edge가 클라우드처럼 HTML을 text/plain으로 바꾸는지 확인하지 않았다(로컬에서 통과해도 클라우드에서 실패할 수 있음).
3. `verify_jwt=false` 공개 함수를 `apikey` 헤더 없이 클라우드에서 호출할 수 있는지는 문서 문구("anonymous callers can reach the handler")로만 확인했다.
4. Cloudflare 외 정적 호스팅(Netlify, Vercel, GitHub Pages 등)의 무료 한도, 경로별 함수, 외부 리라이트는 확인하지 않았다. Cloudflare `wrangler dev`의 Windows 로컬 동작도 확인하지 않았다.
5. 약관 변경 사전 고지 기간 등 법률 요건과 구글 플레이·App Store의 처리방침 URL 세부 요건은 확인하지 않았다.
6. 앱이 원문 HTML을 어떻게 표시할지(WebView에 문자열 주입 또는 외부 브라우저)는 문서에 없고 조사 범위 밖이다. 이 선택에 따라 HTML 안의 스크립트·외부 리소스 허용 여부(CSP)를 정해야 한다.
7. Supabase 요금과 한도는 2026-12-17 기준 공개 문서 값이며 바뀔 수 있다.

---

## 수정 이력

2026-12-17, 1차 수정. 기준 커밋은 `c31438a`이고 docs 줄 번호를 다시 확인했다.

- **결함 1 (게시 실패 처리)**:
  - 4.3을 "게시 순서와 실패 처리"로 다시 썼다. 공통 규칙(여유·마감 감시·시계 차이·고지), 선택지 A "W 먼저"와 실패 처리, 불변성 적용 시점과 시행 전 철회 허용 범위, 선택지 B "DB 먼저"와 실패 처리, 추천(A)을 담았다.
  - 4.1 이유 2와 비교표 R7의 (d) 칸에 "게시 규칙 준수 전제"와 실패 시 TERMS_CHANGED 반복 가능성을 적었다.
  - 4.2 트리의 content·manifest·worker 설명을 시행 시각 기준 불변성과 철회 표시에 맞췄다.
  - 5절의 07 106·346줄, 05, 04, 06, 08 행에 A안 순서, 07 346줄 문구와의 어긋남, 철회 허용 범위, DB 철회 기능 결정 필요를 추가했다.
  - 0절 요약에 게시 순서 추천(A)과 실패 처리 요지를 한 줄 추가했다.
- **결함 2 (즉시 시행 금지와 08 20줄 충돌)**: 4.3 공통 규칙 1에 최초 게시 예외와 로컬·시험 환경 예외(시각 주입·시드 계산)를 적었다. 5절 08 행에 그 예외를 명시하라고 추가했다.
- **결함 3 (R7 인용)**: 1절 R7 출처의 "07 100줄"을 "07 101줄(03 complete_signup의 TERMS_CHANGED)"로 바로잡았다. 100줄은 02 signup_status 행이다. 같은 오류를 내는 06 request_join 행(174줄)도 추가했다.
- **권고 1 (해시 대조)**: 4.2에 배포 전 해시 대조 규칙을 추가했다. 현재 배포본과 sha256을 비교해 시행 항목의 수정과 모든 삭제를 막고, 시행 전에는 철회·DB 맞춤 정정만 허용한다. 비교표 (d)의 R11 칸이 Git 리뷰가 아니라 이 검사에 기대도록 고쳤다.
- **권고 2 (Workers Caching 과금)**: 비교표 (d) 비용 칸에 주1을 달고, 표 아래에 캐시 응답도 요청 요금 대상이라는 공식 문구와 무료 플랜 `run_worker_first` 429 동작을 적었다. 3절 근거표의 Cloudflare 요금 행을 보완하고 Static Assets 과금 행을 추가했다(확인 2026-12-17).

2026-12-17, 2차 수정. 기준 커밋은 `c31438a`이다. 범위 축소 지시에 따라 최소 문구로 반영하고 세부 절차는 5절로 넘겼다.

- **결함 A (A안 자동 차단·복구 부재)**:
  - manifest에 `confirmed`를 두고 선택 함수는 확정·미철회 항목만 후보로 삼게 했다(4.2 트리). A안 순서에 6단계 확정 배포를 추가했다(4.3).
  - A의 실패 처리를 다시 썼다. DB 생성 전 실패는 자동 차단, 재게시는 원 항목 철회 + 새 id·새 t로만, 6단계 실패는 t 이후에도 허용하는 확정 재시도로 복구한다. 5 불일치는 확정하지 않고 정정 항목을 게시하며, 그때까지 막히는 구간을 숨기지 않고 적었다.
  - "불변성 적용 시점과 시행 전 철회 허용 범위"를 "미확정 항목의 철회와 근거"로 바꿨다. 철회는 DB 행이 없는 미확정 항목에 한해 t 전후 관계없이 허용한다. DB 행이 있는 미확정 항목은 철회하면 불일치가 굳으므로 철회 대상에서 뺐다(결정 1의 "언제든"을 시점 제한 없음으로 해석).
  - 해시 대조 규칙을 확정 기준으로 바꿨다. 확정 항목은 변경 금지, 미확정 항목은 철회·확정만 허용, 새 항목은 미확정으로만 추가, 비교 기준은 직전 배포 산출물이다. DB 맞춤 정정 허용은 결정 3의 허용 목록에 없어 삭제했다. `manifest.json` 캐시 헤더(`no-store`)와 선택 함수의 manifest 읽기 경로를 추가했다.
  - 0절 요약 A안 줄, 비교표 R7·R11의 (d) 칸, 4.1 이유 2, 4.3 B 4단계와 추천 문단, 5절 07(106·346줄)·06·08 행을 맞췄다.
- **결함 B (예외 모호)**: 4.3 규칙 1의 예외를 (가) 최초 게시(해당 kind의 manifest 항목 0건 + DB 행 0건, scripts가 조회)와 (나) 로컬·시험(배포 대상 설정값이 운영 W 호스트·운영 DB 프로젝트가 아님) 두 가지로 다시 썼다. 정정 게시의 여유 제외를 삭제했고 08 20줄 인용은 로컬·시험 예외 근거로만 남겼다.
- **권고 (CI terms 읽기 자격)**: 4.1 이유 4에 terms 읽기 전용 역할을 따로 둔다는 전제를 적고 5절 06 행에 반영 위치를 추가했다.
- **범위 관리**: 4.3 첫 문단에 운영 규칙 초안이라는 점을 적고, 5절에 "O1 관리자 약관 게시 기능 설계" 행을 추가해 여유·마감 수치, 알림 채널, 담당자, 재시도·재조회 제한 값, 정정 항목 t 기준을 넘겼다.

2026-12-17, 3차 수정. 비교표 (d) R11 칸에 남은 "DB 맞춤 정정"을 지워 4.2 해시 대조 규칙(미확정은 철회·확정만)과 맞췄다. 0절 요약·4.1 이유 2·4.3 6 실패의 확정 표시 문구에 "DB 행이 있는 미확정 항목" 한정어를 붙이고, 4.2 트리 content 주석을 "수정 금지(미확정은 철회·확정만)"로 맞췄다.
