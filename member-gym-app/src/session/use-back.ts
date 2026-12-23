import { useEffect, useEffectEvent } from 'react';
import { BackHandler } from 'react-native';

/** 안드로이드의 뒤로 가기. onBack이 없으면 원래 동작(앱을 뒤로 보냄)을 둔다. */
export function useBack(onBack: (() => void) | undefined) {
  const enabled = onBack !== undefined;
  const goBack = useEffectEvent(() => {
    onBack?.();
    return true;
  });
  useEffect(() => {
    if (!enabled) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => goBack());
    return () => subscription.remove();
  }, [enabled]);
}
