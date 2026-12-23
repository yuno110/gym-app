# gym-app 문서 안내

**[회원 모바일 앱 출시 로드맵](plan/roadmap.md)**에서 현재 진행 상태와 다음 작업을 확인하세요. 진행 상태는 이 로드맵을 기준으로 합니다.

계획 번호는 개발 단계를, 설계 번호는 원문 문서를 가리킵니다. 예를 들어 1~7단계 계획은 한 파일에 모았고, 설계 원문은 기존 번호와 파일명을 유지한 채 일곱 파일로 나눠 두었습니다.

## 단계별 계획

- [1~7단계 · 설계 기준선](plan/stages/01-07-baseline.md)
- [8단계 · Spring Boot와 백엔드](plan/stages/08-backend.md)
- [9단계 · 회원 앱 UI/UX 설계](plan/stages/09-member-design.md)
- [10단계 · 회원 앱 프로젝트 초기 구축](plan/stages/10-member-setup.md)
- [11단계 · 회원 앱 기능별 개발](plan/stages/11-member-features.md)
- [12단계 · 관리자 웹앱 병행 개발](plan/stages/12-admin-web.md)
  - 관리자 웹앱 개발을 시작할 때는 [START.md](admin-web/START.md)를 먼저 읽습니다.
  - [관리자 웹 메뉴 구조·화면 목록·업무 흐름](admin-web/screen-flows.md)에서 메뉴 나무, 화면 ID, 베타 업무 흐름, 관리자 API 대응과 남은 결정을 확인합니다.
  - [관리자 웹 화면 상세 · 공통 규칙과 화면 틀](admin-web/screen-specs-common.md)에서 화면 틀, 목록·입력·상태·오류 안내 공통 규칙, 센터 선택과 권한 없음 안내 화면을 확인합니다.
  - [관리자 웹 화면 상세 · 회원 영역](admin-web/screen-specs-members.md)에서 등록 신청·신청 검토·회원 목록·회원 상세·수강권 등록·수강권 상세 화면과 추가 요청 조회 요구 초안을 확인합니다.
  - [관리자 웹 화면 상세 · 수업 영역](admin-web/screen-specs-classes.md)에서 수업 일정·수업 개설·수업 상세와 명단(출석 체크·폐강)·수업 수정·수업 종류·대리 취소 확인 화면과 기간별 수업 목록 요구 초안을 확인합니다.
  - [관리자 웹 화면 상세 · 공지 영역](admin-web/screen-specs-announcements.md)에서 공지 목록·공지 작성·공지 상세 화면을 확인합니다.
  - [관리자 웹 화면 상세 · 수업 템플릿](admin-web/screen-specs-class-templates.md)에서 수업 템플릿 목록·등록·수정 화면, 수업 개설의 템플릿 불러오기와 템플릿 저장·조회 요구 초안을 확인합니다.
  - [관리자 웹 화면 상세 · 로그인·계정·예약 규칙 설정](admin-web/screen-specs-account-settings.md)에서 로그인·계정 메뉴·예약 규칙 설정 화면, 자동 로그아웃과 비밀번호 규칙, 센터 설정 조회·로그인 기능의 요구 초안을 확인합니다.
  - [관리자 웹 화면 상세 · 앱 관리자 영역](admin-web/screen-specs-app-admin.md)에서 센터 목록·생성·상세·기본 정보 수정, 최고 관리자 발급·초기화, 전체 목록에서 센터 선택·전환과 최고 관리자 화면 재사용, 앱 관리자 기능의 요구 초안을 확인합니다.
  - [관리자 웹 · 백엔드에 요청할 기능과 확인할 사항](admin-web/backend-requests.md)에서 이전 요청 Q-1~Q-80의 기록과 화면 영역별로 필요한 호출, 원문에서 달라지는 자리를 확인합니다. 새 요청은 여기에 적지 않습니다.
  - [관리자 웹과 백엔드의 요청 문서](requests/README.md)에서 새 요청을 올리고 답변하는 방법을 확인합니다. 같은 폴더에 끝나지 않은 요청이 있습니다.
- [13단계 · 출시 후보 통합 테스트](plan/stages/13-integration.md)
- [14단계 제안 · 배포와 운영 준비](plan/stages/14-release.md)

## 8·9단계 작업 자료

- [백엔드 로컬 준비](backend/local-setup.md)에서 개발 환경 사전점검과 초기화 절차, DB 권한·인증 시험 항목을 확인합니다.
- [화면별 요청·응답 대조표](member-app/startup-api-matrix.md)에서 앱 시작부터 첫 센터 등록까지 API 예시와 화면별 복귀 규칙을 찾습니다.
- [회원 앱 화면과 이동 흐름](member-app/screen-flows.md)에서 필수 요구사항별 화면과 이동 경로를 찾고 디자인 방향을 비교합니다.
- [회원 앱 디자인 시스템](member-app/design-system.md)에서 B 카드형 기준의 색 역할·대비, 색상(청록·데님·핑크) 값, 서체·간격, 부품 상태 규격을 확인합니다.
- [회원 앱 P0 흐름 시안](member-app/flows/README.md)에서 시작·로그인·가입·비밀번호 찾기·센터 신청·첫 승인 홈·알림 내역·설정·센터 관리·탈퇴·수강권·공지·마이페이지·수업예약 시안과 시나리오별 시안 검토 기록을 확인합니다.
- [회원 앱 화면 문구 원문](member-app/copy.md)에서 문구 작성 규칙, 화면·상태별 확정 문구와 사용자가 확정한 핵심 문구를 확인합니다.
- [약관 공개 사이트 W 호스팅 결정](backend/terms-site-hosting.md)에서 W 호스팅 방식 결정과 조사 근거, 문서 반영 항목을 확인합니다.
- [auth 권한 제약 설계 결정](backend/auth-constraint-design.md)에서 Supabase auth 스키마 권한 제약에 따른 세션 검사·가입·관리자 부여 결정과 조사 근거, 8-8·8-9 확인 항목을 확인합니다.
- [백엔드 Spring Boot 전환 결정 기록](backend/spring-migration-decision.md)에서 2026-12-20에 확정한 Spring Boot + 관리형 PostgreSQL 완전 전환(자체 인증)과 세부 결정 D1~D17, 우선순위와 작업 순서를 확인합니다.
- [백엔드 Spring Boot 전환 영향 범위](backend/spring-migration-impact.md)에서 전환 판단에 쓴 산출물별 영향, 새로 만들 것, 기존 결정의 폐기·유지 분류를 확인합니다.
- [예약 동시성 단순화 설계 기록](backend/concurrency-simplification.md)에서 Supabase 시절에 확정한 단순화 결정 1~9의 원문과 근거를 확인합니다. 현재 동작은 05·07이 기준입니다.

## 설계 원문

### 공통 기반 01~02 · `docs/foundation/`

- [01 기술 스택](foundation/01-tech-stack.md)
- [02 회원 앱 요구사항](foundation/02-requirements.md)

### 백엔드 03~07 · `docs/backend/`

- [03 데이터베이스 설계](backend/03-database-design.md)
- [04 테이블 상세 명세](backend/04-table-specification.md)
- [05 비즈니스 로직과 DB 함수 상세 설계](backend/05-database-functions.md)
- [06 RLS와 접근 권한 상세 설계](backend/06-security.md)
- [07 API 요청·응답 명세](backend/07-api-specification.md)
- [구현된 OpenAPI 계약과 두 앱의 클라이언트 생성·시험](../contracts/README.md)
