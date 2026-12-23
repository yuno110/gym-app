import { useRef } from 'react';
import { StyleSheet, type HostInstance } from 'react-native';

import { HeroCircles } from '../components/hero-circles';
import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { dateTimeLabel } from '../dates/calendar';
import { radius, space } from '../theme/sizes';
import { getState } from './schedule-view';
import type { ScheduleRow } from './schedule-row';

/** 가장 가까운 일정을 크게 보이는 카드. 카드 전체가 상세를 여는 버튼이다. */
export function NextClass({ item, today, checking, onPress }: Parameters<typeof ScheduleRow>[0]) {
  const button = useRef<HostInstance>(null);
  const when = dateTimeLabel(item.startsAt, today);
  const { label } = getState(item, checking);
  return (
    <Touchable
      ref={button}
      accessibilityLabel={['다음 수업', item.title, when, label].join(', ')}
      onPress={() => onPress(item, button)}
      background="hero"
      pressedBackground="heroPressed"
      style={styles.card}
    >
      <HeroCircles />
      <Text variant="label14" weight={600} color="onHero">
        다음 수업
      </Text>
      <Text variant="title24" weight={800} color="onHero" style={styles.gap}>
        {item.title}
      </Text>
      <Text variant="body16" weight={400} color="onHero" style={styles.gap}>
        {when}
      </Text>
      <Text variant="label14" color="onHero" style={styles.state}>
        {label}
      </Text>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 22,
    paddingHorizontal: space.s24,
    borderRadius: radius.r28,
    overflow: 'hidden',
  },
  gap: { marginTop: space.s4 },
  state: { marginTop: space.s2 },
});
