// scripts (4): W·DB 대조. 배포본(--deployed 폴더) 또는 실행 중인 W(--url)를 DB 행(terms_for_check 결과 JSON)과 비교한다.
// 사용: node terms-site/scripts/verify.mjs (--deployed <폴더> | --url <W 주소>) --db-rows <JSON> [--base <document_url 기준>] [--now <ISO>]
// 출력: 한 줄에 하나씩 VERIFY|OK|… 또는 VERIFY|FAIL|… / VERIFY|PENDING|…(DB 행이 있는 미확정: 확정 대기)
// 종료 코드: FAIL 이 있으면 1.
import fs from 'node:fs';
import { parseArgs, readJson, deployPaths, readMeta, metaMatches, loadDbRows, dbRowMatchesEntry, dbCurrent,
         selectCurrent, documentUrl, documentPath, KINDS } from './lib.mjs';

const a = parseArgs();
const rows = loadDbRows(a['db-rows']);
if (!rows || (!a.deployed && !a.url)) { console.error('--db-rows 와 --deployed 또는 --url 이 필요함'); process.exit(2); }
const base = a.base ?? a.url ?? 'http://127.0.0.1:8790';
const nowMs = a.now ? Date.parse(a.now) : Date.now();
const lines = [];
const ok = (m) => lines.push(`VERIFY|OK|${m}`);
const fail = (m) => lines.push(`VERIFY|FAIL|${m}`);

async function getText(url) {
  const r = await fetch(url, { cache: 'no-store' });
  return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), text: await r.text() };
}

let manifest;
const htmlOf = new Map();
if (a.deployed) {
  const dp = deployPaths(a.deployed);
  manifest = readJson(dp.manifest);
  for (const e of manifest) {
    const f = dp.html(e.kind, e.id);
    htmlOf.set(e.id, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  }
} else {
  const r = await getText(`${a.url}/manifest.json`);
  manifest = JSON.parse(r.text);
  for (const e of manifest) {
    const h = await getText(`${a.url}${documentPath(e.kind, e.id)}`);
    const headerOk = h.status === 200 && h.type === 'text/html; charset=utf-8' && h.cache === 'public, max-age=31536000, immutable';
    if (!headerOk) fail(`html-header|${e.id}|${h.status}|${h.type}|${h.cache}`);
    htmlOf.set(e.id, h.status === 200 ? h.text : null);
  }
}

// 1) HTML meta 네 값과 manifest
for (const e of manifest) {
  const html = htmlOf.get(e.id);
  if (html === null) fail(`html-missing|${e.id}`);
  else if (!metaMatches(readMeta(html), e)) fail(`html-meta|${e.id}`);
  else ok(`html-meta|${e.id}`);
}
// 2) DB 행마다 W 항목(철회되지 않음)과 (id, kind, version, document_url, effective_at) 일치
const byId = new Map(manifest.map((e) => [e.id, e]));
for (const r of rows) {
  const e = byId.get(r.id);
  if (!e) { fail(`db-row-without-w|${r.id}`); continue; }
  if (e.withdrawn_at) { fail(`db-row-withdrawn-in-w|${r.id}`); continue; }
  if (!dbRowMatchesEntry(r, e, base)) { fail(`db-row-mismatch|${r.id}`); continue; }
  if (e.confirmed) ok(`db-row|${r.id}`); else lines.push(`VERIFY|PENDING|db-row-unconfirmed|${r.id}`);
}
// 3) 확정 항목은 DB 행이 있어야 한다
const rowIds = new Set(rows.map((r) => r.id));
for (const e of manifest) if (e.confirmed && !rowIds.has(e.id)) fail(`confirmed-without-db-row|${e.id}`);
// 4) 종류별 현행(같은 시각 기준): W 선택 함수와 DB 판정이 같은 id
for (const kind of KINDS) {
  const w = selectCurrent(manifest, kind, nowMs);
  const d = dbCurrent(rows, kind, nowMs);
  const wid = w ? w.id : '-'; const did = d ? d.id : '-';
  if (wid === did) ok(`current|${kind}|${wid}`); else fail(`current|${kind}|w=${wid}|db=${did}`);
  if (a.url) {
    const c = await getText(`${a.url}/terms/${kind}/current.json`);
    if (w) {
      let body = null; try { body = JSON.parse(c.text); } catch { /* 형식 오류는 아래에서 FAIL */ }
      const good = c.status === 200 && c.type === 'application/json' && c.cache === 'no-store' && body
        && body.term_id === w.id && body.kind === kind && body.version === w.version && body.effective_at === w.effective_at
        && body.document_url === documentUrl(base, kind, w.id);
      if (good) ok(`current-json|${kind}|${w.id}`); else fail(`current-json|${kind}|${c.status}`);
    } else if (c.status === 404) ok(`current-json|${kind}|404`); else fail(`current-json|${kind}|expected-404|${c.status}`);
  }
}
for (const l of lines) console.log(l);
process.exit(lines.some((l) => l.startsWith('VERIFY|FAIL|')) ? 1 : 0);
