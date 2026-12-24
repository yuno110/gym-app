import assert from 'node:assert/strict';
import test from 'node:test';

import type { Login } from '../../../contracts/generated/member';
import type { ApiResult } from '../api/result.ts';
import { createSession, type AuthApi } from '../session/session.ts';
import { createCommands, type Action } from './commands.ts';

// 접근 토큰이 만료된 채 변경을 보냈는데 토큰 갱신(A5)의 답을 잃는 경우.
// 진짜 세션과 변경 처리기를 잇고 서버만 흉내 낸다.

const owner = { userId: 'u1', sessionId: 's1' };
const actions: Record<string, Action> = {
  '06 신청': { operation: 'request_join', centerId: 'c1', input: { termId: 't1' } },
  '07 취소': { operation: 'cancel_join', centerId: 'c1', input: { joinRequestId: 'j1' } },
  '10 순서': { operation: 'reorder_centers', input: { centerIds: ['c2', 'c1'] } },
  '12 끊기': { operation: 'disconnect_center', centerId: 'c1', input: {} },
  '08 지우기': { operation: 'delete_rejected_join', centerId: 'c1', input: { joinRequestId: 'j1' } },
};
const losses: Record<string, ApiResult<never>> = {
  끊김: { kind: 'no-response', reason: 'network' },
  '502': { kind: 'unexpected-response', status: 502 },
};
const ok = <T>(data: T) => ({ kind: 'success', data }) as const;
const expired = {
  kind: 'rejected',
  status: 401,
  code: 'SESSION_INVALID',
  retryable: false,
} as const;

/**
 * lost: A5의 답을 차례로 잃게 한다. 다 쓰면 제대로 답한다.
 * renewed: 답을 잃은 A5를 서버는 처리했다. 그 갱신 토큰을 또 받으면 로그인을 끝낸다.
 */
async function setUp(t: test.TestContext, lost: ApiResult<never>[], renewed = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls: string[] = [];
  const effects = new Set<string>();
  const disk: { login: unknown; commands: unknown } = { login: null, commands: null };
  let valid = 'a1';
  let refreshToken = 'r1';

  const authorized =
    <T>(name: string, answer: () => ApiResult<T>) =>
    async (accessToken: string): Promise<ApiResult<T>> => {
      calls.push(name);
      return accessToken === valid ? answer() : expired;
    };
  const loginOf = (accessToken: string) =>
    ok({ authUserId: 'u1', sessionId: 's1', accessToken, refreshToken } as Login);

  const session = createSession({
    newRequestId: () => 'e1',
    store: {
      readLogin: async () => null,
      writeLogin: async (login) => void (disk.login = login),
      readEnding: async () => null,
      writeEnding: async () => {},
      readWithdrawal: async () => null,
      writeWithdrawal: async () => {},
    },
    api: {
      login: async () => loginOf('a1'),
      signupStatus: async () => ok({ registered: true }),
      refresh: async (sent: string) => {
        calls.push('A5');
        if (sent !== refreshToken) return expired;
        const loss = lost.shift();
        if (!loss || renewed) {
          refreshToken = 'r2';
          valid = 'a2';
        }
        return loss ?? loginOf('a2');
      },
    } as Partial<AuthApi> as AuthApi,
  });
  const commands = createCommands({
    store: {
      read: async () => null,
      write: async (pending) => void (disk.commands = pending),
    },
    call: session.call,
    api: {
      send: (token, { requestId }) =>
        authorized('변경', () => ok(effects.add(requestId)))(token),
      findResult: (token, { requestId }) =>
        authorized('X8', () =>
          ok(effects.has(requestId) ? { state: 'DONE' } : { state: 'UNKNOWN' }),
        )(token) as Promise<ApiResult<never>>,
      checkResend: async () => ok(null),
    },
    refresh: async () => true,
    isActive: () => true,
    newRequestId: () => 'k1',
  });
  // current-commands.ts처럼 로그인이 끝나면 따라가던 변경도 버린다.
  session.subscribe(() => {
    if (session.getState().kind === 'signed-out') void commands.forget();
  });

  const settle = async () => {
    for (let i = 0; i < 100; i += 1) await Promise.resolve();
  };
  await session.start();
  await session.login('01000000000', 'password');
  assert.equal(session.getState().kind, 'signed-in');
  valid = 'a1이 만료됨';
  return {
    session,
    commands,
    calls,
    effects,
    disk,
    settle,
    renewals: () => calls.filter((name) => name === 'A5').length,
    async pass(ms: number) {
      t.mock.timers.tick(ms);
      await settle();
    },
  };
}

for (const [name, action] of Object.entries(actions)) {
  for (const [how, loss] of Object.entries(losses)) {
    test(`${name}: A5가 ${how}이어도 새로고침 없이 스스로 끝난다`, async (t) => {
      const { commands, effects, disk, settle, pass } = await setUp(t, [loss, loss, loss]);
      const running = commands.run(owner, action);
      await settle();
      assert.equal(commands.getPending()[0]?.phase, 'waiting');
      await pass(3_000);
      await pass(3_000);
      assert.deepEqual(commands.getPending(), []);
      assert.deepEqual(await running, { kind: 'done', refreshed: true });
      assert.deepEqual([...effects], ['k1']);
      assert.equal(disk.commands, null);
    });

    test(`${name}: A5가 ${how}인데 서버는 처리했으면 로그인 화면으로 간다`, async (t) => {
      const { session, commands, effects, disk, settle, renewals } = await setUp(t, [loss], true);
      const running = commands.run(owner, action);
      await settle();
      assert.deepEqual(session.getState(), { kind: 'signed-out', notice: 'gone' });
      assert.deepEqual(await running, { kind: 'dropped' });
      assert.equal(renewals(), 2);
      assert.equal(effects.size, 0);
      assert.deepEqual(commands.getPending(), []);
      assert.deepEqual(disk, { login: null, commands: null });
    });
  }
}

test('“결과 확인”을 누르면 기다리지 않고 바로 A5부터 다시 보낸다', async (t) => {
  const { commands, settle, renewals } = await setUp(t, [losses['502'], losses['502']]);
  const running = commands.run(owner, actions['06 신청']);
  await settle();
  assert.equal(renewals(), 2);
  assert.equal(commands.getPending()[0]?.phase, 'waiting');
  commands.wakeUp();
  await settle();
  assert.equal(renewals(), 3);
  assert.equal((await running).kind, 'done');
});

test('변경의 결과를 기다리는 동안에도 화면의 조회는 잃은 A5를 다시 보내지 않는다', async (t) => {
  const { session, commands, settle, renewals } = await setUp(t, [losses['끊김'], losses['끊김']]);
  void commands.run(owner, actions['07 취소']);
  await settle();
  const before = renewals();
  for (let i = 0; i < 5; i += 1) {
    const read = await session.call(async () => expired, { automatic: true });
    assert.equal(read.kind, 'no-response');
  }
  assert.equal(renewals(), before);
});
