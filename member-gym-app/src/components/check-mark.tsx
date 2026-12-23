import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../theme/theme-provider';

type Props = { checked: boolean; disabled: boolean; round?: boolean };

/** 고르는 부품의 26pt 표시. 라디오는 동그랗고 체크 상자는 모서리만 둥글다. */
export function CheckMark({ checked, disabled, round = false }: Props) {
  const { colors } = useTheme();
  const fill = disabled ? colors.disabled : colors.accent;
  const border = disabled || !checked ? colors.disabled : colors.accentText;
  return (
    <View
      style={[
        styles.mark,
        round && styles.round,
        { borderColor: border, backgroundColor: checked ? fill : 'transparent' },
      ]}
    >
      {checked && (
        <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
          <Path
            d="M3.5 8.3l3 3 6-6.6"
            stroke={disabled ? colors.surface : colors.onAccent}
            strokeWidth={2.5}
          />
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: 26,
    height: 26,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: { borderRadius: 13 },
});
