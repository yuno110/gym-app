import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import {
  environmentManager,
  focusManager,
  MutationObserver,
  onlineManager,
  QueryObserver,
} from '@tanstack/react-query';

import type {
  AnnouncementDetail,
  Announcements,
  CalendarDays,
  CenterSearch,
  ClassDetail,
  ClassList,
  DisconnectPreview,
  Login,
  MyCenters,
  MyProfile,
  Notifications,
  PassHistory,
  PassList,
  Schedule,
  SignupStatus,
} from '../../../contracts/generated/member/index.ts';
import { createAuthTokens, type MemberResult } from '../api/auth-tokens.ts';
import type { ApiResult } from '../api/result.ts';
import {
  ACCESS_LOST,
  createMemberQueries,
  createQueryClient,
  hasFailed,
  NOTHING_LEFT,
  NOTICE_CHECKING,
  NOTICE_DELETED,
  NOTICE_DENIED,
  NOTICES_CLOSED,
  ReadError,
} from './member-queries.ts';

// 라이브러리는 Node를 서버 렌더링으로 보고 다시 읽는 타이머를 켜지 않는다. 휴대폰처럼 돌게 한다.
environmentManager.setIsServer(() => false);

const owner = { userId: 'u1', sessionId: 's1' };
const denied = { kind: 'rejected', status: 403, code: 'ACCESS_DENIED', retryable: false } as const;
const lost = { kind: 'no-response', reason: 'network' } as const;
const timedOut = { kind: 'no-response', reason: 'timeout' } as const;
const busy = {
  kind: 'rejected',
  status: 503,
  code: 'TEMPORARILY_UNAVAILABLE',
  retryable: true,
} as const;
const garbled = { kind: 'unexpected-response', status: 200 } as const;

// 시계를 멈춘 시험에서도 실제로 기다리도록 원래 setTimeout을 잡아 둔다.
const realTimeout = setTimeout;
const settle = () => new Promise((resolve) => realTimeout(resolve, 5));
/** 멈춘 시계를 그만큼 돌린다. */
async function pass(t: TestContext, ms: number) {
  t.mock.timers.tick(ms);
  await settle();
}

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
  const signals: AbortSignal[] = [];
  const waiting: Record<string, (result: ApiResult<never>) => void> = {};
  const wait = (name: string, signal: AbortSignal) => {
    calls.push(name);
    signals.push(signal);
    return new Promise<ApiResult<never>>((resolve) => (waiting[name] = resolve));
  };
  let dropped = false;
  const queries = createMemberQueries({
    client,
    async call<T>(request: (token: string) => Promise<ApiResult<T>>): Promise<MemberResult<T>> {
      const result = await request('token');
      return dropped ? { kind: 'dropped' } : result;
    },
    allowRenewal: () => {},
    confirmMember: () =>
      wait('02', new AbortController().signal) as Promise<ApiResult<SignupStatus>>,
    api: {
      listNotices: (_token, centerId, signal) =>
        wait(`26 ${centerId}`, signal) as Promise<ApiResult<Announcements>>,
      getNotice: (_token, centerId, announcementId, signal) =>
        wait(`27 ${centerId} ${announcementId}`, signal) as Promise<ApiResult<AnnouncementDetail>>,
      listNotifications: (_token, centerId, signal) =>
        wait(`28 ${centerId}`, signal) as Promise<ApiResult<Notifications>>,
      listMyCenters: (_token, signal) => wait('09', signal) as Promise<ApiResult<MyCenters>>,
      listPasses: (_token, centerId, signal) =>
        wait(`17 ${centerId}`, signal) as Promise<ApiResult<PassList>>,
      getPassHistory: (_token, passId, signal) =>
        wait(`18 ${passId}`, signal) as Promise<ApiResult<PassHistory>>,
      searchCenters: (_token, query, signal) =>
        wait(`05 ${query}`, signal) as Promise<ApiResult<CenterSearch>>,
      listClasses: (_token, centerId, day, signal) =>
        wait(`13 ${centerId} ${day}`, signal) as Promise<ApiResult<ClassList>>,
      getClass: (_token, classId, signal) =>
        wait(`14 ${classId}`, signal) as Promise<ApiResult<ClassDetail>>,
      getCalendar: (_token, centerId, { fromDate, untilDate }, signal) =>
        wait(`15 ${centerId} ${fromDate} ${untilDate}`, signal) as Promise<ApiResult<CalendarDays>>,
      listMyBookings: (_token, centerId, { fromDate, untilDate }, signal) =>
        wait(`16 ${centerId} ${fromDate} ${untilDate}`, signal) as Promise<ApiResult<Schedule>>,
      getProfile: (_token, signal) => wait('X2', signal) as Promise<ApiResult<MyProfile>>,
      previewDisconnect: (_token, centerId, signal) =>
        wait(`11 ${centerId}`, signal) as Promise<ApiResult<DisconnectPreview>>,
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
    signals,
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

/** 화면에 보이는 것: 실패 안내, 갱신 표시, 또는 평소 */
const shownBy = (screen: QueryObserver<never, never, never, never, never>) => {
  const result = screen.getCurrentResult();
  return hasFailed(result) ? 'failed' : result.isFetching ? 'refreshing' : 'idle';
};

test('서버가 거절하면 전에 받은 내용은 남고, 저절로 다시 보내지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { client, queries, calls, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(screen.subscribe(() => {}));
  await reply('17 a', passesOf('A의 수강권'));

  for (const failure of [busy, garbled]) {
    calls.length = 0;
    queries.readAgain();
    await reply('17 a', failure);
    await pass(t, 60_000);

    const result = screen.getCurrentResult();
    assert.equal(nameOf(result.data), 'A의 수강권');
    assert.ok(result.error instanceof ReadError);
    assert.equal(shownBy(screen as never), 'failed');
    assert.equal(calls.length, 1);
  }
});

test('끊긴 조회는 1초 간격으로 다섯 번 더 보낸 뒤에 실패를 보인다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { client, queries, calls, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(screen.subscribe(() => {}));

  for (let sent = 1; sent <= 5; sent += 1) {
    await reply('17 a', lost);
    assert.equal(shownBy(screen as never), 'refreshing');
    await pass(t, 999);
    assert.equal(calls.length, sent);
    await pass(t, 1);
    assert.equal(calls.length, sent + 1);
  }
  await reply('17 a', lost);
  assert.equal(shownBy(screen as never), 'failed');
});

for (const [name, first] of [
  ['받아 둔 내용이 있을 때', passesOf('전에 받은 것')],
  ['처음 읽을 때', null],
] as const) {
  test(`통신 실패 안내는 조용히 다시 읽어 서버에 닿으면 사라진다: ${name}`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    const { client, queries, calls, reply } = setUp(t);
    const screen = new QueryObserver(client, queries.passes(owner, 'a'));
    const seen: string[] = [];
    t.after(screen.subscribe(() => seen.push(shownBy(screen as never))));
    if (first) {
      await reply('17 a', first);
      queries.readAgain();
    }
    await reply('17 a', timedOut);
    assert.equal(shownBy(screen as never), 'failed');

    seen.length = 0;
    calls.length = 0;
    for (let sent = 1; sent <= 3; sent += 1) {
      await pass(t, 3_000);
      assert.equal(calls.length, sent);
      await reply('17 a', timedOut);
    }
    // 앱이 뒤에 있는 동안은 읽지 않는다.
    focusManager.setFocused(false);
    await pass(t, 9_000);
    assert.equal(calls.length, 3);
    focusManager.setFocused(true);
    await pass(t, 3_000);
    assert.equal(calls.length, 4);
    assert.deepEqual([...new Set(seen)], ['failed']);

    await reply('17 a', passesOf('새로 받은 것'));
    assert.equal(shownBy(screen as never), 'idle');
    assert.equal(nameOf(screen.getCurrentResult().data), '새로 받은 것');
    await pass(t, 60_000);
    assert.equal(calls.length, 4);
  });
}

test('망이 바뀌면 이전 망에서 기다리던 조회를 끊고 바로 다시 읽는다', async (t) => {
  const { client, queries, calls, signals, reply } = setUp(t);
  const centers = new QueryObserver(client, queries.centers(owner));
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(centers.subscribe(() => {}));
  t.after(screen.subscribe(() => {}));
  queries.setNetwork('WIFI');
  await settle();
  assert.deepEqual(calls, ['09', '17 a']);
  await reply('09', { kind: 'success', data: { active: [] } });
  await reply('17 a', passesOf('전에 받은 것'));

  queries.setNetwork(null);
  await settle();
  assert.equal(calls.length, 2);
  queries.setNetwork('CELLULAR');
  await settle();
  assert.deepEqual(calls.slice(2), ['09', '17 a']);
  queries.setNetwork('CELLULAR');
  await settle();
  assert.equal(calls.length, 4);

  queries.setNetwork('WIFI');
  await settle();
  assert.deepEqual(calls.slice(4), ['09', '17 a']);
  assert.deepEqual(
    signals.map((signal) => signal.aborted),
    [false, false, true, true, false, false],
  );
  assert.equal(shownBy(screen as never), 'refreshing');
  await reply('17 a', passesOf('새로 받은 것'));
  assert.equal(shownBy(screen as never), 'idle');
  assert.equal(nameOf(screen.getCurrentResult().data), '새로 받은 것');
});

test('실패 안내가 떠 있을 때 망이 바뀌거나 새로고침하면 갱신 표시로 바뀐다', async (t) => {
  const { client, queries, reply } = setUp(t);
  const centers = new QueryObserver(client, queries.centers(owner));
  const screen = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(centers.subscribe(() => {}));
  t.after(screen.subscribe(() => {}));
  // 09는 한 번도 읽지 못했고, 17은 받아 둔 내용이 있다.
  await reply('17 a', passesOf('전에 받은 것'));
  queries.setNetwork('CELLULAR');
  queries.readAgain();
  await settle();
  for (const again of [() => queries.setNetwork('WIFI'), queries.readAgain]) {
    await reply('09', timedOut);
    await reply('17 a', timedOut);
    assert.deepEqual([shownBy(centers as never), shownBy(screen as never)], ['failed', 'failed']);
    again();
    await settle();
    assert.deepEqual(
      [shownBy(centers as never), shownBy(screen as never)],
      ['refreshing', 'refreshing'],
    );
  }
});

for (const failure of [lost, timedOut]) {
  test(`${failure.reason}: 센터를 바꾸거나 로그아웃하면 남은 재시도와 다시 읽기를 버린다`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    const { client, queries, calls, signals, reply } = setUp(t);
    const screen = new QueryObserver(client, queries.passes(owner, 'a'));
    const leave = screen.subscribe(() => {});
    await reply('17 a', failure);

    screen.setOptions(queries.passes(owner, 'b'));
    queries.forgetCenter(owner, 'a');
    await reply('17 b', failure);
    await pass(t, 3_000);
    assert.deepEqual(calls, ['17 a', '17 b', '17 b']);

    client.clear();
    leave();
    assert.equal(signals[2].aborted, true);
    await pass(t, 60_000);
    queries.readAgain();
    await settle();
    assert.equal(calls.length, 3);
  });
}

test('조회를 버려도 토큰 갱신은 끝까지 하나만 보내고, 새 조회가 그 결과를 쓴다', async (t) => {
  const client = createQueryClient();
  t.after(() => client.clear());
  let renewals = 0;
  let renewed = (_result: ApiResult<Login>) => {};
  const tokens = createAuthTokens({
    store: { readLogin: async () => ({ ...owner, refreshToken: 'r1' }), writeLogin: async () => {} },
    refresh: () => {
      renewals += 1;
      return new Promise((resolve) => (renewed = resolve));
    },
    onGone: () => assert.fail('로그인이 끝났다'),
  });
  await tokens.load();
  const sent: string[] = [];
  const queries = createMemberQueries({
    client,
    call: tokens.call,
    allowRenewal: tokens.allowRenewal,
    api: {
      listMyCenters: async (token, signal) => {
        if (signal.aborted) return timedOut;
        sent.push(token);
        return { kind: 'success', data: { active: [] } as unknown as MyCenters };
      },
      listPasses: async () => assert.fail('부르지 않는 조회다'),
    },
  });
  const screen = new QueryObserver(client, queries.centers(owner));
  t.after(screen.subscribe(() => {}));
  await settle();
  queries.setNetwork('CELLULAR');
  queries.setNetwork('WIFI');
  queries.readAgain();
  await settle();
  assert.equal(renewals, 1);

  renewed({ kind: 'success', data: { accessToken: 't2', refreshToken: 'r2' } as Login });
  await settle();
  assert.equal(renewals, 1);
  assert.deepEqual(sent, ['t2']);
  assert.equal(shownBy(screen as never), 'idle');
});

test('토큰 갱신이 끊기면 같은 갱신 토큰을 저절로 다시 보내지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const client = createQueryClient();
  t.after(() => client.clear());
  let renewals = 0;
  const tokens = createAuthTokens({
    store: {
      readLogin: async () => ({ ...owner, refreshToken: 'r1' }),
      writeLogin: async () => {},
    },
    refresh: async () => {
      renewals += 1;
      return lost;
    },
    onGone: () => {},
  });
  await tokens.load();
  const unused = async () => assert.fail('접근 토큰 없이 조회를 보냈다');
  const queries = createMemberQueries({
    client,
    call: tokens.call,
    allowRenewal: tokens.allowRenewal,
    api: { listMyCenters: unused, listPasses: unused },
  });
  const screen = new QueryObserver(client, queries.centers(owner));
  t.after(screen.subscribe(() => {}));
  await settle();
  await pass(t, 60_000);
  assert.equal(renewals, 1);
  assert.equal(screen.getCurrentResult().isError, true);
});

test('다시 읽을 때는 화면에 붙어 있는 조회만 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const centers = new QueryObserver(client, queries.centers(owner));
  const hidden = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(centers.subscribe(() => {}));
  const leave = hidden.subscribe(() => {});
  await reply('09', { kind: 'success', data: { active: [] } });
  await reply('17 a', passesOf('A의 수강권'));
  leave();
  calls.length = 0;

  queries.readAgain();
  await settle();
  assert.deepEqual(calls, ['09']);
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

test('A5의 답을 잃으면 저절로 되풀이되는 다른 조회가 A5를 다시 보내지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const client = createQueryClient();
  t.after(() => client.clear());
  const success = <T>(data: T) => ({ kind: 'success', data }) as const;
  const invalid = {
    kind: 'rejected',
    status: 401,
    code: 'SESSION_INVALID',
    retryable: false,
  } as const;
  /** 서버는 갱신 토큰을 한 번만 받는다. 같은 것이 또 오면 로그인을 끝낸다. */
  let serverRefresh = 'r1';
  let loseNextRenewal = false;
  const renewals: string[] = [];
  let gone = false;
  const tokens = createAuthTokens({
    store: {
      readLogin: async () => ({ ...owner, refreshToken: 'r1' }),
      writeLogin: async () => {},
    },
    refresh: async (token) => {
      renewals.push(token);
      if (token !== serverRefresh) return invalid;
      if (loseNextRenewal) return lost;
      serverRefresh = `r${renewals.length + 1}`;
      return success({
        authUserId: owner.userId,
        sessionId: owner.sessionId,
        accessToken: `a${renewals.length}`,
        refreshToken: serverRefresh,
        expiresAt: 0,
      });
    },
    onGone: () => {
      gone = true;
    },
  });
  await tokens.load();
  let accepted = '';
  const queries = createMemberQueries({
    client,
    call: tokens.call,
    allowRenewal: tokens.allowRenewal,
    api: {
      // 09는 답이 오지 않아 3초마다 저절로 다시 읽힌다.
      listMyCenters: async (access) => (accepted && access !== accepted ? invalid : lost),
      // 17은 접근 토큰이 만료돼 A5를 부른다.
      listPasses: async (access) => (access === accepted ? success(passesOf('A').data) : invalid),
    },
  });
  const centers = new QueryObserver(client, queries.centers(owner));
  t.after(centers.subscribe(() => {}));
  await pass(t, 20_000);
  assert.deepEqual(renewals, ['r1']);

  accepted = 'a3';
  loseNextRenewal = true;
  const passes = new QueryObserver(client, queries.passes(owner, 'a'));
  t.after(passes.subscribe(() => {}));
  await pass(t, 60_000);
  assert.deepEqual(renewals, ['r1', 'r2'], '저절로 다시 보내면 안 된다');
  assert.equal(gone, false);

  // 사용자가 다시 읽거나 망이 바뀌면 다시 보낸다.
  loseNextRenewal = false;
  queries.readAgain();
  await pass(t, 1_000);
  assert.deepEqual(renewals, ['r1', 'r2', 'r2']);
  assert.equal(passes.getCurrentResult().isSuccess, true);
});

test('늦게 온 이전 검색어의 결과는 지금 검색 목록을 덮지 않는다', async (t) => {
  const { client, queries, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.search(owner, '한'));
  t.after(screen.subscribe(() => {}));

  screen.setOptions(queries.search(owner, '한강'));
  await reply('05 한강', { kind: 'success', data: [{ name: '한강' }] });
  await reply('05 한', { kind: 'success', data: [{ name: '한빛' }, { name: '한강' }] });

  assert.deepEqual(screen.getCurrentResult().data, [{ name: '한강' }]);
});

test('신청 상태가 바뀌면 09와 보고 있는 05를 다시 읽고, 하나라도 못 읽으면 알려 준다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const list: ApiResult<unknown> = { kind: 'success', data: [] };
  const mine: ApiResult<unknown> = { kind: 'success', data: { active: [], requests: [] } };
  const centers = new QueryObserver(client, queries.centers(owner));
  const search = new QueryObserver(client, queries.search(owner, ''));
  t.after(centers.subscribe(() => {}));
  t.after(search.subscribe(() => {}));
  await reply('09', mine);
  await reply('05 ', list);

  calls.length = 0;
  const first = queries.refreshCenters(owner);
  await settle();
  assert.deepEqual([...calls].sort(), ['05 ', '09']);
  await reply('09', mine);
  await reply('05 ', list);
  assert.equal(await first, true);

  const second = queries.refreshCenters(owner);
  await settle();
  await reply('09', mine);
  await reply('05 ', timedOut);
  assert.equal(await second, false);
});

test('연결을 끊은 센터는 09를 다시 읽지 못해도 목록과 보관한 내용에서 사라진다', async (t) => {
  const { client, queries, reply } = setUp(t);
  const centers = new QueryObserver(client, queries.centers(owner));
  t.after(centers.subscribe(() => {}));
  await reply('09', {
    kind: 'success',
    data: { active: [{ centerId: 'a' }, { centerId: 'b' }], requests: [] },
  });
  for (const centerId of ['a', 'b']) {
    void client.prefetchQuery(queries.passes(owner, centerId));
    await settle();
    await reply(`17 ${centerId}`, passesOf(centerId));
  }

  queries.dropCenter(owner, 'a');
  const refreshed = queries.refreshCenters(owner);
  await settle();
  await reply('09', timedOut);
  assert.equal(await refreshed, false);
  assert.deepEqual(centers.getCurrentResult().data?.active, [{ centerId: 'b' }]);
  assert.equal(client.getQueryData(queries.passes(owner, 'a').queryKey), undefined);
  assert.equal(nameOf(client.getQueryData(queries.passes(owner, 'b').queryKey)), 'b');
});

test('연결 끊기 미리보기(11)는 닫으면 버리고, 다시 열면 새로 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const open = () => new QueryObserver(client, queries.disconnectPreview(owner, 'a'));
  const close = open().subscribe(() => {});
  await reply('11 a', { kind: 'success', data: { cancelCount: 1 } });
  close();
  await settle();

  const again = open();
  t.after(again.subscribe(() => {}));
  assert.equal(again.getCurrentResult().data, undefined);
  assert.deepEqual(calls, ['11 a', '11 a']);
});

const classesOf = (title: string) => ({ kind: 'success', data: [{ title }] }) as const;

test('날짜를 빠르게 넘겨도 늦게 온 이전 날의 수업은 버리고 요청도 끊는다', async (t) => {
  const { client, queries, calls, signals, reply } = setUp(t);
  const screen = new QueryObserver(client, queries.classes(owner, 'a', '2027-01-13'));
  t.after(screen.subscribe(() => {}));
  screen.setOptions(queries.classes(owner, 'a', '2027-01-14'));
  await settle();
  assert.deepEqual(calls, ['13 a 2027-01-13', '13 a 2027-01-14']);
  assert.deepEqual(signals.map((signal) => signal.aborted), [true, false]);

  await reply('13 a 2027-01-14', classesOf('14일 수업'));
  await reply('13 a 2027-01-13', classesOf('13일 수업'));
  assert.deepEqual(screen.getCurrentResult().data, [{ title: '14일 수업' }]);
});

test('다시 읽을 때는 보고 있는 날짜와 달만 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const list = new QueryObserver(client, queries.classes(owner, 'a', '2027-01-13'));
  const calendar = new QueryObserver(client, queries.calendar(owner, 'a', '2027-01-01', '2027-02-01'));
  t.after(list.subscribe(() => {}));
  t.after(calendar.subscribe(() => {}));
  await reply('13 a 2027-01-13', classesOf('13일 수업'));
  await reply('15 a 2027-01-01 2027-02-01', { kind: 'success', data: [] });
  list.setOptions(queries.classes(owner, 'a', '2027-01-14'));
  calendar.setOptions(queries.calendar(owner, 'a', '2027-02-01', '2027-03-01'));
  await settle();
  await reply('13 a 2027-01-14', classesOf('14일 수업'));
  await reply('15 a 2027-02-01 2027-03-01', { kind: 'success', data: [] });

  calls.length = 0;
  queries.readAgain();
  await settle();
  assert.deepEqual(calls.sort(), ['13 a 2027-01-14', '15 a 2027-02-01 2027-03-01']);
});

test('센터를 떠나면 달력, 수업 목록, 상세, 본인 일정이 함께 지워진다', async (t) => {
  const { client, queries } = setUp(t);
  const keys = [
    queries.classes(owner, 'a', '2027-01-13').queryKey,
    queries.calendar(owner, 'a', '2027-01-01', '2027-02-01').queryKey,
    queries.classDetail(owner, 'a', 'l1').queryKey,
    queries.upcoming(owner, 'a').queryKey,
    queries.past(owner, 'a', '2027-01', '2027-01-10').queryKey,
  ];
  for (const key of keys) client.setQueryData(key as readonly unknown[], []);
  queries.forgetCenter(owner, 'a');
  assert.ok(keys.every((key) => client.getQueryData(key) === undefined));
});

test('볼 수 없게 된 수업을 열면 상세를 지우고 09를 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const mine = new QueryObserver(client, queries.centers(owner));
  t.after(mine.subscribe(() => {}));
  await reply('09', { kind: 'success', data: {} });
  const sheet = new QueryObserver(client, queries.classDetail(owner, 'a', 'l1'));
  t.after(sheet.subscribe(() => {}));
  await reply('14 l1', denied);
  assert.equal(sheet.getCurrentResult().data, ACCESS_LOST);
  assert.deepEqual(calls, ['09', '14 l1', '09']);
});

test('예약이 바뀌면 09, 13, 17을 다시 읽고 하나라도 못 읽으면 알린다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const lesson = { centerId: 'a', classId: 'l1' };
  const cards = [{ classId: 'l1', action: 'book' }, { classId: 'l2', action: 'book' }];
  const listOf = (data: unknown) => ({ kind: 'success', data: data as ClassList }) as const;
  const mine = { kind: 'success', data: { active: [], requests: [] } } as const;
  const key = queries.classes(owner, 'a', '2027-01-13');
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  t.after(new QueryObserver(client, key).subscribe(() => {}));
  // 상세 시트가 붙여 두었지만 읽지는 않는 17도 있다.
  const off = { ...queries.passes(owner, 'a'), enabled: false };
  t.after(new QueryObserver(client, off).subscribe(() => {}));
  await reply('09', mine);
  await reply('13 a 2027-01-13', listOf(cards));

  calls.length = 0;
  const first = queries.refreshClass(owner, lesson);
  await settle();
  assert.deepEqual([...calls].sort(), ['09', '13 a 2027-01-13', '17 a']);
  await reply('09', mine);
  await reply('13 a 2027-01-13', listOf(cards));
  await reply('17 a', passesOf('3회'));
  assert.equal(await first, true);
  assert.equal(nameOf(client.getQueryData(off.queryKey)), '3회');

  // 목록을 못 읽어도 예약한 수업에 예약하기가 남지 않는다.
  const second = queries.refreshClass(owner, lesson, 'confirmed');
  await settle();
  await reply('09', mine);
  await reply('13 a 2027-01-13', timedOut);
  await reply('17 a', passesOf('2회'));
  assert.equal(await second, false);
  assert.deepEqual(client.getQueryData(key.queryKey), [
    { classId: 'l1', action: 'confirmed' },
    { classId: 'l2', action: 'book' },
  ]);
});

const mineOn = (today: string) =>
  ({ kind: 'success', data: { active: [], requests: [], today } }) as const;
const upcomingItem = { bookingId: 'b1', period: 'upcoming' };
const pastItem = { bookingId: 'b0', period: 'past' };
const itemsOf = (...items: object[]) => ({ kind: 'success', data: items }) as const;

test('내 일정은 읽을 때마다 09를 먼저 읽고, 거기서 받은 오늘부터 예정된 것만 가져온다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  const mine = new QueryObserver(client, queries.upcoming(owner, 'a'));
  t.after(mine.subscribe(() => {}));
  await settle();
  assert.deepEqual(calls, ['09']);
  await reply('09', mineOn('2027-01-10'));
  assert.deepEqual(calls, ['09', '16 a 2027-01-10 9999-12-31']);
  await reply('16 a 2027-01-10 9999-12-31', itemsOf(pastItem, upcomingItem));
  assert.deepEqual(mine.getCurrentResult().data, [upcomingItem]);

  // 자정이 지나 앱에 돌아왔다. 기다리는 동안 전에 받은 일정은 그대로 보인다.
  calls.length = 0;
  queries.readAgain();
  await settle();
  assert.deepEqual(calls, ['09']);
  assert.deepEqual(mine.getCurrentResult().data, [upcomingItem]);
  await reply('09', mineOn('2027-01-11'));
  assert.deepEqual(calls, ['09', '16 a 2027-01-11 9999-12-31']);
});

test('09를 다시 읽어 기다리던 것이 끊겨도 내 일정은 새 답으로 이어 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', mineOn('2027-01-10'));
  const mine = new QueryObserver(client, queries.upcoming(owner, 'a'));
  t.after(mine.subscribe(() => {}));
  await settle();
  void client.invalidateQueries({ queryKey: queries.centers(owner).queryKey });
  await settle();
  await reply('09', mineOn('2027-01-11'));
  await reply('16 a 2027-01-11 9999-12-31', itemsOf(upcomingItem));
  assert.deepEqual(mine.getCurrentResult().data, [upcomingItem]);
  assert.equal(calls.filter((name) => name.startsWith('16')).length, 1);
});

test('오늘이 서버의 마지막 날이면 묻지 않고 예정이 없다고 본다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const mine = new QueryObserver(client, queries.upcoming(owner, 'a'));
  t.after(mine.subscribe(() => {}));
  await reply('09', mineOn('9999-12-31'));
  assert.deepEqual(mine.getCurrentResult().data, []);
  assert.deepEqual(calls, ['09']);
});

test('09를 읽지 못하면 내 일정도 실패하고, 09의 재시도를 되풀이하지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { client, queries, calls, reply } = setUp(t);
  const mine = new QueryObserver(client, queries.upcoming(owner, 'a'));
  t.after(mine.subscribe(() => {}));
  await settle();
  for (let i = 0; i < 6; i += 1) {
    await reply('09', lost);
    await pass(t, 1_000);
  }
  assert.ok(hasFailed(mine.getCurrentResult()));
  assert.equal(calls.length, 6);
  // 조용히 다시 읽어 저절로 돌아온다.
  await pass(t, 3_000);
  await reply('09', mineOn('2027-01-10'));
  await reply('16 a 2027-01-10 9999-12-31', itemsOf(upcomingItem));
  assert.deepEqual(mine.getCurrentResult().data, [upcomingItem]);
});

test('지난 수업은 한 달씩 읽고 이번 달은 오늘까지 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const past = new QueryObserver(client, queries.past(owner, 'a', '2027-01', '2027-01-10'));
  t.after(past.subscribe(() => {}));
  await reply('16 a 2027-01-01 2027-01-11', itemsOf(pastItem, upcomingItem));
  assert.deepEqual(past.getCurrentResult().data, [pastItem]);
  past.setOptions(queries.past(owner, 'a', '2026-12', '2027-01-10'));
  await settle();
  assert.equal(calls.at(-1), '16 a 2026-12-01 2027-01-01');
  assert.equal(past.getCurrentResult().data, undefined);
});

test('예약이 바뀌면 보고 있는 내 일정을 다시 읽고, 보고 있지 않으면 버린다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const mine = new QueryObserver(client, queries.upcoming(owner, 'a'));
  const leave = mine.subscribe(() => {});
  await reply('09', mineOn('2027-01-10'));
  await reply('16 a 2027-01-10 9999-12-31', itemsOf(upcomingItem));

  calls.length = 0;
  const refreshed = queries.refreshClass(owner, { centerId: 'a', classId: 'l1' });
  await settle();
  await reply('09', mineOn('2027-01-10'));
  await reply('17 a', passesOf('3회'));
  await reply('16 a 2027-01-10 9999-12-31', itemsOf());
  assert.equal(await refreshed, true);
  assert.deepEqual(mine.getCurrentResult().data, []);
  assert.equal(calls.filter((name) => name === '09').length, 1);

  leave();
  void queries.refreshClass(owner, { centerId: 'a', classId: 'l1' });
  assert.equal(client.getQueryData(queries.upcoming(owner, 'a').queryKey), undefined);
});

const stateChanged = {
  kind: 'rejected',
  status: 409,
  code: 'STATE_CHANGED',
  retryable: false,
} as const;
const lesson = { centerId: 'a', classId: 'l1' };
const centerThat = (canBrowseClasses: boolean) =>
  ({
    kind: 'success',
    data: { active: [{ centerId: 'a', canBrowseClasses }], requests: [], today: '2027-01-10' },
  }) as const;
const upcomingCall = '16 a 2027-01-10 9999-12-31';

test('내 예약이 없어져 14가 거절되면 실패가 아니라 더 할 것이 없는 수업으로 본다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', centerThat(true));
  const sheet = new QueryObserver(client, queries.classDetail(owner, 'a', 'l1'));
  t.after(sheet.subscribe(() => {}));
  await reply('14 l1', { kind: 'success', data: { mine: {} } });

  // 예약을 받던 센터였으면 09도 다시 읽는다.
  void sheet.refetch();
  await reply('14 l1', stateChanged);
  assert.equal(sheet.getCurrentResult().data, NOTHING_LEFT);
  assert.equal(sheet.getCurrentResult().isSuccess, true);
  assert.deepEqual(calls, ['09', '14 l1', '14 l1', '09']);
  await reply('09', centerThat(false));

  void sheet.refetch();
  await reply('14 l1', stateChanged);
  assert.deepEqual(calls.slice(4), ['14 l1']);

  // 다른 거절은 그대로 실패다.
  void sheet.refetch();
  await reply('14 l1', busy);
  assert.equal(sheet.getCurrentResult().isError, true);
});

test('닫힌 센터에서 취소하면 14를 다시 읽지 않고, 나머지를 읽었으면 읽었다고 알린다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.upcoming(owner, 'a')).subscribe(() => {}));
  await reply('09', centerThat(false));
  await reply(upcomingCall, itemsOf(upcomingItem));
  const sheet = new QueryObserver(client, queries.classDetail(owner, 'a', 'l1'));
  t.after(sheet.subscribe(() => {}));
  await reply('14 l1', { kind: 'success', data: { mine: {} } });

  calls.length = 0;
  const refreshed = queries.refreshClass(owner, lesson, 'cancelled');
  await settle();
  await reply('09', centerThat(false));
  await reply('17 a', passesOf('3회'));
  await reply(upcomingCall, itemsOf());
  assert.equal(await refreshed, true);
  assert.deepEqual([...calls].sort(), ['09', upcomingCall, '17 a']);
  assert.equal(sheet.getCurrentResult().data, NOTHING_LEFT);

});

test('취소하는 사이 센터가 닫혀 새로 읽기 시작한 내 일정은 읽지 못한 것으로 보지 않는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const day = '13 a 2027-01-13';
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  const leave = new QueryObserver(client, queries.classes(owner, 'a', '2027-01-13')).subscribe(() => {});
  await reply('09', centerThat(true));
  await reply(day, itemsOf());

  const refreshed = queries.refreshClass(owner, lesson, 'cancelled');
  await settle();
  await reply('09', centerThat(false));
  leave();
  // 닫힌 화면이 내 일정을 읽기 시작한다.
  t.after(new QueryObserver(client, queries.upcoming(owner, 'a')).subscribe(() => {}));
  await settle();
  assert.equal(calls.at(-1), '09');
  await reply('17 a', passesOf('3회'));
  assert.equal(await refreshed, true);
});

test('닫힌 센터에서 처리되지 않았으면 시트를 닫았어도 14를 읽어 까닭을 안다', async (t) => {
  const { client, queries, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', centerThat(false));

  const refreshed = queries.refreshClass(owner, lesson);
  await settle();
  await reply('09', centerThat(false));
  await reply('17 a', passesOf('3회'));
  await reply('14 l1', stateChanged);
  assert.equal(await refreshed, true);
  const { queryKey } = queries.classDetail(owner, 'a', 'l1');
  assert.equal(client.getQueryData(queryKey), NOTHING_LEFT);
});

test('예약을 받는 센터에서는 취소한 뒤에도 14를 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', centerThat(true));
  const sheet = new QueryObserver(client, queries.classDetail(owner, 'a', 'l1'));
  t.after(sheet.subscribe(() => {}));
  await reply('14 l1', { kind: 'success', data: { action: 'confirmed' } });

  calls.length = 0;
  const refreshed = queries.refreshClass(owner, lesson, 'cancelled');
  await settle();
  await reply('09', centerThat(true));
  await reply('17 a', passesOf('3회'));
  await reply('14 l1', { kind: 'success', data: { action: 'book' } });
  assert.equal(await refreshed, true);
  assert.deepEqual([...calls].sort(), ['09', '14 l1', '17 a']);
  assert.deepEqual(sheet.getCurrentResult().data, { action: 'book' });
});

test('보내는 사이 센터가 닫혔으면 13의 거절은 빼고, 화면이 사라져도 14를 마저 읽는다', async (t) => {
  const { client, queries, reply } = setUp(t);
  const day = '13 a 2027-01-13';
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  const list = new QueryObserver(client, queries.classes(owner, 'a', '2027-01-13'));
  t.after(list.subscribe(() => {}));
  await reply('09', centerThat(true));
  await reply(day, itemsOf());
  const detail = queries.classDetail(owner, 'a', 'l1');
  const close = new QueryObserver(client, detail).subscribe(() => {});
  await reply('14 l1', { kind: 'success', data: { action: 'book' } });

  const refreshed = queries.refreshClass(owner, lesson);
  await settle();
  await reply(day, stateChanged);
  await reply('17 a', passesOf('3회'));
  await reply('09', centerThat(false));
  close();
  await settle();
  await reply('14 l1', stateChanged);
  assert.equal(await refreshed, true);
  assert.equal(client.getQueryData(detail.queryKey), NOTHING_LEFT);
});

test('실패한 자리만 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const profile = new QueryObserver(client, queries.profile(owner));
  t.after(profile.subscribe(() => {}));
  t.after(new QueryObserver(client, queries.passes(owner, 'a')).subscribe(() => {}));
  await reply('X2', busy);
  await reply('17 a', busy);
  calls.length = 0;
  queries.readPart(queries.profile(owner).queryKey);
  await settle();
  assert.deepEqual(calls, ['X2']);
  assert.ok(!hasFailed(profile.getCurrentResult()));
});

test('프로필을 저장하면 X2를 다시 읽고, 읽었는지 알려 준다', async (t) => {
  const { client, queries, reply } = setUp(t);
  assert.equal(await queries.refreshProfile(owner), true);
  t.after(new QueryObserver(client, queries.profile(owner)).subscribe(() => {}));
  await reply('X2', { kind: 'success', data: { name: '하늘' } });
  for (const [answer, expected] of [
    [{ kind: 'success', data: { name: '바다' } }, true],
    [busy, false],
  ] as const) {
    const refreshed = queries.refreshProfile(owner);
    await settle();
    await reply('X2', answer);
    assert.equal(await refreshed, expected);
  }
});

test('번호를 확인할 때는 읽던 X2를 버리고 새로 읽어 함께 보인다', async (t) => {
  const { client, queries, calls, signals, reply } = setUp(t);
  const profile = new QueryObserver(client, queries.profile(owner));
  t.after(profile.subscribe(() => {}));
  await settle();
  assert.deepEqual(calls, ['X2']);
  const fresh = queries.readProfile(owner);
  await settle();
  assert.deepEqual(calls, ['X2', 'X2']);
  // 앞의 것은 번호를 바꾸기 전에 보낸 조회다.
  assert.ok(signals[0].aborted);
  await reply('X2', { kind: 'success', data: { phone: '새것' } });
  assert.equal((await fresh)?.phone, '새것');
  assert.equal(profile.getCurrentResult().data?.phone, '새것');

  const failed = queries.readProfile(owner);
  await settle();
  await reply('X2', busy);
  assert.equal(await failed, null);
  assert.ok(hasFailed(profile.getCurrentResult()));
});

const adjusted = (delta: number) => ({ kind: 'success', data: [{ delta }] }) as const;

test('예약이나 홀딩이 바뀌면 열어 둔 수강권 상세의 사용 내역도 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const history = queries.passHistory(owner, 'a', 'p1');
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  t.after(new QueryObserver(client, queries.passes(owner, 'a')).subscribe(() => {}));
  t.after(new QueryObserver(client, history).subscribe(() => {}));
  await reply('09', mineOn('2027-01-13'));
  await reply('17 a', passesOf('4회'));
  await reply('18 p1', adjusted(-1));

  calls.length = 0;
  const hold = queries.refreshHold(owner, 'a');
  await settle();
  assert.deepEqual([...calls].sort(), ['09', '17 a', '18 p1']);
  await reply('09', mineOn('2027-01-13'));
  await reply('17 a', passesOf('4회'));
  await reply('18 p1', timedOut);
  assert.equal(await hold, false);

  const booking = queries.refreshClass(owner, { centerId: 'a', classId: 'l1' });
  await settle();
  await reply('09', mineOn('2027-01-13'));
  await reply('17 a', passesOf('5회'));
  await reply('18 p1', adjusted(1));
  assert.equal(await booking, true);
  assert.deepEqual(client.getQueryData(history.queryKey), [{ delta: 1 }]);
});

test('홀딩이 바뀌면 보고 있지 않은 내용은 버리고 17은 늘 새로 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const day = queries.classes(owner, 'a', '2027-01-13');
  client.setQueryData(day.queryKey, []);
  const first = client.fetchQuery(queries.passes(owner, 'a'));
  await reply('17 a', passesOf('5회'));
  await first;
  calls.length = 0;
  const done = queries.refreshHold(owner, 'a');
  await settle();
  assert.deepEqual(calls, ['17 a']);
  await reply('17 a', passesOf('4회'));
  assert.equal(await done, true);
  assert.equal(client.getQueryData(day.queryKey), undefined);
});

test('회수된 수강권의 사용 내역은 지우고 09를 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const history = queries.passHistory(owner, 'a', 'p1');
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  t.after(new QueryObserver(client, history).subscribe(() => {}));
  await reply('09', mineOn('2027-01-13'));
  calls.length = 0;
  await reply('18 p1', denied);
  assert.equal(client.getQueryData(history.queryKey), ACCESS_LOST);
  assert.deepEqual(calls, ['09']);
});

test('홀딩과 겹치는 수업은 14로 확인해 같은 수강권의 것만 준다', async (t) => {
  const { client, queries, reply } = setUp(t);
  const range = { passId: 'p1', fromDate: '2027-01-18', untilDate: '2027-01-23' };
  const query = queries.holdConflicts(owner, 'a', range);
  const observer = new QueryObserver(client, query);
  t.after(observer.subscribe(() => {}));
  const lesson = (classId: string) => ({ classId, title: '요가', startsAt: 's', status: 'confirmed' });
  await reply('16 a 2027-01-18 2027-01-23', itemsOf(...['l1', 'l2', 'l3', 'l4'].map(lesson)));
  const mine = (selectedPassId: string, canCancelBooking = true) =>
    ({ kind: 'success', data: { mine: {}, selectedPassId, canCancelBooking, canCancelWait: false } }) as const;
  await reply('14 l1', mine('p1'));
  await reply('14 l2', mine('p2'));
  await reply('14 l3', { ...denied, status: 409, code: 'STATE_CHANGED' });
  await reply('14 l4', mine('p1', false));
  const found = observer.getCurrentResult().data as { classId: string; canCancel: boolean }[];
  assert.deepEqual(
    found.map(({ classId, canCancel }) => [classId, canCancel]),
    [
      ['l1', true],
      ['l4', false],
    ],
  );
});

const rejectedWith = (code: string) =>
  ({ kind: 'rejected', status: 409, code, retryable: false }) as const;
const noticeOf = (title: string) => ({ kind: 'success', data: { title, body: title } }) as const;
const member = { kind: 'success', data: { registered: true } } as const;
const centersOf = (...ids: string[]) =>
  ({ kind: 'success', data: { active: ids.map((centerId) => ({ centerId })) } }) as const;

/** 공지 하나를 읽어 보고 있는 상세 */
async function openNotice(t: TestContext) {
  const app = setUp(t);
  const screen = new QueryObserver(app.client, app.queries.notice(owner, 'a', 'g1'));
  t.after(screen.subscribe(() => {}));
  await app.reply('27 a g1', noticeOf('휴무'));
  app.calls.length = 0;
  return { ...app, screen, shown: () => screen.getCurrentResult().data };
}

test('공지를 볼 수 없다는 답이 오면 바로 가리고, 02와 09를 한 번씩 확인해 까닭을 정한다', async (t) => {
  for (const [active, expected] of [
    [['a', 'b'], NOTICE_DENIED],
    [['b'], ACCESS_LOST],
  ] as const) {
    const { queries, calls, reply, shown } = await openNotice(t);
    queries.readAgain();
    await reply('27 a g1', denied);
    assert.equal(shown(), NOTICE_CHECKING);
    await reply('02', member);
    await reply('09', centersOf(...active));
    assert.equal(shown(), expected);
    assert.deepEqual(calls, ['27 a g1', '02', '09']);
  }
});

test('볼 수 없는 까닭을 확인하지 못하면 가린 채 실패를 보이고, 다시 읽으면 처음부터 확인한다', async (t) => {
  const { queries, calls, reply, screen, shown } = await openNotice(t);
  queries.readAgain();
  await reply('27 a g1', denied);
  await reply('02', busy);
  assert.equal(shown(), NOTICE_CHECKING);
  assert.ok(hasFailed(screen.getCurrentResult()));

  queries.readAgain();
  assert.ok(!hasFailed(screen.getCurrentResult()));
  await reply('27 a g1', noticeOf('휴무'));
  assert.deepEqual(shown(), noticeOf('휴무').data);
  assert.deepEqual(calls, ['27 a g1', '02', '27 a g1']);
});

test('이미 볼 수 없다고 알린 공지는 다시 읽는 동안에도 안내가 깜빡이지 않는다', async (t) => {
  const { queries, reply, shown } = await openNotice(t);
  for (let round = 0; round < 2; round += 1) {
    queries.readAgain();
    await reply('27 a g1', denied);
    assert.equal(shown(), round === 0 ? NOTICE_CHECKING : NOTICE_DENIED);
    await reply('02', member);
    await reply('09', centersOf('a'));
    assert.equal(shown(), NOTICE_DENIED);
  }
});

test('지워진 공지는 02와 09를 확인하지 않는다', async (t) => {
  const { queries, calls, reply, shown } = await openNotice(t);
  queries.readAgain();
  await reply('27 a g1', rejectedWith('ANNOUNCEMENT_DELETED'));
  assert.equal(shown(), NOTICE_DELETED);
  assert.deepEqual(calls, ['27 a g1']);
});

test('센터가 공지를 닫았으면 목록과 상세의 내용을 지우고 09를 다시 읽는다', async (t) => {
  const { client, queries, calls, reply, shown } = await openNotice(t);
  const list = new QueryObserver(client, queries.notices(owner, 'a'));
  t.after(list.subscribe(() => {}));
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('26 a', { kind: 'success', data: [{ title: '휴무' }] });
  await reply('09', centersOf('a'));

  queries.readAgain();
  await reply('09', centersOf('a'));
  calls.length = 0;
  await reply('26 a', rejectedWith('STATE_CHANGED'));
  await reply('27 a g1', rejectedWith('STATE_CHANGED'));
  assert.equal(list.getCurrentResult().data, NOTICES_CLOSED);
  assert.equal(shown(), NOTICES_CLOSED);
  assert.ok(calls.length > 0 && calls.every((name) => name === '09'));
});

test('공지는 센터를 떠나면 지우고, 예약이나 홀딩이 바뀔 때는 그대로 둔다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const notices = queries.notices(owner, 'a');
  const stop = new QueryObserver(client, notices).subscribe(() => {});
  await reply('26 a', { kind: 'success', data: [] });
  stop();
  calls.length = 0;

  void queries.refreshHold(owner, 'a');
  void queries.refreshClass(owner, { centerId: 'a', classId: 'k1' });
  await settle();
  assert.deepEqual(client.getQueryData(notices.queryKey), []);
  assert.ok(!calls.includes('26 a'));

  queries.forgetCenter(owner, 'a');
  assert.equal(client.getQueryData(notices.queryKey), undefined);
});

test('알림 내역은 센터마다 따로 두고, 떠난 센터의 것은 지우며, 센터를 잃으면 가리고 09를 다시 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  const own = queries.inbox(owner, 'a');
  const none = queries.inbox(owner, null);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', centersOf('a'));
  const screen = new QueryObserver(client, own);
  t.after(screen.subscribe(() => {}));
  await reply('28 a', { kind: 'success', data: [{ title: '새 공지' }] });
  client.setQueryData(none.queryKey, []);
  calls.length = 0;

  queries.readAgain();
  await reply('28 a', denied);
  assert.equal(screen.getCurrentResult().data, ACCESS_LOST);
  assert.equal(calls.at(-1), '09');

  queries.forgetCenter(owner, 'a');
  assert.equal(client.getQueryData(own.queryKey), undefined);
  assert.deepEqual(client.getQueryData(none.queryKey), []);
});

test('읽음으로 바꾸면 보고 있는 28과 09만 다시 읽고, 닫은 뒤에는 09만 읽는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', centersOf('a'));
  const close = new QueryObserver(client, queries.inbox(owner, 'a')).subscribe(() => {});
  await reply('28 a', { kind: 'success', data: [] });
  calls.length = 0;

  const first = queries.refreshInbox(owner);
  await reply('28 a', { kind: 'success', data: [] });
  await reply('09', centersOf('a'));
  await first;
  assert.deepEqual([...calls].sort(), ['09', '28 a']);

  close();
  calls.length = 0;
  void queries.refreshInbox(owner);
  await settle();
  assert.deepEqual(calls, ['09']);
});

test('승인 알림을 열 때는 읽던 09를 버리고 새로 읽으며, 읽지 못하면 null이다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', centersOf('a'));
  queries.readAgain();
  calls.length = 0;

  const fresh = queries.confirmCenters(owner);
  await settle();
  assert.deepEqual(calls, ['09']);
  await reply('09', centersOf('a', 'b'));
  assert.equal((await fresh)?.active.length, 2);

  const failed = queries.confirmCenters(owner);
  await settle();
  await reply('09', busy);
  assert.equal(await failed, null);
});

test('알림 내역을 열면 28과 09를 한 번씩 읽고, 09를 이미 읽는 중이면 또 보내지 않는다', async (t) => {
  const { client, queries, calls, reply } = setUp(t);
  t.after(new QueryObserver(client, queries.centers(owner)).subscribe(() => {}));
  await reply('09', centersOf('a'));
  calls.length = 0;

  t.after(new QueryObserver(client, queries.inbox(owner, 'a')).subscribe(() => {}));
  void queries.recheckCenters(owner);
  void queries.recheckCenters(owner);
  await settle();
  assert.deepEqual([...calls].sort(), ['09', '28 a']);
});
