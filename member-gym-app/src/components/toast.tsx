import { usePathname } from 'expo-router';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Animated, StyleSheet, useAnimatedValue, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { floatingShadow, radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { useReduceMotion } from './accessibility';
import { Fade } from './fade';
import { Text } from './text';

const SHOW_MS = 3000;
const FADE_MS = 200;
/** 저장하고 바로 이전 화면으로 돌아가는 경우에는 알림을 데려간다. */
const CARRY_MS = 500;

type Message = { id: number; text: string; leaving: boolean };

const ShowContext = createContext<(text: string) => void>(() => {});
const MessageContext = createContext<Message | null>(null);

/** 결과 알림을 하나만 띄우고 약 3초 뒤에 지운다. 그리는 일은 Screen이 한다. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const shownAt = useRef(0);
  const pathname = usePathname();

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(
      () => setMessage(message.leaving ? null : { ...message, leaving: true }),
      message.leaving ? FADE_MS : SHOW_MS,
    );
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (Date.now() - shownAt.current > CARRY_MS) setMessage(null);
  }, [pathname]);

  const [show] = useState(() => (text: string) => {
    shownAt.current = Date.now();
    setMessage({ id: shownAt.current, text, leaving: false });
    // 여러 화면이 겹쳐 있어도 한 번만 읽도록 그리는 곳이 아니라 여기서 낭독한다.
    AccessibilityInfo.announceForAccessibility(text);
  });

  return (
    <ShowContext.Provider value={show}>
      <MessageContext.Provider value={message}>{children}</MessageContext.Provider>
    </ShowContext.Provider>
  );
}

/** const showToast = useToast(); showToast('프로필을 저장했어요'); */
export function useToast() {
  return useContext(ShowContext);
}

export function useToastMessage() {
  return useContext(MessageContext);
}

type ToastProps = {
  message: Message;
  /** 하단 버튼 영역의 높이. 그 위에서부터 그린다. */
  base: number;
  /** base에서 알림까지의 거리 */
  gap: number;
};

/** 알림 하나. 둘레로 본문이 비치지 않게 바탕으로 덮는다. */
export function Toast({ message, base, gap }: ToastProps) {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const visible = useAnimatedValue(0);

  useEffect(() => {
    Animated.timing(visible, {
      toValue: message.leaving ? 0 : 1,
      duration: FADE_MS,
      useNativeDriver: true,
    }).start();
  }, [message.leaving, visible]);

  const rise = visible.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  const moves = !reduceMotion && !message.leaving;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.place, { bottom: base, opacity: visible }]}
    >
      <Fade height={space.s24} solid="bottom" />
      <View style={[styles.ground, { backgroundColor: colors.bg, paddingBottom: gap }]}>
        <Animated.View
          style={[
            styles.pill,
            floatingShadow(isDark),
            { backgroundColor: colors.raised, borderColor: colors.raisedLine },
            moves && { transform: [{ translateY: rise }] },
          ]}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Circle cx={12} cy={12} r={10} fill={colors.success} />
            <Path
              d="M7.6 12.3l3 3 5.8-6.2"
              fill="none"
              stroke={colors.raised}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <Text variant="label14" weight={600} numberOfLines={2} style={styles.text}>
            {message.text}
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0 },
  ground: { alignItems: 'center', paddingHorizontal: space.s24 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    minHeight: size.touchMin,
    paddingVertical: space.s10,
    paddingLeft: space.s14,
    paddingRight: space.s18,
    borderWidth: size.borderHairline,
    borderRadius: radius.r22,
  },
  text: { flexShrink: 1, textAlign: 'center' },
});
