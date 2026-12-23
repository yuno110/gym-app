import type { Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { radius, space } from '../theme/sizes';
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
  /** 없으면 종은 눌리지 않는다. */
  onPressBell?: () => void;
  onPressSettings: () => void;
};

/** 탭 화면과 센터 없음 화면의 상단 바: 센터 이름, 종, 설정 */
export function TabHeader({
  centerName,
  centerMenuOpen = false,
  onPressCenter,
  centerRef,
  onPressBell,
  onPressSettings,
}: Props) {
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
        <IconButton icon="bell" label="알림" disabled={!onPressBell} onPress={onPressBell} />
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
  right: { flexDirection: 'row', marginLeft: 'auto' },
});
