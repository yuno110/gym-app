import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

type Props = { label: string; warn?: boolean };

/** 상태를 짧은 글로 보이는 표시. 누를 수 없다. 경고는 색 없이도 알 수 있게 ✕를 붙인다. */
export function StatusChip({ label, warn = false }: Props) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.chip, { backgroundColor: warn ? colors.warnSoft : colors.accentSoft }]}
    >
      <Text variant="small13" weight={700} color={warn ? 'warn' : 'accentText'}>
        {warn ? `✕ ${label}` : label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexShrink: 0,
    paddingTop: 7,
    paddingBottom: 5,
    paddingHorizontal: space.s12,
    borderRadius: radius.full,
  },
});
