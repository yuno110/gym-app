import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type HostInstance,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { focusForReader } from './accessibility';
import { Fade } from './fade';
import { IconButton } from './icon-button';
import { useBottomSpace, useKeyboardVisible, useTabBarSpace } from './layout';
import { Text } from './text';
import { Toast, useToastMessage } from './toast';

type Props = {
  /** 상단 바에 앱 이름만 두고 확인하는 짧은 화면은 비운다. */
  title?: string;
  /** 제목을 보이지 않고 낭독에만 남긴다. */
  titleHidden?: boolean;
  /** 여러 화면으로 나뉜 절차의 지금 단계. 제목 바로 아래에 보인다. 예: 2 회원 정보 */
  step?: string;
  /** 제목 바로 아래의 설명 */
  lead?: string;
  /** 제목과 설명 사이에 두는 안내. 없으면 설명이 제목에 붙는다. */
  notice?: ReactNode;
  /** 상단 바의 내용. 하위 화면은 BackBar나 CloseBar, 탭 화면은 TabHeader를 쓴다. */
  bar?: ReactNode;
  children?: ReactNode;
  /** 화면 아래에 고정하는 버튼. 키보드가 떠 있는 동안에는 본문 끝에서 함께 스크롤된다. */
  footer?: ReactNode;
  /** 당겨서 새로고침. 진행 표시는 본문의 RefreshingCard가 맡는다. */
  onRefresh?: () => void;
  /** 떠 있는 하단 탭이 있는 화면 */
  hasTabBar?: boolean;
  /** 탭 화면은 가려져도 남아 있으므로 지금 보이는지 알려 준다. */
  active?: boolean;
  /** 이 값이 바뀌면 맨 위로 올린다. 보이지 않는 곳에 새 안내가 생겼을 때 쓴다. */
  topKey?: string;
};

/** 화면 틀: 상단 바 → 제목 → 본문(스크롤) → 하단 버튼. 모든 화면은 이 안에 내용을 넣는다. */
export function Screen({
  title,
  titleHidden = false,
  step,
  lead,
  notice,
  bar,
  children,
  footer,
  onRefresh,
  hasTabBar = false,
  active = true,
  topKey,
}: Props) {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  const footerBottom = useBottomSpace(space.s32);
  const plainBottom = useBottomSpace(space.s20);
  const tabBarSpace = useTabBarSpace();
  const keyboardVisible = useKeyboardVisible();
  // 작은 휴대폰에서도 누른 입력칸이 보이도록 키보드가 떠 있으면 버튼을 고정하지 않는다.
  const fixedFooter = keyboardVisible ? undefined : footer;
  const [footerHeight, setFooterHeight] = useState(0);
  const toast = useToastMessage();

  // 화면이 열리면 낭독은 상단 바가 아니라 제목에서 시작한다. 화면 전환이 끝나기를 잠깐 기다린다.
  const titleRef = useRef<HostInstance>(null);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => focusForReader(titleRef), 400);
    return () => clearTimeout(timer);
  }, [active]);

  const scrollRef = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (topKey) scrollRef.current?.scrollTo({ y: 0 });
  }, [topKey]);

  // 안드로이드는 가려진 화면의 내용이 짧아지면 스크롤 위치를 옛 자리에 두어, 돌아왔을 때 빈 곳이 보인다.
  // 내용이 짧아져 지금 위치가 끝을 넘으면 새 끝으로 옮긴다. 넘지 않으면 보던 위치 그대로다.
  const scrolled = useRef({ y: 0, height: 0 });
  const keepInside = (contentHeight: number) => {
    const end = Math.max(0, contentHeight - scrolled.current.height);
    if (scrolled.current.y > end) scrollRef.current?.scrollTo({ y: end, animated: false });
  };

  const toastGap = hasTabBar ? tabBarSpace + space.s12 : fixedFooter ? space.s4 : plainBottom;
  const contentBottom = hasTabBar ? tabBarSpace + space.s32 : fixedFooter ? space.s32 : footerBottom;
  // 알림이 떠 있는 동안에도 마지막 항목까지 볼 수 있게 알림 높이만큼 더 비운다.
  const toastRoom = toast ? size.touchMin + space.s24 : 0;

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.fill, { backgroundColor: colors.bg, paddingTop: top }]}
    >
      {/* 키보드가 뜨면 이 상자가 줄어든다. 결과 알림도 이 안에 둬야 키보드에 가리지 않는다. */}
      <View style={styles.fill}>
        <View style={styles.bar}>{bar}</View>
        <View style={styles.fill}>
          <ScrollView
            ref={scrollRef}
            style={styles.fill}
            contentContainerStyle={[styles.content, { paddingBottom: contentBottom + toastRoom }]}
            keyboardShouldPersistTaps="handled"
            onScroll={({ nativeEvent: { contentOffset, layoutMeasurement } }) => {
              scrolled.current = { y: contentOffset.y, height: layoutMeasurement.height };
            }}
            onContentSizeChange={(_width, height) => keepInside(height)}
            refreshControl={
              onRefresh && (
                <RefreshControl
                  refreshing={false}
                  onRefresh={onRefresh}
                  tintColor={colors.accentText}
                  colors={[colors.accentText]}
                  progressBackgroundColor={colors.surface}
                />
              )
            }
          >
            {title && (
              <View style={titleHidden ? styles.hidden : styles.head}>
                <Text ref={titleRef} variant="title24" accessibilityRole="header">
                  {title}
                </Text>
              </View>
            )}
            {step && (
              <Text
                weight={700}
                color="accentText"
                style={[styles.step, lead && !notice && styles.stepWithLead]}
              >
                {step}
              </Text>
            )}
            {notice}
            {lead && (
              <Text color="muted" style={[styles.lead, !notice && styles.leadUnderTitle]}>
                {lead}
              </Text>
            )}
            {children}
            {keyboardVisible && footer && <View style={styles.scrolledFooter}>{footer}</View>}
          </ScrollView>
          <View pointerEvents="none" style={styles.topFade}>
            <Fade height={space.s12} solid="top" />
          </View>
          {hasTabBar && (
            <View pointerEvents="none" style={styles.bottomCover}>
              <Fade height={space.s24} solid="bottom" />
              <View style={{ height: tabBarSpace, backgroundColor: colors.bg }} />
            </View>
          )}
        </View>
        {fixedFooter && (
          <View
            onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
            style={[styles.footer, { backgroundColor: colors.bg, paddingBottom: footerBottom }]}
          >
            <View pointerEvents="none" style={styles.footerFade}>
              <Fade height={space.s24} solid="bottom" />
            </View>
            {fixedFooter}
          </View>
        )}
        {toast && active && (
          <Toast key={toast.id} message={toast} base={fixedFooter ? footerHeight : 0} gap={toastGap} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/** 바탕 위 묶음 제목. 웹의 h2에 해당한다. */
export function SectionTitle({ children }: { children: string }) {
  return (
    <Text variant="heading18" accessibilityRole="header" style={styles.section}>
      {children}
    </Text>
  );
}

/** 로그인 화면의 상단 바. 뒤로 갈 곳이 없어 앱 이름만 둔다. */
export function BrandBar() {
  return (
    <Text variant="heading18" color="accentText" accessible={false} style={styles.brand}>
      gym-app
    </Text>
  );
}

/** 하위 화면의 상단 바. 막힌 화면은 onPress를 주지 않으면 자리만 비운다. */
export function BackBar({ onPress }: { onPress?: () => void }) {
  return onPress && <IconButton icon="back" label="뒤로" background="surface" onPress={onPress} />;
}

export function CloseBar({ label = '닫기', onPress }: { label?: string; onPress?: () => void }) {
  return (
    onPress && (
      <View style={styles.right}>
        <IconButton icon="close" label={label} onPress={onPress} />
      </View>
    )
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.barHeight,
    paddingLeft: space.s16,
    paddingRight: space.s6,
  },
  right: { marginLeft: 'auto' },
  brand: { paddingHorizontal: space.s4 },
  content: { paddingTop: space.s12, paddingHorizontal: space.s16, gap: space.s12 },
  head: { paddingTop: space.s8, paddingHorizontal: space.s4, paddingBottom: space.s4 },
  hidden: { position: 'absolute', width: 1, height: 1, overflow: 'hidden' },
  lead: { marginBottom: space.s6, paddingHorizontal: space.s4 },
  step: { marginTop: -space.s12, marginBottom: space.s6, paddingHorizontal: space.s4 },
  stepWithLead: { marginBottom: space.s2 },
  leadUnderTitle: { marginTop: -space.s12 },
  section: { marginTop: space.s12, paddingHorizontal: space.s6 },
  topFade: { position: 'absolute', left: 0, right: 0, top: 0 },
  bottomCover: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  footer: { paddingTop: space.s8, paddingHorizontal: space.s16, gap: space.s10 },
  scrolledFooter: { paddingTop: space.s8, gap: space.s10 },
  footerFade: { position: 'absolute', left: 0, right: 0, top: -space.s24 },
});
