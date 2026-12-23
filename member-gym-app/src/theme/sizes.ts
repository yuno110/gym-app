/** 간격·모서리·크기. 단위 pt는 안드로이드의 dp, 웹 시안의 1px과 같다. 값은 tokens-b.css와 같다. */
export const space = {
  s2: 2,
  s4: 4,
  s6: 6,
  s8: 8,
  s10: 10,
  s12: 12,
  s14: 14,
  s16: 16,
  s18: 18,
  s20: 20,
  s24: 24,
  s32: 32,
};

export const radius = {
  r16: 16, // 날짜 칸, 확인창 안 상자
  r18: 18, // 입력칸, 고르는 행
  r20: 20, // 경고·안내 상자
  r22: 22, // 한 줄 목록 카드, 결과 알림
  r24: 24, // 카드, 확인창, 현재 탭
  r28: 28, // 강조 카드, 바텀시트 위 모서리
  r30: 30, // 하단 탭
  full: 999, // 누르는 버튼 전부, 칩
};

/** 버튼·칸·행의 높이는 글자가 커져도 잘리지 않게 height가 아니라 minHeight로 쓴다. */
export const size = {
  touchMin: 44, // 모든 조작 영역의 최소 가로·세로
  buttonHeight: 58, // 화면·시트 하단 버튼
  cardButtonHeight: 50, // 카드 안·확인창 버튼
  fieldMin: 56, // 입력칸, 고르는 행
  barHeight: 52, // 상단 바
  tabHeight: 56, // 하단 탭 한 칸
  icon: 24,
  focusWidth: 3,
  focusOffset: 2,
  borderControl: 1.5, // 보조 버튼, 입력칸, 오늘·선택 날짜 테두리
  borderHairline: 1, // 하단 탭·결과 알림 테두리
};

/** 떠 있는 하단 탭과 결과 알림에만 쓰는 그림자. shadow*는 iOS, elevation은 안드로이드가 쓴다. */
export function floatingShadow(isDark: boolean) {
  return {
    shadowColor: '#0F1214',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: isDark ? 0.32 : 0.12,
    shadowRadius: 12,
    elevation: 8,
  };
}
