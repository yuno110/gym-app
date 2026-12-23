import { useRef, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { usePendingCommand } from '../commands/current-commands';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { Text } from '../components/text';
import { space } from '../theme/sizes';
import type { Center } from './center-view';
import { PhoneButton } from './phone-button';

type Props = {
  center: Center;
  /** button은 확인창을 닫은 뒤 낭독 초점이 돌아갈 곳이다. */
  onDisconnect: (center: Center, button: RefObject<HostInstance | null>) => void;
};

/** 센터 관리의 등록한 센터 하나. 모양은 docs/member-app/design-system.md의 CenterCard다. */
export function CenterCard({ center, onDisconnect }: Props) {
  const { centerId, name, address, phone, openingHours, canDisconnect } = center;
  const button = useRef<HostInstance>(null);
  const pending = usePendingCommand(centerId) !== undefined;
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.info}>
          <Text variant="heading17">{name}</Text>
          <Text color="muted">{address}</Text>
          <View style={styles.phone}>
            <Text color="muted">{phone}</Text>
            <View style={styles.call}>
              <PhoneButton phone={phone} />
            </View>
          </View>
          <Text color="muted">{openingHours}</Text>
        </View>
        {canDisconnect && (
          <View>
            <Button
              small
              ref={button}
              kind="secondary"
              label="연결 끊기"
              disabled={pending}
              onPress={() => onDisconnect(center, button)}
            />
          </View>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s12 },
  info: { flex: 1, gap: space.s4 },
  phone: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  // 누르는 높이 44pt가 줄 사이를 벌리지 않게 위아래를 줄인다.
  call: { marginVertical: -space.s10 },
});
