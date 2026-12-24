import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  addMonths,
  dateLabel,
  firstMonth,
  isInRange,
  isMonthInRange,
  koreanToday,
  monthLabel,
  WEEKDAYS,
  weeksOf,
  type DateRange,
} from '../dates/calendar';
import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { IconButton } from './icon-button';
import { Text } from './text';
import { Touchable } from './touchable';

type Props = {
  selected?: string;
  /** 기간의 시작일. 종료일을 고를 때 selected처럼 채워 보인다. */
  start?: string;
  /** 한국의 오늘. 서버의 날짜를 따라야 하는 화면이 준다. */
  today?: string;
  /** 고를 수 있는 범위. 밖의 날은 가운데 줄을 긋고 누를 수 없다. */
  range?: DateRange;
  onSelect: (date: string) => void;
};

/** 한 달 달력. 날짜는 모두 한국 날짜의 'YYYY-MM-DD'다. */
export function Calendar({
  selected,
  start,
  today = koreanToday(),
  range = {},
  onSelect,
}: Props) {
  const [month, setMonth] = useState(() => firstMonth(selected ?? start, today, range));
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);

  return (
    <View style={styles.calendar}>
      <View style={styles.head}>
        <Text
          variant="heading17"
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={styles.month}
        >
          {monthLabel(month)}
        </Text>
        <IconButton
          icon="back"
          label="이전 달"
          background="fill"
          disabled={!isMonthInRange(previous, range)}
          onPress={() => setMonth(previous)}
        />
        <IconButton
          icon="right"
          label="다음 달"
          background="fill"
          disabled={!isMonthInRange(next, range)}
          onPress={() => setMonth(next)}
        />
      </View>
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
      {weeksOf(month).map((week, index) => (
        <View key={`${month}-${index}`} style={styles.week}>
          {week.map((date, column) =>
            date ? (
              <Day
                key={date}
                date={date}
                today={today}
                selected={date === selected || date === start}
                selectable={isInRange(date, range)}
                onSelect={onSelect}
              />
            ) : (
              <View key={column} style={styles.cell} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

type DayProps = {
  date: string;
  today: string;
  selected: boolean;
  selectable: boolean;
  onSelect: (date: string) => void;
};

function Day({ date, today, selected, selectable, onSelect }: DayProps) {
  const { colors } = useTheme();
  const isToday = date === today;
  const label = [dateLabel(date, today), isToday && '오늘', !selectable && '고를 수 없음'];
  const borderColor = selected ? colors.accentText : isToday ? colors.text : 'transparent';

  return (
    <Touchable
      accessibilityLabel={label.filter(Boolean).join(', ')}
      accessibilityState={{ selected, disabled: !selectable }}
      disabled={!selectable}
      onPress={() => onSelect(date)}
      background={selected ? 'accent' : undefined}
      pressedBackground="accentSoft"
      style={[styles.cell, styles.day, { borderColor }]}
    >
      <Text
        variant="body16"
        weight={selectable || selected ? 700 : 400}
        color={selected ? 'onAccent' : selectable ? 'text' : 'disabledText'}
        style={!selectable && !selected && styles.crossedOut}
      >
        {Number(date.slice(8))}
      </Text>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: space.s2 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s4,
    paddingLeft: space.s6,
    paddingBottom: space.s4,
  },
  month: { flex: 1 },
  week: { flexDirection: 'row', gap: space.s2 },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: space.s4 },
  // 폭은 일곱 칸이 나누어 가진다. 44pt를 지키는 일은 달력을 놓는 쪽의 여백이 맡는다.
  cell: { flex: 1, minWidth: 0, minHeight: 46 },
  day: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.r16,
    borderWidth: size.borderControl,
  },
  crossedOut: { textDecorationLine: 'line-through' },
});
