# 약관 공개 사이트 W

[호스팅 결정](../docs/backend/terms-site-hosting.md) · [로컬 준비 #terms-site](../docs/backend/local-setup.md#terms-site) · [07 W·O1](../docs/backend/07-api-specification.md#server)

정적 원문 HTML·버전 목록(manifest)과, 요청 시각에 현행 약관을 고르는 선택 함수로 된 공개 사이트다. Supabase 키와 DB 자격을 갖지 않는다. 호스팅 공급자는 아직 정하지 않았고, 지금은 같은 선택 로직의 Node 로컬 서버로 재현한다(8단계 작업 2, 2026-12-17).

| 경로 | 내용 |
|---|---|
| `manifest.json` | `[{id, kind, version, effective_at, confirmed, withdrawn_at?}]`. 추가 전용. 새 항목은 `confirmed: false`로만 넣는다 |
| `content/{kind}/{id}.html` | 원문 원본. head 에 meta `kind`·`version`·`effective_at`·`term_id`. 삭제·수정 금지(미확정 항목은 철회·확정만) |
| `worker/select.mjs` | 선택 함수. `confirmed: true`이고 철회되지 않은 항목 중 `effective_at <= 요청 시각`인 최신 한 건 |
| `server.mjs` | 로컬 서버(기본 `127.0.0.1:8790`). `/terms/{kind}/current.json`(no-store), `/terms/{kind}/{id}.html`(immutable), `/manifest.json`(no-store). 현행이 없으면 404 |
| `scripts/build.mjs` | 원본 검사(manifest 형식, HTML meta)와 배포본 생성. `--prev`로 직전 배포본과 해시 대조(삭제·확정 항목 변경 금지, 미확정은 철회·확정만, 새 항목은 미확정만) |
| `scripts/publish-input.mjs` | manifest 항목 → O1 `publish_terms` 입력 미리보기와 SQL. 시행 여유 규칙과 두 예외(최초 게시, 로컬 대상) 판정. 로컬 대상은 배포 대상 설정값으로 판정한다: W 기준 주소(`--base`)의 호스트와 SQL 을 실행할 DB 접속 설정(`--db-url` 또는 `TERMS_DB_URL`, 비밀번호 없는 postgres URL)의 호스트가 둘 다 루프백(localhost·127.0.0.0/8·::1)일 때만. 환경 표시 인자(`--db-target`)는 받지 않는다 |
| `scripts/verify.mjs` | W·DB 대조. 배포본 또는 실행 중 W 와 DB 행(`private.terms_for_check` 결과 JSON)을 비교 |
| `scripts/manifest-edit.mjs` | 원본 편집 도구: `add`(미확정 항목과 원문), `confirm`, `withdraw` |
| `scripts/seed.mjs` | 같은 원본에서 `supabase/seed.sql`(로컬 db reset 전용 시드)을 만든다 |
| `test/select.test.mjs` | 선택 함수 단위 시험(`node --test terms-site/test/select.test.mjs`) |
| `test/publish-input.test.mjs` | 시행 여유 예외 판정 단위 시험(루프백 판정, DB 접속 설정 형식, W·DB 네 조합, 스크립트 종료 코드). `node --test terms-site/test/select.test.mjs terms-site/test/publish-input.test.mjs` |

지금 원본의 세 항목은 문구 작업 전 **시험용 원문**이다(`version: test-1`, 시행 2026-12-17T00:00:00Z). 실제 약관 문구는 별도 작업에서 정한다.

## 로컬 실행(저장소 루트)

```powershell
node terms-site/scripts/build.mjs --out terms-site/dist/current
node terms-site/server.mjs --root terms-site/dist/current
# 원본을 바꿨으면 시드도 다시 만든 뒤 db reset
node terms-site/scripts/seed.mjs
```

- `dist/`는 git 무시 대상이다. 직전 배포본과의 대조는 `--prev <직전 배포본 폴더>`로 한다.
- 실기기 접속은 신뢰하는 같은 망에서만 `--host <PC 내부 주소>`로 열고, Windows 방화벽에서 이 포트만 허용한다. 앱의 `EXPO_PUBLIC_TERMS_BASE_URL`과 시드의 document_url 기준 주소(`seed.mjs --base`)를 같게 둔다.
- 시험 전용 고정 시각은 `--now <ISO>`(또는 `W_NOW`)로 준다.

## 게시 순서(07 O1, 호스팅 결정 4.3 A안)

1. `manifest-edit.mjs add`로 원문과 미확정 항목 추가 → 리뷰 → `build.mjs --prev <직전 배포본>` → 배포
2. 배포본과 원본 대조(`verify.mjs --deployed`)
3. `publish-input.mjs --db-url <O1 을 실행할 DB 접속 설정>`으로 입력 미리보기를 확인한 뒤 같은 접속 설정으로 O1 `publish_terms` 실행(운영 실행 역할 `gym_op_terms`)
4. `verify.mjs`로 02 행·manifest·HTML meta 최종 대조
5. `manifest-edit.mjs confirm` → `build.mjs --prev … --db-rows …` → 배포·확인

시행 여유·게시 마감 수치, 알림, 담당자, 재시도 값은 O1 관리자 약관 게시 기능 설계 때 정한다. `publish-input.mjs`의 여유 기본값 60분은 호스팅 결정 4.3의 예시값이다.
