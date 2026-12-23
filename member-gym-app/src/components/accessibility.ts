import { useEffect, useState, type RefObject } from 'react';
import { AccessibilityInfo, Platform, type HostInstance } from 'react-native';

/** 휴대폰의 동작 줄이기 설정. true면 움직이지 않고 결과 상태만 보인다. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => subscription.remove();
  }, []);
  return reduce;
}

/** 낭독기의 초점을 옮긴다. 낭독기를 쓰지 않으면 아무 일도 하지 않는다. */
export function focusForReader(ref: RefObject<HostInstance | null>) {
  if (ref.current) AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
}

/**
 * 나타나거나 글이 바뀔 때 낭독한다. 안드로이드는 부품의 accessibilityLiveRegion="polite"가
 * 같은 일을 하므로 iOS에서만 말한다.
 */
export function useAnnounceOnIOS(message: string) {
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
  }, [message]);
}
