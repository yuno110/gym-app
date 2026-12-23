import assert from 'node:assert/strict';
import test from 'node:test';

import { getOtpView, getRequestView } from './otp-view.ts';

const view = (change: Partial<Parameters<typeof getOtpView>[0]>) =>
  getOtpView({
    code: '123456',
    offline: false,
    problem: null,
    expired: false,
    waitSeconds: 0,
    limited: false,
    resendLost: false,
    reauth: false,
    ...change,
  });
const NEW_CODE = '새 인증번호를 받아 주세요';

test('여섯 자리를 넣으면 확인할 수 있다', () => {
  assert.deepEqual(view({}), {
    notice: undefined,
    error: undefined,
    disabledReason: undefined,
    resendWait: undefined,
  });
  assert.equal(view({ code: '12345' }).disabledReason, '인증번호 6자리를 입력해 주세요');
});

test('다시 받기 대기는 확인을 막지 않는다', () => {
  const waiting = view({ waitSeconds: 42 });
  assert.equal(waiting.resendWait, '다시 받기까지 42초');
  assert.equal(waiting.disabledReason, undefined);
});

test('틀리면 다시 넣고, 만료나 더 쓸 수 없는 번호는 새로 받아야 한다', () => {
  assert.equal(view({ problem: 'wrong' }).error, '인증번호가 맞지 않아요. 다시 입력해 주세요');
  assert.equal(view({ problem: 'wrong' }).disabledReason, undefined);
  for (const [change, error] of [
    [{ problem: 'expired' }, '인증 시간이 지났어요'],
    [{ expired: true }, '인증 시간이 지났어요'],
    [{ problem: 'used' }, '이 인증번호는 더 쓸 수 없어요'],
  ] as const) {
    assert.equal(view(change).error, error);
    assert.equal(view(change).disabledReason, NEW_CODE);
  }
});

test('발송이 제한돼도 앞서 받은 번호는 유효 시간 안에 확인할 수 있다', () => {
  const limited = view({ limited: true, waitSeconds: 1441 });
  assert.equal(limited.notice?.title, '지금은 인증번호를 보낼 수 없어요');
  assert.equal(limited.resendWait, '다시 받기까지 25분');
  assert.equal(limited.disabledReason, undefined);
  assert.equal(view({ limited: true, waitSeconds: 1441, expired: true }).disabledReason, NEW_CODE);
  assert.equal(view({ limited: true, waitSeconds: 0 }).notice, undefined);
});

test('다시 받기의 답을 잃으면 알리고, 온 번호가 있으면 확인할 수 있다', () => {
  const lost = view({ resendLost: true });
  assert.equal(lost.notice?.title, '인증번호를 보냈는지 확인하지 못했어요');
  assert.equal(lost.disabledReason, undefined);
});

test('인증한 지 10분이 지나면 새로 받게 하고, 옛 번호의 만료는 따로 알리지 않는다', () => {
  const reauth = view({ reauth: true, expired: true, code: '' });
  assert.equal(reauth.notice?.title, '인증한 지 10분이 지났어요');
  assert.equal(reauth.error, undefined);
  assert.equal(reauth.disabledReason, NEW_CODE);
});

test('끊겨 있으면 확인을 막는다', () => {
  assert.equal(view({ offline: true }).disabledReason, '연결되면 확인할 수 있어요');
  assert.equal(view({ offline: true }).notice?.title, '인터넷에 연결되어 있지 않아요');
});

test('인증번호 받기의 안내와 사유', () => {
  const request = (change: Partial<Parameters<typeof getRequestView>[0]>) =>
    getRequestView({ offline: false, limitedSeconds: 0, result: null, ...change });
  assert.deepEqual(request({}), { notice: undefined, disabledReason: undefined });
  assert.equal(request({ formReason: '입력' }).disabledReason, '입력');
  assert.equal(request({ offline: true }).disabledReason, '연결되면 인증번호를 받을 수 있어요');
  assert.equal(request({ result: 'registered' }).notice?.title, '이미 가입된 번호예요');
  assert.equal(request({ result: 'not-member' }).notice?.title, '가입된 계정이 없어요');
  // 통신에 실패하거나 인증이 오래됐으면 막지 않고 다시 누르게 한다.
  assert.equal(request({ result: 'failed' }).notice?.title, '번호를 확인하지 못했어요');
  assert.equal(request({ result: 'failed' }).disabledReason, undefined);
  assert.equal(request({ result: 'reauth' }).notice?.title, '인증한 지 10분이 지났어요');

  const limited = request({ limitedSeconds: 1441 });
  assert.equal(limited.notice?.description, '25분 뒤에 다시 받을 수 있어요.');
  assert.equal(limited.disabledReason, '25분 뒤에 인증번호를 받을 수 있어요');
  assert.match(request({ limitedSeconds: 3601 }).disabledReason ?? '', /^2시간 뒤에/);
});
