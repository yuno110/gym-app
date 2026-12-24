import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import type { SavedLogin } from '../api/auth-tokens.ts';
import type { ApiResult } from '../api/result.ts';
import { createSession, type AuthApi, type Withdrawal } from './session.ts';

const PHONE = '01000000001';
const lost = { kind: 'no-response', reason: 'timeout' } as const;
const rejected = (code: string, status = 401) =>
  ({ kind: 'rejected', status, code, retryable: false }) as const;
const invalid = rejected('SESSION_INVALID');
const success = <T>(data: T): ApiResult<T> => ({ kind: 'success', data });

/** 회원 한 명의 로그인이 있는 서버와 휴대폰 저장소. next에 넣은 답은 그 호출에 한 번만 쓴다. */
async function setUp() {
  const server = { alive: true, registered: true };
  const disk = {
    login: null as SavedLogin | null,
    withdrawal: null as Withdrawal | null,
  };
  const calls: string[] = [];
  const next: Record<string, ApiResult<never> | undefined> = {};
  let time = 0;
  let requests = 0;

  function answer<T>(name: string, real: () => ApiResult<T>): ApiResult<T> {
    calls.push(name);
    const given = next[name];
    next[name] = undefined;
    return given ?? real();
  }
  const guarded = <T>(name: string, data: T) =>
    answer(name, () => (server.alive ? success(data) : invalid));
  const login = {
    authUserId: 'U',
    sessionId: 'S',
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresAt: 0,
  };
  const api: AuthApi = {
    login: async () => success(login),
    refresh: async () => guarded('A5', login),
    signupStatus: async () => guarded('02', { registered: true }),
    getProfile: async () =>
      guarded('X2', {
        name: '하늘',
        phone: PHONE,
        birthDate: '2000-05-06',
        gender: 'female',
      } as never),
    async withdraw(_, requestId) {
      return guarded(`34 ${requestId}`, {});
    },
    async isRegistered(phone) {
      assert.equal(phone, PHONE);
      return answer('01', () => success({ registered: server.registered }));
    },
    logout: async () => assert.fail('E1'),
    verifyOtp: async () => assert.fail('A2'),
    setPassword: async () => assert.fail('A4'),
    completeSignup: async () => assert.fail('03'),
  };
  const store = {
    readLogin: async () => disk.login,
    writeLogin: async (value: SavedLogin | null) => void (disk.login = value),
    readEnding: async () => null,
    writeEnding: async () => {},
    readWithdrawal: async () => disk.withdrawal,
    writeWithdrawal: async (value: Withdrawal | null) => void (disk.withdrawal = value),
  };
  const openApp = () =>
    createSession({ store, api, newRequestId: () => `R${(requests += 1)}`, now: () => time });

  const session = openApp();
  await session.start();
  await session.login(PHONE, 'password');
  assert.equal(session.getState().kind, 'signed-in');
  calls.length = 0;
  return {
    session,
    openApp,
    server,
    store,
    disk,
    calls,
    next,
    /** 서버가 탈퇴를 처리했다. */
    withdrawOnServer() {
      server.alive = false;
      server.registered = false;
    },
    wait(minutes: number) {
      time += minutes * 60_000;
    },
  };
}

const mute = (t: TestContext) => t.mock.method(console, 'warn', () => {});

test('X2의 번호를 적어 두고 34를 한 번 보내 탈퇴한 뒤 자료를 지운다', async () => {
  const { session, disk, calls } = await setUp();
  const seen: (Withdrawal | null)[] = [];
  session.subscribe(() => seen.push(disk.withdrawal));
  assert.equal(await session.withdraw(), true);
  assert.deepEqual(session.getState(), { kind: 'withdrawn' });
  assert.deepEqual(calls, ['X2', '34 R1']);
  assert.deepEqual(seen[0], { sessionId: 'S', requestId: 'R1', phone: PHONE, sentAt: 0 });
  assert.deepEqual(disk, { login: null, withdrawal: null });
  session.leaveWithdrawn();
  assert.deepEqual(session.getState(), { kind: 'signed-out' });
});

test('X2를 읽지 못하거나 기록하지 못하면 34를 보내지 않고 그대로 둔다', async (t) => {
  mute(t);
  const { session, store, calls, next } = await setUp();
  next.X2 = lost;
  assert.equal(await session.withdraw(), false);
  store.writeWithdrawal = () => Promise.reject(new Error('저장 실패'));
  assert.equal(await session.withdraw(), false);
  assert.equal(session.getState().kind, 'signed-in');
  assert.ok(!calls.some((call) => call.startsWith('34')));
});

test('답을 잃으면 모른다고 하고, 같은 키로 다시 보내 세션이 없고 01이 미가입이면 완료다', async () => {
  const { session, disk, calls, next, withdrawOnServer } = await setUp();
  next['34 R1'] = lost;
  await session.withdraw();
  assert.deepEqual(session.getState(), { kind: 'withdrawal-unknown', repeat: false });
  assert.ok(disk.login && disk.withdrawal);

  withdrawOnServer();
  calls.length = 0;
  await session.recheckWithdrawal();
  assert.deepEqual(calls, ['34 R1', 'A5', '01']);
  assert.deepEqual(session.getState(), { kind: 'withdrawn' });
  assert.deepEqual(disk, { login: null, withdrawal: null });
});

test('답을 잃었지만 처리되지 않았으면 다시 보낸 34로 탈퇴한다', async () => {
  const { session, calls, next } = await setUp();
  next['34 R1'] = lost;
  await session.withdraw();
  await session.recheckWithdrawal();
  assert.deepEqual(calls, ['X2', '34 R1', '34 R1']);
  assert.deepEqual(session.getState(), { kind: 'withdrawn' });
});

test('01의 429와 장애는 미가입으로 보지 않는다', async () => {
  const { session, disk, next, withdrawOnServer } = await setUp();
  next['34 R1'] = lost;
  await session.withdraw();
  withdrawOnServer();
  for (const failure of [
    rejected('PHONE_STATUS_RATE_LIMITED', 429),
    rejected('TEMPORARILY_UNAVAILABLE', 503),
    lost,
  ]) {
    next['01'] = failure;
    await session.recheckWithdrawal();
    assert.deepEqual(session.getState(), { kind: 'withdrawal-unknown', repeat: true });
    assert.ok(disk.withdrawal);
  }
  await session.recheckWithdrawal();
  assert.deepEqual(session.getState(), { kind: 'withdrawn' });
});

test('세션은 없는데 01이 가입됨이면 완료라고 하지 않고, 거듭 그러면 로그인 화면으로 간다', async () => {
  const { session, server, disk } = await setUp();
  const { withdraw } = session;
  const started = session.subscribe(() => {
    if (session.getState().kind === 'withdrawing') server.alive = false;
  });
  await withdraw();
  started();
  assert.deepEqual(session.getState(), { kind: 'withdrawal-unknown', repeat: false });
  await session.recheckWithdrawal();
  assert.deepEqual(session.getState(), { kind: 'signed-out', notice: 'gone' });
  assert.deepEqual(disk, { login: null, withdrawal: null });
});

test('5분이 지났으면 비밀번호를 다시 받고, 다시 보내거나 그만둘 수 있다', async () => {
  const { session, disk, calls, next } = await setUp();
  next['34 R1'] = rejected('REAUTH_REQUIRED', 403);
  await session.withdraw();
  assert.deepEqual(session.getState(), { kind: 'withdrawal-reauth' });
  assert.equal(disk.withdrawal, null);
  assert.ok(disk.login);

  next['34 R2'] = rejected('REAUTH_REQUIRED', 403);
  await session.withdraw();
  assert.equal(calls.at(-1), '34 R2');
  await session.cancelWithdrawal();
  assert.deepEqual(session.getState(), { kind: 'signed-in', userId: 'U', sessionId: 'S' });
  assert.equal((await session.call(async () => success(1))).kind, 'success');
});

test('도중에 꺼지면 다시 켤 때 같은 키로 이어서 확인한다', async () => {
  const { session, openApp, calls, next, withdrawOnServer } = await setUp();
  next['34 R1'] = lost;
  await session.withdraw();
  withdrawOnServer();
  calls.length = 0;
  const reopened = openApp();
  await reopened.start();
  assert.deepEqual(calls, ['A5', '01']);
  assert.deepEqual(reopened.getState(), { kind: 'withdrawn' });
});

test('10분이 지났으면 34를 다시 보내지 않는다. 로그인이 살아 있으면 탈퇴되지 않은 것이다', async () => {
  const { session, openApp, disk, calls, next, wait } = await setUp();
  next['34 R1'] = lost;
  await session.withdraw();
  wait(10);
  calls.length = 0;
  const reopened = openApp();
  await reopened.start();
  assert.deepEqual(calls, ['A5', '02']);
  assert.deepEqual(reopened.getState(), { kind: 'withdrawal-reauth' });
  assert.equal(disk.withdrawal, null);
});

test('로그인 자료까지 지운 뒤 꺼졌으면 남은 기록만 치운다', async () => {
  const { openApp, disk, calls } = await setUp();
  disk.login = null;
  disk.withdrawal = { sessionId: 'S', requestId: 'R1', phone: PHONE, sentAt: 0 };
  const reopened = openApp();
  await reopened.start();
  assert.deepEqual(reopened.getState(), { kind: 'signed-out' });
  assert.equal(disk.withdrawal, null);
  assert.deepEqual(calls, []);
});
