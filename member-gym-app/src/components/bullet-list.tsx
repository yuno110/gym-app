import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Icon } from './icon';
import { Text } from './text';

type Props = {
  items: string[];
  /** 짧은 항목을 두 열로 */
  twoColumns?: boolean;
};

/** 점 목록 */
export function BulletList({ items, twoColumns = false }: Props) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="list" style={[styles.list, twoColumns && styles.columns]}>
      {items.map((item) => (
        <View key={item} accessible style={[styles.item, twoColumns && styles.half]}>
          <View style={[styles.dot, { backgroundColor: colors.muted }]} />
          <Text style={styles.text}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

/** 확인창에서 꼭 읽어야 하는 영향을 알리는 경고 상자 */
export function WarningItem({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`경고: ${children}`}
      style={[styles.warning, { backgroundColor: colors.warnSoft }]}
    >
      <Icon name="warning" size={20} color="warn" />
      <Text weight={700} color="warn" style={styles.text}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s8 },
  columns: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.s12 },
  item: { flexDirection: 'row' },
  half: { width: '46%' },
  dot: { width: 4, height: 4, borderRadius: 2, marginLeft: 2, marginRight: space.s8, marginTop: 9 },
  text: { flex: 1 },
  warning: {
    flexDirection: 'row',
    gap: space.s8,
    paddingVertical: space.s12,
    paddingHorizontal: space.s14,
    borderRadius: radius.r16,
  },
});
