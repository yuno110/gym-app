import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon } from '../components/icon';
import { Text } from '../components/text';
import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import type { PassFace } from './pass-view';

const RING = 112;
const RING_LENGTH = 2 * Math.PI * 44;

/** 수강권 한 장. 누르면 상세로 가는 버튼은 상세 화면을 만드는 11단계에서 붙인다. */
export function PassCard({ label, left, count, period }: PassFace) {
  const { colors } = useTheme();
  const spoken = [label, count ? `${left} 남았어요, 전체 ${count.total}` : left, period];
  return (
    <View
      accessible
      accessibilityLabel={spoken.join(', ')}
      style={[styles.card, { backgroundColor: colors.hero }]}
    >
      <View style={[styles.circle, styles.topCircle, { backgroundColor: colors.heroDeco }]} />
      <View style={[styles.circle, styles.bottomCircle, { backgroundColor: colors.heroDeco }]} />
      <View style={styles.top}>
        <View style={styles.main}>
          <Text variant="label14" weight={600} color="onHero">
            {label}
          </Text>
          <Text variant="num44" color="onHero" style={styles.left}>
            {left}
          </Text>
          {/* 기간권에도 빈 줄을 남겨 카드를 넘겨도 높이가 같다. */}
          <Text weight={600} color="onHero">
            {count ? '남았어요' : ' '}
          </Text>
        </View>
        {count && <Ring {...count} />}
      </View>
      <View style={styles.period}>
        <Icon name="calendar" size={18} color="onHero" />
        <Text variant="label14" weight={600} color="onHero" style={styles.periodText}>
          {period}
        </Text>
      </View>
    </View>
  );
}

/** 전체에서 남은 만큼을 채운 링(장식) */
function Ring({ total, ratio }: { total: string; ratio: number }) {
  const { colors } = useTheme();
  const circle = { cx: 56, cy: 56, r: 44, stroke: colors.onHero, strokeWidth: 11 };
  return (
    <View style={styles.ring}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 112 112" fill="none">
        <Circle {...circle} opacity={0.22} />
        {ratio > 0 && (
          <Circle
            {...circle}
            strokeLinecap="round"
            strokeDasharray={[ratio * RING_LENGTH, RING_LENGTH]}
            transform="rotate(-90 56 56)"
          />
        )}
      </Svg>
      <Text variant="small13" color="onHero">
        전체
      </Text>
      <Text variant="heading19" weight={800} color="onHero">
        {total}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, padding: space.s24, borderRadius: radius.r28, overflow: 'hidden' },
  circle: { position: 'absolute', borderRadius: radius.full },
  topCircle: { top: -100, right: -88, width: 236, height: 236 },
  bottomCircle: { top: 122, right: 22, width: 148, height: 148 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: RING },
  main: { flex: 1 },
  left: { marginTop: space.s10, letterSpacing: -0.88 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  period: { flexDirection: 'row', alignItems: 'center', gap: space.s8, marginTop: space.s20 },
  periodText: { flex: 1 },
});
