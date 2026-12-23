import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Icon, type IconName } from './icon';
import { Text } from './text';

type Props = {
  icon: IconName;
  title: string;
  description?: string;
  /** 보조 버튼이나 글자 버튼 */
  action?: ReactNode;
  /** 센터 찾기처럼 다음 행동을 권하는 자리. 그림을 강조색으로 크게 보인다. */
  invite?: boolean;
};

/** 보일 내용이 없거나 조회에 실패했을 때의 자리. 실패는 icon="cloudOff"로 빈 성공과 구별한다. */
export function EmptyState({ icon, title, description, action, invite = false }: Props) {
  const { colors } = useTheme();
  const circle = invite ? 72 : 64;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View
        style={[
          styles.circle,
          { width: circle, height: circle, borderRadius: circle / 2 },
          { backgroundColor: invite ? colors.accentSoft : colors.fill },
        ]}
      >
        <Icon name={icon} size={invite ? 32 : 28} color={invite ? 'accentText' : 'muted'} />
      </View>
      <Text variant="body16" style={styles.centered}>
        {title}
      </Text>
      {description && (
        <Text variant="label14" color="muted" style={[styles.centered, styles.description]}>
          {description}
        </Text>
      )}
      {action && <View style={styles.action}>{action}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: space.s32,
    paddingHorizontal: space.s20,
    borderRadius: radius.r24,
  },
  circle: { alignItems: 'center', justifyContent: 'center', marginBottom: space.s14 },
  centered: { textAlign: 'center' },
  description: { marginTop: space.s4 },
  action: { marginTop: space.s18 },
});
