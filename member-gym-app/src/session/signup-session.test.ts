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

/** 한 번호의 가입을 처리하는 가짜 서버와 휴대폰 저장소. next에 넣은 결과는 그 호출에 한 번 쓴다. */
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
    setPassword: async () => answer('A4', {}),
    async completeSignup(_, body) {
      assert.equal(disk.login?.signup, 'submitting', '보내기 전에 적어 둔다');
      bodies.push(body);
      return answer('03', {});
    },
    logout: async () => answer('E1', {}),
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
  assert.equal(disk.login?.signup, 'verified');
  assert.equal(await session.finishSignup(form), null);
  assert.deepEqual(calls, ['A2', '02', 'A4', '03']);
  assert.deepEqual(session.getState(), {
    kind: 'signed-in',
    userId: 'U',
    sessionId: 'S1',
    joined: true,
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
      registered ? { kind: 'signed-out' } : { kind: 'signed-out', signup: true },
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
    assert.equal(disk.login?.signup, 'submitting');

    setRegistered(registered);
    calls.length = 0;
    const reopened = openApp();
    await reopened.start();
    assert.deepEqual(calls, registered ? ['A5', '02'] : ['A5', '02', 'E1']);
    const state = reopened.getState();
    if (registered) {
      assert.equal(state.kind, 'signed-in');
      assert.equal(disk.login?.signup, undefined);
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
  assert.equal(disk.login?.signup, 'verified');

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
  assert.equal(disk.login?.signup, 'verified');
});
