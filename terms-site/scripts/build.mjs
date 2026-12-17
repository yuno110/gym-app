// scripts (1)+(3): 원본(manifest.json, content/)을 검사해 배포본 폴더를 만든다. 직전 배포본(--prev)이 있으면 해시 대조 규칙을 적용한다.
// 사용: node terms-site/scripts/build.mjs --src terms-site --out <배포본 폴더> [--prev <직전 배포본>] [--db-rows <terms_for_check JSON>] [--base <W 기준 주소>]
// 위반이 하나라도 있으면 배포본을 쓰지 않고 종료 코드 1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, readJson, writeJson, sha256, sourcePaths, deployPaths, validateManifest, readMeta, metaMatches,
         guardAgainstPrevious, loadDbRows } from './lib.mjs';

const a = parseArgs();
const src = a.src ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!a.out) { console.error('--out 필요'); process.exit(2); }
const base = a.base ?? 'http://127.0.0.1:8790';
const sp = sourcePaths(src);
const manifest = readJson(sp.manifest);
const errs = validateManifest(manifest);
const htmlHash = new Map();
for (const e of Array.isArray(manifest) ? manifest : []) {
  const f = sp.html(e.kind, e.id);
  if (!fs.existsSync(f)) { errs.push(`원문 없음: content/${e.kind}/${e.id}.html`); continue; }
  const buf = fs.readFileSync(f);
  htmlHash.set(`${e.kind}/${e.id}`, sha256(buf));
  if (!metaMatches(readMeta(buf.toString('utf8')), e)) errs.push(`HTML meta 불일치: ${e.id}`);
}
if (a.prev && Array.isArray(manifest)) {
  errs.push(...guardAgainstPrevious(a.prev, manifest, (k, id) => htmlHash.get(`${k}/${id}`), loadDbRows(a['db-rows']), base));
}
if (errs.length) {
  for (const e of errs) console.log(`BUILD_FAIL|${e}`);
  process.exit(1);
}
const dp = deployPaths(a.out);
fs.mkdirSync(a.out, { recursive: true });
const record = { files: {} };
for (const e of manifest) {
  const to = dp.html(e.kind, e.id);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(sp.html(e.kind, e.id), to);
  record.files[`terms/${e.kind}/${e.id}.html`] = htmlHash.get(`${e.kind}/${e.id}`);
}
writeJson(dp.manifest, manifest);
record.files['manifest.json'] = sha256(fs.readFileSync(dp.manifest));
writeJson(dp.record, record);
console.log(`BUILD_OK|entries=${manifest.length}`);
