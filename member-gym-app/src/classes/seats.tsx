import { StyleSheet, View } from 'react-native';

import { Text } from '../components/text';
import { space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { getSeats, type ClassCard } from './class-view';

/** 찬 자리의 막대와 글. 만석이면 글이 경고색이다. */
export function Seats({ card }: { card: ClassCard }) {
  const { colors } = useTheme();
  const { text, ratio, full } = getSeats(card);
  return (
    <View style={styles.row}>
      <View style={[styles.bar, { backgroundColor: colors.fill }]}>
        <View
          style={[styles.filled, { width: `${ratio * 100}%`, backgroundColor: colors.accent }]}
        />
      </View>
      <Text variant="small13" weight={600} color={full ? 'warn' : 'muted'}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  bar: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  filled: { height: 6, borderRadius: 3 },
});
