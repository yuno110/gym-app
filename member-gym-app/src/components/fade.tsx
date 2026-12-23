import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../theme/theme-provider';

type Props = {
  height: number;
  /** 바탕색이 짙은 쪽. 상단 바 아래는 top, 하단 버튼 위는 bottom이다. */
  solid: 'top' | 'bottom';
};

/** 스크롤한 본문이 바탕색으로 흐려지며 사라지는 띠. 웹의 linear-gradient(transparent, var(--bg))와 같다. */
export function Fade({ height, solid }: Props) {
  const { colors } = useTheme();
  return (
    <View pointerEvents="none" style={{ height }}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.bg} stopOpacity={solid === 'top' ? 1 : 0} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={solid === 'top' ? 0 : 1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#fade)" />
      </Svg>
    </View>
  );
}
