import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ColorRole } from '../theme/colors';
import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

type Props = {
  title?: string;
  /** 담는 내용에 맞는 줄 사이. 입력칸은 fields, 라벨·값 줄은 values다. */
  content?: 'fields' | 'values';
  children: ReactNode;
};

/** 글·입력·값을 담는 흰 카드. title을 주면 카드 제목이 붙는다. */
export function Card({ title, content, children }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, content && styles[content], { backgroundColor: colors.surface }]}>
      {title && (
        <Text variant="heading17" accessibilityRole="header">
          {title}
        </Text>
      )}
      {children}
    </View>
  );
}

type LabelValueProps = {
  label: string;
  value: string;
  /** 값의 색 */
  color?: ColorRole;
  /** 값 오른쪽의 글자 버튼 */
  action?: ReactNode;
};

/** 카드 안의 라벨·값 줄. 라벨은 왼쪽, 값은 오른쪽 끝에 맞춘다. */
export function LabelValue({ label, value, color, action }: LabelValueProps) {
  const row = (
    <View accessible accessibilityLabel={`${label} ${value}`} style={styles.labelValue}>
      <Text color="muted">{label}</Text>
      <Text weight={700} color={color} style={styles.value}>
        {value}
      </Text>
    </View>
  );
  if (!action) return row;
  // 버튼은 값과 따로 읽고 누를 수 있게 글 상자 밖에 둔다.
  return (
    <View style={styles.withAction}>
      <View style={styles.grow}>{row}</View>
      <View style={styles.action}>{action}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.s18, borderRadius: radius.r24, gap: space.s14 },
  fields: { gap: space.s20 },
  values: { gap: space.s10 },
  labelValue: { flexDirection: 'row', justifyContent: 'space-between', gap: space.s16 },
  withAction: { flexDirection: 'row' },
  grow: { flex: 1 },
  // 누르는 높이 44pt가 줄 사이를 벌리지 않게 위아래를 줄인다.
  action: { marginVertical: -space.s10, marginRight: -space.s8 },
  value: { flex: 1, textAlign: 'right' },
});
