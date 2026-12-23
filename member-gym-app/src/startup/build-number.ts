import { nativeBuildVersion } from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

import { parseBuildNumber } from './version-check';

/**
 * 이 앱의 빌드 번호. 설치 파일로 만든 앱은 기기에 설치된 번호를 쓴다.
 * Expo Go에서는 그 값이 Expo Go 자신의 번호라서 app.json 값을 쓴다.
 */
export function getBuildNumber(): number {
  if (Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
    return parseBuildNumber(nativeBuildVersion);
  }
  const config = Constants.expoConfig;
  return parseBuildNumber(
    Platform.OS === 'ios' ? config?.ios?.buildNumber : config?.android?.versionCode,
  );
}
