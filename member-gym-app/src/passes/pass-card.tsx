import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { HeroCircles } from '../components/hero-circles';
import { Icon } from '../components/icon';
import { Text } from '../components/text';
import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Touchable } from '../components/touchable';
import type { PassFace } from './pass-view';

const RING = 112;
const RING_LENGTH = 2 * Math.PI * 44;

type Props = PassFace & {
  /** 카드 전체가 상세를 여는 버튼이다. 없으면 상세의 머리다. */
  onPress?: () => void;
  /** 상세의 머리에만 더하는 [라벨, 값] 한 줄 */
  more?: [string, string];
};

/** 수강권 한 장 */
export function PassCard({ label, left, count, period, onPress, more }: Props) {
  const { colors } = useTheme();
  const spoken = [label, count ? `${left} 남았어요, 전체 ${count.total}` : left, period];
  if (more) spoken.push(more.join(' '));
  const face = (
    <>
      <HeroCircles />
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
      {more && (
        <View style={styles.more}>
          <View style={[styles.line, { backgroundColor: colors.onHero }]} />
          <Text variant="label14" color="onHero">
            {more[0]}
          </Text>
          <Text variant="heading17" weight={800} color="onHero">
            {more[1]}
          </Text>
        </View>
      )}
    </>
  );
  if (onPress) {
    return (
      <Touchable
        accessibilityLabel={spoken.join(', ')}
        onPress={onPress}
        background="hero"
        pressedBackground="heroPressed"
        style={[styles.card, styles.fill]}
      >
        {face}
      </Touchable>
    );
  }
  return (
    <View
      accessible
      accessibilityLabel={spoken.join(', ')}
      style={[styles.card, { backgroundColor: colors.hero }]}
    >
      {face}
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
  fill: { flex: 1 },
  card: { padding: space.s24, borderRadius: radius.r28, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: RING },
  main: { flex: 1 },
  left: { marginTop: space.s10, letterSpacing: -0.88 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  period: { flexDirection: 'row', alignItems: 'center', gap: space.s8, marginTop: space.s20 },
  periodText: { flex: 1 },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s12,
    marginTop: space.s16,
    paddingTop: space.s14,
  },
  line: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, opacity: 0.22 },
});
