import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Icon } from './icon';
import { Text } from './text';

/** value는 굵게 보이는 값이고 warn이면 경고색이다. details는 항목 아래에 딸린 줄이다. 예: 취소되는 수업 */
export type BulletItem = { text: string; value?: string; warn?: boolean; details?: string[] };

type Props = {
  items: (string | BulletItem)[];
  /** 짧은 항목을 두 열로 */
  twoColumns?: boolean;
  /** 확인창의 영향 목록 */
  muted?: boolean;
};

/** 점 목록 */
export function BulletList({ items, twoColumns = false, muted = false }: Props) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="list" style={[styles.list, twoColumns && styles.columns]}>
      {items.map((item) => {
        const { text, value, warn, details = [] }: BulletItem =
          typeof item === 'string' ? { text: item } : item;
        return (
          <View key={text} accessible style={[styles.item, twoColumns && styles.half]}>
            <View style={[styles.dot, { backgroundColor: colors.muted }]} />
            <View style={styles.text}>
              <Text color={muted ? 'muted' : 'text'}>
                {text}
                {value && (
                  <Text weight={700} color={warn ? 'warn' : 'text'}>
                    {` ${value}`}
                  </Text>
                )}
              </Text>
              {details.length > 0 && (
                <View style={[styles.details, { backgroundColor: colors.fill }]}>
                  {details.map((detail, index) => (
                    <Text key={index} variant="label14">
                      {detail}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          </View>
        );
      })}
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
  details: {
    gap: space.s4,
    marginTop: space.s6,
    paddingVertical: space.s10,
    paddingHorizontal: space.s14,
    borderRadius: radius.r16,
  },
  warning: {
    flexDirection: 'row',
    gap: space.s8,
    paddingVertical: space.s12,
    paddingHorizontal: space.s14,
    borderRadius: radius.r16,
  },
});
