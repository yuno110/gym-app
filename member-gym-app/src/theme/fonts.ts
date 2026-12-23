import type { FontWeight } from './typography';

// 패키지의 index를 부르면 쓰지 않는 굵기까지 앱에 실리므로 다섯 굵기의 파일만 따로 부른다.
export const fontFiles: Record<`GothicA1-${FontWeight}`, number> = {
  'GothicA1-400': require('@expo-google-fonts/gothic-a1/400Regular/GothicA1_400Regular.ttf'),
  'GothicA1-500': require('@expo-google-fonts/gothic-a1/500Medium/GothicA1_500Medium.ttf'),
  'GothicA1-600': require('@expo-google-fonts/gothic-a1/600SemiBold/GothicA1_600SemiBold.ttf'),
  'GothicA1-700': require('@expo-google-fonts/gothic-a1/700Bold/GothicA1_700Bold.ttf'),
  'GothicA1-800': require('@expo-google-fonts/gothic-a1/800ExtraBold/GothicA1_800ExtraBold.ttf'),
};
