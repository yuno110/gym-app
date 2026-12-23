/** 서버 호출의 결과. 화면은 kind로 갈라서 처리한다. */
export type ApiResult<T> =
  | { kind: 'success'; data: T }
  /** 서버가 약속된 오류 봉투로 거절했다. retryAfterSeconds는 429에서만 있다. */
  | {
      kind: 'rejected';
      status: number;
      code: string;
      retryable: boolean;
      retryAfterSeconds?: number;
    }
  /** 응답을 끝까지 받지 못했다. 변경 요청이었다면 서버가 처리했는지 알 수 없다. */
  | { kind: 'no-response'; reason: 'network' | 'timeout' }
  /** 응답은 왔지만 우리 서버의 봉투 모양이 아니다(와이파이 로그인 페이지, 잘못된 주소 등). */
  | { kind: 'unexpected-response'; status: number };

/** SDK 결과 가운데 판정에 쓰는 부분 */
type SdkResult<T> = {
  data?: { data: T };
  error?: unknown;
  response?: { status: number; headers: { get(name: string): string | null } };
};

/** SDK 결과를 네 가지로 나눈다. Request와 Response 원문은 밖으로 내보내지 않는다. */
export function toApiResult<T>(sdk: SdkResult<T>, timedOut: boolean): ApiResult<T> {
  const { error, response } = sdk;
  const body: unknown = sdk.data;

  if (timedOut) return { kind: 'no-response', reason: 'timeout' };
  // SyntaxError는 끝까지 받은 본문이 JSON이 아니라는 뜻이고, 나머지 Error는 받다가 끊긴 것이다.
  if (!response || (error instanceof Error && !(error instanceof SyntaxError))) {
    return { kind: 'no-response', reason: 'network' };
  }

  const { status } = response;
  if (isObject(body) && body.ok === true && 'data' in body) {
    return { kind: 'success', data: body.data as T };
  }
  if (isObject(error) && error.ok === false && isObject(error.error)) {
    const { code, retryable } = error.error;
    if (typeof code === 'string' && typeof retryable === 'boolean') {
      const retryAfterSeconds =
        status === 429 ? parseSeconds(response.headers.get('Retry-After')) : undefined;
      return {
        kind: 'rejected',
        status,
        code,
        retryable,
        ...(retryAfterSeconds !== undefined && { retryAfterSeconds }),
      };
    }
  }
  return { kind: 'unexpected-response', status };
}

function parseSeconds(value: string | null): number | undefined {
  return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
