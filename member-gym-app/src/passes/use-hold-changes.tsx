import type { UseQueryResult } from '@tanstack/react-query';
import { useRef, useState, type RefObject } from 'react';
import { type HostInstance } from 'react-native';

import type { PassList } from '../../../contracts/generated/member';
import type { Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import type { NoticeText } from '../classes/class-offer';
import { Button } from '../components/button';
import { Notice } from '../components/notice';
import type { ACCESS_LOST } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import { HoldDialog } from './hold-dialog';
import {
  explainChange,
  getChangeOffer,
  getHoldButtonReason,
  operationOf,
  type Conflict,
  type HoldOffer,
  type ManagedHold,
} from './hold-offer';
import type { Pass } from './pass-view';
import { sendHold } from './send-hold';
import { useHoldConflicts } from './use-hold-conflicts';
import { useHoldStatus } from './use-hold-status';

type Asked = {
  hold: ManagedHold;
  visible: boolean;
  offer: HoldOffer;
  button: RefObject<HostInstance | null>;
};

type Options = {
  center: Center;
  /** 09로 받은 한국의 오늘 */
  today: string;
  /** 이 센터의 수강권(17) */
  passes: UseQueryResult<PassList | typeof ACCESS_LOST>;
  /** 한 수강권의 화면이면 그 수강권과, 그 화면이 함께 읽는 다른 조회 */
  passId?: string;
  others?: UseQueryResult<unknown>[];
  /** 회수돼 더 볼 수 없는 수강권이다. */
  onGone: () => void;
};

/**
 * 예정된 홀딩의 취소(20)와 진행 중인 홀딩의 지금 끝내기(21). 수강권 탭과 상세가 함께 쓴다.
 * 돌려주는 notices는 화면의 맨 위에, overlays는 맨 끝에 둔다.
 */
export function useHoldChanges({
  center,
  today,
  passes,
  passId,
  others = [],
  onGone,
}: Options) {
  const { owner, query: centers } = useCenters();
  const { centerId } = center;
  const { offline } = useOffline();
  const status = useHoldStatus({ centerId, passId, reads: [passes, ...others] });
  const [asked, setAsked] = useState<Asked | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<NoticeText | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const conflicts = useHoldConflicts({ center, today, conflict, passes });

  function ask(hold: ManagedHold, pass: Pass | undefined, button: Asked['button']) {
    setNotice(null);
    setConflict(null);
    const offer = getChangeOffer(hold, pass, today);
    setAsked({ hold, visible: pass !== undefined, offer, button });
  }

  async function confirm({ hold, visible, offer }: Asked) {
    setSending(true);
    const result = await sendHold({
      owner,
      centerId,
      passId: hold.passId,
      offer,
      centers,
      passes,
      rebuild(latest) {
        const now = latest.passes.manageableHolds.find(({ holdId }) => holdId === hold.holdId);
        const pass = latest.passes.passes.find((item) => item.passId === hold.passId);
        return now ? getChangeOffer(now, pass, latest.today) : null;
      },
      explain: (code, latest) => explainChange(code, { hold, visible }, latest),
    });
    setSending(false);
    setAsked(null);
    if (result.kind === 'done') status.finish(offer.action.operation, result.refreshed);
    if (result.kind !== 'refused') return;
    const { refusal } = result;
    if (refusal.kind === 'gone') onGone();
    else if (refusal.kind === 'notice') setNotice(refusal.notice);
    else setConflict({ operation: offer.action.operation, range: offer.range });
  }

  return {
    notices: (
      <>
        {status.notices}
        {notice && <Notice key={notice.title} {...notice} />}
        {conflicts.view}
      </>
    ),
    topNotice: [status.topNotice, notice?.title, conflicts.topNotice].filter(Boolean).join(),
    isBusy: status.isBusy,
    button: (hold: ManagedHold, pass: Pass | undefined) => (
      <ChangeButton
        key={hold.holdId}
        hold={hold}
        reason={getHoldButtonReason(operationOf(hold), {
          closed: !center.canManageHolds,
          offline,
        })}
        disabled={status.isBusy(hold.passId)}
        onPress={(button) => ask(hold, pass, button)}
      />
    ),
    overlays: (
      <>
        {asked && (
          <HoldDialog
            offer={asked.offer}
            visible={!(sending && status.isChecking)}
            busy={sending}
            offline={offline}
            onConfirm={() => confirm(asked)}
            onCancel={() => setAsked(null)}
            returnFocusRef={asked.button}
          />
        )}
        {conflicts.sheet}
      </>
    ),
  };
}

type ButtonProps = {
  hold: ManagedHold;
  reason: string | undefined;
  disabled: boolean;
  onPress: (button: RefObject<HostInstance | null>) => void;
};

function ChangeButton({ hold, reason, disabled, onPress }: ButtonProps) {
  const button = useRef<HostInstance>(null);
  return (
    <Button
      ref={button}
      kind="secondary"
      label={operationOf(hold) === 'cancel_hold' ? '홀딩 취소' : '지금 끝내기'}
      disabledReason={reason}
      disabled={disabled}
      onPress={() => onPress(button)}
    />
  );
}
