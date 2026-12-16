# gym-app 문서 안내

**[회원 모바일 앱 출시 로드맵](plan/roadmap.md)**에서 현재 진행 상태와 다음 작업을 확인하세요. 진행 상태는 이 로드맵을 기준으로 합니다.

계획 번호는 개발 단계를, 설계 번호는 원문 문서를 가리킵니다. 예를 들어 1~7단계 계획은 한 파일에 모았고, 설계 원문은 기존 번호와 파일명을 유지한 채 일곱 파일로 나눠 두었습니다.

## 단계별 계획

- [1~7단계 · 설계 기준선](plan/stages/01-07-baseline.md)
- [8단계 · Supabase 환경 구축과 백엔드 개발](plan/stages/08-backend.md)
- [9단계 · 회원 앱 UI/UX 설계](plan/stages/09-member-design.md)
- [10단계 · 회원 앱 프로젝트 초기 구축](plan/stages/10-member-setup.md)
- [11단계 · 회원 앱 기능별 개발](plan/stages/11-member-features.md)
- [12단계 · 관리자 웹앱 병행 개발](plan/stages/12-admin-web.md)
- [13단계 · 출시 후보 통합 테스트](plan/stages/13-integration.md)
- [14단계 제안 · 배포와 운영 준비](plan/stages/14-release.md)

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
