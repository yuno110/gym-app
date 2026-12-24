import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import type { ApiResult } from '../api/result.ts';
import type { SavedLogin } from '../api/auth-tokens.ts';
import { createSession, type AuthApi, type Ending } from './session.ts';

const lost = { kind: 'no-response', reason: 'timeout' } as const;
const rejected = (code: string, status = 401) =>
  ({ kind: 'rejected', status, code, retryable: false }) as const;
const invalid = rejected('SESSION_INVALID');
const success = <T>(data: T): ApiResult<T> => ({ kind: 'success', data });

/** 갱신 토큰을 한 번만 받고, 다시 오면 세션을 끊는 가짜 서버. 실제 서버의 규칙과 같다. */
function createServer() {
  const sessions = new Map<string, { access: string; refresh: string }>();
  let count = 0;
  const calls: string[] = [];
  let registered = true;

  const issue = (sessionId: string) => {
    count += 1;
    const tokens = { access: `${sessionId}/a${count}`, refresh: `${sessionId}/r${count}` };
    sessions.set(sessionId, tokens);
    return success({
      authUserId: 'user',
      sessionId,
      accessToken: tokens.access,
      refreshToken: tokens.refresh,
      expiresAt: 0,
    });
  };
  const isAlive = (access: string) => sessions.get(access.split('/')[0])?.access === access;

  const api: AuthApi = {
    async login() {
      calls.push('A3');
      return issue(`s${count + 1}`);
    },
    async refresh(token) {
      calls.push('A5');
      const id = token.split('/')[0];
      if (sessions.get(id)?.refresh === token) return issue(id);
      sessions.delete(id);
      return invalid;
    },
    async signupStatus(access) {
      calls.push('02');
      return isAlive(access) ? success({ registered }) : invalid;
    },
    async logout(access, requestId) {
      calls.push(`E1 ${requestId}`);
      if (!isAlive(access)) return invalid;
      sessions.delete(access.split('/')[0]);
      return success({});
    },
    // 가입은 pending-session.test.ts에서 시험한다.
    verifyOtp: async () => assert.fail('A2'),
    setPassword: async () => assert.fail('A4'),
    completeSignup: async () => assert.fail('03'),
    // 탈퇴는 withdrawal.test.ts에서 시험한다.
    isRegistered: async () => assert.fail('01'),
    getProfile: async () => assert.fail('X2'),
    withdraw: async () => assert.fail('34'),
  };
  return {
    api,
    calls,
    sessions,
    isAlive,
    /** 접근 토큰 만료 */
    expire() {
      for (const tokens of sessions.values()) tokens.access = 'expired';
    },
    setRegistered(value: boolean) {
      registered = value;
    },
  };
}

/** 휴대폰의 저장소. 앱을 껐다 켜도 남는다. */
function createDisk() {
  const disk = { login: null as SavedLogin | null, ending: null as Ending | null };
  const log: string[] = [];
  return {
    disk,
    log,
    store: {
      readLogin: async () => disk.login,
      writeLogin: async (value: SavedLogin | null) => {
        log.push(value ? 'login 저장' : 'login 삭제');
        disk.login = value;
      },
      readEnding: async () => disk.ending,
      writeEnding: async (value: Ending | null) => {
        log.push(value ? 'ending 저장' : 'ending 삭제');
        disk.ending = value;
      },
      readWithdrawal: async () => null,
      writeWithdrawal: async () => {},
    },
  };
}

function setUp() {
  const server = createServer();
  const phone = createDisk();
  let requests = 0;
  /** 앱을 새로 켠다. 메모리는 비고 서버와 저장소는 그대로다. */
  const openApp = () =>
    createSession({
      store: phone.store,
      api: server.api,
      newRequestId: () => `R${(requests += 1)}`,
    });
  return { server, phone, openApp };
}

async function signIn() {
  const setup = setUp();
  const session = setup.openApp();
  await session.start();
  await session.login('01000000001', 'password');
  assert.equal(session.getState().kind, 'signed-in');
  setup.server.calls.length = 0;
  return { ...setup, session };
}

const muteWarnings = (t: TestContext) => t.mock.method(console, 'warn', () => {});

test('저장된 로그인이 없으면 호출 없이 로그인 화면이다', async () => {
  const { server, openApp } = setUp();
  const session = openApp();
  await session.start();
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
  assert.deepEqual(server.calls, []);
});

test('로그인하면 02까지 확인하고, 다시 켜면 A5와 02로 이어진다', async () => {
  const { server, phone, openApp } = setUp();
  const session = openApp();
  await session.start();
  assert.equal(await session.login('01000000001', 'password'), null);
  assert.deepEqual(session.getState(), { kind: 'signed-in', userId: 'user', sessionId: 's1' });
  assert.deepEqual(server.calls, ['A3', '02']);
  assert.deepEqual(phone.disk.login, { userId: 'user', sessionId: 's1', refreshToken: 's1/r1' });

  server.calls.length = 0;
  const reopened = openApp();
  await reopened.start();
  assert.equal(reopened.getState().kind, 'signed-in');
  assert.deepEqual(server.calls, ['A5', '02']);
  assert.equal(phone.disk.login?.refreshToken, 's1/r2');
});

test('동시에 난 401 여러 개에 A5는 한 번이고 각자 한 번만 다시 보낸다', async () => {
  const { server, session } = await signIn();
  server.expire();
  const sent = [0, 0, 0, 0, 0];
  const results = await Promise.all(
    sent.map((_, index) =>
      session.call(async (access) => {
        sent[index] += 1;
        // 응답 순서가 달라도 같아야 한다.
        await new Promise((resolve) => setTimeout(resolve, index * 3));
        return server.isAlive(access) ? success(index) : invalid;
      }),
    ),
  );
  assert.deepEqual(server.calls, ['A5']);
  assert.deepEqual(sent, [2, 2, 2, 2, 2]);
  assert.deepEqual(results, [0, 1, 2, 3, 4].map(success));
  assert.equal(session.getState().kind, 'signed-in');
});

test('갱신한 뒤에도 401이면 더 보내지 않고 그 호출만 실패한다', async () => {
  const { server, phone, session } = await signIn();
  let sent = 0;
  const result = await session.call(async () => {
    sent += 1;
    return invalid;
  });
  assert.deepEqual(result, invalid);
  assert.equal(sent, 2);
  assert.deepEqual(server.calls, ['A5']);
  assert.equal(session.getState().kind, 'signed-in');
  assert.ok(phone.disk.login);
});

test('새 갱신 토큰을 저장한 뒤에 새 접근 토큰을 쓴다', async () => {
  const { server, phone, session } = await signIn();
  server.expire();
  await session.call(async (access) => {
    if (!server.isAlive(access)) return invalid;
    assert.equal(phone.disk.login?.refreshToken, server.sessions.get('s1')?.refresh);
    return success(null);
  });
  assert.equal(phone.log.at(-1), 'login 저장');
});

test('저장에 실패해도 이미 쓴 갱신 토큰을 다시 보내지 않는다', async (t) => {
  muteWarnings(t);
  const { server, phone, session } = await signIn();
  server.expire();
  const { writeLogin } = phone.store;
  phone.store.writeLogin = () => Promise.reject(new Error('저장 실패'));
  assert.equal((await session.call(server.api.signupStatus)).kind, 'no-response');
  phone.store.writeLogin = writeLogin;
  assert.equal((await session.call(server.api.signupStatus)).kind, 'success');
  assert.equal(phone.disk.login?.refreshToken, server.sessions.get('s1')?.refresh);
});

test('A5도 SESSION_INVALID면 자료를 지우고 로그인 화면으로 간다', async () => {
  const { server, phone, session } = await signIn();
  server.sessions.clear();
  const results = await Promise.all([
    session.call(server.api.signupStatus),
    session.call(server.api.signupStatus),
  ]);
  assert.deepEqual(results, [{ kind: 'dropped' }, { kind: 'dropped' }]);
  assert.equal(server.calls.filter((call) => call === 'A5').length, 1);
  assert.deepEqual(session.getState(), { kind: 'signed-out', notice: 'gone' });
  assert.equal(phone.disk.login, null);
});

test('옛 로그인의 늦은 SESSION_INVALID가 새 로그인을 지우지 않는다', async () => {
  const { server, phone, session } = await signIn();
  let reply = (_: ApiResult<never>) => {};
  const late = session.call(() => new Promise<ApiResult<never>>((resolve) => (reply = resolve)));
  await session.logout();
  await session.login('01000000001', 'password');
  server.calls.length = 0;

  reply(invalid);
  assert.deepEqual(await late, { kind: 'dropped' });
  assert.deepEqual(server.calls, []);
  assert.equal(session.getState().kind, 'signed-in');
  assert.notEqual(phone.disk.login?.sessionId, 's1');
  assert.equal((await session.call(server.api.signupStatus)).kind, 'success');
});

test('쓰는 중 A5가 통신에 실패하면 자료와 화면을 두고 그 호출만 실패한다', async () => {
  const { server, phone, session } = await signIn();
  server.expire();
  server.api.refresh = async () => lost;
  const result = await session.call(server.api.signupStatus);
  assert.deepEqual(result, lost);
  assert.equal(session.getState().kind, 'signed-in');
  assert.ok(phone.disk.login);
});

test('켤 때 A5나 02를 확인하지 못하면 보류하고, 확인 재개로 이어진다', async () => {
  const failures = [
    lost,
    rejected('TEMPORARILY_UNAVAILABLE', 503),
    { kind: 'unexpected-response', status: 502 } as const,
  ];
  for (const name of ['refresh', 'signupStatus'] as const) {
    for (const failure of failures) {
      const { server, phone, openApp } = await signIn();
      const original = server.api[name];
      let broken = true;
      server.api[name] = async (token: string) =>
        broken ? failure : ((await original(token)) as never);

      const session = openApp();
      await session.start();
      assert.equal(session.getState().kind, 'hold');
      assert.ok(phone.disk.login);

      broken = false;
      const resumed = session.start();
      assert.deepEqual(session.getState(), { kind: 'checking', again: true });
      await resumed;
      assert.equal(session.getState().kind, 'signed-in');
    }
  }
});

test('A3가 실패하면 이유를 돌려주고 저장하지 않는다', async () => {
  const { server, phone, openApp } = setUp();
  server.api.login = async () => rejected('INVALID_INPUT', 400);
  const session = openApp();
  await session.start();
  assert.deepEqual(await session.login('01000000001', 'x'), rejected('INVALID_INPUT', 400));
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
  assert.deepEqual(phone.log, []);
});

test('가입 미완료면 이번 세션을 끝낸 뒤 가입 첫 화면으로 갈 수 있다', async () => {
  const { server, phone, openApp } = setUp();
  server.setRegistered(false);
  const session = openApp();
  const states: unknown[] = [];
  session.subscribe(() => states.push(session.getState()));
  await session.start();
  await session.login('01000000001', 'password');
  assert.deepEqual(server.calls, ['A3', '02', 'E1 R1']);
  assert.deepEqual(states.slice(-2), [
    { kind: 'stopped', reason: 'incomplete', ended: false },
    { kind: 'stopped', reason: 'incomplete', ended: true },
  ]);
  assert.deepEqual(phone.disk, { login: null, ending: null });
  session.leaveStopped();
  assert.deepEqual(session.getState(), { kind: 'signed-out', open: 'signup' });
});

test('02가 ACCESS_DENIED면 이번 세션을 끝내고 로그인 화면에 알린다', async () => {
  const { server, phone, openApp } = setUp();
  server.api.signupStatus = async () => rejected('ACCESS_DENIED', 403);
  const session = openApp();
  await session.start();
  await session.login('01000000001', 'password');
  assert.deepEqual(session.getState(), { kind: 'signed-out', notice: 'not-allowed' });
  assert.equal(server.sessions.size, 0);
  assert.equal(phone.disk.login, null);
});

test('회원 화면에서 02로 다시 확인해 회원이 아니면 이번 로그인을 끝내고, 모르면 그대로 둔다', async () => {
  for (const [answer, expected] of [
    [success({ registered: true }), 'signed-in'],
    [lost, 'signed-in'],
    [success({ registered: false }), 'stopped'],
    [rejected('ACCESS_DENIED', 403), 'signed-out'],
  ] as const) {
    const { server, session } = await signIn();
    server.api.signupStatus = async () => (server.calls.push('02'), answer);
    assert.equal(await session.confirmMember(), answer);
    assert.equal(session.getState().kind, expected);
    assert.deepEqual(server.calls, expected === 'signed-in' ? ['02'] : ['02', 'E1 R1']);
  }
});

test('로그아웃은 종료 의사 저장 → E1 → 자료 지우기 순서다', async () => {
  const { server, phone, session } = await signIn();
  phone.log.length = 0;
  const { logout } = server.api;
  server.api.logout = (access, requestId) => {
    phone.log.push('E1');
    return logout(access, requestId);
  };
  await session.logout();
  assert.deepEqual(phone.log, ['ending 저장', 'E1', 'login 삭제', 'ending 삭제']);
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
  assert.equal(server.sessions.size, 0);
});

test('접근 토큰이 만료됐으면 한 번 갱신하고 로그아웃한다', async () => {
  const { server, session } = await signIn();
  server.expire();
  await session.logout();
  assert.deepEqual(server.calls, ['E1 R1', 'A5', 'E1 R1']);
  assert.equal(server.sessions.size, 0);
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
});

test('E1의 응답을 잃으면 보류하고, 확인 재개로 같은 키를 다시 보낸다', async () => {
  const { server, phone, session } = await signIn();
  const { logout } = server.api;
  let broken = true;
  server.api.logout = async (access, requestId) => {
    const result = await logout(access, requestId);
    return broken ? lost : result;
  };
  await session.logout();
  assert.equal(session.getState().kind, 'hold');
  assert.ok(phone.disk.login);
  broken = false;
  await session.start();
  // 서버는 이미 끝냈으므로 E1과 A5가 모두 SESSION_INVALID지만 완료다.
  assert.deepEqual(server.calls, ['E1 R1', 'E1 R1', 'A5']);
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
  assert.deepEqual(phone.disk, { login: null, ending: null });
});

test('로그아웃 도중 꺼지면 다시 켤 때 같은 키로 이어서 끝낸다', async () => {
  for (const arrived of [true, false]) {
    const { server, phone, session, openApp } = await signIn();
    const { logout } = server.api;
    server.api.logout = async (access, requestId) => {
      if (arrived) await logout(access, requestId);
      return lost;
    };
    await session.logout();
    assert.deepEqual(phone.disk.ending, { sessionId: 's1', requestId: 'R1' });

    server.api.logout = logout;
    server.calls.length = 0;
    const reopened = openApp();
    const states: string[] = [];
    reopened.subscribe(() => states.push(reopened.getState().kind));
    await reopened.start();
    assert.deepEqual(states, ['checking', 'ending-resume', 'signed-out']);
    // 02를 부르지 않는다. 서버가 이미 끝냈으면 A5의 SESSION_INVALID로 완료다.
    assert.deepEqual(server.calls, arrived ? ['A5'] : ['A5', 'E1 R1']);
    assert.equal(server.sessions.size, 0);
    assert.deepEqual(phone.disk, { login: null, ending: null });
  }
});

test('종료를 시작한 뒤에는 다른 호출을 보내지 않고 늦은 응답도 버린다', async () => {
  const { server, session } = await signIn();
  let reply = (_: ApiResult<string>) => {};
  const early = session.call(() => new Promise<ApiResult<string>>((resolve) => (reply = resolve)));
  const { logout } = server.api;
  let sent = 0;
  server.api.logout = async (access, requestId) => {
    const blocked = await session.call(async () => {
      sent += 1;
      return success('보내면 안 된다');
    });
    assert.deepEqual(blocked, { kind: 'dropped' });
    reply(success('늦은 응답'));
    return logout(access, requestId);
  };
  await session.logout();
  assert.deepEqual(await early, { kind: 'dropped' });
  assert.equal(sent, 0);
});

test('갱신 중에 로그아웃해도 지운 자료가 되살아나지 않는다', async () => {
  const { server, phone, session } = await signIn();
  server.expire();
  const working = session.call(server.api.signupStatus);
  await session.logout();
  assert.deepEqual(await working, { kind: 'dropped' });
  assert.equal(server.calls.filter((call) => call === 'A5').length, 1);
  assert.deepEqual(phone.disk, { login: null, ending: null });
  assert.equal(server.sessions.size, 0);
});

test('저장소를 읽지 못하면 로그아웃이 아니라 보류다', async (t) => {
  muteWarnings(t);
  const { phone, openApp } = await signIn();
  const { readLogin } = phone.store;
  phone.store.readLogin = () => Promise.reject(new Error('읽기 실패'));
  const session = openApp();
  await session.start();
  assert.equal(session.getState().kind, 'hold');
  phone.store.readLogin = readLogin;
  await session.start();
  assert.equal(session.getState().kind, 'signed-in');
});
