import { StyleSheet, View } from 'react-native';

import type { CalendarDays } from '../../../contracts/generated/member';
import { Icon } from '../components/icon';
import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { dateLabel, monthLabel, monthOf, WEEKDAYS } from '../dates/calendar';
import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { getPeriod, MARKS, movePeriod, type CalendarUnit } from './class-view';

type Props = {
  unit: CalendarUnit;
  /** 보고 있는 주나 달에 든 날 */
  shown: string;
  selected: string;
  /** 09로 받은 한국의 오늘 */
  today: string;
  /** 15로 받은 표시. 아직 없으면 날짜만 그린다. */
  days: CalendarDays;
  onSelect: (date: string) => void;
  onMove: (date: string) => void;
  onChangeUnit: (unit: CalendarUnit) => void;
};

const units: { unit: CalendarUnit; label: string }[] = [
  { unit: 'week', label: '주' },
  { unit: 'month', label: '월' },
];

/** 수업예약 탭의 주·월 달력. 날짜를 고르는 일과 주·달을 넘기는 일은 따로다. */
export function ClassCalendar({
  unit,
  shown,
  selected,
  today,
  days,
  onSelect,
  onMove,
  onChangeUnit,
}: Props) {
  const { colors } = useTheme();
  const { weeks } = getPeriod(unit, shown);
  const month = monthOf(shown);
  // 1월. 올해가 아니면 2027년 1월
  const title = monthLabel(month).split(' ');
  if (month.slice(0, 4) === today.slice(0, 4)) title.shift();
  const unitName = unit === 'week' ? '주' : '달';

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.head}>
        {/* 글자가 커서 한 줄에 못 들어가면 연도와 달 사이에서 줄을 바꾼다. */}
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={title.join(' ')}
          accessibilityLiveRegion="polite"
          style={styles.title}
        >
          {title.map((part) => (
            <Text key={part} variant="heading19" weight={800}>
              {part}
            </Text>
          ))}
        </View>
        <ArrowButton
          icon="back"
          label={`이전 ${unitName}`}
          onPress={() => onMove(movePeriod(unit, shown, -1))}
        />
        <ArrowButton
          icon="right"
          label={`다음 ${unitName}`}
          onPress={() => onMove(movePeriod(unit, shown, 1))}
        />
        <View
          accessibilityLabel="달력 보기"
          style={[styles.units, { backgroundColor: colors.fill }]}
        >
          {units.map((option) => {
            const on = option.unit === unit;
            return (
              <Touchable
                key={option.unit}
                accessibilityLabel={option.label}
                accessibilityState={{ selected: on }}
                onPress={() => onChangeUnit(option.unit)}
                style={styles.unit}
              >
                {/* 안드로이드는 바탕이 없는 상자를 없앴다가 되살릴 때 둥근 모서리를 잃어서 늘 남겨 둔다. */}
                <View
                  collapsable={false}
                  style={[styles.unitFace, on && { backgroundColor: colors.surface }]}
                >
                  <Text variant="label14" weight={on ? 700 : 400} color={on ? 'text' : 'muted'}>
                    {option.label}
                  </Text>
                </View>
              </Touchable>
            );
          })}
        </View>
      </View>

      <View style={styles.weeks}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.week}
        >
          {WEEKDAYS.map((weekday) => (
            <Text key={weekday} variant="caption12" color="muted" style={styles.weekday}>
              {weekday}
            </Text>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={week.find(Boolean)} style={styles.week}>
            {week.map((date, column) => (
              <View key={date ?? column} style={styles.cell}>
                {date && (
                  <Day
                    date={date}
                    today={today}
                    selected={date === selected}
                    marks={days.find(({ day }) => day === date)?.marks ?? []}
                    onSelect={onSelect}
                  />
                )}
              </View>
            ))}
          </View>
        ))}
      </View>

      <View style={styles.legend}>
        {MARKS.map(({ mark, symbol, label, color }) => (
          <Text key={mark} variant="caption12" color="muted" accessibilityLabel={label}>
            <Text variant="caption12" weight={800} color={color}>
              {symbol}
            </Text>
            {` ${label}`}
          </Text>
        ))}
      </View>
    </View>
  );
}

type ArrowProps = { icon: 'back' | 'right'; label: string; onPress: () => void };

function ArrowButton({ icon, label, onPress }: ArrowProps) {
  return (
    <Touchable
      accessibilityLabel={label}
      onPress={onPress}
      pressedBackground="fill"
      style={styles.arrow}
    >
      <Icon name={icon} size={20} color="muted" />
    </Touchable>
  );
}

type DayProps = {
  date: string;
  today: string;
  selected: boolean;
  marks: CalendarDays[number]['marks'];
  onSelect: (date: string) => void;
};

function Day({ date, today, selected, marks, onSelect }: DayProps) {
  const { colors } = useTheme();
  const isToday = date === today;
  const shownMarks = MARKS.filter(({ mark }) => marks.includes(mark));
  const spoken = [dateLabel(date, today), isToday && '오늘', ...shownMarks.map((m) => m.label)];
  const borderColor = selected ? colors.accentText : isToday ? colors.text : 'transparent';

  return (
    <Touchable
      accessibilityLabel={spoken.filter(Boolean).join(', ')}
      accessibilityState={{ selected }}
      onPress={() => onSelect(date)}
      background={selected ? 'accent' : undefined}
      pressedBackground="accentSoft"
      style={[styles.day, { borderColor }]}
    >
      <Text
        variant="body16"
        weight={selected ? 800 : isToday ? 700 : 500}
        color={selected ? 'onAccent' : date < today ? 'muted' : 'text'}
      >
        {Number(date.slice(8))}
      </Text>
      <View style={styles.marks}>
        {shownMarks.map(({ mark, symbol, color }) => (
          <Text key={mark} variant="caption12" weight={800} color={selected ? 'onAccent' : color}>
            {symbol}
          </Text>
        ))}
      </View>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  // 좌우 여백은 폭 360pt에서도 한 칸이 44pt가 되는 값이다.
  card: {
    paddingTop: space.s12,
    paddingBottom: space.s14,
    paddingHorizontal: space.s10,
    borderRadius: radius.r24,
    gap: space.s10,
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.s10 },
  title: {
    flexShrink: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space.s6,
    marginRight: space.s4,
  },
  arrow: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  units: { flexDirection: 'row', marginLeft: 'auto', borderRadius: radius.full },
  unit: { minWidth: 48, padding: 3, borderRadius: radius.full },
  unitFace: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  weeks: { gap: space.s4 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', marginBottom: space.s6 },
  cell: { flex: 1, alignItems: 'center' },
  day: {
    width: '100%',
    maxWidth: 46,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.r16,
    borderWidth: size.borderControl,
  },
  marks: { flexDirection: 'row', gap: 1, minHeight: 16 },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    rowGap: space.s2,
    columnGap: space.s16,
  },
});
