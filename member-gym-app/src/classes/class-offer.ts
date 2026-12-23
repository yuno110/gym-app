import type { ClassDetail } from '../../../contracts/generated/member';
import type { Action, Command, Lesson, Outcome, PendingCommand } from '../commands/commands';
import type { BulletItem } from '../components/bullet-list';
import { dateTimeLabel } from '../dates/calendar';
import type { Pass } from '../passes/pass-view';
import { NOTHING_LEFT } from '../queries/member-queries';
import { getCancelWarning } from './class-detail-view';

// 예약(22), 예약 취소(23), 대기 신청(24), 대기 취소(25)의 확인창과 안내. 화면과 떨어진 함수라 Node로 시험한다.
// 글은 docs/member-app/copy.md의 F12-09~F12-20, F13-16~F13-59, F14-01~F14-07·F14-15·F14-16을 따른다.

type LessonAction = Extract<
  Action,
  { operation: 'book_class' | 'cancel_booking' | 'join_waitlist' | 'cancel_wait' }
>;
export type LessonOperation = LessonAction['operation'];
type PassChoice = ClassDetail['choices'][number];
export type NoticeText = { kind: 'info' | 'warn'; title: string; description?: string };

/** 회원이 확인창에서 확정하는 내용 전부. 보내기 직전에 다시 만든 것과 다르면 보내지 않는다. */
export type Offer = {
  action: LessonAction;
  /** 앱에서 취소할 수 없거나 다시 예약할 수 없다고 알렸는지 */
  warned: boolean;
  title: string;
  /** 맨 앞에 상자로 알리는 것 */
  warning?: string;
  items: BulletItem[];
  confirmLabel: string;
  danger: boolean;
  /** 수업 시간. 확인창에는 없지만 달라졌으면 다시 확인받는다. */
  time: string;
};

const NO_CANCEL = '이 예약은 앱에서 취소할 수 없어요';

/** 이름 뒤의 조사. 한글로 끝나지 않으면 both를 쓴다. ㄹ받침 뒤의 “로”는 받침이 없는 것과 같다. */
function withParticle(name: string, closed: string, open: string, both: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  if (!(code >= 0 && code < 11172)) return `${name}${both}`;
  const final = code % 28;
  return `${name}${final === 0 || (open === '로' && final === 8) ? open : closed}`;
}

/** (4회 → 3회). 줄 가운데서 갈라지지 않게 글자 사이마다 보이지 않는 이음 글자를 넣는다. */
const change = (from: number, to: number) =>
  [...`(${from}회\u00A0→\u00A0${to}회)`].join('\u2060');

/** 새로 예약하거나 대기를 신청하는 확인창 */
export function getNewOffer(detail: ClassDetail, pass: PassChoice, today: string): Offer | null {
  const { action, classId, title, cancelClosesAt } = detail;
  if (action !== 'book' && action !== 'join_waitlist') return null;
  const { passId, name, remainingUses, afterBooking, cancelsLeft } = pass;
  const warned = getCancelWarning(detail, pass) !== null;
  const common = {
    warned,
    ...(warned && { warning: NO_CANCEL }),
    danger: false,
    time: `${detail.startsAt}~${detail.endsAt}`,
  };
  const closes: BulletItem = { text: '취소 마감', value: dateTimeLabel(cancelClosesAt, today) };
  if (action === 'join_waitlist') {
    return {
      ...common,
      action: { operation: 'join_waitlist', input: { classId, passId } },
      title: `${title} 대기를 신청할까요?`,
      items: [
        { text: '지금은 차감되지 않아요' },
        {
          text:
            remainingUses === null
              ? '빈자리가 생기면 자동으로 예약되고 횟수는 차감되지 않아요'
              : '빈자리가 생기면 자동으로 예약되고 1회 차감돼요',
        },
        closes,
      ],
      confirmLabel: '대기 신청 확정',
    };
  }
  return {
    ...common,
    action: { operation: 'book_class', input: { classId, passId } },
    title: `${withParticle(title, '을', '를', '을(를)')} 예약할까요?`,
    items: [
      remainingUses === null || afterBooking === null
        ? { text: `${withParticle(name, '으로', '로', '(으)로')} 예약하고 횟수는 차감되지 않아요` }
        : { text: `${name}에서 1회 차감`, value: change(remainingUses, afterBooking) },
      {
        text: '취소 가능 횟수',
        value:
          cancelsLeft === null ? '제한 없음' : cancelsLeft === 0 ? '⚠ 0회' : `${cancelsLeft}회`,
        warn: cancelsLeft === 0,
      },
      closes,
    ],
    confirmLabel: '예약 확정',
  };
}

/**
 * 예약 취소에 쓰는 수강권(17). 14와 17이 서로 맞을 때만 준다. 없으면 돌아오는 횟수를 알 수 없어 취소를
 * 미루고 다시 읽는다.
 */
export const findUsedPass = (detail: ClassDetail, passes: Pass[]) =>
  passes.find(({ passId, cancelsLeft }) => passId === detail.selectedPassId && cancelsLeft !== 0);

/** 내 예약이나 대기를 취소하는 확인창. pass는 예약에 쓴 수강권이고 대기 취소에는 쓰지 않는다. */
export function getCancelOffer(detail: ClassDetail, pass: Pass | undefined): Offer | null {
  const { mine, title } = detail;
  if (!mine) return null;
  const input = { bookingId: mine.bookingId };
  const common = { danger: true, time: `${detail.startsAt}~${detail.endsAt}` };
  if (detail.canCancelWait) {
    return {
      ...common,
      action: { operation: 'cancel_wait', input },
      warned: false,
      title: `${title} 대기를 취소할까요?`,
      items: [
        { text: '대기 순번이 없어져요' },
        { text: '횟수와 취소 가능 횟수는 바뀌지 않아요' },
        ...(detail.canAutoConfirm
          ? []
          : [{ text: '지금은 새 대기를 받지 않아요. 취소하면 다시 신청하지 못할 수 있어요' }]),
      ],
      confirmLabel: '대기 취소',
    };
  }
  if (!detail.canCancelBooking || !pass) return null;
  const { remainingUses, cancelsLeft } = pass;
  const items: BulletItem[] = [];
  if (remainingUses !== null) {
    items.push({ text: '횟수 1회가 복구돼요', value: change(remainingUses, remainingUses + 1) });
  }
  if (cancelsLeft !== null) {
    items.push({
      text: '취소 가능 횟수가 1회 줄어요',
      value: change(cancelsLeft, cancelsLeft - 1),
    });
  }
  // 예약 마감 전인데도 다시 예약할 수 없으면 센터가 새 예약을 받지 않는 것이다.
  if (!detail.canRebook) {
    items.push({
      text: detail.bookingClosed
        ? '취소하면 다시 예약할 수 없어요'
        : '지금은 새 예약을 받지 않아요. 취소하면 다시 예약하지 못할 수 있어요',
    });
  }
  return {
    ...common,
    action: { operation: 'cancel_booking', input },
    warned: !detail.canRebook,
    title: `${title} 예약을 취소할까요?`,
    items,
    confirmLabel: '예약취소',
  };
}

export const isSameOffer = (a: Offer, b: Offer | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * 답을 잃은 요청을 다시 보내기 전에 본다. 회원이 확정할 때 보지 못한 안내(취소 불가, 재예약 불가)가
 * 새로 생겼으면 참이다. 이미 처리됐을 수도 있는 예약은 그대로 보내면 서버가 처음 결과를 준다.
 */
export function hasNewWarning(command: Command, { warned }: Lesson, detail: ClassDetail): boolean {
  if (warned) return false;
  if (command.operation === 'cancel_booking') return detail.mine !== null && !detail.canRebook;
  if (command.operation !== 'book_class' && command.operation !== 'join_waitlist') return false;
  if (detail.mine) return false;
  const { passId } = command.input;
  const pass = detail.choices.find((choice) => choice.passId === passId);
  return pass !== undefined && getCancelWarning(detail, pass) !== null;
}

const tryLater = '잠시 뒤에 다시 시도해 주세요.';
const latest = '최신 상태로 다시 보여 드려요.';
const notBooked = '예약되지 않았고 횟수도 차감되지 않았어요.';
const notCharged = '횟수는 차감되지 않았어요.';
const notWaited = '대기는 신청되지 않았어요.';

/** 답을 잃어 결과를 확인하는 중의 안내. 처음 보내는 동안은 확인창이 진행 중임을 보인다. */
export function getCheckingNotice({
  command,
  phase,
  unsure,
}: PendingCommand): NoticeText | null {
  if (phase === 'sending') return null;
  const [checking, unknown, description] = {
    book_class: [
      '예약 결과를 확인하는 중',
      '예약 결과 확인 중',
      '예약됐는지 아직 알 수 없어요. 다시 예약하지 말고 결과 확인을 눌러 주세요.',
    ],
    cancel_booking: [
      '예약 취소 결과를 확인하는 중',
      '예약 취소 결과 확인 중',
      '취소됐는지 아직 알 수 없어요. 다시 취소하지 말고 결과 확인을 눌러 주세요.',
    ],
    join_waitlist: [
      '대기 신청 결과를 확인하는 중',
      '대기 신청 결과 확인 중',
      '대기가 신청됐는지 아직 알 수 없어요. 다시 신청하지 말고 결과 확인을 눌러 주세요.',
    ],
    cancel_wait: [
      '대기 취소 결과를 확인하는 중',
      '대기 취소 결과 확인 중',
      '취소됐는지 아직 알 수 없어요. 다시 취소하지 말고 결과 확인을 눌러 주세요.',
    ],
  }[command.operation as LessonOperation];
  return unsure
    ? { kind: 'warn', title: unknown, description }
    : { kind: 'info', title: checking, description: '잠시 뒤에 자동으로 다시 확인해요.' };
}

export const doneTexts: Record<LessonOperation, string> = {
  book_class: '예약했어요',
  cancel_booking: '예약을 취소했어요',
  join_waitlist: '대기를 신청했어요',
  cancel_wait: '대기를 취소했어요',
};

/** 처리됐지만 최신 상태를 읽지 못했을 때 */
export function getStaleNotice(operation: LessonOperation): NoticeText {
  const [name, subject] = {
    book_class: ['예약', '예약은'],
    cancel_booking: ['예약 취소', '예약 취소는'],
    join_waitlist: ['대기 신청', '대기 신청은'],
    cancel_wait: ['대기 취소', '대기 취소는'],
  }[operation];
  return {
    kind: 'warn',
    title: `${name} 완료 · 상태 다시 확인`,
    description: `${subject} 완료됐어요. 최신 상태를 불러오지 못했어요.`,
  };
}

const failedTitles: Record<LessonOperation, string> = {
  book_class: '예약하지 못했어요',
  cancel_booking: '예약을 취소하지 못했어요',
  join_waitlist: '대기를 신청하지 못했어요',
  cancel_wait: '대기를 취소하지 못했어요',
};

/** 보내지 못했거나, 서버가 아무 일도 하지 않았다. */
export const getFailedNotice = (operation: LessonOperation): NoticeText => ({
  kind: 'warn',
  title: failedTitles[operation],
  description: tryLater,
});

/** 보내기 직전에 다시 읽은 상세로는 확정한 일을 할 수 없는 까닭. 서버가 거절할 때의 코드와 같다. */
export function getBlockCode({ operation, input }: LessonAction, detail: ClassDetail): string {
  if (operation === 'cancel_booking') return detail.cancelBlock ?? 'STATE_CHANGED';
  if (operation === 'cancel_wait') return 'STATE_CHANGED';
  switch (detail.action) {
    case 'join_waitlist':
    case 'waitlist_closed':
      if (operation === 'book_class') return 'CLASS_FULL';
      if (detail.action === 'waitlist_closed') return 'WAITLIST_CLOSED';
      break;
    case 'booking_closed':
      return 'BOOKING_CLOSED';
    case 'conflict':
      return 'TIME_CONFLICT';
    case 'book':
      if (operation === 'join_waitlist') return 'STATE_CHANGED';
      break;
    case 'need_pass':
      break;
    default:
      return 'STATE_CHANGED';
  }
  const pass = detail.choices.find(({ passId }) => passId === input.passId);
  if (!pass) return 'PASS_REVOKED';
  return pass.eligible ? 'STATE_CHANGED' : (pass.reasons[0] ?? 'STATE_CHANGED');
}

/** 하지 않은 일의 까닭. detail은 그 뒤에 새로 읽은 상세이고, 읽지 못했으면 없다. */
export function getBlockedNotice(
  operation: LessonOperation,
  code: string,
  detail: ClassDetail | undefined,
): NoticeText | null {
  // 아무 일도 하지 않은 채 같은 버튼이 그대로 있으면 확인창의 내용만 달라진 것이다.
  const same: Record<LessonOperation, ClassDetail['action']> = {
    book_class: 'book',
    cancel_booking: 'confirmed',
    join_waitlist: 'join_waitlist',
    cancel_wait: 'waiting',
  };
  const mine = detail?.mine?.status;
  if (code === 'STATE_CHANGED' && detail?.action === same[operation]) {
    return {
      kind: 'info',
      title: '확인한 내용이 바뀌었어요',
      description: '바뀐 내용을 확인하고 다시 눌러 주세요.',
    };
  }

  if (operation === 'cancel_booking') {
    if (code === 'STATE_CHANGED') {
      return { kind: 'info', title: '이미 취소된 예약이에요', description: latest };
    }
    // 새로 읽은 상세가 같은 까닭을 이미 보인다.
    if (detail?.cancelBlock) return null;
    if (code !== 'CANCEL_CLOSED' && code !== 'CANCEL_LIMIT_EXCEEDED') {
      return getFailedNotice(operation);
    }
    return {
      kind: 'warn',
      title: NO_CANCEL,
      description:
        code === 'CANCEL_CLOSED'
          ? '취소 마감이 지났어요. 수업에 오지 않으면 결석으로 기록돼요.'
          : '취소 가능 횟수가 남지 않았어요.',
    };
  }

  if (operation === 'cancel_wait') {
    if (code !== 'STATE_CHANGED') return getFailedNotice(operation);
    if (mine === 'confirmed') {
      return {
        kind: 'info',
        title: '방금 예약이 확정됐어요',
        description: '대기 취소는 하지 않았어요. 예약을 취소하려면 예약취소를 눌러 주세요.',
      };
    }
    return {
      kind: 'info',
      title: '대기가 이미 끝났어요',
      description: detail?.cancelClosed
        ? '취소 마감이 지나 대기가 끝났어요. 횟수는 차감되지 않았어요.'
        : latest,
    };
  }

  const booking = operation === 'book_class';
  const unchanged = booking ? notBooked : notWaited;
  if (code === 'CLASS_FULL') {
    return {
      kind: 'info',
      title: '방금 마지막 자리가 찼어요',
      description:
        detail?.action === 'join_waitlist' ? `${notBooked} 원하면 대기 신청을 눌러 주세요.` : notBooked,
    };
  }
  if (code === 'WAITLIST_CLOSED') {
    return { kind: 'warn', title: '대기가 마감됐어요', description: notWaited };
  }
  if (code === 'BOOKING_CLOSED') {
    return { kind: 'warn', title: '예약 마감이 지났어요', description: unchanged };
  }
  if (code === 'TIME_CONFLICT') {
    return { kind: 'warn', title: '시간이 겹치는 예약이나 대기가 있어요', description: unchanged };
  }
  if (code.startsWith('PASS_')) {
    return { kind: 'warn', title: '고른 수강권을 쓸 수 없어요', description: unchanged };
  }
  if (code !== 'STATE_CHANGED' && code !== 'NOT_OPEN' && code !== 'ACCESS_DENIED') {
    return getFailedNotice(operation);
  }
  if (mine) {
    const title = mine === 'confirmed' ? '이미 예약된 수업이에요' : '이미 대기 중인 수업이에요';
    return { kind: 'info', title, description: latest };
  }
  if (!booking && detail?.action === 'book') {
    return {
      kind: 'info',
      title: '방금 자리가 났어요',
      description: `${notWaited} 원하면 예약하기를 눌러 주세요.`,
    };
  }
  if (!booking) return getFailedNotice(operation);
  return { kind: 'warn', title: '예약되지 않았어요', description: notCharged };
}

/**
 * 하려던 일의 수업에 더 할 것이 없을 때(NOTHING_LEFT)의 안내. 상세를 더 읽을 수 없어, 대기가 취소 마감으로
 * 끝났는지는 확정할 때 본 상세(seen)의 마감 시각으로 안다.
 */
export function getEndedNotice(operation: LessonOperation, seen: ClassDetail): NoticeText | null {
  if (operation === 'join_waitlist') {
    return { kind: 'warn', title: failedTitles[operation], description: notCharged };
  }
  const cancelClosed = Date.now() >= Date.parse(seen.cancelClosesAt);
  const ended: ClassDetail = { ...seen, action: 'finished', mine: null, cancelClosed };
  return getBlockedNotice(operation, 'STATE_CHANGED', ended);
}

/**
 * 보낸 뒤 처리되지 않은 결과의 안내. 처리됐거나 따라가지 않는 요청이면 없다. detail은 그 뒤에 새로 읽은
 * 상세이고, seen은 확정할 때 본 상세다.
 */
export function getOutcomeNotice(
  operation: LessonOperation,
  outcome: Outcome,
  detail: ClassDetail | typeof NOTHING_LEFT | undefined,
  seen: ClassDetail,
): NoticeText | null {
  if (detail === NOTHING_LEFT) {
    if (outcome.kind === 'expired' || outcome.kind === 'rejected') {
      return getEndedNotice(operation, seen);
    }
    detail = undefined;
  }
  switch (outcome.kind) {
    case 'done':
    case 'dropped':
      return null;
    case 'denied':
      return {
        kind: 'warn',
        title: '이 예약의 결과를 확인할 수 없어요',
        description: '내 센터 정보를 다시 불러올게요.',
      };
    case 'expired':
      return getFailedNotice(operation);
    case 'rejected':
      return getBlockedNotice(operation, outcome.code, outcome.refreshed ? detail : undefined);
  }
}

/** 시트의 하단 버튼. 할 수 있는 일이 없는 수업이면 null이다. */
export function getSheetButton(
  detail: ClassDetail,
  { selected, offline }: { selected: PassChoice | undefined; offline: boolean },
): { label: string; kind: 'primary' | 'secondary'; disabledReason?: string } | null {
  if (detail.action === 'confirmed') {
    const block = detail.cancelBlock;
    return {
      label: '예약취소',
      kind: 'secondary',
      disabledReason: block
        ? block === 'CANCEL_CLOSED'
          ? '취소 마감이 지났어요'
          : '취소 가능 횟수가 남지 않았어요'
        : offline
          ? '연결되면 취소할 수 있어요'
          : undefined,
    };
  }
  if (detail.canCancelWait) {
    return {
      label: '대기 취소',
      kind: 'secondary',
      disabledReason: offline ? '연결되면 취소할 수 있어요' : undefined,
    };
  }
  const { action } = detail;
  if (action !== 'book' && action !== 'join_waitlist' && action !== 'need_pass') return null;
  // 쓸 권이 없는 수업도 만석이면 대기 신청 자리다.
  const waiting =
    action === 'join_waitlist' ||
    (action === 'need_pass' && detail.confirmedCount >= detail.capacity);
  const can = waiting ? '신청할 수 있어요' : '예약할 수 있어요';
  return {
    label: waiting ? '대기 신청' : '예약하기',
    kind: 'primary',
    disabledReason:
      action === 'need_pass'
        ? `쓸 수 있는 수강권이 있으면 ${can}`
        : offline
          ? `연결되면 ${can}`
          : selected
            ? undefined
            : `수강권을 고르면 ${can}`,
  };
}
