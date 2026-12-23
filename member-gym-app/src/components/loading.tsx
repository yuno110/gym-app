import { StyleSheet, View } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { useAnnounceOnIOS } from './accessibility';
import { Spinner } from './spinner';
import { Text } from './text';

type Props = {
  /** 무엇을 하는지 적은 글. 예: 수강권을 불러오는 중 */
  text: string;
  /** 글 아래의 작은 설명. 예: 끝나면 로그인 화면으로 이동해요. */
  description?: string;
  /** 시작 화면처럼 카드 없이 바탕 위에 바로 놓을 때 */
  plain?: boolean;
};

/** 첫 조회 중이라 보일 내용이 아직 없을 때의 진행 표시 */
export function Loading({ text, description, plain = false }: Props) {
  const { colors } = useTheme();
  const spoken = [text, description].filter(Boolean).join(', ');
  useAnnounceOnIOS(spoken);
  return (
    <View
      accessible
      accessibilityLabel={spoken}
      accessibilityLiveRegion="polite"
      style={[styles.box, !plain && [styles.card, { backgroundColor: colors.surface }]]}
    >
      <Spinner size={28} strokeWidth={3} />
      <Text color="muted" style={styles.text}>
        {text}
      </Text>
      {description && (
        <Text variant="label14" color="muted" style={[styles.text, styles.description]}>
          {description}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: space.s16 },
  card: { paddingVertical: 44, paddingHorizontal: space.s20, borderRadius: radius.r24 },
  text: { textAlign: 'center' },
  description: { marginTop: -space.s10 },
});
