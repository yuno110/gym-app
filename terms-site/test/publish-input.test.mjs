// 시행 여유 예외 판정 단위 시험: node --test terms-site/test/publish-input.test.mjs
// 호스팅 결정 4.3 공통 규칙 1 (나): 배포 대상 설정값(W 기준 주소 호스트, publish_terms 를 부를 DB 접속 설정 호스트)으로 판정하고
// 한쪽이라도 운영(여기서는 루프백이 아님)이면 예외가 아니다. 사람이 붙이는 환경 표시(--db-target)는 받지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isLoopbackHost, dbHostFromUrl, judgePublishTiming } from '../scripts/lib.mjs';

const W_LOCAL = 'http://127.0.0.1:8790';
const W_REMOTE = 'https://w.example.org';
const DB_LOCAL = 'postgresql://postgres@127.0.0.1:54322/postgres';
const DB_REMOTE = 'postgresql://postgres@db.example.invalid:5432/postgres';
const NOW = Date.parse('2027-01-01T00:00:00Z');
const MARGIN = 60 * 60000;
const EARLY = '2027-01-01T00:05:00Z';   // 지금 + 5분 < 여유 60분
const LATE = '2027-01-01T02:00:00Z';    // 지금 + 2시간

test('루프백 호스트: localhost·127.0.0.0/8·::1 만', () => {
  for (const h of ['localhost', 'LOCALHOST', 'localhost.', '127.0.0.1', '127.1.2.3', '127.255.255.255', '[::1]', '::1']) {
    assert.equal(isLoopbackHost(h), true, h);
  }
  for (const h of ['', 'example.org', 'w.example.org', '10.0.0.1', '0.0.0.0', '127.0.0.1.example.org', '127.0.0.256',
                   'host.docker.internal', 'localhost.example.org', '[::2]', undefined, null]) {
    assert.equal(isLoopbackHost(h), false, String(h));
  }
});

test('DB 접속 설정의 호스트 읽기와 거절 형식', () => {
  assert.equal(dbHostFromUrl(DB_LOCAL), '127.0.0.1');
  assert.equal(dbHostFromUrl('postgres://u@localhost/db'), 'localhost');
  assert.equal(dbHostFromUrl('postgresql://u@[::1]:5432/db'), '[::1]');
  assert.equal(dbHostFromUrl(DB_REMOTE), 'db.example.invalid');
  assert.throws(() => dbHostFromUrl(''), /DB 접속 설정이 없음/);
  assert.throws(() => dbHostFromUrl(undefined), /DB 접속 설정이 없음/);
  assert.throws(() => dbHostFromUrl('local'), /postgres URL/);
  assert.throws(() => dbHostFromUrl('mysql://u@127.0.0.1/db'), /postgres:\/\//);
  assert.throws(() => dbHostFromUrl('postgresql://u:pw@127.0.0.1/db'), /비밀번호/);
  assert.throws(() => dbHostFromUrl('postgresql://u@127.0.0.1/db?host=db.example.invalid'), /host·hostaddr/);
  assert.throws(() => dbHostFromUrl('postgresql://u@127.0.0.1/db?hostaddr=10.0.0.1'), /host·hostaddr/);
  assert.throws(() => dbHostFromUrl('postgresql:///db'), /호스트가 없는/);
});

const judge = (wBase, dbUrl, effectiveAt, firstPublish = false) =>
  judgePublishTiming({ effectiveAt, nowMs: NOW, marginMs: MARGIN, wBase, dbUrl, firstPublish });

test('여유 미달: 로컬 W + 로컬 DB 만 즉시 시행 예외', () => {
  assert.deepEqual(judge(W_LOCAL, DB_LOCAL, EARLY), { ok: true, exception: 'local', wLocal: true, dbLocal: true });
  assert.equal(judge('http://localhost:8790', 'postgres://postgres@localhost:54322/postgres', EARLY).exception, 'local');
});
test('여유 미달: 로컬 W + 비로컬 DB 는 거부', () => {
  assert.deepEqual(judge(W_LOCAL, DB_REMOTE, EARLY), { ok: false, exception: null, wLocal: true, dbLocal: false });
});
test('여유 미달: 비로컬 W + 로컬 DB 는 거부', () => {
  assert.deepEqual(judge(W_REMOTE, DB_LOCAL, EARLY), { ok: false, exception: null, wLocal: false, dbLocal: true });
});
test('여유 미달: 비로컬 W + 비로컬 DB 는 거부', () => {
  assert.deepEqual(judge(W_REMOTE, DB_REMOTE, EARLY), { ok: false, exception: null, wLocal: false, dbLocal: false });
});
test('여유 충분: 네 조합 모두 예외 불필요(none)', () => {
  for (const [w, d] of [[W_LOCAL, DB_LOCAL], [W_LOCAL, DB_REMOTE], [W_REMOTE, DB_LOCAL], [W_REMOTE, DB_REMOTE]]) {
    assert.equal(judge(w, d, LATE).exception, 'none', `${w} ${d}`);
  }
});
test('최초 게시 예외는 대상과 무관(가)', () => {
  assert.equal(judge(W_REMOTE, DB_REMOTE, EARLY, true).exception, 'first');
  assert.equal(judge(W_LOCAL, DB_REMOTE, EARLY, true).exception, 'first');
});
test('판정할 수 없는 DB 접속 설정은 오류(예외로 보지 않음)', () => {
  assert.throws(() => judge(W_LOCAL, 'postgresql://u:pw@127.0.0.1/db', EARLY), /비밀번호/);
  assert.throws(() => judge(W_LOCAL, '', EARLY), /DB 접속 설정이 없음/);
});

// 스크립트 전체(종료 코드·출력 줄). 같은 kind 에 기존 항목·DB 행이 있어 최초 게시 예외가 아닌 원본을 임시 폴더에 만든다.
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'publish-input.mjs');
function makeSrc() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gtj2-pi-'));
  const old = { id: '00000000-0000-4000-8000-0000000000c1', kind: 'service', version: 'v1', effective_at: '2026-12-01T00:00:00Z', confirmed: true };
  const neu = { id: '00000000-0000-4000-8000-0000000000c2', kind: 'service', version: 'v2', effective_at: EARLY, confirmed: false };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify([old, neu], null, 2));
  fs.writeFileSync(path.join(dir, 'rows.json'), JSON.stringify([{ id: old.id, kind: 'service', version: 'v1',
    document_url: `${W_LOCAL}/terms/service/${old.id}.html`, effective_at: old.effective_at }]));
  return { dir, id: neu.id };
}
function run(args, env = {}) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, TERMS_DB_URL: '', ...env } });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const s = makeSrc();
const base = (w, extra = []) => ['--src', s.dir, '--id', s.id, '--base', w, '--db-rows', path.join(s.dir, 'rows.json'), '--now', '2027-01-01T00:00:00Z', ...extra];

test('스크립트: 로컬 W + 로컬 DB 는 exception=local 로 SQL 출력', () => {
  const r = run(base(W_LOCAL, ['--db-url', DB_LOCAL]));
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /^PREVIEW\|.*\|exception=local\|target=w:local,db:local$/m);
  assert.match(r.out, /^SQL\|select private\.publish_terms\(/m);
  assert.doesNotMatch(r.out + r.err, /127\.0\.0\.1:54322/);   // DB 접속 설정 값은 출력하지 않음
});
test('스크립트: 로컬 W + 비로컬 DB 는 거부', () => {
  const r = run(base(W_LOCAL, ['--db-url', DB_REMOTE]));
  assert.equal(r.code, 1);
  assert.match(r.out, /^PUBLISH_REFUSED\|시행 여유 부족.*\|target=w:local,db:remote$/m);
  assert.doesNotMatch(r.out + r.err, /db\.example\.invalid/);
});
test('스크립트: 비로컬 W + 로컬 DB 는 거부', () => {
  const r = run(base(W_REMOTE, ['--db-url', DB_LOCAL]));
  assert.equal(r.code, 1);
  assert.match(r.out, /^PUBLISH_REFUSED\|.*\|target=w:remote,db:local$/m);
});
test('스크립트: 비로컬 W + 비로컬 DB 는 거부', () => {
  const r = run(base(W_REMOTE, ['--db-url', DB_REMOTE]));
  assert.equal(r.code, 1);
  assert.match(r.out, /^PUBLISH_REFUSED\|.*\|target=w:remote,db:remote$/m);
});
test('스크립트: DB 접속 설정은 TERMS_DB_URL 로도 받고, --db-url 과 다르면 거절', () => {
  assert.equal(run(base(W_LOCAL), { TERMS_DB_URL: DB_LOCAL }).code, 0);
  const r = run(base(W_LOCAL, ['--db-url', DB_LOCAL]), { TERMS_DB_URL: DB_REMOTE });
  assert.equal(r.code, 2);
  assert.match(r.err, /서로 다름/);
});
test('스크립트: 사람이 붙이는 환경 표시(--db-target)는 받지 않음', () => {
  const r = run(base(W_LOCAL, ['--db-target', 'local', '--db-url', DB_LOCAL]));
  assert.equal(r.code, 2);
  assert.match(r.err, /--db-target 는 받지 않음/);
  assert.equal(run(base(W_LOCAL, ['--db-target', 'local'])).code, 2);
});
test('스크립트: DB 접속 설정 누락·비밀번호 포함은 판정 없이 거절(종료 코드 2)', () => {
  assert.equal(run(base(W_LOCAL)).code, 2);
  const r = run(base(W_LOCAL, ['--db-url', 'postgresql://postgres:secretpw@127.0.0.1:54322/postgres']));
  assert.equal(r.code, 2);
  assert.doesNotMatch(r.out + r.err, /secretpw/);
});
test.after(() => fs.rmSync(s.dir, { recursive: true, force: true }));
