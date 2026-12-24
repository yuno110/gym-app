import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getBody, getReadStatus, type Center } from '../../../centers/center-view';
import { useCenters } from '../../../centers/centers-provider';
import { ReadBody } from '../../../centers/read-body';
import { Loading } from '../../../components/loading';
import { Notice } from '../../../components/notice';
import { RefreshingCard } from '../../../components/refreshing';
import { BackBar, Screen } from '../../../components/screen';
import { HoldCard } from '../../../passes/hold-card';
import { canHold, PASS_GONE } from '../../../passes/hold-offer';
import { PassCard } from '../../../passes/pass-card';
import { getPassHead } from '../../../passes/pass-view';
import { useHoldChanges } from '../../../passes/use-hold-changes';
import { PassHistoryCard } from '../../../passes/pass-history';
import { memberQueries } from '../../../queries/app-queries';
import { ACCESS_LOST } from '../../../queries/member-queries';
import { useOffline } from '../../../session/use-offline';
import { space } from '../../../theme/sizes';

/** 목록을 금방 읽어도 돌아가는 까닭을 읽을 수 있게 안내를 보이는 시간 */
const NOTICE_MS = 1500;

/** 수강권 상세(17·18). 글은 docs/member-app/copy.md의 F10을 따른다. */
export default function PassScreen() {
  const { passId } = useLocalSearchParams<{ passId: string }>();
  const { query, center } = useCenters();
  if (!center || !query.data) return <Redirect href="/" />;
  return (
    <PassDetail
      key={center.centerId}
      center={center}
      passId={passId}
      today={query.data.today}
    />
  );
}

function PassDetail({
  center,
  passId,
  today,
}: {
  center: Center;
  passId: string;
  today: string;
}) {
  const router = useRouter();
  const { owner, query: centers } = useCenters();
  const { offline } = useOffline();
  const { centerId } = center;
  const passes = useQuery(memberQueries.passes(owner, centerId));
  const history = useQuery(memberQueries.passHistory(owner, centerId, passId));
  const [refused, setRefused] = useState(false);
  const { notices, topNotice, button, isBusy, overlays } = useHoldChanges({
    center,
    today,
    passes,
    passId,
    others: [history],
    onGone: () => setRefused(true),
  });

  const body = getBody(passes, centers);
  const pass =
    body.kind === 'ready' ? body.data.passes.find((item) => item.passId === passId) : undefined;
  const settled = passes.isSuccess && !passes.isFetching;
  // 센터가 회수했거나 종료일이 지나 목록에서 빠졌다. 목록을 새로 읽고 돌아간다.
  const gone =
    refused || history.data === ACCESS_LOST || (body.kind === 'ready' && settled && !pass);
  const readList = useEffectEvent(() => passes.refetch());
  useEffect(() => {
    if (!gone) return;
    let left = false;
    const seen = new Promise((resolve) => setTimeout(resolve, NOTICE_MS));
    void Promise.all([readList(), seen]).then(() => {
      if (!left) router.dismissTo('/');
    });
    return () => {
      left = true;
    };
  }, [gone, router]);

  const { refreshing, notice } = getReadStatus({
    offline,
    centers,
    tab: {
      read: passes,
      failedTitle: '수강권을 불러오지 못했어요',
      accessLost: passes.data === ACCESS_LOST,
    },
  });

  if (gone) {
    return (
      <Screen title={pass?.name}>
        <Notice
          kind="warn"
          title={PASS_GONE}
          description="수강권 목록을 새로 불러오고 있어요."
        />
        <Loading text="수강권을 불러오는 중" />
      </Screen>
    );
  }

  return (
    <Screen
      title={pass?.name ?? '수강권'}
      bar={<BackBar onPress={() => router.back()} />}
      onRefresh={memberQueries.readAgain}
      topKey={topNotice}
    >
      {notice && <Notice kind="warn" {...notice} />}
      {refreshing && <RefreshingCard text="새로 확인하는 중" />}
      {notices}
      {!pass && (
        <ReadBody
          kind={body.kind === 'ready' ? 'loading' : body.kind}
          loading="수강권을 불러오는 중"
          failed="수강권을 불러오지 못했어요"
        />
      )}
      {pass && body.kind === 'ready' && (
        <View style={styles.body}>
          <PassCard {...getPassHead(pass, today)} />
          {canHold(pass) && (
            <HoldCard
              pass={pass}
              managed={body.data.manageableHolds}
              center={center}
              today={today}
              busy={isBusy(passId)}
              renderButton={button}
            />
          )}
          <PassHistoryCard query={history} centers={centers} today={today} />
        </View>
      )}
      {overlays}
    </Screen>
  );
}

const styles = StyleSheet.create({ body: { gap: space.s12 } });
