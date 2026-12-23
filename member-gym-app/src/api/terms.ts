import type { ApiResult } from './result';
import { withTimeout } from './timeout';

/** 휴대폰에 남은 옛 응답을 쓰지 않는다. 어긋난 원문이 남아 있으면 다시 불러와도 계속 어긋난다. */
const headers = { 'Cache-Control': 'no-cache' };

export type TermsKind = 'service' | 'privacy' | 'center_share';

/** 대조를 마친 약관 한 건. 화면은 여기 담긴 원문을 그대로 보인다. */
export type Terms = {
  kind: TermsKind;
  /** 동의를 보낼 때 쓰는 ID. 약관이 바뀌면 ID도 바뀐다. */
  termId: string;
  documentUrl: string;
  html: string;
};

/**
 * W. 약관 공개 사이트에서 지금 시행 중인 약관의 정보(current.json)와 원문(HTML)을 읽는다.
 * 둘의 종류·버전·시행 시각·ID나 주소가 하나라도 어긋나면 실패다. 우리 API 서버가 아니라서 봉투도 로그인도 없다.
 */
export async function readTerms(
  baseUrl: string,
  kind: TermsKind,
  cancelled?: AbortSignal,
): Promise<ApiResult<Terms>> {
  try {
    return await withTimeout(async (signal) => {
      const current = await fetch(`${baseUrl}/terms/${kind}/current.json`, { headers, signal });
      if (!current.ok) return { kind: 'unexpected-response', status: current.status };
      const info = parseCurrent(await current.text(), baseUrl, kind);
      if (!info) return { kind: 'unexpected-response', status: current.status };

      const document = await fetch(info.documentUrl, { headers, signal });
      if (!document.ok) return { kind: 'unexpected-response', status: document.status };
      const html = await document.text();
      if (!isSameTerms(readMeta(html), info)) {
        return { kind: 'unexpected-response', status: document.status };
      }
      return {
        kind: 'success',
        data: { kind, termId: info.termId, documentUrl: info.documentUrl, html },
      };
    }, cancelled);
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return { kind: 'no-response', reason: timedOut ? 'timeout' : 'network' };
  }
}

type Info = {
  kind: string;
  version: string;
  effectiveAt: string;
  termId: string;
  documentUrl: string;
};

function parseCurrent(text: string, baseUrl: string, kind: TermsKind): Info | null {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  const { version, effective_at: effectiveAt, term_id: termId, document_url: documentUrl } =
    body ?? {};
  const isFilled = [version, effectiveAt, termId].every(
    (value) => value && typeof value === 'string',
  );
  const isExpected =
    body?.kind === kind && documentUrl === `${baseUrl}/terms/${kind}/${termId}.html`;
  return isFilled && isExpected ? { kind, version, effectiveAt, termId, documentUrl } : null;
}

/** 원문의 head에 적힌 <meta name="…" content="…">를 읽는다. */
function readMeta(html: string): Record<string, string> {
  const head = html.match(/<head[\s\S]*?<\/head>/i)?.[0] ?? '';
  const metas = head.matchAll(/<meta\s+name="([a-z_]+)"\s+content="([^"]*)"\s*\/?>/gi);
  return Object.fromEntries(Array.from(metas, ([, name, content]) => [name, content]));
}

function isSameTerms(meta: Record<string, string>, info: Info): boolean {
  return (
    meta.kind === info.kind &&
    meta.version === info.version &&
    meta.term_id === info.termId &&
    // 같은 시각을 다르게 적을 수 있어 시각으로 비교한다. 읽지 못하는 값은 NaN이라 늘 다르다.
    Date.parse(meta.effective_at) === Date.parse(info.effectiveAt)
  );
}
