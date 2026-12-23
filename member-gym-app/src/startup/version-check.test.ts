import assert from 'node:assert/strict';
import test from 'node:test';

import { checkVersion, parseBuildNumber } from './version-check.ts';

const storeUrl = 'https://example.invalid/store';
const version = {
  kind: 'success',
  data: { platform: 'android', minimumBuild: 10, latestBuild: 12, storeUrl },
} as const;

test('최소 미만은 차단한다', () => {
  assert.deepEqual(checkVersion(9, version), {
    kind: 'blocked',
    storeUrl,
    build: 9,
    minimumBuild: 10,
  });
});

test('최소 이상 최신 미만은 안내한다', () => {
  assert.deepEqual(checkVersion(10, version), { kind: 'suggested', storeUrl });
  assert.deepEqual(checkVersion(11, version), { kind: 'suggested', storeUrl });
});

test('최신 이상은 통과한다', () => {
  assert.deepEqual(checkVersion(12, version), { kind: 'passed' });
  assert.deepEqual(checkVersion(13, version), { kind: 'passed' });
});

test('X1을 읽지 못하면 진행시키지 않는다', () => {
  const failures = [
    { kind: 'rejected', status: 503, code: 'TEMPORARILY_UNAVAILABLE', retryable: true },
    { kind: 'no-response', reason: 'network' },
    { kind: 'no-response', reason: 'timeout' },
    { kind: 'unexpected-response', status: 200 },
  ] as const;
  for (const failure of failures) {
    assert.deepEqual(checkVersion(99, failure), { kind: 'failed' });
  }
});

test('빌드 번호는 숫자와 글자를 모두 받고, 없으면 오류를 낸다', () => {
  assert.equal(parseBuildNumber(1), 1);
  assert.equal(parseBuildNumber('12'), 12);
  for (const value of [undefined, null, '', '1.0.0']) {
    assert.throws(() => parseBuildNumber(value), /빌드 번호를 읽지 못했어요/);
  }
});
