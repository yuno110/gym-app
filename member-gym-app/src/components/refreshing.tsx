import { StyleSheet, View } from 'react-native';

import { space } from '../theme/sizes';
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

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  text: { flexShrink: 1 },
});
