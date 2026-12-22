# 회원 앱 화면 문구 원문

[화면 흐름](screen-flows.md) · [요청·응답 대조표](startup-api-matrix.md) · [디자인 시스템](design-system.md) · [흐름 시안 검토 기록](flows/README.md) · [기획 02](../foundation/02-requirements.md) · [07 오류 코드](../backend/07-api-specification.md#wire)

회원 앱 화면 문구의 **원문**(source of truth)이다. 화면 글은 원문 다섯 문서([screen-flows.md](screen-flows.md)·[startup-api-matrix.md](startup-api-matrix.md)·[01-tech-stack.md](../foundation/01-tech-stack.md)·[02-requirements.md](../foundation/02-requirements.md)·[design-system.md](design-system.md))에 화면 글(UI 문구: 따옴표·굵은 글로 적은 화면 글이나 부품 규격의 글)로 있으면 그 문서가 원문이고, 없으면 이 문서가 원문이다. 원문 다섯 문서에 화면 글로 있는 것은 이 문서로 옮기지 않는다([5절](#5-원문에-있어-옮기지-않은-글)). 설명 글에 같은 낱말이 나올 뿐인 글(예: “영문 대문자”, “최소 지원 버전”)은 화면 글이 아니어서 2절에 둔다. 02-requirements.md는 첫 문단에 화면에 보이는 글의 최종 원문은 이 문서가 기준이라고 적었다(2026-12-17 사용자 결정 A, 1.7절). 두 기준의 순서는 결정 A를 따른다: 같은 화면 글이 원문 다섯 문서와 이 문서에 다르게 있으면 이 문서가 기준이고, 원문 문서의 그 글은 고치지 않고 1.7절에 기록한다. 앞의 “원문 다섯 문서에 있으면 그 문서가 원문”은 그 글이 이 문서에 없을 때만 쓴다.

- 상태: **문구 확정(2026-12-17)**. 2026-12-17 사용자 결정("워커가 전체 초안을 쓰고, 앱 동작을 정하는 핵심 문구 10~15개만 골라 사용자가 검토한다. 나머지는 초안대로 확정")에 따라 1차로 2절의 핵심이 아닌 글을 확정하고, 핵심 13개(3절)는 확정안을 시안에 넣어 파선 밑줄로 표시한 채 사용자 검토에 올렸다. 같은 날 검증 지적을 보완했다: 1.2 입력 오류 꼴을 원문(02-requirements.md 164줄)에 맞추고, 제목이 할 일이던 4개(F1-20·F1-26·F2-17·F3-07)를 무슨 일 제목으로 바꾸고(핵심 K04·K07·K09는 1차 확정안을 대안으로 남김), 시간 뒤 표기를 원문 “잠시 뒤에”로 맞췄다. 이어 1.2·1.3에 목록 설명 요소를 더해 어느 요소에도 들지 않던 F6-14를 분류했다(화면 글은 그대로). 이어 같은 날 사용자가 핵심 13개를 **확정**했다("전부 권고대로"): K05는 대안 ③(상황별)을 골라 가입·찾기 중인 다섯 상태의 진행 표시·사유를 “인증” 정리로 바꾸고 K09 본문을 그에 맞췄으며(C-18·C-19·F3-08), 나머지 12개는 확정안 그대로다(3절). 시안의 파선 밑줄 표시와 조작판의 검토 대기 목록은 뗐다([흐름 시안 문구 규칙](flows/README.md#문구-규칙)). 이어 같은 날 사용자 결정 A로 02-requirements.md 164줄(AUTH-07)의 만료 안내를 K07 확정안에 맞추고, 그 문서 첫 문단에 화면에 보이는 글의 최종 원문은 이 문서가 기준이라고 적었다(1.7절). 이어 같은 날 범위 밖이던 P0 11행의 흐름 시안 7~12를 그리며 새 글을 2.9~2.15절에 더하고, 사용자가 미리 정한 핵심 12개(K14~K25, 2026-12-17 사용자 확정 “전부 권고대로”)를 3절에, 가상 정보를 7절에 더했다(나머지 새 글은 결정 D03에 따라 이 초안대로 확정). 이어 같은 날 독립 검증 지적을 반영했다: K16·K19 확정 글을 사용자가 확정한 결정 목록 5절 ①과 같게 되돌려 탈퇴 상세 소제목 “탈퇴하면 이렇게 돼요”(옛 F9-08, 번호는 비워 둠)와 홀딩 확인창 기간 줄의 일수(F10-28)·오늘 시작 경고의 끝 마침표(F10-29)를 뺐고, 길이 상한을 넘던 F8-21(22자)·F10-31(29자)을 상한 안으로 줄이고, F10-09에 마침표를 찍었다. 2.9~2.15절 위치 열은 위치 추출의 틀 자리를 값 종류(숫자·날짜·이름)로만 받도록 고쳐 다시 모아 F8-08의 잘못 걸린 26곳을 뺐고, 흐름 시안에 더한 상태(마이페이지에서 연 프로필 수정, 번호 변경 두 번째 교체 확인, 신청 카드 STATE_CHANGED, 홀딩 회수·오늘 시작한 수업·숨긴 권 단축, 홀딩 충돌에서 연 수업 시트)의 글을 넣었다(새 글은 F7-52 하나). 확정 글과 화면 글의 허용 차이는 3절 머리에 적었다. 이어 같은 날 재검증 지적으로 회수 뒤 17을 다시 읽은 수강권 탭(`10#pass-tab-revoked`, 남은 카드 한 장)을 더해 그 상태의 글을 위치 열에 넣었다(새 글 없음).
- 기준: 흐름 시안 main `8eda1db`의 임시 문구 목록(보이는 글 144개, 밑줄로 표시하지 못하는 글 14개)과 [검토 기록 5절](flows/README.md#5-결정-결과) #3의 거절 알림 후속 작업.
- 범위: 9단계 첫 공동 결과물 흐름 시안(흐름 1~6)의 글과, 시안이 없는 번호 변경 실패 재시도(핵심 K08). 범위 밖이던 P0 11행(설정·센터 관리·로그아웃·탈퇴·수강권 상세·홀딩·공지·마이페이지)의 흐름 시안 7~12 글은 2026-12-17 2.9~2.15절에 더했다(K08은 흐름 7 `phone-fail`에 쓰였다). 2026-12-22 수업예약 탭(흐름 13)·색상 고르기(흐름 7)·수강권 카드(흐름 10)에 생긴 새 글은 **아직 확정하지 않은 임시 문구**라 이 문서에 넣지 않고 [임시 문구 목록](flows/temp-phrases.md#temp-2026-12-22)에 두었다.

## 1. 작성 규칙

근거는 원문 문서의 화면 글(따옴표로 적은 글)과 [design-system.md](design-system.md) 5절 서체·글자 크기 규칙, 7절 부품 규격이다.

### 1.1 말투

- **해요체**로 쓴다. 원문 화면 글은 1.7절의 말투가 다른 네 글(합쇼체·높임·명령형)을 빼면 모두 해요체다: “등록된 센터가 없어요. 다니는 센터를 찾아 등록해 보세요”, “이미 가입된 번호예요”, “보유한 수강권이 없어요. 센터에 문의해 주세요”, “이 예약은 앱에서 취소할 수 없어요”, “빈자리가 생기면 자동으로 예약되고 1회 차감돼요”.
- 부탁은 “~해 주세요”, 확인창 제목은 “~할까요?”로 묻는다(원문 “기초 요가를 예약할까요?”, “승인되면 알려 드릴까요?”). 앱이 하는 일은 “~해요”, “~알려 드려요”로 쓴다.
- 권유는 원문 “다니는 센터를 찾아 등록해 보세요”처럼 “~해 보세요”로 쓸 수 있다. 그 밖의 높임 ‘-시-’(“하셨어요”, “없으신가요”, “불러오세요”)는 새 문구에 쓰지 않는다. 회원을 주어로 세우지 않고 일이나 대상을 주어로 쓴다(“인증번호가 맞지 않아요”).
- 회원에게는 내부 역할·자료 이름 대신 회원이 아는 말을 쓴다: 관리자 → **센터**, 기기 → **폰**(원문 “폰 설정”, “이번 폰”), 세션 → **로그인**. 이 규칙의 예외로, K05 ③(2026-12-17 확정)에 따라 가입·찾기 중인 다섯 상태(`2#already-member`·`2#restart`·`2#admin-denied`·`3#verify-incomplete`·`3#lost`)에서는 회원이 로그인했다고 느끼지 않으므로 세션을 **인증**으로 쓴다(C-18·C-19·F3-08).

### 1.2 문장 부호와 꼴

- 제목·버튼·라벨·사유 글·진행 표시·토스트는 한 문장이며 마침표를 찍지 않는다(원문 “가입된 계정이 없어요”, “이미 가입된 번호예요”).
- 입력 오류는 ‘무슨 일’ 한 문장으로 쓰고, 필요하면 ‘할 일’ 한 문장을 더해 두 문장까지 쓴다. 두 문장이면 앞 문장 끝에만 마침표를 찍고 마지막 문장에는 찍지 않는다(원문 “인증번호가 맞지 않아요”: 02-requirements.md 164줄. 두 문장 꼴은 2절 F2-14 “인증번호가 맞지 않아요. 다시 입력해 주세요”이며, 옛 02-requirements.md 164줄 만료 안내 “인증 시간이 지났어요. 다시 받아 주세요”의 꼴이다. 그 만료 안내는 2026-12-17 사용자 결정 A로 K07 확정안에 맞춰 바뀌었다: 1.7절). 빈 칸·같은 비밀번호처럼 할 일이 곧 무슨 일인 오류는 할 일 한 문장으로 쓸 수 있다(원문 “예전과 다른 비밀번호를 입력해 주세요”: 01-tech-stack.md 417줄).
- 설명(안내 상자 설명·빈 화면 설명·본문 단락)은 문장마다 마침표를 찍고 두 문장까지 쓴다.
- 항목 목록(점 목록)은 화면 본문(탈퇴 상세)이면 설명처럼 문장마다 마침표를 찍고, 확인창 영향 목록이면 항목의 마지막 문장에 마침표를 찍지 않는다(원문 “횟수 1회가 복구돼요”: 02-requirements.md 400줄, design-system.md 7절 확인창 영향 목록). 두 문장 항목은 입력 오류처럼 앞 문장 끝에만 찍는다. 항목 하나는 설명 길이 상한(1.3)을 따른다.
- 목록 설명(목록 맨 위에서 그 목록에 무엇이 모였는지 알리는 글)은 문장이 아닌 명사구 하나로 쓰고 마침표를 찍지 않는다(F6-14 “{센터 이름} 알림과 모든 센터의 등록 결과”). 바로 위 설명과 달리 무슨 일·할 일을 담지 않으며, 그런 내용이 필요하면 안내 상자나 빈 화면 설명으로 쓴다. 명사구라 해요체 어미가 없는 것은 라벨과 같다.
- 버튼은 동작 이름으로 끝맺는다(“다시 시도”, “동의하고 신청”, “처음부터 가입하기”). 같은 동작은 화면이 달라도 같은 이름을 쓴다.
- 진행 표시는 “(목적어) ~하는 중”으로 쓴다(“약관을 불러오는 중”). 원문 “신청 결과 확인 중”은 원문이라 그대로 둔다. 처리 중 버튼은 원문 “처리 중…”이다.
- 경고·안내 상자는 기호(⚠·ⓘ·✓) + 굵은 제목 + 설명 순서다(design-system.md 7절 경고·안내 상자). 기호는 글에 넣지 않고 부품이 붙인다.

### 1.3 길이(글자 크기 120%에서 넘치지 않는 범위)

390pt 화면에서 본문 영역은 약 358pt, 카드 안은 약 322pt다. 휴대폰 글자 크기는 120%까지만 따르므로(2026-12-22 결정) 가장 클 때 `title-24`는 28.8pt, `body-15`는 18pt이고 한 줄에 한글 약 13~20자가 들어간다. 상한 글자 수는 처음에 200%를 기준으로 정한 값이라 120%에서는 여유가 있으며 그대로 쓴다. 글은 낱말 단위로 줄을 바꾸므로(design-system.md 8절 7항 `keep-all`) 넘침은 한 낱말이 한 줄보다 길 때만 생긴다. 그래서 길이 상한은 줄 수를, 낱말 상한은 넘침을 막는다. 글자 수는 공백을 포함하고 값 자리(`{센터 이름}`)는 시안 가상 값으로 센다.

| 요소(서체) | 상한 | 120%에서 |
|---|---|---|
| 화면 제목·확인창 제목(`title-24`·`heading-19`) | 18자 | 두 줄 이하 |
| 안내 상자 제목·빈 화면 제목(`body-15`·`body-16`) | 24자 | 두 줄 이하 |
| 설명·본문(`label-14`·`body-15`) | 60자, 두 문장 | 네 줄 이하 |
| 목록 설명(`label-14`) | 24자, 마침표 없는 명사구 하나 | 두 줄 이하(안내 상자 제목·빈 화면 제목과 같은 상한). F6-14는 21자로 두 줄 |
| 버튼(`button-17`)·글자 버튼 | 10자 | 가로 전체 버튼은 한 줄. 반씩 나눈 버튼은 6자까지 한 줄이고 넘으면 두 줄로 늘어난다 |
| 버튼 비활성 사유·입력 오류(`label-14`) | 28자 | 두 줄 이하 |
| 진행 표시·토스트 | 20자 | 두 줄 이하 |
| 라벨·조건 항목·단계 표시·칩(`label-14`·`body-15`·`small-13`) | 16자 | 칩은 줄을 바꾸지 않으므로 8자 이하 |
| 알림 제목 / 본문 | 12자 / 60자 | 목록 행 안에서 줄바꿈 |
| 낱말(띄어쓰기 없는 덩어리) | 8자 | 본문·제목에서 한 줄 안. 2절 확정안의 가장 긴 덩어리는 “업데이트하면” 6자(앱 가칭 “gym-app”과 휴대폰 번호·시각처럼 숫자가 든 덩어리 제외. 숫자는 한글보다 폭이 좁다) |

2절 확정안은 모두 상한 안이다(생성 스크립트로 계산, 2.9~2.15절은 2026-12-17 검증 지적으로 F8-21·F10-31을 줄인 뒤 다시 계산). 실제 넘침은 흐름 시안 123개 상태 × 라이트·다크 × 기본·200% 렌더링 점검으로 확인했다([검토 기록 4절](flows/README.md#4-자체-점검-결과), 흐름 7~12를 더한 점검은 [8.4절](flows/README.md#84-자체-점검-결과2026-12-17)). 이 점검은 당시 기준(200%)이며, B 카드형을 적용한 흐름은 120%로 점검한다([10절](flows/README.md#flows-1-6)).

### 1.4 숫자·날짜·시간

- 숫자는 아라비아 숫자로 쓰고 단위는 붙인다: “30초”, “6자리”, “10분”, “만 14세”, “1회”. 남은 시간처럼 바뀌는 값은 시안 예시값으로 적고 앱은 실제 값을 넣는다(“다시 받기까지 n초”).
- 휴대폰 번호는 “010-0000-0000” 꼴로 하이픈을 넣어 보인다(screen-flows.md 93줄 010 구분 표시).
- 날짜는 “M월 D일”, 올해가 아니면 “YYYY년 M월 D일”로 쓰고 앞 0을 붙이지 않는다. 시각은 24시간제 “HH:MM”이며 오전·오후를 쓰지 않는다. 시각은 한국 시각이다.
- 회원이 판단에 쓰는 수업 일시에는 요일을 괄호로 넣는다(원문 “취소 마감 6월 18일 (목) 16:00”). 알림 시각처럼 지난 기록에는 요일을 넣지 않는다(“1월 10일 10:00”).
- 시간이 지난 뒤를 말할 때는 원문 “잠시 뒤에 다시 시도해 주세요”(02-requirements.md 286줄)처럼 “뒤에”로 쓴다(“30초 뒤에 로그인할 수 있어요”, “잠시 뒤에 자동으로 다시 확인해요”). “확인한 뒤”처럼 동작 뒤는 그대로 쓴다.
- 입력칸 안내문은 꼴을 영문 기호 대신 예시로 보인다(“예: 2000-01-31”). 자리 수를 보이는 숫자 꼴은 그대로 둔다(“000000”, “010-0000-0000”).

### 1.5 오류·안내 문구 구조

- **무슨 일 + 할 일**: 제목에 무슨 일이 있었는지, 설명이나 버튼에 회원이 할 일을 쓴다(“인터넷에 연결되어 있지 않아요” + “연결되면 다시 시도해 주세요.”). 할 일이 버튼 하나뿐이면 설명에서 버튼 이름을 그대로 부른다(“결과 확인을 눌러 주세요”).
- 제목(화면 제목·안내 제목·빈 화면 제목·완료 안내 제목)은 할 일로 쓰지 않는다(“이 폰의 로그인이 끝났어요” + “다시 로그인해 주세요.”). 예외는 확인창 제목뿐이며, 1.1대로 할 일을 “~할까요?”로 묻는다. 2절 확정안에 할 일 제목은 없다. 3절 대안 중 할 일 제목(K01 ①, K02 ①, K04 ③, K07 ①·②, K08 ①, K09 ②·③)은 비교용으로 남긴 글이며 2026-12-17 사용자 확정에서 고르지 않았다.
- 알 수 없는 결과는 성공·실패로 단정하지 않고 “아직 알 수 없어요”, “확인하지 못했어요”라고 쓴다(screen-flows.md 171·179줄 불명은 보류). 중복 제출을 막아야 하면 하지 말 일을 함께 쓴다(“다시 신청하지 말고”).
- 바뀌지 않은 것을 밝혀야 회원이 안심하는 경우에는 그것도 쓴다(“저장된 정보는 그대로 있어요”).
- 비활성 버튼에는 사유 글을 함께 둔다(design-system.md 7절 버튼 비활성 사유). 사유는 할 수 있게 되는 조건이나 할 일로 쓴다(“연결되면 로그인할 수 있어요”).

### 1.6 금지 표현

- 책임 전가: 회원 탓으로 읽히는 말(“잘못 입력하셨어요”, “시도가 너무 많아요”), 이유 없는 사과(“죄송합니다”).
- 기술 용어와 내부 이름: 세션·서버·토큰·API·RPC·HTTP·호출 번호(A3·09 등)·W·OTP·429, 오류 코드(`STATE_CHANGED`·`TERMS_CHANGED` 등), 영문 상태값.
- 모호한 실패: “오류가 발생했습니다”, “문제가 생겼어요”처럼 무엇이 안 됐는지 없는 글.
- 느낌표·물음 남발, 줄임말, 합쇼체(“~습니다”, “~하시겠습니까”)와 명령형 “~하세요”(권유 “~해 보세요”는 1.1대로 쓸 수 있음).
- 관리자 전용 거절처럼 밝히면 안 되는 이유(계정 종류·내부 판정)는 쓰지 않는다.

### 1.7 원문 글 중 이 규칙·확정안과 어긋나는 글(보고만 하고 고치지 않음)

원문 문서는 문구 작업에서 고치지 않고, 해당 화면 문구를 정할 때 함께 다룬다. 다만 02-requirements.md 164줄(AUTH-07)은 K07이 원문 꼴(대안 ③)이 아닌 확정안으로 확정돼(2026-12-17) 화면 글과 달라졌고, 같은 날 사용자 결정 A로 그 줄을 K07 확정안에 맞추고 그 문서 첫 문단에 화면에 보이는 글의 최종 원문은 이 문서가 기준이라고 적었다. 아래 표의 그 행은 해결 기록으로 남긴다. 로그아웃 행도 2026-12-17 K14 확정으로 화면 글이 이 문서의 확정안으로 정해져 해결 기록으로 남기며, 나머지 네 행은 그대로다.

| 원문 글 | 위치 | 어긋나는 규칙·확정안 |
|---|---|---|
| (해결됨) “로그아웃 하시겠습니까” | screen-flows.md 230줄, 02-requirements.md 280줄 | 1.1 해요체(합쇼체·높임). **해결(2026-12-17 K14 확정)**: 확인창 제목은 확정안 “로그아웃할까요?”(F9-01)이고 결정 A로 이 문서가 기준이라 원문 문서는 고치지 않는다 |
| “예정된 수업이 없습니다” | screen-flows.md 288줄, 02-requirements.md 340줄 | 1.1 해요체(합쇼체) |
| “완료됐어요. 최신 정보를 다시 불러오세요” | screen-flows.md 180줄 | 1.6 명령형 “~하세요”. 흐름 시안 `4#done-refresh-fail`은 원문 “신청 완료 · 상태 다시 확인”과 2절 F4 확정안을 쓴다 |
| “계정이 없으신가요?” | screen-flows.md 93줄, 02-requirements.md 128·145줄 | 1.1 높임 ‘-시-’ |
| (해결됨) 옛 원문 “인증 시간이 지났어요. 다시 받아 주세요” | 02-requirements.md 164줄(AUTH-07), 2026-12-17 결정 A 전 | 1.2 입력 오류 꼴에는 맞았으나 3절 K07 확정안과 달랐다. 확정안은 앞 문장 “인증 시간이 지났어요”(02-requirements.md 164줄과 같음)만 입력 오류로 두고, 할 일은 확인 버튼 비활성 사유 “새 인증번호를 받아 주세요”로 쓴다. “다시 받아”는 같은 번호를 다시 받는다고 읽힐 수 있어서다. 옛 원문 꼴은 K07 대안 ③. **해결(2026-12-17 사용자 결정 A)**: 02-requirements.md 164줄을 이 확정안에 맞춰 이제 어긋나지 않는다 |
| “잠시 후 다시 시도해 주세요. 계속되면 운영팀에 문의해 주세요” | 02-requirements.md 829줄 | 1.4 시간 뒤는 “뒤에”(같은 문서 286줄 “잠시 뒤에 다시 시도해 주세요”와 다름) |

## 2. 확정 문구

흐름 시안의 임시 문구 158개(보이는 글 144개, 밑줄로 표시하지 못하는 글 14개)와 거절 알림 등 새 문구의 확정안이다. 위치는 `흐름#상태`(흐름 HTML의 `?s=` 값)다. 기존 임시 문구 중 원문 문서에 이미 있는 7개는 옮기지 않았다([5절](#5-원문에-있어-옮기지-않은-글)). 핵심 열에 번호가 있는 글은 [3절](#3-핵심-문구2026-12-17-사용자-확정) 핵심 문구이며, 2026-12-17 사용자 검토로 확정했다(K05는 대안 ③을 확정해 C-04·C-05에서 가입·찾기 상태를 C-18·C-19로 나눔). `{센터 이름}`·`{휴대폰 번호}`는 값이 들어가는 자리이고 "예:" 뒤는 시안의 가상 값을 넣은 모습이다. 2.9~2.15절은 흐름 시안 7~12의 새 글이며(기존 임시 문구가 없어 그 열은 “(새 문구)”), 위치의 상태는 렌더링 점검으로 모았다. 흐름 7~12에서 2.1~2.8절과 원문 다섯 문서의 글을 그대로 다시 쓴 곳은 이 절에 다시 적지 않았다.

### 2.1 공통(두 흐름 이상)

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| C-01 | 빈 화면 설명·안내 설명 · `1#version-error` `3#phone-error` `4#error` `4#search-error` `5#pass-error` `6#inbox-error` `6#inbox-error-none` | 연결을 확인한 뒤 다시 시도해 주세요. | 연결을 확인한 뒤 다시 시도해 주세요. | screen-flows.md:171 연결 끊김·일시 오류는 다시 시도, 02 APP-02. 무슨 일(제목) + 할 일 구조의 할 일 |  |
| C-02 | 안내 제목 · `1#login-offline` `4#offline` | 인터넷에 연결되어 있지 않아요 | 인터넷에 연결되어 있지 않아요 | screen-flows.md:171 오프라인 안내, 대조표 11줄 오프라인 미전송 | [K03](#k03) |
| C-03 | 안내 설명 · `1#login-offline` `4#offline` | 연결한 뒤 다시 시도해 주세요. | 연결되면 다시 시도해 주세요. | screen-flows.md:171 연결 회복 때 자동 제출하지 않음 → 회원이 다시 시도 | [K03](#k03) |
| C-04 | 진행 표시(갱신 표시·로딩) · `1#incomplete` `1#ending-resume` | 이번 세션 종료 확인 중 | 이 폰의 로그인을 정리하는 중 | screen-flows.md:79·81·87 "이번 세션 종료 확인 후 …", 규칙 1.6 기술 용어(세션) 금지. K05 ③ 확정(2026-12-17)으로 로그인에서 온 상태만 남기고 가입·찾기 상태는 C-18로 나눴다(흐름 1만 남았으나 짝인 C-18 곁에 두려고 ID 유지) | [K05](#k05) |
| C-05 | 버튼 비활성 사유 · `1#incomplete` | 세션 종료를 확인한 뒤 이동할 수 있어요 | 로그인 정리가 끝나면 이동할 수 있어요 | screen-flows.md:231 로그아웃 E1 완료 뒤에만 로그인 또는 지정한 인증 단계로. K05 ③ 확정으로 가입·찾기 상태는 C-19로 나눴다(ID 유지는 C-04와 같은 이유) | [K05](#k05) |
| C-06 | 안내 제목 · `2#terms-error` `4#consent-error` | 약관을 불러오지 못했어요 | 약관을 불러오지 못했어요 | screen-flows.md:154 W 오류는 원문 재조회, 대조표 35·65줄 |  |
| C-07 | 안내 설명 · `2#terms-error` `4#consent-error` | 동의하려면 약관을 다시 불러와 주세요. | 동의하려면 약관을 다시 불러와 주세요. | screen-flows.md:154 W 오류는 원문 재조회 |  |
| C-08 | 보조 버튼 · `2#terms-error` `4#consent-error` | 다시 불러오기 | 다시 불러오기 | screen-flows.md:154 원문 재조회 |  |
| C-09 | 안내 제목 · `2#terms-mismatch` `2#terms-changed` `4#terms-changed` | 약관이 바뀌었어요 | 약관이 바뀌었어요 | screen-flows.md:106·154 TERMS_CHANGED는 선택 해제 후 현행본 재동의 | [K10](#k10) |
| C-10 | 안내 설명 · `2#terms-mismatch` `2#terms-changed` `4#terms-changed` | 바뀐 약관을 확인하고 다시 동의해 주세요. | 바뀐 약관을 확인하고 다시 동의해 주세요. | screen-flows.md:106·154 | [K10](#k10) |
| C-11 | 비밀번호 조건 항목 · `2#info` `2#info-filled` `2#info-errors` `2#info-checking` `2#info-registered` `2#info-limited` `3#new-password` `3#pw-busy` `3#same-password` | 영문 대문자 | 영문 대문자 | screen-flows.md:94 영문 대·소문자를 항목별로, 02 AUTH-05 |  |
| C-12 | 비밀번호 조건 항목 · `2#info` `2#info-filled` `2#info-errors` `2#info-checking` `2#info-registered` `2#info-limited` `3#new-password` `3#pw-busy` `3#same-password` | 영문 소문자 | 영문 소문자 | screen-flows.md:94 영문 대·소문자를 항목별로 |  |
| C-13 | 비밀번호 조건 항목 · `2#info` `2#info-filled` `2#info-errors` `2#info-checking` `2#info-registered` `2#info-limited` `3#new-password` `3#pw-busy` `3#same-password` | 비밀번호 일치 | 비밀번호 일치 | screen-flows.md:94 일치 여부를 항목별로, design-system.md 7절 비밀번호 조건 목록 "확인 칸 일치" |  |
| C-14 | 본문 · `2#otp` `2#otp-wrong` `2#otp-expired` `2#otp-verifying` `2#reauth` `3#otp` `3#otp-expired` `3#otp-verifying` | 010-0000-0001로 보낸 인증번호 6자리를 입력해 주세요. | {휴대폰 번호}로 보낸 인증번호 6자리를 입력해 주세요.<br>예: 010-0000-0001로 보낸 인증번호 6자리를 입력해 주세요. | screen-flows.md:95 6자리 코드, 숫자 규칙 1.4(번호는 010-0000-0000 꼴) |  |
| C-15 | 주 버튼 · `2#otp` `2#otp-wrong` `2#otp-expired` `2#reauth` `2#otp-exceeded` `2#otp-limited` `3#otp` `3#otp-expired` `3#otp-exceeded` `3#otp-limited` `4#access-denied` | 확인 | 확인 | screen-flows.md:95 6자리 코드 확인(A2), 대조표 69줄 접근 거절 확인 뒤 09 |  |
| C-16 | 버튼 비활성 사유 · `2#otp-expired` `2#reauth` `2#otp-exceeded` `3#otp-expired` `3#otp-exceeded` | 인증번호를 다시 받아 주세요 | 새 인증번호를 받아 주세요 | screen-flows.md:95 만료는 오류 안내 후 다시 받기 | [K07](#k07) |
| C-17 | 로딩 표시 · `2#done` `3#reset-done` `4#loading` | 등록된 센터 확인 중 | 등록된 센터를 확인하는 중 | screen-flows.md:116 09 등록 센터와 신청 확인, 규칙 1.2 진행 표시 꼴 |  |
| C-18 | 진행 표시(갱신 표시) · `2#already-member` `2#restart` `2#admin-denied` `3#verify-incomplete` `3#lost` | 이번 세션 종료 확인 중 | 진행 중인 인증을 정리하는 중 | screen-flows.md:79·81·87 "이번 세션 종료 확인 후 …", screen-flows.md:106 찾기 유실·관리자 전용 거절도 이번 S를 끝낸 뒤 다시. 가입·찾기 중에는 회원이 문자 인증만 했을 뿐 로그인했다고 느끼지 않아 “인증”으로 부른다(K05 ③, 2026-12-17 사용자 확정). C-04에서 나눔. 규칙 1.2 진행 표시 꼴, 1.3 진행 표시 20자 안(16자) | [K05](#k05) |
| C-19 | 버튼 비활성 사유 · `2#already-member` `2#restart` `2#admin-denied` `3#verify-incomplete` `3#lost` | 세션 종료를 확인한 뒤 이동할 수 있어요 | 인증 정리가 끝나면 이동할 수 있어요 | screen-flows.md:231 로그아웃 E1 완료 뒤에만 로그인 또는 지정한 인증 단계로. K05 ③(C-18과 같은 말). C-05에서 나눔. 규칙 1.5 사유는 할 수 있게 되는 조건, 1.3 사유 28자 안(20자) | [K05](#k05) |

### 2.2 흐름 1 · 시작·버전·로그인·세션

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F1-01 | 로딩 표시 · `1#boot` | 버전 확인 중 | 버전을 확인하는 중 | screen-flows.md:92 시작 화면에서 X1 플랫폼 행 조회 |  |
| F1-02 | 화면 제목 · `1#update-block` | 업데이트가 필요해요 | 업데이트가 필요해요 | screen-flows.md:59·92 최소 미만은 스토어 이동과 재조회만, 02 APP-01 | [K01](#k01) |
| F1-03 | 안내 제목 · `1#update-block` | 지금 버전으로는 이용할 수 없어요 | 지금 버전으로는 이용할 수 없어요 | screen-flows.md:92 뒤로 가기로 차단 우회 불가 | [K01](#k01) |
| F1-04 | 안내 설명 · `1#update-block` | 스토어에서 최신 버전으로 업데이트한 뒤 다시 열어 주세요. | 스토어에서 최신 버전으로 업데이트해 주세요. | screen-flows.md:60 스토어 복귀 때 X1 재조회(다시 열 필요 없음) | [K01](#k01) |
| F1-05 | 라벨 · `1#update-block` | 지금 버전 | 지금 버전 | 02 APP-01 버전 판정, 대조표 19줄 빌드 9 |  |
| F1-06 | 라벨 · `1#update-block` | 최소 지원 버전 | 최소 지원 버전 | 02 APP-01 "최소 지원 버전보다"(450줄), 대조표 19줄 최소 10 |  |
| F1-07 | 주 버튼 · `1#update-block` `1#update-suggest` | 스토어로 이동 | 스토어로 이동 | screen-flows.md:92 스토어 이동 |  |
| F1-08 | 보조 버튼 · `1#update-block` | 다시 확인 | 다시 확인 | screen-flows.md:92 재조회 |  |
| F1-09 | 화면 제목 · `1#update-suggest` | 새 버전이 있어요 | 새 버전이 있어요 | screen-flows.md:92 최소 이상 최신 미만은 업데이트 안내 후 계속 |  |
| F1-10 | 안내 제목 · `1#update-suggest` | 업데이트하면 최신 기능을 쓸 수 있어요 | 업데이트하면 최신 기능을 쓸 수 있어요 | screen-flows.md:92 업데이트 안내 |  |
| F1-11 | 안내 설명 · `1#update-suggest` | 지금 버전으로도 계속 이용할 수 있어요. | 지금 버전으로도 계속 이용할 수 있어요. | screen-flows.md:92 안내 후 계속 |  |
| F1-12 | 보조 버튼 · `1#update-suggest` | 계속 | 나중에 하기 | screen-flows.md:92 안내 후 계속. 스토어로 이동과 짝인 미루기 동작이라 동사형으로 |  |
| F1-13 | 빈 화면 제목 · `1#version-error` | 앱 정보를 확인하지 못했어요 | 앱 버전을 확인하지 못했어요 | screen-flows.md:61 X1 누락 또는 장애 → 일시 오류, 무엇을 못 했는지 구체적으로 |  |
| F1-14 | 로딩 표시 · `1#restore` | 로그인 확인 중 | 로그인 상태를 확인하는 중 | screen-flows.md:63 A5 미결 복구 우선, 02 AUTH-10 |  |
| F1-15 | 로딩 표시 · `1#session-invalid` | 로그인 상태를 확인하는 중 | 로그인 상태를 확인하는 중 | screen-flows.md:173 일반 세션 무효는 A5의 원 인증 전용 확인 |  |
| F1-16 | 버튼 비활성 사유 · `1#login` `1#session-gone` | 휴대폰 번호와 비밀번호를 입력해 주세요 | 휴대폰 번호와 비밀번호를 입력해 주세요 | screen-flows.md:93 로그인 입력, screen-flows.md:168 필요한 값이 없으면 제출을 막는다 |  |
| F1-17 | 안내 제목 · `1#login-fail` | 휴대폰 번호 또는 비밀번호를 확인해 주세요 | 휴대폰 번호 또는 비밀번호가 맞지 않아요 | screen-flows.md:93 A3 실패 시 두 값 중 어느 것이 틀렸는지 구별하지 않는다 | [K02](#k02) |
| F1-18 | 안내 설명 · `1#login-fail` | (새 문구) | 확인한 뒤 다시 입력해 주세요. | 규칙 1.5 무슨 일 + 할 일. K02 제목과 짝 | [K02](#k02) |
| F1-19 | 버튼 비활성 사유 · `1#login-offline` | 연결된 뒤 로그인할 수 있어요 | 연결되면 로그인할 수 있어요 | screen-flows.md:171 연결 회복 때 자동 제출하지 않는다 | [K03](#k03) |
| F1-20 | 안내 제목 · `1#login-429` `1#login-locked` | 요청이 많아 잠시 기다려야 해요 | 잠시 로그인할 수 없어요 | screen-flows.md:171 429는 허용 시점까지 대기, 대조표 11줄. 규칙 1.5 제목은 무슨 일 | [K04](#k04) |
| F1-21 | 안내 설명 · `1#login-429` | 30초 뒤 다시 시도할 수 있어요. | 요청이 많아 30초 뒤에 다시 시도할 수 있어요. | screen-flows.md:171 429 허용 시점. 30초는 시안 예시(n초) | [K04](#k04) |
| F1-22 | 버튼 비활성 사유 · `1#login-429` | 30초 뒤 다시 시도할 수 있어요 | 30초 뒤에 로그인할 수 있어요 | screen-flows.md:171 허용 시점까지 제출 막음, 규칙 1.4 “뒤에” | [K04](#k04) |
| F1-23 | 본문 · `1#incomplete` `1#incomplete-ready` | 회원가입을 약관 동의부터 다시 진행해 주세요. | 회원가입을 약관 동의부터 다시 진행해 주세요. | screen-flows.md:100 02 false → 미완료 안내 → 이번 S 종료 확인 → 가입 1 |  |
| F1-24 | 주 버튼 · `1#incomplete` `1#incomplete-ready` | 회원가입 처음부터 | 처음부터 가입하기 | screen-flows.md:81 종료 확인 후 가입 처음, 규칙 1.2 버튼은 동작으로 끝맺음 |  |
| F1-25 | 화면 제목 · `1#session-invalid` | 로그인 상태 확인 | 로그인 상태 확인 | screen-flows.md:173 A5로 한 번 갱신해 확인하는 동안 내용 가림 |  |
| F1-26 | 안내 제목 · `1#session-gone` | 다시 로그인해 주세요 | 이 폰의 로그인이 끝났어요 | screen-flows.md:173 갱신도 세션 무효이고 같은 U·S, 규칙 1.1 기기는 "폰". 규칙 1.5 제목은 무슨 일(1차 확정안 “다시 로그인해 주세요”는 설명으로 내림) |  |
| F1-27 | 안내 설명 · `1#session-gone` | 이 폰의 로그인이 끝났어요. | 다시 로그인해 주세요. | screen-flows.md:173 갱신도 세션 무효일 때만 로그인으로. 규칙 1.5 할 일은 설명에 |  |
| F1-28 | 안내 제목 · `1#session-hold` | 로그인 상태를 확인하지 못했어요 | 로그인 상태를 확인하지 못했어요 | screen-flows.md:89·173 판정 불가 → 접근 보류·확인 재개 |  |
| F1-29 | 안내 설명 · `1#session-hold` | 저장된 정보는 그대로 두었어요. 연결을 확인한 뒤 다시 확인해 주세요. | 저장된 정보는 그대로 있어요. 연결을 확인한 뒤 확인 재개를 눌러 주세요. | screen-flows.md:172 확인 장애는 자료를 유지하고 표시만 보류, 버튼 "확인 재개"(원문 글)를 할 일로 |  |
| F1-30 | 화면 제목 · `1#ending-resume` | 이전 로그인 정리 중 | 이전 로그인을 정리하고 있어요 | screen-flows.md:231 중단된 로그아웃 E1을 다시 보내 이번 S를 종료, 대조표 25줄 종료 재개. 제목은 진행 표시와 겹치지 않게 문장으로 |  |
| F1-31 | 본문(보조) · `1#ending-resume` | 끝나면 로그인 화면으로 이동해요. | 끝나면 로그인 화면으로 이동해요. | screen-flows.md:231 E1 완료 뒤에만 로그인 |  |

### 2.3 흐름 2 · 가입과 중단 복구

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F2-01 | 본문 · `2#terms` `2#terms-all` `2#terms-error` `2#terms-mismatch` `2#terms-changed` | 이용하려면 아래 약관에 동의해 주세요. | 이용하려면 아래 약관에 동의해 주세요. | screen-flows.md:94 가입 1 W 이용약관·개인정보 수집 동의 |  |
| F2-02 | 주 버튼 · `2#terms-loading` `2#terms` `2#terms-all` `2#terms-error` `2#terms-mismatch` `2#terms-changed` | 다음 | 다음 | screen-flows.md:94 가입 1 → 2, 02 AUTH-04 둘 다 동의해야 다음 |  |
| F2-03 | 버튼 비활성 사유 · `2#terms-loading` `2#terms` `2#terms-error` `2#terms-mismatch` `2#terms-changed` | 필수 약관에 모두 동의해야 다음으로 갈 수 있어요 | 필수 약관에 모두 동의해 주세요 | screen-flows.md:17 필수 동의, 규칙 1.5 사유는 할 일로 짧게 |  |
| F2-04 | 로딩 표시 · `2#terms-loading` | 약관을 불러오는 중 | 약관을 불러오는 중 | screen-flows.md:168 첫 조회는 진행 표시 |  |
| F2-05 | 시안 자리 글 · `2#terms-doc` | 약관 원문(W의 버전 HTML)을 앱 안 웹페이지로 이 자리에 열어요. 원문 문구는 아직 정하지 않았어요. | 이 자리에 약관 원문 웹페이지가 열려요. | screen-flows.md:94 원문은 앱 안에서 W 약관 웹페이지(버전 HTML)를 연다(2026-12-17 결정 #5). 시안의 자리 표시이며 앱에 나오는 글이 아니다. 약관 원문 문구는 이 문서 범위 밖 |  |
| F2-06 | 아이콘 글자 버튼 · `2#info` `2#info-filled` `2#info-errors` `2#info-limited` | 달력 | 달력 | screen-flows.md:94 생년월일 달력 |  |
| F2-07 | 입력 오류 · `2#info-errors` | 비밀번호가 일치하지 않아요 | 비밀번호가 일치하지 않아요 | screen-flows.md:94 일치 여부 |  |
| F2-08 | 입력 오류 · `2#info-errors` | 실명을 입력해 주세요 | 실명을 입력해 주세요 | screen-flows.md:94 실명 필수 |  |
| F2-09 | 버튼 비활성 사유 · `2#info` | 모든 항목을 입력해 주세요 | 모든 항목을 입력해 주세요 | screen-flows.md:94 미입력은 발송 전 차단 |  |
| F2-10 | 버튼 비활성 사유 · `2#info-errors` | 표시된 항목을 고쳐 주세요 | 표시된 항목을 고쳐 주세요 | screen-flows.md:94 만 14세 미만·미입력 발송 전 차단 |  |
| F2-11 | 글자 버튼 · `2#info` `2#info-filled` | 이전 단계 | 이전 단계 | screen-flows.md:96 인증 전 뒤로 가기는 이전 입력 단계 |  |
| F2-12 | 안내 설명 · `2#info-registered` | 이 번호로 로그인해 주세요. | 이 번호로 로그인해 주세요. | screen-flows.md:94 01 true면 "이미 가입된 번호예요"와 로그인 |  |
| F2-13 | 글자 버튼 · `2#otp` `2#otp-wrong` `2#otp-expired` `2#otp-verifying` `2#reauth` `2#otp-exceeded` `2#otp-limited` | 번호 바꾸기 | 번호 바꾸기 | screen-flows.md:96 번호를 바꾸면 이전 코드는 버린다 |  |
| F2-14 | 입력 오류 · `2#otp-wrong` | 인증번호가 맞지 않아요. 다시 입력해 주세요 | 인증번호가 맞지 않아요. 다시 입력해 주세요 | screen-flows.md:95 오입력은 다시 입력. 규칙 1.2 입력 오류 꼴(무슨 일 + 할 일, 옛 02-requirements.md 164줄 만료 안내와 같은 꼴), 앞 문장은 원문 02-requirements.md 164줄 “인증번호가 맞지 않아요” |  |
| F2-15 | 로딩 표시 · `2#finishing` | 가입을 마무리하는 중 | 가입을 마무리하는 중 | screen-flows.md:101 A4 후 03, 대조표 38줄 |  |
| F2-16 | 완료 안내 제목 · `2#done` | 가입이 완료됐어요 | 가입이 완료됐어요 | screen-flows.md:101 03 성공 시 로그인 유지 → 09 |  |
| F2-17 | 안내 제목 · `2#reauth` | 문자 인증을 다시 해 주세요 | 인증한 지 10분이 지났어요 | screen-flows.md:106 인증 근거가 부족하면 문자 인증부터 재확인(REAUTH_REQUIRED), auth-constraint-design.md 결정 4(otp 10분). 규칙 1.5 제목은 무슨 일 | [K07](#k07) |
| F2-18 | 안내 설명 · `2#reauth` | 인증한 지 10분이 지나 가입을 마칠 수 없어요. | 가입을 마치려면 새 인증번호를 받아 주세요. | auth-constraint-design.md 결정 4(otp 10분), 대조표 39줄. 무슨 일(10분 경과)은 제목, 할 일은 설명 | [K07](#k07) |
| F2-19 | 로딩 표시 · `2#state-changed` | 가입 상태 확인 중 | 가입 상태를 확인하는 중 | screen-flows.md:106 번호 선점은 같은 S의 02로 가입 상태 재확인 |  |
| F2-20 | 본문 · `2#already-member` `2#already-member-ready` | 이 번호의 계정으로 로그인해 주세요. | 이 번호의 계정으로 로그인해 주세요. | screen-flows.md:101 기가입 안내 → 종료 확인 → 로그인 |  |
| F2-21 | 로딩 표시 · `2#lost` | 가입 결과 확인 중 | 가입 결과를 확인하는 중 | screen-flows.md:103 03 전송 후 응답 유실은 02 확인 |  |
| F2-22 | 본문 · `2#restart` `2#restart-ready` | 입력한 정보를 지우고 약관 동의부터 다시 진행해요. | 입력한 정보를 지우고 약관 동의부터 다시 진행해요. | screen-flows.md:102 임시 입력 폐기 → 종료 확인 → 가입 1 |  |
| F2-23 | 주 버튼 · `2#restart` `2#restart-ready` | 약관부터 다시 | 약관부터 다시 하기 | screen-flows.md:102 가입 1부터, 규칙 1.2 버튼은 동작으로 끝맺음 |  |
| F2-24 | 화면 제목 · `2#admin-denied` | 이 번호로는 회원가입할 수 없어요 | 이 번호로는 회원가입할 수 없어요 | screen-flows.md:106 관리자 전용 거절은 임시 S만 종료하고 가입·재설정을 모두 막는다. 이유(관리자 계정)는 밝히지 않음 |  |
| F2-25 | 안내 제목 · `2#hold` | 가입 상태를 확인하지 못했어요 | 가입 상태를 확인하지 못했어요 | screen-flows.md:106 판정 불명은 보류 |  |
| F2-26 | 안내 설명 · `2#hold` | 연결을 확인한 뒤 다시 확인해 주세요. | 연결을 확인한 뒤 확인 재개를 눌러 주세요. | screen-flows.md:89 접근 보류·확인 재개, 버튼 "확인 재개"(원문 글)를 할 일로 |  |

### 2.4 흐름 3 · 비밀번호 찾기

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F3-01 | 본문 · `3#phone` `3#phone-checking` `3#not-member` `3#phone-error` `3#phone-limited` | 가입한 휴대폰 번호로 인증번호를 보내요. | 가입한 휴대폰 번호로 인증번호를 보내요. | screen-flows.md:19·71 찾기 번호 확인 01 → A1 |  |
| F3-02 | 안내 설명·본문 · `3#not-member` `3#verify-incomplete` | 이 번호로 회원가입할 수 있어요. | 이 번호로 회원가입할 수 있어요. | screen-flows.md:95 "가입된 계정이 없어요" 후 가입 1 |  |
| F3-03 | 안내 제목 · `3#phone-error` | 번호를 확인하지 못했어요 | 번호를 확인하지 못했어요 | 대조표 45줄 장애는 미가입으로 보지 않고 다시 시도 |  |
| F3-04 | 단계 표시 · `3#new-password` `3#pw-busy` `3#same-password` | 새 비밀번호 정하기 | 새 비밀번호 정하기 | screen-flows.md:83 찾기 true 미시도 → 새 암호 A4 |  |
| F3-05 | 주 버튼 · `3#new-password` `3#same-password` | 비밀번호 변경 | 비밀번호 변경 | screen-flows.md:95 새 비밀번호와 확인 칸(2026-12-17 결정 #7), A4 |  |
| F3-06 | 완료 안내 제목 · `3#reset-done` | 비밀번호를 바꿨어요 | 비밀번호를 바꿨어요 | screen-flows.md:84 성공 기록 → 09 |  |
| F3-07 | 화면 제목 · `3#lost` `3#lost-ready` | 비밀번호 변경 결과를 확인하지 못했어요 | 비밀번호 변경을 확인하지 못했어요 | screen-flows.md:106 찾기 A4 유실은 A4 반복·09·32를 막고 이번 S 종료 뒤 01부터 다시 찾는다. 규칙 1.5 제목은 무슨 일, 규칙 1.3 제목 18자(기존 21자를 줄임) | [K09](#k09) |
| F3-08 | 본문 · `3#lost` `3#lost-ready` | 안전을 위해 이 로그인을 끝내고 비밀번호 찾기를 처음부터 다시 해요. | 안전을 위해 진행 중인 인증을 정리한 뒤 비밀번호 찾기를 처음부터 다시 해요. | screen-flows.md:87·106 결과 불명 → 이번 세션 종료 확인 후 찾기. K05 ③ 확정(2026-12-17)에 맞춰 “이 폰의 로그인을 정리한 뒤”를 “진행 중인 인증을 정리한 뒤”로 바꿈(C-18과 같은 말), 규칙 1.3 설명 60자 안(43자) | [K09](#k09) |
| F3-09 | 주 버튼 · `3#lost` `3#lost-ready` | 비밀번호 찾기 다시 | 처음부터 다시 찾기 | screen-flows.md:88 종료 확인 후 찾기(01부터) |  |

### 2.5 흐름 4 · 센터 없음·검색·동의·신청

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F4-01 | 화면 제목 · `4#error` | 센터 정보를 확인하지 못했어요 | 센터 정보를 확인하지 못했어요 | screen-flows.md:116 09 오류 → 판정 보류·다시 시도 |  |
| F4-02 | 소제목 · `4#offline` `4#none-pending` `4#pull-refresh` `4#cancel-dialog` `4#cancel-busy` `4#none-rejected` `4#none-rejected-read` | 내 신청 | 내 신청 | screen-flows.md:147·156 신청 카드, 대조표 72·73줄 |  |
| F4-03 | 카드 설명 · `4#offline` `4#none-pending` `4#pull-refresh` `4#cancel-dialog` `4#cancel-busy` | 관리자가 승인하면 이용할 수 있어요. | 센터에서 승인하면 이용할 수 있어요. | screen-flows.md:139 관리자 승인 대기 카드. 회원에게는 관리자 대신 센터로 부른다(규칙 1.1) |  |
| F4-04 | 버튼 비활성 사유 · `4#detail-pending` `4#state-changed` | 관리자가 승인하면 이용할 수 있어요 | 센터에서 승인하면 이용할 수 있어요 | screen-flows.md:153 pending이면 "승인 대기 중"(비활성) |  |
| F4-05 | 버튼 비활성 사유 · `4#offline` | 연결된 뒤 취소할 수 있어요 | 연결되면 취소할 수 있어요 | screen-flows.md:171 취소를 보내거나 연결 회복 때 자동 제출하지 않는다 | [K03](#k03) |
| F4-06 | 입력 라벨 · `4#search-loading` `4#search` `4#search-query` `4#search-empty` `4#search-all-empty` `4#search-error` `4#detail-gone` `4#done` `4#done-refresh-fail` | 센터 이름 | 센터 이름 | screen-flows.md:152 이름 부분 일치 검색 |  |
| F4-07 | 로딩 표시 · `4#search-loading` | 센터를 찾는 중 | 센터를 찾는 중 | screen-flows.md:152·168 05 조회 진행 표시 |  |
| F4-08 | 목록 가상 값 · `4#search` `4#done` `4#done-refresh-fail` | 주소 예시 | 주소 예시 | screen-flows.md:333 비교용 한빛센터의 주소(시안 가상 값, 앱 문구 아님) |  |
| F4-09 | 빈 화면 제목 · `4#search-empty` | 검색 결과가 없어요 | 검색 결과가 없어요 | screen-flows.md:152 빈 검색 결과는 검색어 지우기 |  |
| F4-10 | 빈 화면 설명 · `4#search-empty` | 다른 이름으로 찾아보세요. | 다른 이름으로 찾아보세요. | screen-flows.md:152 검색어 변경 |  |
| F4-11 | 빈 화면 제목 · `4#search-all-empty` | 앱에 등록된 센터가 아직 없어요 | 앱에 등록된 센터가 아직 없어요 | screen-flows.md:152 전체가 비면 나중에 갱신 |  |
| F4-12 | 빈 화면 설명 · `4#search-all-empty` | 나중에 다시 확인해 주세요. | 나중에 다시 확인해 주세요. | screen-flows.md:152 나중에 갱신 |  |
| F4-13 | 글자 버튼 · `4#search-all-empty` `6#inbox-empty` `6#inbox-empty-pending` | 새로고침 | 새로고침 | screen-flows.md:152·168 갱신 |  |
| F4-14 | 빈 화면 제목 · `4#search-error` | 센터 목록을 불러오지 못했어요 | 센터 목록을 불러오지 못했어요 | 대조표 61줄 05 시간 초과 → 오류·재시도 |  |
| F4-15 | 글자 버튼 · `4#detail` `4#detail-closed` `4#detail-pending` `4#detail-rejected` `4#detail-rejected-closed` `4#detail-active` `4#consent` `4#consent-checked` `4#consent-error` `4#submitting` `4#checking` `4#checking-busy` `4#unknown` `4#terms-changed` `4#state-changed` | 전화 걸기 | 전화 걸기 | screen-flows.md:153 전화 앱 연결 |  |
| F4-16 | 안내 제목 · `4#detail-rejected` `4#detail-rejected-closed` | 이전 신청이 거절됐어요 | 이전 신청이 거절됐어요 | screen-flows.md:153 거절이면 다시 신청 |  |
| F4-17 | 안내 설명 · `4#detail-rejected` | 다시 신청할 수 있어요. | 다시 신청할 수 있어요. | screen-flows.md:153 신청 가능할 때만. 등록을 받지 않는 센터(`4#detail-rejected-closed`)에서는 이 글을 뺀다 |  |
| F4-18 | 버튼 비활성 사유 · `4#detail-active` | 이미 등록된 센터예요 | 이미 등록된 센터예요 | screen-flows.md:153 등록 완료면 중복 신청 금지 |  |
| F4-19 | 안내 제목 · `4#detail-gone` | 이 센터 정보를 더 볼 수 없어요 | 이 센터 정보를 더 볼 수 없어요 | screen-flows.md:153 대상이 사라지면 검색으로 복귀 |  |
| F4-20 | 안내 설명 · `4#detail-gone` | 검색 결과를 새로 불러왔어요. | 검색 결과를 새로 불러왔어요. | screen-flows.md:152 상태를 새로 읽는다 |  |
| F4-21 | 시트 본문 · `4#consent` `4#consent-checked` `4#consent-error` `4#submitting` `4#terms-changed` | 가상센터에 아래 정보를 제공해요. | {센터 이름}에 아래 정보를 제공해요.<br>예: 가상센터에 아래 정보를 제공해요. | screen-flows.md:154 센터명과 이름·휴대폰 번호·생년월일·성별 제공을 알림 |  |
| F4-22 | 동의 체크 행 · `4#consent` `4#consent-checked` `4#consent-error` `4#submitting` `4#terms-changed` | 위 정보 제공에 동의해요 | 위 정보 제공에 동의해요 | screen-flows.md:154 매회 새로 동의해야 06 활성화 |  |
| F4-23 | 버튼 비활성 사유 · `4#consent` `4#terms-changed` | 정보 제공에 동의해야 신청할 수 있어요 | 정보 제공에 동의하면 신청할 수 있어요 | screen-flows.md:154 매회 동의해야 06 활성화. 할 수 있는 길로 쓴다 |  |
| F4-24 | 주 버튼 · `4#consent` `4#consent-checked` `4#consent-error` `4#terms-changed` | 동의하고 신청 | 동의하고 신청 | screen-flows.md:154 동의 시트가 확인 단계라 별도 확인창 없음(2026-12-17 결정 #9) |  |
| F4-25 | 버튼 비활성 사유 · `4#consent-error` | 원문을 불러온 뒤 동의할 수 있어요 | 원문을 불러온 뒤 동의할 수 있어요 | screen-flows.md:154 W 오류는 원문 재조회 |  |
| F4-27 | 안내 설명 · `4#checking` | 잠시 뒤 다시 확인해요. | 잠시 뒤에 자동으로 다시 확인해요. | screen-flows.md:178 응답 유실은 X8로 확인하고 X8 유실도 X8로 다시 확인(앱이 자동으로), 규칙 1.4 “뒤에” |  |
| F4-28 | 안내 설명 · `4#unknown` | 결과를 아직 알 수 없어요. 새로 신청하지 말고 결과를 확인해 주세요. | 신청이 처리됐는지 아직 알 수 없어요. 다시 신청하지 말고 결과 확인을 눌러 주세요. | screen-flows.md:179 UNKNOWN은 미실행 증거가 아니다, screen-flows.md:155 "신청 결과 확인 중"과 결과 확인만 | [K06](#k06) |
| F4-29 | 안내 제목 · `4#access-denied` | 이 신청의 결과를 확인할 수 없어요 | 이 신청의 결과를 확인할 수 없어요 | screen-flows.md:179 X8 접근 거절은 확인과 재전송을 중단 |  |
| F4-30 | 안내 설명 · `4#access-denied` | 내 센터 정보를 다시 불러올게요. | 내 센터 정보를 다시 불러올게요. | screen-flows.md:179 허용된 09로 복귀 |  |
| F4-31 | 안내 제목 · `4#state-changed` | 신청 상태가 바뀌었어요 | 신청 상태가 바뀌었어요 | screen-flows.md:155 중복 상태 거절은 09·05 갱신 |  |
| F4-32 | 안내 설명 · `4#state-changed` | 최신 상태로 다시 보여 드려요. | 최신 상태로 다시 보여 드려요. | screen-flows.md:155 이미 승인·거절됐으면 최신 상태로 |  |
| F4-33 | 안내 설명 · `4#done-refresh-fail` | 신청은 완료됐어요. 최신 상태를 불러오지 못했어요. | 신청은 완료됐어요. 최신 상태를 불러오지 못했어요. | screen-flows.md:155 완료 뒤 05 또는 09 실패는 "신청 완료 · 상태 다시 확인"으로 조회만 |  |
| F4-34 | 갱신 표시 · `4#pull-refresh` | 새로 확인하는 중 | 새로 확인하는 중 | screen-flows.md:168 새로고침은 기존 정보와 갱신 표시를 함께 |  |
| F4-35 | 확인창 제목 · `4#cancel-dialog` | 가상센터 신청을 취소할까요? | {센터 이름} 신청을 취소할까요?<br>예: 가상센터 신청을 취소할까요? | screen-flows.md:156 대기는 확인창을 거쳐 신청 취소 07, design-system.md 7절 확인창 제목 질문 | [K11](#k11) |
| F4-36 | 확인창 본문 · `4#cancel-dialog` | 취소하면 관리자의 신청 목록에서 사라져요. | 취소하면 센터에 보낸 신청이 사라져요. | 02 CTR-08 취소하면 관리자의 신청 목록에서 사라진다. 회원에게는 관리자 대신 센터로 | [K11](#k11) |

### 2.6 흐름 5 · 첫 승인 홈·센터 전환

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F5-01 | 로딩 표시 · `5#first-home-loading` `5#switching` `5#read-home-loading` | 수강권을 불러오는 중 | 수강권을 불러오는 중 | screen-flows.md:168 첫 조회는 진행 표시, 대조표 74·75줄 17 |  |
| F5-02 | 빈 화면 제목 · `5#pass-error` | 수강권을 불러오지 못했어요 | 수강권을 불러오지 못했어요 | screen-flows.md:168, 대조표 61줄 조회 오류·재시도 |  |
| F5-03 | 목록 행 · `5#menu-one` `5#menu` | + 센터 추가 | + 센터 추가 | screen-flows.md:186 센터가 하나여도 목록을 열고 끝에 센터 추가 |  |
| F5-04 | 안내 제목 · `5#access-lost` | 이 센터를 이용할 수 없어요 | 이 센터를 이용할 수 없어요 | screen-flows.md:172 접근 상실은 즉시 가림 |  |
| F5-05 | 안내 설명 · `5#access-lost` | 내 센터 정보를 다시 불러오고 있어요. | 내 센터 정보를 다시 불러오고 있어요. | screen-flows.md:172 허용된 09로 선택 복구 |  |
| F5-06 | 로딩 표시 · `5#access-lost` | 센터 확인 중 | 센터를 확인하는 중 | screen-flows.md:172 09 확인 |  |

### 2.7 흐름 6 · 알림 권한·알림 내역

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F6-01 | 본문 · `6#perm-intro` `6#perm-os` | 센터가 신청을 승인하거나 거절하면 바로 알려 드려요. 예약 결과와 변경 사항도 알려 드려요. | 센터가 신청을 승인하거나 거절하면 바로 알려 드려요. 예약 결과와 변경 사항도 알려 드려요. | screen-flows.md:196 등록 결과와 예약 결과·변경을 알려주는 이유를 먼저(2026-12-17 결정 #4) | [K12](#k12) |
| F6-02 | 본문(보조) · `6#perm-intro` | 허용하지 않아도 앱을 그대로 쓸 수 있고, 나중에 폰 설정에서 바꿀 수 있어요. | 허용하지 않아도 앱을 그대로 쓸 수 있고, 나중에 폰 설정에서 바꿀 수 있어요. | screen-flows.md:196 거부해도 계속 이용, 설정에서 폰 설정으로 안내 | [K12](#k12) |
| F6-03 | 주 버튼 · `6#perm-intro` | 계속 | 계속 | screen-flows.md:196 이유 설명 뒤 OS 권한 요청 | [K12](#k12) |
| F6-04 | 모의 OS 창 제목 · `6#perm-os` | "gym-app"에서 알림을 보내도록 허용할까요? | "gym-app"에서 알림을 보내도록 허용할까요? | OS가 그리는 글이라 앱 문구가 아니다(모의). gym-app은 가칭(design-system.md 11절) |  |
| F6-05 | 모의 OS 창 표시 · `6#perm-os` | OS 권한 창(모의) | OS 권한 창(모의) | 시안 표시. 앱에 나오지 않는다 |  |
| F6-06 | 모의 OS 버튼 · `6#perm-os` | 허용 안 함 | 허용 안 함 | OS가 그리는 글(모의) |  |
| F6-07 | 모의 OS 버튼 · `6#perm-os` | 허용 | 허용 | OS가 그리는 글(모의) |  |
| F6-08 | 로딩 표시 · `6#inbox-loading` `6#inbox-loading-pending` | 알림을 불러오는 중 | 알림을 불러오는 중 | screen-flows.md:198 28 조회 |  |
| F6-09 | 알림 시각 · `6#inbox` `6#inbox-read-busy` `6#inbox-not-active` `6#inbox-all-read` `6#inbox-center` `6#inbox-center-read` `6#inbox-center-all-read` `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` | 1월 10일 10:00 | 1월 10일 10:00 | 대조표 120줄 created_at 2027-01-10T01:00:00Z의 한국 시각. 규칙 1.4 기록 시각은 요일 없이 M월 D일 HH:MM |  |
| F6-10 | 안내 제목 · `6#inbox-not-active` | 이 센터는 지금 이용할 수 없어요 | 이 센터는 지금 이용할 수 없어요 | screen-flows.md:202 이미 해제된 승인은 센터를 바꾸지 않고 28에서 확인 |  |
| F6-11 | 안내 설명 · `6#inbox-not-active` | 내 센터 목록을 확인해 주세요. | 내 센터 목록을 확인해 주세요. | screen-flows.md:202 |  |
| F6-12 | 토스트 · `6#inbox-all-read` `6#inbox-center-all-read` `6#inbox-rejected-all-read` | 모두 읽음으로 표시했어요 | 모두 읽음으로 표시했어요 | screen-flows.md:198 상단 모두 읽음 30 |  |
| F6-13 | 빈 화면 제목 · `6#inbox-error` `6#inbox-error-none` | 알림을 불러오지 못했어요 | 알림을 불러오지 못했어요 | screen-flows.md:198 실패는 재조회 |  |
| F6-14 | 목록 설명 · `6#inbox-center` `6#inbox-center-read` `6#inbox-center-all-read` | 가상센터 알림과 모든 센터의 등록 결과 | {센터 이름} 알림과 모든 센터의 등록 결과<br>예: 가상센터 알림과 모든 센터의 등록 결과 | screen-flows.md:198 28은 선택 센터 일반 건과 모든 센터의 승인·거절·관리자 해제. 규칙 1.2·1.3 목록 설명(명사구, 21자) |  |
| F6-15 | 알림 제목(가상 알림) · `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` | (새 문구) | 등록 거절 | 02 4.9 센터 등록 승인 / 거절, 대조표 120줄 승인 알림 제목 "등록 승인"과 짝. 서버 알림 글(4절) | [K13](#k13) |
| F6-16 | 알림 본문(가상 알림) · `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` | (새 문구) | {센터 이름} 등록이 거절됐어요.<br>예: 가상센터 등록이 거절됐어요. | 대조표 120줄 승인 본문 "가상센터 등록이 승인됐어요."와 짝. 서버 알림 글(4절) | [K13](#k13) |

### 2.8 밑줄로 표시하지 못하는 글(속성 값·낭독 전용)

낭독 이름(aria-label)·낭독 전용 글·입력칸 안내문(placeholder)이다. 화면에 밑줄을 달 수 없어 위치는 같은 글이 쓰인 상태를 적는다.

| ID | 종류 · 상태 | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| H-01 | aria-label · `2#terms` `2#terms-all` `2#terms-error` `2#terms-mismatch` `2#terms-changed` | 이용약관 원문 보기 | 이용약관 원문 보기 | screen-flows.md:94 각 원문을 연다. 보이는 글 "원문 보기"에 대상을 붙인 낭독 이름 | |
| H-02 | aria-label · `2#terms` `2#terms-all` `2#terms-error` `2#terms-mismatch` `2#terms-changed` | 개인정보 수집 동의 원문 보기 | 개인정보 수집 동의 원문 보기 | screen-flows.md:94 | |
| H-03 | aria-label · `4#consent` `4#consent-checked` `4#consent-error` `4#submitting` `4#terms-changed` | 정보 제공 동의 원문 보기 | 정보 제공 동의 원문 보기 | screen-flows.md:154 W 원문을 앱 안 웹페이지로 | |
| H-04 | aria-label · `5#first-home-loading` `5#first-home` `5#pass-error` `5#menu-one` `5#home-two` `5#menu` `5#read-home-loading` `5#read-home` `5#read-home-center-unread` `5#switching` `5#switched` `5#access-lost` | 센터 선택, 현재 가상센터 · 센터 선택, 현재 한빛센터 | 센터 선택, 현재 {센터 이름}<br>예: 센터 선택, 현재 가상센터 · 센터 선택, 현재 한빛센터 | screen-flows.md:186 상단 왼쪽 센터 선택, design-system.md 7절 센터 선택 목록 낭독 | |
| H-05 | 낭독 전용 글 · `1#update-block` `1#login-fail` `1#login-offline` `1#session-hold` `2#terms-error` `2#terms-mismatch` `2#terms-changed` `2#reauth` `2#hold` `3#phone-error` `4#offline` `4#consent-error` `4#unknown` `4#access-denied` `4#terms-changed` `4#done-refresh-fail` `5#access-lost` | 경고: | 경고: | design-system.md 7절 경고·안내 상자 낭독(기호를 글로) | |
| H-06 | 낭독 전용 글 · `1#update-suggest` `1#login-429` `1#session-gone` `1#login-locked` `2#info-registered` `2#info-limited` `2#otp-limited` `3#not-member` `3#phone-limited` `3#otp-limited` `4#detail-rejected` `4#detail-rejected-closed` `4#detail-gone` `4#checking` `4#checking-busy` `4#state-changed` `6#inbox-not-active` | 안내: | 안내: | design-system.md 7절 경고·안내 상자 낭독 | |
| H-07 | 낭독 전용 글 · `2#done` `3#reset-done` | 완료: | 완료: | design-system.md 8절 색 없이 읽기(✓ 완료) | |
| H-08 | 낭독 전용 글 · `2#info` `2#info-errors` | 미충족 | 미충족 | design-system.md 7절 비밀번호 조건 목록(✓·✕와 낭독) | |
| H-09 | 낭독 전용 글 · `6#inbox-read-busy` `6#inbox-not-active` `6#inbox-all-read` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` `6#inbox-center-read` `6#inbox-center-all-read` | 읽지 않은 알림이 없어요 | 읽지 않은 알림이 없어요 | screen-flows.md:198 모두 읽음 30, 비활성 사유 낭독 | |
| H-10 | 입력칸 안내문 · `2#otp` `2#otp-wrong` `2#otp-expired` `2#otp-verifying` `2#reauth` `3#otp` `3#otp-expired` `3#otp-verifying` | 000000 | 000000 | screen-flows.md:95 6자리 코드. 자리 수를 보이는 꼴 | |
| H-11 | 입력칸 안내문 · `1#login` `1#login-filled` `1#login-busy` `1#login-fail` `1#login-offline` `1#login-429` `1#session-gone` `2#info` `2#info-filled` `2#info-errors` `2#info-checking` `2#info-registered` `3#phone` `3#phone-checking` `3#not-member` `3#phone-error` | 010-0000-0000 | 010-0000-0000 | screen-flows.md:93 010 형태의 구분 표시 | |
| H-12 | 입력칸 안내문 · `4#search-loading` `4#search` `4#search-query` `4#search-empty` `4#search-all-empty` `4#search-error` `4#detail-gone` `4#done` `4#done-refresh-fail` | 센터 이름으로 찾기 | 센터 이름으로 찾기 | screen-flows.md:152 이름 부분 일치 | |
| H-13 | 입력칸 안내문 · `2#info` `2#info-filled` `2#info-errors` `2#info-checking` `2#info-registered` | YYYY-MM-DD | 예: 2000-01-31 | screen-flows.md:94 생년월일 달력. 영문 꼴 대신 예시로(규칙 1.4 날짜 꼴) | |

### 2.9 흐름 7 · 설정·로그인 정보·알림·화면·앱 정보

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F7-01 | 로딩 표시 · `7#account-loading` | (새 문구) | 로그인 정보를 불러오는 중 | screen-flows.md:219 로그인 정보는 X2, screen-flows.md:168 첫 조회는 진행 표시, 규칙 1.2 진행 표시 꼴 |  |
| F7-02 | 빈 화면 제목 · `7#account-error` | (새 문구) | 로그인 정보를 불러오지 못했어요 | screen-flows.md:171 일시 오류는 다시 시도(설명은 C-01), 규칙 1.5 무엇을 못 했는지 |  |
| F7-03 | 목록 행 · `7#account` `7#phone-done` `7#profile-done` `7#profile-edit` `7#profile-edit-my` `7#profile-errors` `7#profile-saving` `7#profile-saving-my` `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` `12#my-empty` `12#my-profile-saved` `12#my-schedule-error` `12#sheet-b0` `12#sheet-b1` `12#sheet-b2` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-cancel-done` `12#wait-promoted` | (새 문구) | 프로필 수정 | 02-requirements.md:266 로그인 정보 > 프로필 수정(메뉴 이름) |  |
| F7-04 | 목록 행(누를 수 없음) · `7#account` `7#phone-done` `7#profile-done` | (새 문구) | 로그인 수단 | 02-requirements.md:268 로그인 정보 > 로그인 수단, 상세 화면 없음 |  |
| F7-05 | 본문(보조) · `7#profile-edit` `7#profile-edit-my` `7#profile-errors` `7#profile-saving` `7#profile-saving-my` | (새 문구) | 바꾼 정보는 등록된 센터에도 보여요. | 02-requirements.md:827 센터는 회원의 현재 정보를 본다, 07-api-specification.md:102 활성 연결에만 즉시 반영 |  |
| F7-06 | 입력 오류 · `7#profile-errors` | (새 문구) | 만 14세 미만이 되는 생년월일로는 바꿀 수 없어요 | 02-requirements.md:285 만 14세 미만이 되는 생년월일로는 바꿀 수 없고 서버도 검사. 규칙 1.2 입력 오류(무슨 일 한 문장) |  |
| F7-07 | 주 버튼 · `7#profile-edit` `7#profile-edit-my` `7#profile-errors` `8#reorder` `8#reorder-changed` `8#reorder-moved` | (새 문구) | 저장 | 02 SET-01 프로필 수정, 04 update_profile |  |
| F7-08 | 토스트 · `7#profile-done` `12#my-profile-saved` | (새 문구) | 프로필을 저장했어요 | screen-flows.md:219 04 후 X2, design-system.md 7절 결과 알림(토스트) |  |
| F7-09 | 안내 제목 · `7#profile-refresh-fail` | (새 문구) | 프로필은 저장됐어요 | screen-flows.md:180 DONE 뒤 조회 실패는 완료를 유지(F4-33과 같은 꼴) |  |
| F7-10 | 안내 설명 · `7#profile-refresh-fail` | (새 문구) | 최신 정보를 불러오지 못했어요. 다시 시도해 주세요. | screen-flows.md:219 저장 뒤 오류는 X2만 재시도, 규칙 1.5 무슨 일 + 할 일 |  |
| F7-11 | 라벨 · `7#phone-detail` | (새 문구) | 지금 번호 | 02-requirements.md:286 바꾸는 순서, F1-05 “지금 버전”과 같은 꼴 |  |
| F7-12 | 안내 제목 · `7#phone-detail` | (새 문구) | 휴대폰 번호는 로그인 아이디예요 | 02-requirements.md:286 휴대폰 번호는 로그인 아이디예요(SET-02 설명 글), screen-flows.md:220 새 번호가 로그인 ID임을 알린다 |  |
| F7-13 | 안내 설명 · `7#phone-detail` | (새 문구) | 번호를 바꾸면 새 번호로 로그인해요. | 02-requirements.md:286 바꾼 뒤에는 새 번호로 로그인해요 |  |
| F7-14 | 주 버튼 · `7#phone-detail` `7#phone-otp` `7#phone-otp-expired` `7#phone-otp-wrong` `7#phone-otp-exceeded` `7#phone-otp-limited` | (새 문구) | 번호 바꾸기 | 02 SET-02 상세 화면에서 바꿈. F2-13(문자 화면의 번호 바꾸기)과 같은 말 |  |
| F7-15 | 화면 제목 · `7#phone-pw` `7#phone-pw-wrong` `7#phone-pw-locked` `7#phone-reauth` `9#wd-pw` `9#wd-pw-wrong` `9#wd-reauth` `9#wd-pw-locked` | (새 문구) | 비밀번호 확인 | 02-requirements.md:286 현재 비밀번호 확인 → 새 번호 → 문자, 02 SET-17 비밀번호를 한 번 더 확인 |  |
| F7-16 | 본문 · `7#phone-pw` `7#phone-pw-wrong` `7#phone-pw-locked` `7#phone-reauth` | (새 문구) | 번호를 바꾸려면 지금 비밀번호를 입력해 주세요. | 01-tech-stack.md:444 번호 변경 전 비밀번호 다시 확인 |  |
| F7-17 | 입력 오류 · `7#phone-pw-wrong` `9#wd-pw-wrong` | (새 문구) | 비밀번호가 맞지 않아요. 다시 입력해 주세요 | K18: 번호를 입력받지 않는 재확인 화면이라 비밀번호라고 밝혀도 계정 존재를 드러내지 않음. 규칙 1.2 두 문장 꼴 | [K18](#k18) |
| F7-18 | 버튼 비활성 사유 · `7#phone-pw-wrong` `7#phone-reauth` `9#wd-pw-wrong` `9#wd-reauth` | (새 문구) | 비밀번호를 입력해 주세요 | screen-flows.md:168 필요한 값이 없으면 제출을 막는다, 규칙 1.5 사유는 할 일 |  |
| F7-21 | 화면 제목 · `7#phone-new` `7#phone-new-incomplete` `7#phone-new-registered` `7#phone-new-limited` | (새 문구) | 새 번호 입력 | 02-requirements.md:286 새 번호 입력 |  |
| F7-22 | 본문 · `7#phone-new` `7#phone-new-registered` | (새 문구) | 바꿀 휴대폰 번호로 인증번호를 보내요. | F3-01 “가입한 휴대폰 번호로 인증번호를 보내요.”와 같은 꼴, 07-api-specification.md:177 A1(change_phone) |  |
| F7-23 | 입력 라벨 · `7#phone-new` `7#phone-new-incomplete` `7#phone-new-registered` `7#phone-new-limited` | (새 문구) | 새 휴대폰 번호 | 02 SET-02 새 번호 |  |
| F7-24 | 입력 오류 · `7#phone-new-registered` | (새 문구) | 이미 가입된 번호예요. 다른 번호를 입력해 주세요 | K17: 앞 문장은 screen-flows.md:94 원문, 01-tech-stack.md:501 가입 여부는 숨기지 않음 | [K17](#k17) |
| F7-25 | 안내 제목 · `7#phone-new-incomplete` | (새 문구) | 지금은 이 번호로 바꿀 수 없어요 | K17: 02-requirements.md:286 미완료 가입 점유는 지워질 때까지 바꿀 수 없음(설명은 원문 “잠시 뒤에 다시 시도해 주세요.”) | [K17](#k17) |
| F7-26 | 화면 제목 · `7#phone-fail` `7#phone-otp` `7#phone-otp-expired` `7#phone-otp-wrong` `7#phone-otp-exceeded` `7#phone-otp-limited` | (새 문구) | 문자 확인 | screen-flows.md:18 가입 3 문자 확인과 같은 말 |  |
| F7-27 | 안내 제목 · `7#phone-done` | (새 문구) | 휴대폰 번호를 바꿨어요 | 07-api-specification.md:189 A6 → X2, 규칙 1.5 완료 제목은 무슨 일 |  |
| F7-28 | 안내 설명 · `7#phone-done` | (새 문구) | 다음부터 새 번호로 로그인해요. | 02-requirements.md:286 바꾼 뒤에는 새 번호로 로그인해요 |  |
| F7-29 | 로딩 표시 · `7#noti-loading` | (새 문구) | 알림 설정을 불러오는 중 | screen-flows.md:221 X2의 전체와 12종 |  |
| F7-30 | 본문(보조) · `7#noti` `7#noti-all-off` `7#noti-os-denied` `7#noti-os-prompt` `7#noti-os-undetermined` `7#noti-save-fail` `7#noti-saved` `7#noti-saving` | (새 문구) | 알림을 꺼도 알림 내역에는 계속 쌓여요. | 02-requirements.md:290 스위치는 푸시만 끄고 알림 내역에는 계속 쌓여요 |  |
| F7-31 | 스위치 행(전체) · `7#noti` `7#noti-all-off` `7#noti-os-denied` `7#noti-os-prompt` `7#noti-os-undetermined` `7#noti-save-fail` `7#noti-saved` `7#noti-saving` | (새 문구) | 전체 알림 | 02 SET-05 앱 푸시 알림 전체 |  |
| F7-32 | 소제목 · `7#noti` `7#noti-all-off` `7#noti-os-denied` `7#noti-os-prompt` `7#noti-os-undetermined` `7#noti-save-fail` `7#noti-saved` `7#noti-saving` | (새 문구) | 종류별 알림 | 02 SET-06 알림 종류별로 켜고 끈다. 종류 12개 이름은 02-requirements.md:652~663 원문 |  |
| F7-33 | 스위치 상태 글 · `7#noti` `7#noti-all-off` `7#noti-os-denied` `7#noti-os-prompt` `7#noti-os-undetermined` `7#noti-save-fail` `7#noti-saved` `7#noti-saving` | (새 문구) | 켬 | design-system.md 8절 색 없이 읽기(상태를 글로도), 스위치 켜짐 |  |
| F7-34 | 스위치 상태 글 · `7#noti-all-off` `7#noti-saved` `7#noti-saving` | (새 문구) | 끔 | 스위치 꺼짐(F7-33과 짝) |  |
| F7-35 | 토스트 · `7#noti-saved` | (새 문구) | 알림 설정을 저장했어요 | screen-flows.md:221 31 후 X2 |  |
| F7-36 | 안내 제목 · `7#noti-save-fail` | (새 문구) | 알림 설정을 저장하지 못했어요 | screen-flows.md:221 저장 실패 때 실제 값을 다시 확인 |  |
| F7-37 | 안내 설명 · `7#noti-save-fail` | (새 문구) | 지금 설정을 다시 불러왔어요. 연결을 확인한 뒤 다시 시도해 주세요. | screen-flows.md:221, 규칙 1.5 바뀌지 않은 것을 밝힘 |  |
| F7-38 | 버튼 비활성 사유 · `7#noti-all-off` | (새 문구) | 전체 알림을 켜면 바꿀 수 있어요 | 결정 D05 전체가 꺼지면 종류 값은 그대로 두고 비활성, 규칙 1.5 사유는 조건 |  |
| F7-39 | 안내 제목 · `7#noti-os-denied` | (새 문구) | 이 폰에서는 알림이 꺼져 있어요 | K24: 02-requirements.md:289 폰 설정에서 막혀 있으면 안내, 계정 스위치와 섞이지 않게 “이 폰에서는” | [K24](#k24) |
| F7-40 | 안내 설명 · `7#noti-os-denied` | (새 문구) | 폰 설정에서 알림을 허용하면 받을 수 있어요. | K24 | [K24](#k24) |
| F7-41 | 보조 버튼 · `7#noti-os-denied` | (새 문구) | 폰 설정 열기 | K24: screen-flows.md:221 OS 차단이면 폰 설정으로 이동 | [K24](#k24) |
| F7-42 | 안내 제목 · `7#noti-os-undetermined` | (새 문구) | 이 폰에서 알림을 아직 허용하지 않았어요 | K24: 결정 D07 아직 묻지 않았으면 설정에서 OS 권한을 묻는다 | [K24](#k24) |
| F7-43 | 안내 설명 · `7#noti-os-undetermined` | (새 문구) | 허용하면 등록 결과와 예약 소식을 바로 알려 드려요. | K24: screen-flows.md:196 등록 결과와 예약 결과·변경을 알려주는 이유 | [K24](#k24) |
| F7-44 | 보조 버튼 · `7#noti-os-undetermined` | (새 문구) | 알림 허용 | K24 | [K24](#k24) |
| F7-45 | 빈 화면 제목 · `7#noti-error` | (새 문구) | 알림 설정을 불러오지 못했어요 | screen-flows.md:171 일시 오류는 다시 시도 |  |
| F7-46 | 본문(보조) · `7#theme-dark` `7#theme-light` `7#theme-system` | (새 문구) | 고른 테마는 이 폰에만 저장돼요. | 02-requirements.md:294 회원이 고른 테마는 폰마다 따로 저장. 2026-12-22부터 밝기와 색상 모두에 해당한다 |  |
| F7-47 | 라벨 · `7#app-info` `7#app-info-old` | (새 문구) | 최신 버전 | 02 SET-13 최신 버전 여부, F1-05 “지금 버전”과 짝 |  |
| F7-48 | 완료 안내 제목 · `7#app-info` | (새 문구) | 최신 버전을 쓰고 있어요 | 02 SET-13, screen-flows.md:223 X1 최신 여부 |  |
| F7-49 | 안내 제목 · `7#app-info-error` | (새 문구) | 최신 버전인지 확인하지 못했어요 | screen-flows.md:223 불명은 최신이라고 단정하지 않는다, 규칙 1.5 알 수 없는 결과 |  |
| F7-50 | 목록 행·화면 제목 · `7#app-info` `7#app-info-error` `7#app-info-old` `7#app-privacy` | (새 문구) | 개인정보처리방침 | 02-requirements.md:279 이용약관과 개인정보처리방침, 결정 D10(W 밖 별도 웹 주소) |  |
| F7-51 | 시안 자리 글 · `7#app-privacy` | (새 문구) | 이 자리에 개인정보처리방침 웹페이지가 열려요. | 결정 D10. 시안의 자리 표시이며 앱에 나오는 글이 아니다(F2-05와 같은 꼴) |  |

### 2.10 흐름 8 · 센터 관리·연결 끊기

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F8-01 | 화면 제목·목록 행 · `7#set-home` `7#set-home-none` `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-loading` `8#dc-none-busy` `8#dc-none-dialog` `8#dc-none-done` `8#dc-preview-error` `8#dc-unknown` `8#mgmt` `8#mgmt-error` `8#mgmt-loading` `8#mgmt-none` `8#rej-delete-busy` `8#rej-delete-changed` `8#rej-delete-done` `8#reorder-done` `8#req-cancel-busy` `8#req-cancel-changed` `8#req-cancel-dialog` `8#req-cancel-done` `9#logout-dialog` `9#logout-offline` | (새 문구) | 센터 관리 | 02-requirements.md:262 설정 메뉴 센터 관리 |  |
| F8-02 | 로딩 표시 · `8#mgmt-loading` | (새 문구) | 등록된 센터를 확인하는 중 | C-17과 같은 글(09 조회) |  |
| F8-03 | 소제목 · `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-loading` `8#dc-none-busy` `8#dc-none-dialog` `8#dc-none-done` `8#dc-preview-error` `8#dc-unknown` `8#mgmt` `8#mgmt-none` `8#rej-delete-busy` `8#rej-delete-changed` `8#rej-delete-done` `8#reorder-done` `8#req-cancel-busy` `8#req-cancel-changed` `8#req-cancel-dialog` `8#req-cancel-done` | (새 문구) | 등록한 센터 | 02 SET-09 등록한 센터가 카드 목록으로 |  |
| F8-04 | 보조 버튼(카드 오른쪽) · `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-loading` `8#dc-none-busy` `8#dc-none-dialog` `8#dc-none-done` `8#dc-preview-error` `8#dc-unknown` `8#mgmt` `8#rej-delete-busy` `8#rej-delete-changed` `8#rej-delete-done` `8#reorder-done` `8#req-cancel-busy` `8#req-cancel-changed` `8#req-cancel-dialog` `8#req-cancel-done` | (새 문구) | 연결 끊기 | 02-requirements.md:276 “연결 끊기”(원문 버튼 이름) |  |
| F8-05 | 보조 버튼 · `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-loading` `8#dc-none-busy` `8#dc-none-dialog` `8#dc-preview-error` `8#dc-unknown` `8#mgmt` `8#rej-delete-busy` `8#rej-delete-changed` `8#rej-delete-done` `8#reorder` `8#reorder-changed` `8#reorder-done` `8#reorder-moved` `8#reorder-saving` `8#req-cancel-busy` `8#req-cancel-changed` `8#req-cancel-dialog` `8#req-cancel-done` | (새 문구) | 순서 바꾸기 | 02 SET-10, screen-flows.md:157 순서 편집, 결정 D08 |  |
| F8-06 | 보조 버튼 · `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-loading` `8#dc-none-busy` `8#dc-none-dialog` `8#dc-none-done` `8#dc-preview-error` `8#dc-unknown` `8#mgmt` `8#mgmt-none` `8#rej-delete-busy` `8#rej-delete-changed` `8#rej-delete-done` `8#reorder-done` `8#req-cancel-busy` `8#req-cancel-changed` `8#req-cancel-dialog` `8#req-cancel-done` | (새 문구) | 센터 추가 | 02 SET-12 센터 추가 버튼(F5-03 “+ 센터 추가”와 같은 동작) |  |
| F8-07 | 본문 · `8#reorder` `8#reorder-changed` `8#reorder-moved` `8#reorder-saving` | (새 문구) | 상단 바 센터 선택 목록에 보일 순서예요. | 02 SET-10 상단 바 드롭다운에 나오는 센터 순서 |  |
| F8-08 | 순서 행 · `8#reorder` `8#reorder-changed` `8#reorder-moved` `8#reorder-saving` | (새 문구) | {순번}. {센터 이름}<br>예: 1. 가상센터 | 결정 D08 위·아래 이동 버튼과 순번(색 없이 읽기) |  |
| F8-09 | 버튼 비활성 사유 · `8#reorder` `8#reorder-changed` | (새 문구) | 순서를 바꾸면 저장할 수 있어요 | 규칙 1.5 사유는 조건 |  |
| F8-10 | 토스트 · `8#reorder-done` | (새 문구) | 센터 순서를 저장했어요 | screen-flows.md:157 순서 저장 10 후 09 |  |
| F8-11 | 안내 제목 · `8#reorder-changed` | (새 문구) | 등록한 센터가 바뀌었어요 | screen-flows.md:157 도중 추가 승인·해제 시 최신 전체 목록에서 재편집 |  |
| F8-12 | 안내 설명 · `8#reorder-changed` | (새 문구) | 최신 목록을 불러왔어요. 순서를 다시 정해 주세요. | screen-flows.md:157 |  |
| F8-13 | 토스트 · `8#req-cancel-done` | (새 문구) | 신청을 취소했어요 | screen-flows.md:156 07 확정 후 09 |  |
| F8-14 | 토스트 · `8#rej-delete-done` | (새 문구) | 거절된 신청을 지웠어요 | screen-flows.md:156 08 확정 후 09 |  |
| F8-15 | 확인창 제목 · `8#dc-busy` `8#dc-dialog` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-loading` `8#dc-none-busy` `8#dc-none-dialog` `8#dc-preview-error` | (새 문구) | {센터 이름} 연결을 끊을까요?<br>예: 가상센터 연결을 끊을까요? | K15: 02-requirements.md:276 확인 팝업, 규칙 1.1 확인창 제목은 “~할까요?” | [K15](#k15) |
| F8-16 | 확인창 영향 목록 · `8#dc-busy` `8#dc-dialog` | (새 문구) | 취소 마감 전인 예약 {n}건과 대기 {n}건이 취소되고 횟수 {n}회가 복구돼요<br>예: 취소 마감 전인 예약 2건과 대기 1건이 취소되고 횟수 2회가 복구돼요 | K15: 02-requirements.md:688 확인 팝업 예시, 11의 cancelCount·waitCount·refundUses. 확인창 목록 항목은 마지막에 마침표 없음(규칙 1.2) | [K15](#k15) |
| F8-17 | 확인창 영향 목록 · `8#dc-busy` `8#dc-dialog` | (새 문구) | 취소 마감이 지난 예약 {n}건은 그대로 남아요. 수업에 오지 않으면 결석으로 기록돼요<br>예: 취소 마감이 지난 예약 1건은 그대로 남아요. 수업에 오지 않으면 결석으로 기록돼요 | K15: 02-requirements.md:688, 11의 keepCount | [K15](#k15) |
| F8-18 | 확인창 영향 목록 · `8#dc-busy` `8#dc-dialog` | (새 문구) | 취소 가능 횟수는 줄지 않아요 | K15: 02-requirements.md:684, screen-flows.md:224 취소 한도 미소비 | [K15](#k15) |
| F8-19 | 확인창 영향 목록 · `8#dc-busy` `8#dc-dialog` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-none-busy` `8#dc-none-dialog` | (새 문구) | 예정되거나 진행 중인 홀딩과 수강권 기간은 그대로 흘러요. 환불은 센터에 문의해 주세요 | K15: 02-requirements.md:686·688·692, screen-flows.md:224 | [K15](#k15) |
| F8-20 | 확인창 본문 · `8#dc-last-busy` `8#dc-last-dialog` `8#dc-none-busy` `8#dc-none-dialog` | (새 문구) | 취소되거나 남는 예약·대기가 없어요. | K15: 11의 배열이 모두 빈 값 | [K15](#k15) |
| F8-21 | 로딩 표시(확인창 안) · `8#dc-loading` | (새 문구) | 바뀌는 일정을 확인하는 중 | screen-flows.md:224 11 예상, 규칙 1.2 진행 표시 꼴, 1.3 진행 표시 20자 안(14자). 확인창 제목이 연결 끊기를 밝혀 “연결을 끊으면”을 뺌(F8-22와 같은 말) |  |
| F8-22 | 안내 제목 · `8#dc-preview-error` | (새 문구) | 바뀌는 일정을 확인하지 못했어요 | screen-flows.md:224 미리보기 실패는 11 재조회 |  |
| F8-23 | 안내 설명 · `8#dc-preview-error` | (새 문구) | 확인한 뒤에 연결을 끊을 수 있어요. 다시 시도해 주세요. | screen-flows.md:224, 규칙 1.5 |  |
| F8-24 | 토스트 · `8#dc-done` `8#dc-none-done` | (새 문구) | {센터 이름} 연결을 끊었어요<br>예: 가상센터 연결을 끊었어요 | screen-flows.md:224 완료 후 캐시 제거와 09·28 |  |
| F8-25 | 안내 제목 · `8#dc-checking` | (새 문구) | 연결 끊기 결과를 확인하는 중 | screen-flows.md:178 응답 유실은 X8로 확인(설명은 F4-27) |  |
| F8-26 | 안내 제목 · `8#dc-unknown` | (새 문구) | 연결 끊기 결과 확인 중 | screen-flows.md:155 원문 “신청 결과 확인 중”과 같은 꼴(K06), UNKNOWN |  |
| F8-27 | 안내 설명 · `8#dc-unknown` | (새 문구) | 연결이 끊겼는지 아직 알 수 없어요. 다시 끊지 말고 결과 확인을 눌러 주세요. | screen-flows.md:179 UNKNOWN은 미실행 증거가 아니다, K06과 같은 꼴 |  |
| F8-28 | 안내 제목 · `8#dc-gone` | (새 문구) | 이미 연결이 끊긴 센터예요 | 07-api-specification.md:180 종료 경합은 상태 또는 권한, screen-flows.md:224 선행 해제는 접근 복구 |  |
| F8-29 | 안내 설명 · `8#dc-gone` | (새 문구) | 최신 목록을 불러왔어요. | 07-api-specification.md:78 원 조회를 갱신 |  |

### 2.11 흐름 9 · 로그아웃·탈퇴

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F9-01 | 확인창 제목 · `9#logout-dialog` | (새 문구) | 로그아웃할까요? | K14: 원문 “로그아웃 하시겠습니까”(02-requirements.md:280·screen-flows.md:230)를 해요체로(결정 A로 copy.md가 기준, 1.7절) | [K14](#k14) |
| F9-02 | 확인창 본문 · `9#logout-dialog` | (새 문구) | 이 폰에서만 로그아웃돼요. 다른 폰은 그대로예요. | K14: 02-requirements.md:848 한 폰에서 로그아웃해도 다른 폰은 로그인 상태를 유지 | [K14](#k14) |
| F9-03 | 주 버튼 · `7#set-home` `7#set-home-none` `9#logout-dialog` `9#logout-offline` | (새 문구) | 로그아웃 | K14: 02-requirements.md:262·280 메뉴 이름 로그아웃 | [K14](#k14) |
| F9-04 | 버튼 비활성 사유 · `9#logout-offline` | (새 문구) | 연결되면 로그아웃할 수 있어요 | 02-requirements.md:848 로그아웃은 온라인에서만, F1-19 “연결되면 로그인할 수 있어요”와 같은 꼴 |  |
| F9-05 | 버튼 비활성 사유 · `9#logout-offline` | (새 문구) | 연결되면 탈퇴할 수 있어요 | 07-api-specification.md:155 오프라인에서는 시작하지 않는다(종료·탈퇴) |  |
| F9-06 | 화면 제목 · `9#logout-ending` | (새 문구) | 로그아웃하고 있어요 | screen-flows.md:231 E1 한 번으로 세션과 기기 등록을 지움, F1-30 “이전 로그인을 정리하고 있어요”와 같은 꼴 |  |
| F9-07 | 화면 제목·목록 행 · `7#set-home` `7#set-home-none` `9#logout-dialog` `9#logout-offline` `9#wd-detail` `9#wd-done` `9#wd-processing` `9#wd-unknown` `9#wd-unknown-repeat` | (새 문구) | 서비스 탈퇴 | 02-requirements.md:262 설정 메뉴 서비스 탈퇴 |  |
| F9-09 | 본문 항목 · `9#wd-detail` | (새 문구) | 모든 폰에서 로그인이 끝나요. | K16: 02-requirements.md:718 모든 기기의 앱 접근 차단 | [K16](#k16) |
| F9-10 | 본문 항목 · `9#wd-detail` | (새 문구) | 알림 내역과 앱 설정, 승인 대기 중인 센터 신청이 지워져요. | K16: 02-requirements.md:719·721 | [K16](#k16) |
| F9-11 | 본문 항목 · `9#wd-detail` | (새 문구) | 취소 마감 전인 예약과 대기는 취소되고 횟수가 복구돼요. | K16: 02-requirements.md:720 | [K16](#k16) |
| F9-12 | 본문 항목 · `9#wd-detail` | (새 문구) | 취소 마감이 지난 예약은 남아요. 수업에 오지 않으면 결석으로 기록돼요. | K16: 02-requirements.md:720 | [K16](#k16) |
| F9-13 | 본문 항목 · `9#wd-detail` | (새 문구) | 남은 수강권은 센터에 보관되지만 탈퇴한 동안에는 쓸 수 없어요. 기간과 홀딩은 그대로 흘러요. | K16: 02-requirements.md:724·725 | [K16](#k16) |
| F9-14 | 본문 항목 · `9#wd-detail` | (새 문구) | 환불은 센터에 문의해 주세요. | K16: 02-requirements.md:725 환불은 센터에 문의하도록 안내 | [K16](#k16) |
| F9-15 | 본문 항목 · `9#wd-detail` | (새 문구) | 센터에는 회원 기록과 이용 기록이 남아요. | K16: 02-requirements.md:740 “센터에는 이용 기록이 남는다”, 723·724 | [K16](#k16) |
| F9-16 | 본문 항목 · `9#wd-detail` | (새 문구) | 다시 가입해도 예전 기록은 센터가 확인한 뒤에 이어져요. | K16: 02-requirements.md:740 “다시 가입해도 예전 기록은 센터가 확인한 뒤에 이어진다” | [K16](#k16) |
| F9-17 | 보조 버튼 · `9#wd-detail` | (새 문구) | 탈퇴 | 02-requirements.md:281 “계속 이용하기”와 “탈퇴”(원문). design-system.md 7절 위험 버튼은 확인창에만 | [K16](#k16) |
| F9-18 | 본문 · `9#wd-pw` `9#wd-pw-wrong` `9#wd-reauth` `9#wd-pw-locked` | (새 문구) | 탈퇴하려면 지금 비밀번호를 입력해 주세요. | 02 SET-17 비밀번호를 한 번 더 확인, F7-16과 같은 꼴 |  |
| F9-19 | 보조 버튼 · `9#wd-pw` `9#wd-pw-wrong` `9#wd-reauth` `9#wd-pw-locked` | (새 문구) | 탈퇴하기 | 07-api-specification.md:203 비밀번호 확인 뒤 34. 비밀번호 확인 버튼이 곧 탈퇴 요청이라 동작 이름으로 |  |
| F9-20 | 안내 제목 · `9#wd-reauth` | (새 문구) | 비밀번호를 확인한 지 5분이 지났어요 | K18: 01-tech-stack.md:449 탈퇴는 비밀번호 확인 뒤 5분, K07 재인증과 같은 꼴 | [K18](#k18) |
| F9-21 | 안내 설명 · `9#wd-reauth` | (새 문구) | 탈퇴하려면 비밀번호를 다시 입력해 주세요. | K18: 07-api-specification.md:165 REAUTH_REQUIRED → 비밀번호 다시 확인 | [K18](#k18) |
| F9-22 | 로딩 표시 · `9#wd-processing` | (새 문구) | 탈퇴를 처리하는 중 | K25: 07-api-specification.md:203 34 한 번을 처리하는 동안 | [K25](#k25) |
| F9-23 | 안내 제목 · `9#wd-unknown` `9#wd-unknown-repeat` | (새 문구) | 탈퇴가 처리됐는지 아직 알 수 없어요 | K25: 07-api-specification.md:203 SESSION_INVALID만으로 성공을 표시하지 않고 그 번호가 미가입인지까지 확인한다(제안안) | [K25](#k25) |
| F9-24 | 안내 설명 · `9#wd-unknown` | (새 문구) | 다시 탈퇴하지 말고 잠시 뒤에 다시 확인해 주세요. | K25: K06과 같은 꼴(하지 말 일 먼저) | [K25](#k25) |
| F9-25 | 안내 설명 · `9#wd-unknown-repeat` | (새 문구) | 다시 탈퇴하지 말고 잠시 뒤에 다시 확인해 주세요. 계속되면 운영팀에 문의해 주세요. | K25: 07-api-specification.md:203 불명확하면 운영 확인 | [K25](#k25) |
| F9-26 | 완료 안내 제목 · `9#wd-done` | (새 문구) | 탈퇴가 완료됐어요 | K25: 07-api-specification.md:203 34 한 번으로 정리와 계정·세션 삭제까지 끝남, 결정 D12 | [K25](#k25) |
| F9-27 | 완료 안내 설명 · `9#wd-done` | (새 문구) | 모든 폰에서 로그인이 끝났어요. | K25: 07-api-specification.md:203 성공 시 모든 폰 접근 차단 | [K25](#k25) |

### 2.12 흐름 10 · 수강권 상세·홀딩

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F10-01 | 라벨 · `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#cancel-busy` `12#cancel-dialog` `12#cancel-limit` `12#sheet-b0` `12#sheet-b0-hold` `12#sheet-b1` `12#sheet-b1-hold` `12#sheet-b2` `12#sheet-b2-hold` `12#sheet-b3` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-promoted` | (새 문구) | 남은 횟수 | 02-requirements.md:322~325 표시 “남은 횟수”(PASS-03 숫자 뜻 표). 2026-12-22 수강권 카드에서는 이 라벨을 쓰지 않는다(임시 문구 “남았어요”) |  |
| F10-02 | 라벨 · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-detail-unlimited` `10#pass-history-error` | (새 문구) | 기간 | 02 PASS-03·07 기간. 2026-12-22 새 카드 모양에서 라벨 없이 값만 보여 지금 시안에는 없다 |  |
| F10-03 | 라벨 · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` | (새 문구) | 전체 횟수 | 02-requirements.md:324 표시 “전체 횟수”. 2026-12-22 새 카드에서 링 안의 임시 문구 “전체”로 바뀌어 지금 시안에는 없다 |  |
| F10-04 | 소제목 · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` | (새 문구) | 홀딩 | 02 PASS-04 센터가 설정한 홀딩 정보 |  |
| F10-05 | 라벨 · `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-done` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 남은 홀딩 일수 | 02 PASS-04(02-requirements.md:306) 남은 홀딩 일수 |  |
| F10-06 | 라벨 · `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-done` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 남은 홀딩 횟수 | 02 PASS-04 남은 홀딩 횟수 |  |
| F10-07 | 보조 버튼·화면 제목 · `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-done` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-revoked` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 홀딩 신청 | screen-flows.md:245 날짜 시트 → 홀딩 신청 19, 02 PASS-08 홀딩 신청 내역 |  |
| F10-08 | 본문 소제목 · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` | (새 문구) | 홀딩 내역 | 02 PASS-08 홀딩 신청 내역 |  |
| F10-09 | 본문(보조) · `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` | (새 문구) | 홀딩 내역이 없어요. | 07-api-specification.md:200 holds 빈 배열, 규칙 1.2 설명·본문은 문장마다 마침표(F7-05와 같은 요소) |  |
| F10-10 | 소제목 · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-detail-unlimited` `10#pass-history-error` | (새 문구) | 사용 내역 | 02 PASS-09 수강권의 사용 내역 |  |
| F10-11 | 사용 내역 종류 · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` | (새 문구) | 차감 | screen-flows.md:276 18 최신순 차감·복구·센터 조정(Entry debit) |  |
| F10-12 | 사용 내역 종류 · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` | (새 문구) | 복구 | screen-flows.md:276(Entry refund) |  |
| F10-13 | 갱신 표시 · `10#pass-detail-loading` | (새 문구) | 사용 내역을 새로 불러오는 중 | screen-flows.md:168 새로고침은 기존 정보와 갱신 표시를 함께 |  |
| F10-14 | 빈 화면 제목 · `10#pass-history-error` | (새 문구) | 사용 내역을 불러오지 못했어요 | screen-flows.md:276 일시 실패는 해당 조회만 |  |
| F10-15 | 안내 제목 · `10#hold-manage-revoked` `10#hold-revoked` `10#pass-denied` | (새 문구) | 이 수강권을 더 볼 수 없어요 | screen-flows.md:276 회수·접근 거절은 허용된 17로, F4-19와 같은 꼴 |  |
| F10-16 | 안내 설명 · `10#hold-manage-revoked` `10#hold-revoked` `10#pass-denied` | (새 문구) | 수강권 목록을 새로 불러오고 있어요. | 07-api-specification.md:212 → 17, F5-05와 같은 꼴 |  |
| F10-17 | 입력 라벨 · `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 시작일 | 02 PASS-05 홀딩 시작일 |  |
| F10-18 | 입력 라벨 · `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-end-busy` `10#hold-end-dialog` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 종료일 | 02 PASS-05 홀딩 종료일 |  |
| F10-19 | 버튼 비활성 사유 · `10#hold-form` `10#hold-start-picked` `10#hold-start18` | (새 문구) | 시작일과 종료일을 골라 주세요 | screen-flows.md:168 필요한 값이 없으면 제출을 막는다 |  |
| F10-20 | 주 버튼 · `10#hold-conflict` `10#hold-conflict-today` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 신청 | 19 create_hold, 결정 D14 요약 뒤 확인창 |  |
| F10-21 | 시트 본문(보조) · `10#hold-cal-start` | (새 문구) | 오늘부터 {날짜}까지 고를 수 있어요.<br>예: 오늘부터 3월 31일까지 고를 수 있어요. | screen-flows.md:277 오늘과 권 시작 중 늦은 날부터 연장 전 종료일까지 |  |
| F10-22 | 시트 본문(보조) · `10#hold-cal-end` `10#hold-cal-end18` | (새 문구) | 남은 홀딩 일수 안에서 {날짜}까지 고를 수 있어요.<br>예: 남은 홀딩 일수 안에서 1월 27일까지 고를 수 있어요. | 02 PASS-06 남은 홀딩 일수를 넘는 기간은 고를 수 없다 |  |
| F10-23 | 요약 상자 머리말 · `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` | (새 문구) | 홀딩하면 | K19: design-system.md 7절 “예약하면” 상자와 같은 꼴 | [K19](#k19) |
| F10-24 | 라벨(요약·확인창) · `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` | (새 문구) | 홀딩 횟수 | K19: 02-requirements.md:619 | [K19](#k19) |
| F10-25 | 라벨(요약·확인창) · `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` | (새 문구) | 홀딩 일수 | K19: 02-requirements.md:619 | [K19](#k19) |
| F10-26 | 요약 상자 안내 · `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` | (새 문구) | 홀딩 기간에는 이 수강권으로 예약할 수 없어요. | K19: 02-requirements.md:621 | [K19](#k19) |
| F10-27 | 확인창 제목 · `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` | (새 문구) | {수강권 이름}을 홀딩할까요?<br>예: 그룹 10회권을 홀딩할까요? | K19: design-system.md 7절 “기초 요가를 예약할까요?”와 같은 꼴. 조사는 이름 끝소리에 따라 을/를 | [K19](#k19) |
| F10-28 | 확인창 영향 목록 · `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` | (새 문구) | {시작일} ~ {종료일}<br>예: 1월 25일 (월) ~ 1월 29일 (금) | K19: 기간 줄은 결정 목록 5절 ① 그대로(일수 없음), 규칙 1.4 판단에 쓰는 날짜는 요일을 괄호로 | [K19](#k19) |
| F10-29 | 확인창 영향 목록(경고) · `10#hold-dialog-today` | (새 문구) | 오늘 시작하는 홀딩은 취소할 수 없어요. 지금 끝내도 홀딩 횟수는 돌아오지 않아요 | K19: 02-requirements.md:623·627. 확인창 영향 목록 항목이라 마지막 문장에 마침표 없음(규칙 1.2, 결정 목록 5절 ① 그대로) | [K19](#k19) |
| F10-30 | 토스트 · `10#hold-done` | (새 문구) | 홀딩을 신청했어요 | screen-flows.md:277 19 확정 시 별도 승인 없이 |  |
| F10-31 | 버튼 비활성 사유 · `10#hold-done` | (새 문구) | 예정된 홀딩이 끝나거나 취소되면 신청할 수 있어요 | 02-requirements.md:628 예정이거나 진행 중인 홀딩은 하나만, 규칙 1.5 사유는 할 수 있게 되는 조건, 1.3 사유 28자 안(27자) |  |
| F10-32 | 상태 칩 · `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-done` `10#pass-tab-hold` | (새 문구) | 예정 | 07-api-specification.md:199 Hold scheduled, 02 PASS-08 시작 전인 홀딩 |  |
| F10-33 | 상태 칩 · `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-conflict-hidden` `10#hold-end-dialog` `10#pass-tab-ongoing` | (새 문구) | 진행 중 | 07-api-specification.md:199 Hold ongoing |  |
| F10-34 | 보조 버튼·확인창 위험 버튼 · `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-done` `10#pass-tab-hold` | (새 문구) | 홀딩 취소 | 02 PASS-08 시작 전인 홀딩은 취소 | [K21](#k21) |
| F10-35 | 안내 제목 · `10#hold-limit` | (새 문구) | 남은 홀딩 횟수가 없어요 | 07-api-specification.md:81 HOLD_LIMIT_EXCEEDED, 02-requirements.md:616 횟수가 0이면 일수가 남아도 신청 불가 |  |
| F10-36 | 안내 설명 · `10#hold-limit` | (새 문구) | 최신 수강권 정보를 불러왔어요. 홀딩 횟수가 없으면 일수가 남아도 신청할 수 없어요. | 02-requirements.md:616, 7-api-specification.md:213 → 17 |  |
| F10-37 | 버튼 비활성 사유 · `10#hold-limit` | (새 문구) | 남은 홀딩 횟수가 없어요 | 02 PASS-06 홀딩 횟수가 없으면 홀딩할 수 없다 |  |
| F10-38 | 안내 제목 · `10#hold-conflict` `10#hold-conflict-today` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 이 기간에 예약한 수업이 있어요 | K22: 02-requirements.md:622, 7-api-specification.md:242 | [K22](#k22) |
| F10-39 | 안내 설명 · `10#hold-conflict` `10#hold-conflict-today` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 아래 수업을 먼저 취소한 뒤 다시 신청해 주세요. | K22: 02-requirements.md:622 먼저 취소하라고 안내 | [K22](#k22) |
| F10-40 | 버튼 비활성 사유 · `10#hold-conflict-today` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` | (새 문구) | 겹치는 수업을 취소하면 신청할 수 있어요 | K22: 취소할 수 없는 일정(취소 마감 지남)이 겹칠 때 | [K22](#k22) |
| F10-41 | 소제목 · `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-conflict-hidden` `10#hold-end-dialog` `10#pass-tab-hold` `10#pass-tab-ongoing` | (새 문구) | 홀딩 관리 | screen-flows.md:278 신청 내역·탭의 홀딩 관리 |  |
| F10-42 | 확인창 제목 · `10#hold-cancel-busy` `10#hold-cancel-dialog` | (새 문구) | 예정된 홀딩을 취소할까요? | K21: 02-requirements.md:623 | [K21](#k21) |
| F10-43 | 확인창 영향 목록 · `10#hold-cancel-busy` `10#hold-cancel-dialog` | (새 문구) | 홀딩 횟수 {n}회와 {n}일이 돌아와요<br>예: 홀딩 횟수 1회와 5일이 돌아와요 | K21: 02-requirements.md:623 홀딩 횟수와 일수가 복구 | [K21](#k21) |
| F10-44 | 확인창 영향 목록(라벨) · `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-end-busy` `10#hold-end-dialog` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 종료일 | K19·K20·K21: 종료일 전 → 후 값과 함께 | [K21](#k21) |
| F10-45 | 토스트 · `10#hold-cancel-done` | (새 문구) | 홀딩을 취소했어요 | screen-flows.md:278 완료 후 17 |  |
| F10-46 | 상태 칩(카드) · `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-dialog` `10#pass-tab-ongoing` | (새 문구) | 홀딩 중 | 02-requirements.md:309 상태(사용 중 / 시작 전 / 홀딩 중 / 소진) |  |
| F10-47 | 보조 버튼·확인창 위험 버튼 · `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-conflict-hidden` `10#hold-end-dialog` `10#pass-tab-ongoing` | (새 문구) | 지금 끝내기 | 02-requirements.md:310 “지금 끝내기”(원문) | [K20](#k20) |
| F10-48 | 확인창 제목 · `10#hold-end-busy` `10#hold-end-dialog` | (새 문구) | 홀딩을 오늘 끝낼까요? | K20: 02-requirements.md:625 | [K20](#k20) |
| F10-49 | 확인창 영향 목록 · `10#hold-end-busy` `10#hold-end-dialog` | (새 문구) | 오늘({날짜})까지 쉰 것으로 계산해요<br>예: 오늘(1월 10일)까지 쉰 것으로 계산해요 | K20: 02-requirements.md:625 끝낸 날까지만 쉰 것으로 계산 | [K20](#k20) |
| F10-50 | 확인창 영향 목록 · `10#hold-end-busy` `10#hold-end-dialog` | (새 문구) | 쓰지 않은 {n}일은 돌려받고, 홀딩 횟수 1회는 돌아오지 않아요<br>예: 쓰지 않은 2일은 돌려받고, 홀딩 횟수 1회는 돌아오지 않아요 | K20: 02-requirements.md:626·627 | [K20](#k20) |
| F10-51 | 확인창 영향 목록 · `10#hold-end-busy` `10#hold-end-dialog` | (새 문구) | 내일부터 예약할 수 있어요 | K20: 07-api-specification.md:240 조기 종료일도 제한하고 내일부터 이용, 02-requirements.md:632 | [K20](#k20) |
| F10-52 | 토스트 · `10#hold-end-done` | (새 문구) | 홀딩을 끝냈어요 | screen-flows.md:278 완료 후 17 |  |
| F10-53 | 안내 제목 · `10#hold-end-conflict` `10#hold-end-conflict-hidden` | (새 문구) | 줄어드는 기간에 예약한 수업이 있어요 | K22: 02-requirements.md:623·625, 7-api-specification.md:242 | [K22](#k22) |
| F10-54 | 안내 설명 · `10#hold-end-conflict` | (새 문구) | 아래 수업을 먼저 취소해 주세요. | K22 | [K22](#k22) |
| F10-55 | 안내 설명 · `10#hold-end-conflict-hidden` | (새 문구) | 줄어드는 기간의 예약이나 대기를 먼저 취소해 주세요. | K22: 07-api-specification.md:244 숨긴 권의 20·21에서 단축 범위를 모를 때의 안내 글(07은 원문 다섯 문서가 아니라 여기에 옮김). 안내 제목은 단축 충돌과 같은 F10-53, 겹치는 일정은 지목하지 않음(07-api-specification.md:242) | [K22](#k22) |
| F10-56 | 안내 제목 · `10#hold-today-blocked` | (새 문구) | 오늘은 새 홀딩을 신청할 수 없어요 | K22: screen-flows.md:280 오늘 21로 조기 종료해도 오늘은 HOLD_CONFLICT | [K22](#k22) |
| F10-57 | 안내 설명 · `10#hold-today-blocked` | (새 문구) | 오늘 끝낸 홀딩이 있어요. 내일 다시 신청해 주세요. | K22: screen-flows.md:280 내일 다시 확인해 신청하도록 안내 | [K22](#k22) |
| F10-58 | 버튼 비활성 사유 · `10#hold-started-today` `10#hold-today-blocked` | (새 문구) | 내일부터 신청할 수 있어요 | K22, 규칙 1.5 사유는 조건 | [K22](#k22) |
| F10-59 | 안내 제목 · `10#hold-started-today` | (새 문구) | 오늘부터는 홀딩할 수 없어요 | K22: 07-api-specification.md:240 오늘 그 권으로 예약한 수업이 이미 시작했으면 오늘부터는 신청 불가(시안은 서버 시각 19:30 별도 가정) | [K22](#k22) |
| F10-60 | 안내 설명 · `10#hold-started-today` | (새 문구) | 오늘 시작한 수업이 있어요. 내일부터 신청해 주세요. | K22: 02-requirements.md:622 오늘 시작했으면 내일부터 가능, 07-api-specification.md:242 내일부터 신청하도록 안내 | [K22](#k22) |
| F10-61 | 안내 제목 · `10#hold-state-changed` | (새 문구) | 홀딩 상태가 바뀌었어요 | 07-api-specification.md:240 재처리는 STATE_CHANGED, F4-31과 같은 꼴 |  |
| F10-62 | 안내 설명 · `10#hold-state-changed` | (새 문구) | 최신 수강권 정보를 불러왔어요. | screen-flows.md:278 이미 종료·회수는 재실행 없이 갱신 |  |
| F10-63 | 달력 요일 머리 · `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` | (새 문구) | 일 · 월 · 화 · 수 · 목 · 금 · 토 | screen-flows.md:286 주월 달력과 같은 요일 머리(낭독 제외, 날짜 칸 낭독 이름에 요일을 넣음), 규칙 1.4 |  |

### 2.13 흐름 11 · 공지·알림 이동

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F11-01 | 로딩 표시 · `11#notice-detail-loading` `11#notice-loading` | (새 문구) | 공지를 불러오는 중 | screen-flows.md:320 26·27 |  |
| F11-02 | 상태 칩 · `11#notice-detail` `11#notice-from-inbox` `11#notice-list` | (새 문구) | 고정 | 02 ANN-04 센터가 상단에 고정한 공지, 색 없이 읽기 |  |
| F11-03 | 로딩 표시 · `11#notice-denied-checking` `11#notice-empty-checking` | (새 문구) | 공지를 확인하는 중 | 07-api-specification.md:271 빈 목록·접근 거절은 표시를 보류하고 02 → 09 확인 |  |
| F11-04 | 안내 제목 · `11#notice-denied` | (새 문구) | 이 공지를 볼 수 없어요 | K23: screen-flows.md:325 존재 여부를 밝히지 않는 접근 불가 | [K23](#k23) |
| F11-05 | 안내 설명 · `11#notice-denied` | (새 문구) | 공지 목록을 새로 불러왔어요. | K23 | [K23](#k23) |
| F11-06 | 화면 제목 · `11#notice-denied` `11#notice-denied-checking` | (새 문구) | 공지 | 27 상세를 확인하는 동안 공지 제목을 모를 때의 제목 |  |
| F11-07 | 빈 화면 제목 · `11#notice-hold` | (새 문구) | 공지를 확인하지 못했어요 | 07-api-specification.md:275 확인 중 통신 실패는 표시 보류 후 재조회 |  |
| F11-08 | 빈 화면 제목 · `11#notice-error` | (새 문구) | 공지를 불러오지 못했어요 | screen-flows.md:171 일시 오류는 다시 시도 |  |

### 2.14 흐름 12 · 마이페이지·수업 시트

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| F12-01 | 로딩 표시 · `12#my-loading` | (새 문구) | 내 일정을 불러오는 중 | 07-api-specification.md:210 09 → 16 |  |
| F12-02 | 소제목 · `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` `12#my-empty` `12#my-profile-error` `12#my-profile-saved` `12#my-schedule-error` `12#sheet-b0` `12#sheet-b1` `12#sheet-b2` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-cancel-done` `12#wait-promoted` | (새 문구) | 내 일정 | 02 MY-02, screen-flows.md:321 아래 내 일정과 지난 수업 |  |
| F12-03 | 목록 행·화면 제목 · `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` `12#my-empty` `12#my-profile-error` `12#my-profile-saved` `12#my-schedule-error` `12#past` `12#past-dec` `12#past-error` `12#past-nov` `12#past-sheet` `12#sheet-b0` `12#sheet-b1` `12#sheet-b2` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-cancel-done` `12#wait-promoted` | (새 문구) | 지난 수업 | 02 MY-03 지난 수업 내역 |  |
| F12-04 | 빈 화면 제목 · `12#my-empty` | (새 문구) | 예정된 예약이 없어요 | screen-flows.md:322 빈 성공은 수업예약으로 안내. 원문 “예정된 수업이 없습니다”(13)는 수업 목록용이라 다른 글 |  |
| F12-05 | 빈 화면 설명 · `12#my-empty` | (새 문구) | 수업예약에서 수업을 골라 예약해 보세요. | screen-flows.md:322, 규칙 1.1 권유 “~해 보세요” |  |
| F12-06 | 글자 버튼 · `12#my-empty` | (새 문구) | 수업예약으로 | screen-flows.md:322 수업예약으로 안내 |  |
| F12-07 | 빈 화면 제목 · `12#my-schedule-error` | (새 문구) | 내 일정을 불러오지 못했어요 | screen-flows.md:321 실패한 영역만 재조회 |  |
| F12-08 | 안내 제목 · `12#my-profile-error` | (새 문구) | 프로필을 불러오지 못했어요 | screen-flows.md:321 실패한 영역만 재조회 |  |
| F12-09 | 확인창 제목 · `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#cancel-busy` `12#cancel-dialog` | (새 문구) | {수업 이름} 예약을 취소할까요?<br>예: 기초 요가 예약을 취소할까요? | 02-requirements.md:400 예약취소를 누르면 한 번 더 확인, design-system.md 7절 확인창 제목 질문. 영향 줄은 원문 “횟수 1회가 복구돼요”·“취소 가능 횟수가 1회 줄어요”·“취소하면 다시 예약할 수 없어요”(02-requirements.md:400) |  |
| F12-10 | 토스트 · `12#cancel-done` | (새 문구) | 예약을 취소했어요 | screen-flows.md:311 확정 결과 후 시트를 닫고 갱신 |  |
| F12-11 | 버튼 비활성 사유 · `12#cancel-limit` | (새 문구) | 취소 가능 횟수가 남지 않았어요 | 02 BKG-13 취소 가능 횟수가 0이면 비활성과 이유 |  |
| F12-12 | 버튼 비활성 사유 · `12#sheet-b0` `12#sheet-b0-hold` | (새 문구) | 취소 마감이 지났어요 | 02 BKG-13 취소 마감이 지났으면 비활성과 이유 |  |
| F12-13 | 안내 설명 · `12#sheet-b0` `12#sheet-b0-hold` | (새 문구) | 취소 마감이 지났어요. 수업에 오지 않으면 결석으로 기록돼요. | 02-requirements.md:560 마감 뒤 회원은 취소할 수 없고 오지 않으면 결석(안내 제목은 원문 “이 예약은 앱에서 취소할 수 없어요”) |  |
| F12-14 | 본문(보조) · `12#sheet-b2` `12#sheet-b2-hold` `12#wait-cancel-busy` `12#wait-cancel-dialog` | (새 문구) | 예상 값이며 자동 예약을 보장하지 않아요. | screen-flows.md:305 예상은 승격 보장이 아니다 |  |
| F12-15 | 확인창 제목 · `12#wait-cancel-busy` `12#wait-cancel-dialog` | (새 문구) | {수업 이름} 대기를 취소할까요?<br>예: 필라테스 대기를 취소할까요? | design-system.md 7절 “기초 요가 대기를 신청할까요?”와 짝. 확인창 여부는 2차 워커 결정(README 5절) |  |
| F12-16 | 확인창 영향 목록 · `12#wait-cancel-busy` `12#wait-cancel-dialog` | (새 문구) | 대기 순번이 없어져요 | 02-requirements.md:599 대기 취소 시 뒤 순번이 당겨짐 |  |
| F12-17 | 확인창 영향 목록 · `12#wait-cancel-busy` `12#wait-cancel-dialog` | (새 문구) | 횟수와 취소 가능 횟수는 바뀌지 않아요 | screen-flows.md:305 25는 복구·한도 소비가 없다, 규칙 1.5 바뀌지 않은 것 |  |
| F12-18 | 토스트 · `12#wait-cancel-done` | (새 문구) | 대기를 취소했어요 | 07-api-specification.md:219 → 14·16 |  |
| F12-19 | 안내 제목 · `12#wait-promoted` | (새 문구) | 방금 예약이 확정됐어요 | screen-flows.md:307 승격이 먼저면 14·16 갱신 |  |
| F12-20 | 안내 설명 · `12#wait-promoted` | (새 문구) | 대기 취소는 하지 않았어요. 예약을 취소하려면 예약취소를 눌러 주세요. | screen-flows.md:307 자동으로 23을 보내지 않는다, 규칙 1.5 할 일은 버튼 이름으로 |  |
| F12-21 | 빈 화면 제목 · `12#past-nov` | (새 문구) | 이 달의 지난 수업이 없어요 | screen-flows.md:323 기록 없음과 조회 실패 구분, 결정 D17 한 달씩 |  |
| F12-22 | 빈 화면 제목 · `12#past-error` | (새 문구) | 지난 수업을 불러오지 못했어요 | screen-flows.md:323 |  |
| F12-23 | 안내 설명 · `12#cancel-limit` | (새 문구) | 취소 가능 횟수가 남지 않았어요. | 02 BKG-13, 안내 제목은 원문 “이 예약은 앱에서 취소할 수 없어요”(screen-flows.md:303) |  |

### 2.15 흐름 7~12 밑줄로 표시하지 못하는 글(속성 값·낭독 전용)

낭독 이름(aria-label)·낭독 전용 글·입력칸 안내문(placeholder)이다. 2.8절과 같이 위치는 같은 글이 쓰인 상태다.

| ID | 위치(요소 · 상태) | 기존 임시 문구 | 확정안 | 근거 | 핵심 |
|---|---|---|---|---|---|
| H-14 | 낭독 이름(목록) · `7#set-home` `7#set-home-none` `9#logout-dialog` `9#logout-offline` | (새 문구) | 설정 메뉴 | 02-requirements.md:262 설정 메뉴 |  |
| H-15 | 낭독 이름(묶음) · `7#noti` `7#noti-all-off` `7#noti-os-denied` `7#noti-os-prompt` `7#noti-os-undetermined` `7#noti-save-fail` `7#noti-saved` `7#noti-saving` | (새 문구) | 종류별 알림 | F7-32와 같은 글 |  |
| H-16 | 낭독 이름(선택 묶음) · `7#theme-dark` `7#theme-light` `7#theme-system` | (새 문구) | 화면 테마 | 02 SET-07 화면 테마. 색상 묶음의 낭독 이름 “색상”은 임시 문구다 |  |
| H-17 | 낭독 이름(목록) · `8#reorder` `8#reorder-changed` `8#reorder-moved` `8#reorder-saving` | (새 문구) | 센터 순서 | 02 SET-10 |  |
| H-18 | 낭독 이름(이동 버튼) · `8#reorder` `8#reorder-changed` `8#reorder-moved` `8#reorder-saving` | (새 문구) | {센터 이름} 위로<br>예: 가상센터 위로 | 결정 D08 위·아래 버튼에 대상 이름(design-system.md 7절 아이콘 글자 버튼 낭독 이름 규칙) |  |
| H-19 | 낭독 이름(이동 버튼) · `8#reorder` `8#reorder-changed` `8#reorder-moved` `8#reorder-saving` | (새 문구) | {센터 이름} 아래로<br>예: 가상센터 아래로 | H-18과 짝 |  |
| H-20 | 낭독 이름(아이콘 버튼) · `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-cancel-done` `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-conflict-hidden` `10#hold-end-dialog` `10#hold-end-done` `10#hold-state-changed` `10#pass-tab` `10#pass-tab-2` `10#pass-tab-hold` `10#pass-tab-ongoing` `10#pass-tab-revoked` | (새 문구) | 다음 수강권 | design-system.md 8절 “이전 수강권”과 짝 |  |
| H-21 | 낭독 이름(아이콘 버튼) · `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `12#past` `12#past-dec` `12#past-error` `12#past-nov` `12#past-sheet` | (새 문구) | 이전 달 | 달력·지난 수업 달 이동 |  |
| H-22 | 낭독 이름(아이콘 버튼) · `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `12#past` `12#past-dec` `12#past-error` `12#past-nov` `12#past-sheet` | (새 문구) | 다음 달 | H-21과 짝 |  |
| H-23 | 낭독 이름(아이콘 버튼) · `7#account` `7#account-error` `7#account-loading` `7#app-info` `7#app-info-error` `7#app-info-loading` `7#app-info-old` `7#app-privacy` `7#app-terms` `7#noti` `7#noti-all-off` `7#noti-error` `7#noti-loading` `7#noti-os-denied` `7#noti-os-prompt` `7#noti-os-undetermined` `7#noti-save-fail` `7#noti-saved` `7#noti-saving` `7#phone-detail` `7#phone-done` `7#phone-fail` `7#phone-new` `7#phone-new-incomplete` `7#phone-new-registered` `7#phone-otp` `7#phone-otp-expired` `7#phone-otp-wrong` `7#phone-pw` `7#phone-pw-wrong` `7#profile-done` `7#profile-edit` `7#profile-edit-my` `7#profile-errors` `7#profile-refresh-fail` `7#theme-dark` `7#theme-light` `7#theme-system` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-dialog` `8#dc-loading` `8#dc-none-dialog` `8#dc-none-done` `8#dc-preview-error` `8#dc-unknown` `8#mgmt` `8#mgmt-error` `8#mgmt-loading` `8#mgmt-none` `8#rej-delete-busy` `8#rej-delete-changed` `8#rej-delete-done` `8#reorder-done` `8#req-cancel-busy` `8#req-cancel-changed` `8#req-cancel-dialog` `8#req-cancel-done` `9#wd-detail` `9#wd-pw` `9#wd-pw-wrong` `9#wd-reauth` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-done` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `10#pass-detail` `10#pass-detail-loading` `10#pass-detail-unlimited` `10#pass-history-error` `11#notice-denied` `11#notice-denied-checking` `11#notice-detail` `11#notice-detail-loading` `11#notice-from-inbox` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#past` `12#past-dec` `12#past-error` `12#past-nov` `12#past-sheet` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 뒤로 | 하위 화면 닫기(screen-flows.md:169 뒤로는 연 화면 → 탭 순) |  |
| H-24 | 낭독 이름(날짜 칸) · `10#hold-cal-start` | (새 문구) | {날짜}, 오늘<br>예: 1월 10일 (일), 오늘 | design-system.md 8절 오늘 날짜는 낭독 “오늘” |  |
| H-25 | 낭독 이름(날짜 칸) · `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` | (새 문구) | {날짜}, 고를 수 없음<br>예: 1월 1일 (금), 고를 수 없음 | 02 PASS-06 고를 수 없는 날, 수강권 행 “(선택할 수 없음)”과 같은 뜻 |  |
| H-26 | 입력칸 안내문 · `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 날짜를 골라 주세요 | 02 PASS-05 칸을 누르면 달력 |  |
| H-27 | 낭독 이름(목록) · `11#notice-list` | (새 문구) | 공지 목록 | 02 ANN-01 |  |
| H-28 | 낭독 이름(목록) · `10#hold-conflict` `10#hold-conflict-today` `10#hold-end-conflict` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` | (새 문구) | 겹치는 수업 | 07-api-specification.md:242 충돌 일정 |  |
| H-29 | 낭독 이름(목록) · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` | (새 문구) | 홀딩 내역 | F10-08과 같은 글 |  |
| H-30 | 낭독 이름(목록) · `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-detail-unlimited` `10#pass-history-error` | (새 문구) | 사용 내역 | F10-10과 같은 글 |  |
| H-31 | 낭독 이름(목록) · `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` `12#my-empty` `12#my-profile-error` `12#my-profile-saved` `12#my-schedule-error` `12#sheet-b0` `12#sheet-b1` `12#sheet-b2` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-cancel-done` `12#wait-promoted` | (새 문구) | 내 일정 | F12-02와 같은 글 |  |
| H-32 | 낭독 이름(목록) · `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` `12#my-empty` `12#my-profile-error` `12#my-profile-saved` `12#my-schedule-error` `12#past` `12#past-dec` `12#past-error` `12#past-nov` `12#past-sheet` `12#sheet-b0` `12#sheet-b1` `12#sheet-b2` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-cancel-done` `12#wait-promoted` | (새 문구) | 지난 수업 | F12-03과 같은 글 |  |
| H-33 | 낭독 이름(목록) · `11#inbox-notice` `11#inbox-notice-read` `11#notice-read-busy` `11#pass-read-busy` | (새 문구) | 알림 내역 | 흐름 6과 같은 낭독 이름. 화면 제목도 2026-12-22 “알림”에서 “알림 내역”으로 바꿔 흐름 6과 같다(설정의 “알림”은 그대로) |  |
| H-34 | 닫기 버튼 낭독 이름 · `8#reorder` `8#reorder-changed` `8#reorder-moved` | (새 문구) | 취소 | screen-flows.md:157 순서 편집 취소 시 원래 순서로 |  |

## 3. 핵심 문구(2026-12-17 사용자 확정)

앱 동작이나 회원 판단을 좌우하는 문구 13개다. 각 번호마다 확정안 1개와 대안, 선택 이유를 적어 사용자 검토에 올렸고, 2026-12-17 사용자가 확정했다("전부 권고대로"): K05는 대안 ③(상황별)을, 나머지 12개는 확정안을 그대로 골랐다(K09 본문은 K05 ③에 맞춰 바꿈). 확정안 칸은 확정된 최종 글이며 2절·시안과 같다. K05는 ③을 확정안 칸으로 올리고 처음 확정안을 대안 칸에 남겼고, K09는 처음 확정안 본문을 대안 칸에 남겼다. 대안과 선택 이유는 비교 기록으로 그대로 둔다(K07은 2026-12-17 사용자 결정 A로 02-requirements.md 164줄이 확정안에 맞춰 바뀌어 대안 ③과 선택 이유를 고쳤다: 그 줄을 원문이라 부른 네 곳을 ‘옛 원문’으로 바꾸고 ③의 “02-requirements.md 164줄 그대로”에 ‘결정 A 전’을 붙였으며, 선택 이유의 그 줄 설명을 지난 일로 고치고(“…다” → “…였다”, “원문 그대로 쓰려면 ③을 고른다” → “옛 원문 그대로인 안은 ③이다”) 결정 A로 그 줄을 이 확정안에 맞췄다는 문장을 더했다. 확정안·결정 열과 다른 대안은 그대로다). 행마다 어느 글을 골랐는지 보이도록 결정 열을 더했다(다른 열은 그대로). 검토를 기다리는 동안 시안에 단 파선 밑줄과 조작판 “사용자 검토 대기 핵심 문구” 목록은 확정에 따라 뗐다. K08은 첫 공동 결과물 때 시안이 없는 화면(설정 → 휴대폰 번호 상세)이라 이 문서에만 있었고, 2026-12-17 흐름 7 `phone-fail`에 그렸다. K14~K25는 범위 밖이던 P0 11행을 그리기 전에 결정 목록으로 올려 2026-12-17 사용자가 확정했다(“전부 권고대로”, 결정 D03 ①). 검토 대기 표시 없이 확정 글로 시안에 넣었고, 대안과 선택 이유는 비교 기록으로 둔다. **K14~K25 확정안과 결정 목록 5절 ①의 허용 차이**(2026-12-17 독립 검증 뒤 기록): 확정안 칸은 사용자가 고른 ①의 글과 같고 다음 세 가지만 다르다. (1) 예시 값은 시안 가상 정보로 바꿨다. 결정 목록 5절 머리말이 “예시 값은 시안 가상 정보이며 앱은 실제 값을 넣는다”고 적었고, 시안의 오늘은 2027-01-10이다(7절): K19~K21의 날짜와 종료일(“12월 10일 ~ 12월 14일” → “1월 25일 (월) ~ 1월 29일 (금)”, “12월 31일 → 1월 5일” → “3월 31일 → 4월 5일” 등), K20 “오늘(12월 12일)” → “오늘(1월 10일)”. 요일은 결정 목록이 “2차에서 가상 연도에 맞춰 넣는다”고 한 대로 넣었다. (2) 바뀌는 값은 틀로 적었다: K15의 건수·횟수 → `{n}`(예시 줄은 ①의 숫자 그대로). (3) 문장 끝 마침표는 1.2 규칙을 따랐다: 설명·화면 본문은 문장마다 찍고(K15 영향 없음 본문 “…없어요.”, K16 항목 8개, K19 요약 상자 안내 “…예약할 수 없어요.”), 확인창 영향 목록 항목(K15·K19·K20·K21)은 마지막 문장에 찍지 않는다. 1.2의 항목 목록 규칙은 원문 “횟수 1회가 복구돼요”(02-requirements.md 400줄)와 design-system.md 7절 확인창 영향 목록에 맞춰 흐름 7~12 문구를 더할 때(2026-12-17) 함께 더한 규칙이고, 결정 목록 ①은 끝 마침표 없이 적은 후보였다. 이 세 가지 밖의 차이는 없다(K14·K17·K18·K22·K23·K24·K25는 글자 그대로). 검증에서 이 밖의 차이로 지적된 K16 소제목과 K19 기간 줄의 일수·오늘 시작 경고 끝 마침표는 ①과 같게 되돌렸다.

| 번호 | 정하는 것 | 결정(2026-12-17) | 확정안(시안 적용) | 대안 | 선택 이유 | 시안 위치 |
|---|---|---|---|---|---|---|
| <a id="k01"></a>K01 | 업데이트 차단: 최소 지원 버전 미만에서 앱을 막는 이유와 할 일 | 확정안 그대로 | 제목 “업데이트가 필요해요” · ⚠ “지금 버전으로는 이용할 수 없어요” / “스토어에서 최신 버전으로 업데이트해 주세요.” · 버튼 “스토어로 이동”·“다시 확인” | ① 제목 “새 버전으로 업데이트해 주세요” · ⚠ “이 버전은 더 이상 쓸 수 없어요” / “업데이트해야 계속 이용할 수 있어요.” ② 기존 임시안(설명 “… 업데이트한 뒤 다시 열어 주세요.”) | 차단 사실과 할 일을 나눠 버튼 이름 “스토어로 이동”과 같은 말로 잇는다. 스토어에서 돌아오면 앱이 X1을 다시 조회하므로(screen-flows.md 60줄) “다시 열어”를 뺐다. 지원 중단 같은 운영 사정은 쓰지 않는다 | `1#update-block` |
| <a id="k02"></a>K02 | 로그인 실패: 번호·비밀번호 중 무엇이 틀렸는지 구별하지 않는 통합 오류 | 확정안 그대로 | ⚠ “휴대폰 번호 또는 비밀번호가 맞지 않아요” / “확인한 뒤 다시 입력해 주세요.” | ① 기존 “휴대폰 번호 또는 비밀번호를 확인해 주세요”(제목만) ② “로그인하지 못했어요” / “휴대폰 번호와 비밀번호를 다시 확인해 주세요.” | 어느 값이 틀렸는지 밝히지 않으면서(screen-flows.md 93줄) 무슨 일이 있었는지 먼저 쓴다. ②는 연결 실패와 구별되지 않아 오프라인 안내(K03)와 헷갈린다 | `1#login-fail` |
| <a id="k03"></a>K03 | 오프라인: 연결이 없을 때 막는 동작과 다시 할 일 | 확정안 그대로 | ⚠ “인터넷에 연결되어 있지 않아요” / “연결되면 다시 시도해 주세요.” · 사유 “연결되면 로그인할 수 있어요”·“연결되면 취소할 수 있어요” | ① “인터넷 연결이 끊겼어요” / “연결을 확인해 주세요.” ② “오프라인 상태예요” / “연결된 뒤 다시 시도해 주세요.”(기존 사유 꼴 “연결된 뒤 …”) | 연결이 돌아와도 앱이 자동으로 보내지 않으므로(screen-flows.md 171줄) 회원이 다시 눌러야 함을 “다시 시도”로 알린다. “오프라인”은 외래어라 피했다 | `1#login-offline` `4#offline` |
| <a id="k04"></a>K04 | 요청 과다(429): 허용 시점까지 기다리게 하는 안내 | 확정안 그대로 | ⓘ “잠시 로그인할 수 없어요” / “요청이 많아 30초 뒤에 다시 시도할 수 있어요.” · 사유 “30초 뒤에 로그인할 수 있어요”. 남은 초는 서버가 알려 준 허용 시점으로 센다. 허용 시점을 모르면 설명은 “요청이 많아 잠시 뒤에 다시 시도할 수 있어요.” | ① “요청이 많아요” / “30초 뒤에 다시 시도해 주세요.” ② 기존 “요청이 많아 잠시 기다려야 해요” / “30초 뒤 다시 시도할 수 있어요.” ③ 1차 확정안 제목 “잠시 기다려 주세요”(할 일 제목) · 사유 “30초 뒤 로그인할 수 있어요” / 같은 설명 | 제목은 무슨 일(지금 로그인할 수 없음)을 쓰고 이유와 기다릴 시간은 설명에 둔다(1.5). “잠시”로 막힘이 잠깐임을 알린다. “요청이 많아”는 주어가 없어 회원 탓으로 읽히지 않는다(1.6). 기다릴 시간을 숫자로 주고 그때까지 버튼을 막는다(screen-flows.md 171줄 429는 허용 시점까지 대기). ③은 왜 막혔는지가 제목에 없다 | `1#login-429` |
| <a id="k05"></a>K05 | 이번 세션 종료 확인 중: 종료 확인이 끝날 때까지 이동을 막는 표시 | 대안 ③(상황별)을 확정안으로 올림 | 상황별(대안 ③): 로그인에서 온 `1#incomplete`·`1#ending-resume`은 진행 “이 폰의 로그인을 정리하는 중” · 사유 “로그인 정리가 끝나면 이동할 수 있어요”(C-04·C-05), 가입·찾기 중인 `2#already-member`·`2#restart`·`2#admin-denied`·`3#verify-incomplete`·`3#lost`는 진행 “진행 중인 인증을 정리하는 중” · 사유 “인증 정리가 끝나면 이동할 수 있어요”(C-18·C-19). K09 본문도 “진행 중인 인증을 정리한 뒤”(F3-08) | 처음 확정안(일곱 상태에 한 말): 진행 “이 폰의 로그인을 정리하는 중” · 사유 “로그인 정리가 끝나면 이동할 수 있어요” ① “이번 로그인을 끝내는 중” / “로그인이 끝나면 이동할 수 있어요” ② 기존 “이번 세션 종료 확인 중” / “세션 종료를 확인한 뒤 이동할 수 있어요” ③ 상황별(확정안 칸으로 올림) | “세션”은 기술 용어다(1.6). 이번 폰의 세션만 끝내고 다른 폰은 그대로이므로(screen-flows.md 230줄) “이 폰의”를 밝혔다. ①의 “끝내는”은 로그아웃·탈퇴로 읽힐 수 있다. 다만 가입·찾기 중(③의 다섯 상태)에는 회원이 문자 인증만 했을 뿐 로그인했다고 느끼지 않아 “로그인”이 낯설 수 있다. 처음 확정안은 이 상태들도 문자 인증으로 열린 이번 로그인을 끝내는 같은 절차라 한 말로 맞췄으나, 2026-12-17 사용자가 낯섦을 줄이는 ③을 골랐다(로그인에서 온 두 상태는 처음 확정안과 같은 글). 새 글은 진행 표시 16자(1.3 상한 20자)·사유 20자(28자)이고 진행 표시 꼴(1.2)과 사유는 조건으로 쓰기(1.5)를 지킨다 | `1#incomplete` `1#ending-resume` `2#already-member` `2#restart` `2#admin-denied` `3#verify-incomplete` `3#lost` |
| <a id="k06"></a>K06 | 결과 불명(X8 UNKNOWN): 신청 결과를 모를 때 중복 신청을 막는 안내 | 확정안 그대로 | ⚠ “신청 결과 확인 중”(원문) / “신청이 처리됐는지 아직 알 수 없어요. 다시 신청하지 말고 결과 확인을 눌러 주세요.” | ① 기존 “결과를 아직 알 수 없어요. 새로 신청하지 말고 결과를 확인해 주세요.” ② “신청이 접수됐는지 확인하고 있어요. 신청이 두 번 되지 않도록 결과 확인을 눌러 주세요.” | UNKNOWN은 실행되지 않았다는 증거가 아니므로(screen-flows.md 179줄) 성공·실패로 단정하지 않고, 할 일을 버튼 이름 “결과 확인”으로 정확히 부른다. 하지 말 일(다시 신청)을 먼저 쓴다 | `4#unknown` |
| <a id="k07"></a>K07 | 인증번호 만료·재요청: 만료와 10분 경과 재인증에서 새 번호를 받게 하는 안내 | 확정안 그대로 | 만료: 입력 오류 “인증 시간이 지났어요”(원문 02-requirements.md 164줄) · 확인 버튼 사유 “새 인증번호를 받아 주세요” · 재인증 ⚠ “인증한 지 10분이 지났어요” / “가입을 마치려면 새 인증번호를 받아 주세요.” | ① 기존 사유 “인증번호를 다시 받아 주세요” · 재인증 ⚠ “문자 인증을 다시 해 주세요” / “인증한 지 10분이 지나 가입을 마칠 수 없어요.” ② 1차 확정안 재인증 ⚠ “문자 인증을 다시 해 주세요”(할 일 제목) / “인증한 지 10분이 지나 가입을 마칠 수 없어요. 새 인증번호를 받아 주세요.” ③ 옛 원문 꼴: 만료 입력 오류 “인증 시간이 지났어요. 다시 받아 주세요”(결정 A 전 02-requirements.md 164줄 그대로) · 사유 “인증번호를 다시 받아 주세요” ④ 재인증 ⚠ “인증 시간이 지났어요” / “다시 받기를 눌러 새 인증번호를 받아 주세요.” | 옛 원문 02-requirements.md 164줄의 만료 안내는 “인증 시간이 지났어요. 다시 받아 주세요”였다. 확정안은 앞 문장(02-requirements.md 164줄 “인증 시간이 지났어요”)만 입력 오류로 두고, 할 일은 확인 버튼 사유 “새 인증번호를 받아 주세요”로 따로 적었다. 옛 원문과 다른 점은 “다시 받아” → “새 인증번호를 받아” 하나이며, “다시 받아”는 같은 번호를 다시 받는다고 읽힐 수 있어 새 번호임을 밝혔다(1.7절). 옛 원문 그대로인 안은 ③이다. 2026-12-17 사용자 결정 A로 02-requirements.md 164줄을 이 확정안에 맞췄다. 재인증 제목은 무슨 일(10분 경과)을 쓰고 할 일은 설명에 둔다(1.5). 만료는 오류 안내 후 다시 받기(screen-flows.md 95줄), 10분은 otp 10분 결정(auth-constraint-design.md 결정 4). 버튼 “다시 받기”는 원문 | `2#otp-expired` `2#reauth` `3#otp-expired` |
| <a id="k08"></a>K08 | 번호 변경 실패 재시도: A6이 `TEMPORARILY_UNAVAILABLE`(잠금 대기 초과)로 끝났을 때 | 확정안 그대로 | ⚠ “번호를 바꾸지 못했어요” / “지금 번호는 그대로예요. 잠시 뒤에 다시 시도해 주세요.” · 버튼 “다시 시도”(원문) | ① “잠시 뒤에 다시 시도해 주세요”(할 일 제목) / “번호 변경을 마치지 못했어요. 지금 번호로 계속 로그인할 수 있어요.” ② “번호 변경이 잠시 밀렸어요” / “잠시 뒤에 다시 시도해 주세요.” | 이 실패는 롤백이라 번호가 바뀌지 않았다([07](../backend/07-api-specification.md) 189줄). 회원이 새 번호로 로그인하려다 막히지 않게 “지금 번호는 그대로”를 밝힌다. 잠금·오류 코드는 쓰지 않는다(1.6). 인증번호도 쓰이지 않아 유효 시간 안이면 같은 번호로 다시 시도하고, 지났으면 새로 받는다. “잠시 뒤에 다시 시도해 주세요”는 원문 02-requirements.md 286줄 SET-02 안내와 같은 글이다(1.4) | `7#phone-fail`(2026-12-17 흐름 7에 그림. 첫 공동 결과물 때는 시안 없음) |
| <a id="k09"></a>K09 | 비밀번호 변경 결과 불명(찾기 A4 유실): 새 비밀번호 적용 여부를 모를 때 | 확정안 그대로(본문은 K05 ③에 맞춤) | 제목 “비밀번호 변경을 확인하지 못했어요” · 본문 “안전을 위해 진행 중인 인증을 정리한 뒤 비밀번호 찾기를 처음부터 다시 해요.” · 버튼 “처음부터 다시 찾기” | 처음 확정안 본문 “안전을 위해 이 폰의 로그인을 정리한 뒤 비밀번호 찾기를 처음부터 다시 해요.”(K05 ③ 확정으로 바꿈, 제목·버튼은 같음) ① 기존 제목 “비밀번호 변경 결과를 확인하지 못했어요”(21자, 200%에서 세 줄) / “안전을 위해 이 로그인을 끝내고 비밀번호 찾기를 처음부터 다시 해요.” ② 1차 확정안 제목 “비밀번호 찾기를 다시 해 주세요”(할 일 제목) / “비밀번호가 바뀌었는지 확인하지 못했어요. 안전을 위해 이 폰의 로그인을 정리한 뒤 처음부터 다시 찾아요.” ③ 제목 “처음부터 다시 찾아 주세요”(할 일 제목) / ②와 같은 본문 | 제목은 무슨 일(변경 여부를 확인하지 못함)을 쓰고 성공·실패로 단정하지 않는다(1.5). 기존 제목 21자를 18자로 줄였다(1.3). 할 일(처음부터 다시 찾기)은 본문과 버튼이 맡는다. 결과를 모르면 회원이 어느 비밀번호를 써야 할지 헷갈리므로 할 일을 제목에 올린 ②·③도 남겼다. A4 반복·09를 막고 종료 뒤 01부터 다시 찾는 절차(screen-flows.md 106줄)와 같다. K05 ③ 확정(2026-12-17)에 따라 본문의 “이 폰의 로그인을 정리한 뒤”를 “진행 중인 인증을 정리한 뒤”로 바꿨다(43자, 1.3 설명 60자·두 문장 안) | `3#lost` `3#lost-ready` |
| <a id="k10"></a>K10 | 약관 변경 재동의(TERMS_CHANGED): 동의가 풀린 이유와 할 일 | 확정안 그대로 | ⚠ “약관이 바뀌었어요” / “바뀐 약관을 확인하고 다시 동의해 주세요.” | ① “약관 동의가 풀렸어요” / “약관이 바뀌었어요. 원문 보기로 바뀐 내용을 확인한 뒤 다시 동의해 주세요.” ② “동의한 약관이 최신이 아니에요” / “최신 약관에 다시 동의해 주세요.” | 체크가 풀린 이유를 먼저 알리고, 원문 보기로 확인한 뒤 다시 체크하게 한다(screen-flows.md 106·154줄). ①은 화면에 보이는 결과(체크 해제)를 제목으로 먼저 알리고 할 일을 화면 글 “원문 보기”로 부르지만, 풀린 이유가 설명으로 밀린다. ②의 “최신이 아니에요”는 회원이 오래된 것을 고른 것처럼 읽힌다. 재조회 횟수·간격 제한 값과 반복 실패 문구는 결정 #5대로 미정 | `2#terms-mismatch` `2#terms-changed` `4#terms-changed` |
| <a id="k11"></a>K11 | 신청 취소 확인창(07): 되돌릴 수 없는 취소 전 영향 | 확정안 그대로 | 제목 “{센터 이름} 신청을 취소할까요?” · 본문 “취소하면 센터에 보낸 신청이 사라져요.” · 버튼 “돌아가기”·“신청 취소”(원문) | ① 본문 “취소하면 센터에 보낸 신청이 사라지고, 다시 신청하려면 처음부터 해야 해요.” ② 기존 본문 “취소하면 관리자의 신청 목록에서 사라져요.” | 회원이 아는 말(센터)로 결과를 쓴다(1.1). 02 CTR-08 “관리자의 신청 목록에서 사라진다”와 뜻이 같다. ①은 정보 제공 동의부터 다시 해야 함까지 알리지만 두 줄을 넘는다 | `4#cancel-dialog` |
| <a id="k12"></a>K12 | 알림 권한 첫 안내(신청 직후): OS 권한 요청 전 이유 | 확정안 그대로 | 제목 “승인되면 알려 드릴까요?”(원문) · 본문 “센터가 신청을 승인하거나 거절하면 바로 알려 드려요. 예약 결과와 변경 사항도 알려 드려요.” · 보조 “허용하지 않아도 앱을 그대로 쓸 수 있고, 나중에 폰 설정에서 바꿀 수 있어요.” · 버튼 “계속” | ① 버튼 “알림 받기”와 보조 버튼 “나중에” ② 본문을 줄여 “신청 결과와 예약 소식을 바로 알려 드려요.” | 거부해도 쓸 수 있음을 먼저 밝혀 강요로 읽히지 않게 한다(screen-flows.md 196줄). 버튼 “계속”은 다음에 OS 창이 뜨는 흐름과 맞고, ①의 “알림 받기”는 앱 버튼만으로 알림이 켜지는 것처럼 읽히며 “나중에”는 OS 요청을 건너뛰는 별도 동작을 새로 만든다 | `6#perm-intro` `6#perm-os` |
| <a id="k13"></a>K13 | 등록(가입) 거절 알림: 센터가 등록 신청을 거절했을 때 알림 내역·푸시의 제목과 본문 | 확정안 그대로 | 제목 “등록 거절” · 본문 “{센터 이름} 등록이 거절됐어요.” | ① 본문 “{센터 이름} 등록 신청이 거절됐어요. 다시 신청할 수 있어요.” ② 제목 “등록 결과” / 본문 “{센터 이름}에서 등록 신청을 거절했어요.” | 승인 알림(대조표 120줄 “등록 승인” / “가상센터 등록이 승인됐어요.”)과 같은 꼴이라 내역에서 나란히 읽힌다. 거절 사유는 자료에 없어 쓰지 않고, 다시 신청은 거절 카드 버튼 “다시 신청”이 맡는다. 거절 알림은 누르면 읽기만 하고 이동하지 않는다(02 3.4) | `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` |
| <a id="k14"></a>K14 | 로그아웃 확인창: 원문 제목 “로그아웃 하시겠습니까”(합쇼체)를 쓸지 | 확정안 그대로(2026-12-17) | 제목 “로그아웃할까요?” · 본문 “이 폰에서만 로그아웃돼요. 다른 폰은 그대로예요.” · 버튼 “돌아가기”·“로그아웃”(주 버튼) | ② 원문 그대로 “로그아웃 하시겠습니까”, 본문·버튼은 확정안과 같음 ③ 제목 “이 폰에서 로그아웃할까요?”, 본문 없음 | 해요체 규칙(1.1)과 확인창 꼴(“~할까요?”)을 지키고, 한 폰만 끝난다는 사실(02-requirements.md 848줄)로 다른 폰도 끊기는지 걱정을 막는다. 결정 A로 이 문서가 기준이라 원문 합쇼체(1.7절)를 따를 필요가 없다. 다시 로그인하면 되는 동작이라 위험 버튼이 아니다 | `9#logout-dialog` |
| <a id="k15"></a>K15 | 연결 끊기 확인창: 11의 예상 결과를 회원이 아는 말로 | 확정안 그대로(2026-12-17) | 제목 “{센터 이름} 연결을 끊을까요?” · 목록 “취소 마감 전인 예약 {n}건과 대기 {n}건이 취소되고 횟수 {n}회가 복구돼요”(+ 그 일정) / “취소 마감이 지난 예약 {n}건은 그대로 남아요. 수업에 오지 않으면 결석으로 기록돼요”(+ 그 일정) / “취소 가능 횟수는 줄지 않아요” / “예정되거나 진행 중인 홀딩과 수강권 기간은 그대로 흘러요. 환불은 센터에 문의해 주세요” · 영향이 없으면 “취소되거나 남는 예약·대기가 없어요.” · 버튼 “돌아가기”·“연결 끊기”(위험) | ② 묶음 제목 꼴 “취소돼요 · 예약 2건, 대기 1건(횟수 2회 복구)” / “그대로 남아요 · 예약 1건(오지 않으면 결석)” / ⓘ 기간·홀딩·환불 한 줄 ③ 건수만 한 문장(일정 목록 없음) | 원문 예시(02-requirements.md 688줄)와 가장 가깝고 screen-flows.md 224줄·07-api-specification.md 182줄이 요구하는 일정·건수·복구 횟수·결석·기간과 홀딩 지속을 모두 담는다. ③은 일정 목록이 없어 224줄을 채우지 못한다 | `8#dc-dialog` `8#dc-none-dialog` `8#dc-busy` `8#dc-last-dialog` |
| <a id="k16"></a>K16 | 탈퇴 상세 안내: 02-requirements.md 740줄이 반드시 알리라고 한 두 가지를 포함한 글과 버튼 | 확정안 그대로(2026-12-17) | 제목 “서비스 탈퇴” · 항목 “모든 폰에서 로그인이 끝나요.” / “알림 내역과 앱 설정, 승인 대기 중인 센터 신청이 지워져요.” / “취소 마감 전인 예약과 대기는 취소되고 횟수가 복구돼요.” / “취소 마감이 지난 예약은 남아요. 수업에 오지 않으면 결석으로 기록돼요.” / “남은 수강권은 센터에 보관되지만 탈퇴한 동안에는 쓸 수 없어요. 기간과 홀딩은 그대로 흘러요.” / “환불은 센터에 문의해 주세요.” / “센터에는 회원 기록과 이용 기록이 남아요.” / “다시 가입해도 예전 기록은 센터가 확인한 뒤에 이어져요.” · 버튼 “계속 이용하기”(주)·“탈퇴”(보조) | ② 세 줄 요약 + “자세히 보기”로 나머지 펼침 ③ 확정안 + 맨 아래 확인 체크 “위 내용을 확인했어요”(체크해야 탈퇴 활성) | 02 4.11 표를 빠짐없이 옮기고 보관 기간을 약속하지 않는다(screen-flows.md 233줄). ②는 접힌 내용을 놓칠 수 있고 ③은 문서에 없는 단계를 더한다. 다음에 비밀번호 확인이 있어 실수로 바로 끝나지 않는다. 위험 버튼은 확인창에만 쓴다(design-system.md 7절) | `9#wd-detail` |
| <a id="k17"></a>K17 | 번호 변경: 쓸 수 없는 새 번호(다른 완료 계정, 가입을 끝내지 않은 계정) | 확정안 그대로(2026-12-17) | 완료 계정: 입력 오류 “이미 가입된 번호예요. 다른 번호를 입력해 주세요” · 미완료 점유: ⚠ “지금은 이 번호로 바꿀 수 없어요” / “잠시 뒤에 다시 시도해 주세요.”(원문 02-requirements.md 286줄) | ② 완료 계정 “다른 계정이 쓰는 번호예요” · 미완료 점유는 입력 오류 “잠시 뒤에 다시 시도해 주세요”(원문 글만) | 앞 문장은 가입 화면 원문(screen-flows.md 94줄)과 같아 같은 말로 읽히고, 미완료 점유는 무슨 일과 할 일을 나눈다(1.5). 가입 여부를 숨기지 않는 방침(01-tech-stack.md 366·501줄)이라 “이미 가입된”을 써도 된다 | `7#phone-new-registered` `7#phone-new-incomplete` |
| <a id="k18"></a>K18 | 비밀번호 다시 확인(번호 변경·탈퇴): 틀렸을 때와 탈퇴 재인증 5분 경과 | 확정안 그대로(2026-12-17) | 틀림: 입력 오류 “비밀번호가 맞지 않아요. 다시 입력해 주세요” · 5분 경과: ⚠ “비밀번호를 확인한 지 5분이 지났어요” / “탈퇴하려면 비밀번호를 다시 입력해 주세요.” | ② 틀림은 로그인과 같은 통합 글(K02) “휴대폰 번호 또는 비밀번호가 맞지 않아요” · 5분 경과 “다시 확인이 필요해요” / 같은 설명 | 번호를 입력받지 않는 화면이라 비밀번호라고 밝혀도 계정 존재를 드러내지 않는다(통합 오류 규칙 screen-flows.md 93줄은 로그인 화면용). 5분 경과는 K07 재인증과 같은 꼴(제목 무슨 일, 설명 할 일). 5분은 01-tech-stack.md 465줄 | `7#phone-pw-wrong` `9#wd-pw-wrong` `9#wd-reauth` |
| <a id="k19"></a>K19 | 홀딩 신청 요약과 확인창 | 확정안 그대로(2026-12-17) | 요약 상자 “홀딩하면” · “홀딩 횟수 2회 → 1회” / “홀딩 일수 10일 → 5일” / “종료일 3월 31일 → 4월 5일” / “홀딩 기간에는 이 수강권으로 예약할 수 없어요.” · 확인창 제목 “{수강권 이름}을 홀딩할까요?”(예: 그룹 10회권을 홀딩할까요?) · 목록 기간 “1월 25일 (월) ~ 1월 29일 (금)” + 요약의 세 줄 · 오늘 시작이면 맨 앞에 ⚠ “오늘 시작하는 홀딩은 취소할 수 없어요. 지금 끝내도 홀딩 횟수는 돌아오지 않아요” · 버튼 “돌아가기”·“홀딩 신청” | ② 확인창 제목 “12월 10일부터 5일 홀딩할까요?”, 목록은 확정안과 같음 | 예약 확인창 “기초 요가를 예약할까요?”(design-system.md 7절)와 같은 꼴이고, 되돌리기 어려운 오늘 시작(02-requirements.md 623·627줄)을 미리 알린다 | `10#hold-ready` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-busy` |
| <a id="k20"></a>K20 | 홀딩 지금 끝내기 확인창(21): 돌려받는 것과 못 돌려받는 것 | 확정안 그대로(2026-12-17) | 제목 “홀딩을 오늘 끝낼까요?” · 목록 “오늘(1월 10일)까지 쉰 것으로 계산해요” / “쓰지 않은 2일은 돌려받고, 홀딩 횟수 1회는 돌아오지 않아요” / “종료일 4월 5일 → 4월 3일” / “내일부터 예약할 수 있어요” · 버튼 “돌아가기”·“지금 끝내기”(위험, 원문 02-requirements.md 310줄) | ② 제목 “지금 끝낼까요?”, 목록은 확정안과 같음 | 무엇을 끝내는지 제목에 밝히고 02-requirements.md 626·627·632줄과 07-api-specification.md 240줄(내일부터 이용)을 그대로 옮긴다 | `10#hold-end-dialog` `10#hold-end-busy` |
| <a id="k21"></a>K21 | 예정된 홀딩 취소 확인창(20) | 확정안 그대로(2026-12-17) | 제목 “예정된 홀딩을 취소할까요?” · 목록 “홀딩 횟수 1회와 5일이 돌아와요” / “종료일 4월 5일 → 3월 31일” · 버튼 “돌아가기”·“홀딩 취소”(위험) | ② 제목 “홀딩을 취소할까요?”, 목록은 확정안과 같음 | 지금 끝내기(K20)와 헷갈리지 않게 “예정된”을 밝힌다(02-requirements.md 623줄 시작 전만 취소) | `10#hold-cancel-dialog` `10#hold-cancel-busy` |
| <a id="k22"></a>K22 | 홀딩 충돌(HOLD_CONFLICT) 안내: 서버가 막은 이유별 | 확정안 그대로(2026-12-17) | 신청 기간 예약·대기: ⚠ “이 기간에 예약한 수업이 있어요” / “아래 수업을 먼저 취소한 뒤 다시 신청해 주세요.” + 겹치는 일정 목록 · 오늘 이미 시작한 수업: ⚠ “오늘부터는 홀딩할 수 없어요” / “오늘 시작한 수업이 있어요. 내일부터 신청해 주세요.” · 오늘 끝낸 홀딩: ⚠ “오늘은 새 홀딩을 신청할 수 없어요” / “오늘 끝낸 홀딩이 있어요. 내일 다시 신청해 주세요.” · 20·21 단축 충돌: ⚠ “줄어드는 기간에 예약한 수업이 있어요” / “아래 수업을 먼저 취소해 주세요.” · 단축 기간을 모를 때(숨은 권): “줄어드는 기간의 예약이나 대기를 먼저 취소해 주세요.”(07-api-specification.md 244줄 글) | ② 모든 경우 한 글 ⚠ “홀딩을 신청할 수 없어요” / “이 기간의 예약이나 대기를 먼저 취소해 주세요.” | 회원이 할 일이 경우마다 달라(취소 또는 내일) 이유를 나눈다. ②는 오늘 끝낸 홀딩처럼 취소할 것이 없는 경우에도 취소하라고 읽힌다. 근거 07-api-specification.md 240·242·244줄, 02-requirements.md 622·628줄 | `10#hold-conflict` `10#hold-conflict-today` `10#hold-end-conflict` `10#hold-today-blocked` |
| <a id="k23"></a>K23 | 공지 접근 불가(27): 존재 여부를 밝히지 않는 글 | 확정안 그대로(2026-12-17) | ⚠ “이 공지를 볼 수 없어요” / “공지 목록을 새로 불러왔어요.” | ② “이 공지를 더 볼 수 없어요” / 같은 설명(F4-19와 같은 꼴) | 알림에서 처음 여는 경우에도 맞는다. ②의 “더”는 전에 본 적이 있다는 뜻이 들어간다. 근거 screen-flows.md 325줄 | `11#notice-denied` |
| <a id="k24"></a>K24 | 폰 알림 꺼짐 안내(결정 D07 ①) | 확정안 그대로(2026-12-17) | 거부: ⓘ “이 폰에서는 알림이 꺼져 있어요” / “폰 설정에서 알림을 허용하면 받을 수 있어요.” · 버튼 “폰 설정 열기” · 아직 묻지 않음: ⓘ “이 폰에서 알림을 아직 허용하지 않았어요” / “허용하면 등록 결과와 예약 소식을 바로 알려 드려요.” · 버튼 “알림 허용” | ② 두 경우 한 글 ⓘ “폰 설정에서 알림이 꺼져 있어요”(02-requirements.md 289줄의 꼴) · 버튼 “폰 설정 열기” | 할 일이 다른 두 상태(설정 앱으로 가기, 지금 허용)를 나눈다. 계정 스위치(모든 폰 공통)와 섞이지 않게 “이 폰에서는”을 밝힌다 | `7#noti-os-denied` `7#noti-os-undetermined` |
| <a id="k25"></a>K25 | 탈퇴 처리 중·결과 불명·완료 | 확정안 그대로(2026-12-17) | 처리 중: 진행 “탈퇴를 처리하는 중” · 결과 불명: ⚠ “탈퇴가 처리됐는지 아직 알 수 없어요” / “다시 탈퇴하지 말고 잠시 뒤에 다시 확인해 주세요.” · 버튼 “다시 확인”, 다시 확인도 실패하면 설명 끝에 “계속되면 운영팀에 문의해 주세요.” · 완료(결정 D12 ①): 제목 “탈퇴가 완료됐어요” / “모든 폰에서 로그인이 끝났어요.” · 버튼 “확인” → 로그인 화면 | ② 결과 불명 “탈퇴 결과를 확인하지 못했어요” / “잠시 뒤에 다시 시도해 주세요. 계속되면 운영팀에 문의해 주세요.”(02-requirements.md 829줄 꼴) | K06(신청 결과 불명)과 같은 꼴로 성공·실패를 단정하지 않고 다시 탈퇴를 누르지 않게 한다(07-api-specification.md 203줄. 응답이 끊기면 앱이 같은 요청을 다시 보내고, 세션 무효이면서 그 번호가 미가입일 때만 완료로 본다. 이 판정은 07의 제안안이다). ②의 “다시 시도”는 탈퇴를 다시 누르라는 뜻으로 읽힐 수 있다 | `9#wd-processing` `9#wd-unknown` `9#wd-unknown-repeat` `9#wd-done` |

## 4. 거절 알림 가상 정보(흐름 시안용)

[검토 기록 5절](flows/README.md#5-결정-결과) #3에서 범위 밖으로 둔 흐름 4 `none-rejected`의 종 이동을 살리려고 만든 시험 자료다. [startup-api-matrix.md](startup-api-matrix.md) 118줄(09 → requests rejected, global_unread true)의 짝이며, 같은 문서 120줄 승인 알림과 같은 꼴로 썼다. 대조표는 이 작업에서 고치지 않았다. 알림 제목·본문은 서버가 알림을 만들 때 저장하는 글이다(05 `core.notify`의 title·body).

```json
[
  {"rpc":"list_notifications","input":{"center_id":null},"response":{"ok":true,"data":[{"notification_id":"00000000-0000-4000-8000-000000000056","center_id":"00000000-0000-4000-8000-000000000010","kind":"registration","title":"등록 거절","body":"가상센터 등록이 거절됐어요.","registration_result":"rejected","class_id":null,"class_date":null,"pass_id":null,"announcement_id":null,"created_at":"2027-01-10T01:00:00Z","read_at":null}],"error":null}}
]
```

| 시안 상태 | 09 | 28 거절 알림 | 종 점 | 종·닫기 |
|---|---|---|---|---|
| `4#none-rejected` | requests=[J,rejected], global_unread=true | read_at null | 있음 | 종 → `6#inbox-rejected` |
| `6#inbox-rejected` | 같음 | 읽지 않음 | - | 항목 → 29 `6#inbox-rejected-read-busy` → `6#inbox-rejected-read`(이동 없음), 모두 읽음 → `6#inbox-rejected-all-read`, 닫기 → `4#none-rejected` |
| `6#inbox-rejected-read`·`6#inbox-rejected-all-read` | global_unread=false | 읽음 | - | 닫기 → `4#none-rejected-read` |
| `4#none-rejected-read` | requests=[J,rejected], global_unread=false | 읽음 | 없음 | 종 → `6#inbox-rejected-read` |

종 점과 이동은 결정 #3(종 점 = 선택 센터 미읽음 또는 전역 미읽음, 센터 없음 종 이동은 점과 맞춤)을 따른다.

## 5. 원문에 있어 옮기지 않은 글

시안에서 임시 문구(점선 밑줄)였으나 원문 문서에 UI 글로 이미 있어 이 문서에 옮기지 않고 밑줄만 뗀 글이다. 원문 문서가 이 글의 원문이다. 마지막 줄은 임시 문구를 거치지 않고 처음부터 원문의 확정 문구를 쓴 글이라 쓰인 자리도 적는다.

| 글 | 원문 위치 |
|---|---|
| 필수 | design-system.md 7절 동의 체크 행·상태 칩 “필수” |
| 원문 보기 | design-system.md 7절 동의 체크 행 “원문이 있는 동의는 … 원문 보기” |
| 인증번호 받기 | 02-requirements.md 3.1 "인증번호 받기"를 눌렀을 때 |
| 만 14세 미만은 가입할 수 없어요 | 02-requirements.md 3.1 **만 14세 미만은 가입할 수 없어요.** |
| 읽지 않음 | design-system.md 7절 목록 행 알림 “읽지 않음” |
| 읽음 | design-system.md 7절 목록 행 알림 “읽음” |
| 센터 선택 | screen-flows.md 186줄 상단 왼쪽 센터 선택, design-system.md 7절 센터 선택 목록 |
| 지금은 새 등록을 받지 않아요 | 02-requirements.md 213줄 새로 신청하거나 다시 신청하려는 회원에게 “지금은 새 등록을 받지 않아요”라고 안내. 쓰인 자리: 버튼 비활성 사유(센터 등록) · `4#detail-closed` `4#detail-rejected-closed` `14#detail-sus` `14#detail-rejected` `14#apply-rejected` `14#detail-left` |

## 6. 남은 사항

- 거절 알림 제목·본문(K13)은 서버가 저장하는 글이다. 2026-12-17 확정됐으니 8단계 서버 알림 생성 글과 맞추고, 대조표에 거절 알림 시험 자료를 넣을지는 따로 정한다(이 작업은 대조표를 고치지 않음).
- K08 번호 변경 재시도에서 인증번호를 새로 받아야 하는지는 10단계 실측으로 정한다.
- TERMS_CHANGED 반복 실패 문구는 재조회 횟수·간격 제한 값(결정 #5 미정)과 함께 정한다.
- 1.7절 원문 글 중 로그아웃 확인창은 K14로 해결했다. 남은 셋(“예정된 수업이 없습니다”·“완료됐어요. 최신 정보를 다시 불러오세요”·“계정이 없으신가요?”)과 “잠시 후”(02-requirements.md 829줄)는 해당 화면(수업예약·공통 완료 뒤 조회 실패·로그인·탈퇴 뒤 재가입) 문구를 정할 때 다룬다. 만료 안내(02-requirements.md 164줄)는 2026-12-17 사용자 결정 A로 K07 확정안에 맞춰 남은 사항이 아니다(1.7절).
- 약관 원문 웹페이지 내용, OS 권한 창 글, 앱 이름(가칭 gym-app)은 이 문서 범위 밖이다.
- 새 공지·새 수강권 알림 제목·본문(7절)은 서버가 저장하는 글이라 8단계 서버 알림 글과 맞춘다. F10-55·F10-59·F10-60(K22 중 숨긴 권 단축·오늘 시작한 수업)은 2026-12-17 검증 의견으로 흐름 10 `hold-end-conflict-hidden`·`hold-started-today`에 그렸다(둘 다 별도 가정).

## 7. 흐름 7~12 가상 정보(흐름 시안용)

범위 밖이던 P0 11행의 흐름 시안(흐름 7~12, [검토 기록 8절](flows/README.md#8-범위-밖이던-p0-11행흐름-712))이 쓰는 시험 자료다. 07 응답 꼴을 따르되 대조표(startup-api-matrix.md)에 없는 새 값이라 이 문서에 둔다. 서버 시각은 2027-01-10(일) 17:00(한국), 09의 today는 "2027-01-10"(startup-api-matrix.md 95줄과 같은 날)이다. 이름·날짜·횟수는 화면 문구가 아니라 시안의 가상 값이며, 아래 표의 표시 꼴은 1.4절 규칙으로 바꾼 모습이다. 알림 제목·본문(새 공지·새 수강권)은 서버가 알림을 만들 때 저장하는 글이라 8단계 서버 알림 글과 맞춘다(4절 거절 알림과 같음).

| 호출 | 가상 응답(앱 표기 요약) | 쓰는 흐름 |
|---|---|---|
| X2 get_profile | name 하늘, birthDate 2000-05-06, gender female, phone 821000000001(→ 010-0000-0001), loginMethod phone, pushEnabled true, items 12종 모두 true(Kind 표 순서) | 7·12 |
| 09 list_my_centers | active=[가상센터(시험로 1·문의 예시·09:00~18:00, hasUnread true), 한빛센터(주소 예시·문의 예시·09:00~22:00, hasUnread false)], requests=[새봄센터 pending, 푸른센터 rejected], globalUnread false, today 2027-01-10. 07 승인 선착 가정(`8#req-cancel-changed`): 07 → STATE_CHANGED 뒤 active에 새봄센터(주소 예시·문의 예시·06:00~22:00)가 더해지고 requests=[푸른센터 rejected]. 08 선행 삭제 가정(`8#rej-delete-changed`): 08 → STATE_CHANGED 뒤 requests=[새봄센터 pending] | 8·10~12 |
| 11 preview_disconnect(가상센터) | cancel=[1월 12일 기초 요가, 1월 19일 기초 요가], endWait=[1월 14일 필라테스], keep=[1월 10일 저녁 요가], cancelCount 2, waitCount 1, keepCount 1, refundUses 2. 한빛센터는 모두 빈 값·0 | 8 |
| 17 list_passes(가상센터) | passes=[P1 그룹 10회권 count 2027-01-01~2027-03-31 totalUses 10·remainingUses 4·cancelLimit 3·cancelsLeft 2·holdDaysLimit 10·holdDaysLeft 10·holdCountLimit 2·holdsLeft 2·holds []·status active, P2 1개월 자유권 unlimited 2027-01-01~2027-01-31 횟수·취소 null·홀딩 한도 0·0·history []], manageableHolds=[]. 숨긴 권 가정(`10#hold-end-conflict-hidden`): 카드가 숨겨진 P3의 진행 중 홀딩(2027-01-08~2027-01-12)이 manageableHolds에만 있고 P3의 이름·종료일은 없다, 21 → HOLD_CONFLICT | 10 |
| 18 get_pass_history(P1) | debit 7건·refund 1건(1월 8일 기초 요가를 1월 6일에 취소), entry_no 역순. 각 건은 수업 제목·시작 시각 | 10 |
| 19 create_hold(P1) | 2027-01-25~2027-01-29 → H, 17 → endsOn 2027-04-05·holdDaysLeft 5·holdsLeft 1·holds [scheduled]. 2027-01-18~2027-01-22는 HOLD_CONFLICT(1월 19일 기초 요가 확정). 2027-01-10~2027-01-14는 HOLD_CONFLICT(16(2027-01-10~2027-01-15) → 같은 P1의 1월 10일 저녁 요가·1월 12일 기초 요가 확정, 1월 14일 필라테스 대기). 오늘 시작한 수업 가정(`10#hold-started-today`): 서버 시각 19:30, 2027-01-10~2027-01-11 → HOLD_CONFLICT(1월 10일 저녁 요가 19:00 시작). 회수 가정(`10#hold-revoked`·`10#hold-manage-revoked`): 19~21 → PASS_REVOKED | 10 |
| 21 end_hold(별도 가정) | 2027-01-08~2027-01-12 진행 중 홀딩을 1월 10일에 끝냄 → 3일 사용·2일 반환, endsOn 2027-04-05 → 2027-04-03 | 10 |
| 26 list_announcements(가상센터) | G1 “1월 휴무 안내” isPinned true 2027-01-02, G2 “필라테스 수업 시간 변경” 2027-01-08, G3 “주차 안내” 2026-12-20 | 11 |
| 27 get_announcement(G1) | body “1월 1일부터 1월 3일까지 쉬어요. 1월 4일부터 정상 운영해요.” | 11 |
| 28 list_notifications(가상센터) | announcement(G1) title “새 공지” body “1월 휴무 안내” 2027-01-02T00:00:00Z, pass_issued(P2) title “새 수강권” body “1개월 자유권이 등록됐어요.” 2027-01-01T01:00:00Z, 둘 다 read_at null | 11 |
| 16 list_my_bookings(가상센터) | upcoming(2027-01-10~9999-12-31): B0 1월 10일 19:00 저녁 요가 confirmed, B1 1월 12일 19:00 기초 요가 confirmed, B2 1월 14일 19:00 필라테스 waiting, B3 1월 19일 19:00 기초 요가 confirmed. past(2027-01-01~2027-01-11): 1월 5일 기초 요가 present, 1월 7일 필라테스 absent, 1월 9일 10:00 기초 요가 null. 2026년 12월: 12월 29일 기초 요가 present, 11월: [] | 12 |
| 14 get_class_options | B1: Mine confirmed, choices [], usedPassName 그룹 10회권, cancelClosed false, cancelBlock null(17로 남은 4회·취소 가능 2회). B0: cancelClosed true, cancelBlock CANCEL_CLOSED. B2: Mine waiting rank 1, waitingPass {count, remainingUses 4, afterBooking 3, cancelsLeft 2}. 강사·인원·설명은 대표 화면 D의 가상 수업(screen-flows.md 334줄)을 날짜만 바꿔 씀(저녁 요가 “하루를 마치며 몸을 풀어요”, 필라테스 이수민 강사 “코어 근육을 기르는 기구 없는 수업이에요”는 새 가상 값) | 12 |

화면에 보이는 가상 값(이름·날짜·횟수·인원 등)과 쓰인 상태는 아래와 같다. 문구 대조에서 이 표의 값은 문구가 아니라 가상 값으로 본다.

| 표시 값 | 쓰인 상태 |
|---|---|
| 2000년 5월 6일 | `7#account` `7#phone-done` `7#profile-done` |
| 1월 10일 (일) 19:00 저녁 요가 | `8#dc-busy` `8#dc-dialog` `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 12일 (화) 19:00 기초 요가 | `8#dc-busy` `8#dc-dialog` `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 14일 (목) 19:00 필라테스 · 대기 | `8#dc-busy` `8#dc-dialog` |
| 1월 19일 (화) 19:00 기초 요가 | `8#dc-busy` `8#dc-dialog` `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 새봄센터 | `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-busy` 외 16곳 |
| 푸른센터 | `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-busy` 외 15곳 |
| 한빛센터 | `8#dc-busy` `8#dc-checking` `8#dc-dialog` `8#dc-done` `8#dc-gone` `8#dc-last-busy` 외 15곳 |
| 10일 | `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` 외 19곳 |
| 10일 → 5일 | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` |
| 1월 29일 (금) | `10#hold-busy` `10#hold-cal-end` `10#hold-cal-start` `10#hold-dialog` `10#hold-limit` `10#hold-ready` 외 1곳 |
| 2회 | `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-conflict-today` 외 27곳 |
| 2회 → 1회 | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` |
| 그룹 10회권 | `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-cancel-busy` `10#hold-cancel-dialog` 외 44곳 |
| 1월 10일 (일), 오늘, 고를 수 없음 | `10#hold-cal-end` `10#hold-cal-end18` |
| 1월 26일 (화) | `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` |
| 1월 27일 (수) | `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` |
| 1월 28일 (목) | `10#hold-cal-end` `10#hold-cal-start` |
| 1월 30일 (토) | `10#hold-cal-end` `10#hold-cal-start` |
| 1월 31일 (일) | `10#hold-cal-end` `10#hold-cal-start` |
| 2027년 1월 | `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `12#past` `12#past-error` `12#past-sheet` |
| 1월 19일 (화) | `10#hold-cal-end18` `10#hold-cal-start` |
| 1월 20일 (수) | `10#hold-cal-end18` `10#hold-cal-start` |
| 1월 21일 (목) | `10#hold-cal-end18` `10#hold-cal-start` |
| 1월 22일 (금) | `10#hold-cal-end18` `10#hold-cal-start` `10#hold-conflict` `10#hold-dialog18` `10#hold-ready18` `12#cancel-b3-busy` 외 2곳 |
| 1월 23일 (토) | `10#hold-cal-end18` `10#hold-cal-start` |
| 1월 24일 (일) | `10#hold-cal-end18` `10#hold-cal-start` |
| 1월 11일 (월) | `10#hold-cal-start` `10#hold-started-today` |
| 1월 12일 (화) | `10#hold-cal-start` |
| 1월 13일 (수) | `10#hold-cal-start` |
| 1월 14일 (목) | `10#hold-cal-start` `10#hold-conflict-today` `10#hold-dialog-today` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` |
| 1월 15일 (금) | `10#hold-cal-start` |
| 1월 16일 (토) | `10#hold-cal-start` |
| 1월 17일 (일) | `10#hold-cal-start` |
| 1월 1일 ~ 4월 5일 | `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-done` `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-dialog` 외 2곳 |
| 1월 25일 (월) ~ 1월 29일 (금) | `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-done` `10#pass-tab-hold` |
| 4월 5일 → 3월 31일 | `10#hold-cancel-busy` `10#hold-cancel-dialog` |
| 4회 | `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-cancel-done` `10#hold-done` `10#hold-end-busy` `10#hold-end-conflict` 외 24곳 |
| 1월 1일 ~ 3월 31일 | `10#hold-cancel-done` `10#hold-end-conflict-hidden` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` `10#pass-tab` |
| 1월 19일 (화) 19:00 | `10#hold-conflict` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` 외 12곳 |
| 기초 요가 | `10#hold-conflict` `10#hold-conflict-today` `10#hold-end-conflict` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#cancel-busy` 외 20곳 |
| 1월 10일 (일) | `10#hold-conflict-today` `10#hold-dialog-today` `10#hold-started-today` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` |
| 1월 10일 (일) 19:00 | `10#hold-conflict-today` `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` 외 12곳 |
| 1월 12일 (화) 19:00 | `10#hold-conflict-today` `12#cancel-busy` `12#cancel-dialog` `12#cancel-limit` `12#my` `12#my-profile-error` 외 11곳 |
| 1월 14일 (목) 19:00 | `10#hold-conflict-today` `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` 외 11곳 |
| 저녁 요가 | `10#hold-conflict-today` `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` 외 12곳 |
| 필라테스 | `10#hold-conflict-today` `12#cancel-busy` `12#cancel-dialog` `12#cancel-done` `12#cancel-limit` `12#my` 외 13곳 |
| +1회 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 10회 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` `10#pass-history-error` |
| 1월 2일 19:55 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 2일 20:00 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 3일 08:10 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 4일 18:20 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 5일 (화) 19:00 기초 요가 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 5일 21:00 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 6일 12:00 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 7일 (목) 19:00 필라테스 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 8일 (금) 19:00 기초 요가 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 8일 09:30 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 9일 (토) 10:00 기초 요가 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 5일 | `10#hold-done` |
| −1회 | `10#hold-done` `10#pass-detail` `10#pass-detail-loading` |
| 1월 8일 (금) ~ 1월 12일 (화) | `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-conflict-hidden` `10#hold-end-dialog` `10#pass-tab-ongoing` |
| 4월 5일 → 4월 3일 | `10#hold-end-busy` `10#hold-end-dialog` |
| 4월 4일 (일) 10:00 | `10#hold-end-conflict` |
| 1월 1일 ~ 4월 3일 | `10#hold-end-done` `10#hold-state-changed` |
| 0회 | `10#hold-limit` `12#cancel-limit` |
| 7일 | `10#hold-today-blocked` |
| 1개월 자유권 | `10#pass-detail-unlimited` `10#pass-tab-2` `10#pass-tab-revoked` |
| 1월 1일 ~ 1월 31일 | `10#pass-detail-unlimited` `10#pass-tab-2` `10#pass-tab-revoked` |
| 1개월 자유권이 등록됐어요. | `11#inbox-notice` `11#inbox-notice-read` `11#notice-read-busy` `11#pass-read-busy` |
| 1월 1일 10:00 | `11#inbox-notice` `11#inbox-notice-read` `11#notice-read-busy` `11#pass-read-busy` |
| 1월 2일 09:00 | `11#inbox-notice` `11#inbox-notice-read` `11#notice-read-busy` `11#pass-read-busy` |
| 1월 휴무 안내 | `11#inbox-notice` `11#inbox-notice-read` `11#notice-detail` `11#notice-detail-loading` `11#notice-from-inbox` `11#notice-list` 외 2곳 |
| 새 공지 | `11#inbox-notice` `11#inbox-notice-read` `11#notice-read-busy` `11#pass-read-busy` |
| 새 수강권 | `11#inbox-notice` `11#inbox-notice-read` `11#notice-read-busy` `11#pass-read-busy` |
| 1월 2일 | `11#notice-detail` `11#notice-from-inbox` `11#notice-list` |
| 1월 8일 | `11#notice-list` |
| 2026년 12월 20일 | `11#notice-list` |
| 주차 안내 | `11#notice-list` |
| 필라테스 수업 시간 변경 | `11#notice-list` |
| (2회 → 1회) | `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#cancel-busy` `12#cancel-dialog` |
| (4회 → 5회) | `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#cancel-busy` `12#cancel-dialog` |
| 1월 19일 (화) 16:00 | `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b3` |
| 1월 19일 (화) 19:00~20:00 | `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b3` |
| 6/8명 | `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b3` |
| 김하늘 강사 | `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#cancel-busy` `12#cancel-dialog` `12#cancel-limit` `12#past-sheet` 외 5곳 |
| 1월 12일 (화) 16:00 | `12#cancel-busy` `12#cancel-dialog` `12#cancel-limit` `12#sheet-b1` `12#sheet-b1-hold` |
| 1월 12일 (화) 19:00~20:00 | `12#cancel-busy` `12#cancel-dialog` `12#cancel-limit` `12#sheet-b1` `12#sheet-b1-hold` |
| 7/8명 | `12#cancel-busy` `12#cancel-dialog` `12#cancel-limit` `12#past-sheet` `12#sheet-b1` `12#sheet-b1-hold` |
| 1월 5일 (화) 19:00 | `12#past` `12#past-sheet` |
| 1월 7일 (목) 19:00 | `12#past` `12#past-sheet` |
| 1월 9일 (토) 10:00 | `12#past` `12#past-sheet` |
| 12월 29일 (화) 19:00 | `12#past-dec` |
| 2026년 12월 | `12#past-dec` |
| 2026년 11월 | `12#past-nov` |
| 1월 5일 (화) 19:00~20:00 | `12#past-sheet` |
| 1월 10일 (일) 16:00 | `12#sheet-b0` `12#sheet-b0-hold` |
| 1월 10일 (일) 19:00~20:00 | `12#sheet-b0` `12#sheet-b0-hold` |
| 8/8명 | `12#sheet-b0` `12#sheet-b0-hold` `12#wait-promoted` |
| 하루를 마치며 몸을 풀어요 | `12#sheet-b0` `12#sheet-b0-hold` |
| 1월 14일 (목) 16:00 | `12#sheet-b2` `12#sheet-b2-hold` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-promoted` |
| 1월 14일 (목) 19:00~20:00 | `12#sheet-b2` `12#sheet-b2-hold` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-promoted` |
| 3회 | `12#sheet-b2` `12#sheet-b2-hold` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-promoted` |
| 8/8명 · 대기 2 | `12#sheet-b2` `12#sheet-b2-hold` `12#wait-cancel-busy` `12#wait-cancel-dialog` |
| 이수민 강사 | `12#sheet-b2` `12#sheet-b2-hold` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-promoted` |
| 코어 근육을 기르는 기구 없는 수업이에요 | `12#sheet-b2` `12#sheet-b2-hold` `12#wait-cancel-busy` `12#wait-cancel-dialog` `12#wait-promoted` |
