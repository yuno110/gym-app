import assert from 'node:assert/strict';
import test from 'node:test';

import type { DisconnectPreview } from '../../../contracts/generated/member';
import {
  centersChanged,
  getDisconnectChecking,
  getDisconnectImpact,
  getDisconnectNotice,
  getReorderNotice,
  hasSameCenters,
  moveCenter,
} from './manage-view.ts';

const slot = (startsAt: string, title: string) =>
  ({ startsAt, title }) as DisconnectPreview['cancel'][number];
const nothing: DisconnectPreview = {
  canRequestAgain: true,
  cancel: [],
  endWait: [],
  keep: [],
  cancelCount: 0,
  waitCount: 0,
  keepCount: 0,
  refundUses: 0,
};
const firstLine = (preview: Partial<DisconnectPreview>) =>
  getDisconnectImpact({ ...nothing, ...preview }, '2027-01-10').items[0].text;
const passGoesOn =
  '예정되거나 진행 중인 홀딩과 수강권 기간은 그대로 흘러요. 환불은 센터에 문의해 주세요';

test('취소되는 예약과 대기, 남는 예약을 한국 시각으로 나눠 보인다', () => {
  const impact = getDisconnectImpact(
    {
      ...nothing,
      cancel: [slot('2027-01-12T10:00:00Z', '기초 요가'), slot('2027-01-19T15:30:00Z', '새벽 요가')],
      endWait: [slot('2027-01-14T10:00:00Z', '필라테스')],
      keep: [slot('2027-01-10T10:00:00Z', '저녁 요가')],
      cancelCount: 2,
      waitCount: 1,
      keepCount: 1,
      refundUses: 2,
    },
    '2027-01-10',
  );
  assert.deepEqual(impact, {
    none: false,
    items: [
      {
        text: '취소 마감 전인 예약 2건과 대기 1건이 취소되고 횟수 2회가 복구돼요',
        details: [
          '1월 12일 (화) 19:00 기초 요가',
          '1월 20일 (수) 00:30 새벽 요가',
          '1월 14일 (목) 19:00 필라테스 · 대기',
        ],
      },
      {
        text: '취소 마감이 지난 예약 1건은 그대로 남아요. 수업에 오지 않으면 결석으로 기록돼요',
        details: ['1월 10일 (일) 19:00 저녁 요가'],
      },
      { text: '취소 가능 횟수는 줄지 않아요' },
      { text: passGoesOn },
    ],
  });
});

test('0인 것은 말하지 않는다', () => {
  assert.equal(
    firstLine({ cancelCount: 2, refundUses: 2 }),
    '취소 마감 전인 예약 2건이 취소되고 횟수 2회가 복구돼요',
  );
  assert.equal(firstLine({ waitCount: 1 }), '취소 마감 전인 대기 1건이 취소돼요');
  assert.equal(
    firstLine({ cancelCount: 2, waitCount: 1 }),
    '취소 마감 전인 예약 2건과 대기 1건이 취소돼요',
  );
  assert.match(firstLine({ keepCount: 1 }), /^취소 마감이 지난 예약 1건은/);
  assert.deepEqual(getDisconnectImpact(nothing, '2027-01-10'), {
    none: true,
    items: [{ text: passGoesOn }],
  });
});

test('한 칸씩 옮기고 원래 순서는 바꾸지 않는다', () => {
  const order = ['a', 'b', 'c'];
  assert.deepEqual(moveCenter(order, 2, -1), ['a', 'c', 'b']);
  assert.deepEqual(moveCenter(order, 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(order, ['a', 'b', 'c']);
});

test('순서만 다르면 같은 센터들이고, 늘거나 줄거나 바뀌면 아니다', () => {
  assert.equal(hasSameCenters(['a', 'b'], ['b', 'a']), true);
  for (const other of [['a'], ['a', 'b', 'c'], ['a', 'c']]) {
    assert.equal(hasSameCenters(['a', 'b'], other), false);
  }
});

test('답을 잃은 연결 끊기만 알리고, 하나라도 모르면 결과 확인을 먼저 권한다', () => {
  assert.equal(getDisconnectChecking([]), null);
  assert.equal(getDisconnectChecking(['sending']), null);
  assert.equal(getDisconnectChecking(['sending', 'waiting'])?.kind, 'info');
  assert.equal(getDisconnectChecking(['checking', 'unknown'])?.kind, 'warn');
});

test('연결이 이미 끊겼는지, 처리하지 못했는지 나눠 알린다', () => {
  const rejected = (code: string, refreshed = true) =>
    ({ kind: 'rejected', code, refreshed }) as const;
  const title = (...args: Parameters<typeof getDisconnectNotice>) =>
    getDisconnectNotice(...args)?.title;
  const gone = '이미 연결이 끊긴 센터예요';
  assert.equal(title({ kind: 'done', refreshed: false }), undefined);
  assert.equal(title(rejected('STATE_CHANGED')), gone);
  assert.equal(title(rejected('ACCESS_DENIED')), gone);
  assert.equal(title({ kind: 'denied', refreshed: true }), gone);
  assert.equal(getDisconnectNotice(rejected('ACCESS_DENIED', false))?.description, undefined);
  assert.equal(title(rejected('TEMPORARILY_UNAVAILABLE')), '연결을 끊지 못했어요');
  assert.equal(title({ kind: 'expired', refreshed: true }), '연결을 끊지 못했어요');
});

test('순서 저장은 센터가 바뀌었을 때만 최신 목록에서 다시 정하게 한다', () => {
  const failed = '센터 순서를 저장하지 못했어요';
  const changed = { kind: 'rejected', code: 'STATE_CHANGED', refreshed: true } as const;
  assert.equal(getReorderNotice({ kind: 'done', refreshed: true }), null);
  assert.equal(getReorderNotice(changed), centersChanged);
  assert.equal(getReorderNotice({ ...changed, refreshed: false })?.title, failed);
  assert.equal(getReorderNotice({ kind: 'expired', refreshed: true })?.title, failed);
});
