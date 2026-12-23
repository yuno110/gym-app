import type { Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';
import { Touchable } from './touchable';

type Props = {
  label: string;
  /** 고른 날. 예: 1월 25일 (월) */
  value?: string;
  placeholder: string;
  disabled?: boolean;
  onPress: () => void;
  ref?: Ref<HostInstance>;
};

/** 직접 쓰지 않고 달력에서만 고르는 날짜 칸. 칸 전체가 달력을 여는 버튼 하나다. */
export function DateField({ label, value, placeholder, disabled = false, onPress, ref }: Props) {
  const { colors } = useTheme();
  const color = disabled ? 'disabledText' : value ? 'text' : 'muted';
  return (
    <View style={styles.field}>
      <Text variant="label14" weight={700} accessible={false}>
        {label}
      </Text>
      <Touchable
        ref={ref}
        accessibilityLabel={`${label}, 달력`}
        accessibilityValue={{ text: value ?? placeholder }}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        background={disabled ? 'disabledBg' : 'surface'}
        pressedBackground="fill"
        style={[styles.box, { borderColor: disabled ? 'transparent' : colors.disabled }]}
      >
        <Text variant="body16" weight={value ? 600 : 400} color={color} style={styles.value}>
          {value ?? placeholder}
        </Text>
        <View
          style={[
            styles.action,
            { backgroundColor: disabled ? colors.disabledBg : colors.accentSoft },
          ]}
        >
          <Text variant="label14" weight={700} color={disabled ? 'disabledText' : 'accentText'}>
            달력
          </Text>
        </View>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s8 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.fieldMin,
    paddingLeft: space.s16,
    paddingRight: space.s6,
    borderWidth: size.borderControl,
    borderRadius: radius.r18,
  },
  value: { flex: 1 },
  action: {
    minHeight: size.touchMin,
    justifyContent: 'center',
    paddingHorizontal: space.s14,
    borderRadius: radius.full,
  },
});
