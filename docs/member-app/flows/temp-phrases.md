# 흐름 시안 임시 문구·핵심 문구

[검토 기록](README.md) · [문구 원문 copy.md](../copy.md)

2026-12-17 문구 확정 1차로 시안의 임시 문구 158개(보이는 글 144개, 밑줄로 표시하지 못하는 글 14개)를 정리했다. 137개 보이는 글과 14개 숨은 글은 [copy.md](../copy.md) 2절에 확정안과 근거를 적어 그 문서를 원문으로 삼았고, 원문 문서에 이미 있던 7개는 밑줄만 뗐다([copy.md 5절](../copy.md#5-원문에-있어-옮기지-않은-글)). 확정 전 목록(144개·14개와 결정 반영으로 바뀐 글, 원문과 다르게 쓴 글)은 main `8eda1db`의 이 파일에 있다.

시안의 표시 규칙은 [검토 기록 문구 규칙](README.md#문구-규칙)에 있다. 2026-12-17 사용자가 핵심 문구 13개를 확정해(K05는 대안 ③ 상황별, 나머지는 확정안 그대로) 검토 대기 표시도 뗐다. 지금 남은 표시는 아래와 같다.

| 표시 | 뜻 | 개수 |
|---|---|---|
| 점선 밑줄(`T()`) | 원문(원문 다섯 문서와 copy.md)에 없는 임시 문구 | 0개 |
| 파선 밑줄(`K()`) | copy.md 3절 핵심 문구가 사용자 검토를 기다리는 동안 쓴 표시. 2026-12-17 확정으로 뗐다 | 0개 |

## 핵심 문구(2026-12-17 사용자 확정)

결정·확정안·대안·선택 이유는 [copy.md 3절](../copy.md#3-핵심-문구2026-12-17-사용자-확정)에 있다. 아래는 시안에 보이는 핵심 12개(K08은 시안 없음)의 확정된 글 31개와 쓰인 상태다(모든 상태를 라이트·기본 글자로 렌더링해 대조). 검토를 기다리는 동안에는 이 글들이 파선 밑줄로 보였고 K05는 한 말(글 2개)이었다. 그때 목록(글 29개)은 main `2e2b759`의 이 파일에 있다.

| 번호 | 글 | 쓰인 상태 |
|---|---|---|
| [K01](../copy.md#k01) | 업데이트가 필요해요 | `1#update-block` |
| [K01](../copy.md#k01) | 지금 버전으로는 이용할 수 없어요 | `1#update-block` |
| [K01](../copy.md#k01) | 스토어에서 최신 버전으로 업데이트해 주세요. | `1#update-block` |
| [K02](../copy.md#k02) | 휴대폰 번호 또는 비밀번호가 맞지 않아요 | `1#login-fail` |
| [K02](../copy.md#k02) | 확인한 뒤 다시 입력해 주세요. | `1#login-fail` |
| [K03](../copy.md#k03) | 인터넷에 연결되어 있지 않아요 | `1#login-offline` `4#offline` |
| [K03](../copy.md#k03) | 연결되면 다시 시도해 주세요. | `1#login-offline` `4#offline` |
| [K03](../copy.md#k03) | 연결되면 로그인할 수 있어요 | `1#login-offline` |
| [K03](../copy.md#k03) | 연결되면 취소할 수 있어요 | `4#offline` |
| [K04](../copy.md#k04) | 잠시 로그인할 수 없어요 | `1#login-429` |
| [K04](../copy.md#k04) | 요청이 많아 30초 뒤에 다시 시도할 수 있어요. | `1#login-429` |
| [K04](../copy.md#k04) | 30초 뒤에 로그인할 수 있어요 | `1#login-429` |
| [K05](../copy.md#k05) | 이 폰의 로그인을 정리하는 중 | `1#incomplete` `1#ending-resume` |
| [K05](../copy.md#k05) | 로그인 정리가 끝나면 이동할 수 있어요 | `1#incomplete` |
| [K05](../copy.md#k05) | 진행 중인 인증을 정리하는 중 | `2#already-member` `2#restart` `2#admin-denied` `3#verify-incomplete` `3#lost` |
| [K05](../copy.md#k05) | 인증 정리가 끝나면 이동할 수 있어요 | `2#already-member` `2#restart` `2#admin-denied` `3#verify-incomplete` `3#lost` |
| [K06](../copy.md#k06) | 신청이 처리됐는지 아직 알 수 없어요. 다시 신청하지 말고 결과 확인을 눌러 주세요. | `4#unknown` |
| [K07](../copy.md#k07) | 새 인증번호를 받아 주세요 | `2#otp-expired` `2#reauth` `3#otp-expired` |
| [K07](../copy.md#k07) | 인증한 지 10분이 지났어요 | `2#reauth` |
| [K07](../copy.md#k07) | 가입을 마치려면 새 인증번호를 받아 주세요. | `2#reauth` |
| [K09](../copy.md#k09) | 비밀번호 변경을 확인하지 못했어요 | `3#lost` `3#lost-ready` |
| [K09](../copy.md#k09) | 안전을 위해 진행 중인 인증을 정리한 뒤 비밀번호 찾기를 처음부터 다시 해요. | `3#lost` `3#lost-ready` |
| [K10](../copy.md#k10) | 약관이 바뀌었어요 | `2#terms-mismatch` `2#terms-changed` `4#terms-changed` |
| [K10](../copy.md#k10) | 바뀐 약관을 확인하고 다시 동의해 주세요. | `2#terms-mismatch` `2#terms-changed` `4#terms-changed` |
| [K11](../copy.md#k11) | 가상센터 신청을 취소할까요? | `4#cancel-dialog` |
| [K11](../copy.md#k11) | 취소하면 센터에 보낸 신청이 사라져요. | `4#cancel-dialog` |
| [K12](../copy.md#k12) | 센터가 신청을 승인하거나 거절하면 바로 알려 드려요. 예약 결과와 변경 사항도 알려 드려요. | `6#perm-intro` `6#perm-os` |
| [K12](../copy.md#k12) | 허용하지 않아도 앱을 그대로 쓸 수 있고, 나중에 폰 설정에서 바꿀 수 있어요. | `6#perm-intro` |
| [K12](../copy.md#k12) | 계속 | `6#perm-intro` |
| [K13](../copy.md#k13) | 등록 거절 | `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` |
| [K13](../copy.md#k13) | 가상센터 등록이 거절됐어요. | `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` |

밑줄로 표시하지 못하는 글(낭독 이름·낭독 전용 글·입력칸 안내문) 중 임시 문구와 핵심 문구는 없다.
