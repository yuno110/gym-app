import { StyleSheet, View } from 'react-native';

import { space } from '../theme/sizes';
import { Text } from './text';

type Props = {
  /** 목록의 낭독 이름. 예: 비밀번호 조건 */
  label: string;
  rules: { label: string; ok: boolean }[];
  /** 아직 입력하지 않았다. 만족하지 않은 항목을 경고색으로 보이지 않는다. */
  idle: boolean;
};

/** 입력하는 동안 조건을 하나씩 만족하는지 두 열로 보이는 목록 */
export function RuleChecklist({ label, rules, idle }: Props) {
  return (
    <View accessibilityLabel={label} style={styles.list}>
      {rules.map((rule) => {
        const warn = !rule.ok && !idle;
        const color = warn ? 'warn' : rule.ok ? 'text' : 'muted';
        return (
          <View
            key={rule.label}
            accessible
            accessibilityLabel={`${rule.label}, ${rule.ok ? '충족' : '미충족'}`}
            style={styles.rule}
          >
            <Text
              variant="label14"
              weight={rule.ok || warn ? 700 : 400}
              color={rule.ok ? 'success' : color}
            >
              {rule.ok ? '✓' : '✕'}
            </Text>
            <Text variant="label14" weight={warn ? 700 : 400} color={color} style={styles.text}>
              {rule.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.s4, paddingHorizontal: space.s2 },
  rule: { width: '50%', flexDirection: 'row', gap: space.s4, paddingRight: space.s8 },
  text: { flex: 1 },
});
