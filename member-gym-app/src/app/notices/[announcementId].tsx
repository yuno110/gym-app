import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { getReadStatus, type Center } from '../../centers/center-view';
import { useCenters } from '../../centers/centers-provider';
import { ReadBody, ReadFailed } from '../../centers/read-body';
import { Card } from '../../components/card';
import { Loading } from '../../components/loading';
import { Notice } from '../../components/notice';
import { RefreshingCard } from '../../components/refreshing';
import { BackBar, Screen } from '../../components/screen';
import { StatusChip } from '../../components/status-chip';
import { Text } from '../../components/text';
import { koreanDateLabel } from '../../dates/calendar';
import { getNoticeView } from '../../notices/notice-view';
import { NoticesClosed } from '../../notices/notices-closed';
import { memberQueries } from '../../queries/app-queries';
import { useOffline } from '../../session/use-offline';
import { space } from '../../theme/sizes';

/**
 * 공지 상세(27). 센터와 공지 번호로 열고, 뒤로 가면 연 화면으로 돌아간다.
 * 글은 docs/member-app/copy.md의 F11을 따른다.
 */
export default function NoticeScreen() {
  const { announcementId, centerId } = useLocalSearchParams<{
    announcementId: string;
    centerId: string;
  }>();
  const router = useRouter();
  const { query } = useCenters();
  const center = query.data?.active.find((item) => item.centerId === centerId);
  // 이 센터를 더 이용할 수 없다. 남은 센터의 첫 화면이나 센터 없음 화면으로 간다.
  const lost = !center;
  useEffect(() => {
    if (lost) router.dismissTo('/');
  }, [lost, router]);
  if (!center || !query.data) return null;
  return <NoticeDetail center={center} announcementId={announcementId} today={query.data.today} />;
}

function NoticeDetail({
  center,
  announcementId,
  today,
}: {
  center: Center;
  announcementId: string;
  today: string;
}) {
  const router = useRouter();
  const { owner, query: centers } = useCenters();
  const { offline } = useOffline();
  const { centerId, canReadAnnouncements: open } = center;
  const query = useQuery({
    ...memberQueries.notice(owner, centerId, announcementId),
    enabled: open,
  });
  const view = getNoticeView(query, centers);
  const gone = view.kind === 'deleted' || view.kind === 'denied';
  // 볼 수 없는 공지면 목록을 새로 읽는다. 평소에는 받아 둔 목록의 제목만 쓴다.
  const list = useQuery({ ...memberQueries.notices(owner, centerId), enabled: open && gone });
  const listed = Array.isArray(list.data)
    ? list.data.find((item) => item.announcementId === announcementId)
    : undefined;

  const bar = <BackBar onPress={() => router.back()} />;
  const { refreshing, notice } = getReadStatus({
    offline,
    centers,
    tab: open
      ? {
          read: query,
          failedTitle: '공지를 불러오지 못했어요',
          accessLost: typeof query.data === 'string',
        }
      : undefined,
  });
  const status = (
    <>
      {notice && <Notice kind="warn" {...notice} />}
      {refreshing && <RefreshingCard text="새로 확인하는 중" />}
    </>
  );

  if (open && view.kind === 'ready') {
    const { title, body, isPinned, publishedAt } = view.data;
    return (
      <Screen title={title} bar={bar} onRefresh={memberQueries.readAgain}>
        <View style={styles.meta}>
          {isPinned && <StatusChip label="고정" />}
          <Text color="muted">{koreanDateLabel(publishedAt, today)}</Text>
        </View>
        {status}
        <Card>
          {/* 서식 없는 글자로만 보인다. 줄바꿈과 공백은 저장한 그대로다. */}
          <Text variant="body16" weight={400} style={styles.body}>
            {body}
          </Text>
        </Card>
      </Screen>
    );
  }

  const listRead =
    list.isSuccess && !list.isFetching ? '공지 목록을 새로 불러왔어요.' : undefined;
  return (
    <Screen
      title={(view.kind === 'loading' && listed?.title) || '공지'}
      bar={bar}
      onRefresh={memberQueries.readAgain}
    >
      {status}
      {!open || view.kind === 'closed' ? (
        <NoticesClosed center={center} />
      ) : view.kind === 'checking' ? (
        <Loading text="공지를 확인하는 중" />
      ) : view.kind === 'unconfirmed' ? (
        <ReadFailed title="공지를 확인하지 못했어요" />
      ) : view.kind === 'denied' ? (
        <Notice kind="warn" title="이 공지를 볼 수 없어요" description={listRead} />
      ) : view.kind === 'deleted' ? (
        <Notice kind="info" title="삭제된 공지예요" description={listRead} />
      ) : view.kind === 'ready' ? null : (
        <ReadBody
          kind={view.kind}
          loading="공지를 불러오는 중"
          failed="공지를 불러오지 못했어요"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    marginTop: -space.s8,
    marginBottom: space.s6,
    paddingHorizontal: space.s4,
  },
  body: { lineHeight: 26 },
});
