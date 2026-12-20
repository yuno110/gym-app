# 설계 문서 개정에 따른 줄 인용 대응표

[전환 결정](spring-migration-decision.md) · [로컬 준비](local-setup.md) · [8단계 계획](../plan/stages/08-backend.md)

2026-12-20 Spring Boot 전환과 동시성 단순화 결정 1~9에 맞춘 설계 문서 개정(브랜치 `feature/spring-design-docs`)으로 다른 문서의 `파일:줄` 인용이 가리키던 줄이 옮겨지거나 바뀌었다. 인용하는 쪽은 고치지 않고 이 표에 대응만 적는다. 결정 기록 5절 순서 1의 완료 기준("줄 번호 근거가 깨지는 곳의 목록을 관리자 웹 트랙에 전달")에 쓰는 자료다.

## 만든 방법과 읽는 법

**수집 규칙**

- 수집 대상 파일: `docs/admin-web/`, `docs/member-app/`, `docs/backend/evidence/` 아래 Git이 추적하는 Markdown 파일과 [결정 기록](spring-migration-decision.md)·[판단 자료](spring-migration-impact.md)다.
- 인용 대상 문서: 01·02(`docs/foundation/`), 03~07(`docs/backend/`), 08(`docs/plan/stages/08-backend.md`), `local-setup`, `roadmap`, `auth-constraint-design`(짧게 `auth`), `README.md`(`docs/README.md`, `.md`를 붙인 것만)다. 짧은 번호(`06`), 전체 파일 이름(`07-api-specification.md`), 경로를 앞에 붙인 이름(`backend/03-database-design.md`, `plan/stages/08-backend.md`)을 모두 같은 문서로 읽는다.
- 줄 표기: 파일 이름 뒤 `:` 다음의 줄 번호 하나(`01:12`) 또는 범위다. 범위 기호는 `-`·`~`·`–`를 모두 받는다(`07:74-82`, `08:27~31`). 여러 줄은 `·`나 `,`로 잇는다(`06:46·60`, `08:27~31,88~99`). 끝이 열린 범위(`03:698-`)는 그 줄부터 옛 파일 끝까지로 본다.
- 인용 뒤에 `:`와 설명이 붙어도(`01:187-281: …`, `01:604: …`) 범위 전체를 인용으로 받는다.

**제외 규칙**

- HTML 파일은 대상에서 뺐다.
- 시각 표기는 뺀다. 줄 번호는 0으로 시작하지 않는다고 보고 `06:00`·`09:00~18:00`처럼 콜론 뒤 숫자가 0으로 시작하면 인용으로 받지 않는다. 인용 바로 뒤에 다시 `:숫자`가 오는 꼴(`15:59:59`, `06:30~07:00`)도 시각으로 본다.
- 앞에 낱말 문자·점·콜론·범위 기호가 바로 붙은 것(예: 시각 `10:07:30` 안의 `07:30`)은 인용으로 보지 않는다.
- 위 대상 문서가 아닌 파일의 인용(`screen-flows.md:23` 등)은 싣지 않는다.

**대응 방법**

- 옛 줄은 51030d8(개정 전 main) 기준이다. 실행 기록처럼 그보다 앞선 판을 보고 쓴 인용은 51030d8에서 이미 어긋났을 수 있다. 그 경우도 51030d8 줄 번호로 대응을 적었다.
- 새 위치는 개정 뒤 파일(이 표를 마지막으로 고친 커밋의 대상 문서 내용. 9c1837f까지의 개정에 01의 토큰 저장 표시 한 줄, 04 세션 표 처리·08 증거 열·roadmap 9단계 표기 각 한 줄의 수정을 더한 최종본) 기준이다. 두 판을 줄 단위 비교(Python difflib)로 맞췄다.
  - "내용 같음, 줄만 이동": 같은 줄이 번호만 바뀌었다.
  - "개정됨 → 새 N": 바뀐 구간에서 가장 비슷한 새 줄(유사도 0.6 이상)이다. "바뀐 구간 전체, 비슷한 줄 없음"이면 비슷한 줄이 없어 바뀐 구간 전체를 적었다.
  - 범위 인용의 괄호(같음·개정·삭제)는 범위 안 줄들의 상태다.
  - "삭제됨": 대응하는 줄이 없다. 괄호의 번호는 그 자리 뒤에 오는 새 줄이다.
  - 기계 대응이므로 의미가 옮겨진 곳은 해당 절을 직접 확인한다.
- 대응이 그대로인 인용(같은 줄 번호에 같은 내용)은 싣지 않았다.
- 빈 줄을 가리킨 인용은 새 판의 같은 줄 번호도 빈 줄이어도 내용으로 대응을 판정할 수 없으므로, 줄 비교가 맞춘 빈 줄로 이동한 것으로 대응해 실었다(01:479 2건, local-setup:139 3건).
- 줄 번호 링크 `08-backend.md#L31`(`docs/backend/evidence/2026-12-18-g1-order.md:5`)은 옛 31행 "첫 신청 전 순서 실험" 문단을 가리킨다. 그 문단은 새 08의 "순서 시험" 문단으로 바뀌었다(아래 08 표의 31행 참고).

바뀐 인용은 3339건(옛 대상 줄 기준 773행)이다.

| 대상 문서 | 바뀐 인용 수 |
|---|---|
| `docs/foundation/01-tech-stack.md` | 198 |
| `docs/foundation/02-requirements.md` | 17 |
| `docs/backend/03-database-design.md` | 49 |
| `docs/backend/04-table-specification.md` | 258 |
| `docs/backend/05-database-functions.md` | 341 |
| `docs/backend/06-security.md` | 532 |
| `docs/backend/07-api-specification.md` | 1699 |
| `docs/plan/stages/08-backend.md` | 157 |
| `docs/backend/local-setup.md` | 46 |
| `docs/plan/roadmap.md` | 4 |
| `docs/backend/auth-constraint-design.md` | 37 |
| `docs/README.md` | 1 |

## 01 · `docs/foundation/01-tech-stack.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 10-36 | 개정됨 → 새 10-39 (같음·개정) | backend/spring-migration-impact.md:122 |
| 33 | 36 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:101 |
| 38-57 | 개정됨 → 새 43-65 (같음·개정) | backend/spring-migration-decision.md:51, backend/spring-migration-impact.md:122, backend/spring-migration-impact.md:347 |
| 45 | 50 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:13, backend/evidence/2026-12-17-journey-2.md:38 |
| 55 | 개정됨 → 새 62-63 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:217 |
| 99 | 개정됨 → 새 107-108 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:122, backend/spring-migration-impact.md:246 |
| 107 | 개정됨 → 새 115 | backend/spring-migration-impact.md:122 |
| 142 | 개정됨 → 새 150 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:122, backend/spring-migration-impact.md:246 |
| 154 | 162 (내용 같음, 줄만 이동) | backend/spring-migration-impact.md:246 |
| 187-281 | 개정됨 → 새 194-266 (같음·개정) | backend/spring-migration-impact.md:122 |
| 197 | 개정됨 → 새 202-212 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:48, backend/spring-migration-impact.md:239 |
| 208-223 | 개정됨 → 새 225-228 (개정) | backend/spring-migration-impact.md:243 |
| 215 | 개정됨 → 새 225-228 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:376 |
| 216 | 개정됨 → 새 225-228 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:370, backend/spring-migration-impact.md:247 |
| 222-223 | 개정됨 → 새 225-228 (개정) | backend/evidence/2026-12-17-first-migration.md:300, backend/evidence/2026-12-17-first-migration.md:376 |
| 244-634 | 개정됨 → 새 240-590 (같음·개정·삭제) | backend/spring-migration-impact.md:242 |
| 276-278 | 개정됨 → 새 257-260 (같음·개정) | backend/spring-migration-impact.md:245 |
| 322 | 개정됨 → 새 307 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:122 |
| 342-345 | 개정됨 → 새 329-331 (같음·개정·삭제) | backend/spring-migration-decision.md:101, backend/spring-migration-impact.md:304 |
| 343 | 개정됨 → 새 330 | backend/spring-migration-impact.md:246 |
| 345 | 삭제됨 (뒤따르는 새 줄 332) | backend/spring-migration-decision.md:29, backend/spring-migration-impact.md:122 |
| 347 | 개정됨 → 새 333 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:50, backend/spring-migration-impact.md:15, backend/spring-migration-impact.md:122, backend/spring-migration-impact.md:346 |
| 351-572 | 개정됨 → 새 337-528 (같음·개정) | backend/spring-migration-impact.md:122 |
| 357 | 개정됨 → 새 345-350 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:32, member-app/flows/states.md:46 |
| 375 | 개정됨 → 새 363 | admin-web/screen-specs-app-admin.md:823 |
| 378-388 | 개정됨 → 새 366-376 (같음·개정) | backend/evidence/2026-12-17-journey-3.md:32 |
| 382 | 개정됨 → 새 369-375 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-app-admin.md:823 |
| 384 | 개정됨 → 새 372 | admin-web/screen-specs-app-admin.md:823 |
| 386-388 | 개정됨 → 새 374-376 (같음·개정) | member-app/flows/states.md:52 |
| 387 | 개정됨 → 새 375 | admin-web/screen-specs-app-admin.md:823, member-app/flows/states.md:62 |
| 390-398 | 개정됨 → 새 378-387 (같음·개정) | backend/evidence/2026-12-17-journey-3.md:29 |
| 397 | 개정됨 → 새 387 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-flows.md:799 |
| 408 | 393 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:823 |
| 414 | 399 (내용 같음, 줄만 이동) | member-app/flows/states.md:24, member-app/flows/states.md:60 |
| 416 | 개정됨 → 새 401 | member-app/flows/states.md:24 |
| 417 | 개정됨 → 새 401-403 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/flows/states.md:81 |
| 418 | 개정됨 → 새 401-403 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:182, admin-web/screen-specs-app-admin.md:700, admin-web/screen-specs-app-admin.md:822, admin-web/screen-specs-app-admin.md:823 |
| 420-423 | 개정됨 → 새 405-410 (같음·개정) | member-app/flows/states.md:71 |
| 422 | 개정됨 → 새 407 | member-app/flows/states.md:73 |
| 424 | 개정됨 → 새 409 | member-app/flows/states.md:78 |
| 425 | 개정됨 → 새 407-410 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/flows/states.md:79 |
| 441 | 개정됨 → 새 424-431 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:228, admin-web/screen-flows.md:617, admin-web/screen-specs-account-settings.md:315, admin-web/screen-specs-account-settings.md:385 |
| 443 | 개정됨 → 새 424-431 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-flows.md:797, admin-web/screen-flows.md:799 |
| 457 | 개정됨 → 새 441 | member-app/flows/states.md:275 |
| 458 | 개정됨 → 새 441-443 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:311, member-app/flows/states.md:197 |
| 464 | 개정됨 → 새 446-447 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/flows/states.md:199, member-app/flows/states.md:207 |
| 465 | 개정됨 → 새 447 | backend/evidence/2026-12-17-journey-3.md:28, member-app/copy.md:405, member-app/flows/README.md:273, member-app/flows/states.md:55, member-app/flows/states.md:279 |
| 471 | 개정됨 → 새 451-454 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:230, admin-web/screen-specs-account-settings.md:388, admin-web/screen-specs-app-admin.md:828 |
| 478-486 | 개정됨 → 새 460-472 (같음·개정) | admin-web/backend-requests.md:229, admin-web/screen-specs-account-settings.md:346, admin-web/screen-specs-account-settings.md:387, admin-web/screen-specs-app-admin.md:802 |
| 479 | 461 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:377, backend/evidence/2026-12-17-first-migration.md:379 |
| 484 | 개정됨 → 새 466-472 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:35, backend/evidence/2026-12-17-journey-3.md:158, backend/evidence/2026-12-17-journey-3.md:365, backend/spring-migration-impact.md:229 |
| 485-486 | 개정됨 → 새 466-472 (개정) | admin-web/screen-flows.md:78, admin-web/screen-flows.md:83, admin-web/screen-flows.md:795, admin-web/screen-flows.md:798, admin-web/screen-specs-account-settings.md:156, admin-web/screen-specs-account-settings.md:313, admin-web/screen-specs-account-settings.md:345, admin-web/screen-specs-account-settings.md:387, admin-web/screen-specs-app-admin.md:102, admin-web/screen-specs-app-admin.md:402, admin-web/screen-specs-app-admin.md:460, admin-web/screen-specs-app-admin.md:698, admin-web/screen-specs-app-admin.md:744, admin-web/screen-specs-app-admin.md:802, backend/spring-migration-impact.md:232 |
| 485-489 | 개정됨 → 새 466-475 (같음·개정) | member-app/flows/states.md:43 |
| 488 | 개정됨 → 새 474 | member-app/flows/states.md:49 |
| 489 | 개정됨 → 새 475 | admin-web/backend-requests.md:229, admin-web/screen-flows.md:78, admin-web/screen-flows.md:83, admin-web/screen-specs-account-settings.md:156, admin-web/screen-specs-account-settings.md:345, admin-web/screen-specs-app-admin.md:402, admin-web/screen-specs-app-admin.md:460, admin-web/screen-specs-app-admin.md:698, backend/spring-migration-impact.md:232 |
| 490 | 개정됨 → 새 474-478 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:232 |
| 497 | 485 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:797 |
| 504 | 개정됨 → 새 492 | member-app/copy.md:319, member-app/flows/states.md:201 |
| 510-513 | 개정됨 → 새 498-503 (같음·개정) | admin-web/screen-specs-app-admin.md:823 |
| 513 | 개정됨 → 새 500-503 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-flows.md:90, admin-web/screen-flows.md:134, admin-web/screen-flows.md:227, backend/spring-migration-impact.md:236 |
| 514 | 개정됨 → 새 500-503 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:321, admin-web/screen-flows.md:107, admin-web/screen-flows.md:135, admin-web/screen-specs-account-settings.md:386 |
| 516-519 | 개정됨 → 새 505-508 (같음·개정) | backend/spring-migration-impact.md:231 |
| 518 | 개정됨 → 새 507-508 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:229 |
| 521 | 개정됨 → 새 507-508 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:35, backend/evidence/2026-12-17-journey-3.md:157 |
| 530-534 | 개정됨 → 새 515-517 (개정) | backend/evidence/2026-12-17-journey-3.md:35, backend/evidence/2026-12-17-journey-3.md:157, backend/spring-migration-impact.md:231 |
| 534 | 개정됨 → 새 515-517 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/flows/states.md:50, member-app/flows/states.md:76, member-app/flows/states.md:205 |
| 550 | 개정됨 → 새 515-517 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:366, backend/evidence/2026-12-17-journey-4.md:465, backend/evidence/2026-12-18-journey-6.md:355 |
| 573-608 | 개정됨 → 새 529-575 (같음·개정) | backend/spring-migration-decision.md:100, backend/spring-migration-impact.md:122, backend/spring-migration-impact.md:287 |
| 577 | 개정됨 → 새 535 | backend/spring-migration-impact.md:244 |
| 580 | 개정됨 → 새 542-544 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-6.md:338, backend/spring-migration-impact.md:297 |
| 581 | 개정됨 → 새 542-544 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:246, backend/spring-migration-impact.md:298 |
| 583 | 546 (내용 같음, 줄만 이동) | member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:14, member-app/flows/states.md:219 |
| 585 | 개정됨 → 새 547-555 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:321, admin-web/screen-flows.md:107, admin-web/screen-flows.md:135, admin-web/screen-specs-account-settings.md:386, admin-web/screen-specs-app-admin.md:823, backend/spring-migration-impact.md:299 |
| 587 | 개정됨 → 새 552 | admin-web/backend-requests.md:182, admin-web/screen-specs-app-admin.md:700, admin-web/screen-specs-app-admin.md:822, admin-web/screen-specs-app-admin.md:823, backend/evidence/2026-12-17-journey-4.md:49, backend/spring-migration-impact.md:300 |
| 590 | 개정됨 → 새 557-561 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:47, backend/spring-migration-impact.md:230, backend/spring-migration-impact.md:301 |
| 592 | 개정됨 → 새 557-561 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-flows.md:797, admin-web/screen-flows.md:799, backend/spring-migration-impact.md:302 |
| 595 | 개정됨 → 새 561 | backend/spring-migration-impact.md:231, backend/spring-migration-impact.md:301, backend/spring-migration-impact.md:341 |
| 601 | 567 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379, backend/spring-migration-impact.md:291 |
| 602 | 개정됨 → 새 568 | backend/spring-migration-impact.md:292 |
| 603 | 개정됨 → 새 568-573 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:293 |
| 604 | 개정됨 → 새 568-573 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:294, member-app/flows/states.md:206 |
| 605 | 개정됨 → 새 568-573 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:295 |
| 606 | 개정됨 → 새 572 | backend/spring-migration-impact.md:229, backend/spring-migration-impact.md:296 |

## 02 · `docs/foundation/02-requirements.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 164 | 개정됨 → 새 164 | backend/spring-migration-impact.md:123 |
| 171 | 개정됨 → 새 171 | backend/spring-migration-impact.md:123 |
| 742-745 | 개정됨 → 새 742-745 (같음·개정) | admin-web/screen-flows.md:622 |
| 845 | 개정됨 → 새 845 | admin-web/backend-requests.md:230, admin-web/screen-specs-account-settings.md:388, admin-web/screen-specs-app-admin.md:828, backend/spring-migration-impact.md:233, member-app/copy.md:388, member-app/copy.md:390, member-app/flows/README.md:273, member-app/flows/states.md:272, member-app/flows/states.md:273 |
| 847 | 개정됨 → 새 847 | backend/spring-migration-impact.md:123 |
| 857 | 개정됨 → 새 857 | backend/spring-migration-impact.md:123 |
| 874 | 개정됨 → 새 874 | backend/spring-migration-impact.md:123 |
| 889 | 개정됨 → 새 889 | admin-web/screen-flows.md:67, backend/spring-migration-impact.md:123 |

## 03 · `docs/backend/03-database-design.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 35-68 | 개정됨 → 새 35-70 (같음·개정) | backend/spring-migration-impact.md:124 |
| 172 | 174 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:137 |
| 184-214 | 187-217 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-8.md:6 |
| 258-282 | 261-285 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:9 |
| 376 | 개정됨 → 새 378 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:25, backend/evidence/2026-12-18-journey-5.md:79 |
| 380-405 | 개정됨 → 새 378-406 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:6 |
| 391 | 개정됨 → 새 394 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:27, backend/evidence/2026-12-18-journey-5.md:28 |
| 392 | 개정됨 → 새 394 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:26, backend/evidence/2026-12-18-journey-5.md:29, backend/evidence/2026-12-18-journey-5.md:30, backend/evidence/2026-12-18-journey-5.md:354, backend/evidence/2026-12-18-journey-5.md:355 |
| 393 | 개정됨 → 새 394 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:24, backend/evidence/2026-12-18-journey-5.md:49, backend/evidence/2026-12-18-journey-5.md:356, backend/evidence/2026-12-18-journey-7.md:142 |
| 404 | 개정됨 → 새 405 | backend/evidence/2026-12-18-journey-7.md:87 |
| 466-490 | 개정됨 → 새 467-491 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:9 |
| 494 | 개정됨 → 새 495 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-6.md:338 |
| 516-528 | 개정됨 → 새 517-529 (같음·개정) | backend/spring-migration-impact.md:124 |
| 525 | 개정됨 → 새 526 | admin-web/backend-requests.md:228, admin-web/screen-flows.md:617, admin-web/screen-specs-account-settings.md:315, admin-web/screen-specs-account-settings.md:385 |
| 547 | 개정됨 → 새 548 | admin-web/screen-flows.md:135 |
| 614-633 | 개정됨 → 새 615-636 (같음·개정) | backend/spring-migration-decision.md:29, backend/spring-migration-impact.md:124, backend/spring-migration-impact.md:304 |
| 630 | 개정됨 → 새 633 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:38, backend/spring-migration-impact.md:334 |
| 642 | 645 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:36 |
| 644 | 개정됨 → 새 647 | backend/evidence/2026-12-18-journey-6.md:31 |
| 645-650 | 개정됨 → 새 648-653 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:9 |
| 645-685 | 개정됨 → 새 648-688 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:11 |
| 648 | 개정됨 → 새 651 | backend/evidence/2026-12-17-journey-4.md:25, backend/evidence/2026-12-17-journey-4.md:464 |
| 685 | 개정됨 → 새 688 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:39 |
| 698-714 | 개정됨 → 새 701-717 (같음·개정) | backend/spring-migration-impact.md:124 |
| 704 | 개정됨 → 새 705-710 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-flows.md:135 |
| 705 | 개정됨 → 새 708 | backend/evidence/2026-12-18-journey-5.md:31, backend/evidence/2026-12-18-journey-5.md:50, backend/evidence/2026-12-18-journey-5.md:289, backend/evidence/2026-12-18-journey-5.md:347, backend/evidence/2026-12-18-journey-7.md:142 |
| 706 | 개정됨 → 새 709 | backend/evidence/2026-12-18-journey-6.md:338 |

## 04 · `docs/backend/04-table-specification.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 21 | 개정됨 → 새 21 | backend/evidence/2026-12-17-first-migration.md:40, backend/evidence/2026-12-17-first-migration.md:75, backend/evidence/2026-12-17-first-migration.md:76, backend/evidence/2026-12-17-first-migration.md:364, backend/evidence/2026-12-17-first-migration.md:379 |
| 39-47 | 개정됨 → 새 39-47 (같음·개정) | backend/spring-migration-impact.md:125 |
| 43 | 개정됨 → 새 43-46 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:318, admin-web/screen-specs-app-admin.md:823, admin-web/screen-specs-app-admin.md:824 |
| 50-60 | 개정됨 → 새 50-59 (같음·개정) | backend/evidence/2026-12-18-journey-7.md:142, backend/evidence/2026-12-18-journey-8.md:7 |
| 54 | 개정됨 → 새 54-56 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:25 |
| 55 | 개정됨 → 새 54-56 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:352 |
| 57 | 개정됨 → 새 54-56 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-6.md:32 |
| 65-82 | 개정됨 → 새 64-81 (같음·개정) | backend/spring-migration-impact.md:125 |
| 80 | 개정됨 → 새 79 | backend/evidence/2026-12-17-journey-3.md:29, backend/evidence/2026-12-17-journey-3.md:334 |
| 85-99 | 84-98 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:25 |
| 104-117 | 103-116 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:24 |
| 110 | 109 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:88 |
| 116 | 115 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:337 |
| 121-123 | 120-122 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:186, admin-web/screen-flows.md:276, admin-web/screen-specs-account-settings.md:283, admin-web/screen-specs-app-admin.md:513, admin-web/screen-specs-app-admin.md:763 |
| 121-130 | 120-129 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:570, admin-web/screen-flows.md:723, admin-web/screen-flows.md:806, admin-web/screen-specs-app-admin.md:732, admin-web/screen-specs-common.md:298 |
| 121-132 | 120-131 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:60 |
| 121-135 | 120-134 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:27 |
| 127-128 | 126-127 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:316, admin-web/screen-specs-app-admin.md:824 |
| 132 | 131 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:91, admin-web/screen-specs-account-settings.md:282, backend/evidence/2026-12-17-first-migration.md:37 |
| 132-133 | 131-132 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:98 |
| 133 | 132 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:49 |
| 134 | 133 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:248, admin-web/screen-flows.md:93, admin-web/screen-flows.md:137, admin-web/screen-flows.md:204, admin-web/screen-flows.md:685, admin-web/screen-flows.md:811, admin-web/screen-flows.md:813, admin-web/screen-specs-app-admin.md:824, admin-web/screen-specs-common.md:340, admin-web/screen-specs-common.md:360 |
| 141-153 | 140-152 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:61 |
| 141-155 | 140-154 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:239, admin-web/screen-specs-app-admin.md:64, admin-web/screen-specs-app-admin.md:827 |
| 141-156 | 140-155 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:26 |
| 147 | 146 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:188 |
| 148 | 147 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:189 |
| 149 | 148 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:190 |
| 150 | 149 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:191 |
| 151 | 150 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:192 |
| 153 | 152 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:64, admin-web/screen-specs-app-admin.md:131, admin-web/screen-specs-app-admin.md:188, admin-web/screen-specs-app-admin.md:210, admin-web/screen-specs-app-admin.md:636, backend/evidence/2026-12-17-journey-4.md:97 |
| 154 | 153 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:424, backend/evidence/2026-12-17-journey-4.md:456 |
| 155 | 154 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:94, admin-web/screen-flows.md:118, admin-web/screen-flows.md:138, admin-web/screen-specs-app-admin.md:295, admin-web/screen-specs-app-admin.md:334, admin-web/screen-specs-common.md:296, backend/evidence/2026-12-18-journey-6.md:96, backend/evidence/2026-12-18-journey-6.md:330, backend/evidence/2026-12-18-journey-6.md:396 |
| 160-216 | 159-215 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:29 |
| 160-257 | 159-256 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-8.md:7 |
| 166-171 | 165-170 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:102 |
| 173-174 | 172-173 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:102 |
| 186-192 | 185-191 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:103 |
| 192 | 191 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:96, backend/evidence/2026-12-18-journey-6.md:356, backend/evidence/2026-12-18-journey-6.md:399 |
| 205-211 | 204-210 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:104 |
| 213-214 | 212-213 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:104 |
| 220-256 | 219-255 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:41 |
| 262-315 | 261-314 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:28 |
| 269 | 268 (내용 같음, 줄만 이동) | admin-web/screen-specs-account-settings.md:200 |
| 271 | 270 (내용 같음, 줄만 이동) | admin-web/screen-specs-account-settings.md:204 |
| 273 | 272 (내용 같음, 줄만 이동) | admin-web/screen-specs-account-settings.md:200, admin-web/screen-specs-account-settings.md:203, admin-web/screen-specs-account-settings.md:206, backend/evidence/2026-12-17-journey-4.md:99 |
| 275 | 274 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:138, admin-web/screen-flows.md:501, admin-web/screen-specs-account-settings.md:215, admin-web/screen-specs-account-settings.md:303, admin-web/screen-specs-app-admin.md:824 |
| 284-287 | 283-286 (내용 같음, 줄만 이동) | admin-web/screen-specs-class-templates.md:43 |
| 296-316 | 295-315 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-8.md:7 |
| 296-500 | 개정됨 → 새 295-499 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:10 |
| 302-312 | 301-311 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:101 |
| 321-343 | 320-342 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:51 |
| 321-418 | 개정됨 → 새 320-417 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:31 |
| 327-338 | 326-337 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:51 |
| 340 | 339 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:356, backend/evidence/2026-12-18-journey-6.md:394 |
| 347-359 | 346-358 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:52 |
| 356 | 355 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:356, backend/evidence/2026-12-18-journey-6.md:394 |
| 363-379 | 362-378 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:53 |
| 369-374 | 368-373 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:53 |
| 376 | 375 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:356, backend/evidence/2026-12-18-journey-6.md:394 |
| 383-418 | 개정됨 → 새 382-417 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:54 |
| 383-471 | 개정됨 → 새 382-470 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:13 |
| 389-401 | 개정됨 → 새 388-400 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:54 |
| 397 | 396 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:85 |
| 403 | 402 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:356, backend/evidence/2026-12-18-journey-6.md:394 |
| 409-418 | 408-417 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:102 |
| 422-446 | 421-445 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:29, backend/evidence/2026-12-18-journey-6.md:55 |
| 428-438 | 427-437 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:55 |
| 440 | 439 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:356, backend/evidence/2026-12-18-journey-6.md:394 |
| 450-484 | 449-483 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:30, backend/evidence/2026-12-18-journey-6.md:56 |
| 456-467 | 455-466 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:56 |
| 469 | 468 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:356, backend/evidence/2026-12-18-journey-6.md:394 |
| 471 | 470 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:83, backend/evidence/2026-12-18-journey-6.md:410, backend/evidence/2026-12-18-journey-6.md:418, backend/evidence/2026-12-18-journey-6.md:428 |
| 474 | 473 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:83, backend/evidence/2026-12-18-journey-6.md:411, backend/evidence/2026-12-18-journey-6.md:418, backend/evidence/2026-12-18-journey-6.md:428, backend/evidence/2026-12-18-journey-6.md:430 |
| 478-484 | 477-483 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:83 |
| 517 | 516 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:265, admin-web/screen-specs-announcements.md:118, admin-web/screen-specs-announcements.md:119, admin-web/screen-specs-announcements.md:195 |
| 518 | 517 (내용 같음, 줄만 이동) | admin-web/screen-specs-announcements.md:55 |
| 519 | 518 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:95, admin-web/screen-flows.md:119, admin-web/screen-flows.md:224, admin-web/screen-flows.md:487, admin-web/screen-flows.md:490, admin-web/screen-specs-announcements.md:27, admin-web/screen-specs-announcements.md:78, admin-web/screen-specs-announcements.md:96, admin-web/screen-specs-announcements.md:97, admin-web/screen-specs-announcements.md:110, admin-web/screen-specs-announcements.md:137, admin-web/screen-specs-announcements.md:162 |
| 524-559 | 523-558 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:30, backend/evidence/2026-12-18-journey-6.md:33 |
| 530-540 | 529-539 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:105 |
| 532 | 531 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:79 |
| 542 | 541 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:46, backend/evidence/2026-12-17-journey-4.md:444, backend/evidence/2026-12-18-journey-6.md:38, backend/evidence/2026-12-18-journey-6.md:354 |
| 543 | 542 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:105 |
| 545 | 544 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:79 |
| 547-557 | 546-556 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:105 |
| 553 | 552 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:357, backend/evidence/2026-12-18-journey-6.md:367 |
| 556 | 555 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 563-576 | 562-575 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:34, backend/evidence/2026-12-18-journey-6.md:57, backend/evidence/2026-12-18-journey-6.md:95 |
| 575 | 574 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:95, backend/evidence/2026-12-18-journey-6.md:437 |
| 580-595 | 579-594 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:35, backend/evidence/2026-12-18-journey-6.md:58, backend/evidence/2026-12-18-journey-6.md:339 |
| 586-590 | 585-589 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:58 |
| 599-617 | 598-616 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:33, backend/evidence/2026-12-18-journey-6.md:36, backend/evidence/2026-12-18-journey-6.md:59, backend/evidence/2026-12-18-journey-6.md:341 |
| 605-612 | 604-611 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:59 |
| 614 | 613 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:90, backend/evidence/2026-12-18-journey-6.md:342 |
| 623-640 | 622-639 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:27 |
| 623-643 | 622-642 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-7.md:143 |
| 638 | 637 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-5.md:348 |
| 639 | 638 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-5.md:31, backend/evidence/2026-12-18-journey-5.md:51, backend/evidence/2026-12-18-journey-5.md:290, backend/evidence/2026-12-18-journey-5.md:348 |
| 644-667 | 개정됨 → 새 643-664 (같음·개정) | backend/evidence/2026-12-18-journey-5.md:350, backend/evidence/2026-12-18-journey-7.md:142 |
| 667 | 개정됨 → 새 664 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:27, backend/evidence/2026-12-18-journey-5.md:40, backend/evidence/2026-12-18-journey-5.md:350 |
| 669 | 개정됨 → 새 664 | backend/evidence/2026-12-18-journey-9.md:10 |
| 671-689 | 개정됨 → 새 666-671 (같음·개정) | backend/spring-migration-impact.md:125 |
| 692-706 | 674-688 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:26, backend/evidence/2026-12-17-journey-2.md:376 |
| 708-757 | 개정됨 → 새 690-787 (같음·개정) | backend/spring-migration-impact.md:125 |
| 716 | 개정됨 → 새 700-712 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:364, backend/evidence/2026-12-17-first-migration.md:379 |
| 725 | 개정됨 → 새 724-727 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:367, backend/evidence/2026-12-17-first-migration.md:379 |
| 732 | 개정됨 → 새 733 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:182, admin-web/backend-requests.md:317, admin-web/screen-specs-app-admin.md:84, admin-web/screen-specs-app-admin.md:821, admin-web/screen-specs-app-admin.md:824, backend/evidence/2026-12-17-first-migration.md:364, backend/evidence/2026-12-17-first-migration.md:379 |
| 738 | 개정됨 → 새 744-747 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:366, backend/evidence/2026-12-17-first-migration.md:379 |
| 740 | 개정됨 → 새 744-747 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-app-admin.md:823, admin-web/screen-specs-app-admin.md:824, backend/evidence/2026-12-17-first-migration.md:367 |
| 741 | 개정됨 → 새 744-747 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-app-admin.md:823 |
| 747 | 개정됨 → 새 753 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:364, backend/evidence/2026-12-17-first-migration.md:379 |
| 753 | 개정됨 → 새 762-786 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:123, backend/evidence/2026-12-17-first-migration.md:365, backend/evidence/2026-12-17-first-migration.md:379 |
| 755 | 개정됨 → 새 762-786 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:365, backend/evidence/2026-12-17-first-migration.md:379, backend/evidence/2026-12-17-journey-4.md:27, backend/evidence/2026-12-17-journey-4.md:81, backend/evidence/2026-12-17-journey-4.md:453 |
| 760-830 | 개정됨 → 새 790-860 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:356 |
| 767-769 | 797-799 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 794 | 개정됨 → 새 824 | backend/evidence/2026-12-17-journey-4.md:38 |
| 810 | 개정됨 → 새 840 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:38 |
| 819 | 개정됨 → 새 849 | backend/evidence/2026-12-18-journey-5.md:24, backend/evidence/2026-12-18-journey-5.md:39 |
| 825 | 개정됨 → 새 855-857 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 827 | 개정됨 → 새 857 | backend/evidence/2026-12-18-journey-5.md:26, backend/evidence/2026-12-18-journey-5.md:30, backend/evidence/2026-12-18-journey-5.md:354, backend/evidence/2026-12-18-journey-6.md:338 |

## 05 · `docs/backend/05-database-functions.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 27-28 | 개정됨 → 새 27-28 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:10 |
| 36 | 개정됨 → 새 36 | backend/evidence/2026-12-17-journey-2.md:28, backend/evidence/2026-12-17-journey-2.md:35, backend/evidence/2026-12-17-journey-2.md:365, backend/evidence/2026-12-17-journey-2.md:379, backend/evidence/2026-12-17-journey-3.md:281, backend/evidence/2026-12-17-journey-3.md:382, backend/evidence/2026-12-17-journey-4.md:36, backend/evidence/2026-12-17-journey-4.md:37, backend/evidence/2026-12-17-journey-4.md:85, backend/evidence/2026-12-17-journey-4.md:446 |
| 38 | 개정됨 → 새 36-38 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:49, backend/evidence/2026-12-18-journey-5.md:313, backend/evidence/2026-12-18-journey-5.md:356, backend/spring-migration-impact.md:126 |
| 58-85 | 개정됨 → 새 58-74 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:8 |
| 60 | 개정됨 → 새 60 | backend/evidence/2026-12-17-journey-2.md:37, backend/evidence/2026-12-17-journey-2.md:361, backend/evidence/2026-12-17-journey-3.md:358 |
| 60-78 | 개정됨 → 새 59-74 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:10 |
| 65 | 개정됨 → 새 64 | backend/evidence/2026-12-18-journey-5.md:24, backend/evidence/2026-12-18-journey-7.md:90 |
| 65-68 | 개정됨 → 새 64-70 (개정) | backend/evidence/2026-12-18-journey-5.md:70 |
| 65-79 | 개정됨 → 새 64-74 (같음·개정) | backend/evidence/2026-12-18-journey-5.md:14, backend/evidence/2026-12-18-journey-5.md:46, backend/evidence/2026-12-18-journey-7.md:87 |
| 65-85 | 개정됨 → 새 64-74 (같음·개정) | backend/evidence/2026-12-18-journey-7.md:144 |
| 66 | 개정됨 → 새 64-70 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:25, backend/evidence/2026-12-18-journey-5.md:53, backend/evidence/2026-12-18-journey-5.md:79, backend/evidence/2026-12-18-journey-5.md:176, backend/evidence/2026-12-18-journey-5.md:351 |
| 68 | 개정됨 → 새 64-70 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:29, backend/evidence/2026-12-18-journey-5.md:167 |
| 74 | 개정됨 → 새 74 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:56, backend/evidence/2026-12-18-journey-5.md:315, backend/evidence/2026-12-18-journey-5.md:352, backend/evidence/2026-12-18-journey-7.md:88 |
| 74-79 | 개정됨 → 새 74 (개정) | backend/evidence/2026-12-18-journey-5.md:71 |
| 75 | 개정됨 → 새 74 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:368, backend/evidence/2026-12-17-journey-2.md:36, backend/evidence/2026-12-17-journey-2.md:366, backend/evidence/2026-12-17-journey-3.md:27, backend/evidence/2026-12-17-journey-3.md:42, backend/evidence/2026-12-17-journey-3.md:349, backend/evidence/2026-12-17-journey-3.md:350, backend/evidence/2026-12-17-journey-3.md:370, backend/evidence/2026-12-17-journey-3.md:388, backend/evidence/2026-12-17-journey-4.md:152, backend/evidence/2026-12-17-journey-4.md:348, backend/evidence/2026-12-17-journey-4.md:479, backend/evidence/2026-12-17-journey-4.md:489, backend/evidence/2026-12-18-journey-5.md:384, backend/evidence/2026-12-18-journey-6.md:86, backend/evidence/2026-12-18-journey-6.md:348, backend/evidence/2026-12-18-journey-6.md:383 |
| 76 | 개정됨 → 새 74 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:384, backend/evidence/2026-12-18-journey-6.md:383 |
| 76-79 | 개정됨 → 새 74 (개정) | backend/evidence/2026-12-18-journey-10.md:15, backend/evidence/2026-12-18-journey-10.md:23 |
| 77 | 개정됨 → 새 74 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-2.md:36, backend/evidence/2026-12-17-journey-2.md:363, backend/evidence/2026-12-18-journey-5.md:384, backend/evidence/2026-12-18-journey-6.md:37, backend/evidence/2026-12-18-journey-6.md:86, backend/evidence/2026-12-18-journey-6.md:383, backend/evidence/2026-12-18-journey-6.md:439, backend/evidence/2026-12-18-journey-7.md:143 |
| 78 | 개정됨 → 새 74 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-6.md:32, backend/evidence/2026-12-18-journey-6.md:85, backend/evidence/2026-12-18-journey-6.md:364 |
| 83 | 개정됨 → 새 74 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:27, backend/evidence/2026-12-18-journey-5.md:28, backend/evidence/2026-12-18-journey-5.md:29, backend/evidence/2026-12-18-journey-5.md:32, backend/evidence/2026-12-18-journey-5.md:86, backend/evidence/2026-12-18-journey-5.md:353 |
| 85 | 개정됨 → 새 74 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:27, backend/evidence/2026-12-18-journey-5.md:28, backend/evidence/2026-12-18-journey-5.md:32, backend/evidence/2026-12-18-journey-5.md:40, backend/evidence/2026-12-18-journey-5.md:72, backend/evidence/2026-12-18-journey-5.md:81, backend/evidence/2026-12-18-journey-5.md:283, backend/evidence/2026-12-18-journey-5.md:311, backend/evidence/2026-12-18-journey-5.md:353 |
| 91-114 | 개정됨 → 새 80-103 (같음·개정) | backend/spring-migration-impact.md:126 |
| 97 | 86 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:33 |
| 98 | 개정됨 → 새 87 | backend/evidence/2026-12-17-journey-2.md:34 |
| 99 | 개정됨 → 새 88 | backend/evidence/2026-12-17-journey-2.md:362, backend/evidence/2026-12-17-journey-2.md:411, backend/evidence/2026-12-17-journey-3.md:26, backend/evidence/2026-12-17-journey-3.md:27, backend/evidence/2026-12-17-journey-3.md:29, backend/evidence/2026-12-17-journey-3.md:30, backend/evidence/2026-12-17-journey-3.md:31, backend/evidence/2026-12-17-journey-3.md:42, backend/evidence/2026-12-17-journey-3.md:50, backend/evidence/2026-12-17-journey-3.md:75, backend/evidence/2026-12-17-journey-3.md:133, backend/evidence/2026-12-17-journey-3.md:349, backend/evidence/2026-12-17-journey-3.md:356, backend/evidence/2026-12-17-journey-3.md:357, backend/evidence/2026-12-17-journey-4.md:49, backend/evidence/2026-12-17-journey-4.md:445 |
| 100 | 89 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:363 |
| 103 | 개정됨 → 새 92 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:26, backend/evidence/2026-12-17-journey-3.md:27, backend/evidence/2026-12-17-journey-3.md:42, backend/evidence/2026-12-17-journey-3.md:124, backend/evidence/2026-12-17-journey-3.md:349, backend/evidence/2026-12-17-journey-3.md:351, backend/evidence/2026-12-17-journey-3.md:354, backend/evidence/2026-12-17-journey-3.md:370, backend/evidence/2026-12-17-journey-3.md:388, backend/evidence/2026-12-17-journey-4.md:479 |
| 105 | 94 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:25, backend/evidence/2026-12-17-journey-3.md:131, backend/evidence/2026-12-17-journey-3.md:359, backend/evidence/2026-12-18-journey-8.md:8 |
| 109 | 개정됨 → 새 98 | backend/evidence/2026-12-17-journey-3.md:32 |
| 117 | 106 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:173, admin-web/backend-requests.md:175, admin-web/backend-requests.md:192, admin-web/backend-requests.md:221, admin-web/backend-requests.md:319, admin-web/screen-flows.md:547, admin-web/screen-specs-app-admin.md:57, admin-web/screen-specs-app-admin.md:100, admin-web/screen-specs-app-admin.md:104, admin-web/screen-specs-app-admin.md:106, admin-web/screen-specs-app-admin.md:267, admin-web/screen-specs-app-admin.md:268, admin-web/screen-specs-app-admin.md:289, admin-web/screen-specs-app-admin.md:666, admin-web/screen-specs-app-admin.md:723, admin-web/screen-specs-app-admin.md:819, admin-web/screen-specs-app-admin.md:824, admin-web/screen-specs-common.md:213, backend/evidence/2026-12-17-journey-4.md:31, backend/evidence/2026-12-17-journey-4.md:52, backend/evidence/2026-12-17-journey-4.md:339, backend/evidence/2026-12-17-journey-4.md:452, backend/evidence/2026-12-17-journey-4.md:459, backend/evidence/2026-12-17-journey-4.md:492 |
| 119-124 | 개정됨 → 새 108-113 (같음·개정) | admin-web/backend-requests.md:240, admin-web/screen-specs-app-admin.md:85, admin-web/screen-specs-app-admin.md:829 |
| 121 | 110 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:29, backend/evidence/2026-12-17-journey-2.md:367 |
| 122 | 111 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:173, admin-web/backend-requests.md:195, admin-web/backend-requests.md:220, admin-web/backend-requests.md:239, admin-web/screen-specs-app-admin.md:58, admin-web/screen-specs-app-admin.md:64, admin-web/screen-specs-app-admin.md:101, admin-web/screen-specs-app-admin.md:188, admin-web/screen-specs-app-admin.md:210, admin-web/screen-specs-app-admin.md:227, admin-web/screen-specs-app-admin.md:233, admin-web/screen-specs-app-admin.md:246, admin-web/screen-specs-app-admin.md:288, admin-web/screen-specs-app-admin.md:315, admin-web/screen-specs-app-admin.md:328, admin-web/screen-specs-app-admin.md:666, admin-web/screen-specs-app-admin.md:676, admin-web/screen-specs-app-admin.md:819, admin-web/screen-specs-app-admin.md:826, admin-web/screen-specs-app-admin.md:827, backend/evidence/2026-12-17-journey-4.md:31, backend/evidence/2026-12-17-journey-4.md:80, backend/evidence/2026-12-17-journey-4.md:459 |
| 123 | 개정됨 → 새 112 | admin-web/backend-requests.md:174, admin-web/backend-requests.md:181, admin-web/backend-requests.md:219, admin-web/backend-requests.md:221, admin-web/screen-flows.md:140, admin-web/screen-flows.md:544, admin-web/screen-flows.md:547, admin-web/screen-flows.md:558, admin-web/screen-flows.md:811, admin-web/screen-flows.md:813, admin-web/screen-specs-app-admin.md:59, admin-web/screen-specs-app-admin.md:98, admin-web/screen-specs-app-admin.md:99, admin-web/screen-specs-app-admin.md:530, admin-web/screen-specs-app-admin.md:538, admin-web/screen-specs-app-admin.md:554, admin-web/screen-specs-app-admin.md:572, admin-web/screen-specs-app-admin.md:588, admin-web/screen-specs-app-admin.md:641, admin-web/screen-specs-app-admin.md:700, admin-web/screen-specs-app-admin.md:710, admin-web/screen-specs-app-admin.md:721, admin-web/screen-specs-app-admin.md:820, admin-web/screen-specs-app-admin.md:821, admin-web/screen-specs-app-admin.md:822, backend/evidence/2026-12-17-journey-4.md:32, backend/evidence/2026-12-17-journey-4.md:81, backend/evidence/2026-12-17-journey-4.md:152, backend/evidence/2026-12-17-journey-4.md:348, backend/evidence/2026-12-17-journey-4.md:450, backend/evidence/2026-12-17-journey-4.md:459, backend/evidence/2026-12-17-journey-4.md:460, backend/evidence/2026-12-17-journey-4.md:488, backend/evidence/2026-12-17-journey-4.md:489 |
| 124 | 113 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:30, backend/evidence/2026-12-17-journey-2.md:367 |
| 130-171 | 119-160 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-8.md:8 |
| 136 | 125 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:33, backend/evidence/2026-12-17-journey-4.md:457 |
| 137 | 126 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:34, backend/evidence/2026-12-17-journey-4.md:149 |
| 139-143 | 128-132 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 142 | 131 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:35, backend/evidence/2026-12-17-journey-4.md:82, backend/evidence/2026-12-17-journey-4.md:458 |
| 192 | 181 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:238, admin-web/backend-requests.md:329, admin-web/screen-flows.md:500, admin-web/screen-flows.md:501, admin-web/screen-flows.md:503, admin-web/screen-specs-account-settings.md:207, admin-web/screen-specs-account-settings.md:214, admin-web/screen-specs-account-settings.md:215, admin-web/screen-specs-account-settings.md:228, admin-web/screen-specs-account-settings.md:238, admin-web/screen-specs-account-settings.md:251, admin-web/screen-specs-account-settings.md:254, admin-web/screen-specs-account-settings.md:263, admin-web/screen-specs-account-settings.md:274, admin-web/screen-specs-account-settings.md:383 |
| 194 | 183 (내용 같음, 줄만 이동) | admin-web/screen-specs-account-settings.md:225 |
| 201-230 | 개정됨 → 새 190-219 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:13 |
| 206-207 | 195-196 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 220 | 209 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:29, backend/evidence/2026-12-18-journey-6.md:84, backend/evidence/2026-12-18-journey-6.md:346 |
| 226 | 215 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:32 |
| 240 | 229 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 254 | 243 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:83 |
| 257-275 | 246-264 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 259 | 248 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:83 |
| 259-271 | 248-260 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:30, backend/evidence/2026-12-18-journey-6.md:345 |
| 265 | 254 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:83, backend/evidence/2026-12-18-journey-6.md:418 |
| 271 | 260 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:83 |
| 273 | 262 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:325 |
| 290 | 279 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:35, backend/evidence/2026-12-18-journey-6.md:86, backend/evidence/2026-12-18-journey-6.md:87, backend/evidence/2026-12-18-journey-6.md:107, backend/evidence/2026-12-18-journey-6.md:340, backend/evidence/2026-12-18-journey-6.md:439 |
| 312 | 296 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:33, backend/evidence/2026-12-18-journey-6.md:79, backend/evidence/2026-12-18-journey-6.md:343, backend/evidence/2026-12-18-journey-6.md:357 |
| 314 | 개정됨 → 새 298 | backend/evidence/2026-12-18-journey-6.md:72, backend/evidence/2026-12-18-journey-6.md:363 |
| 316-325 | 300-309 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:344 |
| 319 | 303 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:81, backend/evidence/2026-12-18-journey-6.md:323 |
| 320-321 | 304-305 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:13 |
| 322 | 306 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:357 |
| 323 | 307 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:81, backend/evidence/2026-12-18-journey-6.md:323 |
| 324 | 308 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:72, backend/evidence/2026-12-18-journey-6.md:363 |
| 327 | 311 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:33, backend/evidence/2026-12-18-journey-6.md:34, backend/evidence/2026-12-18-journey-6.md:66, backend/evidence/2026-12-18-journey-6.md:82, backend/evidence/2026-12-18-journey-6.md:95, backend/evidence/2026-12-18-journey-6.md:311, backend/evidence/2026-12-18-journey-6.md:320, backend/evidence/2026-12-18-journey-6.md:437 |
| 329-339 | 개정됨 → 새 313-323 (같음·개정) | backend/spring-migration-impact.md:126 |
| 333-336 | 개정됨 → 새 317-320 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:36 |
| 335 | 319 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:341, backend/evidence/2026-12-18-journey-6.md:362 |
| 336 | 320 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:341 |
| 338 | 개정됨 → 새 322 | backend/evidence/2026-12-18-journey-6.md:68, backend/evidence/2026-12-18-journey-6.md:365 |
| 342-361 | 개정됨 → 새 326-346 (같음·개정·삭제) | backend/spring-migration-impact.md:126 |
| 344 | 개정됨 → 새 328 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:48, backend/spring-migration-impact.md:239 |
| 348-349 | 개정됨 → 새 332 (같음·삭제) | backend/evidence/2026-12-18-journey-7.md:144 |
| 349 | 332 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:32, backend/evidence/2026-12-18-journey-6.md:347, backend/evidence/2026-12-18-journey-7.md:90 |
| 351-352 | 334-335 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 352 | 335 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:17 |
| 366 | 351 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:25 |
| 370 | 개정됨 → 새 355 | backend/evidence/2026-12-17-journey-3.md:33, backend/evidence/2026-12-17-journey-4.md:38 |
| 374 | 359 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:38 |
| 389-390 | 개정됨 → 새 373-375 (개정) | backend/evidence/2026-12-18-journey-10.md:15 |
| 390 | 개정됨 → 새 373-375 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:25, backend/evidence/2026-12-18-journey-5.md:38 |
| 392 | 377 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:10 |
| 399 | 개정됨 → 새 384 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:24, backend/evidence/2026-12-18-journey-5.md:27, backend/evidence/2026-12-18-journey-5.md:28, backend/evidence/2026-12-18-journey-5.md:29, backend/evidence/2026-12-18-journey-5.md:32, backend/evidence/2026-12-18-journey-5.md:39 |
| 439 | 개정됨 → 새 449-451 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:26, backend/evidence/2026-12-18-journey-5.md:30, backend/evidence/2026-12-18-journey-5.md:354 |
| 440 | 개정됨 → 새 451 | backend/evidence/2026-12-18-journey-5.md:31, backend/evidence/2026-12-18-journey-5.md:349, backend/evidence/2026-12-18-journey-6.md:338 |

## 06 · `docs/backend/06-security.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 9-37 | 개정됨 → 새 9-31 (같음·개정) | backend/spring-migration-impact.md:127 |
| 11 | 개정됨 → 새 11 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:315 |
| 16 | 개정됨 → 새 16 | admin-web/screen-specs-app-admin.md:823 |
| 17-20 | 개정됨 → 새 17-20 (같음·개정) | admin-web/screen-flows.md:91, admin-web/screen-flows.md:136 |
| 22 | 개정됨 → 새 22-26 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-2.md:28, backend/evidence/2026-12-17-journey-2.md:35, backend/evidence/2026-12-17-journey-2.md:365, backend/evidence/2026-12-17-journey-4.md:36, backend/evidence/2026-12-17-journey-4.md:66, backend/evidence/2026-12-17-journey-4.md:446, backend/evidence/2026-12-17-journey-4.md:491 |
| 23 | 개정됨 → 새 23 | admin-web/backend-requests.md:182, admin-web/backend-requests.md:183, admin-web/backend-requests.md:314, admin-web/screen-specs-account-settings.md:390, admin-web/screen-specs-app-admin.md:84, admin-web/screen-specs-app-admin.md:687, admin-web/screen-specs-app-admin.md:700, admin-web/screen-specs-app-admin.md:821, admin-web/screen-specs-app-admin.md:822, admin-web/screen-specs-app-admin.md:823, admin-web/screen-specs-app-admin.md:824, backend/evidence/2026-12-17-journey-3.md:36, backend/evidence/2026-12-17-journey-3.md:330, backend/evidence/2026-12-17-journey-4.md:36, backend/evidence/2026-12-17-journey-4.md:49, backend/evidence/2026-12-17-journey-4.md:66, backend/evidence/2026-12-17-journey-4.md:147, backend/evidence/2026-12-17-journey-4.md:270, backend/evidence/2026-12-17-journey-4.md:434, backend/evidence/2026-12-17-journey-4.md:445 |
| 24 | 개정됨 → 새 24 | backend/evidence/2026-12-17-journey-3.md:26, backend/evidence/2026-12-17-journey-3.md:28, backend/evidence/2026-12-17-journey-3.md:29, backend/evidence/2026-12-17-journey-3.md:30, backend/evidence/2026-12-17-journey-4.md:445 |
| 25 | 개정됨 → 새 25 | backend/evidence/2026-12-17-journey-2.md:33, backend/evidence/2026-12-17-journey-2.md:346, backend/evidence/2026-12-17-journey-3.md:339 |
| 26 | 개정됨 → 새 22-26 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:321, admin-web/screen-flows.md:107, admin-web/screen-flows.md:135, admin-web/screen-specs-account-settings.md:386, backend/evidence/2026-12-17-journey-4.md:42, backend/evidence/2026-12-17-journey-4.md:56, backend/evidence/2026-12-17-journey-4.md:423, backend/spring-migration-impact.md:230 |
| 42-48 | 개정됨 → 새 36-42 (같음·개정) | backend/spring-migration-impact.md:127, backend/spring-migration-impact.md:315 |
| 44 | 개정됨 → 새 38-41 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-cloud-compare.md:244, backend/evidence/2026-12-17-cloud-compare.md:253, backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379, backend/evidence/2026-12-17-journey-4.md:88, backend/evidence/2026-12-18-journey-6.md:110 |
| 45 | 개정됨 → 새 39 | backend/evidence/2026-12-17-first-migration.md:369, backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379, backend/evidence/2026-12-17-journey-2.md:359 |
| 46 | 개정됨 → 새 40 | backend/evidence/2026-12-17-cloud-compare.md:244, backend/evidence/2026-12-17-cloud-compare.md:253, backend/evidence/2026-12-17-first-migration.md:77, backend/evidence/2026-12-17-first-migration.md:144, backend/evidence/2026-12-17-first-migration.md:288, backend/evidence/2026-12-17-first-migration.md:314, backend/evidence/2026-12-17-first-migration.md:343, backend/evidence/2026-12-17-first-migration.md:363, backend/evidence/2026-12-17-first-migration.md:373, backend/evidence/2026-12-17-journey-2.md:77, backend/evidence/2026-12-17-journey-2.md:269, backend/evidence/2026-12-17-journey-2.md:287, backend/evidence/2026-12-17-journey-2.md:378, backend/evidence/2026-12-17-journey-3.md:71, backend/evidence/2026-12-17-journey-3.md:72, backend/evidence/2026-12-17-journey-3.md:277, backend/evidence/2026-12-17-journey-3.md:280, backend/evidence/2026-12-17-journey-4.md:40, backend/evidence/2026-12-17-journey-4.md:61, backend/evidence/2026-12-17-journey-4.md:65, backend/evidence/2026-12-17-journey-4.md:87, backend/evidence/2026-12-17-journey-4.md:328, backend/evidence/2026-12-17-journey-4.md:348, backend/evidence/2026-12-17-journey-4.md:350, backend/evidence/2026-12-17-journey-4.md:351, backend/evidence/2026-12-17-journey-4.md:355, backend/evidence/2026-12-17-journey-4.md:362, backend/evidence/2026-12-17-journey-4.md:451, backend/evidence/2026-12-17-journey-4.md:487, backend/evidence/2026-12-17-journey-4.md:505, backend/evidence/2026-12-18-journey-6.md:73, backend/evidence/2026-12-18-journey-6.md:314, backend/evidence/2026-12-18-journey-6.md:368 |
| 47 | 개정됨 → 새 38-41 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-cloud-compare.md:244, backend/evidence/2026-12-17-cloud-compare.md:253, backend/evidence/2026-12-17-first-migration.md:375, backend/evidence/2026-12-17-journey-4.md:448 |
| 51-66 | 개정됨 → 새 45-63 (같음·개정) | backend/evidence/2026-12-17-journey-2.md:358, backend/evidence/2026-12-17-journey-2.md:377 |
| 51-67 | 개정됨 → 새 45-64 (같음·개정) | backend/spring-migration-impact.md:127, backend/spring-migration-impact.md:310 |
| 55-58 | 개정됨 → 새 49-59 (같음·개정) | backend/evidence/2026-12-17-first-migration.md:237 |
| 55-60 | 개정됨 → 새 49-59 (같음·개정) | backend/evidence/2026-12-17-first-migration.md:362 |
| 55-63 | 개정됨 → 새 49-59 (같음·개정) | backend/evidence/2026-12-17-journey-4.md:447, backend/evidence/2026-12-18-journey-6.md:349 |
| 56-58 | 개정됨 → 새 50-59 (같음·개정) | backend/evidence/2026-12-17-first-migration.md:373 |
| 58 | 개정됨 → 새 51-59 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-4.md:65 |
| 59 | 개정됨 → 새 51-59 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-4.md:65 |
| 60 | 개정됨 → 새 51-59 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:241, backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:373, backend/evidence/2026-12-17-first-migration.md:379, backend/evidence/2026-12-17-journey-4.md:65 |
| 61 | 개정됨 → 새 51-59 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:26, backend/evidence/2026-12-17-journey-3.md:67, backend/evidence/2026-12-17-journey-3.md:360 |
| 65 | 개정됨 → 새 61-63 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-2.md:269, backend/evidence/2026-12-17-journey-2.md:287 |
| 70-80 | 개정됨 → 새 67-79 (같음·개정) | backend/spring-migration-impact.md:127, backend/spring-migration-impact.md:313 |
| 83-98 | 개정됨 → 새 82-99 (같음·개정) | backend/spring-migration-impact.md:127, backend/spring-migration-impact.md:314 |
| 87 | 개정됨 → 새 86-88 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:364, backend/evidence/2026-12-17-journey-4.md:463 |
| 103 | 개정됨 → 새 104 | backend/evidence/2026-12-17-journey-2.md:26, backend/evidence/2026-12-18-journey-6.md:415, backend/evidence/2026-12-18-journey-6.md:427, backend/evidence/2026-12-18-journey-6.md:430 |
| 104 | 개정됨 → 새 105 | admin-web/backend-requests.md:253, admin-web/screen-specs-announcements.md:27, admin-web/screen-specs-announcements.md:62, admin-web/screen-specs-announcements.md:72, admin-web/screen-specs-announcements.md:78, admin-web/screen-specs-announcements.md:169, admin-web/screen-specs-announcements.md:194 |
| 105 | 106 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:414, backend/evidence/2026-12-18-journey-6.md:427 |
| 106 | 개정됨 → 새 107 | backend/evidence/2026-12-17-journey-4.md:107 |
| 108 | 개정됨 → 새 109 | backend/evidence/2026-12-17-journey-2.md:379 |
| 108-109 | 개정됨 → 새 109-110 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:102 |
| 109 | 110 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:17, backend/evidence/2026-12-17-journey-2.md:52, backend/evidence/2026-12-17-journey-2.md:90, backend/evidence/2026-12-17-journey-2.md:152, backend/evidence/2026-12-17-journey-2.md:377, backend/evidence/2026-12-17-journey-2.md:379, backend/evidence/2026-12-17-journey-3.md:382, backend/evidence/2026-12-17-journey-4.md:57, backend/evidence/2026-12-18-journey-6.md:88, backend/evidence/2026-12-18-journey-6.md:89, backend/evidence/2026-12-18-journey-6.md:368 |
| 109-110 | 개정됨 → 새 110-111 (같음·개정) | backend/evidence/2026-12-18-journey-7.md:145 |
| 109-126 | 개정됨 → 새 110-127 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:9 |
| 110 | 개정됨 → 새 111 | backend/evidence/2026-12-17-journey-4.md:57, backend/evidence/2026-12-17-journey-4.md:81, backend/evidence/2026-12-17-journey-4.md:454, backend/evidence/2026-12-18-journey-6.md:88 |
| 114 | 115 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:52, backend/evidence/2026-12-17-journey-2.md:209, backend/evidence/2026-12-17-journey-2.md:377 |
| 118 | 119 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:52, backend/evidence/2026-12-17-journey-2.md:377, backend/evidence/2026-12-17-journey-4.md:33, backend/evidence/2026-12-17-journey-4.md:86, backend/evidence/2026-12-17-journey-4.md:113, backend/evidence/2026-12-17-journey-4.md:455 |
| 121 | 122 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:82 |
| 123 | 124 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:375, backend/evidence/2026-12-17-journey-4.md:30, backend/evidence/2026-12-17-journey-4.md:34, backend/evidence/2026-12-17-journey-4.md:86, backend/evidence/2026-12-17-journey-4.md:116 |
| 123-125 | 124-126 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:364 |
| 124 | 125 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:375 |
| 125 | 126 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:365, backend/evidence/2026-12-17-first-migration.md:379 |
| 126 | 개정됨 → 새 127 | backend/evidence/2026-12-17-journey-2.md:52, backend/evidence/2026-12-17-journey-2.md:377, backend/evidence/2026-12-17-journey-2.md:397, backend/evidence/2026-12-17-journey-3.md:100, backend/evidence/2026-12-17-journey-4.md:85, backend/evidence/2026-12-17-journey-4.md:127 |
| 128-177 | 개정됨 → 새 129-180 (같음·개정) | backend/spring-migration-impact.md:127 |
| 132 | 개정됨 → 새 133 | backend/evidence/2026-12-17-journey-3.md:42, backend/evidence/2026-12-17-journey-3.md:72, backend/evidence/2026-12-17-journey-3.md:280, backend/evidence/2026-12-17-journey-3.md:361, backend/evidence/2026-12-17-journey-4.md:82, backend/evidence/2026-12-17-journey-4.md:450, backend/evidence/2026-12-17-journey-4.md:462, backend/evidence/2026-12-17-journey-4.md:488 |
| 132-176 | 개정됨 → 새 133-179 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:9 |
| 133 | 134 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:25, backend/evidence/2026-12-17-journey-3.md:73, backend/evidence/2026-12-17-journey-3.md:280, backend/evidence/2026-12-17-journey-3.md:361 |
| 134 | 135 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:24, backend/evidence/2026-12-17-journey-3.md:74, backend/evidence/2026-12-17-journey-3.md:361 |
| 135 | 136 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:315, admin-web/screen-specs-app-admin.md:824, backend/evidence/2026-12-17-journey-4.md:27, backend/evidence/2026-12-17-journey-4.md:81, backend/evidence/2026-12-17-journey-4.md:428 |
| 135-136 | 136-137 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:248, admin-web/screen-flows.md:204, admin-web/screen-flows.md:685, admin-web/screen-specs-common.md:340, admin-web/screen-specs-common.md:360 |
| 135-139 | 136-140 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:462 |
| 136 | 137 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:94, admin-web/screen-flows.md:118, admin-web/screen-specs-app-admin.md:334, backend/evidence/2026-12-17-journey-4.md:26, backend/evidence/2026-12-17-journey-4.md:80, backend/evidence/2026-12-17-journey-4.md:428 |
| 136-139 | 137-140 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:86 |
| 137 | 138 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:82 |
| 137-139 | 138-140 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:29 |
| 138 | 139 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:82 |
| 142 | 143 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:689, admin-web/screen-flows.md:771, admin-web/screen-specs-account-settings.md:215, admin-web/screen-specs-account-settings.md:282, admin-web/screen-specs-account-settings.md:302, admin-web/screen-specs-app-admin.md:220, backend/evidence/2026-12-17-journey-4.md:80 |
| 142-144 | 143-145 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:28, backend/evidence/2026-12-17-journey-4.md:462 |
| 143 | 144 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:412, admin-web/screen-specs-class-templates.md:46, admin-web/screen-specs-class-templates.md:86, admin-web/screen-specs-class-templates.md:278, admin-web/screen-specs-classes.md:327, admin-web/screen-specs-classes.md:346, admin-web/screen-specs-members.md:308 |
| 144 | 145 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:457 |
| 145-150 | 146-151 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:11 |
| 148 | 149 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:233, backend/evidence/2026-12-18-journey-10.md:13 |
| 149 | 150 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:29, backend/evidence/2026-12-18-journey-6.md:351 |
| 150 | 151 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:30, backend/evidence/2026-12-18-journey-6.md:351 |
| 151 | 152 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:95, admin-web/screen-flows.md:119, admin-web/screen-specs-announcements.md:96, admin-web/screen-specs-announcements.md:97, admin-web/screen-specs-announcements.md:110, admin-web/screen-specs-announcements.md:143, admin-web/screen-specs-announcements.md:162 |
| 152 | 153 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:30, backend/evidence/2026-12-17-journey-4.md:86, backend/evidence/2026-12-17-journey-4.md:462, backend/evidence/2026-12-18-journey-6.md:33 |
| 152-155 | 153-156 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:106, backend/evidence/2026-12-18-journey-6.md:350 |
| 153 | 154 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:34, backend/evidence/2026-12-18-journey-6.md:95, backend/evidence/2026-12-18-journey-6.md:437 |
| 154 | 155 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:35, backend/evidence/2026-12-18-journey-6.md:77, backend/evidence/2026-12-18-journey-6.md:107 |
| 155 | 156 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:33 |
| 156 | 157 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:379, backend/evidence/2026-12-17-journey-3.md:31, backend/evidence/2026-12-17-journey-3.md:75, backend/evidence/2026-12-17-journey-3.md:280, backend/evidence/2026-12-17-journey-3.md:361 |
| 157 | 개정됨 → 새 158 | backend/evidence/2026-12-18-journey-7.md:145 |
| 158 | 개정됨 → 새 158-159 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-4.md:450, backend/evidence/2026-12-17-journey-4.md:488 |
| 159 | 160 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:26 |
| 161 | 개정됨 → 새 161-165 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-app-admin.md:823, backend/evidence/2026-12-17-journey-3.md:42, backend/evidence/2026-12-17-journey-4.md:81, backend/evidence/2026-12-17-journey-4.md:450 |
| 162 | 개정됨 → 새 161-165 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:76, backend/evidence/2026-12-17-journey-3.md:102, backend/evidence/2026-12-17-journey-4.md:27, backend/evidence/2026-12-17-journey-4.md:57, backend/evidence/2026-12-17-journey-4.md:81, backend/evidence/2026-12-17-journey-4.md:123, backend/evidence/2026-12-17-journey-4.md:453 |
| 166 | 169 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:102 |
| 170 | 개정됨 → 새 173 | backend/evidence/2026-12-17-journey-3.md:24, backend/evidence/2026-12-17-journey-3.md:94, backend/evidence/2026-12-17-journey-3.md:362, backend/evidence/2026-12-17-journey-4.md:57, backend/evidence/2026-12-17-journey-4.md:81 |
| 173-175 | 176-178 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:11 |
| 174 | 177 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:13, backend/evidence/2026-12-18-journey-10.md:102 |
| 175 | 178 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:82, backend/evidence/2026-12-18-journey-6.md:89, backend/evidence/2026-12-18-journey-6.md:90, backend/evidence/2026-12-18-journey-6.md:107, backend/evidence/2026-12-18-journey-6.md:350, backend/evidence/2026-12-18-journey-6.md:368, backend/evidence/2026-12-18-journey-6.md:412, backend/evidence/2026-12-18-journey-6.md:424, backend/evidence/2026-12-18-journey-6.md:425, backend/evidence/2026-12-18-journey-6.md:426, backend/evidence/2026-12-18-journey-6.md:427 |
| 176 | 개정됨 → 새 179 | backend/evidence/2026-12-18-journey-6.md:413, backend/evidence/2026-12-18-journey-6.md:424, backend/evidence/2026-12-18-journey-6.md:425, backend/evidence/2026-12-18-journey-6.md:426, backend/evidence/2026-12-18-journey-6.md:427, backend/evidence/2026-12-18-journey-6.md:430, backend/evidence/2026-12-18-journey-7.md:145 |
| 184 | 개정됨 → 새 187 | backend/evidence/2026-12-17-journey-2.md:35, backend/evidence/2026-12-17-journey-2.md:52, backend/evidence/2026-12-17-journey-2.md:365, backend/evidence/2026-12-17-journey-2.md:377, backend/evidence/2026-12-17-journey-2.md:397, backend/evidence/2026-12-17-journey-3.md:78, backend/evidence/2026-12-17-journey-3.md:100, backend/evidence/2026-12-17-journey-3.md:281, backend/evidence/2026-12-17-journey-3.md:363, backend/evidence/2026-12-17-journey-4.md:85, backend/evidence/2026-12-17-journey-4.md:127, backend/evidence/2026-12-17-journey-4.md:461 |
| 185 | 개정됨 → 새 188 | backend/evidence/2026-12-17-journey-3.md:81 |
| 186 | 개정됨 → 새 189 | backend/evidence/2026-12-17-journey-4.md:33, backend/evidence/2026-12-17-journey-4.md:35, backend/evidence/2026-12-17-journey-4.md:59, backend/evidence/2026-12-17-journey-4.md:82, backend/evidence/2026-12-17-journey-4.md:455, backend/evidence/2026-12-18-journey-6.md:77, backend/evidence/2026-12-18-journey-6.md:349, backend/evidence/2026-12-18-journey-7.md:145 |
| 186-187 | 개정됨 → 새 189-190 (개정) | backend/evidence/2026-12-18-journey-8.md:9 |
| 187 | 개정됨 → 새 190 | backend/evidence/2026-12-17-journey-3.md:78, backend/evidence/2026-12-17-journey-3.md:281 |
| 198 | 201 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:26, backend/evidence/2026-12-17-journey-3.md:30, backend/evidence/2026-12-17-journey-3.md:357 |
| 200 | 203 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:33 |
| 202 | 205 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:34, backend/evidence/2026-12-17-journey-4.md:149 |
| 212 | 215 (내용 같음, 줄만 이동) | admin-web/screen-specs-announcements.md:27, admin-web/screen-specs-announcements.md:78, admin-web/screen-specs-announcements.md:169 |
| 218 | 221 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-8.md:9 |
| 219-221 | 222-224 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:364 |
| 220 | 223 (내용 같음, 줄만 이동) | admin-web/screen-specs-account-settings.md:203, admin-web/screen-specs-account-settings.md:282 |
| 222-226 | 225-229 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:11 |
| 224 | 227 (내용 같음, 줄만 이동) | admin-web/screen-specs-announcements.md:110, admin-web/screen-specs-announcements.md:143 |
| 234 | 237 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:289, admin-web/screen-specs-members.md:58, backend/evidence/2026-12-17-journey-4.md:35, backend/evidence/2026-12-17-journey-4.md:82 |
| 235 | 238 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:291, admin-web/screen-specs-members.md:144, admin-web/screen-specs-members.md:181, admin-web/screen-specs-members.md:334 |
| 236 | 239 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:367, backend/evidence/2026-12-17-first-migration.md:368, backend/evidence/2026-12-17-first-migration.md:379 |
| 237-251 | 개정됨 → 새 240-254 (같음·개정) | backend/evidence/2026-12-18-journey-7.md:145 |
| 247-249 | 249-251 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-8.md:9 |
| 256 | 개정됨 → 새 257 | backend/evidence/2026-12-17-journey-3.md:77, backend/evidence/2026-12-17-journey-4.md:348, backend/evidence/2026-12-17-journey-4.md:449, backend/evidence/2026-12-17-journey-4.md:489, backend/evidence/2026-12-18-journey-6.md:348 |
| 259 | 개정됨 → 새 257-258 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:28, backend/evidence/2026-12-17-journey-3.md:43, backend/evidence/2026-12-17-journey-3.md:77, backend/evidence/2026-12-17-journey-3.md:355, backend/evidence/2026-12-17-journey-4.md:448 |
| 261 | 259 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:25, backend/evidence/2026-12-17-journey-3.md:71, backend/evidence/2026-12-17-journey-3.md:277, backend/evidence/2026-12-17-journey-3.md:359 |
| 264 | 262 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:13 |
| 266 | 264 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:29, backend/evidence/2026-12-18-journey-6.md:30, backend/evidence/2026-12-18-journey-6.md:351 |
| 267 | 265 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:46, backend/evidence/2026-12-18-journey-6.md:33, backend/evidence/2026-12-18-journey-6.md:77, backend/evidence/2026-12-18-journey-6.md:106 |
| 272-277 | 개정됨 → 새 270-274 (같음·개정) | backend/spring-migration-impact.md:127 |
| 276 | 개정됨 → 새 272-273 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-app-admin.md:823 |
| 278-297 | 개정됨 → 새 275-291 (같음·개정) | backend/spring-migration-impact.md:127 |
| 280 | 개정됨 → 새 277 | backend/evidence/2026-12-17-journey-4.md:83, backend/evidence/2026-12-17-journey-4.md:84 |
| 280-286 | 개정됨 → 새 277-283 (같음·개정) | admin-web/screen-flows.md:41 |
| 284 | 281 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:94, admin-web/screen-flows.md:118, admin-web/screen-flows.md:133, admin-web/screen-flows.md:542, backend/evidence/2026-12-17-journey-2.md:29, backend/evidence/2026-12-17-journey-2.md:30, backend/evidence/2026-12-17-journey-2.md:368, backend/evidence/2026-12-17-journey-4.md:31, backend/evidence/2026-12-17-journey-4.md:80, backend/evidence/2026-12-17-journey-4.md:83 |
| 285 | 개정됨 → 새 282 | backend/evidence/2026-12-17-journey-2.md:31, backend/evidence/2026-12-17-journey-2.md:360, backend/evidence/2026-12-17-journey-2.md:411 |
| 286 | 개정됨 → 새 283 | admin-web/screen-flows.md:93, admin-web/screen-flows.md:120, admin-web/screen-flows.md:133, admin-web/screen-flows.md:137, admin-web/screen-flows.md:225, admin-web/screen-flows.md:544, admin-web/screen-specs-app-admin.md:603, admin-web/screen-specs-app-admin.md:824, admin-web/screen-specs-common.md:379, backend/evidence/2026-12-17-journey-4.md:32, backend/evidence/2026-12-17-journey-4.md:84 |
| 305-309 | 개정됨 → 새 299-303 (개정) | backend/evidence/2026-12-18-journey-7.md:145 |
| 306 | 개정됨 → 새 300 | backend/evidence/2026-12-17-journey-3.md:352, backend/evidence/2026-12-17-journey-3.md:388, backend/evidence/2026-12-17-journey-4.md:479 |
| 307 | 개정됨 → 새 301 | admin-web/screen-flows.md:558, admin-web/screen-flows.md:570, admin-web/screen-flows.md:610, admin-web/screen-specs-app-admin.md:62, admin-web/screen-specs-app-admin.md:554, admin-web/screen-specs-app-admin.md:722, admin-web/screen-specs-common.md:205, backend/evidence/2026-12-17-journey-4.md:32, backend/evidence/2026-12-17-journey-4.md:153, backend/evidence/2026-12-17-journey-4.md:429 |
| 308-309 | 개정됨 → 새 302-303 (개정) | backend/evidence/2026-12-18-journey-7.md:89 |
| 309 | 개정됨 → 새 303 | backend/evidence/2026-12-18-journey-5.md:26, backend/evidence/2026-12-18-journey-5.md:65, backend/evidence/2026-12-18-journey-5.md:353, backend/evidence/2026-12-18-journey-9.md:11 |
| 313 | 307 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:252, admin-web/screen-flows.md:389, admin-web/screen-flows.md:687, admin-web/screen-specs-common.md:290, admin-web/screen-specs-members.md:83, admin-web/screen-specs-members.md:115 |
| 316 | 310 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:401, admin-web/screen-specs-members.md:169, admin-web/screen-specs-members.md:236 |
| 319 | 개정됨 → 새 313 | admin-web/screen-specs-app-admin.md:823 |
| 323-333 | 개정됨 → 새 317-327 (같음·개정) | backend/spring-migration-impact.md:127 |
| 329 | 개정됨 → 새 323-326 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-app-admin.md:823 |
| 337 | 331 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:90 |
| 338 | 332 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:33, backend/evidence/2026-12-18-journey-6.md:78, backend/evidence/2026-12-18-journey-6.md:106, backend/evidence/2026-12-18-journey-6.md:108 |
| 340 | 334 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-6.md:35, backend/evidence/2026-12-18-journey-6.md:107 |
| 347-352 | 개정됨 → 새 341-346 (같음·개정) | backend/spring-migration-impact.md:127 |
| 349-352 | 개정됨 → 새 343-346 (개정) | backend/spring-migration-impact.md:304 |
| 350 | 개정됨 → 새 344 | admin-web/screen-specs-common.md:138, admin-web/screen-specs-common.md:295, admin-web/screen-specs-members.md:301, backend/spring-migration-impact.md:245 |
| 351 | 개정됨 → 새 343-346 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:29, backend/spring-migration-impact.md:127, backend/spring-migration-impact.md:165 |
| 358-384 | 개정됨 → 새 352-378 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:11 |
| 363-367 | 개정됨 → 새 357-361 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:9 |
| 370-382 | 개정됨 → 새 364-376 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:13 |
| 382 | 개정됨 → 새 374-376 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:38 |
| 391 | 개정됨 → 새 385 | backend/evidence/2026-12-18-journey-5.md:39 |
| 397 | 392 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:823, backend/evidence/2026-12-18-journey-8.md:9 |
| 399 | 개정됨 → 새 394 | backend/evidence/2026-12-18-journey-5.md:40, backend/evidence/2026-12-18-journey-5.md:283 |
| 400 | 개정됨 → 새 395 | admin-web/backend-requests.md:321, admin-web/screen-flows.md:107, admin-web/screen-flows.md:135, admin-web/screen-specs-account-settings.md:386, backend/evidence/2026-12-18-journey-5.md:31, backend/evidence/2026-12-18-journey-5.md:349, backend/evidence/2026-12-18-journey-6.md:338 |

## 07 · `docs/backend/07-api-specification.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 13-29 | 개정됨 → 새 13-28 (같음·개정) | backend/spring-migration-impact.md:128 |
| 15-17 | 개정됨 → 새 15-20 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:416 |
| 17 | 개정됨 → 새 17-20 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:253, admin-web/screen-flows.md:35, admin-web/screen-specs-announcements.md:28, admin-web/screen-specs-announcements.md:72, admin-web/screen-specs-announcements.md:194, backend/spring-migration-impact.md:237 |
| 18 | 개정됨 → 새 17-20 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-2.md:26, backend/evidence/2026-12-17-journey-2.md:32, backend/spring-migration-impact.md:237 |
| 24 | 개정됨 → 새 23 | admin-web/backend-requests.md:182, admin-web/backend-requests.md:183, admin-web/backend-requests.md:184, admin-web/screen-flows.md:39, admin-web/screen-flows.md:92, admin-web/screen-flows.md:140, admin-web/screen-flows.md:571, admin-web/screen-flows.md:626, admin-web/screen-specs-account-settings.md:103, admin-web/screen-specs-account-settings.md:311, admin-web/screen-specs-account-settings.md:327, admin-web/screen-specs-account-settings.md:390, admin-web/screen-specs-app-admin.md:81, admin-web/screen-specs-app-admin.md:687, admin-web/screen-specs-app-admin.md:700, admin-web/screen-specs-app-admin.md:823, backend/evidence/2026-12-17-journey-4.md:49 |
| 24-35 | 개정됨 → 새 22-34 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:12 |
| 25 | 개정됨 → 새 22-26 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-classes.md:16, admin-web/screen-specs-common.md:37 |
| 26 | 개정됨 → 새 25 | admin-web/backend-requests.md:253, admin-web/screen-flows.md:611, admin-web/screen-specs-announcements.md:168, admin-web/screen-specs-announcements.md:194, admin-web/screen-specs-app-admin.md:656, admin-web/screen-specs-app-admin.md:733, admin-web/screen-specs-class-templates.md:174, admin-web/screen-specs-classes.md:42, admin-web/screen-specs-classes.md:223, admin-web/screen-specs-common.md:55, admin-web/screen-specs-common.md:153, admin-web/screen-specs-common.md:177, admin-web/screen-specs-members.md:179, backend/evidence/2026-12-17-journey-4.md:150, backend/spring-migration-impact.md:237 |
| 27 | 개정됨 → 새 26 | admin-web/screen-flows.md:621, admin-web/screen-specs-app-admin.md:653, admin-web/screen-specs-class-templates.md:87, admin-web/screen-specs-class-templates.md:92, admin-web/screen-specs-class-templates.md:280, admin-web/screen-specs-class-templates.md:281, admin-web/screen-specs-classes.md:58, admin-web/screen-specs-classes.md:66, admin-web/screen-specs-classes.md:68, admin-web/screen-specs-classes.md:425, admin-web/screen-specs-classes.md:455, admin-web/screen-specs-common.md:125, admin-web/screen-specs-common.md:127, admin-web/screen-specs-common.md:128, admin-web/screen-specs-common.md:131, admin-web/screen-specs-common.md:175, admin-web/screen-specs-members.md:135, admin-web/screen-specs-members.md:289, member-app/flows/states.md:383 |
| 28 | 27 (내용 같음, 줄만 이동) | admin-web/screen-specs-app-admin.md:131, admin-web/screen-specs-app-admin.md:636, admin-web/screen-specs-common.md:330, admin-web/screen-specs-members.md:135, backend/evidence/2026-12-17-journey-4.md:53, backend/evidence/2026-12-17-journey-4.md:68, backend/evidence/2026-12-17-journey-4.md:238, backend/evidence/2026-12-17-journey-4.md:413, backend/evidence/2026-12-17-journey-4.md:424, backend/evidence/2026-12-17-journey-4.md:456, backend/evidence/2026-12-17-journey-4.md:490 |
| 29 | 개정됨 → 새 28 | admin-web/screen-flows.md:205, admin-web/screen-specs-account-settings.md:112, admin-web/screen-specs-account-settings.md:174, admin-web/screen-specs-account-settings.md:183, admin-web/screen-specs-app-admin.md:427, admin-web/screen-specs-app-admin.md:486, admin-web/screen-specs-common.md:130, admin-web/screen-specs-common.md:138, admin-web/screen-specs-common.md:201, admin-web/screen-specs-common.md:295, admin-web/screen-specs-members.md:301 |
| 33 | 개정됨 → 새 32 | admin-web/screen-specs-account-settings.md:39, admin-web/screen-specs-account-settings.md:41, admin-web/screen-specs-account-settings.md:206, admin-web/screen-specs-account-settings.md:242, admin-web/screen-specs-account-settings.md:246, admin-web/screen-specs-announcements.md:114, admin-web/screen-specs-app-admin.md:189, admin-web/screen-specs-app-admin.md:227, admin-web/screen-specs-app-admin.md:228, admin-web/screen-specs-app-admin.md:288, admin-web/screen-specs-class-templates.md:53, admin-web/screen-specs-class-templates.md:63, admin-web/screen-specs-class-templates.md:165, admin-web/screen-specs-class-templates.md:247, admin-web/screen-specs-class-templates.md:256, admin-web/screen-specs-classes.md:42, admin-web/screen-specs-classes.md:112, admin-web/screen-specs-classes.md:113, admin-web/screen-specs-classes.md:117, admin-web/screen-specs-classes.md:119, admin-web/screen-specs-classes.md:127, admin-web/screen-specs-classes.md:257, admin-web/screen-specs-classes.md:280, admin-web/screen-specs-classes.md:282, admin-web/screen-specs-classes.md:286, admin-web/screen-specs-classes.md:294, admin-web/screen-specs-classes.md:390, admin-web/screen-specs-classes.md:397, admin-web/screen-specs-common.md:147, admin-web/screen-specs-members.md:211, admin-web/screen-specs-members.md:219, admin-web/screen-specs-members.md:222 |
| 33-34 | 개정됨 → 새 32-33 (같음·개정) | admin-web/screen-specs-classes.md:96, admin-web/screen-specs-classes.md:107, admin-web/screen-specs-common.md:279, admin-web/screen-specs-members.md:206 |
| 34 | 33 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:423, admin-web/screen-flows.md:622, admin-web/screen-specs-class-templates.md:221, admin-web/screen-specs-class-templates.md:225, admin-web/screen-specs-classes.md:59, admin-web/screen-specs-classes.md:60, admin-web/screen-specs-classes.md:115, admin-web/screen-specs-classes.md:270, admin-web/screen-specs-classes.md:425, admin-web/screen-specs-classes.md:434, admin-web/screen-specs-common.md:149, admin-web/screen-specs-common.md:150, admin-web/screen-specs-common.md:283, admin-web/screen-specs-members.md:168, admin-web/screen-specs-members.md:214, member-app/flows/p0-rest-api-check.md:35 |
| 37-44 | 개정됨 → 새 36-43 (같음·개정) | admin-web/backend-requests.md:20, admin-web/screen-flows.md:31, admin-web/screen-specs-common.md:36 |
| 46-50 | 개정됨 → 새 45-100 (같음·개정) | backend/spring-migration-decision.md:29, backend/spring-migration-impact.md:128, backend/spring-migration-impact.md:304 |
| 48 | 개정됨 → 새 47 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:237, backend/spring-migration-impact.md:255, backend/spring-migration-impact.md:345 |
| 50 | 개정됨 → 새 49-100 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:49, backend/evidence/2026-12-18-journey-5.md:313, backend/evidence/2026-12-18-journey-5.md:356 |
| 52-85 | 개정됨 → 새 102-134 (같음·개정) | backend/evidence/2026-12-18-journey-7.md:146 |
| 56 | 개정됨 → 새 106 | admin-web/backend-requests.md:175, admin-web/backend-requests.md:185, admin-web/screen-flows.md:206, admin-web/screen-flows.md:592, admin-web/screen-specs-account-settings.md:37, admin-web/screen-specs-account-settings.md:252, admin-web/screen-specs-account-settings.md:260, admin-web/screen-specs-account-settings.md:277, admin-web/screen-specs-announcements.md:36, admin-web/screen-specs-announcements.md:121, admin-web/screen-specs-announcements.md:127, admin-web/screen-specs-app-admin.md:522, admin-web/screen-specs-app-admin.md:642, admin-web/screen-specs-app-admin.md:647, admin-web/screen-specs-class-templates.md:152, admin-web/screen-specs-class-templates.md:236, admin-web/screen-specs-class-templates.md:238, admin-web/screen-specs-class-templates.md:248, admin-web/screen-specs-class-templates.md:297, admin-web/screen-specs-classes.md:121, admin-web/screen-specs-classes.md:127, admin-web/screen-specs-classes.md:202, admin-web/screen-specs-classes.md:214, admin-web/screen-specs-classes.md:277, admin-web/screen-specs-classes.md:339, admin-web/screen-specs-classes.md:341, admin-web/screen-specs-classes.md:391, admin-web/screen-specs-common.md:56, admin-web/screen-specs-common.md:186, admin-web/screen-specs-common.md:213, admin-web/screen-specs-members.md:220, backend/evidence/2026-12-18-journey-10.md:23 |
| 60 | 개정됨 → 새 110 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/flows/p0-rest-api-check.md:17, member-app/flows/states.md:258 |
| 60-61 | 개정됨 → 새 110 (개정) | admin-web/screen-flows.md:37, admin-web/screen-flows.md:673, admin-web/screen-specs-common.md:411 |
| 60-65 | 개정됨 → 새 110-115 (같음·개정) | admin-web/backend-requests.md:40, admin-web/screen-specs-class-templates.md:297, admin-web/screen-specs-common.md:54 |
| 60-80 | 개정됨 → 새 110-129 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:10, backend/evidence/2026-12-18-journey-9.md:12 |
| 61 | 개정됨 → 새 110 | admin-web/backend-requests.md:193, admin-web/screen-flows.md:206, admin-web/screen-specs-account-settings.md:277, admin-web/screen-specs-common.md:186, admin-web/screen-specs-common.md:229, admin-web/screen-specs-members.md:13, backend/evidence/2026-12-17-journey-2.md:37, backend/evidence/2026-12-17-journey-2.md:361, backend/evidence/2026-12-17-journey-3.md:358, member-app/flows/p0-rest-api-check.md:17, member-app/flows/states.md:258 |
| 63 | 개정됨 → 새 112 | admin-web/backend-requests.md:175, admin-web/screen-flows.md:593, admin-web/screen-specs-class-templates.md:248, admin-web/screen-specs-classes.md:186, admin-web/screen-specs-common.md:56, admin-web/screen-specs-common.md:162, admin-web/screen-specs-common.md:185, admin-web/screen-specs-common.md:217 |
| 63-66 | 개정됨 → 새 112-115 (개정) | backend/evidence/2026-12-17-journey-2.md:36 |
| 64 | 개정됨 → 새 112-115 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:192, admin-web/screen-flows.md:36, admin-web/screen-flows.md:594, admin-web/screen-specs-announcements.md:138, admin-web/screen-specs-classes.md:76, admin-web/screen-specs-classes.md:201, admin-web/screen-specs-common.md:129, admin-web/screen-specs-common.md:185, admin-web/screen-specs-common.md:187, admin-web/screen-specs-common.md:188, admin-web/screen-specs-common.md:213, admin-web/screen-specs-common.md:228, backend/evidence/2026-12-18-journey-10.md:23, backend/evidence/2026-12-18-journey-5.md:357, backend/evidence/2026-12-18-journey-5.md:358 |
| 65 | 개정됨 → 새 114 | admin-web/screen-flows.md:38, admin-web/screen-flows.md:100, admin-web/screen-flows.md:595, admin-web/screen-flows.md:599, admin-web/screen-specs-class-templates.md:98, admin-web/screen-specs-class-templates.md:128, admin-web/screen-specs-class-templates.md:175, admin-web/screen-specs-common.md:189, admin-web/screen-specs-common.md:190, admin-web/screen-specs-common.md:198, admin-web/screen-specs-common.md:228, backend/evidence/2026-12-17-journey-3.md:34, backend/evidence/2026-12-17-journey-3.md:37, backend/evidence/2026-12-17-journey-3.md:51, backend/evidence/2026-12-17-journey-3.md:358, backend/evidence/2026-12-18-journey-5.md:200, backend/evidence/2026-12-18-journey-6.md:37, member-app/flows/p0-rest-api-check.md:11, member-app/flows/states.md:191, member-app/flows/states.md:259 |
| 66 | 개정됨 → 새 115 | backend/evidence/2026-12-17-journey-2.md:110, backend/evidence/2026-12-17-journey-2.md:362, backend/evidence/2026-12-17-journey-2.md:411, backend/evidence/2026-12-17-journey-3.md:31, backend/evidence/2026-12-18-journey-5.md:200, backend/evidence/2026-12-18-journey-5.md:335, backend/evidence/2026-12-18-journey-5.md:357, backend/evidence/2026-12-18-journey-7.md:88, backend/evidence/2026-12-18-journey-7.md:89 |
| 68 | 개정됨 → 새 117 | admin-web/backend-requests.md:194, admin-web/screen-flows.md:38, admin-web/screen-flows.md:100, admin-web/screen-flows.md:599, admin-web/screen-flows.md:616, admin-web/screen-flows.md:786, admin-web/screen-specs-account-settings.md:108, admin-web/screen-specs-account-settings.md:140, admin-web/screen-specs-account-settings.md:266, admin-web/screen-specs-account-settings.md:276, admin-web/screen-specs-announcements.md:137, admin-web/screen-specs-class-templates.md:175, admin-web/screen-specs-class-templates.md:297, admin-web/screen-specs-classes.md:138, admin-web/screen-specs-classes.md:228, admin-web/screen-specs-classes.md:229, admin-web/screen-specs-classes.md:303, admin-web/screen-specs-classes.md:345, admin-web/screen-specs-classes.md:412, admin-web/screen-specs-common.md:190, admin-web/screen-specs-common.md:198, admin-web/screen-specs-common.md:200, admin-web/screen-specs-common.md:202, admin-web/screen-specs-common.md:205, admin-web/screen-specs-common.md:220, admin-web/screen-specs-common.md:228, admin-web/screen-specs-common.md:230, admin-web/screen-specs-common.md:263, admin-web/screen-specs-common.md:381, admin-web/screen-specs-common.md:411, admin-web/screen-specs-members.md:111, admin-web/screen-specs-members.md:231, admin-web/screen-specs-members.md:276 |
| 72 | 개정됨 → 새 121 | admin-web/screen-flows.md:604, admin-web/screen-flows.md:611, admin-web/screen-specs-account-settings.md:176, admin-web/screen-specs-account-settings.md:261, admin-web/screen-specs-account-settings.md:267, admin-web/screen-specs-app-admin.md:101, admin-web/screen-specs-class-templates.md:283, admin-web/screen-specs-classes.md:15, admin-web/screen-specs-classes.md:216, admin-web/screen-specs-classes.md:217, admin-web/screen-specs-classes.md:401, admin-web/screen-specs-common.md:188, admin-web/screen-specs-common.md:239, admin-web/screen-specs-common.md:244, admin-web/screen-specs-common.md:246, admin-web/screen-specs-members.md:13, admin-web/screen-specs-members.md:274, member-app/flows/states.md:198, member-app/flows/states.md:276 |
| 72-82 | 개정됨 → 새 121-131 (같음·개정) | admin-web/screen-specs-classes.md:15, admin-web/screen-specs-members.md:13 |
| 74-82 | 개정됨 → 새 123-131 (같음·개정) | admin-web/screen-specs-common.md:237, backend/spring-migration-decision.md:49, backend/spring-migration-impact.md:237, backend/spring-migration-impact.md:345 |
| 76 | 개정됨 → 새 125 | admin-web/screen-flows.md:533, admin-web/screen-flows.md:608, admin-web/screen-flows.md:615, admin-web/screen-flows.md:685, admin-web/screen-specs-account-settings.md:52, admin-web/screen-specs-account-settings.md:64, admin-web/screen-specs-account-settings.md:178, admin-web/screen-specs-account-settings.md:275, admin-web/screen-specs-account-settings.md:312, admin-web/screen-specs-app-admin.md:555, admin-web/screen-specs-common.md:243, admin-web/screen-specs-common.md:244, admin-web/screen-specs-common.md:245, admin-web/screen-specs-common.md:262, admin-web/screen-specs-common.md:339, admin-web/screen-specs-common.md:359 |
| 76-77 | 개정됨 → 새 125-126 (개정) | backend/evidence/2026-12-17-journey-3.md:356 |
| 76-82 | 개정됨 → 새 125-131 (같음·개정) | admin-web/backend-requests.md:222, admin-web/backend-requests.md:266, admin-web/screen-specs-account-settings.md:278, admin-web/screen-specs-account-settings.md:304, admin-web/screen-specs-announcements.md:73, admin-web/screen-specs-members.md:13, admin-web/screen-specs-members.md:57, admin-web/screen-specs-members.md:109, admin-web/screen-specs-members.md:179 |
| 76-84 | 개정됨 → 새 125-133 (같음·개정) | admin-web/screen-specs-app-admin.md:627 |
| 77 | 개정됨 → 새 126 | admin-web/screen-specs-common.md:246, admin-web/screen-specs-common.md:248, member-app/flows/states.md:279 |
| 78 | 127 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:226, admin-web/screen-specs-classes.md:227, admin-web/screen-specs-classes.md:300, admin-web/screen-specs-classes.md:410, admin-web/screen-specs-common.md:249, admin-web/screen-specs-common.md:250, admin-web/screen-specs-members.md:275, member-app/copy.md:381, member-app/flows/states.md:243, member-app/flows/states.md:247, member-app/flows/states.md:250 |
| 79 | 128 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:251 |
| 80 | 129 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:252, member-app/flows/p0-rest-api-check.md:21, member-app/flows/p0-rest-api-check.md:22, member-app/flows/p0-rest-api-check.md:43, member-app/flows/states.md:292, member-app/flows/states.md:310, member-app/flows/states.md:320 |
| 81 | 130 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:253, member-app/copy.md:452, member-app/flows/states.md:309 |
| 82 | 개정됨 → 새 131 | admin-web/screen-flows.md:603, admin-web/screen-specs-account-settings.md:102, admin-web/screen-specs-account-settings.md:106, admin-web/screen-specs-account-settings.md:179, admin-web/screen-specs-classes.md:409, admin-web/screen-specs-common.md:192, admin-web/screen-specs-common.md:254, member-app/flows/states.md:188, member-app/flows/states.md:213 |
| 84 | 개정됨 → 새 133 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-flows.md:533, admin-web/screen-flows.md:629, admin-web/screen-specs-account-settings.md:74, admin-web/screen-specs-account-settings.md:104, admin-web/screen-specs-account-settings.md:106, admin-web/screen-specs-account-settings.md:174, admin-web/screen-specs-account-settings.md:177, admin-web/screen-specs-account-settings.md:273, admin-web/screen-specs-account-settings.md:303, admin-web/screen-specs-account-settings.md:326, admin-web/screen-specs-app-admin.md:96, admin-web/screen-specs-app-admin.md:139, admin-web/screen-specs-app-admin.md:170, admin-web/screen-specs-app-admin.md:326, admin-web/screen-specs-app-admin.md:418, admin-web/screen-specs-app-admin.md:421, admin-web/screen-specs-common.md:178, admin-web/screen-specs-common.md:179, admin-web/screen-specs-common.md:220, admin-web/screen-specs-common.md:239, admin-web/screen-specs-common.md:245, admin-web/screen-specs-common.md:255, admin-web/screen-specs-common.md:359, admin-web/screen-specs-common.md:386 |
| 84-87 | 개정됨 → 새 133-136 (같음·개정) | backend/spring-migration-impact.md:128 |
| 86 | 개정됨 → 새 135-136 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-account-settings.md:167, admin-web/screen-specs-account-settings.md:246, admin-web/screen-specs-account-settings.md:254, admin-web/screen-specs-account-settings.md:264, admin-web/screen-specs-app-admin.md:232, admin-web/screen-specs-app-admin.md:243, admin-web/screen-specs-app-admin.md:312, admin-web/screen-specs-app-admin.md:410, admin-web/screen-specs-app-admin.md:470, admin-web/screen-specs-classes.md:253, admin-web/screen-specs-common.md:148, admin-web/screen-specs-common.md:149, admin-web/screen-specs-common.md:256, backend/evidence/2026-12-17-journey-2.md:364, backend/spring-migration-impact.md:385 |
| 93 | 142 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:303, admin-web/screen-specs-app-admin.md:64, admin-web/screen-specs-app-admin.md:190, admin-web/screen-specs-common.md:293, admin-web/screen-specs-common.md:294, admin-web/screen-specs-members.md:47, member-app/flows/p0-rest-api-check.md:10, member-app/flows/states.md:187 |
| 97 | 146 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:32, member-app/flows/p0-rest-api-check.md:15, member-app/flows/states.md:222 |
| 98 | 147 (내용 같음, 줄만 이동) | backend/spring-migration-impact.md:259, member-app/flows/p0-rest-api-check.md:15, member-app/flows/p0-rest-api-check.md:32, member-app/flows/states.md:226 |
| 99 | 개정됨 → 새 148 | backend/evidence/2026-12-17-journey-2.md:33, member-app/flows/p0-rest-api-check.md:12 |
| 100 | 개정됨 → 새 149 | admin-web/backend-requests.md:253, admin-web/screen-specs-announcements.md:194, backend/evidence/2026-12-17-journey-2.md:34 |
| 101 | 개정됨 → 새 150 | backend/evidence/2026-12-17-journey-3.md:26, backend/evidence/2026-12-17-journey-3.md:31, backend/evidence/2026-12-17-journey-3.md:322, backend/evidence/2026-12-17-journey-3.md:356, backend/evidence/2026-12-17-journey-3.md:357 |
| 102 | 151 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:363, member-app/copy.md:300, member-app/flows/p0-rest-api-check.md:11, member-app/flows/states.md:191, member-app/flows/states.md:192, member-app/flows/states.md:195 |
| 103 | 152 (내용 같음, 줄만 이동) | member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:10, member-app/flows/p0-rest-api-check.md:13, member-app/flows/p0-rest-api-check.md:25, member-app/flows/states.md:186, member-app/flows/states.md:209 |
| 104 | 개정됨 → 새 153 | member-app/flows/p0-rest-api-check.md:19, member-app/flows/states.md:278 |
| 106 | 155 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:25, backend/evidence/2026-12-18-journey-8.md:10, member-app/flows/p0-rest-api-check.md:15, member-app/flows/states.md:226 |
| 108-136 | 개정됨 → 새 157-184 (같음·개정) | backend/spring-migration-impact.md:128 |
| 110 | 개정됨 → 새 159 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/backend-requests.md:229, admin-web/screen-specs-account-settings.md:146, admin-web/screen-specs-account-settings.md:157, admin-web/screen-specs-account-settings.md:346, admin-web/screen-specs-account-settings.md:387 |
| 110-119 | 개정됨 → 새 159-168 (같음·개정) | admin-web/screen-specs-account-settings.md:30, admin-web/screen-specs-account-settings.md:292 |
| 114-115 | 개정됨 → 새 163-168 (개정) | backend/spring-migration-impact.md:229 |
| 114-117 | 개정됨 → 새 163-168 (개정) | backend/evidence/2026-12-17-journey-3.md:32 |
| 114-119 | 개정됨 → 새 163-168 (개정) | backend/spring-migration-impact.md:257 |
| 115 | 개정됨 → 새 163-168 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/flows/p0-rest-api-check.md:12, member-app/flows/states.md:203, member-app/flows/states.md:204 |
| 116 | 개정됨 → 새 163-168 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-specs-account-settings.md:30, admin-web/screen-specs-account-settings.md:101, member-app/flows/p0-rest-api-check.md:12, member-app/flows/p0-rest-api-check.md:19 |
| 117 | 개정됨 → 새 166 | admin-web/screen-specs-account-settings.md:156 |
| 119 | 개정됨 → 새 163-168 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:317, member-app/flows/p0-rest-api-check.md:12, member-app/flows/states.md:200, member-app/flows/states.md:202 |
| 121 | 개정됨 → 새 170 | backend/evidence/2026-12-17-journey-3.md:29, backend/evidence/2026-12-17-journey-3.md:32, backend/evidence/2026-12-17-journey-3.md:333, backend/evidence/2026-12-17-journey-3.md:356 |
| 125 | 개정됨 → 새 173 | backend/evidence/2026-12-17-journey-3.md:34, backend/evidence/2026-12-17-journey-3.md:333 |
| 133 | 개정됨 → 새 180-182 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:385 |
| 136 | 개정됨 → 새 184 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:281, member-app/copy.md:322, member-app/copy.md:347, member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:46, member-app/flows/states.md:197, member-app/flows/states.md:200, member-app/flows/states.md:206, member-app/flows/states.md:207, member-app/flows/states.md:208 |
| 138-164 | 개정됨 → 새 186-189 (같음·개정) | backend/spring-migration-impact.md:128 |
| 146-152 | 개정됨 → 새 188 (개정) | member-app/flows/p0-rest-api-check.md:18, member-app/flows/states.md:273 |
| 148-153 | 개정됨 → 새 188 (개정) | backend/spring-migration-impact.md:235, backend/spring-migration-impact.md:258 |
| 153 | 개정됨 → 새 188 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:406, member-app/copy.md:407, member-app/flows/p0-rest-api-check.md:19, member-app/flows/states.md:278, member-app/flows/states.md:279 |
| 155 | 개정됨 → 새 188 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:391, member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:18, member-app/flows/states.md:272 |
| 157 | 개정됨 → 새 188 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:12, member-app/flows/states.md:197, member-app/flows/states.md:203 |
| 159 | 개정됨 → 새 188 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:314, member-app/flows/p0-rest-api-check.md:12, member-app/flows/p0-rest-api-check.md:46, member-app/flows/states.md:199, member-app/flows/states.md:207, member-app/flows/states.md:277 |
| 161 | 개정됨 → 새 188 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:404, member-app/copy.md:408, member-app/copy.md:410, member-app/copy.md:412, member-app/flows/p0-rest-api-check.md:19, member-app/flows/p0-rest-api-check.md:33, member-app/flows/states.md:275, member-app/flows/states.md:277, member-app/flows/states.md:278, member-app/flows/states.md:280, member-app/flows/states.md:281 |
| 163 | 개정됨 → 새 188 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:411, member-app/flows/states.md:282 |
| 169 | 194 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:173, admin-web/backend-requests.md:239, admin-web/screen-flows.md:542, admin-web/screen-flows.md:717, admin-web/screen-specs-app-admin.md:53, admin-web/screen-specs-app-admin.md:64, admin-web/screen-specs-app-admin.md:129, admin-web/screen-specs-app-admin.md:157, admin-web/screen-specs-app-admin.md:188, admin-web/screen-specs-app-admin.md:189, admin-web/screen-specs-app-admin.md:190, admin-web/screen-specs-app-admin.md:191, admin-web/screen-specs-app-admin.md:192, admin-web/screen-specs-app-admin.md:207, admin-web/screen-specs-app-admin.md:228, admin-web/screen-specs-app-admin.md:229, admin-web/screen-specs-app-admin.md:230, admin-web/screen-specs-app-admin.md:231, admin-web/screen-specs-app-admin.md:233, admin-web/screen-specs-app-admin.md:241, admin-web/screen-specs-app-admin.md:246, admin-web/screen-specs-app-admin.md:288, admin-web/screen-specs-app-admin.md:296, admin-web/screen-specs-app-admin.md:310, admin-web/screen-specs-app-admin.md:315, admin-web/screen-specs-app-admin.md:663, admin-web/screen-specs-app-admin.md:819, admin-web/screen-specs-app-admin.md:827, admin-web/screen-specs-common.md:296, backend/evidence/2026-12-17-journey-4.md:235 |
| 173 | 198 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:240, admin-web/screen-flows.md:546, admin-web/screen-flows.md:549, admin-web/screen-flows.md:716, admin-web/screen-flows.md:811, admin-web/screen-specs-app-admin.md:188, admin-web/screen-specs-app-admin.md:209, admin-web/screen-specs-app-admin.md:220, admin-web/screen-specs-app-admin.md:295, admin-web/screen-specs-app-admin.md:655, admin-web/screen-specs-app-admin.md:829, admin-web/screen-specs-common.md:296, backend/evidence/2026-12-17-journey-4.md:33, backend/evidence/2026-12-17-journey-4.md:457, member-app/flows/p0-rest-api-check.md:16 |
| 173-177 | 개정됨 → 새 198-202 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:10 |
| 175 | 개정됨 → 새 200 | member-app/flows/p0-rest-api-check.md:16, member-app/flows/p0-rest-api-check.md:44, member-app/flows/states.md:245, member-app/flows/states.md:247 |
| 176 | 개정됨 → 새 201 | member-app/flows/p0-rest-api-check.md:16, member-app/flows/p0-rest-api-check.md:45, member-app/flows/states.md:248, member-app/flows/states.md:250 |
| 177 | 202 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:451, backend/evidence/2026-12-17-journey-4.md:34, member-app/flows/p0-rest-api-check.md:16, member-app/flows/p0-rest-api-check.md:25 |
| 178 | 203 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:16, member-app/flows/states.md:240, member-app/flows/states.md:241 |
| 179 | 204 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:17, member-app/flows/states.md:253 |
| 180 | 개정됨 → 새 205 | member-app/copy.md:380, member-app/flows/p0-rest-api-check.md:17, member-app/flows/states.md:254, member-app/flows/states.md:257, member-app/flows/states.md:261 |
| 182 | 207 (내용 같음, 줄만 이동) | member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:17, member-app/flows/states.md:246, member-app/flows/states.md:252 |
| 194 | 219 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:249, admin-web/screen-flows.md:411, admin-web/screen-flows.md:684, admin-web/screen-specs-class-templates.md:45, admin-web/screen-specs-classes.md:256, admin-web/screen-specs-classes.md:438 |
| 194-223 | 개정됨 → 새 219-248 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:10 |
| 194-228 | 개정됨 → 새 219-253 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:12 |
| 195 | 220 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:313 |
| 198 | 223 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:450, member-app/flows/p0-rest-api-check.md:26, member-app/flows/states.md:370 |
| 199 | 224 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:311, member-app/copy.md:449, member-app/copy.md:450 |
| 199-200 | 224-225 (내용 같음, 줄만 이동) | admin-web/screen-specs-members.md:256 |
| 199-202 | 224-227 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:20 |
| 200 | 225 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:402, admin-web/screen-flows.md:757, admin-web/screen-specs-classes.md:373, admin-web/screen-specs-members.md:162, admin-web/screen-specs-members.md:216, admin-web/screen-specs-members.md:254, admin-web/screen-specs-members.md:255, member-app/copy.md:426, member-app/flows/p0-rest-api-check.md:20 |
| 201 | 226 (내용 같음, 줄만 이동) | admin-web/screen-specs-common.md:314, admin-web/screen-specs-members.md:173, admin-web/screen-specs-members.md:257, admin-web/screen-specs-members.md:281, member-app/flows/states.md:294 |
| 202 | 227 (내용 같음, 줄만 이동) | admin-web/screen-specs-members.md:163 |
| 203 | 228 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:31 |
| 207-208 | 232-233 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:684 |
| 208 | 233 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:26, member-app/flows/p0-rest-api-check.md:27 |
| 208-219 | 개정됨 → 새 233-244 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:12 |
| 210 | 235 (내용 같음, 줄만 이동) | member-app/copy.md:499, member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:25, member-app/flows/p0-rest-api-check.md:27, member-app/flows/p0-rest-api-check.md:35, member-app/flows/states.md:359, member-app/flows/states.md:361 |
| 211 | 236 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:20, member-app/flows/p0-rest-api-check.md:22, member-app/flows/states.md:293 |
| 212 | 237 (내용 같음, 줄만 이동) | member-app/copy.md:433, member-app/flows/p0-rest-api-check.md:20, member-app/flows/states.md:292, member-app/flows/states.md:293, member-app/flows/states.md:297 |
| 213 | 개정됨 → 새 238 | member-app/copy.md:453, member-app/flows/p0-rest-api-check.md:21, member-app/flows/states.md:307, member-app/flows/states.md:309 |
| 214 | 개정됨 → 새 239 | member-app/flows/p0-rest-api-check.md:22, member-app/flows/states.md:318 |
| 215 | 개정됨 → 새 240 | member-app/flows/p0-rest-api-check.md:22, member-app/flows/states.md:323 |
| 217 | 개정됨 → 새 242 | member-app/flows/README.md:229, member-app/flows/p0-rest-api-check.md:26, member-app/flows/p0-rest-api-check.md:49, member-app/flows/p0-rest-api-check.md:50, member-app/flows/states.md:367 |
| 219 | 개정됨 → 새 244 | member-app/copy.md:516, member-app/flows/p0-rest-api-check.md:26, member-app/flows/states.md:378 |
| 225 | 250 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:27, member-app/flows/states.md:386 |
| 227 | 252 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:26, member-app/flows/states.md:380 |
| 228 | 개정됨 → 새 253 | member-app/flows/states.md:370 |
| 230 | 255 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:98 |
| 236 | 261 (내용 같음, 줄만 이동) | admin-web/screen-specs-members.md:163 |
| 238 | 263 (내용 같음, 줄만 이동) | member-app/flows/README.md:229, member-app/flows/p0-rest-api-check.md:22, member-app/flows/p0-rest-api-check.md:43, member-app/flows/states.md:292, member-app/flows/states.md:316, member-app/flows/states.md:326 |
| 240 | 265 (내용 같음, 줄만 이동) | member-app/copy.md:468, member-app/copy.md:476, member-app/copy.md:478, member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:21, member-app/flows/p0-rest-api-check.md:22, member-app/flows/p0-rest-api-check.md:43, member-app/flows/p0-rest-api-check.md:51, member-app/flows/states.md:299, member-app/flows/states.md:305, member-app/flows/states.md:306, member-app/flows/states.md:310, member-app/flows/states.md:312, member-app/flows/states.md:313, member-app/flows/states.md:320, member-app/flows/states.md:322, member-app/flows/states.md:327, member-app/flows/states.md:328 |
| 242 | 267 (내용 같음, 줄만 이동) | member-app/copy.md:455, member-app/copy.md:470, member-app/copy.md:472, member-app/copy.md:477, member-app/copy.md:543, member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:21, member-app/flows/p0-rest-api-check.md:51, member-app/flows/states.md:305, member-app/flows/states.md:306, member-app/flows/states.md:315, member-app/flows/states.md:325, member-app/flows/states.md:326, member-app/flows/states.md:371, member-app/flows/states.md:372, member-app/flows/states.md:373, member-app/flows/states.md:375, member-app/flows/states.md:381 |
| 244 | 269 (내용 같음, 줄만 이동) | member-app/copy.md:472, member-app/flows/README.md:229, member-app/flows/p0-rest-api-check.md:22, member-app/flows/p0-rest-api-check.md:52, member-app/flows/states.md:326, member-app/flows/states.md:381 |
| 250 | 275 (내용 같음, 줄만 이동) | admin-web/screen-specs-announcements.md:34, admin-web/screen-specs-announcements.md:54, admin-web/screen-specs-announcements.md:62, admin-web/screen-specs-announcements.md:78, admin-web/screen-specs-announcements.md:160, member-app/flows/p0-rest-api-check.md:24 |
| 250-277 | 개정됨 → 새 275-302 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:10 |
| 252-257 | 277-282 (내용 같음, 줄만 이동) | member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:13, member-app/flows/states.md:210 |
| 254 | 279 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:378 |
| 256 | 281 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-9.md:12, member-app/flows/states.md:351 |
| 257 | 282 (내용 같음, 줄만 이동) | admin-web/screen-specs-announcements.md:110, member-app/flows/states.md:348 |
| 259-269 | 개정됨 → 새 284-294 (같음·개정) | admin-web/screen-specs-announcements.md:102 |
| 261 | 286 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:489, admin-web/screen-flows.md:491, admin-web/screen-specs-announcements.md:48, admin-web/screen-specs-announcements.md:55, admin-web/screen-specs-announcements.md:57, admin-web/screen-specs-announcements.md:97, admin-web/screen-specs-announcements.md:110, member-app/flows/p0-rest-api-check.md:23 |
| 261-262 | 286-287 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:488, admin-web/screen-flows.md:673, admin-web/screen-flows.md:684, admin-web/screen-flows.md:771, admin-web/screen-specs-announcements.md:27, admin-web/screen-specs-announcements.md:89, admin-web/screen-specs-class-templates.md:19, admin-web/screen-specs-classes.md:97, admin-web/screen-specs-classes.md:489 |
| 262 | 287 (내용 같음, 줄만 이동) | admin-web/screen-specs-announcements.md:35, admin-web/screen-specs-announcements.md:154, admin-web/screen-specs-announcements.md:160, admin-web/screen-specs-announcements.md:161, admin-web/screen-specs-announcements.md:168, member-app/flows/p0-rest-api-check.md:23, member-app/flows/states.md:339 |
| 263 | 288 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:24 |
| 264 | 289 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:24 |
| 266 | 291 (내용 같음, 줄만 이동) | member-app/flows/p0-rest-api-check.md:13, member-app/flows/states.md:211 |
| 267 | 개정됨 → 새 292 | backend/evidence/2026-12-18-journey-6.md:35, backend/evidence/2026-12-18-journey-6.md:73, backend/evidence/2026-12-18-journey-6.md:310, backend/evidence/2026-12-18-journey-6.md:340, member-app/flows/p0-rest-api-check.md:13 |
| 268-269 | 개정됨 → 새 293-294 (개정) | backend/spring-migration-impact.md:128, backend/spring-migration-impact.md:241 |
| 271 | 296 (내용 같음, 줄만 이동) | member-app/copy.md:488, member-app/flows/states.md:340, member-app/flows/states.md:342, member-app/flows/states.md:349 |
| 271-275 | 개정됨 → 새 296-300 (같음·개정) | admin-web/backend-requests.md:253, admin-web/screen-specs-announcements.md:28, admin-web/screen-specs-announcements.md:72, admin-web/screen-specs-announcements.md:194, member-app/flows/README.md:273, member-app/flows/p0-rest-api-check.md:23 |
| 273 | 개정됨 → 새 298 | member-app/flows/p0-rest-api-check.md:23 |
| 274 | 299 (내용 같음, 줄만 이동) | member-app/flows/states.md:340, member-app/flows/states.md:342, member-app/flows/states.md:343, member-app/flows/states.md:344 |
| 275 | 300 (내용 같음, 줄만 이동) | member-app/copy.md:492, member-app/flows/README.md:229, member-app/flows/p0-rest-api-check.md:23, member-app/flows/p0-rest-api-check.md:47, member-app/flows/p0-rest-api-check.md:48, member-app/flows/states.md:340, member-app/flows/states.md:342, member-app/flows/states.md:345 |
| 282 | 개정됨 → 새 307 | backend/evidence/2026-12-18-journey-9.md:12, member-app/flows/p0-rest-api-check.md:13 |
| 284 | 개정됨 → 새 309 | backend/evidence/2026-12-18-journey-6.md:35, backend/evidence/2026-12-18-journey-6.md:37, backend/evidence/2026-12-18-journey-6.md:87, backend/evidence/2026-12-18-journey-6.md:109, backend/evidence/2026-12-18-journey-6.md:310 |
| 292-337 | 개정됨 → 새 317-362 (같음·개정) | admin-web/screen-flows.md:811 |
| 294 | 개정됨 → 새 319 | admin-web/backend-requests.md:192, admin-web/backend-requests.md:204, admin-web/backend-requests.md:222, admin-web/backend-requests.md:231, admin-web/backend-requests.md:248, admin-web/backend-requests.md:253, admin-web/backend-requests.md:261, admin-web/backend-requests.md:330, admin-web/backend-requests.md:331, admin-web/screen-flows.md:36, admin-web/screen-flows.md:66, admin-web/screen-flows.md:69, admin-web/screen-flows.md:92, admin-web/screen-flows.md:102, admin-web/screen-flows.md:134, admin-web/screen-flows.md:135, admin-web/screen-flows.md:139, admin-web/screen-flows.md:140, admin-web/screen-flows.md:142, admin-web/screen-flows.md:286, admin-web/screen-flows.md:289, admin-web/screen-flows.md:319, admin-web/screen-flows.md:379, admin-web/screen-flows.md:402, admin-web/screen-flows.md:413, admin-web/screen-flows.md:469, admin-web/screen-flows.md:480, admin-web/screen-flows.md:491, admin-web/screen-flows.md:503, admin-web/screen-flows.md:504, admin-web/screen-flows.md:531, admin-web/screen-flows.md:547, admin-web/screen-flows.md:571, admin-web/screen-flows.md:592, admin-web/screen-flows.md:608, admin-web/screen-flows.md:628, admin-web/screen-flows.md:679, admin-web/screen-flows.md:710, admin-web/screen-flows.md:714, admin-web/screen-flows.md:720, admin-web/screen-flows.md:757, admin-web/screen-specs-account-settings.md:24, admin-web/screen-specs-account-settings.md:30, admin-web/screen-specs-account-settings.md:37, admin-web/screen-specs-account-settings.md:103, admin-web/screen-specs-account-settings.md:105, admin-web/screen-specs-account-settings.md:252, admin-web/screen-specs-account-settings.md:275, admin-web/screen-specs-account-settings.md:282, admin-web/screen-specs-account-settings.md:292, admin-web/screen-specs-account-settings.md:300, admin-web/screen-specs-announcements.md:27, admin-web/screen-specs-announcements.md:111, admin-web/screen-specs-announcements.md:145, admin-web/screen-specs-announcements.md:194, admin-web/screen-specs-app-admin.md:16, admin-web/screen-specs-app-admin.md:27, admin-web/screen-specs-app-admin.md:438, admin-web/screen-specs-app-admin.md:625, admin-web/screen-specs-app-admin.md:697, admin-web/screen-specs-class-templates.md:58, admin-web/screen-specs-class-templates.md:98, admin-web/screen-specs-class-templates.md:173, admin-web/screen-specs-class-templates.md:277, admin-web/screen-specs-class-templates.md:283, admin-web/screen-specs-class-templates.md:297, admin-web/screen-specs-class-templates.md:299, admin-web/screen-specs-classes.md:76, admin-web/screen-specs-classes.md:77, admin-web/screen-specs-classes.md:111, admin-web/screen-specs-classes.md:136, admin-web/screen-specs-classes.md:137, admin-web/screen-specs-classes.md:143, admin-web/screen-specs-classes.md:302, admin-web/screen-specs-classes.md:308, admin-web/screen-specs-classes.md:425, admin-web/screen-specs-classes.md:433, admin-web/screen-specs-classes.md:504, admin-web/screen-specs-common.md:213, admin-web/screen-specs-members.md:13, admin-web/screen-specs-members.md:115, admin-web/screen-specs-members.md:143, admin-web/screen-specs-members.md:155, admin-web/screen-specs-members.md:229, admin-web/screen-specs-members.md:230, admin-web/screen-specs-members.md:247, admin-web/screen-specs-members.md:289, admin-web/screen-specs-members.md:353, backend/spring-migration-impact.md:383 |
| 294-316 | 개정됨 → 새 319-341 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:12 |
| 296 | 321 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:195, admin-web/screen-flows.md:497, admin-web/screen-flows.md:500, admin-web/screen-flows.md:503, admin-web/screen-flows.md:542, admin-web/screen-flows.md:547, admin-web/screen-flows.md:689, admin-web/screen-flows.md:717, admin-web/screen-flows.md:771, admin-web/screen-specs-account-settings.md:36, admin-web/screen-specs-account-settings.md:196, admin-web/screen-specs-account-settings.md:200, admin-web/screen-specs-account-settings.md:201, admin-web/screen-specs-account-settings.md:202, admin-web/screen-specs-account-settings.md:203, admin-web/screen-specs-account-settings.md:204, admin-web/screen-specs-account-settings.md:206, admin-web/screen-specs-account-settings.md:224, admin-web/screen-specs-account-settings.md:242, admin-web/screen-specs-account-settings.md:246, admin-web/screen-specs-account-settings.md:247, admin-web/screen-specs-account-settings.md:248, admin-web/screen-specs-account-settings.md:249, admin-web/screen-specs-account-settings.md:250, admin-web/screen-specs-account-settings.md:260, admin-web/screen-specs-account-settings.md:301, admin-web/screen-specs-account-settings.md:384, admin-web/screen-specs-app-admin.md:54, admin-web/screen-specs-app-admin.md:106, admin-web/screen-specs-app-admin.md:193, admin-web/screen-specs-app-admin.md:194, admin-web/screen-specs-app-admin.md:195, admin-web/screen-specs-app-admin.md:196, admin-web/screen-specs-app-admin.md:197, admin-web/screen-specs-app-admin.md:208, admin-web/screen-specs-app-admin.md:232, admin-web/screen-specs-app-admin.md:241, admin-web/screen-specs-app-admin.md:246, admin-web/screen-specs-app-admin.md:267, admin-web/screen-specs-app-admin.md:663, admin-web/screen-specs-app-admin.md:666 |
| 296-297 | 321-322 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:120 |
| 297 | 322 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:264, admin-web/screen-flows.md:221, admin-web/screen-flows.md:419, admin-web/screen-flows.md:420, admin-web/screen-flows.md:421, admin-web/screen-flows.md:423, admin-web/screen-flows.md:430, admin-web/screen-flows.md:434, admin-web/screen-specs-class-templates.md:39, admin-web/screen-specs-class-templates.md:44, admin-web/screen-specs-class-templates.md:45, admin-web/screen-specs-class-templates.md:47, admin-web/screen-specs-class-templates.md:53, admin-web/screen-specs-class-templates.md:58, admin-web/screen-specs-class-templates.md:59, admin-web/screen-specs-class-templates.md:60, admin-web/screen-specs-class-templates.md:61, admin-web/screen-specs-class-templates.md:62, admin-web/screen-specs-class-templates.md:63, admin-web/screen-specs-class-templates.md:64, admin-web/screen-specs-class-templates.md:65, admin-web/screen-specs-class-templates.md:225, admin-web/screen-specs-class-templates.md:234, admin-web/screen-specs-class-templates.md:236, admin-web/screen-specs-class-templates.md:239, admin-web/screen-specs-class-templates.md:244, admin-web/screen-specs-class-templates.md:247, admin-web/screen-specs-class-templates.md:249, admin-web/screen-specs-class-templates.md:257, admin-web/screen-specs-class-templates.md:261, admin-web/screen-specs-class-templates.md:348, admin-web/screen-specs-classes.md:94, admin-web/screen-specs-classes.md:95, admin-web/screen-specs-classes.md:107, admin-web/screen-specs-classes.md:111, admin-web/screen-specs-classes.md:112, admin-web/screen-specs-classes.md:113, admin-web/screen-specs-classes.md:114, admin-web/screen-specs-classes.md:115, admin-web/screen-specs-classes.md:116, admin-web/screen-specs-classes.md:117, admin-web/screen-specs-classes.md:118, admin-web/screen-specs-classes.md:119, admin-web/screen-specs-classes.md:127, admin-web/screen-specs-classes.md:128, admin-web/screen-specs-classes.md:129, admin-web/screen-specs-classes.md:130, admin-web/screen-specs-classes.md:136, admin-web/screen-specs-classes.md:255, admin-web/screen-specs-classes.md:262, admin-web/screen-specs-classes.md:270, admin-web/screen-specs-classes.md:271, admin-web/screen-specs-classes.md:273, admin-web/screen-specs-classes.md:274, admin-web/screen-specs-classes.md:275, admin-web/screen-specs-classes.md:276, admin-web/screen-specs-classes.md:301, admin-web/screen-specs-classes.md:503 |
| 298 | 323 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:467, admin-web/screen-flows.md:764, admin-web/screen-specs-classes.md:42, admin-web/screen-specs-classes.md:153, admin-web/screen-specs-classes.md:167, admin-web/screen-specs-classes.md:171, admin-web/screen-specs-classes.md:172, admin-web/screen-specs-classes.md:175, admin-web/screen-specs-classes.md:381, admin-web/screen-specs-classes.md:500, admin-web/screen-specs-common.md:312, admin-web/screen-specs-members.md:165, admin-web/screen-specs-members.md:166, admin-web/screen-specs-members.md:171, admin-web/screen-specs-members.md:258, admin-web/screen-specs-members.md:260 |
| 299 | 324 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:397, admin-web/screen-flows.md:398, admin-web/screen-specs-class-templates.md:44, admin-web/screen-specs-members.md:199, admin-web/screen-specs-members.md:206, admin-web/screen-specs-members.md:210, admin-web/screen-specs-members.md:211, admin-web/screen-specs-members.md:212, admin-web/screen-specs-members.md:216, admin-web/screen-specs-members.md:217, admin-web/screen-specs-members.md:218 |
| 303 | 328 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:198, admin-web/screen-flows.md:375, admin-web/screen-flows.md:378, admin-web/screen-specs-common.md:78, admin-web/screen-specs-common.md:289, admin-web/screen-specs-members.md:40, admin-web/screen-specs-members.md:46, admin-web/screen-specs-members.md:47, admin-web/screen-specs-members.md:49, admin-web/screen-specs-members.md:51, admin-web/screen-specs-members.md:58, admin-web/screen-specs-members.md:75, admin-web/screen-specs-members.md:111, admin-web/screen-specs-members.md:341, backend/evidence/2026-12-17-journey-4.md:35, backend/evidence/2026-12-17-journey-4.md:458 |
| 303-305 | 328-330 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:377 |
| 303-307 | 328-332 (내용 같음, 줄만 이동) | admin-web/screen-specs-members.md:69 |
| 303-326 | 328-351 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:141, admin-web/screen-flows.md:412, admin-web/screen-flows.md:479, admin-web/screen-flows.md:673, admin-web/screen-flows.md:684, admin-web/screen-flows.md:771, admin-web/screen-specs-announcements.md:102, admin-web/screen-specs-class-templates.md:19, admin-web/screen-specs-class-templates.md:46, admin-web/screen-specs-classes.md:97, admin-web/screen-specs-classes.md:327, admin-web/screen-specs-classes.md:489, admin-web/screen-specs-common.md:237, admin-web/screen-specs-common.md:247, admin-web/screen-specs-common.md:249, admin-web/screen-specs-common.md:411, admin-web/screen-specs-members.md:247 |
| 303-330 | 328-355 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-8.md:10 |
| 304 | 329 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:376, admin-web/screen-specs-members.md:77, admin-web/screen-specs-members.md:78, admin-web/screen-specs-members.md:79, admin-web/screen-specs-members.md:107, admin-web/screen-specs-members.md:334 |
| 305 | 330 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:379, admin-web/screen-specs-members.md:81, admin-web/screen-specs-members.md:85, admin-web/screen-specs-members.md:101, admin-web/screen-specs-members.md:108 |
| 305-306 | 330-331 (내용 같음, 줄만 이동) | admin-web/screen-specs-members.md:48, admin-web/screen-specs-members.md:101 |
| 306 | 331 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:252, admin-web/backend-requests.md:266, admin-web/backend-requests.md:348, admin-web/screen-flows.md:386, admin-web/screen-flows.md:388, admin-web/screen-flows.md:389, admin-web/screen-flows.md:390, admin-web/screen-flows.md:687, admin-web/screen-specs-common.md:290, admin-web/screen-specs-members.md:83, admin-web/screen-specs-members.md:84, admin-web/screen-specs-members.md:86, admin-web/screen-specs-members.md:109 |
| 307 | 332 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:402, admin-web/screen-specs-members.md:85, admin-web/screen-specs-members.md:110 |
| 307-308 | 332-333 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:377 |
| 308 | 333 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:303, admin-web/screen-flows.md:467, admin-web/screen-flows.md:468, admin-web/screen-flows.md:469, admin-web/screen-specs-classes.md:153, admin-web/screen-specs-classes.md:175, admin-web/screen-specs-classes.md:371, admin-web/screen-specs-classes.md:373, admin-web/screen-specs-classes.md:419, admin-web/screen-specs-classes.md:451, admin-web/screen-specs-common.md:150, admin-web/screen-specs-common.md:291, admin-web/screen-specs-common.md:292, admin-web/screen-specs-members.md:155, admin-web/screen-specs-members.md:161, admin-web/screen-specs-members.md:162, admin-web/screen-specs-members.md:163, admin-web/screen-specs-members.md:165, admin-web/screen-specs-members.md:171, admin-web/screen-specs-members.md:173, admin-web/screen-specs-members.md:247, admin-web/screen-specs-members.md:253, admin-web/screen-specs-members.md:254, admin-web/screen-specs-members.md:257, admin-web/screen-specs-members.md:260, admin-web/screen-specs-members.md:297, admin-web/screen-specs-members.md:334 |
| 310 | 335 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:195, admin-web/backend-requests.md:238, admin-web/backend-requests.md:329, admin-web/screen-flows.md:498, admin-web/screen-flows.md:499, admin-web/screen-flows.md:501, admin-web/screen-flows.md:503, admin-web/screen-flows.md:771, admin-web/screen-specs-account-settings.md:21, admin-web/screen-specs-account-settings.md:37, admin-web/screen-specs-account-settings.md:38, admin-web/screen-specs-account-settings.md:41, admin-web/screen-specs-account-settings.md:42, admin-web/screen-specs-account-settings.md:194, admin-web/screen-specs-account-settings.md:207, admin-web/screen-specs-account-settings.md:215, admin-web/screen-specs-account-settings.md:238, admin-web/screen-specs-account-settings.md:239, admin-web/screen-specs-account-settings.md:242, admin-web/screen-specs-account-settings.md:260, admin-web/screen-specs-account-settings.md:274, admin-web/screen-specs-account-settings.md:383, admin-web/screen-specs-account-settings.md:384, admin-web/screen-specs-app-admin.md:220 |
| 311 | 336 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:251, admin-web/screen-flows.md:410, admin-web/screen-flows.md:411, admin-web/screen-flows.md:412, admin-web/screen-specs-class-templates.md:43, admin-web/screen-specs-classes.md:319, admin-web/screen-specs-classes.md:325, admin-web/screen-specs-classes.md:326, admin-web/screen-specs-classes.md:338, admin-web/screen-specs-classes.md:341, admin-web/screen-specs-classes.md:345, admin-web/screen-specs-members.md:309, admin-web/screen-specs-members.md:310 |
| 312 | 337 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:261, admin-web/backend-requests.md:331, admin-web/screen-flows.md:419, admin-web/screen-flows.md:421, admin-web/screen-flows.md:422, admin-web/screen-flows.md:502, admin-web/screen-specs-account-settings.md:204, admin-web/screen-specs-account-settings.md:214, admin-web/screen-specs-account-settings.md:217, admin-web/screen-specs-app-admin.md:200, admin-web/screen-specs-class-templates.md:64, admin-web/screen-specs-class-templates.md:67, admin-web/screen-specs-class-templates.md:120, admin-web/screen-specs-class-templates.md:212, admin-web/screen-specs-class-templates.md:247, admin-web/screen-specs-class-templates.md:250, admin-web/screen-specs-class-templates.md:265, admin-web/screen-specs-classes.md:88, admin-web/screen-specs-classes.md:94, admin-web/screen-specs-classes.md:97, admin-web/screen-specs-classes.md:102, admin-web/screen-specs-classes.md:107, admin-web/screen-specs-classes.md:111, admin-web/screen-specs-classes.md:119, admin-web/screen-specs-classes.md:120, admin-web/screen-specs-classes.md:127, admin-web/screen-specs-classes.md:136, admin-web/screen-specs-classes.md:489, admin-web/screen-specs-classes.md:504 |
| 312-315 | 337-340 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:249, admin-web/screen-flows.md:684, admin-web/screen-specs-classes.md:105 |
| 313 | 338 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:262, admin-web/backend-requests.md:263, admin-web/screen-flows.md:299, admin-web/screen-flows.md:430, admin-web/screen-flows.md:431, admin-web/screen-flows.md:432, admin-web/screen-flows.md:433, admin-web/screen-flows.md:434, admin-web/screen-specs-class-templates.md:165, admin-web/screen-specs-classes.md:243, admin-web/screen-specs-classes.md:244, admin-web/screen-specs-classes.md:251, admin-web/screen-specs-classes.md:252, admin-web/screen-specs-classes.md:253, admin-web/screen-specs-classes.md:255, admin-web/screen-specs-classes.md:256, admin-web/screen-specs-classes.md:259, admin-web/screen-specs-classes.md:260, admin-web/screen-specs-classes.md:262, admin-web/screen-specs-classes.md:266, admin-web/screen-specs-classes.md:267, admin-web/screen-specs-classes.md:268, admin-web/screen-specs-classes.md:269, admin-web/screen-specs-classes.md:270, admin-web/screen-specs-classes.md:272, admin-web/screen-specs-classes.md:277, admin-web/screen-specs-classes.md:279, admin-web/screen-specs-classes.md:280, admin-web/screen-specs-classes.md:286, admin-web/screen-specs-classes.md:288, admin-web/screen-specs-classes.md:289, admin-web/screen-specs-classes.md:290, admin-web/screen-specs-classes.md:291, admin-web/screen-specs-classes.md:292, admin-web/screen-specs-classes.md:300, admin-web/screen-specs-classes.md:301, admin-web/screen-specs-classes.md:302, admin-web/screen-specs-classes.md:501, admin-web/screen-specs-classes.md:502, admin-web/screen-specs-classes.md:504 |
| 313-314 | 338-339 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:501, admin-web/screen-specs-account-settings.md:216 |
| 314 | 339 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:430 |
| 315 | 340 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:441, admin-web/screen-flows.md:443, admin-web/screen-flows.md:444, admin-web/screen-flows.md:445, admin-web/screen-specs-classes.md:63, admin-web/screen-specs-classes.md:154, admin-web/screen-specs-classes.md:189, admin-web/screen-specs-classes.md:200, admin-web/screen-specs-classes.md:202, admin-web/screen-specs-classes.md:203, admin-web/screen-specs-classes.md:204, admin-web/screen-specs-classes.md:208, admin-web/screen-specs-classes.md:227, admin-web/screen-specs-classes.md:505 |
| 316 | 341 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:260, admin-web/backend-requests.md:261, admin-web/backend-requests.md:330, admin-web/backend-requests.md:332, admin-web/backend-requests.md:333, admin-web/screen-flows.md:397, admin-web/screen-flows.md:399, admin-web/screen-flows.md:400, admin-web/screen-flows.md:401, admin-web/screen-specs-class-templates.md:44, admin-web/screen-specs-members.md:169, admin-web/screen-specs-members.md:192, admin-web/screen-specs-members.md:199, admin-web/screen-specs-members.md:202, admin-web/screen-specs-members.md:204, admin-web/screen-specs-members.md:206, admin-web/screen-specs-members.md:210, admin-web/screen-specs-members.md:213, admin-web/screen-specs-members.md:214, admin-web/screen-specs-members.md:215, admin-web/screen-specs-members.md:216, admin-web/screen-specs-members.md:217, admin-web/screen-specs-members.md:218, admin-web/screen-specs-members.md:219, admin-web/screen-specs-members.md:229, admin-web/screen-specs-members.md:230, admin-web/screen-specs-members.md:236, admin-web/screen-specs-members.md:352, admin-web/screen-specs-members.md:353, admin-web/screen-specs-members.md:354 |
| 316-317 | 341-342 (내용 같음, 줄만 이동) | admin-web/screen-specs-members.md:180 |
| 317 | 342 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:475, admin-web/screen-flows.md:477, admin-web/screen-flows.md:479, admin-web/screen-specs-members.md:247, admin-web/screen-specs-members.md:261, admin-web/screen-specs-members.md:262, admin-web/screen-specs-members.md:263, admin-web/screen-specs-members.md:268, admin-web/screen-specs-members.md:275 |
| 321 | 346 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:249, admin-web/backend-requests.md:250, admin-web/screen-flows.md:298, admin-web/screen-flows.md:299, admin-web/screen-flows.md:402, admin-web/screen-flows.md:422, admin-web/screen-flows.md:431, admin-web/screen-flows.md:433, admin-web/screen-flows.md:444, admin-web/screen-flows.md:455, admin-web/screen-flows.md:458, admin-web/screen-flows.md:467, admin-web/screen-flows.md:684, admin-web/screen-flows.md:757, admin-web/screen-flows.md:764, admin-web/screen-specs-classes.md:42, admin-web/screen-specs-classes.md:105, admin-web/screen-specs-classes.md:154, admin-web/screen-specs-classes.md:160, admin-web/screen-specs-classes.md:161, admin-web/screen-specs-classes.md:164, admin-web/screen-specs-classes.md:165, admin-web/screen-specs-classes.md:171, admin-web/screen-specs-classes.md:173, admin-web/screen-specs-classes.md:174, admin-web/screen-specs-classes.md:201, admin-web/screen-specs-classes.md:204, admin-web/screen-specs-classes.md:223, admin-web/screen-specs-classes.md:233, admin-web/screen-specs-classes.md:244, admin-web/screen-specs-classes.md:372, admin-web/screen-specs-classes.md:381, admin-web/screen-specs-classes.md:500 |
| 323 | 348 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:464, admin-web/screen-flows.md:465, admin-web/screen-flows.md:466, admin-web/screen-flows.md:468, admin-web/screen-specs-classes.md:188, admin-web/screen-specs-classes.md:357, admin-web/screen-specs-classes.md:375, admin-web/screen-specs-classes.md:377, admin-web/screen-specs-classes.md:378, admin-web/screen-specs-classes.md:381, admin-web/screen-specs-classes.md:389, admin-web/screen-specs-classes.md:390, admin-web/screen-specs-classes.md:398, admin-web/screen-specs-classes.md:399, admin-web/screen-specs-classes.md:400, admin-web/screen-specs-classes.md:402, admin-web/screen-specs-classes.md:410, admin-web/screen-specs-classes.md:411, admin-web/screen-specs-classes.md:417, admin-web/screen-specs-members.md:170, admin-web/screen-specs-members.md:180 |
| 325 | 350 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:453, admin-web/screen-flows.md:455, admin-web/screen-flows.md:456, admin-web/screen-flows.md:457, admin-web/screen-specs-classes.md:154, admin-web/screen-specs-classes.md:183, admin-web/screen-specs-classes.md:184, admin-web/screen-specs-classes.md:185, admin-web/screen-specs-classes.md:187, admin-web/screen-specs-classes.md:200, admin-web/screen-specs-classes.md:208, admin-web/screen-specs-classes.md:214, admin-web/screen-specs-classes.md:215, admin-web/screen-specs-classes.md:216, admin-web/screen-specs-classes.md:217, admin-web/screen-specs-classes.md:226, admin-web/screen-specs-classes.md:505 |
| 326 | 351 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:265, admin-web/screen-flows.md:224, admin-web/screen-flows.md:487, admin-web/screen-flows.md:488, admin-web/screen-flows.md:489, admin-web/screen-flows.md:490, admin-web/screen-specs-announcements.md:36, admin-web/screen-specs-announcements.md:37, admin-web/screen-specs-announcements.md:74, admin-web/screen-specs-announcements.md:89, admin-web/screen-specs-announcements.md:95, admin-web/screen-specs-announcements.md:103, admin-web/screen-specs-announcements.md:110, admin-web/screen-specs-announcements.md:114, admin-web/screen-specs-announcements.md:118, admin-web/screen-specs-announcements.md:119, admin-web/screen-specs-announcements.md:120, admin-web/screen-specs-announcements.md:127, admin-web/screen-specs-announcements.md:128, admin-web/screen-specs-announcements.md:136, admin-web/screen-specs-announcements.md:143, admin-web/screen-specs-announcements.md:145, admin-web/screen-specs-announcements.md:154, admin-web/screen-specs-announcements.md:195 |
| 328 | 353 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:379, admin-web/screen-specs-members.md:76, admin-web/screen-specs-members.md:101, admin-web/screen-specs-members.md:108, backend/evidence/2026-12-17-journey-4.md:35, backend/evidence/2026-12-17-journey-4.md:54, backend/evidence/2026-12-17-journey-4.md:458, backend/evidence/2026-12-17-journey-4.md:494 |
| 330 | 355 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:376, admin-web/screen-specs-common.md:161, admin-web/screen-specs-common.md:163, admin-web/screen-specs-members.md:69, admin-web/screen-specs-members.md:77, admin-web/screen-specs-members.md:78, admin-web/screen-specs-members.md:80, admin-web/screen-specs-members.md:81, admin-web/screen-specs-members.md:88, admin-web/screen-specs-members.md:97 |
| 332 | 357 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:263, admin-web/backend-requests.md:275, admin-web/screen-flows.md:433, admin-web/screen-specs-classes.md:254, admin-web/screen-specs-classes.md:287, admin-web/screen-specs-classes.md:502, admin-web/screen-specs-members.md:259, admin-web/screen-specs-members.md:260 |
| 334 | 359 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:465, admin-web/screen-flows.md:466, admin-web/screen-flows.md:468, admin-web/screen-flows.md:622, admin-web/screen-flows.md:764, admin-web/screen-specs-classes.md:65, admin-web/screen-specs-classes.md:184, admin-web/screen-specs-classes.md:188, admin-web/screen-specs-classes.md:356, admin-web/screen-specs-classes.md:357, admin-web/screen-specs-classes.md:363, admin-web/screen-specs-classes.md:364, admin-web/screen-specs-classes.md:374, admin-web/screen-specs-classes.md:377, admin-web/screen-specs-classes.md:378, admin-web/screen-specs-classes.md:380, admin-web/screen-specs-classes.md:402, admin-web/screen-specs-classes.md:408, admin-web/screen-specs-classes.md:409, admin-web/screen-specs-common.md:149, admin-web/screen-specs-common.md:150, admin-web/screen-specs-common.md:280, admin-web/screen-specs-members.md:163 |
| 336 | 361 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:400, admin-web/screen-flows.md:478, admin-web/screen-specs-members.md:204, backend/evidence/2026-12-18-journey-9.md:12 |
| 340-385 | 개정됨 → 새 365-400 (같음·개정) | backend/spring-migration-impact.md:128 |
| 340-388 | 개정됨 → 새 365-403 (같음·개정) | admin-web/screen-flows.md:811 |
| 342 | 개정됨 → 새 367 | admin-web/backend-requests.md:38, admin-web/backend-requests.md:120, admin-web/backend-requests.md:121, admin-web/backend-requests.md:122, admin-web/backend-requests.md:123, admin-web/screen-flows.md:41, admin-web/screen-flows.md:42, admin-web/screen-flows.md:53, admin-web/screen-flows.md:72, admin-web/screen-flows.md:96, admin-web/screen-flows.md:120, admin-web/screen-flows.md:121, admin-web/screen-flows.md:133, admin-web/screen-flows.md:140, admin-web/screen-flows.md:225, admin-web/screen-flows.md:675, admin-web/screen-flows.md:710, admin-web/screen-specs-common.md:47 |
| 346 | 371 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:121, admin-web/screen-flows.md:143, admin-web/screen-flows.md:322, admin-web/screen-specs-app-admin.md:615, backend/evidence/2026-12-17-journey-2.md:29, backend/evidence/2026-12-17-journey-2.md:31, backend/evidence/2026-12-17-journey-2.md:360, backend/evidence/2026-12-17-journey-2.md:367, backend/evidence/2026-12-17-journey-2.md:411 |
| 346-349 | 개정됨 → 새 371-374 (같음·개정) | backend/spring-migration-impact.md:260 |
| 347 | 372 (내용 같음, 줄만 이동) | admin-web/backend-requests.md:120, admin-web/backend-requests.md:121, admin-web/backend-requests.md:173, admin-web/backend-requests.md:195, admin-web/backend-requests.md:239, admin-web/backend-requests.md:240, admin-web/screen-flows.md:94, admin-web/screen-flows.md:118, admin-web/screen-flows.md:138, admin-web/screen-flows.md:542, admin-web/screen-flows.md:546, admin-web/screen-flows.md:547, admin-web/screen-flows.md:717, admin-web/screen-flows.md:718, admin-web/screen-flows.md:811, admin-web/screen-specs-account-settings.md:303, admin-web/screen-specs-app-admin.md:55, admin-web/screen-specs-app-admin.md:64, admin-web/screen-specs-app-admin.md:83, admin-web/screen-specs-app-admin.md:85, admin-web/screen-specs-app-admin.md:106, admin-web/screen-specs-app-admin.md:182, admin-web/screen-specs-app-admin.md:188, admin-web/screen-specs-app-admin.md:200, admin-web/screen-specs-app-admin.md:209, admin-web/screen-specs-app-admin.md:213, admin-web/screen-specs-app-admin.md:227, admin-web/screen-specs-app-admin.md:233, admin-web/screen-specs-app-admin.md:241, admin-web/screen-specs-app-admin.md:246, admin-web/screen-specs-app-admin.md:267, admin-web/screen-specs-app-admin.md:286, admin-web/screen-specs-app-admin.md:288, admin-web/screen-specs-app-admin.md:299, admin-web/screen-specs-app-admin.md:302, admin-web/screen-specs-app-admin.md:304, admin-web/screen-specs-app-admin.md:310, admin-web/screen-specs-app-admin.md:315, admin-web/screen-specs-app-admin.md:327, admin-web/screen-specs-app-admin.md:663, admin-web/screen-specs-app-admin.md:664, admin-web/screen-specs-app-admin.md:665, admin-web/screen-specs-app-admin.md:666, admin-web/screen-specs-app-admin.md:674, admin-web/screen-specs-app-admin.md:675, admin-web/screen-specs-app-admin.md:676, admin-web/screen-specs-app-admin.md:819, admin-web/screen-specs-app-admin.md:826, admin-web/screen-specs-app-admin.md:827, admin-web/screen-specs-app-admin.md:829, backend/evidence/2026-12-17-journey-4.md:31, backend/evidence/2026-12-17-journey-4.md:459 |
| 347-348 | 개정됨 → 새 372-373 (같음·개정) | admin-web/screen-flows.md:545, admin-web/screen-flows.md:710 |
| 348 | 개정됨 → 새 373 | admin-web/backend-requests.md:122, admin-web/backend-requests.md:123, admin-web/backend-requests.md:174, admin-web/backend-requests.md:181, admin-web/backend-requests.md:186, admin-web/backend-requests.md:219, admin-web/backend-requests.md:221, admin-web/screen-flows.md:93, admin-web/screen-flows.md:137, admin-web/screen-flows.md:140, admin-web/screen-flows.md:276, admin-web/screen-flows.md:531, admin-web/screen-flows.md:544, admin-web/screen-flows.md:557, admin-web/screen-flows.md:558, admin-web/screen-flows.md:560, admin-web/screen-flows.md:561, admin-web/screen-flows.md:569, admin-web/screen-flows.md:610, admin-web/screen-flows.md:721, admin-web/screen-flows.md:722, admin-web/screen-specs-account-settings.md:283, admin-web/screen-specs-app-admin.md:56, admin-web/screen-specs-app-admin.md:98, admin-web/screen-specs-app-admin.md:170, admin-web/screen-specs-app-admin.md:497, admin-web/screen-specs-app-admin.md:503, admin-web/screen-specs-app-admin.md:504, admin-web/screen-specs-app-admin.md:513, admin-web/screen-specs-app-admin.md:524, admin-web/screen-specs-app-admin.md:530, admin-web/screen-specs-app-admin.md:538, admin-web/screen-specs-app-admin.md:554, admin-web/screen-specs-app-admin.md:572, admin-web/screen-specs-app-admin.md:588, admin-web/screen-specs-app-admin.md:708, admin-web/screen-specs-app-admin.md:709, admin-web/screen-specs-app-admin.md:719, admin-web/screen-specs-app-admin.md:720, admin-web/screen-specs-app-admin.md:721, admin-web/screen-specs-app-admin.md:763, admin-web/screen-specs-app-admin.md:820, admin-web/screen-specs-common.md:379, backend/evidence/2026-12-17-journey-4.md:32, backend/evidence/2026-12-17-journey-4.md:459 |
| 349 | 374 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:121, admin-web/screen-flows.md:143, admin-web/screen-flows.md:323, admin-web/screen-specs-app-admin.md:616, backend/evidence/2026-12-17-journey-2.md:30, backend/evidence/2026-12-17-journey-2.md:367 |
| 350-351 | 개정됨 → 새 375-378 (개정) | backend/evidence/2026-12-18-journey-7.md:144 |
| 350-360 | 개정됨 → 새 375-381 (같음·개정) | backend/spring-migration-impact.md:261 |
| 351 | 개정됨 → 새 375 | backend/evidence/2026-12-18-journey-10.md:17 |
| 354 | 개정됨 → 새 375-378 (바뀐 구간 전체, 비슷한 줄 없음) | admin-web/screen-flows.md:811, backend/evidence/2026-12-17-first-migration.md:374, backend/spring-migration-impact.md:235 |
| 355-357 | 개정됨 → 새 378-380 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:36, backend/spring-migration-impact.md:240 |
| 364 | 개정됨 → 새 385 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:242 |
| 368 | 개정됨 → 새 387 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:242 |
| 376-385 | 개정됨 → 새 391-400 (같음·개정) | backend/spring-migration-impact.md:262 |
| 384-385 | 399-400 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:17 |
| 399-404 | 개정됨 → 새 414-419 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:12 |
| 404 | 419 (내용 같음, 줄만 이동) | backend/evidence/2026-12-18-journey-10.md:16, backend/evidence/2026-12-18-journey-10.md:22, backend/evidence/2026-12-18-journey-6.md:340 |
| 461-513 | 개정됨 → 새 473-525 (같음·개정) | backend/spring-migration-impact.md:368 |
| 463 | 475 (내용 같음, 줄만 이동) | admin-web/screen-flows.md:99, admin-web/screen-flows.md:125, admin-web/screen-flows.md:226, admin-web/screen-flows.md:290, member-app/flows/p0-rest-api-check.md:13, member-app/flows/p0-rest-api-check.md:14 |
| 478 | 개정됨 → 새 490 | backend/evidence/2026-12-17-journey-2.md:342, backend/evidence/2026-12-17-journey-3.md:33, backend/evidence/2026-12-17-journey-3.md:333, backend/evidence/2026-12-17-journey-4.md:38, member-app/flows/states.md:42, member-app/flows/states.md:82 |
| 479 | 491 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:38, member-app/flows/states.md:97, member-app/flows/states.md:123 |
| 479-507 | 개정됨 → 새 491-519 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:10 |
| 482-507 | 개정됨 → 새 494-519 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:12 |
| 487 | 499 (내용 같음, 줄만 이동) | admin-web/screen-specs-classes.md:374 |
| 494 | 개정됨 → 새 506 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:374 |
| 496-507 | 개정됨 → 새 508-519 (같음·개정) | backend/evidence/2026-12-18-journey-7.md:146 |
| 497-507 | 개정됨 → 새 508-519 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:15 |
| 498 | 개정됨 → 새 508-510 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:38, backend/evidence/2026-12-18-journey-7.md:121 |
| 507 | 개정됨 → 새 519 | backend/evidence/2026-12-18-journey-5.md:24, backend/evidence/2026-12-18-journey-5.md:39, backend/evidence/2026-12-18-journey-7.md:121 |
| 511 | 개정됨 → 새 523 | backend/evidence/2026-12-18-journey-5.md:40, backend/evidence/2026-12-18-journey-5.md:283 |

## 08 · `docs/plan/stages/08-backend.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 7-12 | 개정됨 → 새 7-30 (같음·개정) | backend/spring-migration-impact.md:134 |
| 10 | 개정됨 → 새 9-30 (바뀐 구간 전체, 비슷한 줄 없음) | member-app/copy.md:699 |
| 11 | 개정됨 → 새 9-30 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:45, backend/spring-migration-impact.md:380 |
| 12 | 개정됨 → 새 30 | backend/evidence/2026-12-17-journey-2.md:38, backend/evidence/2026-12-17-journey-2.md:39 |
| 18-29 | 개정됨 → 새 36-47 (같음·개정) | backend/spring-migration-impact.md:134 |
| 20 | 개정됨 → 새 38-40 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-impact.md:134 |
| 20-23 | 개정됨 → 새 38-41 (같음·개정) | backend/evidence/2026-12-17-first-migration.md:35 |
| 21 | 개정됨 → 새 39 | backend/evidence/2026-12-17-journey-2.md:25, backend/evidence/2026-12-17-journey-2.md:26, backend/evidence/2026-12-17-journey-2.md:27, backend/evidence/2026-12-17-journey-2.md:35, backend/evidence/2026-12-17-journey-2.md:36, backend/evidence/2026-12-17-journey-2.md:37, backend/evidence/2026-12-17-journey-2.md:38, backend/evidence/2026-12-17-journey-2.md:46, backend/evidence/2026-12-17-journey-2.md:316, backend/evidence/2026-12-17-journey-2.md:374 |
| 22 | 개정됨 → 새 40 | backend/evidence/2026-12-17-journey-2.md:41, backend/evidence/2026-12-17-journey-3.md:24, backend/evidence/2026-12-17-journey-3.md:26, backend/evidence/2026-12-17-journey-3.md:27, backend/evidence/2026-12-17-journey-3.md:32, backend/evidence/2026-12-17-journey-3.md:34, backend/evidence/2026-12-17-journey-3.md:42, backend/evidence/2026-12-17-journey-3.md:306, backend/evidence/2026-12-17-journey-3.md:349, backend/evidence/2026-12-17-journey-3.md:368 |
| 23 | 41 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:40, backend/evidence/2026-12-17-journey-2.md:47, backend/evidence/2026-12-17-journey-3.md:36, backend/evidence/2026-12-17-journey-4.md:25, backend/evidence/2026-12-17-journey-4.md:30, backend/evidence/2026-12-17-journey-4.md:39, backend/evidence/2026-12-17-journey-4.md:70, backend/evidence/2026-12-17-journey-4.md:392, backend/evidence/2026-12-17-journey-4.md:444, backend/evidence/2026-12-17-journey-4.md:467, backend/evidence/2026-12-18-journey-6.md:354 |
| 24 | 개정됨 → 새 42-45 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:18, backend/evidence/2026-12-18-journey-5.md:31, backend/evidence/2026-12-18-journey-5.md:347 |
| 24-29 | 개정됨 → 새 42-47 (같음·개정) | backend/evidence/2026-12-17-journey-4.md:41 |
| 25 | 개정됨 → 새 43 | backend/evidence/2026-12-18-journey-6.md:17, backend/evidence/2026-12-18-journey-6.md:21, backend/evidence/2026-12-18-journey-6.md:27, backend/evidence/2026-12-18-journey-6.md:28, backend/evidence/2026-12-18-journey-6.md:295, backend/evidence/2026-12-18-journey-6.md:338, backend/evidence/2026-12-18-journey-6.md:353 |
| 26 | 개정됨 → 새 42-45 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-2.md:42, backend/evidence/2026-12-18-journey-7.md:96 |
| 26-29 | 개정됨 → 새 42-47 (같음·개정) | backend/evidence/2026-12-18-journey-6.md:39 |
| 27 | 개정됨 → 새 45 | backend/evidence/2026-12-18-journey-5.md:339 |
| 27-29 | 개정됨 → 새 45-47 (같음·개정) | backend/evidence/2026-12-18-journey-7.md:158 |
| 27-31 | 개정됨 → 새 45-49 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:5 |
| 28-31 | 개정됨 → 새 46-49 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:9 |
| 29-31 | 개정됨 → 새 47-49 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:11 |
| 31 | 개정됨 → 새 49 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:24, backend/evidence/2026-12-18-journey-5.md:25, backend/evidence/2026-12-18-journey-5.md:27, backend/evidence/2026-12-18-journey-5.md:28, backend/evidence/2026-12-18-journey-5.md:30, backend/evidence/2026-12-18-journey-5.md:31, backend/evidence/2026-12-18-journey-5.md:40, backend/evidence/2026-12-18-journey-5.md:280, backend/evidence/2026-12-18-journey-5.md:283, backend/evidence/2026-12-18-journey-5.md:347, backend/evidence/2026-12-18-journey-5.md:359, backend/spring-migration-impact.md:66 |
| 33-75 | 개정됨 → 새 51-73 (같음·개정) | backend/spring-migration-impact.md:134 |
| 35 | 개정됨 → 새 53 | backend/evidence/2026-12-17-first-migration.md:379 |
| 37 | 개정됨 → 새 55 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:379 |
| 53 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:24, backend/evidence/2026-12-17-first-migration.md:371, backend/evidence/2026-12-17-first-migration.md:379, backend/evidence/2026-12-17-journey-2.md:25, backend/evidence/2026-12-17-journey-3.md:24 |
| 55 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:25 |
| 56 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:26 |
| 57 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:27 |
| 58 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:28 |
| 59 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:29 |
| 60 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:30 |
| 61 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:31 |
| 62 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:32 |
| 63 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:33 |
| 65 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:377, backend/evidence/2026-12-17-first-migration.md:379 |
| 65-68 | 개정됨 → 새 71-73 (개정) | backend/evidence/2026-12-17-first-migration.md:34 |
| 67 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:377, backend/evidence/2026-12-17-journey-3.md:38, backend/evidence/2026-12-17-journey-3.md:55, backend/evidence/2026-12-17-journey-3.md:161, backend/evidence/2026-12-17-journey-3.md:329 |
| 68 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:35, backend/evidence/2026-12-17-journey-3.md:38, backend/evidence/2026-12-17-journey-3.md:55, backend/evidence/2026-12-17-journey-3.md:161, backend/evidence/2026-12-17-journey-3.md:324, backend/evidence/2026-12-17-journey-3.md:329, backend/evidence/2026-12-17-journey-3.md:365 |
| 69 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/spring-migration-decision.md:53, backend/spring-migration-impact.md:349 |
| 71 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-4.md:27, backend/evidence/2026-12-17-journey-4.md:225, backend/evidence/2026-12-17-journey-4.md:311, backend/evidence/2026-12-17-journey-4.md:392, backend/evidence/2026-12-17-journey-4.md:409, backend/evidence/2026-12-17-journey-4.md:410, backend/evidence/2026-12-17-journey-4.md:453 |
| 74 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-2.md:336, backend/evidence/2026-12-17-journey-2.md:375 |
| 75 | 개정됨 → 새 71-73 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-3.md:28, backend/evidence/2026-12-17-journey-3.md:43, backend/evidence/2026-12-17-journey-3.md:323, backend/evidence/2026-12-17-journey-3.md:355 |
| 77-84 | 개정됨 → 새 75-82 (같음·개정) | backend/spring-migration-impact.md:134 |
| 79-84 | 개정됨 → 새 77-82 (같음·개정) | backend/spring-migration-impact.md:366 |
| 81 | 개정됨 → 새 79 | backend/evidence/2026-12-17-journey-3.md:30, backend/evidence/2026-12-17-journey-3.md:33, backend/evidence/2026-12-17-journey-3.md:306 |
| 82 | 80 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-4.md:38, backend/evidence/2026-12-17-journey-4.md:392, backend/evidence/2026-12-17-journey-4.md:411, backend/evidence/2026-12-17-journey-4.md:412, backend/evidence/2026-12-18-journey-10.md:11 |
| 83 | 개정됨 → 새 81 | backend/evidence/2026-12-17-journey-3.md:332, backend/evidence/2026-12-18-journey-6.md:35 |
| 86-92 | 개정됨 → 새 86-92 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:11, backend/spring-migration-impact.md:367 |
| 86-102 | 개정됨 → 새 86-102 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:9 |
| 88-99 | 개정됨 → 새 88-99 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:5 |
| 94-102 | 개정됨 → 새 94-102 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:18, backend/evidence/2026-12-18-journey-7.md:158 |
| 100 | 개정됨 → 새 100 | backend/evidence/2026-12-17-journey-4.md:25, backend/evidence/2026-12-17-journey-4.md:47, backend/evidence/2026-12-17-journey-4.md:426, backend/evidence/2026-12-18-journey-6.md:34, backend/evidence/2026-12-18-journey-6.md:36, backend/evidence/2026-12-18-journey-6.md:95, backend/evidence/2026-12-18-journey-6.md:353, backend/evidence/2026-12-18-journey-6.md:361 |

## local-setup · `docs/backend/local-setup.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 52-66 | 개정됨 → 새 52-70 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:11 |
| 59-94 | 개정됨 → 새 61-98 (같음·개정) | backend/evidence/2026-12-18-journey-9.md:11 |
| 83 | 개정됨 → 새 85-92 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 84 | 개정됨 → 새 85-92 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:377, backend/evidence/2026-12-17-first-migration.md:379 |
| 85 | 개정됨 → 새 85-92 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 90 | 개정됨 → 새 94-95 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 97 | 개정됨 → 새 101 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 97-104 | 개정됨 → 새 101-108 (같음·개정) | backend/evidence/2026-12-17-first-migration.md:237, backend/evidence/2026-12-17-first-migration.md:362 |
| 99 | 개정됨 → 새 103 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-17-journey-2.md:345, backend/evidence/2026-12-17-journey-2.md:369, backend/evidence/2026-12-17-journey-3.md:364, backend/evidence/2026-12-17-journey-4.md:463 |
| 111-119 | 개정됨 → 새 112-120 (같음·개정) | backend/spring-migration-impact.md:130 |
| 113-118 | 개정됨 → 새 114-119 (같음·개정) | backend/evidence/2026-12-17-journey-2.md:38 |
| 115-118 | 개정됨 → 새 116-119 (같음·개정) | backend/evidence/2026-12-17-journey-2.md:370 |
| 117 | 118 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-2.md:39, backend/evidence/2026-12-17-journey-4.md:464 |
| 120-161 | 개정됨 → 새 121-156 (같음·개정) | backend/evidence/2026-12-18-journey-10.md:18, backend/evidence/2026-12-18-journey-9.md:11 |
| 125 | 126 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:363 |
| 130 | 개정됨 → 새 131 | backend/evidence/2026-12-17-journey-2.md:372 |
| 139 | 137 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:39, backend/evidence/2026-12-17-first-migration.md:373, backend/evidence/2026-12-17-first-migration.md:376 |
| 142 | 개정됨 → 새 138 (바뀐 구간 전체, 비슷한 줄 없음) | backend/evidence/2026-12-18-journey-5.md:24, backend/evidence/2026-12-18-journey-5.md:359, backend/evidence/2026-12-18-journey-6.md:338 |
| 146 | 140 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:67 |
| 146-157 | 개정됨 → 새 140-152 (같음·개정) | backend/evidence/2026-12-17-journey-2.md:373 |
| 146-167 | 개정됨 → 새 140-160 (같음·개정) | backend/evidence/2026-12-18-journey-8.md:11 |
| 152-155 | 개정됨 → 새 146-149 (같음·개정) | backend/evidence/2026-12-17-journey-4.md:76, backend/evidence/2026-12-18-journey-6.md:102 |

## roadmap · `docs/plan/roadmap.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 3 | 개정됨 → 새 3 | backend/spring-migration-impact.md:65 |
| 9 | 개정됨 → 새 9 | backend/spring-migration-impact.md:133 |
| 16 | 개정됨 → 새 16 | backend/spring-migration-impact.md:133, backend/spring-migration-impact.md:356 |

## auth-constraint-design · `docs/backend/auth-constraint-design.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 18-24 | 20-26 (내용 같음, 줄만 이동) | backend/spring-migration-impact.md:129, backend/spring-migration-impact.md:273 |
| 21 | 23 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:28, backend/evidence/2026-12-17-journey-3.md:43 |
| 24 | 26 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 30-35 | 32-37 (내용 같음, 줄만 이동) | backend/spring-migration-impact.md:285 |
| 32 | 34 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:377, backend/evidence/2026-12-17-first-migration.md:379 |
| 33 | 35 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 34 | 36 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:372, backend/evidence/2026-12-17-first-migration.md:379 |
| 133 | 135 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:353, backend/evidence/2026-12-17-journey-3.md:388, backend/evidence/2026-12-17-journey-4.md:422, backend/evidence/2026-12-17-journey-4.md:460, backend/evidence/2026-12-17-journey-4.md:479 |
| 148 | 150 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-journey-3.md:27, backend/evidence/2026-12-17-journey-3.md:349, backend/evidence/2026-12-17-journey-3.md:354, backend/evidence/2026-12-17-journey-4.md:32, backend/evidence/2026-12-17-journey-4.md:152, backend/evidence/2026-12-17-journey-4.md:450, backend/evidence/2026-12-17-journey-4.md:488 |
| 283 | 285 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:371, backend/evidence/2026-12-17-first-migration.md:379 |
| 283-288 | 285-290 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:371 |
| 290 | 292 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:38 |
| 332 | 334 (내용 같음, 줄만 이동) | backend/evidence/2026-12-17-first-migration.md:379 |

## README · `docs/README.md`

| 옛 줄(51030d8) | 새 위치 | 인용하는 곳 |
|---|---|---|
| 10 | 개정됨 → 새 10 | backend/spring-migration-impact.md:136 |

> 2026-12-20 Spring Boot 전환 결정과 동시성 단순화 결정 1~9에 맞춘 설계 문서 개정에 따라 만들었다([결정 기록](spring-migration-decision.md)).
