import { StyleSheet, View } from 'react-native';

import { size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Loading } from './loading';
import { Text } from './text';

/** 버전과 로그인을 확인하는 동안의 시작 화면. 앱 이름과 진행 표시만 가운데에 둔다. */
export function SplashPage({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      <Text variant="num30" color="accentText" accessibilityRole="header">
        gym-app
      </Text>
      <Loading text={text} plain />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s24,
    paddingBottom: size.barHeight,
  },
});
