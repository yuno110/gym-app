import type { Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import type { ColorRole } from '../theme/colors';
import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Spinner } from './spinner';
import { Text } from './text';
import { Touchable } from './touchable';

type Kind = 'primary' | 'secondary' | 'danger';

const kinds: Record<Kind, { background: ColorRole; pressed: ColorRole; text: ColorRole }> = {
  primary: { background: 'accent', pressed: 'accentPressed', text: 'onAccent' },
  secondary: { background: 'surface', pressed: 'accentSoft', text: 'accentText' },
  danger: { background: 'warn', pressed: 'warnPressed', text: 'onWarn' },
};

type Props = {
  label: string;
  onPress: () => void;
  kind?: Kind;
  /** 화면·시트 하단에 놓는 큰 버튼. 아니면 카드·확인창 안의 버튼이다. */
  large?: boolean;
  /** 카드의 글 옆에 놓는 작은 버튼 */
  small?: boolean;
  /** 두 버튼을 반씩 나란히 놓을 때. 좌우 여백을 줄인다. */
  half?: boolean;
  /** 이 글이 있으면 비활성이고, 버튼 위에 사유로 보인다. */
  disabledReason?: string;
  /** 사유를 다른 곳에서 이미 보이는 비활성 */
  disabled?: boolean;
  /** 처리 중. 다시 눌러도 아무 일도 하지 않는다. */
  busy?: boolean;
  ref?: Ref<HostInstance>;
};

/** 주·보조·위험 버튼. 주 버튼은 화면이 하려는 일 하나에만 쓴다. */
export function Button({
  label,
  onPress,
  kind = 'primary',
  large = false,
  small = false,
  half = false,
  disabledReason,
  disabled = false,
  busy = false,
  ref,
}: Props) {
  const { colors } = useTheme();
  const off = !busy && (disabled || disabledReason !== undefined);
  const look = off
    ? // 화면 하단은 바탕(bg)과 구분되게 더 짙은 비활성 색을 쓴다.
      ({
        background: large ? 'fillPressed' : 'disabledBg',
        pressed: large ? 'fillPressed' : 'disabledBg',
        text: large ? 'muted' : 'disabledText',
      } as const)
    : kinds[kind];

  const button = (
    <Touchable
      ref={ref}
      accessibilityLabel={
        busy ? '처리 중…' : disabledReason ? `${label}, ${disabledReason}` : label
      }
      accessibilityState={{ busy, disabled: off || busy }}
      disabled={off || busy}
      onPress={onPress}
      background={look.background}
      pressedBackground={look.pressed}
      style={[
        styles.button,
        half && styles.half,
        small && styles.small,
        !small && { minHeight: large ? size.buttonHeight : size.cardButtonHeight },
        { borderColor: kind === 'secondary' && !off ? colors.accentText : 'transparent' },
      ]}
    >
      {busy && <Spinner color={look.text} />}
      <Text
        variant={large ? 'button17' : small ? 'label14' : 'body16'}
        weight={small ? 700 : undefined}
        color={look.text}
        style={styles.label}
      >
        {busy ? '처리 중…' : label}
      </Text>
    </Touchable>
  );

  if (!disabledReason || busy) return button;
  return (
    <View style={styles.withReason}>
      <Text variant="label14" color="muted" style={large && styles.centered}>
        {disabledReason}
      </Text>
      {button}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s8,
    paddingVertical: space.s4,
    paddingHorizontal: space.s20,
    borderRadius: radius.full,
    borderWidth: size.borderControl,
  },
  half: { paddingHorizontal: space.s10 },
  small: { minHeight: size.touchMin, paddingHorizontal: space.s14 },
  label: { flexShrink: 1, textAlign: 'center' },
  withReason: { gap: space.s10 },
  centered: { textAlign: 'center' },
});
