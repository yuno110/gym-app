import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, type HostInstance } from 'react-native';

import { getReadStatus } from '../../centers/center-view';
import { useCenters } from '../../centers/centers-provider';
import { ConsentSheet } from '../../centers/consent-sheet';
import {
  getCheckingNotice,
  getDetailNotices,
  getJoinButton,
  resultDenied,
  type FoundCenter,
} from '../../centers/join-view';
import { SearchFailed } from '../../centers/search-failed';
import { commands, usePendingCommand } from '../../commands/current-commands';
import { Button } from '../../components/button';
import { Card, LabelValue } from '../../components/card';
import { Loading } from '../../components/loading';
import { Notice } from '../../components/notice';
import { RefreshingCard } from '../../components/refreshing';
import { BackBar, Screen } from '../../components/screen';
import { Text } from '../../components/text';
import { TextButton } from '../../components/text-button';
import { useToast } from '../../components/toast';
import { centerShareTermsQuery, memberQueries, queryClient } from '../../queries/app-queries';
import { hasFailed } from '../../queries/member-queries';
import { useOffline } from '../../session/use-offline';

/**
 * 센터 상세와 등록 신청(06). 05는 한 곳만 읽을 수 없어 전체 목록에서 찾는다.
 * 글은 docs/member-app/copy.md의 F4-15~F4-33, F4-37·F4-38을 따른다.
 */
export default function CenterDetailScreen() {
  const { centerId, name } = useLocalSearchParams<{ centerId: string; name?: string }>();
  const router = useRouter();
  const showToast = useToast();
  const { owner, query: centers } = useCenters();
  const { offline } = useOffline();
  const query = useQuery(memberQueries.search(owner, ''));
  const center = query.data?.find((item) => item.centerId === centerId);

  const [sheet, setSheet] = useState<'open' | 'terms-changed' | null>(null);
  /** 이 화면에서 보낸 신청의 결과 */
  const [result, setResult] = useState<'not-applied' | 'done' | 'denied' | null>(null);
  const joinButton = useRef<HostInstance>(null);
  const pending = usePendingCommand(centerId);
  const joining = pending?.command.operation === 'request_join' ? pending.phase : undefined;
  const checking = joining && getCheckingNotice(joining);

  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  // 새로 읽은 목록에 없으면 더 볼 수 없는 센터다. 신청의 결과를 확인하는 동안은 기다린다.
  const gone = query.isSuccess && !query.isFetching && !center && !joining;
  useEffect(() => {
    if (gone) router.dismissTo({ pathname: '/centers', params: { gone: '1' } });
  }, [gone, router]);

  async function apply(termId: string) {
    setResult(null);
    const outcome = await commands.run(owner, {
      operation: 'request_join',
      centerId,
      input: { termId },
    });
    if (outcome.kind === 'done' && outcome.refreshed) showToast('신청 완료');
    if (!onScreen.current || outcome.kind === 'dropped') return;

    if (outcome.kind === 'rejected' && outcome.code === 'TERMS_CHANGED') {
      queryClient.removeQueries({ queryKey: centerShareTermsQuery.queryKey });
      setSheet('terms-changed');
      return;
    }
    setSheet(null);
    if (outcome.kind === 'rejected' || outcome.kind === 'expired') setResult('not-applied');
    else if (outcome.kind === 'denied') setResult('denied');
    else if (outcome.refreshed) router.dismissTo('/centers');
    else setResult('done');
  }

  const bar = <BackBar onPress={() => router.back()} />;

  if (result === 'denied') {
    return (
      <Screen
        title={center?.name ?? name}
        bar={bar}
        footer={<Button large label="확인" onPress={() => router.dismissTo('/')} />}
      >
        <Notice {...resultDenied} />
      </Screen>
    );
  }
  if (!center) {
    return (
      <Screen title={name} bar={bar} onRefresh={memberQueries.readAgain}>
        {hasFailed(query) ? <SearchFailed /> : <Loading text="센터를 찾는 중" />}
      </Screen>
    );
  }

  // 신청은 됐는데 최신 상태를 읽지 못했다. 그 뒤에 읽었으면 평소 모습으로 돌아간다.
  const doneButStale = result === 'done' && (hasFailed(query) || hasFailed(centers));
  const { refreshing, notice } = getReadStatus({
    offline,
    centers,
    tab: { read: query, failedTitle: '센터 목록을 불러오지 못했어요', accessLost: false },
  });
  const showsReadNotice = notice && (offline || !doneButStale);

  return (
    <Screen
      title={center.name}
      bar={bar}
      onRefresh={memberQueries.readAgain}
      topKey={[checking?.title, checking?.description, result, doneButStale].join()}
      footer={
        doneButStale ? (
          <Button
            large
            kind="secondary"
            label="상태 다시 확인"
            onPress={memberQueries.readAgain}
          />
        ) : checking ? (
          <Button
            large
            label="결과 확인"
            busy={joining === 'checking'}
            onPress={commands.wakeUp}
          />
        ) : (
          <Button
            large
            ref={joinButton}
            {...getJoinButton(center)}
            onPress={() => setSheet('open')}
          />
        )
      }
    >
      {showsReadNotice && <Notice kind="warn" {...notice} />}
      {doneButStale && (
        <Notice
          kind="warn"
          title="신청 완료 · 상태 다시 확인"
          description="신청은 완료됐어요. 최신 상태를 불러오지 못했어요."
        />
      )}
      {checking && <Notice {...checking} />}
      {!checking &&
        !doneButStale &&
        getDetailNotices(center, result === 'not-applied').map((item) => (
          <Notice key={item.title} {...item} />
        ))}
      {refreshing && <RefreshingCard text="새로 확인하는 중" />}
      <CenterInfo {...center} />
      <ConsentSheet
        visible={sheet !== null && !checking}
        centerName={center.name}
        changed={sheet === 'terms-changed'}
        busy={joining !== undefined}
        offline={offline}
        onApply={apply}
        onClose={() => setSheet(null)}
        returnFocusRef={joinButton}
      />
    </Screen>
  );
}

function CenterInfo({ address, phone, openingHours, description }: FoundCenter) {
  const call = () => {
    Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() =>
      console.warn('전화 앱을 열지 못했어요.'),
    );
  };
  return (
    <>
      <Card content="values">
        <LabelValue label="주소" value={address} />
        <LabelValue
          label="전화"
          value={phone}
          action={<TextButton label="전화 걸기" onPress={call} />}
        />
        <LabelValue label="운영 시간" value={openingHours} />
      </Card>
      <Card title="소개">
        <Text>{description}</Text>
      </Card>
    </>
  );
}
