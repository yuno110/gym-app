import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { size, space } from '../theme/sizes';

/** 안드로이드에서 가장 높은 버튼 세 개짜리 막대의 높이 */
const SYSTEM_BAR_MAX = 48;

/** 키보드가 떠 있는지. KeyboardAvoidingView와 같은 알림을 써서 화면이 함께 바뀐다. */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const moment = Platform.OS === 'ios' ? 'Will' : 'Did';
    const subscriptions = [
      Keyboard.addListener(`keyboard${moment}Show`, () => setVisible(true)),
      Keyboard.addListener(`keyboard${moment}Hide`, () => setVisible(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  return visible;
}

/**
 * 화면 아래에 붙는 부품의 아래 여백. 규격 값과 휴대폰의 안전 영역 가운데 큰 쪽이다.
 * 안드로이드의 버튼 세 개짜리 막대에는 딱 붙지 않게 조금 더 띄운다.
 * 키보드가 떠 있으면 시스템 막대는 키보드 뒤에 있으므로 조금만 띄운다.
 */
export function useBottomSpace(minimum: number): number {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  if (keyboardVisible) return space.s12;
  // 안드로이드에서는 이 값에 키보드 높이가 섞여 올 때가 있다(Expo Go에서 확인).
  const bottom = Math.min(insets.bottom, SYSTEM_BAR_MAX);
  return Math.max(minimum, bottom + (Platform.OS === 'android' ? space.s8 : 0));
}

/** 화면 아래 끝에서 떠 있는 하단 탭의 위 끝까지 */
export function useTabBarSpace(): number {
  const padding = 2 * (space.s6 + size.borderHairline);
  return useBottomSpace(space.s20) + size.tabHeight + padding;
}
