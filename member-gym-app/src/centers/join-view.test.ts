import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getCardNotice,
  getCheckingNotice,
  getDetailNotices,
  getJoinButton,
  type FoundCenter,
} from './join-view.ts';

const center = (status: FoundCenter['status'], canRequestJoin: boolean) =>
  ({ status, canRequestJoin }) as FoundCenter;
const titles = (status: FoundCenter['status'], open: boolean, notApplied: boolean) =>
  getDetailNotices(center(status, open), notApplied).map(({ title }) => title);

test('등록됨과 승인 대기는 새 등록을 받지 않는다는 안내보다 먼저다', () => {
  assert.equal(getJoinButton(center('active', false)).disabledReason, '이미 등록된 센터예요');
  assert.equal(getJoinButton(center('pending', false)).label, '승인 대기 중');
  for (const status of ['none', 'rejected'] as const) {
    assert.deepEqual(getJoinButton(center(status, false)), {
      label: '센터 등록',
      disabledReason: '지금은 새 등록을 받지 않아요',
    });
  }
  assert.deepEqual(getJoinButton(center('none', true)), { label: '센터 등록' });
  assert.deepEqual(getJoinButton(center('rejected', true)), { label: '다시 신청' });
});

test('신청하지 못한 까닭은 새로 읽은 상태에 맞춰 알린다', () => {
  assert.deepEqual(titles('none', false, true), ['신청되지 않았어요']);
  assert.deepEqual(titles('rejected', false, true), ['신청되지 않았어요', '이전 신청이 거절됐어요']);
  assert.deepEqual(titles('pending', false, true), ['신청 상태가 바뀌었어요']);
  assert.deepEqual(titles('active', false, true), []);
  assert.deepEqual(titles('none', true, false), []);
});

test('다시 신청할 수 있다는 말은 새 등록을 받을 때만 붙인다', () => {
  assert.equal(
    getDetailNotices(center('rejected', true), false)[0].description,
    '다시 신청할 수 있어요.',
  );
  assert.equal(getDetailNotices(center('rejected', false), false)[0].description, undefined);
});

test('결과를 모르는 동안의 안내', () => {
  assert.equal(getCheckingNotice('sending'), null);
  assert.equal(getCheckingNotice('checking')?.description, undefined);
  assert.equal(getCheckingNotice('waiting')?.kind, 'info');
  assert.equal(getCheckingNotice('unknown')?.kind, 'warn');
});

test('신청 카드의 안내는 되지 않았을 때만 있다', () => {
  const rejected = (code: string) => ({ kind: 'rejected', code, refreshed: true }) as const;
  assert.equal(getCardNotice('cancel_join', { kind: 'done', refreshed: true }), null);
  assert.equal(
    getCardNotice('cancel_join', rejected('STATE_CHANGED'))?.title,
    '신청 상태가 바뀌었어요',
  );
  assert.equal(
    getCardNotice('delete_rejected_join', rejected('TEMPORARILY_UNAVAILABLE'))?.title,
    '거절된 신청을 지우지 못했어요',
  );
  const expired = { kind: 'expired', refreshed: true } as const;
  assert.deepEqual(getCardNotice('cancel_join', expired), {
    kind: 'warn',
    title: '신청을 취소하지 못했어요',
    description: '잠시 뒤에 다시 시도해 주세요.',
  });
  assert.equal(
    getCardNotice('delete_rejected_join', expired)?.title,
    '거절된 신청을 지우지 못했어요',
  );
});
