import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useState } from 'react';

import { useCenters } from '../centers/centers-provider';
import { commands, usePendingHolds } from '../commands/current-commands';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { useToast } from '../components/toast';
import { memberQueries } from '../queries/app-queries';
import {
  getHoldCheckingNotice,
  getHoldStaleNotice,
  holdDoneTexts,
  type HoldOperation,
} from './hold-offer';

type Options = {
  centerId: string;
  /** 한 수강권의 화면이면 그 수강권. 없으면 센터의 모든 수강권이다. */
  passId?: string;
  /** 최신 상태인지 볼, 이 화면의 조회 */
  reads: UseQueryResult<unknown>[];
  /** 최신 상태까지 읽어 완료를 알렸다. */
  onSettled?: () => void;
};

/** 보낸 홀딩 변경의 결과를 아직 모르거나, 처리됐지만 최신 상태를 읽지 못했음을 알린다. */
export function useHoldStatus({ centerId, passId, reads, onSettled }: Options) {
  const { query: centers } = useCenters();
  const showToast = useToast();
  const pending = usePendingHolds(centerId).filter(
    ({ hold }) => passId === undefined || hold?.passId === passId,
  );
  const checking = pending.map(getHoldCheckingNotice).find((notice) => notice !== null);

  const [stale, setStale] = useState<HoldOperation | null>(null);
  const all = [centers, ...reads];
  const caughtUp = stale !== null && all.every((read) => read.isSuccess && !read.isFetching);
  const settle = useEffectEvent(() => {
    if (stale) showToast(holdDoneTexts[stale]);
    setStale(null);
    onSettled?.();
  });
  useEffect(() => {
    if (caughtUp) settle();
  }, [caughtUp]);
  const staleNotice = stale && getHoldStaleNotice(stale);

  return {
    notices: (
      <>
        {checking?.kind === 'info' && <Notice {...checking} />}
        {checking?.kind === 'warn' && (
          <Card>
            <Notice {...checking} />
            <Button label="결과 확인" onPress={commands.wakeUp} />
          </Card>
        )}
        {staleNotice && (
          <Card>
            <Notice {...staleNotice} />
            <Button
              kind="secondary"
              label="상태 다시 확인"
              busy={all.some((read) => read.isFetching)}
              onPress={memberQueries.readAgain}
            />
          </Card>
        )}
      </>
    ),
    topNotice: [checking?.title, staleNotice?.title].filter(Boolean).join(),
    /** 답을 잃어 결과를 확인하는 중이다. 확인창 대신 위의 안내가 알린다. */
    isChecking: checking !== undefined,
    isStale: stale !== null,
    /** 결과를 아직 모르는 변경이 있는 수강권인지 */
    isBusy: (id: string) => pending.some(({ hold }) => hold?.passId === id),
    /** 처리됐다. refreshed가 거짓이면 최신 상태를 읽을 때까지 안내를 둔다. */
    finish(operation: HoldOperation, refreshed: boolean) {
      if (refreshed) showToast(holdDoneTexts[operation]);
      else setStale(operation);
    },
  };
}
