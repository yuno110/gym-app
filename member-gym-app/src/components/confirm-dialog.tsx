import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Modal, ScrollView, StyleSheet, View, type HostInstance } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { focusForReader, useReduceMotion } from './accessibility';
import { Button } from './button';
import { Text } from './text';

type Props = {
  visible: boolean;
  /** 질문. 예: 로그아웃할까요? */
  title: string;
  /** 확정하면 생기는 일 */
  children?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  /** 돌아가기 버튼과 안드로이드 뒤로 가기가 부른다. */
  onCancel: () => void;
  /** 취소·끝내기처럼 되돌리기 어려운 확정이면 위험 버튼을 쓴다. */
  danger?: boolean;
  busy?: boolean;
  /** 닫은 뒤 낭독 초점이 돌아갈 곳. 보통 확인창을 연 버튼이다. */
  returnFocusRef?: RefObject<HostInstance | null>;
};

/** 되돌리기 어려운 제출 직전에 영향을 보이고 확정을 받는 창. 시트 위에 띄우면 시트의 children 안에 둔다. */
export function ConfirmDialog({ visible, returnFocusRef, ...content }: Props) {
  const reduceMotion = useReduceMotion();
  const wasVisible = useRef(false);

  useEffect(() => {
    if (wasVisible.current && !visible && returnFocusRef) {
      const timer = setTimeout(() => focusForReader(returnFocusRef), 400);
      wasVisible.current = visible;
      return () => clearTimeout(timer);
    }
    wasVisible.current = visible;
  }, [visible, returnFocusRef]);

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={() => {
        if (!content.busy) content.onCancel();
      }}
    >
      <Dialog {...content} />
    </Modal>
  );
}

function Dialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  danger = false,
  busy = false,
}: Omit<Props, 'visible' | 'returnFocusRef'>) {
  const { colors } = useTheme();
  // 잘못 눌러도 안전하도록 낭독 초점은 돌아가기에서 시작한다.
  const cancelRef = useRef<HostInstance>(null);
  useEffect(() => {
    const timer = setTimeout(() => focusForReader(cancelRef), 400);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View accessibilityViewIsModal style={[styles.scrim, { backgroundColor: colors.scrim }]}>
      <View
        accessibilityRole="alert"
        style={[styles.dialog, { backgroundColor: colors.surface }]}
      >
        <ScrollView contentContainerStyle={styles.body}>
          <Text variant="heading19" accessibilityRole="header">
            {title}
          </Text>
          {typeof children === 'string' ? <Text color="muted">{children}</Text> : children}
          <View style={styles.buttons}>
            <View style={styles.half}>
              <Button
                half
                ref={cancelRef}
                kind="secondary"
                label="돌아가기"
                disabled={busy}
                onPress={onCancel}
              />
            </View>
            <View style={styles.half}>
              <Button
                half
                kind={danger ? 'danger' : 'primary'}
                label={confirmLabel}
                busy={busy}
                onPress={onConfirm}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', padding: space.s24 },
  dialog: { maxHeight: '100%', borderRadius: radius.r24, overflow: 'hidden' },
  body: {
    gap: space.s14,
    paddingTop: space.s24,
    paddingHorizontal: space.s20,
    paddingBottom: space.s20,
  },
  buttons: { flexDirection: 'row', gap: space.s8, marginTop: space.s10 },
  half: { flex: 1 },
});
