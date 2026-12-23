/**
 * 역할 색. 값은 docs/member-app/flows/tokens-b.css와 같고 colors.test.ts가 대조한다.
 * 화면과 부품은 색 번호를 적지 않고 useTheme().colors.accent처럼 역할 이름만 쓴다(CSS 변수와 같은 방식).
 */
export type Scheme = 'light' | 'dark';
export type ColorTheme = 'teal' | 'denim' | 'pink';

/** 밝기에 따라서만 바뀌는 역할 */
const common = {
  light: {
    bg: '#F4F5F7', // 화면·시트 바탕
    surface: '#FFFFFF', // 카드·하단 탭·확인창·입력칸
    text: '#16191D', // 본문
    muted: '#5A616B', // 보조 글
    line: '#E2E5E9', // 장식 선
    fill: '#EDEFF2', // 옅은 채움
    fillPressed: '#DFE3E8', // 옅은 채움 누름
    warn: '#C0261C', // 경고 글·위험 버튼
    warnSoft: '#FDEEEC', // 경고 상자 바탕
    onWarn: '#FFFFFF', // 위험 버튼 글자
    warnPressed: '#981C14', // 위험 버튼 누름
    disabled: '#7F8690', // 조작 요소 경계(입력칸·라디오 테두리)
    disabledBg: '#EDEFF2', // 비활성 바탕
    disabledText: '#646B75', // 비활성 글자
    focus: '#0B57D0', // 초점 윤곽선
    success: '#1E7B34', // 출석·완료 기호
    markReserved: '#1F5FBF', // 달력 예약 기호
    raised: '#FFFFFF', // 결과 알림 바탕
    raisedLine: '#D9DDE3', // 결과 알림 테두리
    scrim: 'rgba(15, 18, 20, 0.5)', // 시트·확인창 뒤 가림막
  },
  dark: {
    bg: '#282A36',
    surface: '#343746',
    text: '#F1F1F5',
    muted: '#B4B7C6',
    line: '#4A4E61',
    fill: '#414559',
    fillPressed: '#3B3F52',
    warn: '#FFB8B0',
    warnSoft: '#6A3A3A',
    onWarn: '#451512',
    warnPressed: '#EE9A91',
    disabled: '#8E94AC',
    disabledBg: '#414559',
    disabledText: '#B0B4C6',
    focus: '#A8C7FA',
    success: '#8EDDA0',
    markReserved: '#A8C7FA',
    raised: '#484D64',
    raisedLine: '#6A708C',
    scrim: 'rgba(14, 15, 22, 0.62)',
  },
};

/** 색상 테마에 따라 바뀌는 아홉 역할. 색상을 더할 때는 여기에 한 묶음을 더한다. */
const themes = {
  teal: {
    light: {
      accent: '#2C7D73', // 주 버튼·선택 날짜 채움
      accentPressed: '#226358', // 주 버튼 누름
      accentSoft: '#DDF2EC', // 선택·칩·현재 탭의 옅은 바탕
      onAccent: '#FFFFFF', // accent 위 글자
      accentText: '#257067', // 바탕·표면 위 강조 글자와 뜻을 전하는 선·기호
      hero: '#C4E8DF', // 강조 카드 바탕
      heroPressed: '#AFDACE', // 강조 카드 누름
      heroDeco: '#B3DFD4', // 강조 카드 바탕의 큰 원
      onHero: '#173F3A', // 강조 카드 글자·횟수 링
    },
    dark: {
      accent: '#9ADCCB',
      accentPressed: '#7FC9B6',
      accentSoft: '#354C4E',
      onAccent: '#12332C',
      accentText: '#A9E3D4',
      hero: '#3A5A58',
      heroPressed: '#334F4E',
      heroDeco: '#446664',
      onHero: '#ECF8F5',
    },
  },
  denim: {
    light: {
      accent: '#3F6C8F',
      accentPressed: '#335A78',
      accentSoft: '#E3ECF2',
      onAccent: '#FFFFFF',
      accentText: '#375F7E',
      hero: '#CEDDE8',
      heroPressed: '#C0D2DF',
      heroDeco: '#BDD0DE',
      onHero: '#1D3545',
    },
    dark: {
      accent: '#A5C6DC',
      accentPressed: '#8DB2CB',
      accentSoft: '#3B4858',
      onAccent: '#142938',
      accentText: '#B7D3E5',
      hero: '#435467',
      heroPressed: '#3A4A5B',
      heroDeco: '#506378',
      onHero: '#EFF5F9',
    },
  },
  pink: {
    light: {
      accent: '#B54C78',
      accentPressed: '#963B62',
      accentSoft: '#FBE6EE',
      onAccent: '#FFFFFF',
      accentText: '#A33F69',
      hero: '#F8D3E0',
      heroPressed: '#F0BFD0',
      heroDeco: '#F3C3D4',
      onHero: '#5A2239',
    },
    dark: {
      accent: '#F2A7C3',
      accentPressed: '#E08FAF',
      accentSoft: '#523E50',
      onAccent: '#40152A',
      accentText: '#F7B9D0',
      hero: '#624759',
      heroPressed: '#573F4F',
      heroDeco: '#705266',
      onHero: '#FEF0F5',
    },
  },
} satisfies Record<ColorTheme, Record<Scheme, Record<string, string>>>;

export type Colors = (typeof common)['light'] & (typeof themes)['teal']['light'];
export type ColorRole = keyof Colors;

export function getColors(colorTheme: ColorTheme, scheme: Scheme): Colors {
  return { ...common[scheme], ...themes[colorTheme][scheme] };
}
