import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import type { HostInstance } from 'react-native';

import type { Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { commands, usePendingLessons } from '../commands/current-commands';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { useToast } from '../components/toast';
import { memberQueries } from '../queries/app-queries';
import { hasFailed, NOTHING_LEFT } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import {
  doneTexts,
  getCheckingNotice,
  getStaleNotice,
  type LessonOperation,
  type NoticeText,
} from './class-offer';
import { ClassSheet, type SheetClass } from './class-sheet';

/** 보낸 일의 결과. stale은 처리됐지만 최신 상태를 읽지 못한 동작이다. */
type Result = { classId: string; notice: NoticeText; stale?: LessonOperation };

type Opened = { card: SheetClass; button: RefObject<HostInstance | null>; visible: boolean };

type Options = {
  center: Center;
  /** 09로 받은 한국의 오늘 */
  today: string;
  /** 수업을 고른 목록과, 그 화면이 함께 읽는 다른 조회 */
  list: UseQueryResult<unknown>;
  others?: UseQueryResult<unknown>[];
  /** 회원이 시트를 닫았다. */
  onClose?: () => void;
  /** 이 수업에서 더 할 것이 없어 시트를 닫았다. 이 화면이 곧 사라질 때 안내를 이어서 보이는 데 쓴다. */
  onEnded?: (notice: NoticeText | null) => void;
};

/**
 * 목록 위에 여는 수업 상세 시트와, 거기서 보낸 일의 안내. 수업예약, 내 일정, 지난 수업이 함께 쓴다.
 * 돌려주는 notices는 화면의 맨 위에, sheet는 맨 끝에 둔다.
 */
export function useClassSheet({ center, today, list, others = [], onClose, onEnded }: Options) {
  const { owner, query: centers } = useCenters();
  const { centerId } = center;
  const focused = useIsFocused();
  const { offline } = useOffline();
  const showToast = useToast();

  const [opened, setOpened] = useState<Opened | null>(null);
  /** 열어 보니 더 볼 수 없는 수업이었다. */
  const [gone, setGone] = useState(false);
  const pending = usePendingLessons(centerId);
  const [result, setResult] = useState<Result | null>(null);
  const openId = opened?.visible ? opened.card.classId : undefined;
  // 시트를 닫았거나 앱을 다시 켰으면 목록 위에서 알린다.
  const checking = pending
    .filter(({ lesson }) => lesson?.classId !== openId)
    .map(getCheckingNotice)
    .find((notice) => notice !== null);

  // 처리됐지만 다시 읽지 못했으면, 연결이 돌아와 모두 읽힐 때까지 알린다.
  const stale = result?.stale;
  const passes = useQuery({
    ...memberQueries.passes(owner, centerId),
    enabled: stale !== undefined,
    subscribed: focused,
  });
  const detail = useQuery({
    ...memberQueries.classDetail(owner, centerId, result?.classId ?? ''),
    // 새 예약을 받지 않는 센터에서 취소했으면 14는 더 읽을 것이 없다.
    enabled: ({ state }) => stale !== undefined && state.data !== NOTHING_LEFT,
    subscribed: focused,
  });
  const reads = [centers, list, passes, detail, ...others];
  const caughtUp =
    stale !== undefined && reads.every((read) => read.isSuccess && !read.isFetching);
  // 금방 다시 읽히면 위의 안내가 보일 틈이 없으므로, 안내를 지울 때 완료를 알린다.
  const settle = useEffectEvent(() => {
    if (stale) showToast(doneTexts[stale]);
    setResult(null);
  });
  useEffect(() => {
    if (caughtUp) settle();
  }, [caughtUp]);
  const outcome = result?.stale || result?.classId !== openId ? result?.notice : undefined;

  /** 그사이 다른 수업의 시트를 열었으면 그대로 둔다. */
  const close = (classId: string) =>
    setOpened((now) => (now?.card.classId === classId ? { ...now, visible: false } : now));

  const notices = (
    <>
      {checking?.kind === 'info' && <Notice {...checking} />}
      {checking?.kind === 'warn' && (
        <Card>
          <Notice {...checking} />
          <Button label="결과 확인" onPress={commands.wakeUp} />
        </Card>
      )}
      {outcome && !result?.stale && <Notice {...outcome} />}
      {outcome && result?.stale && (
        <Card>
          <Notice {...outcome} />
          <Button
            kind="secondary"
            label="상태 다시 확인"
            busy={reads.some((read) => read.isFetching)}
            onPress={memberQueries.readAgain}
          />
        </Card>
      )}
    </>
  );

  const sheet = opened && (
    <ClassSheet
      key={opened.card.classId}
      owner={owner}
      centerId={centerId}
      card={opened.card}
      today={today}
      offline={offline}
      // 정지된 센터에서는 무엇을 할 수 있는지 09로 확인한 뒤에만 취소하게 한다.
      centerUnknown={!center.canBrowseClasses && hasFailed(centers)}
      visible={opened.visible}
      onClose={() => {
        close(opened.card.classId);
        // 시트에서 이미 본 안내다.
        setResult(null);
        onClose?.();
      }}
      onGone={() => {
        close(opened.card.classId);
        setGone(true);
        void list.refetch();
      }}
      onEnded={(notice) => {
        const { classId } = opened.card;
        close(classId);
        // 보낸 일의 결과를 아직 모르면 목록 위의 안내가 알리고, 알게 되면 목록도 다시 읽는다.
        if (pending.some(({ lesson }) => lesson?.classId === classId)) return;
        setResult(notice && { classId, notice });
        setGone(!notice);
        onEnded?.(notice);
        void list.refetch();
      }}
      pending={pending.find(({ lesson }) => lesson?.classId === opened.card.classId)}
      result={result?.classId === opened.card.classId ? result.notice : null}
      onResult={(notice) => setResult(notice && { classId: opened.card.classId, notice })}
      onDone={(operation, refreshed) => {
        close(opened.card.classId);
        if (refreshed) showToast(doneTexts[operation]);
        else {
          const notice = getStaleNotice(operation);
          setResult({ classId: opened.card.classId, notice, stale: operation });
        }
      }}
      returnFocusRef={opened.button}
    />
  );

  return {
    notices,
    /** 맨 위에 보이는 안내의 제목. 목록을 내려 두었어도 보이게, 바뀌면 화면을 올린다. */
    topNotice: [checking?.title, outcome?.title].filter(Boolean).join(),
    sheet,
    /** 더 볼 수 없는 수업을 연 뒤 목록을 새로 읽었는지 */
    gone: gone && !list.isFetching && !hasFailed(list),
    /** 결과를 아직 모르는 수업인지 */
    isChecking: (classId: string) => pending.some(({ lesson }) => lesson?.classId === classId),
    open(card: SheetClass, button: RefObject<HostInstance | null>) {
      setOpened({ card, button, visible: true });
      setGone(false);
      setResult(null);
    },
    /** 목록의 다른 곳으로 옮겼다. 지난 안내를 지운다. */
    clear() {
      setGone(false);
      if (!result?.stale) setResult(null);
    },
  };
}
