import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { size, space } from '../theme/sizes';

/**
 * 화면 아래에 붙는 부품의 아래 여백. 규격 값과 휴대폰의 안전 영역 가운데 큰 쪽이다.
 * 안드로이드의 버튼 세 개짜리 막대에는 딱 붙지 않게 조금 더 띄운다.
 */
export function useBottomSpace(minimum: number): number {
  const { bottom } = useSafeAreaInsets();
  return Math.max(minimum, bottom + (Platform.OS === 'android' ? space.s8 : 0));
}

/** 화면 아래 끝에서 떠 있는 하단 탭의 위 끝까지 */
export function useTabBarSpace(): number {
  const padding = 2 * (space.s6 + size.borderHairline);
  return useBottomSpace(space.s20) + size.tabHeight + padding;
}
