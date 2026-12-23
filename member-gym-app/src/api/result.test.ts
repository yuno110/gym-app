import assert from 'node:assert/strict';
import test from 'node:test';

import { toApiResult } from './result.ts';

const response = (status: number, headers?: Record<string, string>) => ({
  status,
  headers: new Headers(headers),
});
const rejection = (code: string, retryable: boolean) => ({
  ok: false,
  data: null,
  error: { code, retryable },
});

test('성공 봉투에서 data만 꺼낸다', () => {
  const data = { ok: true, data: { today: '2026-12-23' }, error: null };
  assert.deepEqual(toApiResult({ data, response: response(200) }, false), {
    kind: 'success',
    data: { today: '2026-12-23' },
  });
});

test('거절 봉투는 상태, code, retryable로 바꾼다', () => {
  const error = rejection('TEMPORARILY_UNAVAILABLE', true);
  assert.deepEqual(toApiResult({ error, response: response(503) }, false), {
    kind: 'rejected',
    status: 503,
    code: 'TEMPORARILY_UNAVAILABLE',
    retryable: true,
  });
});

test('429는 Retry-After 초를 함께 준다', () => {
  const error = rejection('LOGIN_LOCKED', false);
  const read = (headers?: Record<string, string>) => {
    const result = toApiResult({ error, response: response(429, headers) }, false);
    assert.equal(result.kind, 'rejected');
    return result.kind === 'rejected' ? result.retryAfterSeconds : null;
  };
  assert.equal(read({ 'Retry-After': '30' }), 30);
  assert.equal(read(), undefined);
});

test('응답이 없거나 본문을 받다 끊기면 no-response다', () => {
  const network = { kind: 'no-response', reason: 'network' };
  assert.deepEqual(toApiResult({ error: new TypeError('fetch failed') }, false), network);
  assert.deepEqual(
    toApiResult({ error: new Error('connection reset'), response: response(200) }, false),
    network,
  );
});

test('시간 초과는 따로 구분한다', () => {
  assert.deepEqual(toApiResult({ error: new Error('aborted') }, true), {
    kind: 'no-response',
    reason: 'timeout',
  });
});

test('봉투 모양이 아니면 unexpected-response다', () => {
  const cases = [
    { error: new SyntaxError('Unexpected token <'), response: response(200) },
    { error: '<html></html>', response: response(502) },
    { error: { status: 404, message: 'Not Found' }, response: response(404) },
    { error: {}, response: response(500) },
  ];
  for (const sdk of cases) {
    assert.deepEqual(toApiResult(sdk, false), {
      kind: 'unexpected-response',
      status: sdk.response.status,
    });
  }
});
