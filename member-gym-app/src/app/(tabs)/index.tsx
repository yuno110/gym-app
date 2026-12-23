import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { useCenters } from '../../centers/centers-provider';
import { ReadBody } from '../../centers/read-body';
import { TabScreen } from '../../centers/tab-screen';
import { EmptyState } from '../../components/empty-state';
import { PassCards } from '../../passes/pass-cards';
import { getPassesView } from '../../passes/pass-view';
import { memberQueries } from '../../queries/app-queries';

/** 수강권 탭. 글은 docs/member-app/copy.md의 C-01, F4-01, F5-01~06을 따른다. */
export default function PassesScreen() {
  const { owner, query: centers, center } = useCenters();
  const query = useQuery({
    ...memberQueries.passes(owner, center?.centerId ?? ''),
    enabled: center !== null,
    // 다른 탭을 보는 동안에는 앱에 돌아와도 읽지 않고, 이 탭으로 오면 읽는다.
    subscribed: useIsFocused(),
  });
  const view = getPassesView(query, centers);

  return (
    <TabScreen title="수강권" read={{ query, failedTitle: '수강권을 불러오지 못했어요' }}>
      {view.kind === 'empty' && (
        <EmptyState icon="ticket" title="보유한 수강권이 없어요. 센터에 문의해 주세요" />
      )}
      {view.kind === 'cards' && centers.data && (
        <PassCards key={center?.centerId} passes={view.passes} today={centers.data.today} />
      )}
      {view.kind !== 'empty' && view.kind !== 'cards' && (
        <ReadBody
          kind={view.kind}
          loading="수강권을 불러오는 중"
          failed="수강권을 불러오지 못했어요"
        />
      )}
    </TabScreen>
  );
}
