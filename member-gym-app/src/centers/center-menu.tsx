import { useEffect, useRef, type RefObject } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { focusForReader, useReduceMotion } from '../components/accessibility';
import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { UnreadMark } from '../components/unread-mark';
import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import type { Center } from './center-view';

type Props = {
  visible: boolean;
  centers: Center[];
  selectedId: string;
  onSelect: (centerId: string) => void;
  /** 목록 끝의 센터 추가 */
  onAdd: () => void;
  /** 바깥 누름과 안드로이드 뒤로 가기. 선택은 그대로다. */
  onClose: () => void;
  /** 닫은 뒤 낭독 초점이 돌아갈 상단 바의 센터 이름 */
  returnFocusRef: RefObject<HostInstance | null>;
};

/** 상단 바의 센터 이름을 누르면 바로 아래에 펼쳐지는 센터 고르기 목록 */
export function CenterMenu({ visible, returnFocusRef, onClose, ...list }: Props) {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (!visible) return;
    return () => {
      setTimeout(() => focusForReader(returnFocusRef), 100);
    };
  }, [visible, returnFocusRef]);

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={styles.fill} accessibilityViewIsModal>
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        />
        <View
          style={[
            styles.menu,
            { top: top + size.barHeight + space.s4, maxHeight: height * 0.7 },
            { backgroundColor: colors.surface },
          ]}
        >
          <CenterList {...list} />
        </View>
      </View>
    </Modal>
  );
}

function CenterList({
  centers,
  selectedId,
  onSelect,
  onAdd,
}: Pick<Props, 'centers' | 'selectedId' | 'onSelect' | 'onAdd'>) {
  const titleRef = useRef<HostInstance>(null);
  useEffect(() => {
    const timer = setTimeout(() => focusForReader(titleRef), 300);
    return () => clearTimeout(timer);
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Text ref={titleRef} variant="heading18" accessibilityRole="header" style={styles.title}>
        센터 선택
      </Text>
      {centers.map(({ centerId, name, hasUnread }) => {
        const selected = centerId === selectedId;
        // 고른 센터의 안 읽은 알림은 종의 점이 알린다.
        const unread = hasUnread && !selected;
        return (
          <Touchable
            key={centerId}
            accessibilityLabel={
              selected ? `${name}, 선택됨` : unread ? `${name}, 읽지 않은 알림 있음` : name
            }
            onPress={() => onSelect(centerId)}
            background={selected ? 'accentSoft' : undefined}
            pressedBackground="fill"
            style={styles.row}
          >
            <Text variant="body16" style={styles.name}>
              {selected ? `✓ ${name}` : name}
            </Text>
            {unread && <UnreadMark />}
          </Touchable>
        );
      })}
      <Touchable
        accessibilityLabel="센터 추가"
        onPress={onAdd}
        pressedBackground="fill"
        style={styles.row}
      >
        <Text variant="body16" color="accentText">
          + 센터 추가
        </Text>
      </Touchable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  menu: {
    position: 'absolute',
    left: space.s16,
    right: space.s16,
    borderRadius: radius.r24,
    overflow: 'hidden',
  },
  list: { padding: space.s10, gap: space.s4 },
  name: { flexShrink: 1 },
  title: { paddingTop: space.s10, paddingHorizontal: space.s12, paddingBottom: space.s8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    minHeight: 56,
    paddingVertical: space.s10,
    paddingHorizontal: space.s12,
    borderRadius: radius.r18,
  },
});
