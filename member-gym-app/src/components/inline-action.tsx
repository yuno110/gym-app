import { StyleSheet } from 'react-native';

import { radius, space } from '../theme/sizes';
import { Text } from './text';
import { Touchable } from './touchable';

type Props = {
  label: string;
  /** 어느 항목의 동작인지 대상 이름을 붙인 낭독 이름 */
  accessibilityLabel: string;
  onPress: () => void;
  /** 켜고 끄는 버튼이면 지금 켜졌는지 */
  selected?: boolean;
  disabled?: boolean;
};

/** 입력칸이나 동의 행에 붙어 그 항목에만 작용하는 작은 버튼 */
export function InlineAction({ label, accessibilityLabel, onPress, selected, disabled }: Props) {
  return (
    <Touchable
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      background={disabled ? 'disabledBg' : 'accentSoft'}
      pressedBackground="fillPressed"
      style={styles.button}
    >
      <Text variant="label14" weight={700} color={disabled ? 'disabledText' : 'accentText'}>
        {label}
      </Text>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.s14,
    borderRadius: radius.full,
  },
});
