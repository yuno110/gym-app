import { useState, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  type HostInstance,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { ColorRole } from '../theme/colors';
import { size } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  background?: ColorRole;
  /** 누르고 있는 동안의 바탕 */
  pressedBackground?: ColorRole;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<HostInstance>;
};

/** 누르는 부품의 바탕. 최소 44pt, 누름 색, 키보드·스위치 초점의 윤곽선을 한 곳에서 준다. */
export function Touchable({ background, pressedBackground, style, ...props }: Props) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => {
        const role = pressed && pressedBackground ? pressedBackground : background;
        return [
          { minWidth: size.touchMin, minHeight: size.touchMin },
          role && { backgroundColor: colors[role] },
          style,
          focused && {
            outlineColor: colors.focus,
            outlineStyle: 'solid',
            outlineWidth: size.focusWidth,
            outlineOffset: size.focusOffset,
          },
        ];
      }}
      {...props}
    />
  );
}
