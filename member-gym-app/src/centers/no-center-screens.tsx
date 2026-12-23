import { useRouter } from 'expo-router';
import { useState } from 'react';

import type { MyCenters } from '../../../contracts/generated/member';
import { Button } from '../components/button';
import { EmptyState } from '../components/empty-state';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { Screen, SectionTitle } from '../components/screen';
import { TabHeader } from '../components/tab-header';
import { memberQueries } from '../queries/app-queries';
import { useSessionState } from '../session/current-session';
import { useOffline } from '../session/use-offline';
import { getReadStatus } from './center-view';
import { useCenters } from './centers-provider';
import { RequestCard, type CardNotice } from './request-card';

// 지금 센터가 없어 하단 탭을 그릴 수 없을 때의 세 화면. 설정은 여기서도 열린다.
// 글은 docs/member-app/copy.md의 C-01~03, C-17, F4-01~03, 모양은 flows/flow-4-center.html을 따른다.

function NoCenterBar() {
  const router = useRouter();
  return <TabHeader onPressSettings={() => router.push('/settings')} />;
}

const finishedTexts = {
  signup: { title: '회원가입', notice: '가입이 완료됐어요' },
  reset: { title: '비밀번호 찾기', notice: '비밀번호를 바꿨어요' },
};

/** 09를 처음 읽는 중. 방금 가입하거나 비밀번호를 바꿨으면 그 결과부터 알린다. */
export function CentersLoadingScreen() {
  const state = useSessionState();
  const finished = state.kind === 'signed-in' && state.finished && finishedTexts[state.finished];
  return (
    <Screen title={finished ? finished.title : undefined} bar={finished ? undefined : <NoCenterBar />}>
      {finished && <Notice kind="ok" title={finished.notice} />}
      <Loading text="등록된 센터를 확인하는 중" />
    </Screen>
  );
}

/** 09를 한 번도 읽지 못했다. 센터가 없는 것으로 보이면 안 된다. */
export function CentersFailedScreen() {
  return (
    <Screen
      title="센터 정보를 확인하지 못했어요"
      bar={<NoCenterBar />}
      footer={<Button large label="다시 시도" onPress={memberQueries.readAgain} />}
    >
      <EmptyState
        icon="cloudOff"
        title="판정 보류"
        description="연결을 확인한 뒤 다시 시도해 주세요."
      />
    </Screen>
  );
}

/** 등록된 센터가 0곳. 센터를 찾으러 가거나 보낸 신청을 본다. */
export function NoCenterScreen({ requests }: Pick<MyCenters, 'requests'>) {
  const router = useRouter();
  const { query } = useCenters();
  const { offline } = useOffline();
  const [cardNotice, setCardNotice] = useState<CardNotice>(null);
  const { refreshing, notice } = getReadStatus({ offline, centers: query });
  const guide = '다니는 센터를 찾아 등록해 보세요';
  const hasRequests = requests.length > 0;

  return (
    <Screen
      title="등록된 센터가 없어요"
      topKey={cardNotice?.title}
      notice={
        (notice || refreshing || cardNotice) && (
          <>
            {notice && <Notice kind="warn" {...notice} />}
            {cardNotice && <Notice {...cardNotice} />}
            {refreshing && <RefreshingCard text="새로 확인하는 중" />}
          </>
        )
      }
      lead={hasRequests ? guide : undefined}
      bar={<NoCenterBar />}
      onRefresh={memberQueries.readAgain}
      footer={
        notice ? (
          <Button large label="다시 시도" onPress={memberQueries.readAgain} />
        ) : (
          <Button
            large
            kind={hasRequests ? 'secondary' : 'primary'}
            label="센터 검색"
            onPress={() => router.push('/centers')}
          />
        )
      }
    >
      {!hasRequests && <EmptyState invite icon="building" title={guide} />}
      {hasRequests && <SectionTitle>내 신청</SectionTitle>}
      {requests.map((request) => (
        <RequestCard
          key={request.joinRequestId}
          request={request}
          offline={offline}
          onNotice={setCardNotice}
        />
      ))}
    </Screen>
  );
}
