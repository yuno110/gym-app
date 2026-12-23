import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import type { Terms } from '../api/terms';
import { useBottomSpace } from '../components/layout';
import { CloseBar } from '../components/screen';
import { Text } from '../components/text';
import { size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';

type Props = { title: string; terms: Terms; onClose: () => void };

/**
 * 약관 원문. 주소를 다시 여는 대신 대조를 마친 HTML을 그대로 보여서, 보이는 글과 동의하는 ID가
 * 어긋나지 않는다. 원문 안의 링크로 다른 곳에 가지 않는다. 새 창 링크(target="_blank")도 창을 따로 열지
 * 않고 이 화면에서 열려고 하게 해서 같은 검사로 막는다.
 */
export function TermsDocument({ title, terms, onClose }: Props) {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  const bottom = useBottomSpace(space.s20);
  return (
    <View style={[styles.fill, { backgroundColor: colors.bg, paddingTop: top }]}>
      <View style={styles.bar}>
        <CloseBar onPress={onClose} />
      </View>
      <Text variant="title24" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <WebView
        source={{ html: terms.html, baseUrl: terms.documentUrl }}
        originWhitelist={['*']}
        javaScriptEnabled={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={({ url }) =>
          url === 'about:blank' || url.startsWith('data:') || url === terms.documentUrl
        }
        style={[styles.fill, { marginBottom: bottom }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.barHeight,
    paddingRight: space.s6,
  },
  title: { paddingTop: space.s20, paddingHorizontal: space.s20, paddingBottom: space.s16 },
});
