import { StyleSheet } from 'react-native';

import { radius, space } from '../theme/sizes';
import { Text } from './text';
import { Touchable } from './touchable';

type Props = {
  label: string;
  onPress: () => void;
  /** 이 글이 있으면 비활성이고, 낭독할 때 사유로 읽는다. */
  disabledReason?: string;
  /** 목록 위 한 줄에 두는 작은 글자 */
  small?: boolean;
};

/** 밑줄 친 글자 버튼. 비밀번호 찾기처럼 주된 일 밖의 이동에 쓴다. */
export function TextButton({ label, onPress, disabledReason, small = false }: Props) {
  const off = disabledReason !== undefined;
  return (
    <Touchable
      accessibilityLabel={off ? `${label}, ${disabledReason}` : label}
      disabled={off}
      onPress={onPress}
      pressedBackground="accentSoft"
      style={styles.button}
    >
      <Text
        variant={small ? 'label14' : 'body15'}
        weight={700}
        color={off ? 'disabledText' : 'accentText'}
        style={!off && styles.underline}
      >
        {label}
      </Text>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.s8,
    borderRadius: radius.full,
  },
  underline: { textDecorationLine: 'underline' },
});
