import { Linking } from 'react-native';

/** X1이 준 스토어 주소를 연다. 시작할 때의 버전 확인과 앱 정보가 함께 쓴다. */
export function openStore(storeUrl: string) {
  Linking.openURL(storeUrl).catch(() => console.warn('스토어 주소를 열지 못했어요.'));
}
