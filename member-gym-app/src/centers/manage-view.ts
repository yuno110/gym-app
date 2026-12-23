import type { DisconnectPreview } from '../../../contracts/generated/member';
import type { Outcome, Phase } from '../commands/commands';
import type { BulletItem } from '../components/bullet-list';
import { dateTimeLabel } from '../dates/calendar';

// 센터 관리의 판정과 글. 글은 docs/member-app/copy.md의 F8-11·F8-12, F8-16~F8-19, F8-25~F8-31과 F4-27·F4-43을 따른다.

type NoticeText = { kind: 'info' | 'warn'; title: string; description?: string };

/** 같은 센터들인지. 순서는 보지 않는다. */
export function hasSameCenters(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((centerId) => b.includes(centerId));
}

/** index의 센터를 한 칸 위(-1)나 아래(1)로 옮긴 새 순서 */
export function moveCenter(order: string[], index: number, step: -1 | 1): string[] {
  const moved = [...order];
  [moved[index], moved[index + step]] = [moved[index + step], moved[index]];
  return moved;
}

/** 연결을 끊으면 생기는 일(11). 바뀌는 일정이 없으면 none이 참이다. today는 09로 받은 한국의 오늘이다. */
export function getDisconnectImpact(
  { cancel, endWait, keep, cancelCount, waitCount, keepCount, refundUses }: DisconnectPreview,
  today: string,
): { none: boolean; items: BulletItem[] } {
  const slotLabel = ({ startsAt, title }: DisconnectPreview['cancel'][number]) =>
    `${dateTimeLabel(startsAt, today)} ${title}`;
  const passGoesOn = {
    text: '예정되거나 진행 중인 홀딩과 수강권 기간은 그대로 흘러요. 환불은 센터에 문의해 주세요',
  };
  if (cancelCount + waitCount + keepCount === 0) return { none: true, items: [passGoesOn] };

  const items: BulletItem[] = [];
  if (cancelCount + waitCount > 0) {
    const ended = [
      cancelCount > 0 && `예약 ${cancelCount}건`,
      waitCount > 0 && `대기 ${waitCount}건`,
    ].filter(Boolean);
    const result = refundUses > 0 ? `취소되고 횟수 ${refundUses}회가 복구돼요` : '취소돼요';
    items.push({
      text: `취소 마감 전인 ${ended.join('과 ')}이 ${result}`,
      details: [...cancel.map(slotLabel), ...endWait.map((slot) => `${slotLabel(slot)} · 대기`)],
    });
  }
  if (keepCount > 0) {
    items.push({
      text: `취소 마감이 지난 예약 ${keepCount}건은 그대로 남아요. 수업에 오지 않으면 결석으로 기록돼요`,
      details: keep.map(slotLabel),
    });
  }
  items.push({ text: '취소 가능 횟수는 줄지 않아요' }, passGoesOn);
  return { none: false, items };
}

/** 답을 잃은 연결 끊기의 안내. 처음 보내는 동안은 확인창이 진행 중임을 보인다. */
export function getDisconnectChecking(phases: Phase[]): NoticeText | null {
  if (phases.includes('unknown')) {
    return {
      kind: 'warn',
      title: '연결 끊기 결과 확인 중',
      description:
        '연결이 끊겼는지 아직 알 수 없어요. 다시 끊지 말고 결과 확인을 눌러 주세요.',
    };
  }
  if (phases.every((phase) => phase === 'sending')) return null;
  return {
    kind: 'info',
    title: '연결 끊기 결과를 확인하는 중',
    description: '잠시 뒤에 자동으로 다시 확인해요.',
  };
}

/** 관리자가 먼저 끊었거나 다른 폰에서 끊은 센터. fresh는 내 센터 목록을 새로 읽었는지다. */
export const alreadyDisconnected = (fresh: boolean): NoticeText => ({
  kind: 'info',
  title: '이미 연결이 끊긴 센터예요',
  ...(fresh && { description: '최신 목록을 불러왔어요.' }),
});

const tryLater = '잠시 뒤에 다시 시도해 주세요.';

/** 연결 끊기(12)가 되지 않았을 때의 안내. 됐으면 없다. */
export function getDisconnectNotice(outcome: Outcome): NoticeText | null {
  if (outcome.kind === 'done' || outcome.kind === 'dropped') return null;
  if (
    outcome.kind === 'expired' ||
    (outcome.kind === 'rejected' && outcome.code === 'TEMPORARILY_UNAVAILABLE')
  ) {
    return { kind: 'warn', title: '연결을 끊지 못했어요', description: tryLater };
  }
  return alreadyDisconnected(outcome.refreshed);
}

export const centersChanged: NoticeText = {
  kind: 'warn',
  title: '등록한 센터가 바뀌었어요',
  description: '최신 목록을 불러왔어요. 순서를 다시 정해 주세요.',
};

/** 순서 저장(10)이 되지 않았을 때의 안내. 됐으면 없다. */
export function getReorderNotice(outcome: Outcome): NoticeText | null {
  if (outcome.kind === 'done' || outcome.kind === 'dropped') return null;
  return outcome.kind === 'rejected' && outcome.code === 'STATE_CHANGED' && outcome.refreshed
    ? centersChanged
    : { kind: 'warn', title: '센터 순서를 저장하지 못했어요', description: tryLater };
}
