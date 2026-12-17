// 여정 작업 5 · RPC(PostgREST) 경로의 풀 대기와 진입 뒤 대기 분리(로컬 전용, 임시 api.gtj5_* 함수)
// node j5-pool.mjs <출력 jsonl> <마감 D(DB 시각 ISO)> <관문 번호> <잠자는 요청 수> <잠자는 시간 ms>
// 환경 변수 GTJ5_API(API 주소), GTJ5_KEY(publishable 키, 출력하지 않음)
// 순서(DB 시각 기준): D-2.0 진입 뒤 정지 요청(관문에서 대기) → D-1.8 잠자는 요청으로 풀 채움 → D-1.0 풀 대기 요청
import { appendFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// 동시 접수 방식: node j5-pool.mjs --burst <출력 jsonl> <클라이언트 수> <X7 재조회 간격 ms>
//   클라이언트마다 접수(api.gtj5_accept) 뒤 끝 상태까지 X7 모형(api.gtj5_execute)을 재조회한다
const api = process.env.GTJ5_API;
const key = process.env.GTJ5_KEY;
if (process.argv[2] === '--burst') {
  const [, bout, nArg, pollArg] = process.argv.slice(2);
  if (!bout || !api || !key) { console.error('인자 또는 환경 변수 누락'); process.exit(2); }
  writeFileSync(bout, '');
  const n = Number(nArg); const poll = Number(pollArg);
  const one = async (i) => {
    const t0 = Date.now();
    const acc = await rpcB('gtj5_accept', { p_center: 1, p_op: 'work', p_request: randomUUID(), p_label: `rpc${i}`, p_opts: {} });
    const id = acc.json && acc.json.id; let last = null; let polls = 0;
    if (id) {
      for (; polls < 400; polls++) {
        last = await rpcB('gtj5_execute', { p_id: id });
        if (last.status === 200 && ['DONE', 'GONE', 'HALTED'].includes(last.json && last.json.status)) break;
        await new Promise((r) => setTimeout(r, poll));
      }
    }
    appendFileSync(bout, JSON.stringify({ i, accept_status: acc.status, accept_ms: acc.ms, id, final: last && last.json, polls: polls + 1, client_total_ms: Date.now() - t0, errors: [acc, last].filter((x) => x && x.status !== 200).map((x) => x.status) }) + '\n');
  };
  await Promise.all(Array.from({ length: n }, (_, i) => one(i)));
  process.exit(0);
}
async function rpcB(name, body) {
  const t = Date.now(); let status = 'ERR'; let json = null;
  try {
    const r = await fetch(`${api}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    status = r.status; const text = await r.text(); try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
  } catch (e) { json = { err: String(e).slice(0, 200) }; }
  return { status, json, ms: Date.now() - t };
}

const [out, dIso, gateArg, sleepersArg, sleepMsArg] = process.argv.slice(2);
if (!out || !dIso || !api || !key) { console.error('인자 또는 환경 변수 누락'); process.exit(2); }
const D = Date.parse(dIso);
const gate = Number(gateArg);
const sleepers = Number(sleepersArg);
const sleepMs = Number(sleepMsArg);
writeFileSync(out, '');
const log = (o) => appendFileSync(out, JSON.stringify(o) + '\n');

async function rpc(name, body) {
  const sent = Date.now();
  let status = 'ERR'; let json = null;
  try {
    const r = await fetch(`${api}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    status = r.status;
    const text = await r.text();
    try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
  } catch (e) { json = { err: String(e).slice(0, 200) }; }
  return { name, sent, recv: Date.now(), status, json };
}

// 호스트 시계와 DB 시계 차이: 왕복이 가장 짧은 표본의 (DB 시각 − 왕복 중간)
let best = null;
for (let i = 0; i < 25; i++) {
  const r = await rpc('gtj5_clock', {});
  if (r.status !== 200) { log({ kind: 'calib_error', status: r.status, json: r.json }); process.exit(3); }
  const db = Date.parse(r.json);
  const rtt = r.recv - r.sent;
  const off = db - (r.sent + r.recv) / 2;
  if (!best || rtt < best.rtt) best = { rtt, off };
}
log({ kind: 'calib', rtt_ms: best.rtt, offset_ms: Math.round(best.off) });
const toHost = (dbMs) => dbMs - best.off;
const toDb = (hostMs) => hostMs + best.off;
const waitUntilDb = async (dbMs) => { const w = toHost(dbMs) - Date.now(); if (w > 0) await new Promise((r) => setTimeout(r, w)); };

const reqs = [];
await waitUntilDb(D - 2000);
const rin = rpc('gtj5_accept', { p_center: 1, p_op: 'deadline', p_request: randomUUID(), p_label: 'rest_in', p_opts: { stall: 'before_insert', gate } });
reqs.push(['rest_in', rin]);
await waitUntilDb(D - 1800);
for (let i = 0; i < sleepers; i++) reqs.push([`sleep${i}`, rpc('gtj5_sleep', { p_ms: sleepMs })]);
await waitUntilDb(D - 1000);
const rpool = rpc('gtj5_accept', { p_center: 1, p_op: 'deadline', p_request: randomUUID(), p_label: 'rest_pool', p_opts: {} });
reqs.push(['rest_pool', rpool]);

const done = [];
for (const [label, p] of reqs) {
  const r = await p;
  const rec = { kind: 'req', label, status: r.status, sent_db: new Date(toDb(r.sent)).toISOString(), recv_db: new Date(toDb(r.recv)).toISOString(), json: r.json };
  log(rec);
  done.push(rec);
}
// 두 접수는 X7 모형(api.gtj5_execute)으로 끝 상태까지 실행
for (const rec of done.filter((x) => x.label.startsWith('rest_'))) {
  const id = rec.json && rec.json.id;
  if (!id) { log({ kind: 'exec', label: rec.label, note: 'no id' }); continue; }
  let last = null; let n = 0;
  for (; n < 300; n++) {
    last = await rpc('gtj5_execute', { p_id: id });
    if (last.status === 200 && ['DONE', 'GONE', 'HALTED'].includes(last.json && last.json.status)) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  log({ kind: 'exec', label: rec.label, polls: n + 1, status: last.status, json: last.json, recv_db: new Date(toDb(last.recv)).toISOString() });
}
log({ kind: 'end' });
