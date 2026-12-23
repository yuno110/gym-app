import { StyleSheet, View } from 'react-native';

import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { CheckMark } from './check-mark';
import { Text } from './text';
import { Touchable } from './touchable';

type Option<T> = {
  value: T;
  label: string;
  /** 이름 앞에 보이는 색 동그라미(장식) */
  swatch?: string;
};

type Props<T> = {
  /** 무엇을 고르는지. 묶음의 낭독 이름이다. */
  label: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  /** 카드 안에 놓으면 입력칸처럼 테두리를 두른다. */
  inCard?: boolean;
  disabled?: boolean;
};

/** 여러 선택지 중 하나를 고르는 라디오 묶음. 둘이면 나란히, 셋부터는 세로로 놓는다. */
export function ChoiceList<T extends string>({
  label,
  options,
  value,
  onChange,
  inCard = false,
  disabled = false,
}: Props<T>) {
  const { colors } = useTheme();
  const sideBySide = options.length === 2;

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.list, sideBySide && styles.sideBySide]}
    >
      {options.map((option) => {
        const checked = option.value === value;
        const borderColor = disabled ? 'transparent' : checked ? colors.accentText : colors.disabled;
        return (
          <Touchable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            background={disabled ? 'disabledBg' : checked ? 'accentSoft' : 'surface'}
            pressedBackground="fill"
            style={[
              styles.row,
              sideBySide && styles.half,
              inCard && { borderWidth: size.borderControl, borderColor },
            ]}
          >
            <CheckMark round checked={checked} disabled={disabled} />
            {option.swatch && <View style={[styles.swatch, { backgroundColor: option.swatch }]} />}
            <Text
              weight={checked ? 700 : 400}
              color={disabled ? 'disabledText' : 'text'}
              style={styles.label}
            >
              {option.label}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s10 },
  sideBySide: { flexDirection: 'row', flexWrap: 'wrap' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    minHeight: size.fieldMin,
    paddingVertical: space.s10,
    paddingHorizontal: space.s16,
    borderRadius: radius.r18,
  },
  half: { flexGrow: 1, flexBasis: 120 },
  label: { flex: 1 },
  swatch: { width: 24, height: 24, borderRadius: 12 },
});
