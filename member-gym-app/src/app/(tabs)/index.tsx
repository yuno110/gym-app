import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { useCenters } from '../../centers/centers-provider';
import { TabScreen } from '../../centers/tab-screen';
import { Button } from '../../components/button';
import { EmptyState } from '../../components/empty-state';
import { Loading } from '../../components/loading';
import { Notice } from '../../components/notice';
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

  const failed = (title: string, retry: () => void) => (
    <EmptyState
      icon="cloudOff"
      title={title}
      description="연결을 확인한 뒤 다시 시도해 주세요."
      action={<Button kind="secondary" label="다시 시도" onPress={retry} />}
    />
  );

  return (
    <TabScreen title="수강권" read={{ query, failedTitle: '수강권을 불러오지 못했어요' }}>
      {view.kind === 'loading' && <Loading text="수강권을 불러오는 중" />}
      {view.kind === 'access-lost' && (
        <>
          <Notice
            kind="warn"
            title="이 센터를 이용할 수 없어요"
            description="내 센터 정보를 다시 불러오고 있어요."
          />
          <Loading text="센터를 확인하는 중" />
        </>
      )}
      {view.kind === 'centers-failed' && failed('센터 정보를 확인하지 못했어요', () => centers.refetch())}
      {view.kind === 'failed' && failed('수강권을 불러오지 못했어요', () => query.refetch())}
      {view.kind === 'empty' && (
        <EmptyState icon="ticket" title="보유한 수강권이 없어요. 센터에 문의해 주세요" />
      )}
      {view.kind === 'cards' && centers.data && (
        <PassCards key={center?.centerId} passes={view.passes} today={centers.data.today} />
      )}
    </TabScreen>
  );
}
