import Constants from 'expo-constants';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

// 앱이 열리는지 확인하는 임시 화면이다. 색과 배치는 테마를 만들 때 바꾼다.
export default function IndexScreen() {
  const isDark = useColorScheme() === 'dark';
  const textColor = { color: isDark ? '#FFFFFF' : '#111111' };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111111' : '#FFFFFF' }]}>
      <Text style={[styles.title, textColor]}>gym-app</Text>
      <Text style={textColor}>앱이 열렸어요.</Text>
      <Text style={textColor}>Expo SDK {Constants.expoConfig?.sdkVersion ?? '확인 안 됨'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
  },
});
