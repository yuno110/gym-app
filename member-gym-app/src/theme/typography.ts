/** 글자 크기 표(docs/member-app/design-system.md 5절). weight는 따로 주지 않았을 때의 굵기다. */
export const typography = {
  num44: { fontSize: 44, lineHeight: 52, weight: 800 }, // 강조 카드의 남은 횟수
  num30: { fontSize: 30, lineHeight: 34, weight: 800 }, // 시작 화면의 앱 이름
  title26: { fontSize: 26, lineHeight: 35, weight: 800 }, // 바텀시트 제목
  title24: { fontSize: 24, lineHeight: 32, weight: 800 }, // 화면 제목
  heading19: { fontSize: 19, lineHeight: 27, weight: 700 }, // 확인창 제목
  heading18: { fontSize: 18, lineHeight: 25, weight: 800 }, // 바탕 위 묶음 제목
  heading17: { fontSize: 17, lineHeight: 25, weight: 800 }, // 카드 제목, 달력 달 이름
  button17: { fontSize: 17, lineHeight: 24, weight: 800 }, // 화면·시트 하단 버튼
  body16: { fontSize: 16, lineHeight: 23, weight: 700 }, // 목록 이름, 카드·확인창 버튼
  body15: { fontSize: 15, lineHeight: 22, weight: 400 }, // 본문
  label14: { fontSize: 14, lineHeight: 20, weight: 400 }, // 보조 글, 사유, 도움말
  small13: { fontSize: 13, lineHeight: 19, weight: 400 }, // 칩, 내역 시각
  caption12: { fontSize: 12, lineHeight: 16, weight: 400 }, // 하단 탭, 요일
} as const satisfies Record<string, { fontSize: number; lineHeight: number; weight: FontWeight }>;

export type TypographyName = keyof typeof typography;
export type FontWeight = 400 | 500 | 600 | 700 | 800;

/** 휴대폰의 글자 크기 설정은 120%까지만 따른다. */
export const MAX_FONT_SCALE = 1.2;

/**
 * 굵기를 글꼴로 바꾼다. Gothic A1은 굵기마다 파일이 달라 이름으로 고른다.
 * 글꼴을 불러오지 못했으면 시스템 서체의 굵기로 보인다.
 */
export function fontStyle(weight: FontWeight, fontsLoaded: boolean) {
  return fontsLoaded ? { fontFamily: `GothicA1-${weight}` } : { fontWeight: weight };
}
