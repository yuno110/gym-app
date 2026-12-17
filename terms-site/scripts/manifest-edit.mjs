// 원본 manifest 편집(게시 담당 O1 의 작업 도구). 원본 폴더(--src)만 바꾼다. 배포·DB 는 건드리지 않는다.
//   add      --kind --version --effective-at <ISO Z> [--id <UUID>] [--body <본문 텍스트>]  새 항목(confirmed: false)과 원문 HTML 추가
//   confirm  --id   미확정 → confirmed: true (DB 행 대조는 build --prev --db-rows 가 판정)
//   withdraw --id [--at <ISO Z>]  미확정 항목에 withdrawn_at 추가(DB 행 부재는 build --prev --db-rows 가 판정)
// 출력: EDIT_OK|<id> 또는 EDIT_FAIL|사유(종료 코드 1)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs, readJson, writeJson, sourcePaths, KINDS, ISO_Z_RE, UUID_RE } from './lib.mjs';

const a = parseArgs();
const cmd = a._[0];
const src = a.src ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sp = sourcePaths(src);
const manifest = readJson(sp.manifest);
const failExit = (m) => { console.log(`EDIT_FAIL|${m}`); process.exit(1); };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

if (cmd === 'add') {
  const id = a.id ?? crypto.randomUUID();
  if (!UUID_RE.test(id) || !KINDS.includes(a.kind) || !a.version || !ISO_Z_RE.test(a['effective-at'] ?? '')) failExit('입력 형식');
  if (manifest.some((e) => e.id === id)) failExit('id 중복(철회 id 재사용 금지)');
  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="kind" content="${esc(a.kind)}">
<meta name="version" content="${esc(a.version)}">
<meta name="effective_at" content="${esc(a['effective-at'])}">
<meta name="term_id" content="${id}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(a.kind)} ${esc(a.version)}</title>
</head>
<body>
<h1>${esc(a.kind)} ${esc(a.version)}</h1>
<p>${esc(a.body ?? '시험용 원문입니다. 실제 약관 문구는 별도 작업에서 작성합니다.')}</p>
</body>
</html>
`;
  const f = sp.html(a.kind, id);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (fs.existsSync(f)) failExit('원문 파일이 이미 있음');
  fs.writeFileSync(f, html, 'utf8');
  manifest.push({ id, kind: a.kind, version: a.version, effective_at: a['effective-at'], confirmed: false });
  writeJson(sp.manifest, manifest);
  console.log(`EDIT_OK|${id}`);
} else if (cmd === 'confirm' || cmd === 'withdraw') {
  const e = manifest.find((x) => x.id === a.id);
  if (!e) failExit('없는 id');
  if (e.confirmed || e.withdrawn_at) failExit('미확정 항목만 바꿀 수 있음');
  if (cmd === 'confirm') e.confirmed = true;
  else {
    const at = a.at ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    if (!ISO_Z_RE.test(at)) failExit('withdrawn_at 형식');
    e.withdrawn_at = at;
  }
  writeJson(sp.manifest, manifest);
  console.log(`EDIT_OK|${e.id}`);
} else failExit('명령은 add·confirm·withdraw');
