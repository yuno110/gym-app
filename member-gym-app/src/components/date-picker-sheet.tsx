import type { RefObject } from 'react';
import { StyleSheet, useWindowDimensions, View, type HostInstance } from 'react-native';

import type { DateRange } from '../dates/calendar';
import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { BottomSheet } from './bottom-sheet';
import { Calendar } from './calendar';
import { Text } from './text';

type Props = {
  visible: boolean;
  /** 고르는 칸의 이름. 예: 시작일 */
  title: string;
  selected?: string;
  /** 기간의 시작일과 한국의 오늘. Calendar에 그대로 넘긴다. */
  start?: string;
  today?: string;
  range?: DateRange;
  /** 있으면 range 대신 쓰고 연도부터 고른다. */
  yearRange?: Required<DateRange>;
  /** 고를 수 있는 범위를 알리는 글 */
  rangeText?: string;
  onSelect: (date: string) => void;
  onClose: () => void;
  returnFocusRef?: RefObject<HostInstance | null>;
};

/** 달력에서 하루를 고르는 시트. 날을 누르면 값을 넘기고 닫는다. 그냥 닫으면 값은 그대로다. */
export function DatePickerSheet({
  selected,
  start,
  today,
  range,
  yearRange,
  rangeText,
  onSelect,
  ...sheet
}: Props) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  // 폭이 좁은 폰에서도 날짜 칸이 44pt가 되도록 카드의 좌우 여백을 줄인다.
  const daysWidth = 7 * size.touchMin + 6 * space.s2;
  const spare = (width - 2 * space.s16 - daysWidth) / 2;
  const paddingHorizontal = Math.max(0, Math.min(space.s12, spare));

  return (
    <BottomSheet {...sheet}>
      <View style={[styles.card, { backgroundColor: colors.surface, paddingHorizontal }]}>
        <Calendar
          selected={selected}
          start={start}
          today={today}
          range={range}
          yearRange={yearRange}
          onSelect={(date) => {
            onSelect(date);
            sheet.onClose();
          }}
        />
        {rangeText && (
          <Text variant="label14" color="muted" style={styles.rangeText}>
            {rangeText}
          </Text>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: space.s12, borderRadius: radius.r24, gap: space.s6 },
  rangeText: { padding: space.s6 },
});
