// scripts (2): manifest 항목 하나에서 O1 publish_terms 입력과 미리보기를 만든다(07 O1 (3)).
// 시행 여유 규칙(호스팅 결정 4.3 공통 규칙 1)을 판정한다. 즉시 시행은 금지하고 예외는 두 가지뿐이다.
//   (가) 최초 게시: 해당 kind 의 manifest 항목(철회 포함, 이 항목 제외)이 0건이고 DB 행(--db-rows)도 0건
//   (나) 로컬·시험: 배포 대상 설정값이 운영이 아닐 때. W 기준 주소(--base)의 호스트와, 출력한 SQL 을 실행할 DB 접속 설정
//        (--db-url 또는 환경 변수 TERMS_DB_URL, postgres URL)의 호스트가 둘 다 루프백(localhost·127.0.0.0/8·::1)일 때만
//        인정한다(lib.mjs judgePublishTiming). 한쪽이라도 루프백이 아니면 예외가 아니다. 운영 호스트 목록은 아직 없다.
//        사람이 붙이는 환경 표시(첫 판의 --db-target)는 받지 않는다(2026-12-17 검증 지적 M3).
// 사용: node terms-site/scripts/publish-input.mjs --src <원본> --id <UUID> --base <W 기준 주소>
//          --db-url <postgres://사용자@호스트:포트/DB>  (또는 TERMS_DB_URL. 비밀번호는 넣지 않는다)
//          [--db-rows <JSON>] [--now <ISO>] [--margin-min <분, 기본 60: 4.3 의 예시값, 확정은 O1 설계 때>]
//      출력한 SQL 은 같은 DB 접속 설정으로 실행한다. 접속 설정의 호스트 값은 출력하지 않는다(로컬 여부만).
// 출력: PREVIEW|{json}|exception=<none|local|first>|target=w:<local|remote>,db:<local|remote> 와 SQL|select private.publish_terms(...);
//      위반이면 PUBLISH_REFUSED|사유 와 종료 코드 1. 인자·접속 설정 오류는 종료 코드 2.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, readJson, sourcePaths, validateManifest, documentUrl, loadDbRows, judgePublishTiming, dbHostFromUrl, UUID_RE } from './lib.mjs';

const a = parseArgs();
const src = a.src ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (a['db-target'] !== undefined) {
  console.error('--db-target 는 받지 않음: DB 쪽은 --db-url(또는 TERMS_DB_URL)의 호스트로 판정한다');
  process.exit(2);
}
const argUrl = typeof a['db-url'] === 'string' ? a['db-url'] : undefined;
const envUrl = process.env.TERMS_DB_URL || undefined;
if (argUrl !== undefined && envUrl !== undefined && argUrl !== envUrl) {
  console.error('--db-url 과 TERMS_DB_URL 이 서로 다름');
  process.exit(2);
}
const dbUrl = argUrl ?? envUrl;
if (!UUID_RE.test(a.id ?? '') || typeof a.base !== 'string' || !dbUrl) { console.error('--id, --base, --db-url(또는 TERMS_DB_URL) 필요'); process.exit(2); }
try { new URL(a.base); dbHostFromUrl(dbUrl); } catch (err) { console.error(`접속 설정 오류: ${err.message}`); process.exit(2); }
const manifest = readJson(sourcePaths(src).manifest);
const verr = validateManifest(manifest);
if (verr.length) { for (const e of verr) console.log(`PUBLISH_REFUSED|${e}`); process.exit(1); }
const e = manifest.find((x) => x.id === a.id);
if (!e) { console.log('PUBLISH_REFUSED|manifest 에 없는 id'); process.exit(1); }
if (e.withdrawn_at) { console.log('PUBLISH_REFUSED|철회된 항목'); process.exit(1); }
const nowMs = a.now ? Date.parse(a.now) : Date.now();
const marginMs = Number(a['margin-min'] ?? 60) * 60000;
const rows = loadDbRows(a['db-rows']);
const firstPublish = rows !== null && manifest.filter((x) => x.kind === e.kind && x.id !== e.id).length === 0
  && rows.filter((r) => r.kind === e.kind).length === 0;
const j = judgePublishTiming({ effectiveAt: e.effective_at, nowMs, marginMs, wBase: a.base, dbUrl, firstPublish });
const target = `target=w:${j.wLocal ? 'local' : 'remote'},db:${j.dbLocal ? 'local' : 'remote'}`;
if (!j.ok) {
  console.log(`PUBLISH_REFUSED|시행 여유 부족(effective_at < 지금 + ${a['margin-min'] ?? 60}분), 예외 아님|${target}`);
  process.exit(1);
}
const input = { id: e.id, kind: e.kind, version: e.version, document_url: documentUrl(a.base, e.kind, e.id),
                effective_at: e.effective_at, is_required: true };
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
console.log(`PREVIEW|${JSON.stringify(input)}|exception=${j.exception}|${target}`);
console.log(`SQL|select private.publish_terms(${q(input.id)}::uuid, ${q(input.kind)}, ${q(input.version)}, ${q(input.document_url)}, ${q(input.effective_at)}::timestamptz, true);`);
