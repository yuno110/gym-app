// W 선택 함수 단위 시험: node --test terms-site/test/select.test.mjs
// 요청 시각을 주입해 확정·철회·미래 시행·최신 선택 규칙을 확인한다(호스팅 결정 4.2, 07 3절 W).
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectCurrent, currentBody, documentUrl } from '../worker/select.mjs';
import { validateManifest, readMeta, metaMatches } from '../scripts/lib.mjs';

const at = (s) => Date.parse(s);
const m = [
  { id: '00000000-0000-4000-8000-0000000000a1', kind: 'service', version: 'v1', effective_at: '2027-01-01T00:00:00Z', confirmed: true },
  { id: '00000000-0000-4000-8000-0000000000a2', kind: 'service', version: 'v2', effective_at: '2027-02-01T00:00:00Z', confirmed: true },
  { id: '00000000-0000-4000-8000-0000000000a3', kind: 'service', version: 'v3', effective_at: '2027-01-15T00:00:00Z', confirmed: false },
  { id: '00000000-0000-4000-8000-0000000000a4', kind: 'service', version: 'v4', effective_at: '2027-01-20T00:00:00Z', confirmed: false, withdrawn_at: '2027-01-10T00:00:00Z' },
  { id: '00000000-0000-4000-8000-0000000000b1', kind: 'privacy', version: 'v1', effective_at: '2027-03-01T00:00:00Z', confirmed: true },
];

test('시행 전에는 현행 없음(앱은 동의를 막는다)', () => {
  assert.equal(selectCurrent(m, 'service', at('2026-12-31T23:59:59Z')), null);
  assert.equal(selectCurrent(m, 'privacy', at('2027-02-28T23:59:59Z')), null);
});
test('effective_at 정각부터 현행(시작 포함)', () => {
  assert.equal(selectCurrent(m, 'service', at('2027-01-01T00:00:00Z')).version, 'v1');
});
test('미확정 항목은 시각이 지나도 후보가 아님', () => {
  assert.equal(selectCurrent(m, 'service', at('2027-01-16T00:00:00Z')).version, 'v1');
});
test('철회 항목은 후보가 아님', () => {
  assert.equal(selectCurrent(m, 'service', at('2027-01-21T00:00:00Z')).version, 'v1');
});
test('미래 시행 확정 버전은 그 시각에 자동 전환', () => {
  assert.equal(selectCurrent(m, 'service', at('2027-01-31T23:59:59.999Z')).version, 'v1');
  assert.equal(selectCurrent(m, 'service', at('2027-02-01T00:00:00Z')).version, 'v2');
});
test('종류별로 따로 고른다', () => {
  assert.equal(selectCurrent(m, 'privacy', at('2027-03-01T00:00:00Z')).version, 'v1');
  assert.equal(selectCurrent(m, 'center_share', at('2030-01-01T00:00:00Z')), null);
});
test('current.json 본문 다섯 키와 같은 사이트의 불변 주소', () => {
  const b = currentBody(m[0], 'http://127.0.0.1:8790/');
  assert.deepEqual(Object.keys(b), ['kind', 'version', 'effective_at', 'term_id', 'document_url']);
  assert.equal(b.document_url, 'http://127.0.0.1:8790/terms/service/00000000-0000-4000-8000-0000000000a1.html');
  assert.equal(documentUrl('https://w.example.org', 'privacy', 'x'), 'https://w.example.org/terms/privacy/x.html');
});
test('manifest 규칙: 확정 항목 철회 금지, 미철회 항목의 종류·버전·시각 중복 금지', () => {
  assert.deepEqual(validateManifest(m), []);
  const bad = [...m, { id: '00000000-0000-4000-8000-0000000000c1', kind: 'service', version: 'v2', effective_at: '2027-05-01T00:00:00Z', confirmed: false }];
  assert.ok(validateManifest(bad).some((e) => e.includes('종류·버전 중복')));
  const bad2 = [{ ...m[0], withdrawn_at: '2027-01-01T00:00:00Z' }];
  assert.ok(validateManifest(bad2).some((e) => e.includes('확정 항목은 철회')));
});
test('HTML meta 네 값 대조', () => {
  const html = '<html><head><meta name="kind" content="service"><meta name="version" content="v1"><meta name="effective_at" content="2027-01-01T00:00:00Z"><meta name="term_id" content="00000000-0000-4000-8000-0000000000a1"></head></html>';
  assert.ok(metaMatches(readMeta(html), m[0]));
  assert.ok(!metaMatches(readMeta(html.replace('v1', 'v9')), m[0]));
  assert.ok(!metaMatches(readMeta('<html><head></head></html>'), m[0]));
});
