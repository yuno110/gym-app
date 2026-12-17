// W 게시 스크립트 공용(의존성 없음). 호스팅 결정 4.2 의 scripts (1)~(4)가 함께 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { KINDS, documentUrl, documentPath, selectCurrent } from '../worker/select.mjs';

export { KINDS, documentUrl, documentPath, selectCurrent };

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// 07 타입 z: 오프셋 필수 RFC 3339. manifest 는 UTC Z 로 쓴다.
export const ISO_Z_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}

export function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
export function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
export function writeJson(file, obj) { fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8'); }
export function sameInstant(a, b) { return Date.parse(a) === Date.parse(b); }

// 원본 폴더 구조: manifest.json, content/{kind}/{id}.html
export function sourcePaths(src) {
  return { manifest: path.join(src, 'manifest.json'), html: (kind, id) => path.join(src, 'content', kind, `${id}.html`) };
}
// 배포본 구조: manifest.json, terms/{kind}/{id}.html, deploy-record.json
export function deployPaths(dir) {
  return { manifest: path.join(dir, 'manifest.json'), html: (kind, id) => path.join(dir, 'terms', kind, `${id}.html`),
           record: path.join(dir, 'deploy-record.json') };
}

// HTML head 의 meta 네 개(kind, version, effective_at, term_id)
export function readMeta(html) {
  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [''])[0];
  const meta = {};
  for (const m of head.matchAll(/<meta\s+name="([a-z_]+)"\s+content="([^"]*)"\s*\/?>/gi)) {
    if (meta[m[1]] === undefined) meta[m[1]] = m[2];
  }
  return { kind: meta.kind, version: meta.version, effective_at: meta.effective_at, term_id: meta.term_id };
}

export function metaMatches(meta, entry) {
  return meta.kind === entry.kind && meta.version === entry.version && meta.term_id === entry.id
    && typeof meta.effective_at === 'string' && sameInstant(meta.effective_at, entry.effective_at);
}

// manifest 형식 검사. 위반 목록(문자열)을 돌려준다.
export function validateManifest(manifest) {
  const errs = [];
  if (!Array.isArray(manifest)) return ['manifest 는 배열이어야 함'];
  const ids = new Set();
  const live = new Map();
  for (const [i, e] of manifest.entries()) {
    const at = `항목 ${i}`;
    const keys = Object.keys(e).sort().join(',');
    const allowed = ['confirmed', 'effective_at', 'id', 'kind', 'version', 'withdrawn_at'];
    if (Object.keys(e).some((k) => !allowed.includes(k))) errs.push(`${at}: 허용 외 키 (${keys})`);
    if (!UUID_RE.test(e.id ?? '')) errs.push(`${at}: id 형식`);
    else if (ids.has(e.id)) errs.push(`${at}: id 중복 ${e.id}`);
    else ids.add(e.id);
    if (!KINDS.includes(e.kind)) errs.push(`${at}: kind`);
    if (typeof e.version !== 'string' || e.version.trim() === '') errs.push(`${at}: version 공백`);
    if (!ISO_Z_RE.test(e.effective_at ?? '') || !Number.isFinite(Date.parse(e.effective_at))) errs.push(`${at}: effective_at 형식(UTC Z)`);
    if (typeof e.confirmed !== 'boolean') errs.push(`${at}: confirmed 는 불리언`);
    if (e.withdrawn_at !== undefined && !ISO_Z_RE.test(e.withdrawn_at)) errs.push(`${at}: withdrawn_at 형식`);
    if (e.withdrawn_at !== undefined && e.confirmed === true) errs.push(`${at}: 확정 항목은 철회할 수 없음`);
    if (e.withdrawn_at === undefined && KINDS.includes(e.kind)) {
      // DB 의 U(kind,version)·U(kind,effective_at)와 같은 규칙(철회 항목은 DB 행이 없으므로 제외)
      for (const k of [`v|${e.kind}|${e.version}`, `t|${e.kind}|${Date.parse(e.effective_at)}`]) {
        if (live.has(k)) errs.push(`${at}: ${k.startsWith('v') ? '종류·버전' : '종류·적용 시각'} 중복(${live.get(k)})`);
        else live.set(k, e.id);
      }
    }
  }
  return errs;
}

// DB 행(terms_for_check 결과) 정규화: {id, kind, version, document_url, effective_at}
export function loadDbRows(file) {
  if (!file) return null;
  const rows = readJson(file);
  if (!Array.isArray(rows)) throw new Error('DB 행 파일은 배열이어야 함');
  return rows;
}

export function dbRowMatchesEntry(row, entry, base) {
  return row.id === entry.id && row.kind === entry.kind && row.version === entry.version
    && sameInstant(row.effective_at, entry.effective_at) && row.document_url === documentUrl(base, entry.kind, entry.id);
}

// DB 판정: 종류별 effective_at <= now 인 최신 한 건(05 check_terms 와 같은 규칙, 04 02 조회)
export function dbCurrent(rows, kind, nowMs) {
  let best = null; let bestAt = -Infinity;
  for (const r of rows) {
    if (r.kind !== kind) continue;
    const at = Date.parse(r.effective_at);
    if (at <= nowMs && at > bestAt) { best = r; bestAt = at; }
  }
  return best;
}

// 배포 전 해시 대조(호스팅 결정 4.2, 06 운영 담당 행). prev: 직전 배포본 폴더, next: {manifest, htmlHash(kind,id)}.
// dbRows 가 있으면 미확정 항목의 철회(DB 행 없음)·확정(DB 행과 일치) 조건까지 본다. 없으면 철회·확정을 거절한다.
export function guardAgainstPrevious(prevDir, nextManifest, nextHtmlHash, dbRows, base) {
  const errs = [];
  const pp = deployPaths(prevDir);
  const prev = readJson(pp.manifest);
  const nextById = new Map(nextManifest.map((e) => [e.id, e]));
  const same = (a, b) => a.kind === b.kind && a.version === b.version && a.effective_at === b.effective_at;
  for (const p of prev) {
    const n = nextById.get(p.id);
    if (!n) { errs.push(`삭제 금지: ${p.id}`); continue; }
    const prevHash = sha256(fs.readFileSync(pp.html(p.kind, p.id)));
    const nextHash = nextHtmlHash(n.kind, n.id);
    if (prevHash !== nextHash || !same(p, n)) { errs.push(`원문·필드 변경 금지: ${p.id}`); continue; }
    if (p.confirmed) {
      if (n.confirmed !== true || n.withdrawn_at !== undefined) errs.push(`확정 항목 변경 금지: ${p.id}`);
      continue;
    }
    if (p.withdrawn_at !== undefined) {
      if (n.withdrawn_at !== p.withdrawn_at || n.confirmed !== false) errs.push(`철회 항목 변경 금지: ${p.id}`);
      continue;
    }
    // 미확정 → 철회 또는 확정만
    const row = dbRows ? dbRows.find((r) => r.id === p.id) : undefined;
    if (n.withdrawn_at !== undefined) {
      if (!dbRows) errs.push(`철회는 DB 행 부재 확인이 필요함(--db-rows): ${p.id}`);
      else if (row) errs.push(`DB 행이 있는 미확정 항목은 철회 금지: ${p.id}`);
    } else if (n.confirmed === true) {
      if (!dbRows) errs.push(`확정은 DB 행 대조가 필요함(--db-rows): ${p.id}`);
      else if (!row || !dbRowMatchesEntry(row, n, base)) errs.push(`DB 행과 일치하지 않는 항목은 확정 금지: ${p.id}`);
    }
  }
  const prevIds = new Set(prev.map((e) => e.id));
  for (const n of nextManifest) {
    if (!prevIds.has(n.id) && (n.confirmed !== false || n.withdrawn_at !== undefined)) errs.push(`새 항목은 confirmed: false 로만 추가: ${n.id}`);
  }
  return errs;
}
