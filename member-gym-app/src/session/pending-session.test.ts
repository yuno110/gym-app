import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import type { SavedLogin } from '../api/auth-tokens.ts';
import type { ApiResult } from '../api/result.ts';
import { createSession, type AuthApi, type Ending, type SignupForm } from './session.ts';

const lost = { kind: 'no-response', reason: 'timeout' } as const;
const rejected = (code: string, status = 409) =>
  ({ kind: 'rejected', status, code, retryable: false }) as const;
const success = <T>(data: T): ApiResult<T> => ({ kind: 'success', data });

const form: SignupForm = {
  password: 'Abcd1234!',
  name: '하늘',
  birthDate: '2000-05-06',
  gender: 'female',
  termIds: ['service-1', 'privacy-1'],
};

/** 한 번호의 가입과 비밀번호 찾기를 처리하는 가짜 서버와 휴대폰 저장소. next에 넣은 결과는 그 호출에 한 번 쓴다. */
function setUp() {
  const calls: string[] = [];
  const disk = { login: null as SavedLogin | null, ending: null as Ending | null };
  const written: string[] = [];
  const next: Record<string, ApiResult<never> | undefined> = {};
  let registered = false;
  let sessions = 0;
  let storeBroken = false;
  const bodies: unknown[] = [];

  function answer<T>(name: string, data: T): ApiResult<T> {
    calls.push(name);
    const given = next[name];
    next[name] = undefined;
    return given ?? success(data);
  }
  const issue = (name: string) => {
    sessions += 1;
    return answer(name, {
      authUserId: 'U',
      sessionId: `S${sessions}`,
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 0,
    });
  };
  const api: AuthApi = {
    login: async () => issue('A3'),
    verifyOtp: async () => issue('A2'),
    refresh: async () =>
      answer('A5', {
        authUserId: 'U',
        sessionId: disk.login?.sessionId ?? '',
        accessToken: 'access',
        refreshToken: 'refresh-2',
        expiresAt: 0,
      }),
    signupStatus: async () => answer('02', { registered }),
    async setPassword() {
      const pending = disk.login?.pending;
      assert.ok(pending !== 'reset-verified', '찾기는 보내기 전에 적어 둔다');
      return answer('A4', {});
    },
    async completeSignup(_, body) {
      assert.equal(disk.login?.pending, 'signup-submitting', '보내기 전에 적어 둔다');
      bodies.push(body);
      return answer('03', {});
    },
    logout: async () => answer('E1', {}),
    // 탈퇴는 withdrawal.test.ts에서 시험한다.
    isRegistered: async () => assert.fail('01'),
    getProfile: async () => assert.fail('X2'),
    withdraw: async () => assert.fail('34'),
  };
  let requests = 0;
  const openApp = () =>
    createSession({
      store: {
        readLogin: async () => disk.login,
        async writeLogin(value) {
          if (storeBroken) throw new Error('저장 실패');
          written.push(JSON.stringify(value));
          disk.login = value;
        },
        readEnding: async () => disk.ending,
        async writeEnding(value) {
          disk.ending = value;
        },
        readWithdrawal: async () => null,
        writeWithdrawal: async () => {},
      },
      api,
      newRequestId: () => `R${(requests += 1)}`,
    });
  return {
    api,
    calls,
    disk,
    written,
    next,
    bodies,
    openApp,
    setRegistered: (value: boolean) => (registered = value),
    breakStore: () => (storeBroken = true),
  };
}

/** 인증번호까지 확인한 상태 */
async function verified() {
  const setup = setUp();
  const session = setup.openApp();
  await session.start();
  assert.equal(await session.verifySignup('01000000021', '123456'), null);
  return { ...setup, session };
}

test('A2 → 02 → A4 → 03 순서로 가입하고 로그인을 유지한다', async () => {
  const { calls, disk, written, bodies, session } = await verified();
  assert.deepEqual(session.getState(), { kind: 'signing-up' });
  assert.equal(disk.login?.pending, 'signup-verified');
  assert.equal(await session.finishSignup(form), null);
  assert.deepEqual(calls, ['A2', '02', 'A4', '03']);
  assert.deepEqual(session.getState(), {
    kind: 'signed-in',
    userId: 'U',
    sessionId: 'S1',
    finished: 'signup',
  });
  assert.deepEqual(disk.login, { userId: 'U', sessionId: 'S1', refreshToken: 'refresh' });
  const { password, ...body } = form;
  assert.deepEqual(bodies, [{ ...body, requestId: 'R1' }]);
  assert.equal(written.some((value) => value.includes(password) || value.includes('123456')), false);
});

test('A2가 실패하면 저장하지 않고 이유를 돌려준다', async () => {
  const { openApp, next, written } = setUp();
  const session = openApp();
  await session.start();
  for (const failure of [rejected('INVALID_INPUT', 400), lost]) {
    next.A2 = failure;
    assert.deepEqual(await session.verifySignup('01000000021', '000000'), failure);
    assert.equal(session.getState().kind, 'signed-out');
  }
  assert.deepEqual(written, []);
});

test('인증하고 보니 이미 회원이면 비밀번호를 바꾸지 않고 로그인으로 보낸다', async () => {
  const { calls, disk, session, setRegistered } = await verified();
  setRegistered(true);
  await session.finishSignup(form);
  assert.deepEqual(calls, ['A2', '02', 'E1']);
  assert.deepEqual(session.getState(), { kind: 'stopped', reason: 'already-member', ended: true });
  assert.deepEqual(disk, { login: null, ending: null });
  session.leaveStopped();
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
});

test('03을 보내기 전에 꺼지면 다시 켤 때 02만 보고 정한다', async () => {
  for (const [registered, reason] of [
    [true, 'already-member'],
    [false, 'restart'],
  ] as const) {
    const { calls, disk, openApp, setRegistered } = await verified();
    setRegistered(registered);
    calls.length = 0;
    const session = openApp();
    await session.start();
    assert.deepEqual(calls, ['A5', '02', 'E1']);
    assert.deepEqual(session.getState(), { kind: 'stopped', reason, ended: true });
    assert.equal(disk.login, null);
    session.leaveStopped();
    assert.deepEqual(
      session.getState(),
      registered ? { kind: 'signed-out' } : { kind: 'signed-out', open: 'signup' },
    );
  }
});

test('03의 답을 잃으면 다시 보내지 않고 02로 확인한다', async () => {
  for (const registered of [true, false]) {
    const { calls, next, session, setRegistered, api } = await verified();
    next['03'] = lost;
    const { completeSignup } = api;
    api.completeSignup = async (...args) => {
      setRegistered(registered);
      return completeSignup(...args);
    };
    const states: unknown[] = [];
    session.subscribe(() => states.push(session.getState()));
    await session.finishSignup(form);
    assert.equal(calls.filter((call) => call === '03').length, 1);
    assert.deepEqual(states[0], { kind: 'checking-signup', submitted: true });
    assert.equal(session.getState().kind, registered ? 'signed-in' : 'stopped');
  }
});

test('03을 보낸 뒤 꺼져도 다시 보내지 않는다. 가입됐으면 그대로 들어간다', async () => {
  for (const registered of [true, false]) {
    const { calls, disk, api, openApp, session, setRegistered } = await verified();
    api.completeSignup = () => new Promise(() => {});
    void session.finishSignup(form);
    await new Promise((resolve) => setTimeout(resolve));
    assert.equal(disk.login?.pending, 'signup-submitting');

    setRegistered(registered);
    calls.length = 0;
    const reopened = openApp();
    await reopened.start();
    assert.deepEqual(calls, registered ? ['A5', '02'] : ['A5', '02', 'E1']);
    const state = reopened.getState();
    if (registered) {
      assert.equal(state.kind, 'signed-in');
      assert.equal(disk.login?.pending, undefined);
    } else {
      assert.deepEqual(state, { kind: 'stopped', reason: 'restart', ended: true });
    }
  }
});

test('A4의 답을 잃어도 다시 보내지 않고 02로 정한다', async () => {
  const { calls, next, session } = await verified();
  next.A4 = lost;
  await session.finishSignup(form);
  assert.deepEqual(calls, ['A2', '02', 'A4', '02', 'E1']);
  assert.deepEqual(session.getState(), { kind: 'stopped', reason: 'restart', ended: true });
});

test('약관이 바뀌었으면 다시 동의받아 03만 새 키로 보낸다', async () => {
  const { bodies, calls, disk, next, session } = await verified();
  next['03'] = rejected('TERMS_CHANGED');
  assert.equal(await session.finishSignup(form), 'terms');
  assert.equal(session.getState().kind, 'signing-up');
  assert.equal(disk.login?.pending, 'signup-verified');

  const termIds: [string, string] = ['service-2', 'privacy-1'];
  assert.equal(await session.resubmitSignup({ ...form, termIds }), null);
  assert.deepEqual(calls, ['A2', '02', 'A4', '03', '03']);
  assert.deepEqual(
    bodies.map((body) => (body as { requestId: string }).requestId),
    ['R1', 'R2'],
  );
  assert.equal(session.getState().kind, 'signed-in');
});

test('인증한 지 10분이 지났으면 지금 로그인을 끝내고 새 인증번호를 받게 한다', async () => {
  for (const call of ['A4', '03']) {
    const { disk, next, session } = await verified();
    next[call] = rejected('REAUTH_REQUIRED', 403);
    assert.equal(await session.finishSignup(form), 'otp');
    assert.deepEqual(session.getState(), { kind: 'signed-out' });
    assert.equal(disk.login, null);
    // 새 인증번호로 이어서 마친다.
    await session.verifySignup('01000000021', '123456');
    assert.equal(await session.finishSignup(form), null);
    assert.equal(session.getState().kind, 'signed-in');
  }
});

test('번호를 다른 곳에서 먼저 가입했으면 02로 다시 확인한다', async () => {
  const { api, calls, next, session, setRegistered } = await verified();
  next['03'] = rejected('STATE_CHANGED');
  const { completeSignup } = api;
  api.completeSignup = async (...args) => {
    setRegistered(true);
    return completeSignup(...args);
  };
  await session.finishSignup(form);
  assert.deepEqual(calls, ['A2', '02', 'A4', '03', '02', 'E1']);
  assert.deepEqual(session.getState(), { kind: 'stopped', reason: 'already-member', ended: true });
});

test('관리자 전용 계정이면 가입을 막고 이번 로그인만 끝낸다', async () => {
  const { calls, next, session } = await verified();
  next['02'] = rejected('ACCESS_DENIED', 403);
  await session.finishSignup(form);
  assert.deepEqual(calls, ['A2', '02', 'E1']);
  assert.deepEqual(session.getState(), { kind: 'stopped', reason: 'not-allowed', ended: true });
});

test('02를 확인하지 못하면 보류하고, 확인 재개는 02부터 본다', async () => {
  const { calls, disk, next, session } = await verified();
  next['02'] = lost;
  await session.finishSignup(form);
  assert.deepEqual(session.getState(), { kind: 'hold', signup: true });
  assert.ok(disk.login);
  await session.start();
  assert.deepEqual(calls, ['A2', '02', '02', 'E1']);
  assert.deepEqual(session.getState(), { kind: 'stopped', reason: 'restart', ended: true });
});

test('"전송 중"을 적지 못하면 03을 보내지 않고 보류한다', async (t: TestContext) => {
  t.mock.method(console, 'warn', () => {});
  const { calls, disk, session, breakStore } = await verified();
  breakStore();
  assert.equal(await session.finishSignup(form), null);
  assert.deepEqual(calls, ['A2', '02', 'A4']);
  assert.deepEqual(session.getState(), { kind: 'hold', signup: true });
  assert.equal(disk.login?.pending, 'signup-verified');
});

/** 찾기의 인증번호까지 확인한 상태 */
async function resetting() {
  const setup = setUp();
  setup.setRegistered(true);
  const session = setup.openApp();
  await session.start();
  assert.equal(await session.verifyReset('01000000021', '123456'), null);
  return { ...setup, session };
}
const resetLost = { kind: 'stopped', reason: 'reset-lost', ended: true };

test('찾기는 A2 → 02 → A4 순서로 바꾸고 로그인을 유지한다', async () => {
  const { calls, disk, written, session } = await resetting();
  assert.deepEqual(session.getState(), { kind: 'resetting' });
  assert.equal(disk.login?.pending, 'reset-verified');
  assert.equal(await session.resetPassword('Newpass1!'), null);
  assert.deepEqual(calls, ['A2', '02', 'A4']);
  const owner = { userId: 'U', sessionId: 'S1' };
  assert.deepEqual(session.getState(), { kind: 'signed-in', ...owner, finished: 'reset' });
  assert.deepEqual(disk.login, { ...owner, refreshToken: 'refresh' });
  assert.equal(written.some((value) => value.includes('Newpass1!') || value.includes('123456')), false);
});

test('찾기로 인증하고 보니 회원이 아니면 비밀번호를 바꾸지 않고 가입으로 보낸다', async () => {
  const { calls, openApp } = setUp();
  const session = openApp();
  await session.start();
  await session.verifyReset('01000000021', '123456');
  assert.deepEqual(calls, ['A2', '02', 'E1']);
  assert.deepEqual(session.getState(), { kind: 'stopped', reason: 'not-member', ended: true });
  session.leaveStopped();
  assert.deepEqual(session.getState(), { kind: 'signed-out', open: 'signup' });
});

test('예전과 같은 비밀번호면 그 자리에서 다시 정한다', async () => {
  const { calls, disk, next, session } = await resetting();
  next.A4 = rejected('PASSWORD_REUSED', 400);
  assert.equal(await session.resetPassword('Abcd1234!'), 'reused');
  assert.deepEqual(session.getState(), { kind: 'resetting' });
  assert.equal(disk.login?.pending, 'reset-verified');
  assert.equal(await session.resetPassword('Newpass1!'), null);
  assert.deepEqual(calls, ['A2', '02', 'A4', 'A4']);
  assert.equal(session.getState().kind, 'signed-in');
});

test('A4를 보내기 전에 꺼지면 다시 켤 때 새 비밀번호부터 이어 간다', async () => {
  const { calls, openApp } = await resetting();
  calls.length = 0;
  const session = openApp();
  await session.start();
  assert.deepEqual(calls, ['A5', '02']);
  assert.deepEqual(session.getState(), { kind: 'resetting' });
  await session.resetPassword('Newpass1!');
  assert.equal(session.getState().kind, 'signed-in');
});

test('A4의 답을 잃으면 다시 보내지 않고 로그인을 끝낸 뒤 처음부터 찾는다', async () => {
  for (const failure of [lost, rejected('TEMPORARILY_UNAVAILABLE', 503)]) {
    const { calls, disk, next, session } = await resetting();
    next.A4 = failure;
    assert.equal(await session.resetPassword('Newpass1!'), null);
    assert.deepEqual(calls, ['A2', '02', 'A4', '02', 'E1']);
    assert.deepEqual(session.getState(), resetLost);
    assert.deepEqual(disk, { login: null, ending: null });
    session.leaveStopped();
    assert.deepEqual(session.getState(), { kind: 'signed-out', open: 'reset' });
  }
});

test('A4를 보낸 뒤 꺼져도 다시 보내지 않고 처음부터 찾는다', async () => {
  const { api, calls, disk, next, openApp, session } = await resetting();
  api.setPassword = () => new Promise(() => {});
  void session.resetPassword('Newpass1!');
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(disk.login?.pending, 'reset-submitting');

  calls.length = 0;
  const reopened = openApp();
  next['02'] = lost;
  await reopened.start();
  assert.deepEqual(reopened.getState(), { kind: 'hold', signup: false });
  // 종료(E1)까지 실패해도 확인 재개가 이어서 끝내고 같은 안내로 간다.
  next.E1 = lost;
  await reopened.start();
  assert.deepEqual(reopened.getState(), { kind: 'hold', signup: false });
  await reopened.start();
  assert.deepEqual(calls, ['A5', '02', '02', 'E1', 'E1']);
  assert.deepEqual(reopened.getState(), resetLost);
});

test('찾기의 인증이 10분을 넘겼으면 로그인을 끝내고 번호부터 다시 한다', async () => {
  const { disk, next, session } = await resetting();
  next.A4 = rejected('REAUTH_REQUIRED', 403);
  assert.equal(await session.resetPassword('Newpass1!'), 'otp');
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
  assert.equal(disk.login, null);
});

test('새 비밀번호를 정하는 사이 로그인이 끝났으면 처음부터 다시 찾게 한다', async () => {
  const { disk, next, session } = await resetting();
  next.A4 = rejected('SESSION_INVALID', 401);
  next.A5 = rejected('SESSION_INVALID', 401);
  assert.equal(await session.resetPassword('Newpass1!'), null);
  assert.deepEqual(session.getState(), resetLost);
  assert.equal(disk.login, null);
});

test('새 비밀번호를 정하지 않고 그만두면 인증으로 생긴 로그인을 끝낸다', async () => {
  const { calls, disk, session } = await resetting();
  await session.cancelReset();
  assert.deepEqual(calls, ['A2', '02', 'E1']);
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
  assert.equal(disk.login, null);
});

test('관리자 전용 계정이면 찾기를 막고 로그인 화면으로 보낸다', async () => {
  const { next, openApp } = setUp();
  const session = openApp();
  await session.start();
  next['02'] = rejected('ACCESS_DENIED', 403);
  await session.verifyReset('01000000021', '123456');
  assert.deepEqual(session.getState(), { kind: 'signed-out', notice: 'not-allowed' });
});

test('찾기에서 "전송 중"을 적지 못하면 A4를 보내지 않고 보류한다', async (t: TestContext) => {
  t.mock.method(console, 'warn', () => {});
  const { calls, session, breakStore } = await resetting();
  breakStore();
  assert.equal(await session.resetPassword('Newpass1!'), null);
  assert.deepEqual(calls, ['A2', '02']);
  assert.deepEqual(session.getState(), { kind: 'hold', signup: false });
});
