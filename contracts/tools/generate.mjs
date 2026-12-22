import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { createClient } from '@hey-api/openapi-ts';
import SwaggerParser from '@apidevtools/swagger-parser';
import { contract, forApp } from './contract.mjs';

const mode = process.argv[2];
assert.ok(['generate', 'check'].includes(mode));
const temp = mkdtempSync(join(tmpdir(), 'gym-contract-'));
const read = path => readFileSync(path, 'utf8');
const sorted = value => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value;

function files(base) {
  const dir = join(base, 'generated');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => !entry.isDirectory()).map(entry => {
      assert.ok(entry.isFile(), '생성 경로의 일반 파일만 허용합니다.');
      return relative(base, join(entry.parentPath, entry.name));
    }).sort();
}

function compareOrWrite() {
  const expected = files(temp);
  const extra = files('.').filter(path => !expected.includes(path));
  assert.deepEqual(extra, [], '불필요한 생성 파일을 확인하세요.');
  const changed = [];
  for (const path of ['openapi.json', ...expected]) {
    const value = read(join(temp, path)).replace(/\r\n/g, '\n');
    if (mode === 'generate') {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, value);
    } else if (!existsSync(path) || read(path) !== value) {
      changed.push(path);
    }
  }
  assert.deepEqual(changed, [], '계약 변경 또는 누락을 확인한 뒤 npm run generate를 실행하세요.');
  console.log(mode + ': openapi.json + ' + expected.length + ' generated files');
}

try {
  const raw = JSON.parse(read('../backend/build/contracts/springdoc.json'));
  const json = JSON.stringify(contract(raw), (_, value) => sorted(value), 2) + '\n';
  const doc = JSON.parse(json);
  // 원격 참조와 업로드 없이 로컬 객체만 검증하고 생성한다.
  assert.ok(!/\"\$ref\":\s*\"(?!#\/components\/schemas\/)/.test(json));
  await SwaggerParser.validate(structuredClone(doc), { resolve: { external: false } });
  writeFileSync(join(temp, 'openapi.json'), json);
  const sets = {};
  for (const [role, count] of [['member', 43], ['admin', 74]]) {
    // 생성기가 참조를 인라인하므로 다음 역할의 입력과 같은 객체를 공유하면 안 된다.
    const app = structuredClone(forApp(doc, role));
    const methods = Object.values(app.paths).flatMap(item => Object.values(item));
    const ids = methods.map(method => method['x-call-id']);
    sets[role] = new Set(ids);
    assert.equal(sets[role].size, count);
    assert.equal(methods.length, count);
    const output = join(temp, 'generated', role);
    await createClient({
      input: app, output, logs: { level: 'silent' },
      plugins: ['@hey-api/typescript', '@hey-api/sdk', { name: '@hey-api/client-fetch', baseUrl: false }],
    });
    const sdk = read(join(output, 'sdk.gen.ts'));
    const types = read(join(output, 'types.gen.ts'));
    assert.equal(types.includes("operation: 'book_class'"), role === 'member');
    assert.equal(types.includes("operation: 'admin_book'"), role === 'admin');
    assert.equal(types.includes("operation: 'issue_head'"), role === 'admin');
    assert.equal(types.includes("operation: 'create_center'"), role === 'admin');
    for (const word of ['headIssued', 'centerStatus', 'statusVersion', 'suspend', '정지']) {
      assert.equal(types.includes(word) || sdk.includes(word), role === 'admin', role + ' ' + word);
    }
    assert.equal(types.includes('temporaryPassword'), role === 'admin');
    assert.equal(types.includes('qrPng'), role === 'admin');
    assert.equal(types.includes('LoginHistory') || sdk.includes('LoginHistory'), role === 'admin');
    assert.equal(types.includes('Activity') || sdk.includes('Activit'), role === 'admin');
    const generated = Array.from(sdk.matchAll(/^export const (\w+) =/gm), match => match[1]);
    assert.deepEqual(generated.sort(), methods.map(method => method.operationId).sort());
    console.log(role + ': ' + generated.length + ' operations');
  }
  assert.deepEqual([...sets.member.intersection(sets.admin)], ['X8']);
  assert.equal(sets.member.union(sets.admin).size, 116);
  compareOrWrite();
} finally {
  rmSync(temp, { recursive: true, force: true });
}
