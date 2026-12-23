import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import { readTerms } from './terms.ts';

const BASE = 'https://terms.example.com';
const current = {
  kind: 'service',
  version: '1',
  effective_at: '2026-12-17T00:00:00Z',
  term_id: 'id-1',
  document_url: `${BASE}/terms/service/id-1.html`,
};
const page = (change: object = {}) => {
  const meta = { ...current, ...change };
  return `<html><head>
    <meta name="kind" content="${meta.kind}"><meta name="version" content="${meta.version}">
    <meta name="effective_at" content="${meta.effective_at}">
    <meta name="term_id" content="${meta.term_id}"></head><body>원문</body></html>`;
};

/** 약관 사이트를 흉내 낸다. 부른 주소를 돌려준다. */
function serve(t: TestContext, json: unknown, html: string, status = 200) {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    const body = url.endsWith('.json') ? JSON.stringify(json) : html;
    return new Response(body, { status });
  });
  return urls;
}

test('현행본과 원문이 맞으면 대조한 원문을 돌려준다', async (t) => {
  const urls = serve(t, current, page({ effective_at: '2026-12-17T09:00:00+09:00' }));
  const result = await readTerms(BASE, 'service');
  assert.equal(result.kind, 'success');
  assert.equal(result.kind === 'success' && result.data.termId, 'id-1');
  assert.deepEqual(urls, [`${BASE}/terms/service/current.json`, current.document_url]);
});

test('종류, 주소나 네 값이 하나라도 어긋나면 실패다', async (t) => {
  const cases: [object | string, string][] = [
    [{ ...current, kind: 'privacy' }, page()],
    [{ ...current, document_url: 'https://other.example.com/terms/service/id-1.html' }, page()],
    [{ ...current, document_url: `${BASE}/terms/service/id-2.html` }, page()],
    [{ ...current, version: undefined }, page()],
    ['null', page()],
    [current, page({ kind: 'privacy' })],
    [current, page({ version: '2' })],
    [current, page({ term_id: 'id-2' })],
    [current, page({ effective_at: '2026-12-18T00:00:00Z' })],
    [{ ...current, effective_at: 'x' }, page({ effective_at: 'x' })],
    [current, '<html><body>원문</body></html>'],
  ];
  for (const [json, html] of cases) {
    const { mock } = t;
    serve(t, json, html);
    assert.equal((await readTerms(BASE, 'service')).kind, 'unexpected-response', JSON.stringify(json));
    mock.restoreAll();
  }
});

test('현행본이 없거나 답이 없으면 실패다', async (t) => {
  serve(t, current, page(), 503);
  assert.deepEqual(await readTerms(BASE, 'service'), { kind: 'unexpected-response', status: 503 });
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Network request failed');
  });
  assert.deepEqual(await readTerms(BASE, 'service'), { kind: 'no-response', reason: 'network' });
});
