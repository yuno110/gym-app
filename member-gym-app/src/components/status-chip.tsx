import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

type Props = {
  label: string;
  warn?: boolean;
  /** 지금 할 일이 없는 상태. 강조색 없이 보인다. */
  quiet?: boolean;
};

/** 상태를 짧은 글로 보이는 표시. 누를 수 없다. 경고는 색 없이도 알 수 있게 ✕를 붙인다. */
export function StatusChip({ label, warn = false, quiet = false }: Props) {
  const { colors } = useTheme();
  const background = warn ? colors.warnSoft : quiet ? colors.fill : colors.accentSoft;
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.chip, { backgroundColor: background }]}
    >
      <Text variant="small13" weight={700} color={warn ? 'warn' : quiet ? 'text' : 'accentText'}>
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
