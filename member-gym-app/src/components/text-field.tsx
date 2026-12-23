import { useState, type ReactNode, type Ref } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { fontStyle, MAX_FONT_SCALE, typography } from '../theme/typography';
import { Icon, type IconName } from './icon';
import { InlineAction } from './inline-action';
import { Text } from './text';

/** 누른 칸의 테두리와 키보드 사이에 남기는 여유 */
const REVEAL = space.s12;

type Props = Pick<
  TextInputProps,
  | 'autoComplete'
  | 'inputMode'
  | 'maxLength'
  | 'onBlur'
  | 'onSubmitEditing'
  | 'placeholder'
  | 'returnKeyType'
  | 'textContentType'
> & {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  help?: string;
  /** 칸 아래에 보이는 오류 글. 앞의 경고 기호는 부품이 붙인다. */
  error?: string;
  disabled?: boolean;
  /** 인증번호 칸. 숫자를 크게 띄워 가운데에 보인다. */
  code?: boolean;
  /** 칸 안 왼쪽의 장식 그림 */
  icon?: IconName;
  /** 칸 안 오른쪽에 붙이는 버튼 */
  action?: ReactNode;
  /** 비밀번호 칸. 글자를 가리고 “비밀번호 보기” 버튼을 붙인다. */
  password?: boolean;
  /** 글자를 가리기만 하는 칸(비밀번호 확인) */
  secret?: boolean;
  /** 제출할 때 첫 오류 칸으로 초점을 옮기는 데 쓴다. */
  ref?: Ref<TextInputInstance>;
};

/** 라벨은 위, 도움말과 오류는 아래에 두는 입력칸 */
export function TextField({
  label,
  help,
  error,
  disabled = false,
  password = false,
  secret = false,
  code = false,
  icon,
  action,
  value,
  onBlur,
  ref,
  ...inputProps
}: Props) {
  const { colors, isDark, fontsLoaded } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const borderColor = disabled ? 'transparent' : error ? colors.warn : colors.disabled;

  return (
    <View style={styles.field}>
      {/* 라벨은 칸의 낭독 이름으로 읽히므로 따로 읽지 않는다. */}
      <Text variant="label14" weight={700} accessible={false}>
        {label}
      </Text>
      <View
        style={[
          styles.box,
          { borderColor, backgroundColor: disabled ? colors.disabledBg : colors.surface },
          focused && [styles.focused, { outlineColor: colors.focus }],
        ]}
      >
        {icon && (
          <View style={styles.icon}>
            <Icon name={icon} size={20} color="muted" />
          </View>
        )}
        <TextInput
          ref={ref}
          accessibilityLabel={[label, error, help].filter(Boolean).join(', ')}
          accessibilityState={{ disabled }}
          editable={!disabled}
          value={value}
          secureTextEntry={secret || (password && !revealed)}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          placeholderTextColor={disabled ? colors.disabledText : colors.muted}
          selectionColor={colors.accentText}
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            { color: disabled ? colors.disabledText : colors.text },
            // 안내문은 보통 굵기, 입력한 글자는 굵게 보인다.
            fontStyle(value ? 600 : 400, fontsLoaded),
            icon && styles.besideIcon,
            code && [styles.code, fontStyle(700, fontsLoaded)],
          ]}
          {...inputProps}
        />
        {password && (
          <InlineAction
            label="비밀번호 보기"
            accessibilityLabel={`${label}, 비밀번호 보기`}
            selected={revealed}
            disabled={disabled}
            onPress={() => setRevealed(!revealed)}
          />
        )}
        {action}
      </View>
      {error && (
        <View accessibilityLiveRegion="polite" style={styles.error}>
          <Icon name="warning" size={18} color="warn" />
          <Text variant="label14" weight={700} color="warn" style={styles.errorText}>
            {error}
          </Text>
        </View>
      )}
      {help && (
        <Text variant="label14" color="muted">
          {help}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s8 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.fieldMin,
    paddingRight: space.s6,
    borderWidth: size.borderControl,
    borderRadius: radius.r18,
  },
  focused: { outlineStyle: 'solid', outlineWidth: size.focusWidth },
  // 휴대폰은 누른 입력칸이 보일 만큼만 화면을 올린다. 칸을 테두리보다 위아래로 REVEAL만큼 크게
  // 잡아 두면(보이는 모양은 같다) 테두리와 키보드 사이에 그만큼 여유가 남는다.
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 52 + 2 * REVEAL,
    marginVertical: -REVEAL,
    paddingVertical: 0,
    paddingLeft: space.s16,
    paddingRight: space.s8,
    fontSize: typography.body16.fontSize,
    fontVariant: ['tabular-nums'],
  },
  icon: { paddingLeft: space.s16 },
  besideIcon: { paddingLeft: space.s8 },
  code: {
    paddingLeft: space.s8,
    fontSize: typography.title24.fontSize,
    letterSpacing: 7,
    textAlign: 'center',
  },
  error: { flexDirection: 'row', gap: space.s4 },
  errorText: { flex: 1 },
});
