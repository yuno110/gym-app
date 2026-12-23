import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import { focusManager, MutationObserver, onlineManager, QueryObserver } from '@tanstack/react-query';

import type { MyCenters, PassList } from '../../../contracts/generated/member/index.ts';
import type { MemberResult } from '../api/auth-tokens.ts';
import type { ApiResult } from '../api/result.ts';
import { ACCESS_LOST, createMemberQueries, createQueryClient, ReadError } from './member-queries.ts';

const owner = { userId: 'u1', sessionId: 's1' };
const denied = { kind: 'rejected', status: 403, code: 'ACCESS_DENIED', retryable: false } as const;
const lost = { kind: 'no-response', reason: 'network' } as const;
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/** 이름만 다른 수강권 하나를 담은 17의 응답 */
const passesOf = (name: string): ApiResult<PassList> => ({
  kind: 'success',
  data: { passes: [{ name }], manageableHolds: [] } as unknown as PassList,
});
const nameOf = (data: unknown) => (data as PassList | undefined)?.passes[0].name;

/** 응답을 시험이 정한 때에 돌려주는 가짜 서버 */
function setUp(t: TestContext) {
  const client = createQueryClient();
  client.mount();
  const calls: string[] = [];
  const waiting: Record<string, (result: ApiResult<never>) => void> = {};
  const wait = (name: string) => {
    calls.push(name);
    return new Promise<ApiResult<never>>((resolve) => (waiting[name] = resolve));
  };
  let dropped = false;
  const queries = createMemberQueries({
    client,
    async call<T>(request: (token: string) => Promise<ApiResult<T>>): Promise<MemberResult<T>> {
      const result = await request('token');
      return dropped ? { kind: 'dropped' } : result;
    },
    api: {
      listMyCenters: () => wait('09') as Promise<ApiResult<MyCenters>>,
      listPasses: (_token, centerId) => wait(`17 ${centerId}`) as Promise<ApiResult<PassList>>,
    },
  });
  t.after(() => {
    client.clear();
    client.unmount();
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
  });
  return {
    client,
    queries,
    calls,
    drop: () => (dropped = true),
    async reply(name: string, result: ApiResult<unknown>) {
      waiting[name](result as ApiResult<never>);
      await settle();
    },
  };
}

test('늦게 온 이전 센터의 응답은 새 센터의 화면에 보이지 않고 보관되지도 않는다', async (t) => {
  const { client, queries, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  const seen: (string | undefined)[] = [];
  t.after(screen.subscribe((result) => seen.push(nameOf(result.data))));

  screen.setOptions(queries.passes(owner, 'b'));
  queries.forgetCenter(owner, 'a');
  await reply('17 b', passesOf('B의 수강권'));
  await reply('17 a', passesOf('A의 수강권'));

  assert.equal(nameOf(screen.getCurrentResult().data), 'B의 수강권');
  assert.ok(!seen.includes('A의 수강권'));
  assert.equal(client.getQueryData(queries.passes(owner, 'a').queryKey), undefined);
});

test('센터를 바꾸면 새 응답이 올 때까지 이전 내용이 남지 않고, 돌아와도 새로 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(screen.subscribe(() => {}));
  await reply('17 a', passesOf('A의 수강권'));

  screen.setOptions(queries.passes(owner, 'b'));
  queries.forgetCenter(owner, 'a');
  assert.equal(screen.getCurrentResult().data, undefined);

  screen.setOptions(queries.passes(owner, 'a'));
  assert.equal(screen.getCurrentResult().data, undefined);
  await settle();
  assert.deepEqual(calls, ['17 a', '17 b', '17 a']);
});

test('계정이나 세션이 다르면 다른 칸이다', async (t) => {
  const { client, queries, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(screen.subscribe(() => {}));
  await reply('17 a', passesOf('A의 수강권'));

  for (const other of [
    { ...owner, userId: 'u2' },
    { ...owner, sessionId: 's2' },
  ]) {
    assert.equal(client.getQueryData(queries.passes(other, 'a').queryKey), undefined);
    assert.equal(client.getQueryData(queries.centers(other).queryKey), undefined);
  }
});

test('접근이 거절되면 전에 받은 내용을 지우고 09를 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const centers = new QueryObserver(client, queries.centers(owner));
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(centers.subscribe(() => {}));
  t.after(screen.subscribe(() => {}));
  await reply('09', { kind: 'success', data: { active: [] } });
  await reply('17 a', passesOf('A의 수강권'));

  void screen.refetch();
  await reply('17 a', denied);

  assert.equal(screen.getCurrentResult().data, ACCESS_LOST);
  assert.equal(centers.getCurrentResult().isFetching, true);
  assert.deepEqual(calls, ['09', '17 a', '17 a', '09']);
});

test('다시 읽지 못해도 전에 받은 내용은 남고, 저절로 다시 보내지 않는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(screen.subscribe(() => {}));
  await reply('17 a', passesOf('A의 수강권'));

  void screen.refetch();
  await reply('17 a', lost);

  const result = screen.getCurrentResult();
  assert.equal(nameOf(result.data), 'A의 수강권');
  assert.equal(result.isError, true);
  assert.ok(result.error instanceof ReadError);
  assert.equal(calls.length, 2);
});

test('앱으로 돌아오거나 다시 연결되면 화면에 붙어 있는 조회만 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const centers = new QueryObserver(client, queries.centers(owner));
  const hidden = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(centers.subscribe(() => {}));
  const leave = hidden.subscribe(() => {});
  await reply('09', { kind: 'success', data: { active: [] } });
  await reply('17 a', passesOf('A의 수강권'));
  leave();
  calls.length = 0;

  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await settle();
  await reply('09', { kind: 'success', data: { active: [] } });
  assert.deepEqual(calls, ['09']);

  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();
  assert.deepEqual(calls, ['09', '09']);
});

test('끊겨 있으면 기다리지 않고 바로 실패하고, 변경은 연결돼도 저절로 보내지 않는다', async (t) => {
  const { client, queries, reply } = setUp(t);
  onlineManager.setOnline(false);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(screen.subscribe(() => {}));
  await reply('17 a', lost);
  assert.equal(screen.getCurrentResult().status, 'error');

  let sent = 0;
  const change = new MutationObserver(client, {
    mutationFn: async () => {
      sent += 1;
      throw new Error('끊김');
    },
  });
  await assert.rejects(change.mutate());
  onlineManager.setOnline(true);
  await settle();
  assert.equal(sent, 1);
});

test('로그인이 바뀌어 버려진 응답은 보관하지 않는다', async (t) => {
  const { client, queries, drop, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(screen.subscribe(() => {}));
  drop();
  client.clear();
  await reply('17 a', passesOf('A의 수강권'));
  assert.equal(client.getQueryCache().getAll().length, 0);
  assert.equal(screen.getCurrentResult().data, undefined);
});
