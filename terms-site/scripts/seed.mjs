// 로컬 시드 생성: 같은 약관 원본(manifest)에서 supabase/seed.sql 을 만든다(08 첫 마이그레이션 전에 4, 로컬 준비 #terms-site).
// 확정·미철회 항목만 O1 publish_terms 로 넣고, 28 은 O4 release_version 으로 ios·android 시험 행을 넣는다(대조표 X1 예: 최소 10, 최신 12).
// 로컬 db reset 전용이다(클라우드에는 시드를 올리지 않음: 오케스트레이터 결정 2026-12-17).
// 사용: node terms-site/scripts/seed.mjs [--src terms-site] [--base http://127.0.0.1:8790] [--out supabase/seed.sql]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, readJson, sourcePaths, validateManifest, documentUrl } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const a = parseArgs();
const src = a.src ?? path.resolve(here, '..');
const base = a.base ?? 'http://127.0.0.1:8790';
const out = a.out ?? path.resolve(here, '..', '..', 'supabase', 'seed.sql');
const manifest = readJson(sourcePaths(src).manifest);
const errs = validateManifest(manifest);
if (errs.length) { for (const e of errs) console.log(`SEED_FAIL|${e}`); process.exit(1); }
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const terms = manifest.filter((e) => e.confirmed && !e.withdrawn_at)
  .map((e) => `select private.publish_terms(${q(e.id)}::uuid, ${q(e.kind)}, ${q(e.version)}, ${q(documentUrl(base, e.kind, e.id))}, ${q(e.effective_at)}::timestamptz, true);`);
const versions = [
  ['ios', 10, 12, 'https://example.invalid/store/ios'],
  ['android', 10, 12, 'https://example.invalid/store/android'],
].map(([p, mn, lt, u]) => `select private.release_version(${q(p)}, ${mn}, ${lt}, ${q(u)});`);
const sql = `-- 생성 파일: node terms-site/scripts/seed.mjs 로 만든다. 직접 고치지 않는다(원본은 terms-site/manifest.json).
-- 로컬 db reset 전용 시드. 02 terms 는 W manifest 의 확정 항목과 같은 값(document_url 기준 ${base}),
-- 28 app_versions 는 시험 행. 둘 다 운영 함수(O1·O4)를 운영 실행 역할로 부른다.
-- SET 은 이 거래 안에서만 켰다 끈다(06 배포 거래의 SET 과 같은 규칙).
begin;
grant gym_op_terms, gym_op_release to postgres with inherit false, set true;
set role gym_op_terms;
${terms.join('\n')}
reset role;
set role gym_op_release;
${versions.join('\n')}
reset role;
grant gym_op_terms, gym_op_release to postgres with inherit false, set false;
commit;
`;
fs.writeFileSync(out, sql, 'utf8');
console.log(`SEED_OK|terms=${terms.length}|versions=${versions.length}`);
