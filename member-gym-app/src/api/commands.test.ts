import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import type { Command, Lesson } from '../commands/commands.ts';

process.env.EXPO_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8080';
const { checkResend } = await import('./commands.ts');

const lesson: Lesson = { centerId: 'c1', classId: 'l1', warned: true };
const cancel = {
  operation: 'cancel_booking',
  requestId: 'r1',
  input: { bookingId: 'b1' },
} as Command;
const book = {
  operation: 'book_class',
  requestId: 'r1',
  input: { classId: 'l1', passId: 'p1' },
} as Command;

/** 14가 이 코드로 거절한다. */
function reject(t: TestContext, status: number, code: string) {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ok: false, data: null, error: { code, message: '', retryable: false } }, { status }),
  );
}

test('취소할 예약이 이미 없으면 같은 키로 다시 보내 처음 결과를 받는다', async (t) => {
  reject(t, 409, 'STATE_CHANGED');
  assert.equal((await checkResend('token', cancel, lesson)).kind, 'success');
  // 닫힌 센터의 예약은 다시 보내지 않는다.
  const result = await checkResend('token', book, lesson);
  assert.equal(result.kind === 'rejected' && result.code, 'STATE_CHANGED');
});

test('14를 읽지 못했으면 취소도 다시 보내지 않는다', async (t) => {
  reject(t, 403, 'ACCESS_DENIED');
  assert.equal((await checkResend('token', cancel, lesson)).kind, 'rejected');
});

test('자정이 지나 오늘 시작하는 홀딩이 됐으면 안내를 본 회원의 것만 다시 보낸다', async (t) => {
  let today = '2027-01-10';
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ok: true, data: { active: [], requests: [], today }, error: null }),
  );
  const create = {
    operation: 'create_hold',
    requestId: 'r1',
    input: { passId: 'p1', startsOn: '2027-01-11', requestedEnd: '2027-01-12' },
  } as Command;
  const check = async (warned: boolean) => {
    const hold = { centerId: 'c1', passId: 'p1', warned };
    return (await checkResend('token', create, undefined, hold)).kind;
  };
  assert.equal(await check(false), 'success');
  today = '2027-01-11';
  assert.equal(await check(false), 'rejected');
  assert.equal(await check(true), 'success');
});
