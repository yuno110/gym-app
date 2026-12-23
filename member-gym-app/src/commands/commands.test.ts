import assert from 'node:assert/strict';
import test from 'node:test';

import type { MemberResult } from '../api/auth-tokens.ts';
import type { ApiResult } from '../api/result.ts';
import { createCommands, type Action, type Command, type SavedCommand } from './commands.ts';

const owner = { userId: 'u1', sessionId: 's1' };
const join: Action = { operation: 'request_join', centerId: 'c1', input: { termId: 't1' } };
const cancel: Action = { operation: 'cancel_join', centerId: 'c1', input: { joinRequestId: 'j1' } };
const reorder: Action = { operation: 'reorder_centers', input: { centerIds: ['c2', 'c1'] } };
const profile: Action = {
  operation: 'update_profile',
  input: { name: '하늘', birthDate: '2000-05-06', gender: 'female' },
};
const disconnect: Action = { operation: 'disconnect_center', centerId: 'c1', input: {} };

const ok = { kind: 'success', data: {} } as const;
const done = { kind: 'success', data: { state: 'DONE', result: {} } } as const;
const unknown = { kind: 'success', data: { state: 'UNKNOWN' } } as const;
const lost = { kind: 'no-response', reason: 'timeout' } as const;
const rejected = (status: number, code: string) =>
  ({ kind: 'rejected', status, code, retryable: false }) as const;
const busy = rejected(503, 'TEMPORARILY_UNAVAILABLE');

type Reply = ApiResult<never> | ApiResult<unknown> | 'hang';

/** 답을 차례로 내주는 가짜 서버. 기다리는 시간은 곧바로 지나간다. */
function setUp(
  t: test.TestContext,
  replies: { send?: Reply[]; find?: Reply[]; recheck?: Reply[] },
  disk: { saved: SavedCommand[] | null } = { saved: null },
  now = 0,
) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now });
  const calls: { name: string; command: Command; saved: number }[] = [];
  const state = { active: true, refreshed: true, loggedOut: false, keys: 0, done: false };
  const answer = (name: 'send' | 'find' | 'recheck') => async (_: string, command: Command) => {
    calls.push({ name, command, saved: disk.saved?.length ?? 0 });
    const reply = replies[name]?.shift();
    if (reply === undefined) throw new Error(`${name}을 예상보다 많이 불렀다`);
    if (reply === 'hang') return await new Promise<never>(() => {});
    return reply as ApiResult<never>;
  };
  const commands = createCommands({
    store: {
      read: async () => disk.saved,
      write: async (value) => void (disk.saved = value),
    },
    async call<T>(request: (token: string) => Promise<ApiResult<T>>): Promise<MemberResult<T>> {
      if (state.loggedOut) return { kind: 'dropped' };
      return await request('token');
    },
    api: { send: answer('send'), findResult: answer('find'), checkResend: answer('recheck') },
    refresh: async (_owner, _command, done) => {
      state.done = done;
      return state.refreshed;
    },
    isActive: () => state.active,
    newRequestId: () => `r${(state.keys += 1)}`,
  });
  const settle = async () => {
    for (let i = 0; i < 50; i += 1) await Promise.resolve();
  };
  return {
    commands,
    state,
    disk,
    calls,
    names: () => calls.map(({ name }) => name).join(' '),
    phase: () => commands.getPending()[0]?.phase,
    settle,
    async pass(ms: number) {
      t.mock.timers.tick(ms);
      await settle();
    },
  };
}

test('보내기 전에 저장하고, 성공하면 지운다', async (t) => {
  const { commands, calls, disk } = setUp(t, { send: [ok] });
  const outcome = await commands.run(owner, join);
  assert.deepEqual(outcome, { kind: 'done', refreshed: true });
  assert.equal(calls[0].saved, 1);
  assert.deepEqual(calls[0].command, { ...join, requestId: 'r1' });
  assert.equal(disk.saved, null);
  assert.deepEqual(commands.getPending(), []);
});

test('결과를 모르는 동안 같은 센터에는 다시 보내지 않고 다른 센터에는 보낸다', async (t) => {
  const { commands, calls, settle } = setUp(t, { send: ['hang', ok] });
  void commands.run(owner, join);
  assert.deepEqual(await commands.run(owner, join), { kind: 'dropped' });
  assert.deepEqual(await commands.run(owner, cancel), { kind: 'dropped' });
  assert.equal((await commands.run(owner, { ...join, centerId: 'c2' })).kind, 'done');
  await settle();
  assert.equal(calls.length, 2);
});

test('순서와 프로필 저장은 다른 변경과 함께 보낼 수 있고, 같은 저장은 하나만 보낸다', async (t) => {
  const { commands, calls, settle } = setUp(t, { send: ['hang', 'hang', 'hang'] });
  void commands.run(owner, disconnect);
  void commands.run(owner, reorder);
  assert.deepEqual(await commands.run(owner, reorder), { kind: 'dropped' });
  void commands.run(owner, profile);
  assert.deepEqual(await commands.run(owner, profile), { kind: 'dropped' });
  await settle();
  assert.deepEqual(
    calls.map(({ command }) => command.operation),
    ['disconnect_center', 'reorder_centers', 'update_profile'],
  );
});

test('예약과 대기는 수업마다 하나씩 보내고, 다른 수업과 센터의 변경은 막지 않는다', async (t) => {
  const { commands, names, settle } = setUp(t, { send: ['hang', 'hang', 'hang', 'hang'] });
  const book = (classId: string): Action => ({
    operation: 'book_class',
    input: { classId, passId: 'p1' },
  });
  const cancelWait: Action = { operation: 'cancel_wait', input: { bookingId: 'b1' } };
  const lesson = (classId: string) => ({
    lesson: { centerId: 'c1', classId, warned: false },
  });
  void commands.run(owner, book('l1'), lesson('l1'));
  assert.deepEqual(await commands.run(owner, book('l1'), lesson('l1')), { kind: 'dropped' });
  assert.deepEqual(await commands.run(owner, cancelWait, lesson('l1')), { kind: 'dropped' });
  void commands.run(owner, book('l2'), lesson('l2'));
  void commands.run(owner, join);
  void commands.run(owner, reorder);
  await settle();
  assert.equal(names(), 'send send send send');
});

test('예약의 수업은 앱을 다시 켜도 알지만 서버에는 보내지 않는다', async (t) => {
  const lesson = { centerId: 'c1', classId: 'l1', warned: true };
  const book: Action = { operation: 'book_class', input: { classId: 'l1', passId: 'p1' } };
  const before = setUp(t, { send: ['hang'] });
  void before.commands.run(owner, book, { lesson });
  await before.settle();
  assert.deepEqual(before.calls[0].command, { ...book, requestId: 'r1' });

  t.mock.timers.reset();
  const { commands, calls, settle } = setUp(t, { find: [lost] }, before.disk);
  void commands.resume(owner);
  await settle();
  assert.deepEqual(calls[0].command, { ...book, requestId: 'r1' });
  assert.deepEqual(commands.getPending(), [
    { command: calls[0].command, phase: 'waiting', unsure: true, lesson, hold: undefined },
  ]);
});

test('보내기 전 확인이 오래 걸렸으면 누른 시각부터 10분을 센다', async (t) => {
  const { commands } = setUp(t, { send: [lost], find: [unknown] }, undefined, 20 * 60_000);
  const outcome = await commands.run(owner, join, { pressedAt: 9 * 60_000 });
  assert.equal(outcome.kind, 'expired');
});

test('처리됐을 때만 다시 읽기에 done을 알린다', async (t) => {
  const { commands, state } = setUp(t, {
    send: [ok, rejected(403, 'ACCESS_DENIED')],
    find: [unknown],
  });
  await commands.run(owner, disconnect);
  assert.equal(state.done, true);
  await commands.run(owner, disconnect);
  assert.equal(state.done, false);
});

test('일시 오류만 같은 키로 두 번 더 보내고, 그래도 안 되면 거절로 끝낸다', async (t) => {
  const { commands, calls, names, settle, pass, disk } = setUp(t, { send: [busy, busy, busy] });
  const running = commands.run(owner, join);
  await settle();
  assert.equal(names(), 'send');
  await pass(1_000);
  await pass(1_000);
  const outcome = await running;
  assert.deepEqual(outcome, {
    kind: 'rejected',
    code: 'TEMPORARILY_UNAVAILABLE',
    refreshed: true,
  });
  assert.deepEqual([...new Set(calls.map(({ command }) => command.requestId))], ['r1']);
  assert.equal(calls.length, 3);
  assert.equal(disk.saved, null);
});

test('분명한 거절은 다시 보내지도 확인하지도 않는다', async (t) => {
  const { commands, names } = setUp(t, { send: [rejected(409, 'STATE_CHANGED')] });
  const outcome = await commands.run(owner, cancel);
  assert.equal(outcome.kind === 'rejected' && outcome.code, 'STATE_CHANGED');
  assert.equal(names(), 'send');
});

test('답을 잃으면 X8로 먼저 묻고, 처리됐으면 다시 보내지 않는다', async (t) => {
  const { commands, names, calls } = setUp(t, { send: [lost], find: [done] });
  assert.equal((await commands.run(owner, join)).kind, 'done');
  assert.equal(names(), 'send find');
  assert.deepEqual(calls[1].command, calls[0].command);
});

for (const [name, reply] of [
  ['서버 내부 오류', rejected(500, 'INTERNAL_ERROR')],
  ['봉투가 아닌 응답', { kind: 'unexpected-response', status: 502 }],
  ['키 충돌', rejected(409, 'REQUEST_CONFLICT')],
] as const) {
  test(`${name}는 실패로 단정하지 않고 X8로 묻는다`, async (t) => {
    const { commands, names } = setUp(t, { send: [reply], find: [done] });
    assert.equal((await commands.run(owner, join)).kind, 'done');
    assert.equal(names(), 'send find');
  });
}

test('X8의 답도 잃으면 X8만 되풀이한다', async (t) => {
  const { commands, names, settle, pass, phase, disk } = setUp(t, {
    send: [lost],
    find: [lost, lost, done],
  });
  const running = commands.run(owner, join);
  await settle();
  assert.equal(phase(), 'waiting');
  assert.equal(disk.saved?.length, 1);
  await pass(3_000);
  await pass(3_000);
  assert.equal((await running).kind, 'done');
  assert.equal(names(), 'send find find find');
});

test('기록이 없다고 하면 지금도 할 수 있는지 확인한 뒤 같은 키로 다시 보낸다', async (t) => {
  const { commands, names, calls } = setUp(t, {
    send: [lost, ok],
    find: [unknown],
    recheck: [ok],
  });
  assert.equal((await commands.run(owner, join)).kind, 'done');
  assert.equal(names(), 'send find recheck send');
  assert.deepEqual(calls[3].command, calls[0].command);
});

test('기록이 없고 새 등록도 받지 않으면 다시 보내지 않는다', async (t) => {
  const { commands, names } = setUp(t, {
    send: [lost],
    find: [unknown],
    recheck: [rejected(409, 'STATE_CHANGED')],
  });
  const outcome = await commands.run(owner, join);
  assert.equal(outcome.kind === 'rejected' && outcome.code, 'STATE_CHANGED');
  assert.equal(names(), 'send find recheck');
});

test('다시 보낸 것도 답이 없으면 모르는 상태로 두고 X8부터 다시 한다', async (t) => {
  const { commands, names, settle, pass, phase } = setUp(t, {
    send: [lost, lost],
    find: [unknown, done],
    recheck: [ok],
  });
  const running = commands.run(owner, join);
  await settle();
  assert.equal(phase(), 'unknown');
  await pass(10_000);
  assert.equal((await running).kind, 'done');
  assert.equal(names(), 'send find recheck send find');
});

test('처음 답을 잃은 뒤의 일시 오류는 처리되지 않았다는 뜻이 아니다', async (t) => {
  const { commands, settle, pass, phase } = setUp(t, {
    send: [lost, busy, busy, busy],
    find: [unknown],
    recheck: [ok],
  });
  void commands.run(owner, join);
  await settle();
  await pass(1_000);
  await pass(1_000);
  assert.equal(phase(), 'unknown');
});

test('X8이 접근을 거절하면 확인과 재전송을 멈춘다', async (t) => {
  const { commands, names, disk } = setUp(t, {
    send: [lost],
    find: [rejected(403, 'ACCESS_DENIED')],
  });
  assert.equal((await commands.run(owner, join)).kind, 'denied');
  assert.equal(names(), 'send find');
  assert.equal(disk.saved, null);
});

test('12가 이미 끊긴 센터라고 하면 X8로 내가 끊은 것인지 확인한다', async (t) => {
  const { commands, names, state } = setUp(t, {
    send: [rejected(403, 'ACCESS_DENIED')],
    find: [lost, done],
  });
  const running = commands.run(owner, disconnect);
  await Promise.resolve();
  t.mock.timers.tick(0);
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
  t.mock.timers.tick(3_000);
  assert.equal((await running).kind, 'done');
  assert.equal(state.done, true);
  assert.equal(names(), 'send find find');
});

for (const [name, reply] of [
  ['기록이 없으면', unknown],
  ['X8도 접근을 거절하면', rejected(403, 'ACCESS_DENIED')],
] as const) {
  test(`12가 이미 끊긴 센터라고 하고 ${name} 다시 보내지 않고 거절로 끝낸다`, async (t) => {
    const { commands, names, state } = setUp(t, {
      send: [rejected(403, 'ACCESS_DENIED')],
      find: [reply],
    });
    assert.equal((await commands.run(owner, disconnect)).kind, 'denied');
    assert.equal(state.done, false);
    assert.equal(names(), 'send find');
  });
}

test('12가 아닌 변경의 접근 거절은 X8로 묻지 않고 거절로 끝낸다', async (t) => {
  const { commands, names } = setUp(t, { send: [rejected(403, 'ACCESS_DENIED')] });
  const outcome = await commands.run(owner, cancel);
  assert.deepEqual(outcome, { kind: 'rejected', code: 'ACCESS_DENIED', refreshed: true });
  assert.equal(names(), 'send');
});

test('끊겨 있거나 앱이 뒤에 있으면 저절로 확인하지 않고, 돌아오면 바로 한다', async (t) => {
  const { commands, names, state, settle, pass } = setUp(t, { send: [lost], find: [lost, done] });
  const running = commands.run(owner, join);
  await settle();
  state.active = false;
  await pass(60_000);
  assert.equal(names(), 'send find');
  state.active = true;
  commands.wakeUp();
  assert.equal((await running).kind, 'done');
});

test('확인하는 중에 “결과 확인”을 눌러도 겹쳐 보내지 않는다', async (t) => {
  const { commands, names, settle, phase } = setUp(t, { send: [lost], find: ['hang'] });
  void commands.run(owner, join);
  await settle();
  assert.equal(phase(), 'checking');
  commands.wakeUp();
  await settle();
  assert.equal(names(), 'send find');
});

test('앱이 꺼졌다 켜지면 보내지 않고 X8부터 이어서 확인한다', async (t) => {
  const command = { ...join, requestId: 'r0' } as Command;
  const disk = { saved: [{ ...owner, command }] };
  const { commands, names, calls, settle } = setUp(t, { find: [done] }, disk);
  await commands.resume(owner);
  await settle();
  assert.equal(names(), 'find');
  assert.deepEqual(calls[0].command, command);
  assert.equal(disk.saved, null);
});

test('다른 로그인에서 보낸 것은 확인하지 않고 지운다', async (t) => {
  const command = { ...join, requestId: 'r0' } as Command;
  const disk = { saved: [{ userId: 'u1', sessionId: 'old', command }] };
  const { commands, calls, settle } = setUp(t, {}, disk);
  await commands.resume(owner);
  await settle();
  assert.equal(calls.length, 0);
  assert.equal(disk.saved, null);
});

test('로그인이 끝나면 더 보내지 않고 저장한 것도 지운다', async (t) => {
  const { commands, names, state, settle, pass, disk } = setUp(t, { send: [lost], find: [lost] });
  const running = commands.run(owner, join);
  await settle();
  state.loggedOut = true;
  await commands.forget();
  await pass(60_000);
  assert.deepEqual(await running, { kind: 'dropped' });
  assert.equal(names(), 'send find');
  assert.equal(disk.saved, null);
});

test('완료한 뒤 최신 내용을 읽지 못해도 완료로 알린다', async (t) => {
  const { commands, state } = setUp(t, { send: [ok] });
  state.refreshed = false;
  assert.deepEqual(await commands.run(owner, join), { kind: 'done', refreshed: false });
});

const MINUTE = 60_000;
const savedAt = (pressedAt?: number) => ({
  saved: [{ ...owner, command: { ...join, requestId: 'r0' } as Command, pressedAt }],
});

for (const [name, action] of [
  ['04', profile],
  ['06', join],
  ['07', cancel],
  ['08', { ...cancel, operation: 'delete_rejected_join' } as Action],
  ['10', reorder],
  ['12', disconnect],
] as const) {
  test(`${name}: 켜 둔 채 10분이 지나면 다시 보내지 않고 기록을 지우며, 다시 누를 수 있다`, async (t) => {
    const { commands, names, calls, settle, pass, disk } = setUp(t, {
      send: [lost, ok],
      find: [lost, unknown],
    });
    const running = commands.run(owner, action);
    await settle();
    await pass(10 * MINUTE);
    assert.deepEqual(await running, { kind: 'expired', refreshed: true });
    assert.equal(names(), 'send find find');
    assert.equal(disk.saved, null);
    assert.deepEqual(commands.getPending(), []);

    assert.equal((await commands.run(owner, action)).kind, 'done');
    assert.equal(calls.at(-1)?.command.requestId, 'r2');
  });

  test(`${name}: 10분 직전이면 다시 보낸다`, async (t) => {
    const { commands, names, settle, pass } = setUp(t, {
      send: [lost, ok],
      find: [lost, unknown],
      recheck: [ok],
    });
    const running = commands.run(owner, action);
    await settle();
    await pass(10 * MINUTE - 1);
    assert.equal((await running).kind, 'done');
    assert.equal(names(), 'send find find recheck send');
  });
}

test('재시작한 뒤에도 누른 시각부터 10분을 잰다', async (t) => {
  const run = async (pressedAt: number | undefined, find: Reply) => {
    t.mock.timers.reset();
    const disk = savedAt(pressedAt);
    const { commands, names, settle } = setUp(
      t,
      { find: [find], recheck: [ok], send: [ok] },
      disk,
      100 * MINUTE,
    );
    await commands.resume(owner);
    await settle();
    assert.equal(disk.saved, null);
    assert.deepEqual(commands.getPending(), []);
    return names();
  };
  assert.equal(await run(90 * MINUTE + 1, unknown), 'find recheck send');
  assert.equal(await run(90 * MINUTE, unknown), 'find');
  assert.equal(await run(100 * MINUTE + 1, unknown), 'find', '폰 시계가 뒤로 감');
  assert.equal(await run(undefined, unknown), 'find', '누른 시각이 없는 옛 기록');
  assert.equal(await run(0, done), 'find', '오래돼도 처리됐으면 완료');
});

test('오래 뒤에 알게 돼도 처리됐으면 완료다', async (t) => {
  const { commands, settle, pass } = setUp(t, { send: [lost], find: [lost, done] });
  const running = commands.run(owner, join);
  await settle();
  await pass(60 * MINUTE);
  assert.deepEqual(await running, { kind: 'done', refreshed: true });
});

test('일시 오류로 쉬는 사이에 10분이 지나도 보내지 않는다', async (t) => {
  const { commands, names, settle, pass } = setUp(t, {
    send: [busy],
    find: [unknown],
  });
  const running = commands.run(owner, join);
  await settle();
  await pass(10 * MINUTE);
  assert.equal((await running).kind, 'expired');
  assert.equal(names(), 'send find');
});

test('홀딩은 수강권마다 하나씩 보내고, 어느 수강권인지는 앱을 다시 켜도 안다', async (t) => {
  const { commands, disk, settle, names } = setUp(t, { send: ['hang', 'hang'] });
  const hold = (passId: string) => ({ centerId: 'c1', passId, warned: true });
  const create = (passId: string): Action => ({
    operation: 'create_hold',
    input: { passId, startsOn: '2027-01-10', requestedEnd: '2027-01-11' },
  });
  const end: Action = { operation: 'end_hold', input: { holdId: 'h1' } };
  void commands.run(owner, create('p1'), { hold: hold('p1') });
  await settle();
  // 같은 수강권의 다른 변경은 앞의 결과를 알 때까지 보내지 않는다.
  void commands.run(owner, end, { hold: hold('p1') });
  void commands.run(owner, create('p2'), { hold: hold('p2') });
  await settle();
  assert.equal(names(), 'send send');
  assert.deepEqual(disk.saved?.map((saved) => saved.hold), [hold('p1'), hold('p2')]);
});
