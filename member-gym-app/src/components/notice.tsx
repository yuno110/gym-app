import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { useAnnounceOnIOS } from './accessibility';
import { Icon } from './icon';
import { Text } from './text';

type Props = { kind: 'info' | 'warn' | 'ok'; title: string; description?: string };

const spokenKind = { info: '안내', warn: '경고', ok: '완료' };

/** 화면 흐름을 바꾸는 사실을 기호, 굵은 제목, 설명 순서로 알리는 상자. 제출 버튼보다 앞에 둔다. */
export function Notice({ kind, title, description }: Props) {
  const { colors } = useTheme();
  const spoken = [`${spokenKind[kind]}: ${title}`, description].filter(Boolean).join(', ');
  useAnnounceOnIOS(spoken);

  return (
    <View
      accessible
      accessibilityLabel={spoken}
      accessibilityLiveRegion="polite"
      style={[
        styles.box,
        { backgroundColor: kind === 'warn' ? colors.warnSoft : colors.surface },
      ]}
    >
      <View style={styles.symbol}>
        {kind === 'warn' ? (
          <Icon name="warning" size={20} color="warn" />
        ) : (
          <Text variant="heading17" weight={700} color={kind === 'ok' ? 'success' : 'accentText'}>
            {kind === 'ok' ? '✓' : 'ⓘ'}
          </Text>
        )}
      </View>
      <View style={styles.body}>
        <Text weight={700} color={kind === 'warn' ? 'warn' : 'text'}>
          {title}
        </Text>
        {description && <Text variant="label14">{description}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: space.s8,
    paddingVertical: space.s16,
    paddingHorizontal: space.s18,
    borderRadius: radius.r20,
  },
  symbol: { width: 20, alignItems: 'center' },
  body: { flex: 1, gap: space.s4 },
});
