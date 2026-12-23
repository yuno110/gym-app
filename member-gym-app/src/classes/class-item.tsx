import { useRef, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { timeRangeLabel } from '../dates/calendar';
import type { ColorRole } from '../theme/colors';
import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { CLASS_STATES, getClassNote, getSeats, type ClassCard, type StateLook } from './class-view';
import { Seats } from './seats';

/** 상태 글의 색. background나 border가 있으면 알약 모양이다. */
export const stateColors: Record<
  StateLook,
  { text: ColorRole; background?: ColorRole; border?: ColorRole }
> = {
  present: { text: 'success' },
  absent: { text: 'warn' },
  unchecked: { text: 'markReserved' },
  closed: { text: 'muted' },
  mine: { text: 'accentText', background: 'accentSoft' },
  waiting: { text: 'text', background: 'fill' },
  open: { text: 'accentText', background: 'surface', border: 'accentText' },
  book: { text: 'onAccent', background: 'accent' },
};

type Props = {
  card: ClassCard;
  /** 09로 받은 한국의 오늘 */
  today: string;
  /** 예약이나 대기의 결과를 아직 모른다. */
  checking: boolean;
  /** 상세를 연다. button은 닫은 뒤 낭독 초점이 돌아올 곳이다. */
  onPress: (card: ClassCard, button: RefObject<HostInstance | null>) => void;
};

/** 수업 카드 한 장. 카드 전체가 버튼 하나이고, 오른쪽 위의 “예약하기”도 상세를 여는 자리다. */
export function ClassItem({ card, today, checking, onPress }: Props) {
  const { colors } = useTheme();
  const button = useRef<HostInstance>(null);
  const { label, look } = checking
    ? ({ label: '확인 중', look: 'closed' } as const)
    : CLASS_STATES[card.action];
  const { text, background, border } = stateColors[look];
  const time = timeRangeLabel(card.startsAt, card.endsAt);
  const note = getClassNote(card, today);
  const spoken = [time, card.title, card.instructorName, label, note, getSeats(card).text];

  return (
    <Touchable
      ref={button}
      accessibilityLabel={spoken.filter(Boolean).join(', ')}
      onPress={() => onPress(card, button)}
      background="surface"
      pressedBackground="fill"
      style={styles.card}
    >
      <View style={styles.top}>
        <View style={styles.main}>
          <Text variant="label14" weight={600} color="muted">
            {time}
          </Text>
          <Text
            variant="heading18"
            weight={700}
            color={look === 'closed' ? 'muted' : 'text'}
            style={styles.name}
          >
            {card.title}
          </Text>
          <Text variant="label14" color="muted">
            {card.instructorName}
          </Text>
          {note && (
            <Text variant="label14" weight={600} style={styles.note}>
              {note}
            </Text>
          )}
        </View>
        <View
          style={[
            styles.state,
            background && [
              styles.pill,
              {
                backgroundColor: colors[background],
                borderColor: border ? colors[border] : 'transparent',
              },
            ],
          ]}
        >
          <Text variant="label14" weight={700} color={text}>
            {label}
          </Text>
        </View>
      </View>
      <Seats card={card} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.s18, borderRadius: radius.r24, gap: space.s14 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s12 },
  main: { flex: 1 },
  name: { marginVertical: 3 },
  note: { marginTop: space.s4 },
  state: { minHeight: size.touchMin, alignItems: 'center', justifyContent: 'center' },
  pill: {
    minWidth: 84,
    paddingHorizontal: space.s14,
    borderWidth: size.borderControl,
    borderRadius: radius.full,
  },
});
