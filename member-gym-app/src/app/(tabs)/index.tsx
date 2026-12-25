import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

import { useCenters } from '../../centers/centers-provider';
import { TabScreen } from '../../centers/tab-screen';
import { MyPasses } from '../../passes/my-passes';
import { isPassSettled } from '../../passes/pass-view';
import { memberQueries } from '../../queries/app-queries';

/** 수강권 탭. 글은 docs/member-app/copy.md의 C-01, F4-01, F5-01~06, F10을 따른다. */
export default function PassesScreen() {
  const { owner, query: centers, center } = useCenters();
  const focused = useIsFocused();
  const query = useQuery({
    ...memberQueries.passes(owner, center?.centerId ?? ''),
    enabled: center !== null,
    // 다른 탭을 보는 동안에는 앱에 돌아와도 읽지 않고, 이 탭으로 오면 읽는다.
    subscribed: focused,
  });
  const [topNotice, setTopNotice] = useState('');
  // 알림에서 온 수강권. 그 카드가 보이게 넘기고, 다시 읽어 카드가 있는지 알게 되면 지운다.
  const { passId } = useLocalSearchParams<{ passId?: string }>();
  const navigation = useNavigation();
  const passSettled = passId !== undefined && focused && isPassSettled(query, passId);
  useEffect(() => {
    if (passSettled) navigation.setParams({ passId: undefined } as never);
  }, [passSettled, navigation]);

  return (
    <TabScreen
      title="수강권"
      read={{ query, failedTitle: '수강권을 불러오지 못했어요' }}
      topKey={passId ?? topNotice}
    >
      {center && centers.data && (
        <MyPasses
          key={center.centerId}
          center={center}
          today={centers.data.today}
          query={query}
          showPassId={passId}
          onTopNotice={setTopNotice}
        />
      )}
    </TabScreen>
  );
}
