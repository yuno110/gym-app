import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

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

/** 카드 안의 라벨·값 줄. 라벨은 왼쪽, 값은 오른쪽 끝에 맞춘다. */
export function LabelValue({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label} ${value}`} style={styles.labelValue}>
      <Text color="muted">{label}</Text>
      <Text weight={700} style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.s18, borderRadius: radius.r24, gap: space.s14 },
  fields: { gap: space.s20 },
  values: { gap: space.s10 },
  labelValue: { flexDirection: 'row', justifyContent: 'space-between', gap: space.s16 },
  value: { flex: 1, textAlign: 'right' },
});
