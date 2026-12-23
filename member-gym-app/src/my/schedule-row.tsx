import { useRef, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { stateColors } from '../classes/class-item';
import { Icon } from '../components/icon';
import { StatusChip } from '../components/status-chip';
import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { getSpoken, getState, getWhen, type ScheduleItem } from './schedule-view';

type Props = {
  item: ScheduleItem;
  /** 09로 받은 한국의 오늘 */
  today: string;
  /** 취소의 결과를 아직 모른다. */
  checking?: boolean;
  /** 상세를 연다. button은 닫은 뒤 낭독 초점이 돌아올 곳이다. */
  onPress: (item: ScheduleItem, button: RefObject<HostInstance | null>) => void;
};

/** 날짜 칸이 있는 일정 한 줄. 줄 전체가 버튼 하나다. */
export function ScheduleRow({ item, today, checking, onPress }: Props) {
  const { colors } = useTheme();
  const button = useRef<HostInstance>(null);
  const past = item.period === 'past';
  const { label, look } = getState(item, checking);
  const { month, day, text } = getWhen(item, today);
  const tileColor = past ? 'text' : 'accentText';

  return (
    <Touchable
      ref={button}
      accessibilityLabel={getSpoken(item, today, label)}
      onPress={() => onPress(item, button)}
      background="surface"
      pressedBackground="fill"
      style={styles.row}
    >
      <View style={[styles.tile, { backgroundColor: past ? colors.fill : colors.accentSoft }]}>
        <Text variant="caption12" color={tileColor}>
          {month}
        </Text>
        <Text variant="heading19" weight={800} color={tileColor}>
          {day}
        </Text>
      </View>
      <View style={styles.body}>
        <Text variant="body16" weight={700}>
          {item.title}
        </Text>
        <Text variant="label14" color="muted">
          {text}
        </Text>
      </View>
      {past ? (
        <Text variant="label14" weight={700} color={stateColors[look].text}>
          {label}
        </Text>
      ) : (
        <StatusChip label={label} quiet={look !== 'mine'} />
      )}
      {past && <Icon name="right" size={20} color="muted" />}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s14,
    minHeight: 60,
    padding: space.s14,
    borderRadius: radius.r22,
  },
  tile: {
    minWidth: 50,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: space.s6,
    borderRadius: radius.r16,
  },
  body: { flex: 1 },
});
