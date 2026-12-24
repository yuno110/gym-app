import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getBody, getReadStatus, isRefreshing, type Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { PhoneButton } from '../centers/phone-button';
import { ReadBody } from '../centers/read-body';
import { Card } from '../components/card';
import { EmptyState } from '../components/empty-state';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { CloseBar, Screen } from '../components/screen';
import { Text } from '../components/text';
import { TextButton } from '../components/text-button';
import { useToast } from '../components/toast';
import { InboxRow } from '../inbox/inbox-row';
import {
  getDestination,
  isApproval,
  type Destination,
  type InboxItem,
} from '../inbox/inbox-view';
import { sendAllRead, sendRead } from '../inbox/send-read';
import { memberQueries } from '../queries/app-queries';
import { ACCESS_LOST, hasFailed } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import { space } from '../theme/sizes';

/** 갈 화면이 없는 알림을 읽는 동안 처리 중으로 보이는 가장 긴 시간. 답이 늦어도 더 막지 않는다. */
const BUSY_MS = 3_000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 누른 알림을 열 수 없는 까닭. turn은 같은 안내가 다시 떠도 맨 위로 올리기 위한 번호다. */
type Blocked = { turn: number; closed?: Center };

/**
 * 알림 내역(28). 고른 센터의 알림과 모든 센터의 등록 결과를 보이고, 누르면 읽음으로 바꾸고 관련 화면을 연다.
 * 글은 docs/member-app/copy.md의 F6-08~F6-14, F14-27을 따른다.
 */
export default function InboxScreen() {
  const router = useRouter();
  const showToast = useToast();
  const { offline } = useOffline();
  const { owner, query: centers, center, selectCenter } = useCenters();
  const centerId = center?.centerId ?? null;
  const query = useQuery({
    ...memberQueries.inbox(owner, centerId),
    // 고른 센터가 있는지 모르는 동안 등록 결과만 읽으면 알림이 없는 것처럼 보인다.
    enabled: centers.data !== undefined,
  });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [allFailed, setAllFailed] = useState(false);

  // 이 화면이 앞에 있을 때만 누름을 받고 이동한다. 두 번 눌러도 화면이 겹쳐 열리지 않는다.
  const here = useRef(false);
  const turns = useRef(0);
  useFocusEffect(
    useCallback(() => {
      here.current = true;
      return () => {
        here.current = false;
      };
    }, []),
  );
  // 앱을 켜 둔 사이 센터가 바뀌었을 수 있다. 받아 둔 09로 갈 곳을 정하지 않게 28과 함께 다시 읽는다.
  useEffect(() => void memberQueries.recheckCenters(owner), [owner]);
  // 읽지 않고 닫아도, 그사이 새로 온 알림이 있으면 종의 점이 켜지게 한다.
  useEffect(() => () => void memberQueries.refreshInbox(owner), [owner]);

  const go = (to: Exclude<Destination, { kind: 'stay' | 'not-active' | 'notice-closed' }>) => {
    here.current = false;
    switch (to.kind) {
      case 'home':
        selectCenter(to.centerId);
        return router.dismissTo('/');
      case 'classes':
        return router.dismissTo({ pathname: '/booking', params: to.day ? { day: to.day } : {} });
      case 'schedule':
        return router.dismissTo('/my');
      case 'passes':
        return router.dismissTo({ pathname: '/', params: to.passId ? { passId: to.passId } : {} });
      case 'notice': {
        const { announcementId } = to;
        return router.push({
          pathname: '/notices/[announcementId]',
          params: { announcementId, centerId: to.centerId },
        });
      }
    }
  };

  const open = async (item: InboxItem) => {
    if (!here.current) return;
    const turn = ++turns.current;
    const { notificationId } = item;
    const endBusy = () => setBusyId((now) => (now === notificationId ? null : now));
    const read = async () => {
      if (item.readAt === null) await sendRead(owner, item);
    };
    setBlocked(null);
    setAllFailed(false);

    let active = centers.data?.active ?? [];
    if (isApproval(item)) {
      setBusyId(notificationId);
      const fresh = await memberQueries.confirmCenters(owner);
      endBusy();
      // 확인하지 못했다는 안내는 화면 위에 나온다. 그사이 닫거나 다른 알림을 눌렀으면 이동하지 않는다.
      if (!fresh || !here.current || turn !== turns.current) return void read();
      active = fresh.active;
    }

    const to = getDestination(item, active);
    switch (to.kind) {
      case 'notice-closed':
        // 열지 못한 공지는 나중에 다시 열릴 수 있어 읽음으로 바꾸지 않는다.
        return setBlocked({ turn, closed: to.center });
      case 'not-active':
        setBlocked({ turn });
        return void read();
      case 'stay':
        setBusyId(notificationId);
        await Promise.race([read(), wait(BUSY_MS)]);
        return endBusy();
      default:
        void read();
        return go(to);
    }
  };

  const sendingAll = useRef(false);
  const readAll = async () => {
    if (sendingAll.current) return;
    sendingAll.current = true;
    setBlocked(null);
    setAllFailed(false);
    const done = await sendAllRead(owner, centerId);
    sendingAll.current = false;
    if (!done) setAllFailed(true);
    else if (here.current) showToast('모두 읽음으로 표시했어요');
  };

  const body = centers.data
    ? getBody(query, centers)
    : { kind: hasFailed(centers) ? ('failed' as const) : ('loading' as const) };
  const items = body.kind === 'ready' ? body.data : [];
  const allRead = items.every(({ readAt }) => readAt !== null);
  // 답을 잃었어도 다시 읽은 내역이 모두 읽음이면 실패가 아니다.
  const settled = query.isSuccess && !query.isFetching;
  const showAllFailed = allFailed && !allRead && settled;
  // 값을 남겨 두면 나중에 새 알림이 왔을 때 실패했다고 잘못 알린다.
  if (allFailed && body.kind === 'ready' && allRead && settled) setAllFailed(false);
  const { refreshing, notice } = getReadStatus({
    offline,
    centers,
    tab: {
      read: query,
      failedTitle: '알림을 불러오지 못했어요',
      accessLost: query.data === ACCESS_LOST,
    },
  });

  return (
    <Screen
      title="알림 내역"
      bar={<CloseBar onPress={() => router.back()} />}
      onRefresh={memberQueries.readAgain}
      topKey={[blocked?.turn, showAllFailed && 'all'].filter(Boolean).join()}
    >
      {notice && <Notice kind="warn" {...notice} />}
      {/* 09만 아직 읽는 중이면 보이지 않는다. 28이 먼저 온 뒤 카드가 잠깐 나타났다 사라지지 않게 한다. */}
      {refreshing && isRefreshing(query) && <RefreshingCard text="새로 확인하는 중" />}
      {showAllFailed && !notice && (
        <Notice
          kind="warn"
          title="모두 읽음으로 표시하지 못했어요"
          description="연결을 확인한 뒤 다시 시도해 주세요."
        />
      )}
      {blocked && !blocked.closed && (
        <Notice
          kind="info"
          title="이 센터는 지금 이용할 수 없어요"
          description="내 센터 목록을 확인해 주세요."
        />
      )}
      {blocked?.closed && (
        <Card>
          <Notice
            kind="info"
            title="지금은 이 공지를 볼 수 없어요"
            description="궁금한 점은 센터에 문의해 주세요."
          />
          <PhoneButton phone={blocked.closed.phone} label="센터에 전화 걸기" />
        </Card>
      )}

      {body.kind !== 'ready' && (
        <ReadBody
          kind={body.kind}
          loading="알림을 불러오는 중"
          failed="알림을 불러오지 못했어요"
        />
      )}
      {body.kind === 'ready' && items.length === 0 && (
        <EmptyState
          icon="bellBig"
          title="최근 알림이 없어요"
          action={<TextButton label="새로고침" onPress={memberQueries.readAgain} />}
        />
      )}
      {items.length > 0 && centers.data && (
        <>
          <View style={styles.head}>
            {center && (
              <Text variant="label14" color="muted" style={styles.scope}>
                {`${center.name} 알림과 모든 센터의 등록 결과`}
              </Text>
            )}
            <TextButton
              small
              label="모두 읽음"
              disabledReason={allRead ? '읽지 않은 알림이 없어요' : undefined}
              onPress={() => void readAll()}
            />
          </View>
          <View accessibilityRole="list" accessibilityLabel="알림 내역" style={styles.list}>
            {items.map((item) => (
              <InboxRow
                key={item.notificationId}
                item={item}
                today={centers.data.today}
                busy={item.notificationId === busyId}
                onPress={(pressed) => void open(pressed)}
              />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.s12,
    marginTop: -space.s12,
    paddingLeft: space.s4,
  },
  scope: { flex: 1, paddingVertical: space.s4 },
  list: { gap: space.s10, marginTop: -space.s12 },
});
