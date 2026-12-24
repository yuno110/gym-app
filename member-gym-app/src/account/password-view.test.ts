import assert from 'node:assert/strict';
import test from 'node:test';

import { getPasswordView } from './password-view.ts';

const view = (change: Partial<Parameters<typeof getPasswordView>[0]>) =>
  getPasswordView({
    purpose: 'phone',
    password: 'Abcd1234!',
    offline: false,
    expired: false,
    failure: null,
    waitSeconds: 0,
    ...change,
  });
const rejected = (code: string, status: number) =>
  ({ kind: 'rejected', status, code, retryable: false }) as const;

test('비밀번호를 넣으면 누를 수 있다', () => {
  assert.deepEqual(view({}), { notice: undefined, disabledReason: undefined });
  assert.equal(view({ password: '' }).disabledReason, '비밀번호를 입력해 주세요');
});

test('틀리면 칸의 오류로 알린다', () => {
  const wrong = view({ password: '', failure: rejected('INVALID_INPUT', 400) });
  assert.equal(wrong.error, '비밀번호가 맞지 않아요. 다시 입력해 주세요');
  assert.equal(wrong.disabledReason, '비밀번호를 입력해 주세요');
  assert.equal(wrong.notice, undefined);
});

test('잠기면 남은 시간을 알리고, 풀리면 안내를 지운다', () => {
  const failure = rejected('LOGIN_LOCKED', 429);
  const locked = view({ failure, waitSeconds: 700 });
  assert.equal(locked.notice?.title, '잠시 비밀번호를 확인할 수 없어요');
  assert.equal(locked.notice?.description, '12분 뒤에 다시 시도할 수 있어요.');
  assert.equal(locked.disabledReason, '12분 뒤에 확인할 수 있어요');
  const withdraw = view({ purpose: 'withdraw', failure, waitSeconds: 700 });
  assert.equal(withdraw.disabledReason, '12분 뒤에 탈퇴할 수 있어요');
  assert.deepEqual(view({ failure }), { notice: undefined, disabledReason: undefined });
});

test('답을 받지 못했으면 같은 화면에서 다시 누를 수 있다', () => {
  for (const failure of [
    { kind: 'no-response', reason: 'timeout' } as const,
    rejected('TEMPORARILY_UNAVAILABLE', 503),
  ]) {
    assert.equal(view({ failure }).notice?.title, '비밀번호를 확인하지 못했어요');
    assert.equal(view({ failure }).disabledReason, undefined);
  }
});

test('확인한 지 오래됐으면 까닭을 알리고, 끊긴 동안은 막는다', () => {
  assert.equal(view({ expired: true }).notice?.title, '비밀번호를 확인한 지 10분이 지났어요');
  assert.equal(
    view({ expired: true, purpose: 'withdraw' }).notice?.title,
    '비밀번호를 확인한 지 5분이 지났어요',
  );
  assert.equal(view({ offline: true }).disabledReason, '연결되면 확인할 수 있어요');
  assert.equal(
    view({ offline: true, purpose: 'withdraw' }).disabledReason,
    '연결되면 탈퇴할 수 있어요',
  );
});
