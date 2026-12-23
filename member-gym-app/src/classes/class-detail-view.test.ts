import assert from 'node:assert/strict';
import test from 'node:test';

import type { ClassDetail } from '../../../contracts/generated/member/index.ts';
import type { Pass } from '../passes/pass-view.ts';
import {
  getCancelWarning,
  getExpectation,
  getPassRow,
  getSelectedPass,
  getUsedPass,
  type Value,
} from './class-detail-view.ts';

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
/** 만석이면 서버는 횟수권도 afterBooking을 null로 준다. */
const countWhenFull: Choice = { ...count, afterBooking: null };
const detail = (change: Partial<ClassDetail>) =>
  ({
    action: 'book',
    choices: [free, count],
    selectedPassId: 'p2',
    cancelBlock: null,
    cancelClosed: false,
    usedPassName: null,
    waitingPass: null,
    canAutoConfirm: true,
    ...change,
  }) as ClassDetail;

test('고르지 않았으면 서버의 기본값을 쓰고, 고른 권을 못 쓰게 되면 다른 권으로 바꾸지 않는다', () => {
  assert.equal(getSelectedPass(detail({}), null)?.passId, 'p2');
  assert.equal(getSelectedPass(detail({}), 'p1')?.passId, 'p1');
  const exhausted: Choice = {
    ...countWhenFull,
    remainingUses: 0,
    eligible: false,
    reasons: ['PASS_EXHAUSTED'],
  };
  const changed = detail({ choices: [free, exhausted] });
  assert.equal(getSelectedPass(changed, 'p1'), undefined);
  assert.equal(getSelectedPass(changed, null)?.passId, 'p2');
  assert.equal(getSelectedPass(detail({ choices: [], selectedPassId: null }), null), undefined);
});

test('예약에 쓸 권만 줄어드는 횟수를 보이고 대기 신청은 지금 횟수만 보인다', () => {
  const left = (choice: Choice, selected: boolean, waiting = false) =>
    getPassRow(choice, { today, selected, waiting }).left;
  assert.equal(left(count, true), '4회 → 3회');
  assert.equal(left(count, false), '4회');
  assert.equal(left(countWhenFull, true, true), '4회');
  assert.equal(left(free, true), '무제한');
});

test('쓸 수 없는 이유와 걸린 홀딩 기간을 보인다', () => {
  const row = (change: Partial<Choice>) =>
    getPassRow(
      { ...count, eligible: false, afterBooking: null, ...change },
      { today, selected: false, waiting: false },
    );
  assert.equal(row({}).period, '1월 1일 ~ 3월 31일');
  assert.deepEqual(row({ reasons: ['PASS_TYPE_MISMATCH'] }).reasons, [
    '이 수업에 쓸 수 없는 수강권이에요',
  ]);
  const both = row({ reasons: ['PASS_OUT_OF_PERIOD', 'PASS_EXHAUSTED'], remainingUses: 0 });
  assert.deepEqual(both.reasons, ['기간이 맞지 않아요', '남은 횟수가 없어요']);
  assert.deepEqual([both.periodWarn, both.leftWarn], [true, true]);
  const hold = (startsOn: string, effectiveEnd: string) =>
    row({ reasons: ['PASS_ON_HOLD'], blockedHold: { startsOn, effectiveEnd } });
  assert.equal(hold('2027-01-13', '2027-01-13').hold, '홀딩 기간 1월 13일 하루');
  assert.equal(hold('2027-01-13', '2027-01-15').hold, '홀딩 기간 1월 13일 ~ 1월 15일');
  assert.deepEqual(hold('2027-01-13', '2027-01-13').reasons, ['홀딩 기간이에요']);
});

test('예약하면 달라지는 것이 시안과 같다', () => {
  assert.deepEqual(getExpectation(count, false), {
    title: '예약하면',
    lines: [
      { label: '예약 후 남는 횟수', value: '3회' },
      { label: '취소 가능 횟수', value: '2회', warn: false },
      '예약이 확정되면 그룹 10회권에서 1회 차감돼요.',
    ],
  });
  assert.equal(
    getExpectation(free, false).lines[2],
    '1개월 자유권은 횟수가 차감되지 않아요.',
  );
  assert.match(getExpectation({ ...free, name: '오전 패스' }, false).lines[2] as string, /패스는/);
  assert.match(getExpectation({ ...free, name: 'VIP' }, false).lines[2] as string, /VIP은\(는\)/);
});

test('대기를 신청하면 지금은 차감되지 않는다고 먼저 알린다', () => {
  const { title, lines } = getExpectation(countWhenFull, true);
  assert.equal(title, '대기 신청하면');
  assert.match(lines[0] as string, /^지금은 차감되지 않아요/);
  assert.deepEqual(lines[1], { label: '자동 예약되면 남는 횟수', value: '3회' });
  assert.equal(lines[2], '예상 값이며 자동 예약을 보장하지 않아요.');
  const after = (choice: Choice) => (getExpectation(choice, true).lines[1] as Value).value;
  assert.equal(after({ ...countWhenFull, remainingUses: 1 }), '0회');
  assert.equal(after(free), '무제한');
});

test('앱에서 취소할 수 없으면 이유를 알린다', () => {
  const closed = '취소 마감이 지났어요. 수업에 오지 않으면 결석으로 기록돼요.';
  assert.equal(getCancelWarning(detail({}), count), null);
  assert.equal(getCancelWarning(detail({ cancelClosed: true }), count), closed);
  assert.equal(
    getCancelWarning(detail({}), { ...count, cancelsLeft: 0 }),
    '그룹 10회권의 취소 가능 횟수가 남지 않았어요.',
  );
  // 쓸 수 있는 권이 없으면 예약할 수 없으니 취소 이야기를 하지 않는다.
  const noPass = { action: 'need_pass', choices: [], selectedPassId: null } as const;
  assert.equal(getCancelWarning(detail({ ...noPass, cancelClosed: true })), null);
  const mine = (cancelBlock: ClassDetail['cancelBlock']) =>
    getCancelWarning(
      detail({
        action: 'confirmed',
        choices: [],
        cancelBlock,
        cancelClosed: cancelBlock === 'CANCEL_CLOSED',
      }),
    );
  assert.equal(mine('CANCEL_CLOSED'), closed);
  assert.equal(mine('CANCEL_LIMIT_EXCEEDED'), '취소 가능 횟수가 남지 않았어요.');
  assert.equal(mine(null), null);
});

test('예약에 쓴 권은 17의 같은 권으로 횟수를 채우고, 없거나 지난 예약이면 이름만 보인다', () => {
  const passes = [{ passId: 'p1', remainingUses: 4, cancelsLeft: 0 } as Pass];
  const used = { choices: [], usedPassName: '그룹 10회권', selectedPassId: 'p1' };
  assert.deepEqual(getUsedPass(detail({ action: 'confirmed', ...used }), passes)?.values, [
    { label: '남은 횟수', value: '4회' },
    { label: '취소 가능 횟수', value: '⚠ 0회', warn: true },
  ]);
  assert.deepEqual(getUsedPass(detail({ action: 'confirmed', ...used }), [])?.values, []);
  assert.deepEqual(getUsedPass(detail({ action: 'present', ...used }), passes)?.values, []);
  assert.equal(getUsedPass(detail({}), passes), null);
});

test('대기에 쓴 권은 14의 값만으로 예상을 보인다', () => {
  const values = (remainingUses: number | null, afterBooking: number | null) =>
    getUsedPass(
      detail({
        action: 'waiting',
        choices: [],
        selectedPassId: 'p1',
        usedPassName: '그룹 10회권',
        waitingPass: {
          kind: remainingUses === null ? 'unlimited' : 'count',
          remainingUses,
          afterBooking,
          cancelLimit: null,
          cancelsLeft: null,
        },
      }),
      [],
    )?.values.map(({ value }) => value);
  assert.deepEqual(values(4, 3), ['4회', '3회', '제한 없음']);
  assert.deepEqual(values(1, 0), ['1회', '0회', '제한 없음']);
  assert.deepEqual(values(0, null), ['0회', '해당 없음', '제한 없음']);
  assert.deepEqual(values(null, null), ['무제한', '무제한', '제한 없음']);

  // 센터가 멈춰 자동으로 예약되지 않으면 예상을 보이지 않는다.
  const paused = getUsedPass(
    detail({
      action: 'waiting',
      choices: [],
      selectedPassId: 'p1',
      usedPassName: '그룹 10회권',
      canAutoConfirm: false,
      waitingPass: {
        kind: 'count',
        remainingUses: 4,
        afterBooking: 3,
        cancelLimit: null,
        cancelsLeft: null,
      },
    }),
    [],
  );
  assert.deepEqual(paused?.values.map(({ value }) => value), ['4회', '제한 없음']);
  assert.equal(paused?.tail, undefined);
});
