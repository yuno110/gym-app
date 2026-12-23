import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { CheckMark } from './check-mark';
import { InlineAction } from './inline-action';
import { Text } from './text';
import { Touchable } from './touchable';

/** 동의 행을 모으는 카드 */
export function ConsentCard({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface }]}>{children}</View>;
}

type Props = {
  /** 앞의 “필수”를 뺀 이름. 예: 이용약관 */
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** 모두 한 번에 고르는 첫 행 */
  all?: boolean;
  /** 있으면 오른쪽에 “원문 보기” 버튼이 붙는다. */
  onOpenDocument?: () => void;
  /** 원문 보기 버튼을 읽을 때 쓰는 약관 이름. 없으면 label이다. */
  documentName?: string;
  disabled?: boolean;
};

/** 필수 동의 하나. 행 전체가 체크 상자다. */
export function ConsentCheck({
  label,
  checked,
  onChange,
  all = false,
  onOpenDocument,
  documentName = label,
  disabled = false,
}: Props) {
  const background = !all ? undefined : disabled ? 'disabledBg' : checked ? 'accentSoft' : 'fill';
  return (
    <View style={styles.row}>
      <Touchable
        accessibilityRole="checkbox"
        accessibilityLabel={`필수 ${label}`}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={() => onChange(!checked)}
        background={background}
        pressedBackground="fill"
        style={styles.check}
      >
        <CheckMark checked={checked} disabled={disabled} />
        <Text
          weight={all ? 700 : 400}
          color={disabled ? 'disabledText' : 'text'}
          style={styles.label}
        >
          {all ? (
            `필수 ${label}`
          ) : (
            <>
              <Text weight={700} color={disabled ? 'disabledText' : 'accentText'}>
                필수
              </Text>
              {`  ${label}`}
            </>
          )}
        </Text>
      </Touchable>
      {onOpenDocument && (
        <InlineAction
          label="원문 보기"
          accessibilityLabel={`${documentName}, 원문 보기`}
          disabled={disabled}
          onPress={onOpenDocument}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.s10, borderRadius: radius.r24, gap: space.s4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  check: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    minHeight: size.fieldMin,
    paddingVertical: space.s10,
    paddingHorizontal: space.s12,
    borderRadius: radius.r18,
  },
  label: { flex: 1 },
});
