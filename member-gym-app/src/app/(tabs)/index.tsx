import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useState } from 'react';

import { useCenters } from '../../centers/centers-provider';
import { TabScreen } from '../../centers/tab-screen';
import { MyPasses } from '../../passes/my-passes';
import { memberQueries } from '../../queries/app-queries';

/** 수강권 탭. 글은 docs/member-app/copy.md의 C-01, F4-01, F5-01~06, F10을 따른다. */
export default function PassesScreen() {
  const { owner, query: centers, center } = useCenters();
  const query = useQuery({
    ...memberQueries.passes(owner, center?.centerId ?? ''),
    enabled: center !== null,
    // 다른 탭을 보는 동안에는 앱에 돌아와도 읽지 않고, 이 탭으로 오면 읽는다.
    subscribed: useIsFocused(),
  });
  const [topNotice, setTopNotice] = useState('');

  return (
    <TabScreen
      title="수강권"
      read={{ query, failedTitle: '수강권을 불러오지 못했어요' }}
      topKey={topNotice}
    >
      {center && centers.data && (
        <MyPasses
          key={center.centerId}
          center={center}
          today={centers.data.today}
          query={query}
          onTopNotice={setTopNotice}
        />
      )}
    </TabScreen>
  );
}
