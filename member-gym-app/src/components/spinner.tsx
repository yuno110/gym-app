import { useEffect } from 'react';
import { Animated, Easing, useAnimatedValue } from 'react-native';

import type { ColorRole } from '../theme/colors';
import { useTheme } from '../theme/theme-provider';
import { useReduceMotion } from './accessibility';

type Props = { size?: number; strokeWidth?: number; color?: ColorRole };

/** 회전 표시. 동작 줄이기 설정이면 돌지 않는 온전한 원이다. 뜻은 옆의 글이 전한다. */
export function Spinner({ size = 18, strokeWidth = 2.5, color = 'accentText' }: Props) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const turn = useAnimatedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, turn]);

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: strokeWidth,
        borderColor: colors[color],
        borderRightColor: reduceMotion ? colors[color] : 'transparent',
        transform: [
          { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
        ],
      }}
    />
  );
}
