import assert from 'node:assert/strict';
import test from 'node:test';

import { formatPhone, getLoginView, toPhoneNumber } from './login-form.ts';
import type { LoginFailure } from './session.ts';

const filled = {
  phone: '010-0000-0001',
  password: 'Example1!',
  offline: false,
  failure: null,
  waitSeconds: 0,
};
const rejected = (code: string, status: number, retryAfterSeconds?: number): LoginFailure => ({
  kind: 'rejected',
  status,
  code,
  retryable: false,
  ...(retryAfterSeconds !== undefined && { retryAfterSeconds }),
});

test('번호를 010-0000-0000 꼴로 보이고 숫자만 보낸다', () => {
  assert.equal(formatPhone('010'), '010');
  assert.equal(formatPhone('0100'), '010-0');
  assert.equal(formatPhone('01000000001'), '010-0000-0001');
  assert.equal(formatPhone('010-0000-00012'), '010-0000-0001');
  assert.equal(formatPhone('+82 10-0000-0001'), '010-0000-0001');
  // 하이픈 바로 뒤에서 지워도 막히지 않는다.
  assert.equal(formatPhone('010-'), '010');
  assert.equal(toPhoneNumber('010-0000-0001'), '01000000001');
});

test('번호와 비밀번호를 모두 넣어야 로그인할 수 있다', () => {
  const disabledReason = '휴대폰 번호와 비밀번호를 입력해 주세요';
  assert.equal(getLoginView(filled).disabledReason, undefined);
  assert.equal(getLoginView({ ...filled, phone: '010-0000-000' }).disabledReason, disabledReason);
  assert.equal(getLoginView({ ...filled, password: '' }).disabledReason, disabledReason);
});

test('틀리면 번호와 비밀번호를 구별하지 않고 바로 다시 누를 수 있다', () => {
  const failure = rejected('INVALID_INPUT', 400);
  assert.deepEqual(getLoginView({ ...filled, failure }), {
    notice: {
      kind: 'warn',
      title: '휴대폰 번호 또는 비밀번호가 맞지 않아요',
      description: '확인한 뒤 다시 입력해 주세요.',
    },
    disabledReason: undefined,
  });
});

test('잠기면 남은 시간을 올림한 분으로 보이고, 지나면 풀린다', () => {
  const failure = rejected('LOGIN_LOCKED', 429, 661);
  const view = getLoginView({ ...filled, failure, waitSeconds: 661 });
  assert.equal(
    view.notice?.description,
    '12분 뒤에 다시 시도할 수 있어요. 비밀번호가 기억나지 않으면 비밀번호 찾기를 이용해 주세요.',
  );
  assert.equal(view.disabledReason, '12분 뒤에 로그인할 수 있어요');
  assert.equal(
    getLoginView({ ...filled, failure, waitSeconds: 5 }).disabledReason,
    '1분 뒤에 로그인할 수 있어요',
  );
  assert.deepEqual(getLoginView({ ...filled, failure, waitSeconds: 0 }), {
    disabledReason: undefined,
  });
});

test('다른 429는 초로 보이고, 시간을 모르면 막지 않는다', () => {
  const failure = rejected('TOO_MANY_REQUESTS', 429, 30);
  const view = getLoginView({ ...filled, failure, waitSeconds: 30 });
  assert.equal(view.notice?.title, '잠시 로그인할 수 없어요');
  assert.equal(view.notice?.description, '요청이 많아 30초 뒤에 다시 시도할 수 있어요.');
  assert.equal(view.disabledReason, '30초 뒤에 로그인할 수 있어요');

  const unknown = getLoginView({ ...filled, failure: rejected('TOO_MANY_REQUESTS', 429) });
  assert.equal(unknown.notice?.description, '요청이 많아 잠시 뒤에 다시 시도할 수 있어요.');
  assert.equal(unknown.disabledReason, undefined);
});

test('응답을 잃거나 서버 오류면 알리고 바로 다시 누를 수 있다', () => {
  const failures: LoginFailure[] = [
    { kind: 'no-response', reason: 'network' },
    { kind: 'no-response', reason: 'timeout' },
    { kind: 'unexpected-response', status: 502 },
    rejected('TEMPORARILY_UNAVAILABLE', 503),
    rejected('INTERNAL_ERROR', 500),
  ];
  for (const failure of failures) {
    const view = getLoginView({ ...filled, failure });
    assert.equal(view.notice?.title, '로그인하지 못했어요');
    assert.equal(view.disabledReason, undefined);
  }
});

test('오프라인이면 다른 안내보다 먼저 보이고 막는다', () => {
  const view = getLoginView({
    ...filled,
    offline: true,
    failure: rejected('INVALID_INPUT', 400),
  });
  assert.equal(view.notice?.title, '인터넷에 연결되어 있지 않아요');
  assert.equal(view.disabledReason, '연결되면 로그인할 수 있어요');
});

test('로그인 화면으로 온 이유를 알리고, 새 실패가 있으면 그것을 보인다', () => {
  assert.equal(getLoginView({ ...filled, notice: 'gone' }).notice?.title, '이 폰의 로그인이 끝났어요');
  assert.deepEqual(getLoginView({ ...filled, notice: 'not-allowed' }).notice, {
    kind: 'warn',
    title: '이 번호로는 로그인할 수 없어요',
  });
  const failure: LoginFailure = { kind: 'no-response', reason: 'network' };
  assert.equal(
    getLoginView({ ...filled, notice: 'gone', failure }).notice?.title,
    '로그인하지 못했어요',
  );
});
