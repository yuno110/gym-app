import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { PhoneButton } from '../centers/phone-button';
import { Button } from '../components/button';
import { EmptyState } from '../components/empty-state';
import { Loading } from '../components/loading';
import { memberQueries } from '../queries/app-queries';
import { hasFailed } from '../queries/member-queries';
import { space } from '../theme/sizes';

/** 센터가 새 예약을 받지 않는 동안의 수업예약 탭. 글은 docs/member-app/copy.md의 F14-08~F14-12를 따른다. */
export function ClassesClosed({ center }: { center: Center }) {
  const router = useRouter();
  const { owner } = useCenters();
  const query = useQuery({
    ...memberQueries.upcoming(owner, center.centerId),
    subscribed: useIsFocused(),
  });
  if (query.data === undefined && !hasFailed(query)) return <Loading text="내 일정을 불러오는 중" />;

  // 예정된 일정이 없는 것이 분명할 때만 마이페이지 안내를 뺀다.
  const none = Array.isArray(query.data) && query.data.length === 0;
  const contact = '궁금한 점은 센터에 문의해 주세요.';
  return (
    <EmptyState
      icon="tabClass"
      title="지금은 새 예약을 받지 않아요"
      description={
        none
          ? contact
          : `이미 예약했거나 대기 중인 수업은 그대로 있어요. 마이페이지에서 보고 취소할 수 있어요. ${contact}`
      }
      action={
        <View style={styles.actions}>
          {!none && (
            <Button kind="secondary" label="내 일정 보기" onPress={() => router.navigate('/my')} />
          )}
          <PhoneButton phone={center.phone} label="센터에 전화 걸기" />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({ actions: { gap: space.s8 } });
