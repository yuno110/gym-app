import assert from 'node:assert/strict';
import test from 'node:test';

import type { PassList } from '../../../contracts/generated/member/index.ts';
import type { HoldConflict } from '../queries/member-queries.ts';
import {
  canHold,
  explainApply,
  explainChange,
  getApplyBlock,
  getApplyOffer,
  getChangeOffer,
  getConflictView,
  getEndRange,
  getEndRangeText,
  getHoldButtonReason,
  getHoldCheckingNotice,
  getStartRange,
  getStartRangeText,
  holdPeriod,
  keepDates,
  refusalOf,
  type HoldOffer,
  type ManagedHold,
} from './hold-offer.ts';
import type { Pass } from './pass-view.ts';

const today = '2027-01-10';
const pass = {
  passId: 'p1',
  name: '그룹 10회권',
  startsOn: '2027-01-01',
  endsOn: '2027-03-31',
  holdDaysLimit: 10,
  holdDaysLeft: 10,
  holdCountLimit: 2,
  holdsLeft: 2,
  holds: [],
} as unknown as Pass;
const withPass = (change: Partial<Pass>) => ({ ...pass, ...change });
const withHold = (status: Pass['holds'][number]['status'], effectiveEnd = today) =>
  withPass({ holds: [{ holdId: 'h1', status, effectiveEnd } as Pass['holds'][number]] });
const plain = (text: string) => text.replaceAll('\u2060', '').replaceAll('\u00A0', ' ');
const lines = (offer: HoldOffer | null) =>
  offer?.items.map(({ text, value }) => plain(value ? `${text} ${value}` : text));

test('날짜는 오늘과 시작일 중 늦은 날부터, 남은 일수와 종료일 안에서 고른다', () => {
  assert.deepEqual(getStartRange(pass, today), { min: today, max: '2027-03-31' });
  const upcoming = withPass({ startsOn: '2027-01-20' });
  assert.deepEqual(getStartRange(upcoming, today), { min: '2027-01-20', max: '2027-03-31' });
  assert.deepEqual(getEndRange(pass, '2027-01-25'), { min: '2027-01-25', max: '2027-02-03' });
  assert.equal(getEndRange(pass, '2027-03-25').max, '2027-03-31');
  assert.equal(getEndRange(withPass({ holdDaysLeft: 1 }), '2027-01-25').max, '2027-01-25');
  // 해와 윤달을 넘긴다.
  assert.equal(getEndRange(withPass({ endsOn: '2028-03-31' }), '2027-12-28').max, '2028-01-06');
  assert.equal(getEndRange(withPass({ endsOn: '2028-03-31' }), '2028-02-25').max, '2028-03-05');
  assert.equal(getStartRangeText(pass, today), '오늘부터 3월 31일까지 고를 수 있어요.');
  assert.equal(getStartRangeText(upcoming, today), '1월 20일부터 3월 31일까지 고를 수 있어요.');
  assert.equal(
    getEndRangeText(pass, '2027-01-25', today),
    '남은 홀딩 일수 안에서 2월 3일까지 고를 수 있어요.',
  );
});

test('고를 수 없게 된 날은 비운다', () => {
  const dates = { startsOn: today, requestedEnd: '2027-01-14' };
  assert.deepEqual(keepDates(pass, dates, today), dates);
  assert.deepEqual(keepDates(pass, dates, '2027-01-11'), {});
  assert.deepEqual(keepDates(withPass({ holdDaysLeft: 4 }), dates, today), { startsOn: today });
});

test('기간은 하루짜리와 다른 해를 구별한다', () => {
  assert.equal(
    plain(holdPeriod('2027-01-25', '2027-01-29', today)),
    '1월 25일 (월) ~ 1월 29일 (금)',
  );
  assert.equal(plain(holdPeriod('2027-01-13', '2027-01-13', today)), '1월 13일 (수) 하루');
  assert.equal(
    plain(holdPeriod('2027-12-31', '2028-01-01', today)),
    '12월 31일 (금) ~ 2028년 1월 1일 (토)',
  );
});

test('신청 확인창은 줄어드는 횟수와 일수, 늘어나는 종료일을 보인다', () => {
  const dates = { startsOn: '2027-01-25', requestedEnd: '2027-01-29' };
  const offer = getApplyOffer(pass, dates, today);
  assert.equal(offer?.title, '그룹 10회권을 홀딩할까요?');
  assert.deepEqual(lines(offer), [
    '1월 25일 (월) ~ 1월 29일 (금)',
    '홀딩 횟수 2회 → 1회',
    '홀딩 일수 10일 → 5일',
    '종료일 3월 31일 → 4월 5일',
  ]);
  assert.equal(offer?.warning, undefined);
  assert.deepEqual(offer?.range, {
    passId: 'p1',
    fromDate: '2027-01-25',
    untilDate: '2027-01-30',
  });
});

test('오늘 시작하는 홀딩은 취소할 수 없다고 먼저 알린다', () => {
  const offer = getApplyOffer(pass, { startsOn: today, requestedEnd: today }, today);
  assert.match(offer?.warning ?? '', /^오늘 시작하는 홀딩은 취소할 수 없어요/);
  assert.equal(offer?.warned, true);
  assert.equal(lines(offer)?.[3], '종료일 3월 31일 → 4월 1일');
});

test('신청할 수 없는 까닭', () => {
  const reason = (from: Pass) => getApplyBlock(from, today)?.reason;
  assert.equal(reason(pass), undefined);
  // 취소하면 횟수가 돌아오므로 횟수보다 예정된 홀딩을 먼저 알린다.
  assert.equal(
    reason({ ...withHold('scheduled'), holdsLeft: 0 }),
    '예정된 홀딩이 끝나거나 취소되면 신청할 수 있어요',
  );
  assert.equal(reason({ ...withHold('ongoing'), holdsLeft: 0 }), '남은 홀딩 횟수가 없어요');
  assert.equal(reason(withHold('ongoing')), '진행 중인 홀딩이 끝나면 신청할 수 있어요');
  assert.equal(reason(withHold('ended_early')), '내일부터 신청할 수 있어요');
  assert.equal(reason(withHold('ended_early', '2027-01-09')), undefined);
  assert.equal(reason(withHold('cancelled')), undefined);
  assert.equal(reason(withPass({ holdDaysLeft: 0 })), '남은 홀딩 일수가 없어요');
  assert.equal(canHold(withPass({ holdDaysLimit: 0, holdCountLimit: 0 })), false);
  assert.equal(canHold(withPass({ holdCountLimit: 0 })), true);
});

const scheduled: ManagedHold = {
  holdId: 'h1',
  passId: 'p1',
  startsOn: '2027-01-25',
  requestedEnd: '2027-01-29',
  effectiveEnd: '2027-01-29',
  status: 'scheduled',
};
const ongoing: ManagedHold = { ...scheduled, startsOn: '2027-01-08', requestedEnd: '2027-01-14', status: 'ongoing' };
const held = withPass({ endsOn: '2027-04-05' });

test('취소 확인창은 돌아오는 횟수와 일수, 당겨지는 종료일을 보인다', () => {
  const offer = getChangeOffer(scheduled, held, today);
  assert.deepEqual(lines(offer), [
    '홀딩 횟수 1회와 5일이 돌아와요',
    '종료일 4월 5일 → 3월 31일',
  ]);
  assert.deepEqual(offer.range, { passId: 'p1', fromDate: '2027-04-01', untilDate: '2027-04-06' });
});

test('끝내기 확인창은 오늘까지 쉰 것으로 계산한다', () => {
  const offer = getChangeOffer(ongoing, held, today);
  assert.deepEqual(lines(offer), [
    '오늘(1월 10일)까지 쉰 것으로 계산해요',
    '쓰지 않은 4일은 돌려받고, 홀딩 횟수 1회는 돌아오지 않아요',
    '종료일 4월 5일 → 4월 1일',
    '내일부터 예약할 수 있어요',
  ]);
  const last = getChangeOffer(ongoing, held, '2027-01-14');
  assert.deepEqual(lines(last), [
    '오늘(1월 14일)까지 쉰 것으로 계산해요',
    '돌려받을 일수가 없고, 홀딩 횟수 1회도 돌아오지 않아요',
    '내일부터 예약할 수 있어요',
  ]);
  assert.equal(last.range, null);
});

test('카드가 숨은 수강권이면 종료일 대신 당겨지는 날수를 보인다', () => {
  const offer = getChangeOffer(scheduled, undefined, today);
  assert.equal(lines(offer)?.[1], '수강권 종료일이 5일 당겨져요');
  assert.equal(offer.range, null);
});

const latest = (from: Pass | undefined, holds: ManagedHold[] = [], closed = false) => ({
  passes: { passes: from ? [from] : [], manageableHolds: holds } as PassList,
  closed,
  today,
});
const titleOf = (refusal: ReturnType<typeof explainApply>) =>
  refusal.kind === 'notice' ? (refusal.notice?.title ?? null) : refusal.kind;

test('신청이 거절된 까닭은 새로 읽은 수강권으로 정한다', () => {
  const title = (code: string, now: Parameters<typeof explainApply>[2]) =>
    titleOf(explainApply(code, 'p1', now));
  assert.equal(title('HOLD_CONFLICT', latest(pass)), 'conflict');
  assert.equal(title('HOLD_CONFLICT', latest(withHold('scheduled'))), '홀딩 상태가 바뀌었어요');
  // 오늘 끝낸 홀딩은 화면의 다른 안내가 이미 알린다.
  assert.equal(title('HOLD_CONFLICT', latest(withHold('ended_early'))), null);
  const none = latest(withPass({ holdsLeft: 0 }));
  assert.equal(title('HOLD_LIMIT_EXCEEDED', none), '남은 홀딩 횟수가 없어요');
  assert.equal(title('HOLD_LIMIT_EXCEEDED', latest(pass)), '확인한 내용이 바뀌었어요');
  assert.equal(title('PASS_REVOKED', null), 'gone');
  assert.equal(title('STATE_CHANGED', latest(undefined)), 'gone');
  assert.equal(title('STATE_CHANGED', latest(pass, [], true)), null);
  assert.equal(title('STATE_CHANGED', null), '홀딩을 신청하지 못했어요');
  assert.equal(title('TEMPORARILY_UNAVAILABLE', latest(pass)), '홀딩을 신청하지 못했어요');
});

test('취소와 끝내기가 거절된 까닭', () => {
  const title = (code: string, now: Parameters<typeof explainChange>[2], visible = true) =>
    titleOf(explainChange(code, { hold: scheduled, visible }, now));
  assert.equal(title('HOLD_CONFLICT', latest(held, [scheduled])), 'conflict');
  assert.equal(title('STATE_CHANGED', latest(held)), '홀딩 상태가 바뀌었어요');
  const started: ManagedHold = { ...scheduled, status: 'ongoing' };
  assert.equal(title('STATE_CHANGED', latest(held, [started])), '홀딩 상태가 바뀌었어요');
  assert.equal(title('STATE_CHANGED', latest(held, [scheduled])), '확인한 내용이 바뀌었어요');
  assert.equal(title('STATE_CHANGED', latest(undefined, [scheduled])), 'gone');
  assert.equal(title('HOLD_CONFLICT', latest(undefined, [scheduled]), false), 'conflict');
  assert.equal(title('STATE_CHANGED', null), '홀딩을 취소하지 못했어요');
});

test('처리됐으면 거절이 아니고, 확인할 권한이 없으면 그렇게 알린다', () => {
  const explain = () => ({ kind: 'conflict' }) as const;
  assert.equal(refusalOf('end_hold', { kind: 'done', refreshed: false }, explain), null);
  const denied = refusalOf('end_hold', { kind: 'denied', refreshed: true }, explain);
  assert.equal(denied && titleOf(denied), '이 홀딩의 결과를 확인할 수 없어요');
  const expired = refusalOf('end_hold', { kind: 'expired', refreshed: true }, explain);
  assert.equal(expired && titleOf(expired), '홀딩을 끝내지 못했어요');
});

test('겹친 수업의 안내', () => {
  const item = { classId: 'l1', period: 'upcoming', canCancel: true } as HoldConflict;
  const range = { passId: 'p1', fromDate: today, untilDate: '2027-01-12' };
  const apply = (items: HoldConflict[] | undefined, shown = false) =>
    getConflictView({ operation: 'create_hold', range }, items, shown);
  assert.equal(apply(undefined).notice, null);
  assert.equal(apply([item]).notice?.title, '이 기간에 예약한 수업이 있어요');
  assert.equal(apply([item]).reason, undefined);
  const late = apply([item, { ...item, canCancel: false }]);
  assert.equal(late.reason, '겹치는 수업을 취소하면 신청할 수 있어요');
  assert.equal(late.list.length, 2);
  // 이미 시작한 수업은 취소할 수 없어 오늘부터는 홀딩할 수 없다.
  const started = apply([item, { ...item, period: 'past' }]);
  assert.equal(started.notice?.title, '오늘부터는 홀딩할 수 없어요');
  assert.deepEqual(started.list, []);
  // 회원이 모두 취소했으면 안내가 사라지고, 처음부터 없었으면 다시 해 보게 한다.
  assert.equal(apply([], true).notice, null);
  assert.equal(apply([]).notice?.title, '홀딩을 신청하지 못했어요');

  const end = getConflictView({ operation: 'end_hold', range }, [item], false);
  assert.equal(end.notice?.description, '아래 수업을 먼저 취소해 주세요.');
  const hidden = getConflictView({ operation: 'end_hold', range: null }, undefined, false);
  assert.match(hidden.notice?.description ?? '', /^줄어드는 기간의 예약이나 대기를/);
});

test('버튼의 사유와 결과 확인 안내', () => {
  const both = { closed: true, offline: true };
  assert.equal(getHoldButtonReason('end_hold', both), '지금은 홀딩을 끝낼 수 없어요');
  const offline = { closed: false, offline: true };
  assert.equal(getHoldButtonReason('cancel_hold', offline), '연결되면 취소할 수 있어요');
  const pending = (phase: string, unsure = false) =>
    getHoldCheckingNotice({ command: { operation: 'create_hold' }, phase, unsure } as never);
  assert.equal(pending('sending'), null);
  assert.equal(pending('checking')?.title, '홀딩 신청 결과를 확인하는 중');
  assert.equal(pending('waiting', true)?.kind, 'warn');
});
