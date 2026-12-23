import type { ReactNode, Ref } from 'react';
import { Text as RNText, type HostInstance, type TextProps as RNTextProps } from 'react-native';

import type { ColorRole } from '../theme/colors';
import { useTheme } from '../theme/theme-provider';
import {
  fontStyle,
  MAX_FONT_SCALE,
  typography,
  type FontWeight,
  type TypographyName,
} from '../theme/typography';

type Props = Omit<RNTextProps, 'allowFontScaling' | 'maxFontSizeMultiplier'> & {
  children: ReactNode;
  /** 크기 표의 이름 */
  variant?: TypographyName;
  weight?: FontWeight;
  /** 색의 역할 이름 */
  color?: ColorRole;
  ref?: Ref<HostInstance>;
};

/**
 * 앱의 모든 글자. 글꼴, 크기 표, 120% 제한을 여기서만 준다.
 * React Native의 Text를 화면에서 바로 쓰지 않는다.
 */
export function Text({ variant = 'body15', weight, color = 'text', style, ...props }: Props) {
  const { colors, fontsLoaded } = useTheme();
  const { fontSize, lineHeight, weight: defaultWeight } = typography[variant];
  return (
    <RNText
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      lineBreakStrategyIOS="hangul-word"
      style={[
        {
          color: colors[color],
          fontSize,
          lineHeight,
          includeFontPadding: false,
          // Gothic A1의 숫자는 원래 폭이 같다. 시스템 서체로 보일 때를 위해 함께 준다.
          fontVariant: ['tabular-nums'],
        },
        fontStyle(weight ?? defaultWeight, fontsLoaded),
        style,
      ]}
      {...props}
    />
  );
}
