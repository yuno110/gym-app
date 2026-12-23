import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useAnimatedValue,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { focusForReader, useReduceMotion } from './accessibility';
import { Fade } from './fade';
import { IconButton } from './icon-button';
import { useBottomSpace } from './layout';
import { Text } from './text';

const MAX_HEIGHT = 770;
const MOVE_MS = 250;
/** 머리를 이만큼 끌어내리고 놓으면 닫는다. */
const CLOSE_DISTANCE = 80;

type Props = {
  visible: boolean;
  title: string;
  /** 닫기 버튼, 바깥 누름, 끌어내리기, 안드로이드 뒤로 가기가 모두 부른다. */
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** 처리 중이면 닫기·뒤로·끌어내리기를 막는다. */
  busy?: boolean;
  /** 이 값이 바뀌면 맨 위로 올린다. 보이지 않는 곳에 새 안내가 생겼을 때 쓴다. */
  topKey?: string;
  /** 닫은 뒤 낭독 초점이 돌아갈 곳. 보통 시트를 연 버튼이다. */
  returnFocusRef?: RefObject<HostInstance | null>;
};

/**
 * 아래에서 올라오는 시트. 높이는 내용만큼이고 최대 770pt다.
 * 시트 위에 확인창을 띄울 때는 ConfirmDialog를 children 안에 둔다. iOS는 시트 밖의 창을 함께 띄우지 못한다.
 */
export function BottomSheet({ visible, returnFocusRef, ...content }: Props) {
  const reduceMotion = useReduceMotion();
  const shown = useAnimatedValue(0);
  // 닫히는 움직임이 끝날 때까지 창을 남겨 둔다.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    Animated.timing(shown, {
      toValue: visible ? 1 : 0,
      duration: reduceMotion ? 0 : MOVE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished || visible) return;
      setMounted(false);
      if (returnFocusRef) setTimeout(() => focusForReader(returnFocusRef), 100);
    });
  }, [visible, mounted, reduceMotion, shown, returnFocusRef]);

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!content.busy) content.onClose();
      }}
    >
      <SafeAreaProvider>{mounted && <Sheet shown={shown} {...content} />}</SafeAreaProvider>
    </Modal>
  );
}

function Sheet({
  shown,
  title,
  onClose,
  children,
  footer,
  busy = false,
  topKey,
}: Omit<Props, 'visible' | 'returnFocusRef'> & { shown: Animated.Value }) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const bottom = useBottomSpace(space.s32);
  const dragged = useAnimatedValue(0);
  const dragStart = useRef(0);

  const titleRef = useRef<HostInstance>(null);
  useEffect(() => {
    const timer = setTimeout(() => focusForReader(titleRef), MOVE_MS + 100);
    return () => clearTimeout(timer);
  }, []);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (topKey) scrollRef.current?.scrollTo({ y: 0 });
  }, [topKey]);

  const settle = () =>
    Animated.timing(dragged, { toValue: 0, duration: 150, useNativeDriver: true }).start();
  const slide = shown.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill} accessibilityViewIsModal>
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: shown }]}
      >
        {/* 바깥 누름. 낭독기에서는 닫기 버튼을 쓴다. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          disabled={busy}
          onPress={onClose}
          style={styles.fill}
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { backgroundColor: colors.bg, maxHeight: Math.min(MAX_HEIGHT, height - top - space.s24) },
          { transform: [{ translateY: Animated.add(slide, dragged) }] },
        ]}
      >
        <View
          style={styles.head}
          onStartShouldSetResponderCapture={(event) => {
            dragStart.current = event.nativeEvent.pageY;
            return false;
          }}
          onMoveShouldSetResponder={(event) =>
            !busy && event.nativeEvent.pageY - dragStart.current > 8
          }
          onResponderMove={(event) =>
            dragged.setValue(Math.max(0, event.nativeEvent.pageY - dragStart.current))
          }
          onResponderRelease={(event) => {
            if (event.nativeEvent.pageY - dragStart.current > CLOSE_DISTANCE) onClose();
            else settle();
          }}
          onResponderTerminate={settle}
        >
          <Text ref={titleRef} variant="title26" accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {/* 처리 중에 닫기가 빠져도 자리는 남겨 시트가 움직이지 않는다. */}
          <View style={styles.close}>
            {!busy && <IconButton icon="close" label="닫기" onPress={onClose} />}
          </View>
        </View>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.body,
            { paddingBottom: footer ? space.s32 : bottom },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer && (
          <View style={[styles.footer, { paddingBottom: bottom }]}>
            <View pointerEvents="none" style={styles.footerFade}>
              <Fade height={space.s24} solid="bottom" />
            </View>
            {footer}
          </View>
        )}
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: {
    position: 'relative',
    marginTop: 'auto',
    // 키보드가 떠서 자리가 모자라면 시트가 줄고 본문이 스크롤된다.
    flexShrink: 1,
    borderTopLeftRadius: radius.r28,
    borderTopRightRadius: radius.r28,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.s8,
    paddingTop: space.s24,
    paddingLeft: space.s24,
    paddingRight: space.s10,
    paddingBottom: space.s16,
  },
  title: { flex: 1 },
  close: { minWidth: size.touchMin, minHeight: size.touchMin, marginTop: -space.s4 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: space.s16, gap: space.s12 },
  footer: { paddingTop: space.s8, paddingHorizontal: space.s16, gap: space.s10 },
  footerFade: { position: 'absolute', left: 0, right: 0, top: -space.s24 },
});
