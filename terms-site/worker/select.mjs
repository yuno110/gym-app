// 약관 공개 사이트 W의 현행 선택 함수(공급자 독립). 호스팅 결정 4.2: confirmed: true 이고 철회되지 않은 항목 중
// effective_at <= 요청 시각인 최신 한 건을 고른다. 시각은 호출자가 넣는다(로컬 시험에서 시각 주입).
export const KINDS = Object.freeze(['service', 'privacy', 'center_share']);

export function documentPath(kind, id) {
  return `/terms/${kind}/${id}.html`;
}

export function documentUrl(base, kind, id) {
  return String(base).replace(/\/+$/, '') + documentPath(kind, id);
}

// manifest: 항목 배열, kind: 종류, nowMs: 요청 시각(epoch ms)
export function selectCurrent(manifest, kind, nowMs) {
  let best = null;
  let bestAt = -Infinity;
  for (const e of manifest) {
    if (e.kind !== kind || e.confirmed !== true || e.withdrawn_at) continue;
    const at = Date.parse(e.effective_at);
    if (!Number.isFinite(at) || at > nowMs) continue;
    if (at > bestAt) { best = e; bestAt = at; }
  }
  return best;
}

// current.json 본문(07 3절 W: {kind, version, effective_at, term_id, document_url})
export function currentBody(entry, base) {
  return {
    kind: entry.kind,
    version: entry.version,
    effective_at: entry.effective_at,
    term_id: entry.id,
    document_url: documentUrl(base, entry.kind, entry.id),
  };
}
