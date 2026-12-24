import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import {
  addMonths,
  dateLabel,
  firstMonth,
  isInRange,
  isMonthInRange,
  koreanToday,
  monthLabel,
  monthOf,
  monthsOf,
  sixWeeksOf,
  WEEKDAYS,
  yearsOf,
  type DateRange,
} from '../dates/calendar';
import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { focusForReader } from './accessibility';
import { ChoiceGrid } from './choice-grid';
import { Icon } from './icon';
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
  /** 연도 → 월 → 날짜 순서로 고른다. 먼 날짜를 고르는 생년월일에 쓴다. */
  yearRange?: Required<DateRange>;
  onSelect: (date: string) => void;
};

/**
 * 한 달 달력. 날짜는 모두 한국 날짜의 'YYYY-MM-DD'다.
 * 달과 단계가 바뀌어도 높이가 같다. 연도와 월 목록은 비워 둔 달력 위를 덮는다.
 */
export function Calendar({
  selected,
  start,
  today = koreanToday(),
  yearRange,
  range = yearRange ?? {},
  onSelect,
}: Props) {
  const [month, setMonth] = useState(() => firstMonth(selected ?? start, today, range));
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);
  /** 다시 그리기 전에 또 눌러도 누른 만큼 넘어가게 지금 달에서 센다. */
  const move = (count: number) =>
    setMonth((current) => {
      const moved = addMonths(current, count);
      return isMonthInRange(moved, range) ? moved : current;
    });
  const [step, setStep] = useState<'year' | 'month' | 'day'>(
    yearRange && !selected ? 'year' : 'day',
  );
  /** 아직 고르지 않았으면 비어 있다. */
  const [year, setYear] = useState(selected?.slice(0, 4));

  // 단계가 바뀌면 누른 버튼이 사라지므로 낭독 초점을 새 단계의 첫 자리로 옮긴다.
  const focusRef = useRef<HostInstance>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    const timer = setTimeout(() => focusForReader(focusRef), 100);
    return () => clearTimeout(timer);
  }, [step]);

  const weeks = step === 'day' ? sixWeeksOf(month) : EMPTY_WEEKS;
  const openYears = () => {
    if (step === 'day') setYear(month.slice(0, 4));
    setStep('year');
  };

  return (
    <View style={styles.calendar}>
      <View style={styles.head}>
        <View style={styles.month}>
          {!yearRange && (
            <Text
              variant="heading17"
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
              style={styles.monthText}
            >
              {monthLabel(month)}
            </Text>
          )}
          {yearRange && step !== 'year' && (
            <Touchable
              ref={focusRef}
              accessibilityLiveRegion="polite"
              onPress={openYears}
              background="fill"
              pressedBackground="fillPressed"
              style={styles.yearButton}
            >
              <Text variant="heading17">{step === 'day' ? monthLabel(month) : `${year}년`}</Text>
              <Icon name="down" size={20} />
            </Touchable>
          )}
        </View>
        {step === 'day' && (
          <>
            <IconButton
              icon="back"
              label="이전 달"
              background="fill"
              disabled={!isMonthInRange(previous, range)}
              onPress={() => move(-1)}
            />
            <IconButton
              icon="right"
              label="다음 달"
              background="fill"
              disabled={!isMonthInRange(next, range)}
              onPress={() => move(1)}
            />
          </>
        )}
      </View>
      <View style={styles.body}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.week, step !== 'day' && styles.hidden]}
        >
          {WEEKDAYS.map((weekday) => (
            <Text key={weekday} variant="caption12" color="muted" style={styles.weekday}>
              {weekday}
            </Text>
          ))}
        </View>
        {weeks.map((week, index) => (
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
        {step === 'month' && year && (
          <ChoiceGrid
            options={monthsOf(year).map((value) => ({
              value,
              label: `${Number(value.slice(5))}월`,
              disabled: !isMonthInRange(value, range),
            }))}
            selected={selected && monthOf(selected)}
            onSelect={(value) => {
              setMonth(value);
              setStep('day');
            }}
          />
        )}
      </View>
      {step === 'year' && yearRange && (
        <ChoiceGrid
          focusRef={focusRef}
          options={yearsOf(yearRange).map((value) => ({ value, label: `${value}년` }))}
          selected={year}
          onSelect={(value) => {
            setYear(value);
            setStep('month');
          }}
        />
      )}
    </View>
  );
}

const EMPTY_WEEKS: null[][] = Array(6).fill(Array(7).fill(null));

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
    // 화살표가 없는 단계에서도 머리의 높이가 같다.
    minHeight: size.touchMin + space.s4,
    paddingBottom: space.s4,
  },
  month: { flex: 1, alignItems: 'flex-start' },
  monthText: { paddingLeft: space.s6 },
  yearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s4,
    paddingLeft: space.s14,
    paddingRight: space.s10,
    borderRadius: radius.full,
  },
  body: { gap: space.s2 },
  hidden: { opacity: 0 },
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
