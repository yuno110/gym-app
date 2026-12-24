import type { ReactNode, Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Icon } from './icon';
import { Spinner } from './spinner';
import { StatusChip } from './status-chip';
import { Text } from './text';
import { Touchable } from './touchable';

type Props = {
  title: string;
  description?: string;
  onPress: () => void;
  /** ListGroup 안의 줄이면 true. 바탕을 그리지 않는다. */
  grouped?: boolean;
  /** 이 글이 있으면 막힌 줄이고, 이름 아래에 사유로 보인다. */
  disabledReason?: string;
  busy?: boolean;
  /** 화살표 앞의 상태 표시 */
  chip?: string;
  /** 강조색 없는 상태 표시 */
  quietChip?: boolean;
  ref?: Ref<HostInstance>;
};

/** 누르면 다음 화면으로 가는 한 줄. 행 전체가 버튼 하나다. */
export function ListRow({
  title,
  description,
  onPress,
  grouped = false,
  disabledReason,
  busy = false,
  chip,
  quietChip,
  ref,
}: Props) {
  const off = disabledReason !== undefined;
  const below = disabledReason ?? description;
  const background = off && !busy ? 'disabledBg' : 'surface';
  return (
    <Touchable
      ref={ref}
      accessibilityLabel={[title, below, chip, busy && '처리 중'].filter(Boolean).join(', ')}
      accessibilityState={{ busy, disabled: off || busy }}
      disabled={off || busy}
      onPress={onPress}
      background={grouped ? undefined : background}
      pressedBackground="fill"
      style={[styles.row, grouped ? styles.grouped : styles.single]}
    >
      <View style={styles.body}>
        <Text variant="body16" color={off ? 'disabledText' : 'text'}>
          {title}
        </Text>
        {below && (
          <Text variant="label14" color="muted">
            {below}
          </Text>
        )}
      </View>
      {chip && <StatusChip label={chip} quiet={quietChip} />}
      {busy && <Spinner />}
      {!busy && !off && <Icon name="right" size={20} color="muted" />}
    </Touchable>
  );
}

/** 설정 메뉴처럼 짧은 줄을 흰 카드 하나에 모은다. */
export function ListGroup({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={label}
      style={[styles.group, { backgroundColor: colors.surface }]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  single: {
    minHeight: 60,
    paddingVertical: space.s14,
    paddingLeft: space.s18,
    paddingRight: space.s14,
    borderRadius: radius.r22,
  },
  grouped: {
    minHeight: 56,
    paddingVertical: space.s10,
    paddingHorizontal: space.s12,
    borderRadius: radius.r18,
  },
  body: { flex: 1 },
  group: { padding: space.s6, borderRadius: radius.r24 },
});
