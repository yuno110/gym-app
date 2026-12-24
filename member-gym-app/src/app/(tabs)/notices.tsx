import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';

import { getBody } from '../../centers/center-view';
import { useCenters } from '../../centers/centers-provider';
import { ReadBody } from '../../centers/read-body';
import { TabScreen } from '../../centers/tab-screen';
import { NoticeList } from '../../notices/notice-list';
import { NoticesClosed } from '../../notices/notices-closed';
import { memberQueries } from '../../queries/app-queries';
import { NOTICES_CLOSED } from '../../queries/member-queries';

/** 공지사항 탭(26). 글은 docs/member-app/copy.md의 F11을 따른다. */
export default function NoticesScreen() {
  const router = useRouter();
  const { owner, query: centers, center } = useCenters();
  const query = useQuery({
    ...memberQueries.notices(owner, center?.centerId ?? ''),
    enabled: center?.canReadAnnouncements === true,
    subscribed: useIsFocused(),
  });
  if (!center || !centers.data) return <TabScreen title="공지사항" />;

  // 26을 읽는 사이에 닫혔으면 09를 다시 읽기 전이라도 닫힌 것으로 보인다.
  if (!center.canReadAnnouncements || query.data === NOTICES_CLOSED) {
    return (
      <TabScreen title="공지사항">
        <NoticesClosed center={center} />
      </TabScreen>
    );
  }

  const { centerId } = center;
  const body = getBody({ ...query, data: query.data }, centers);
  return (
    <TabScreen title="공지사항" read={{ query, failedTitle: '공지를 불러오지 못했어요' }}>
      {body.kind === 'ready' ? (
        <NoticeList
          notices={body.data}
          today={centers.data.today}
          onOpen={(announcementId) =>
            router.push({
              pathname: '/notices/[announcementId]',
              params: { announcementId, centerId },
            })
          }
        />
      ) : (
        <ReadBody
          kind={body.kind}
          loading="공지를 불러오는 중"
          failed="공지를 불러오지 못했어요"
        />
      )}
    </TabScreen>
  );
}
