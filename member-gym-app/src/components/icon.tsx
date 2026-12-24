import Svg, { Circle, Path, Rect } from 'react-native-svg';

import type { ColorRole } from '../theme/colors';
import { size as sizes } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';

type IconShape = {
  strokeWidth: number;
  path?: string;
  circles?: [cx: number, cy: number, r: number][];
  rect?: { x: number; y: number; width: number; height: number; rx: number };
  /** 시안의 transform="translate(0 y)" */
  shiftY?: number;
};

/** 선 아이콘. 모양은 시안(docs/member-app/flows/common-b.js의 ICON)과 같다. warning만 여기서 그렸다. */
const icons = {
  bell: { strokeWidth: 1.7, path: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2.2 2.2 0 0 0 4 0' },
  /** 빈 화면에 크게 보이는 종 */
  bellBig: {
    strokeWidth: 1.6,
    path: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0',
  },
  gear: {
    strokeWidth: 1.7,
    path: 'M4 7h9 M19 7h1 M4 17h1 M11 17h9',
    circles: [
      [16, 7, 2.6],
      [8, 17, 2.6],
    ],
  },
  close: { strokeWidth: 1.8, path: 'M6 6l12 12M18 6L6 18' },
  back: { strokeWidth: 2, path: 'M14 6l-6 6 6 6' },
  down: { strokeWidth: 2, path: 'M7 10l5 5 5-5' },
  moveUp: { strokeWidth: 2, path: 'M6 15l6-6 6 6' },
  moveDown: { strokeWidth: 2, path: 'M6 9l6 6 6-6' },
  right: { strokeWidth: 2, path: 'M10 6l6 6-6 6' },
  building: {
    strokeWidth: 1.6,
    rect: { x: 4, y: 3, width: 16, height: 18, rx: 1 },
    path: 'M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2',
  },
  search: { strokeWidth: 1.6, path: 'M20 20l-3.5-3.5', circles: [[11, 11, 7]] },
  ticket: {
    strokeWidth: 1.6,
    shiftY: 2,
    path: 'M3 8a2 2 0 0 0 0 4v4a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-4a2 2 0 0 0 0-4V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z',
  },
  cloudOff: {
    strokeWidth: 1.6,
    path: 'M2 2l20 20M5.8 8.2A6 6 0 0 0 7 20h10M20.6 17.6A4.5 4.5 0 0 0 17.5 10h-1.3A6 6 0 0 0 9.6 5.3',
  },
  calendar: {
    strokeWidth: 1.6,
    rect: { x: 3, y: 4, width: 18, height: 17, rx: 2 },
    path: 'M3 9h18M8 2v4M16 2v4',
  },
  warning: { strokeWidth: 1.9, path: 'M12 4L2.8 20h18.4z M12 10v4.5 M12 17.2v.1' },
  tabPass: {
    strokeWidth: 1.8,
    path: 'M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z M14 6v2 M14 11v2 M14 16v2',
  },
  tabClass: {
    strokeWidth: 1.8,
    path: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M4 10h16 M8 3v4 M16 3v4',
  },
  tabNotice: { strokeWidth: 1.8, path: 'M4 10v4h4l6 4V6l-6 4z M17.5 9.5a4 4 0 0 1 0 5' },
  tabMy: {
    strokeWidth: 1.8,
    path: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20a7.5 7.5 0 0 1 15 0',
  },
} satisfies Record<string, IconShape>;

export type IconName = keyof typeof icons;

type Props = { name: IconName; size?: number; color?: ColorRole };

/** 장식이라 낭독하지 않는다. 뜻은 옆의 글이나 버튼의 낭독 이름이 전한다. */
export function Icon({ name, size = sizes.icon, color = 'text' }: Props) {
  const { colors } = useTheme();
  const { strokeWidth, path, circles, rect, shiftY = 0 }: IconShape = icons[name];
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 ${-shiftY} 24 24`}
      fill="none"
      stroke={colors[color]}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
    >
      {rect && <Rect {...rect} />}
      {path && <Path d={path} />}
      {circles?.map(([cx, cy, r]) => (
        <Circle key={cx} cx={cx} cy={cy} r={r} />
      ))}
    </Svg>
  );
}
