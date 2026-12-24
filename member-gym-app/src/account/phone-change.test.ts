import assert from 'node:assert/strict';
import test from 'node:test';

import type { MemberResult } from '../api/auth-tokens.ts';
import { createPhoneChange } from './phone-change.ts';

const OLD = '01000000001';
const NEW = '01000000002';
const change = { from: OLD, to: NEW, code: '123456', validUntil: 180 };
const ok = { kind: 'success', data: {} } as const;
const lost = { kind: 'no-response', reason: 'timeout' } as const;
const rejected = (code: string, status = 400) =>
  ({ kind: 'rejected', status, code, retryable: false }) as const;
const reauth = rejected('REAUTH_REQUIRED', 403);

/** A6의 답과 X2의 번호를 차례로 준다. null은 X2를 읽지 못한 것이다. */
function setUp(answers: MemberResult<unknown>[], phones: (string | null)[], time = 0) {
  const calls: string[] = [];
  const phoneChange = createPhoneChange({
    async send(phone, code) {
      calls.push('A6');
      assert.deepEqual([phone, code], [NEW, '123456']);
      return answers.shift() ?? assert.fail('A6을 더 보냈다');
    },
    async readPhone() {
      calls.push('X2');
      const phone = phones.shift();
      return phone === undefined ? assert.fail('X2를 더 읽었다') : phone;
    },
    now: () => time,
  });
  return { calls, phoneChange };
}

async function submit(answers: MemberResult<unknown>[], phones: (string | null)[], time = 0) {
  const { calls, phoneChange } = setUp(answers, phones, time);
  const result = await phoneChange.submit(change);
  return { ...result, calls: calls.join(' ') };
}

test('200과 PHONE_UNCHANGED는 완료이고, X2만 실패하면 번호만 다시 읽게 한다', async () => {
  for (const answer of [ok, rejected('PHONE_UNCHANGED', 409)]) {
    assert.deepEqual(await submit([answer], [NEW]), {
      kind: 'changed',
      refreshed: true,
      calls: 'A6 X2',
    });
    assert.deepEqual(await submit([answer], [null]), {
      kind: 'changed',
      refreshed: false,
      calls: 'A6 X2',
    });
  }
});

test('분명한 거절은 X2를 읽지 않고 코드대로 안내한다', async () => {
  for (const code of ['INVALID_INPUT', 'OTP_EXPIRED', 'OTP_ATTEMPTS_EXCEEDED']) {
    const failure = rejected(code);
    assert.deepEqual(await submit([failure], []), { kind: 'code', failure, calls: 'A6' });
  }
  assert.deepEqual(await submit([rejected('PHONE_TAKEN', 409)], []), { kind: 'taken', calls: 'A6' });
  assert.deepEqual(await submit([reauth], []), { kind: 'reauth', calls: 'A6' });
  assert.deepEqual(await submit([{ kind: 'dropped' }], []), { kind: 'dropped', calls: 'A6' });
});

test('500과 503은 X2로만 판정하고 다시 보내지 않는다', async () => {
  for (const failure of [
    rejected('INTERNAL_ERROR', 500),
    rejected('TEMPORARILY_UNAVAILABLE', 503),
  ]) {
    assert.deepEqual(await submit([failure], [NEW]), {
      kind: 'changed',
      refreshed: true,
      calls: 'A6 X2',
    });
    assert.deepEqual(await submit([failure], [OLD]), { kind: 'failed', calls: 'A6 X2' });
    assert.deepEqual(await submit([failure], [null]), {
      kind: 'unknown',
      lost: false,
      calls: 'A6 X2',
    });
  }
});

test('답을 잃었는데 새 번호면 완료, 다른 번호면 다른 기기, X2도 실패하면 모른다', async () => {
  for (const answer of [lost, { kind: 'unexpected-response', status: 502 } as const]) {
    assert.equal((await submit([answer], [NEW])).kind, 'changed');
    assert.deepEqual(await submit([answer], ['01000000003']), {
      kind: 'other-device',
      calls: 'A6 X2',
    });
    assert.deepEqual(await submit([answer], [null]), {
      kind: 'unknown',
      lost: true,
      calls: 'A6 X2',
    });
  }
});

test('답을 잃고 아직 이전 번호면 같은 값으로 한 번 다시 보낸다', async () => {
  const again = 'A6 X2 A6';
  assert.deepEqual(await submit([lost, ok], [OLD, NEW]), {
    kind: 'changed',
    refreshed: true,
    calls: `${again} X2`,
  });
  assert.deepEqual(await submit([lost, rejected('PHONE_UNCHANGED', 409)], [OLD, null]), {
    kind: 'changed',
    refreshed: false,
    calls: `${again} X2`,
  });
  assert.deepEqual(await submit([lost, rejected('PHONE_TAKEN', 409)], [OLD]), {
    kind: 'taken',
    calls: again,
  });
  // 다시 보낸 답도 잃었으면 되풀이하지 않는다.
  assert.deepEqual(await submit([lost, lost], [OLD, OLD]), {
    kind: 'unknown',
    lost: true,
    calls: `${again} X2`,
  });
});

test('다시 보낸 뒤의 REAUTH_REQUIRED는 X2가 이전 번호일 때만 비밀번호부터 다시 한다', async () => {
  assert.equal((await submit([lost, reauth], [OLD, OLD])).kind, 'reauth');
  assert.equal((await submit([lost, reauth], [OLD, NEW])).kind, 'changed');
  assert.equal((await submit([lost, reauth], [OLD, null])).kind, 'unknown');
  assert.equal((await submit([lost, reauth], [OLD, '01000000003'])).kind, 'other-device');
});

test('인증번호의 유효 시간이 지났으면 다시 보내지 않고 새로 받게 한다', async () => {
  const result = await submit([lost], [OLD], 180);
  assert.equal(result.calls, 'A6 X2');
  assert.ok(result.kind === 'code' && result.failure.kind === 'rejected');
  assert.equal(result.failure.code, 'OTP_EXPIRED');
});

test('모르는 변경의 확인은 X2부터 하고, 답을 잃은 것만 다시 보낸다', async () => {
  const resend = setUp([ok], [OLD, NEW]);
  assert.equal((await resend.phoneChange.check(change, true)).kind, 'changed');
  assert.equal(resend.calls.join(' '), 'X2 A6 X2');
  const answered = setUp([], [OLD]);
  assert.equal((await answered.phoneChange.check(change, false)).kind, 'failed');
});
