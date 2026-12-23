import type { Ref } from 'react';
import { StyleSheet, type HostInstance } from 'react-native';

import type { ColorRole } from '../theme/colors';
import { radius, size } from '../theme/sizes';
import { Icon, type IconName } from './icon';
import { Touchable } from './touchable';

type Props = {
  icon: IconName;
  /** 낭독 이름. 그림만 있는 버튼이라 꼭 적는다. */
  label: string;
  onPress?: () => void;
  background?: ColorRole;
  disabled?: boolean;
  ref?: Ref<HostInstance>;
};

/** 그림만 있는 둥근 버튼. 비활성이면 바탕을 없애고 옅게 보인다. */
export function IconButton({ icon, label, onPress, background, disabled = false, ref }: Props) {
  return (
    <Touchable
      ref={ref}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      background={disabled ? undefined : background}
      pressedBackground="fillPressed"
      style={styles.button}
    >
      <Icon name={icon} color={disabled ? 'disabledText' : 'text'} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: size.touchMin,
    height: size.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
});
