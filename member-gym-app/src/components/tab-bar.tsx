import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, View } from 'react-native';

import { floatingShadow, radius, size, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Icon, type IconName } from './icon';
import { useBottomSpace } from './layout';
import { Text } from './text';
import { Touchable } from './touchable';

/** 하단 탭의 순서와 이름. 왼쪽 이름은 src/app/(tabs)/의 파일 이름이다. */
export const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: '수강권', icon: 'tabPass' },
  booking: { label: '수업예약', icon: 'tabClass' },
  notices: { label: '공지사항', icon: 'tabNotice' },
  my: { label: '마이페이지', icon: 'tabMy' },
};

/** 화면 아래에 떠 있는 둥근 하단 탭 */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { colors, isDark } = useTheme();
  const bottom = useBottomSpace(space.s20);
  const current = state.routes[state.index].key;

  return (
    <View
      style={[
        styles.bar,
        floatingShadow(isDark),
        { bottom, backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      {state.routes.map(({ key, name }) => {
        const { label, icon } = TABS[name];
        const selected = key === current;
        const color = selected ? 'accentText' : 'muted';
        return (
          <Touchable
            key={key}
            accessibilityLabel={selected ? `${label}, 현재 페이지` : label}
            onPress={() => navigateToTab(key)}
            background={selected ? 'accentSoft' : undefined}
            style={styles.tab}
          >
            <Icon name={icon} color={color} />
            <Text variant="caption12" weight={selected ? 700 : 500} color={color}>
              {label}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: space.s16,
    right: space.s16,
    flexDirection: 'row',
    padding: space.s6,
    borderWidth: size.borderHairline,
    borderRadius: radius.r30,
  },
  tab: {
    flex: 1,
    minHeight: size.tabHeight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: radius.r24,
  },
});
