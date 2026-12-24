import type { Ref } from 'react';
import { ScrollView, StyleSheet, View, type HostInstance } from 'react-native';

import { radius, size, space } from '../theme/sizes';
import { Text } from './text';
import { Touchable } from './touchable';

const COLUMNS = 4;
const CELL_HEIGHT = 46;
/** 고른 칸 위로 이만큼의 줄을 남기고 연다. */
const ROWS_ABOVE = 2;

type Props = {
  options: { value: string; label: string; disabled?: boolean }[];
  selected?: string;
  onSelect: (value: string) => void;
  /** 고른 칸. 없으면 첫 칸이다. 낭독 초점을 둘 때 쓴다. */
  focusRef?: Ref<HostInstance>;
};

/** 달력 자리를 덮는 연도·월 목록. 한 줄에 네 칸이고 고른 칸이 보이는 자리에서 연다. */
export function ChoiceGrid({ options, selected, onSelect, focusRef }: Props) {
  const index = Math.max(0, options.findIndex(({ value }) => value === selected));
  const row = Math.max(0, Math.floor(index / COLUMNS) - ROWS_ABOVE);

  return (
    <ScrollView
      style={StyleSheet.absoluteFill}
      contentContainerStyle={styles.grid}
      contentOffset={{ x: 0, y: row * (CELL_HEIGHT + space.s2) }}
      nestedScrollEnabled
    >
      {options.map(({ value, label, disabled = false }, position) => (
        <View key={value} style={styles.cell}>
          <Touchable
            ref={position === index ? focusRef : undefined}
            accessibilityLabel={disabled ? `${label}, 고를 수 없음` : label}
            accessibilityState={{ selected: value === selected, disabled }}
            disabled={disabled}
            onPress={() => onSelect(value)}
            background={value === selected ? 'accent' : undefined}
            pressedBackground="accentSoft"
            style={styles.button}
          >
            <Text
              variant="body16"
              weight={disabled ? 400 : 700}
              color={value === selected ? 'onAccent' : disabled ? 'disabledText' : 'text'}
              style={disabled && styles.crossedOut}
            >
              {label}
            </Text>
          </Touchable>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.s2 },
  cell: { width: `${100 / COLUMNS}%`, paddingHorizontal: space.s2 / 2 },
  button: {
    minHeight: CELL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.r16,
    borderWidth: size.borderControl,
    borderColor: 'transparent',
  },
  crossedOut: { textDecorationLine: 'line-through' },
});
