// 약관 공개 사이트 W 로컬 서버(Node 내장 http, 의존성 없음). 호스팅 공급자가 정해지기 전의 로컬 재현용이다.
//   GET /terms/{kind}/current.json  요청 시각에 현행을 고른다(application/json, Cache-Control: no-store). 없으면 404
//   GET /terms/{kind}/{id}.html     배포본의 불변 원문(text/html; charset=utf-8, public, max-age=31536000, immutable)
//   GET /manifest.json              배포본 버전 목록(no-store)
// 배포본(--root)은 scripts/build.mjs 의 출력 폴더다. 요청마다 manifest 를 다시 읽어 재배포(파일 교체)가 바로 반영된다.
// 설정: 인자 또는 환경 변수
//   --root  W_ROOT      배포본 폴더(필수)
//   --port  W_PORT      기본 8790 (Supabase 54320~54329 와 겹치지 않게, 로컬 준비 #terms-site)
//   --host  W_HOST      기본 127.0.0.1. 실기기 접속 때만 PC 내부 주소로(방화벽은 이 포트만 허용)
//   --base  W_BASE_URL  document_url 기준 주소. 기본 http://{host}:{port}
//   --now   W_NOW       시험 전용 고정 시각(ISO). 없으면 실제 시각
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { KINDS, selectCurrent, currentBody } from './worker/select.mjs';

function arg(name, env, def) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] !== undefined) return process.argv[i + 1];
  return process.env[env] ?? def;
}

const root = arg('root', 'W_ROOT', null);
if (!root) { console.error('배포본 폴더(--root 또는 W_ROOT)가 필요함'); process.exit(2); }
const port = Number(arg('port', 'W_PORT', '8790'));
const host = arg('host', 'W_HOST', '127.0.0.1');
const base = arg('base', 'W_BASE_URL', `http://${host}:${port}`);
const fixedNow = arg('now', 'W_NOW', null);
if (fixedNow !== null && !Number.isFinite(Date.parse(fixedNow))) { console.error('W_NOW 형식 오류'); process.exit(2); }
const rootAbs = path.resolve(root);

function nowMs() { return fixedNow !== null ? Date.parse(fixedNow) : Date.now(); }

function send(res, status, type, cache, body) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function sendJson(res, status, obj) { send(res, status, 'application/json', 'no-store', JSON.stringify(obj)); }

function readManifest() {
  return JSON.parse(fs.readFileSync(path.join(rootAbs, 'manifest.json'), 'utf8'));
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { sendJson(res, 405, { error: 'method_not_allowed' }); return; }
    const url = new URL(req.url, 'http://w.invalid');
    const p = url.pathname;
    let m;
    if ((m = p.match(/^\/terms\/([a-z_]+)\/current\.json$/))) {
      const kind = m[1];
      if (!KINDS.includes(kind)) { sendJson(res, 404, { error: 'unknown_kind' }); return; }
      const entry = selectCurrent(readManifest(), kind, nowMs());
      if (!entry) { sendJson(res, 404, { error: 'no_current_terms' }); return; }
      sendJson(res, 200, currentBody(entry, base));
      return;
    }
    if ((m = p.match(/^\/terms\/([a-z_]+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.html$/))) {
      const [, kind, id] = m;
      const file = path.join(rootAbs, 'terms', kind, `${id}.html`);
      if (!KINDS.includes(kind) || !fs.existsSync(file)) { sendJson(res, 404, { error: 'not_found' }); return; }
      send(res, 200, 'text/html; charset=utf-8', 'public, max-age=31536000, immutable', fs.readFileSync(file));
      return;
    }
    if (p === '/manifest.json') {
      send(res, 200, 'application/json', 'no-store', fs.readFileSync(path.join(rootAbs, 'manifest.json')));
      return;
    }
    sendJson(res, 404, { error: 'not_found' });
  } catch (e) {
    // 배포본을 읽지 못하면 현행을 추측하지 않고 503(07: 앱은 동의를 막는다)
    sendJson(res, 503, { error: 'unavailable' });
  }
});

server.listen(port, host, () => {
  console.log(`W listening ${host}:${port}${fixedNow !== null ? ' (fixed clock)' : ''}`);
});
