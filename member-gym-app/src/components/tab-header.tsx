import type { Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { BrandBar } from './screen';
import { Text } from './text';
import { Touchable } from './touchable';

type Props = {
  /** 지금 센터의 이름. 없으면 그 자리에 앱 이름을 둔다. */
  centerName?: string;
  centerMenuOpen?: boolean;
  onPressCenter?: () => void;
  centerRef?: Ref<HostInstance>;
  /** 읽지 않은 알림이 있으면 종에 점을 단다. */
  unread: boolean;
  onPressBell: () => void;
  onPressSettings: () => void;
};

/** 탭 화면과 센터 없음 화면의 상단 바: 센터 이름, 종, 설정 */
export function TabHeader({
  centerName,
  centerMenuOpen = false,
  onPressCenter,
  centerRef,
  unread,
  onPressBell,
  onPressSettings,
}: Props) {
  const { colors } = useTheme();
  return (
    <>
      {centerName ? (
        <Touchable
          ref={centerRef}
          accessibilityLabel={`센터 선택, 현재 ${centerName}`}
          accessibilityState={{ expanded: centerMenuOpen }}
          onPress={onPressCenter}
          background="surface"
          pressedBackground="fillPressed"
          style={styles.center}
        >
          <Text variant="body16" style={styles.centerName}>
            {centerName}
          </Text>
          <Icon name="down" size={20} />
        </Touchable>
      ) : (
        <BrandBar />
      )}
      <View style={styles.right}>
        <View>
          <IconButton
            icon="bell"
            label={unread ? '알림, 읽지 않은 알림 있음' : '알림'}
            onPress={onPressBell}
          />
          {unread && (
            <View
              pointerEvents="none"
              style={[styles.dot, { backgroundColor: colors.warn, borderColor: colors.bg }]}
            />
          )}
        </View>
        <IconButton icon="gear" label="설정" onPress={onPressSettings} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  center: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingLeft: space.s18,
    paddingRight: space.s12,
    borderRadius: radius.full,
  },
  centerName: { flexShrink: 1 },
  dot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 12,
    height: 12,
    borderWidth: 2,
    borderRadius: 6,
  },
  right: { flexDirection: 'row', marginLeft: 'auto' },
});
