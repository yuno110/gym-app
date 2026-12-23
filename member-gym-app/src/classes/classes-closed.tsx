import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { Center } from '../centers/center-view';
import { PhoneButton } from '../centers/phone-button';
import { Button } from '../components/button';
import { EmptyState } from '../components/empty-state';
import { space } from '../theme/sizes';

/** 센터가 새 예약을 받지 않는 동안의 수업예약 탭. 글은 docs/member-app/copy.md의 F14-08~F14-12를 따른다. */
export function ClassesClosed({ center }: { center: Center }) {
  const router = useRouter();
  return (
    <EmptyState
      icon="tabClass"
      title="지금은 새 예약을 받지 않아요"
      description="이미 예약했거나 대기 중인 수업은 그대로 있어요. 마이페이지에서 보고 취소할 수 있어요. 궁금한 점은 센터에 문의해 주세요."
      action={
        <View style={styles.actions}>
          <Button kind="secondary" label="내 일정 보기" onPress={() => router.navigate('/my')} />
          <PhoneButton phone={center.phone} label="센터에 전화 걸기" />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({ actions: { gap: space.s8 } });
