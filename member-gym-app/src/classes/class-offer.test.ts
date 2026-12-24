import assert from 'node:assert/strict';
import test from 'node:test';

import type { ClassDetail } from '../../../contracts/generated/member/index.ts';
import type { Command } from '../commands/commands.ts';
import type { Pass } from '../passes/pass-view.ts';
import { NOTHING_LEFT } from '../queries/member-queries.ts';
import {
  findUsedPass,
  getBlockCode,
  getBlockedNotice,
  getCancelOffer,
  getCheckingNotice,
  getEndedNotice,
  getNewOffer,
  getOutcomeNotice,
  getSheetButton,
  hasNewWarning,
  isSameOffer,
} from './class-offer.ts';

const today = '2027-01-10';
type Choice = ClassDetail['choices'][number];
const count: Choice = {
  passId: 'p1',
  name: '그룹 10회권',
  startsOn: '2027-01-01',
  endsOn: '2027-03-31',
  remainingUses: 4,
  afterBooking: 3,
  cancelsLeft: 2,
  eligible: true,
  reasons: [],
  blockedHold: null,
};
const free: Choice = {
  ...count,
  passId: 'p2',
  name: '1개월 자유권',
  remainingUses: null,
  afterBooking: null,
  cancelsLeft: null,
};
const detail = (change: Partial<ClassDetail> = {}) =>
  ({
    classId: 'c1',
    title: '기초 요가',
    startsAt: '2027-01-13T10:00:00Z',
    endsAt: '2027-01-13T11:00:00Z',
    cancelClosesAt: '2027-01-13T07:00:00Z',
    action: 'book',
    choices: [count, free],
    selectedPassId: 'p1',
    mine: null,
    confirmedCount: 7,
    capacity: 8,
    cancelBlock: null,
    cancelClosed: false,
    bookingClosed: false,
    canCancelBooking: false,
    canCancelWait: false,
    canAutoConfirm: true,
    canRebook: true,
    ...change,
  }) as ClassDetail;
const mine = (status: 'confirmed' | 'waiting', change: Partial<ClassDetail> = {}) =>
  detail({
    action: status,
    choices: [],
    mine: { bookingId: 'b1', rank: null, status, attendance: null } as ClassDetail['mine'],
    canCancelBooking: status === 'confirmed',
    canCancelWait: status === 'waiting',
    ...change,
  });
const used = { passId: 'p1', remainingUses: 4, cancelsLeft: 2 } as Pass;
const texts = (offer: ReturnType<typeof getNewOffer>) =>
  offer?.items.map(({ text, value }) =>
    [text, value?.replaceAll('\u00A0', ' ').replaceAll('\u2060', '')].filter(Boolean).join(' '),
  );

test('예약 확인창은 차감, 취소 가능 횟수, 취소 마감 순서로 보인다', () => {
  const offer = getNewOffer(detail(), count, today);
  assert.deepEqual(offer?.action, {
    operation: 'book_class',
    input: { classId: 'c1', passId: 'p1' },
  });
  assert.equal(offer?.title, '기초 요가를 예약할까요?');
  assert.equal(offer?.warning, undefined);
  assert.deepEqual(texts(offer), [
    '그룹 10회권에서 1회 차감 (4회 → 3회)',
    '취소 가능 횟수 2회',
    '취소 마감 1월 13일 (수) 16:00',
  ]);
  assert.deepEqual(texts(getNewOffer(detail(), free, today))?.slice(0, 2), [
    '1개월 자유권으로 예약하고 횟수는 차감되지 않아요',
    '취소 가능 횟수 제한 없음',
  ]);
  const titled = (title: string) => getNewOffer(detail({ title }), count, today)?.title;
  assert.equal(titled('필라테스 입문'), '필라테스 입문을 예약할까요?');
  assert.equal(titled('PT'), 'PT을(를) 예약할까요?');
});

test('앱에서 취소할 수 없는 예약이면 맨 앞에 알린다', () => {
  const none = getNewOffer(detail(), { ...count, cancelsLeft: 0 }, today);
  assert.equal(none?.warning, '이 예약은 앱에서 취소할 수 없어요');
  assert.equal(none?.warned, true);
  assert.equal(texts(none)?.[1], '취소 가능 횟수 ⚠ 0회');
  assert.equal(getNewOffer(detail({ cancelClosed: true }), free, today)?.warned, true);
});

test('대기 신청은 지금 차감되지 않는다고 알리고, 기간권이면 나중에도 차감되지 않는다', () => {
  const full = detail({ action: 'join_waitlist' });
  const offer = getNewOffer(full, { ...count, afterBooking: null }, today);
  assert.equal(offer?.action.operation, 'join_waitlist');
  assert.equal(offer?.title, '기초 요가 대기를 신청할까요?');
  assert.deepEqual(texts(offer), [
    '지금은 차감되지 않아요',
    '빈자리가 생기면 자동으로 예약되고 1회 차감돼요',
    '취소 마감 1월 13일 (수) 16:00',
  ]);
  assert.equal(
    texts(getNewOffer(full, free, today))?.[1],
    '빈자리가 생기면 자동으로 예약되고 횟수는 차감되지 않아요',
  );
});

test('예약 취소는 돌아오는 횟수와 줄어드는 취소 가능 횟수를 보인다', () => {
  const offer = getCancelOffer(mine('confirmed'), used);
  assert.deepEqual(offer?.action, { operation: 'cancel_booking', input: { bookingId: 'b1' } });
  assert.deepEqual(texts(offer), [
    '횟수 1회가 복구돼요 (4회 → 5회)',
    '취소 가능 횟수가 1회 줄어요 (2회 → 1회)',
  ]);
  const unlimited = { ...used, remainingUses: null, cancelsLeft: null } as Pass;
  assert.deepEqual(texts(getCancelOffer(mine('confirmed'), unlimited)), []);

  const closed = getCancelOffer(mine('confirmed', { canRebook: false, bookingClosed: true }), used);
  assert.equal(texts(closed)?.at(-1), '취소하면 다시 예약할 수 없어요');
  const paused = getCancelOffer(mine('confirmed', { canRebook: false }), used);
  assert.match(texts(paused)?.at(-1) ?? '', /^지금은 새 예약을 받지 않아요/);
  assert.deepEqual([offer?.warned, closed?.warned, paused?.warned], [false, true, true]);

  // 횟수를 모르거나 마감이 지났으면 확인창을 만들지 않는다.
  assert.equal(getCancelOffer(mine('confirmed'), undefined), null);
  assert.equal(getCancelOffer(mine('confirmed', { canCancelBooking: false }), used), null);
});

test('예약에 쓴 수강권은 14와 17이 맞을 때만 쓴다', () => {
  assert.equal(findUsedPass(mine('confirmed'), [used]), used);
  assert.equal(findUsedPass(mine('confirmed'), []), undefined);
  assert.equal(findUsedPass(mine('confirmed'), [{ ...used, cancelsLeft: 0 }]), undefined);
});

test('대기 취소는 횟수가 바뀌지 않는다고 알리고 수강권을 몰라도 된다', () => {
  const offer = getCancelOffer(mine('waiting'), undefined);
  assert.deepEqual(offer?.action, { operation: 'cancel_wait', input: { bookingId: 'b1' } });
  assert.deepEqual(texts(offer), ['대기 순번이 없어져요', '횟수와 취소 가능 횟수는 바뀌지 않아요']);
  assert.equal(getCancelOffer(mine('waiting', { canAutoConfirm: false }), undefined)?.items.length, 3);
});

test('확인한 내용이 하나라도 다르면 같은 내용이 아니다', () => {
  const offer = getNewOffer(detail(), count, today)!;
  assert.equal(isSameOffer(offer, getNewOffer(detail(), { ...count }, today)), true);
  const fewer = { ...count, remainingUses: 3, afterBooking: 2 };
  assert.equal(isSameOffer(offer, getNewOffer(detail(), fewer, today)), false);
  const later = detail({ startsAt: '2027-01-13T10:30:00Z' });
  assert.equal(isSameOffer(offer, getNewOffer(later, count, today)), false);
  const booked = getCancelOffer(mine('confirmed'), used)!;
  const rebooked = mine('confirmed', { mine: { bookingId: 'b2' } as ClassDetail['mine'] });
  assert.equal(isSameOffer(booked, getCancelOffer(rebooked, used)), false);
  assert.equal(isSameOffer(offer, null), false);
});

test('다시 보내기 전에는 회원이 보지 못한 취소 불가·재예약 불가만 막는다', () => {
  const lesson = { centerId: 'a', classId: 'c1', warned: false };
  const command = (operation: string, input: object) =>
    ({ operation, input, requestId: 'r1' }) as unknown as Command;
  const book = command('book_class', { classId: 'c1', passId: 'p1' });
  assert.equal(hasNewWarning(book, lesson, detail()), false);
  assert.equal(hasNewWarning(book, lesson, detail({ cancelClosed: true })), true);
  assert.equal(hasNewWarning(book, { ...lesson, warned: true }, detail({ cancelClosed: true })), false);
  // 횟수가 달라진 것과 이미 처리된 것은 서버에 맡긴다.
  const fewer = detail({ choices: [{ ...count, remainingUses: 1, afterBooking: 0 }] });
  assert.equal(hasNewWarning(book, lesson, fewer), false);
  assert.equal(hasNewWarning(book, lesson, mine('confirmed', { cancelClosed: true })), false);
  const cancel = command('cancel_booking', { bookingId: 'b1' });
  assert.equal(hasNewWarning(cancel, lesson, mine('confirmed')), false);
  assert.equal(hasNewWarning(cancel, lesson, mine('confirmed', { canRebook: false })), true);
  assert.equal(hasNewWarning(cancel, lesson, detail({ canRebook: false })), false);
});

test('보내기 직전에 달라진 까닭은 서버의 거절과 같은 코드다', () => {
  const book = getNewOffer(detail(), count, today)!.action;
  const code = (change: Partial<ClassDetail>) => getBlockCode(book, detail(change));
  assert.equal(code({ action: 'join_waitlist' }), 'CLASS_FULL');
  assert.equal(code({ action: 'waitlist_closed' }), 'CLASS_FULL');
  assert.equal(code({ action: 'booking_closed' }), 'BOOKING_CLOSED');
  assert.equal(code({ action: 'conflict' }), 'TIME_CONFLICT');
  assert.equal(code({ choices: [free] }), 'PASS_REVOKED');
  const held: Choice = { ...count, eligible: false, reasons: ['PASS_ON_HOLD'] };
  assert.equal(code({ choices: [held, free] }), 'PASS_ON_HOLD');
  assert.equal(getBlockCode(book, mine('confirmed')), 'STATE_CHANGED');
  const wait = getNewOffer(detail({ action: 'join_waitlist' }), count, today)!.action;
  assert.equal(getBlockCode(wait, detail()), 'STATE_CHANGED');
  assert.equal(getBlockCode(wait, detail({ action: 'waitlist_closed' })), 'WAITLIST_CLOSED');
  const cancel = getCancelOffer(mine('confirmed'), used)!.action;
  const late = mine('confirmed', { cancelBlock: 'CANCEL_CLOSED', canCancelBooking: false });
  assert.equal(getBlockCode(cancel, late), 'CANCEL_CLOSED');
});

test('거절되면 차감되지 않았다고 알리고 회원이 다음 일을 고르게 한다', () => {
  const title = (...input: Parameters<typeof getBlockedNotice>) => getBlockedNotice(...input)?.title;
  assert.deepEqual(getBlockedNotice('book_class', 'CLASS_FULL', detail({ action: 'join_waitlist' })), {
    kind: 'info',
    title: '방금 마지막 자리가 찼어요',
    description:
      '예약되지 않았고 횟수도 차감되지 않았어요. 원하면 대기 신청을 눌러 주세요.',
  });
  // 대기도 할 수 없으면 없는 버튼을 누르라고 하지 않는다.
  assert.equal(
    getBlockedNotice('book_class', 'CLASS_FULL', detail({ action: 'waitlist_closed' }))?.description,
    '예약되지 않았고 횟수도 차감되지 않았어요.',
  );
  assert.equal(title('book_class', 'PASS_ON_HOLD', detail()), '고른 수강권을 쓸 수 없어요');
  assert.equal(title('book_class', 'STATE_CHANGED', mine('confirmed')), '이미 예약된 수업이에요');
  assert.equal(title('join_waitlist', 'STATE_CHANGED', mine('waiting')), '이미 대기 중인 수업이에요');
  assert.equal(title('join_waitlist', 'STATE_CHANGED', detail()), '방금 자리가 났어요');
  assert.equal(title('book_class', 'STATE_CHANGED', detail()), '확인한 내용이 바뀌었어요');
  assert.equal(title('cancel_wait', 'STATE_CHANGED', mine('confirmed')), '방금 예약이 확정됐어요');
  assert.equal(title('cancel_wait', 'STATE_CHANGED', detail()), '대기가 이미 끝났어요');
  assert.equal(title('cancel_booking', 'STATE_CHANGED', detail()), '이미 취소된 예약이에요');
  const late = mine('confirmed', { cancelBlock: 'CANCEL_CLOSED' });
  assert.equal(getBlockedNotice('cancel_booking', 'CANCEL_CLOSED', late), null);
  assert.equal(
    title('cancel_booking', 'CANCEL_CLOSED', undefined),
    '이 예약은 앱에서 취소할 수 없어요',
  );
});

test('처리하지 못했거나 결과를 볼 수 없으면 그렇게 알린다', () => {
  const seen = detail();
  const failed = getOutcomeNotice('cancel_booking', { kind: 'expired', refreshed: true }, detail(), seen);
  assert.equal(failed?.title, '예약을 취소하지 못했어요');
  const busy = { kind: 'rejected', code: 'TEMPORARILY_UNAVAILABLE', refreshed: true } as const;
  assert.equal(getOutcomeNotice('book_class', busy, detail(), seen)?.title, '예약하지 못했어요');
  assert.equal(
    getOutcomeNotice('book_class', { kind: 'denied', refreshed: true }, detail(), seen)?.title,
    '이 예약의 결과를 확인할 수 없어요',
  );
  const done = { kind: 'done', refreshed: false } as const;
  assert.equal(getOutcomeNotice('book_class', done, detail(), seen), null);
});

test('더 할 것이 없는 수업이면 하려던 일이 이미 끝났다고 알리고 다시 하라고 하지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-13T06:59:59Z') });
  const waiting = mine('waiting', { canCancelWait: true });
  assert.deepEqual(getEndedNotice('cancel_booking', mine('confirmed')), {
    kind: 'info',
    title: '이미 취소된 예약이에요',
    description: '최신 상태로 다시 보여 드려요.',
  });
  // 취소 마감 전에 끝났으면 다른 곳에서 취소한 것이라 마감이 지났다고 하지 않는다.
  assert.deepEqual(getEndedNotice('cancel_wait', waiting), {
    kind: 'info',
    title: '대기가 이미 끝났어요',
    description: '최신 상태로 다시 보여 드려요.',
  });
  t.mock.timers.setTime(Date.parse('2027-01-13T07:00:00Z'));
  assert.deepEqual(getEndedNotice('cancel_wait', waiting), {
    kind: 'info',
    title: '대기가 이미 끝났어요',
    description: '취소 마감이 지나 대기가 끝났어요. 횟수는 차감되지 않았어요.',
  });
  assert.deepEqual(getEndedNotice('book_class', detail()), {
    kind: 'warn',
    title: '예약되지 않았어요',
    description: '횟수는 차감되지 않았어요.',
  });
  assert.deepEqual(getEndedNotice('join_waitlist', detail({ action: 'join_waitlist' })), {
    kind: 'warn',
    title: '대기를 신청하지 못했어요',
    description: '횟수는 차감되지 않았어요.',
  });
});

test('보낸 뒤 더 할 것이 없는 수업이 됐으면 거절된 까닭 대신 이미 끝났다고 알린다', () => {
  const seen = mine('confirmed');
  const title = (outcome: Parameters<typeof getOutcomeNotice>[1]) =>
    getOutcomeNotice('cancel_booking', outcome, NOTHING_LEFT, seen)?.title;
  assert.equal(title({ kind: 'expired', refreshed: true }), '이미 취소된 예약이에요');
  assert.equal(
    title({ kind: 'rejected', code: 'STATE_CHANGED', refreshed: true }),
    '이미 취소된 예약이에요',
  );
  assert.equal(title({ kind: 'done', refreshed: true }), undefined);
  assert.equal(title({ kind: 'denied', refreshed: true }), '이 예약의 결과를 확인할 수 없어요');
});

test('결과를 한 번 물어도 모르면 다시 하지 말라고 알린다', () => {
  const notice = (phase: 'sending' | 'checking' | 'waiting', unsure: boolean) =>
    getCheckingNotice({
      command: { operation: 'join_waitlist' } as unknown as Command,
      phase,
      unsure,
    })?.title;
  assert.equal(notice('sending', false), undefined);
  assert.equal(notice('checking', false), '대기 신청 결과를 확인하는 중');
  assert.equal(notice('waiting', true), '대기 신청 결과 확인 중');
  assert.equal(notice('checking', true), '대기 신청 결과 확인 중');
});

test('시트의 버튼은 지금 할 수 있는 일 하나이고, 막혔으면 까닭을 보인다', () => {
  const button = (change: ClassDetail, selected: Choice | undefined = count, offline = false) => {
    const { label, disabledReason } = getSheetButton(change, { selected, offline }) ?? {};
    return [label, disabledReason];
  };
  assert.deepEqual(button(detail()), ['예약하기', undefined]);
  assert.deepEqual(button(detail(), count, true), ['예약하기', '연결되면 예약할 수 있어요']);
  assert.equal(
    getSheetButton(detail(), { selected: undefined, offline: false })?.disabledReason,
    '수강권을 고르면 예약할 수 있어요',
  );
  assert.deepEqual(button(detail({ action: 'join_waitlist' })), ['대기 신청', undefined]);
  assert.deepEqual(button(detail({ action: 'need_pass' })), [
    '예약하기',
    '쓸 수 있는 수강권이 있으면 예약할 수 있어요',
  ]);
  assert.deepEqual(button(detail({ action: 'need_pass', confirmedCount: 8 })), [
    '대기 신청',
    '쓸 수 있는 수강권이 있으면 신청할 수 있어요',
  ]);
  assert.deepEqual(button(mine('confirmed')), ['예약취소', undefined]);
  assert.deepEqual(button(mine('confirmed', { cancelBlock: 'CANCEL_LIMIT_EXCEEDED' })), [
    '예약취소',
    '취소 가능 횟수가 남지 않았어요',
  ]);
  assert.deepEqual(button(mine('waiting'), undefined, true), [
    '대기 취소',
    '연결되면 취소할 수 있어요',
  ]);
  for (const action of ['booking_closed', 'conflict', 'waitlist_closed', 'ended'] as const) {
    assert.equal(getSheetButton(detail({ action }), { selected: undefined, offline: false }), null);
  }
});

test('취소가 거절됐는데 상세를 모르면 이미 취소됐다고 하지 않는다', () => {
  const rejected = { kind: 'rejected', code: 'STATE_CHANGED', refreshed: false } as const;
  const notice = getOutcomeNotice('cancel_booking', rejected, undefined, mine('confirmed'));
  assert.equal(notice?.title, '예약을 취소하지 못했어요');
});
