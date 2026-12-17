// scripts (2): manifest 항목 하나에서 O1 publish_terms 입력과 미리보기를 만든다(07 O1 (3)).
// 시행 여유 규칙(호스팅 결정 4.3 공통 규칙 1)을 판정한다. 즉시 시행은 금지하고 예외는 두 가지뿐이다.
//   (가) 최초 게시: 해당 kind 의 manifest 항목(철회 포함, 이 항목 제외)이 0건이고 DB 행(--db-rows)도 0건
//   (나) 로컬·시험: 배포 대상 설정값이 운영이 아닐 때. 이 저장소에서는 W 기준 주소의 호스트가 localhost·127.0.0.1 이고
//        DB 대상(--db-target)이 local 일 때만 인정한다(오케스트레이터 결정 2026-12-17). 운영 호스트 목록은 아직 없다.
// 사용: node terms-site/scripts/publish-input.mjs --src <원본> --id <UUID> --base <W 기준 주소> --db-target <local|cloud|…>
//          [--db-rows <JSON>] [--now <ISO>] [--margin-min <분, 기본 60: 4.3 의 예시값, 확정은 O1 설계 때>]
// 출력: PREVIEW|{json} 와 SQL|select private.publish_terms(...); 위반이면 PUBLISH_REFUSED|사유 와 종료 코드 1.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, readJson, sourcePaths, validateManifest, documentUrl, loadDbRows, UUID_RE } from './lib.mjs';

const a = parseArgs();
const src = a.src ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!UUID_RE.test(a.id ?? '') || !a.base || !a['db-target']) { console.error('--id, --base, --db-target 필요'); process.exit(2); }
const manifest = readJson(sourcePaths(src).manifest);
const verr = validateManifest(manifest);
if (verr.length) { for (const e of verr) console.log(`PUBLISH_REFUSED|${e}`); process.exit(1); }
const e = manifest.find((x) => x.id === a.id);
if (!e) { console.log('PUBLISH_REFUSED|manifest 에 없는 id'); process.exit(1); }
if (e.withdrawn_at) { console.log('PUBLISH_REFUSED|철회된 항목'); process.exit(1); }
const nowMs = a.now ? Date.parse(a.now) : Date.now();
const marginMs = Number(a['margin-min'] ?? 60) * 60000;
const host = new URL(a.base).hostname;
const localTarget = (host === '127.0.0.1' || host === 'localhost') && a['db-target'] === 'local';
const rows = loadDbRows(a['db-rows']);
const firstPublish = rows !== null && manifest.filter((x) => x.kind === e.kind && x.id !== e.id).length === 0
  && rows.filter((r) => r.kind === e.kind).length === 0;
const early = Date.parse(e.effective_at) < nowMs + marginMs;
if (early && !localTarget && !firstPublish) {
  console.log(`PUBLISH_REFUSED|시행 여유 부족(effective_at < 지금 + ${a['margin-min'] ?? 60}분), 예외 아님`);
  process.exit(1);
}
const input = { id: e.id, kind: e.kind, version: e.version, document_url: documentUrl(a.base, e.kind, e.id),
                effective_at: e.effective_at, is_required: true };
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
console.log(`PREVIEW|${JSON.stringify(input)}|exception=${early ? (localTarget ? 'local' : 'first') : 'none'}`);
console.log(`SQL|select private.publish_terms(${q(input.id)}::uuid, ${q(input.kind)}, ${q(input.version)}, ${q(input.document_url)}, ${q(input.effective_at)}::timestamptz, true);`);
