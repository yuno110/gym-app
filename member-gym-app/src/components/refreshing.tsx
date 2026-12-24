import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { useAnnounceOnIOS } from './accessibility';
import { Spinner } from './spinner';
import { Text } from './text';

/** 이미 보이는 내용을 두고 뒤에서 확인하는 중임을 알리는 한 줄. 카드 안에 둔다. */
export function Refreshing({ text }: { text: string }) {
  useAnnounceOnIOS(text);
  return (
    <View
      accessible
      accessibilityLabel={text}
      accessibilityLiveRegion="polite"
      style={styles.row}
    >
      <Spinner size={14} />
      <Text variant="label14" color="muted" style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

/** 금방 끝나는 갱신에는 보이지 않는다. 바로 보이면 내용이 내려갔다 올라오며 깜빡인다. */
const SHOW_AFTER_MS = 300;

function useSlow() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return slow;
}

/** 카드 안의 내용을 다시 읽는 중임을 알리는 한 줄 */
export const SlowRefreshing = ({ text }: { text: string }) =>
  useSlow() && <Refreshing text={text} />;

/** 화면의 내용을 그대로 두고 다시 읽는 중임을 본문 맨 앞에 알리는 카드 */
export function RefreshingCard({ text }: { text: string }) {
  const { colors } = useTheme();
  if (!useSlow()) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Refreshing text={text} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 52,
    justifyContent: 'center',
    paddingVertical: space.s10,
    paddingHorizontal: space.s18,
    borderRadius: radius.r22,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  text: { flexShrink: 1 },
});
