import type { ClassDetail } from '../../../contracts/generated/member';
import { shortDateLabel } from '../dates/calendar';
import type { Pass } from '../passes/pass-view';

// 수업 상세(14)의 판정과 글. 글은 docs/member-app/copy.md의 F12-13·F12-14·F12-23, F13-11~F13-15, F13-23을 따른다.

type PassChoice = ClassDetail['choices'][number];

/** 라벨·값 한 줄. warn이면 경고색이다. */
export type Value = { label: string; value: string; warn?: boolean };

const uses = (count: number | null) => (count === null ? '무제한' : `${count}회`);

/** 취소 가능 횟수. 한도가 없으면 null, 다 썼으면 0이다. */
const cancelsValue = (cancelsLeft: number | null): Value => ({
  label: '취소 가능 횟수',
  value: cancelsLeft === null ? '제한 없음' : cancelsLeft === 0 ? '⚠ 0회' : `${cancelsLeft}회`,
  warn: cancelsLeft === 0,
});

/** 수강권을 골라 새로 신청할 수 있는 수업인지. 쓸 수 있는 권이 없는 need_pass도 이유를 보여야 해서 들어간다. */
export const canChoosePass = ({ action }: Pick<ClassDetail, 'action'>) =>
  action === 'book' || action === 'join_waitlist' || action === 'need_pass';

/**
 * 쓸 수강권. 회원이 고른 것, 고르지 않았으면 서버가 정한 기본값이다.
 * 고른 권을 못 쓰게 됐으면 다른 권으로 바꾸지 않고 비워서 회원이 다시 고르게 한다.
 */
export function getSelectedPass(
  { choices, selectedPassId }: ClassDetail,
  pickedId: string | null,
): PassChoice | undefined {
  const find = (id: string | null) =>
    choices.find(({ passId, eligible }) => eligible && passId === id);
  return find(pickedId ?? selectedPassId);
}

const reasonTexts: Record<PassChoice['reasons'][number], string> = {
  PASS_TYPE_MISMATCH: '이 수업에 쓸 수 없는 수강권이에요',
  PASS_OUT_OF_PERIOD: '기간이 맞지 않아요',
  PASS_ON_HOLD: '홀딩 기간이에요',
  PASS_EXHAUSTED: '남은 횟수가 없어요',
};

const periodLabel = (from: string, to: string, today: string) =>
  `${shortDateLabel(from, today)} ~ ${shortDateLabel(to, today)}`;

/** 고르는 수강권 한 줄. reasons가 있으면 쓸 수 없는 권이다. */
export function getPassRow(
  { startsOn, endsOn, remainingUses, afterBooking, cancelsLeft, ...choice }: PassChoice,
  { today, selected, waiting }: { today: string; selected: boolean; waiting: boolean },
) {
  const hold = choice.blockedHold;
  const has = (reason: PassChoice['reasons'][number]) => choice.reasons.includes(reason);
  // 대기 신청은 지금 차감하지 않으므로 줄어드는 횟수를 보이지 않는다.
  const spends = selected && !waiting && remainingUses !== null;
  return {
    name: choice.name,
    period: periodLabel(startsOn, endsOn, today),
    periodWarn: has('PASS_OUT_OF_PERIOD'),
    hold:
      hold &&
      `홀딩 기간 ${
        hold.startsOn === hold.effectiveEnd
          ? `${shortDateLabel(hold.startsOn, today)} 하루`
          : periodLabel(hold.startsOn, hold.effectiveEnd, today)
      }`,
    cancels: cancelsValue(cancelsLeft),
    left: spends ? `${uses(remainingUses)} → ${uses(afterBooking)}` : uses(remainingUses),
    leftWarn: has('PASS_EXHAUSTED'),
    reasons: choice.reasons.map((reason) => reasonTexts[reason]),
  };
}

/** 받침이 있으면 은, 없으면 는. 한글로 끝나지 않으면 둘 다 적는다. */
function withTopic(name: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  if (!(code >= 0 && code < 11172)) return `${name}은(는)`;
  return `${name}${code % 28 > 0 ? '은' : '는'}`;
}

/** 예약하거나 대기를 신청하면 달라지는 것. 차례대로 보인다. */
export function getExpectation(pass: PassChoice, waiting: boolean): {
  title: string;
  lines: (string | Value)[];
} {
  const { remainingUses } = pass;
  const cancels = cancelsValue(pass.cancelsLeft);
  const unlimited = remainingUses === null;
  if (waiting) {
    // 서버는 만석이면 횟수권의 afterBooking도 null로 준다. 그 null은 무제한이 아니다.
    const after = uses(unlimited ? null : remainingUses - 1);
    return {
      title: '대기 신청하면',
      lines: [
        unlimited
          ? `${withTopic(pass.name)} 횟수가 차감되지 않아요.`
          : '지금은 차감되지 않아요. 취소 마감 전에 빈자리가 생기면 자동으로 예약되고 그때 1회 차감돼요.',
        { label: '자동 예약되면 남는 횟수', value: after },
        '예상 값이며 자동 예약을 보장하지 않아요.',
        cancels,
      ],
    };
  }
  return {
    title: '예약하면',
    lines: [
      { label: '예약 후 남는 횟수', value: uses(pass.afterBooking) },
      cancels,
      unlimited
        ? `${withTopic(pass.name)} 횟수가 차감되지 않아요.`
        : `예약이 확정되면 ${pass.name}에서 1회 차감돼요.`,
    ],
  };
}

/** 앱에서 취소할 수 없는 이유. 취소할 수 있으면 null이다. selected는 신청에 쓸 수강권이다. */
export function getCancelWarning(
  detail: Pick<ClassDetail, 'action' | 'cancelBlock' | 'cancelClosed'>,
  selected?: Pick<PassChoice, 'name' | 'cancelsLeft'>,
): string | null {
  const closed = '취소 마감이 지났어요. 수업에 오지 않으면 결석으로 기록돼요.';
  if (detail.action === 'confirmed') {
    if (detail.cancelBlock === 'CANCEL_CLOSED') return closed;
    return detail.cancelBlock ? '취소 가능 횟수가 남지 않았어요.' : null;
  }
  if (!selected) return null;
  if (detail.cancelClosed) return closed;
  return selected.cancelsLeft === 0
    ? `${selected.name}의 취소 가능 횟수가 남지 않았어요.`
    : null;
}

/** 내 예약이나 대기에 쓴 수강권. 이름밖에 모르면 values가 비어 있다. passes는 17로 받은 수강권이다. */
export function getUsedPass(
  detail: Pick<
    ClassDetail,
    'action' | 'usedPassName' | 'selectedPassId' | 'waitingPass' | 'canAutoConfirm'
  >,
  passes: Pass[],
): { name: string; values: Value[]; tail?: string } | null {
  const { action, usedPassName: name, waitingPass: waiting } = detail;
  if (!name) return null;
  if (action === 'waiting' && waiting) {
    const { remainingUses, afterBooking } = waiting;
    // 자동으로 예약되지 않는 동안에는 예상을 보이지 않는다.
    if (!detail.canAutoConfirm) {
      return {
        name,
        values: [
          { label: '남은 횟수', value: uses(remainingUses) },
          cancelsValue(waiting.cancelsLeft),
        ],
      };
    }
    // 남은 횟수가 0이면 자동 예약되지 않으므로 예상 값이 없다.
    const after = remainingUses !== null && afterBooking === null ? '해당 없음' : uses(afterBooking);
    return {
      name,
      values: [
        { label: '남은 횟수', value: uses(remainingUses) },
        { label: '자동 예약되면 남는 횟수', value: after },
        cancelsValue(waiting.cancelsLeft),
      ],
      tail: '예상 값이며 자동 예약을 보장하지 않아요.',
    };
  }
  const pass =
    action === 'confirmed'
      ? passes.find(({ passId }) => passId === detail.selectedPassId)
      : undefined;
  if (!pass) return { name, values: [] };
  return {
    name,
    values: [
      { label: '남은 횟수', value: uses(pass.remainingUses) },
      cancelsValue(pass.cancelsLeft),
    ],
  };
}
