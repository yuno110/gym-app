import { StyleSheet, View } from 'react-native';

import { space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

/** 점과 글로 보이는 안 읽음 표시. 낭독은 이 표시가 든 줄이 맡는다. */
export function UnreadMark() {
  const { colors } = useTheme();
  return (
    <View style={styles.mark}>
      <View style={[styles.dot, { backgroundColor: colors.warn }]} />
      <Text variant="small13" weight={700} color="warn">
        읽지 않음
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
