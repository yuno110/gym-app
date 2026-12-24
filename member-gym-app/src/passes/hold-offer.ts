import type { PassList } from '../../../contracts/generated/member';
import type { NoticeText } from '../classes/class-offer';
import type { Action, Outcome, PendingCommand } from '../commands/commands';
import type { BulletItem } from '../components/bullet-list';
import { unbroken, withParticle } from '../components/wording';
import {
  addDays,
  dateLabel,
  daysUntil,
  isInRange,
  shortDateLabel,
  type DateRange,
} from '../dates/calendar';
import type { HoldConflict } from '../queries/member-queries';
import type { Pass } from './pass-view';

// 홀딩 신청(19), 취소(20), 지금 끝내기(21)의 날짜 계산, 확인창과 안내. 화면과 떨어진 함수라 Node로 시험한다.
// 오늘은 늘 서버가 09로 준 날짜다. 글은 docs/member-app/copy.md의 F10-15~F10-81, F14-19~F14-21을 따른다.

export type HoldOperation = 'create_hold' | 'cancel_hold' | 'end_hold';
type HoldAction = Extract<Action, { operation: HoldOperation }>;
/** 취소하거나 끝낼 수 있는 홀딩. 카드가 숨은 수강권의 것도 있다. */
export type ManagedHold = PassList['manageableHolds'][number];
/** 신청 화면에서 고른 두 날짜 */
export type HoldDates = { startsOn: string; requestedEnd: string };
/** 겹치는 수업을 찾을 기간. untilDate는 들어가지 않는다. */
export type ConflictRange = { passId: string; fromDate: string; untilDate: string };

/** 회원이 확인창에서 확정하는 내용 전부. 보내기 직전에 다시 만든 것과 다르면 보내지 않는다. */
export type HoldOffer = {
  action: HoldAction;
  /** 오늘 시작하는 홀딩은 취소할 수 없다고 알렸는지 */
  warned: boolean;
  title: string;
  /** 맨 앞에 상자로 알리는 것 */
  warning?: string;
  items: BulletItem[];
  confirmLabel: string;
  danger: boolean;
  /** 서버가 예약과 겹친다고 하면 찾아볼 기간. 카드가 숨어 종료일을 모르거나 줄어드는 날이 없으면 null이다. */
  range: ConflictRange | null;
};

/** 서버가 받는 가장 늦은 날짜 */
const LAST_DAY = '9999-12-31';

/** 양 끝을 모두 센 날수 */
const countDays = (from: string, to: string) => daysUntil(to, from) + 1;

const change = (from: string, to: string) => `${unbroken(from)} → ${unbroken(to)}`;

const rangeOf = (passId: string, from: string, to: string): ConflictRange => ({
  passId,
  fromDate: from,
  untilDate: to >= LAST_DAY ? LAST_DAY : addDays(to, 1),
});

/** 1월 25일 (월) ~ 1월 29일 (금). 하루면 1월 13일 (수) 하루 */
export function holdPeriod(from: string, to: string, today: string): string {
  if (from === to) return `${unbroken(dateLabel(from, today))} 하루`;
  return `${unbroken(dateLabel(from, today))} ~ ${unbroken(dateLabel(to, today))}`;
}

/** 센터가 홀딩을 쓰지 않게 한 수강권이면 홀딩 영역을 보이지 않는다. */
export const canHold = ({ holdDaysLimit, holdCountLimit }: Pass) =>
  holdDaysLimit > 0 || holdCountLimit > 0;

/** 시작일로 고를 수 있는 날: 오늘과 수강권 시작일 중 늦은 날부터 지금 종료일까지 */
export const getStartRange = ({ startsOn, endsOn }: Pass, today: string) => ({
  min: startsOn > today ? startsOn : today,
  max: endsOn,
});

/** 종료일로 고를 수 있는 날: 시작일부터 남은 홀딩 일수 안에서, 늘어나기 전 종료일까지 */
export function getEndRange({ endsOn, holdDaysLeft }: Pass, startsOn: string) {
  const days = Math.min(holdDaysLeft, daysUntil(LAST_DAY, endsOn));
  const last = addDays(startsOn, days - 1);
  return { min: startsOn, max: last < endsOn ? last : endsOn };
}

export function getStartRangeText(pass: Pass, today: string): string {
  const { min, max } = getStartRange(pass, today);
  const from = min === today ? '오늘' : shortDateLabel(min, today);
  return `${from}부터 ${shortDateLabel(max, today)}까지 고를 수 있어요.`;
}

export const getEndRangeText = (pass: Pass, startsOn: string, today: string) =>
  `남은 홀딩 일수 안에서 ${shortDateLabel(getEndRange(pass, startsOn).max, today)}까지 고를 수 있어요.`;

/** 고른 날 가운데 지금도 고를 수 있는 것. 날이 바뀌거나 다른 곳에서 일수를 쓰면 빠진다. */
export function keepDates(
  pass: Pass,
  { startsOn, requestedEnd }: Partial<HoldDates>,
  today: string,
): Partial<HoldDates> {
  const fits = (date: string | undefined, range: DateRange): date is string =>
    date !== undefined && isInRange(date, range);
  if (!fits(startsOn, getStartRange(pass, today))) return {};
  return fits(requestedEnd, getEndRange(pass, startsOn)) ? { startsOn, requestedEnd } : { startsOn };
}

/**
 * 지금 새 홀딩을 신청할 수 없는 까닭. 없으면 null이다. notice는 버튼의 사유만으로 모자라 신청 화면에 함께
 * 보이는 안내다. 예정된 홀딩은 취소하면 횟수와 일수가 돌아오므로 가장 먼저 본다.
 */
export function getApplyBlock(
  pass: Pass,
  today: string,
): { reason: string; notice?: NoticeText } | null {
  const has = (status: Pass['holds'][number]['status']) =>
    pass.holds.some((hold) => hold.status === status);
  if (has('scheduled')) return { reason: '예정된 홀딩이 끝나거나 취소되면 신청할 수 있어요' };
  if (pass.holdsLeft < 1) return { reason: '남은 홀딩 횟수가 없어요' };
  if (has('ongoing')) return { reason: '진행 중인 홀딩이 끝나면 신청할 수 있어요' };
  if (pass.holds.some((hold) => hold.status === 'ended_early' && hold.effectiveEnd >= today)) {
    return {
      reason: '내일부터 신청할 수 있어요',
      notice: {
        kind: 'warn',
        title: '오늘은 새 홀딩을 신청할 수 없어요',
        description: '오늘 끝낸 홀딩이 있어요. 내일 다시 신청해 주세요.',
      },
    };
  }
  if (pass.holdDaysLeft < 1) return { reason: '남은 홀딩 일수가 없어요' };
  if (pass.endsOn >= LAST_DAY) return { reason: '종료일을 더 늘릴 수 없는 수강권이에요' };
  return null;
}

/** 홀딩하면 바뀌는 횟수, 일수, 종료일 */
export function getHoldEffects(
  pass: Pass,
  { startsOn, requestedEnd }: HoldDates,
  today: string,
): { label: string; value: string }[] {
  const { holdsLeft, holdDaysLeft, endsOn } = pass;
  const days = countDays(startsOn, requestedEnd);
  const date = (day: string) => shortDateLabel(day, today);
  return [
    { label: '홀딩 횟수', value: change(`${holdsLeft}회`, `${holdsLeft - 1}회`) },
    { label: '홀딩 일수', value: change(`${holdDaysLeft}일`, `${holdDaysLeft - days}일`) },
    { label: '종료일', value: change(date(endsOn), date(addDays(endsOn, days))) },
  ];
}

/** 홀딩을 신청하는 확인창. 지금 신청할 수 없거나 고를 수 없는 날이면 null이다. */
export function getApplyOffer(pass: Pass, dates: HoldDates, today: string): HoldOffer | null {
  if (getApplyBlock(pass, today)) return null;
  if (keepDates(pass, dates, today).requestedEnd === undefined) return null;
  const { passId, name } = pass;
  const { startsOn, requestedEnd } = dates;
  const startsToday = startsOn === today;
  return {
    action: { operation: 'create_hold', input: { passId, startsOn, requestedEnd } },
    warned: startsToday,
    title: `${withParticle(name, '을', '를', '을(를)')} 홀딩할까요?`,
    ...(startsToday && {
      warning:
        '오늘 시작하는 홀딩은 취소할 수 없어요. 지금 끝내도 홀딩 횟수는 돌아오지 않아요',
    }),
    items: [
      { text: holdPeriod(startsOn, requestedEnd, today) },
      ...getHoldEffects(pass, dates, today).map(({ label, value }) => ({ text: label, value })),
    ],
    confirmLabel: '홀딩 신청',
    danger: false,
    range: rangeOf(passId, startsOn, requestedEnd),
  };
}

/**
 * 예정된 홀딩을 취소하거나 진행 중인 홀딩을 오늘 끝내는 확인창. 카드가 숨은 수강권이면 pass가 없어
 * 종료일 대신 당겨지는 날수를 보인다.
 */
export function getChangeOffer(
  { holdId, passId, startsOn, requestedEnd, status }: ManagedHold,
  pass: Pass | undefined,
  today: string,
): HoldOffer {
  const ending = status === 'ongoing';
  const days = ending ? daysUntil(requestedEnd, today) : countDays(startsOn, requestedEnd);
  const endsOn = pass && addDays(pass.endsOn, -days);
  const date = (day: string) => shortDateLabel(day, today);
  const shortened: BulletItem[] =
    days === 0
      ? []
      : pass && endsOn
        ? [{ text: '종료일', value: change(date(pass.endsOn), date(endsOn)) }]
        : [{ text: `수강권 종료일이 ${days}일 당겨져요` }];
  const common = {
    warned: false,
    danger: true,
    range: pass && endsOn && days > 0 ? rangeOf(passId, addDays(endsOn, 1), pass.endsOn) : null,
  };
  if (!ending) {
    return {
      ...common,
      action: { operation: 'cancel_hold', input: { holdId } },
      title: '예정된 홀딩을 취소할까요?',
      items: [{ text: `홀딩 횟수 1회와 ${days}일이 돌아와요` }, ...shortened],
      confirmLabel: '홀딩 취소',
    };
  }
  return {
    ...common,
    action: { operation: 'end_hold', input: { holdId } },
    title: '홀딩을 오늘 끝낼까요?',
    items: [
      { text: `오늘(${date(today)})까지 쉰 것으로 계산해요` },
      {
        text:
          days === 0
            ? '돌려받을 일수가 없고, 홀딩 횟수 1회도 돌아오지 않아요'
            : `쓰지 않은 ${days}일은 돌려받고, 홀딩 횟수 1회는 돌아오지 않아요`,
      },
      ...shortened,
      { text: '내일부터 예약할 수 있어요' },
    ],
    confirmLabel: '지금 끝내기',
  };
}

export const operationOf = ({ status }: ManagedHold): 'cancel_hold' | 'end_hold' =>
  status === 'scheduled' ? 'cancel_hold' : 'end_hold';

/** 홀딩을 바꾸는 버튼이 막힌 까닭. closed는 센터가 지금 홀딩을 받지 않는지다. */
export function getHoldButtonReason(
  operation: HoldOperation,
  { closed, offline }: { closed: boolean; offline: boolean },
): string | undefined {
  const [closedReason, offlineReason] = {
    create_hold: ['지금은 홀딩을 신청할 수 없어요', '연결되면 신청할 수 있어요'],
    cancel_hold: ['지금은 홀딩을 취소할 수 없어요', '연결되면 취소할 수 있어요'],
    end_hold: ['지금은 홀딩을 끝낼 수 없어요', '연결되면 끝낼 수 있어요'],
  }[operation];
  return closed ? closedReason : offline ? offlineReason : undefined;
}

export const holdDoneTexts: Record<HoldOperation, string> = {
  create_hold: '홀딩을 신청했어요',
  cancel_hold: '홀딩을 취소했어요',
  end_hold: '홀딩을 끝냈어요',
};

const names: Record<HoldOperation, [name: string, subject: string]> = {
  create_hold: ['홀딩 신청', '홀딩 신청은'],
  cancel_hold: ['홀딩 취소', '홀딩 취소는'],
  end_hold: ['홀딩 종료', '홀딩 종료는'],
};

/** 답을 잃어 결과를 확인하는 중의 안내. 처음 보내는 동안은 확인창이 진행 중임을 보인다. */
export function getHoldCheckingNotice({
  command,
  phase,
  unsure,
}: PendingCommand): NoticeText | null {
  if (phase === 'sending') return null;
  const operation = command.operation as HoldOperation;
  const [name] = names[operation];
  if (!unsure) {
    return {
      kind: 'info',
      title: `${name} 결과를 확인하는 중`,
      description: '잠시 뒤에 자동으로 다시 확인해요.',
    };
  }
  const description = {
    create_hold:
      '홀딩이 신청됐는지 아직 알 수 없어요. 다시 신청하지 말고 결과 확인을 눌러 주세요.',
    cancel_hold: '취소됐는지 아직 알 수 없어요. 다시 취소하지 말고 결과 확인을 눌러 주세요.',
    end_hold: '홀딩이 끝났는지 아직 알 수 없어요. 다시 끝내지 말고 결과 확인을 눌러 주세요.',
  }[operation];
  return { kind: 'warn', title: `${name} 결과 확인 중`, description };
}

/** 처리됐지만 최신 상태를 읽지 못했을 때 */
export function getHoldStaleNotice(operation: HoldOperation): NoticeText {
  const [name, subject] = names[operation];
  return {
    kind: 'warn',
    title: `${name} 완료 · 상태 다시 확인`,
    description: `${subject} 완료됐어요. 최신 상태를 불러오지 못했어요.`,
  };
}

/** 보내지 못했거나, 서버가 아무 일도 하지 않았다. */
export const getHoldFailedNotice = (operation: HoldOperation): NoticeText => ({
  kind: 'warn',
  title: {
    create_hold: '홀딩을 신청하지 못했어요',
    cancel_hold: '홀딩을 취소하지 못했어요',
    end_hold: '홀딩을 끝내지 못했어요',
  }[operation],
  description: '잠시 뒤에 다시 시도해 주세요.',
});

const offerChanged: NoticeText = {
  kind: 'info',
  title: '확인한 내용이 바뀌었어요',
  description: '바뀐 내용을 확인하고 다시 눌러 주세요.',
};
const holdChanged: NoticeText = {
  kind: 'info',
  title: '홀딩 상태가 바뀌었어요',
  description: '최신 수강권 정보를 불러왔어요.',
};
export const PASS_GONE = '이 수강권을 더 볼 수 없어요';

/**
 * 하지 않은 일의 까닭. gone은 회수돼 더 볼 수 없는 수강권, conflict는 예약이나 대기와 겹친 것이라 겹친
 * 수업을 찾아 보인다. notice가 null이면 화면의 다른 글이 이미 까닭을 알린다.
 */
export type HoldRefusal =
  | { kind: 'gone' }
  | { kind: 'conflict' }
  | { kind: 'notice'; notice: NoticeText | null };

/** 확정한 뒤 새로 읽은 것. 읽지 못했으면 null이다. closed는 센터가 지금 홀딩을 받지 않는지다. */
export type Latest = { passes: PassList; closed: boolean; today: string } | null;

const tell = (notice: NoticeText | null): HoldRefusal => ({ kind: 'notice', notice });

/** 확인창의 내용이 달라졌을 때도 쓴다. 그때의 code는 STATE_CHANGED다. */
export function explainApply(code: string, passId: string, latest: Latest): HoldRefusal {
  if (code === 'PASS_REVOKED') return { kind: 'gone' };
  if (!latest) return tell(getHoldFailedNotice('create_hold'));
  const pass = latest.passes.passes.find((item) => item.passId === passId);
  if (!pass) return { kind: 'gone' };
  if (latest.closed) return tell(null);
  const block = getApplyBlock(pass, latest.today);
  if (block?.notice) return tell(null);
  if (block) {
    if (pass.holdsLeft > 0) return tell(holdChanged);
    return tell({
      kind: 'warn',
      title: '남은 홀딩 횟수가 없어요',
      description:
        '최신 수강권 정보를 불러왔어요. 홀딩 횟수가 없으면 일수가 남아도 신청할 수 없어요.',
    });
  }
  if (code === 'HOLD_CONFLICT') return { kind: 'conflict' };
  const changed = ['STATE_CHANGED', 'HOLD_LIMIT_EXCEEDED', 'INVALID_INPUT'].includes(code);
  return tell(changed ? offerChanged : getHoldFailedNotice('create_hold'));
}

/** visible은 확정할 때 그 수강권의 카드가 보였는지다. */
export function explainChange(
  code: string,
  { hold, visible }: { hold: ManagedHold; visible: boolean },
  latest: Latest,
): HoldRefusal {
  if (code === 'PASS_REVOKED') return { kind: 'gone' };
  const operation = operationOf(hold);
  if (!latest) return tell(getHoldFailedNotice(operation));
  const { passes, manageableHolds } = latest.passes;
  if (visible && !passes.some(({ passId }) => passId === hold.passId)) return { kind: 'gone' };
  if (latest.closed) return tell(null);
  const now = manageableHolds.find(({ holdId }) => holdId === hold.holdId);
  if (now?.status !== hold.status) return tell(holdChanged);
  if (code === 'HOLD_CONFLICT') return { kind: 'conflict' };
  return tell(code === 'STATE_CHANGED' ? offerChanged : getHoldFailedNotice(operation));
}

/** 보낸 뒤 처리되지 않은 결과를 explain에 넘길 수 있게 바꾼다. 처리됐거나 따라가지 않는 요청이면 null이다. */
export function refusalOf(
  operation: HoldOperation,
  outcome: Outcome,
  explain: (code: string) => HoldRefusal,
): HoldRefusal | null {
  switch (outcome.kind) {
    case 'done':
    case 'dropped':
      return null;
    case 'denied':
      return tell({
        kind: 'warn',
        title: '이 홀딩의 결과를 확인할 수 없어요',
        description: '내 센터 정보를 다시 불러올게요.',
      });
    case 'expired':
      return tell(getHoldFailedNotice(operation));
    case 'rejected':
      return explain(outcome.code);
  }
}

/** 서버가 예약이나 대기와 겹친다고 한 홀딩 변경 */
export type Conflict = { operation: HoldOperation; range: ConflictRange | null };

/** 겹친 수업의 안내와 목록. reason이 있으면 이 날짜로는 신청할 수 없다. */
export type ConflictView = { notice: NoticeText | null; list: HoldConflict[]; reason?: string };
export const NO_CONFLICT: ConflictView = { notice: null, list: [] };

/**
 * items는 찾은 수업이고 아직 모르면 undefined다. shown은 겹친 수업을 이미 보였는지다. 보인 뒤에
 * 비었으면 회원이 모두 취소한 것이라 안내를 지운다.
 */
export function getConflictView(
  { operation, range }: Conflict,
  items: HoldConflict[] | undefined,
  shown: boolean,
): ConflictView {
  // 취소하거나 끝낼 때 줄어드는 기간을 모르면(카드가 숨은 수강권) 어느 수업인지 짚지 않는다.
  const shortened = (description: string): NoticeText => ({
    kind: 'warn',
    title: '줄어드는 기간에 예약한 수업이 있어요',
    description,
  });
  if (!range) {
    const notice = shortened('줄어드는 기간의 예약이나 대기를 먼저 취소해 주세요.');
    return { notice, list: [] };
  }
  if (!items) return NO_CONFLICT;
  // 찾는 사이에 겹친 것이 없어졌다.
  if (items.length === 0) {
    return shown ? NO_CONFLICT : { notice: getHoldFailedNotice(operation), list: [] };
  }
  if (operation !== 'create_hold') {
    return { notice: shortened('아래 수업을 먼저 취소해 주세요.'), list: items };
  }
  if (items.some(({ period }) => period === 'past')) {
    return {
      notice: {
        kind: 'warn',
        title: '오늘부터는 홀딩할 수 없어요',
        description: '오늘 시작한 수업이 있어요. 내일부터 신청해 주세요.',
      },
      list: [],
      reason: '내일부터 신청할 수 있어요',
    };
  }
  return {
    notice: {
      kind: 'warn',
      title: '이 기간에 예약한 수업이 있어요',
      description: '아래 수업을 먼저 취소한 뒤 다시 신청해 주세요.',
    },
    list: items,
    ...(items.some(({ canCancel }) => !canCancel) && {
      reason: '겹치는 수업을 취소하면 신청할 수 있어요',
    }),
  };
}
