import { StyleSheet, View } from 'react-native';

import { radius } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';

/** 강조 카드 바탕의 큰 원 둘(장식). 카드는 overflow: 'hidden'이어야 한다. */
export function HeroCircles() {
  const { colors } = useTheme();
  const color = { backgroundColor: colors.heroDeco };
  return (
    <>
      <View style={[styles.circle, styles.top, color]} />
      <View style={[styles.circle, styles.bottom, color]} />
    </>
  );
}

const styles = StyleSheet.create({
  circle: { position: 'absolute', borderRadius: radius.full },
  top: { top: -100, right: -88, width: 236, height: 236 },
  bottom: { top: 122, right: 22, width: 148, height: 148 },
});
