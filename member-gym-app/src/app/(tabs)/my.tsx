import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useState } from 'react';

import { useCenters } from '../../centers/centers-provider';
import { TabScreen } from '../../centers/tab-screen';
import { MySchedule } from '../../my/my-schedule';
import { memberQueries } from '../../queries/app-queries';
import { hasFailed } from '../../queries/member-queries';

/** 마이페이지 탭 */
export default function MyScreen() {
  const { owner, query: centers, center } = useCenters();
  const [topKey, setTopKey] = useState('');
  const query = useQuery({
    ...memberQueries.upcoming(owner, center?.centerId ?? ''),
    enabled: center !== null,
    subscribed: useIsFocused(),
  });
  // 16은 09를 먼저 읽는다. 09를 읽지 못해 함께 실패했으면 그 까닭을 알린다.
  const centersFailed = hasFailed(centers);

  return (
    <TabScreen
      title="마이페이지"
      titleHidden
      read={{
        query,
        failedTitle: centersFailed ? '센터 정보를 확인하지 못했어요' : '내 일정을 불러오지 못했어요',
        // 정지된 센터에서는 09를 읽기 전까지 취소도 막힌다.
        ...(centersFailed &&
          center?.canBrowseClasses === false && {
            failedDescription: '확인한 뒤에 예약을 취소할 수 있어요. 다시 시도해 주세요.',
          }),
      }}
      topKey={topKey}
    >
      {center && centers.data && (
        <MySchedule
          key={center.centerId}
          center={center}
          today={centers.data.today}
          query={query}
          onTopNotice={setTopKey}
        />
      )}
    </TabScreen>
  );
}
