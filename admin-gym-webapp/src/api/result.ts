/** 서버 호출의 결과. 화면은 kind로 갈라서 처리한다. */
export type ApiResult<T> =
  | Reply<T>
  /** 보내기 전이나 보낸 뒤 세션이나 센터가 바뀌었거나 이 호출 때문에 세션이 끝났다. 버리고 아무것도 그리지 않는다. */
  | { kind: 'stale' }

/** 한 번 보낸 호출의 결과 */
export type Reply<T> =
  | { kind: 'success'; data: T }
  /** 서버가 약속된 오류 봉투로 거절했다. */
  | Rejected
  /** 응답을 끝까지 받지 못했다. 변경이었다면 서버가 처리했는지 알 수 없다. */
  | { kind: 'no-response'; reason: 'network' | 'timeout' }
  /** 응답은 왔지만 우리 서버의 봉투가 아니다. 성공이나 빈 목록으로 보지 않는다. */
  | { kind: 'unexpected'; status: number }

export type Rejected = {
  kind: 'rejected'
  status: number
  code: string
  retryable: boolean
  /** 서버가 Retry-After를 숫자로 준 때만 있다. */
  retryAfterSeconds?: number
}

/** SDK 결과 가운데 판정에 쓰는 부분 */
export type SdkResult<T> = {
  data?: { data: T }
  error?: unknown
  response?: { status: number; headers: { get(name: string): string | null } }
}

/** SDK 결과를 나눈다. SDK가 돌려준 Request와 Response는 밖으로 내보내지 않는다. */
export function toReply<T>(sdk: SdkResult<T>, timedOut: boolean): Reply<T> {
  const { error, response } = sdk
  const body: unknown = sdk.data

  if (timedOut) return { kind: 'no-response', reason: 'timeout' }
  // SyntaxError는 끝까지 받은 본문이 JSON이 아니라는 뜻이고, 나머지 Error는 받다가 끊긴 것이다.
  if (!response || (error instanceof Error && !(error instanceof SyntaxError))) {
    return { kind: 'no-response', reason: 'network' }
  }

  const { status } = response
  if (isObject(body) && body.ok === true && 'data' in body) {
    return { kind: 'success', data: body.data as T }
  }
  if (isObject(error) && error.ok === false && isObject(error.error)) {
    const { code, retryable } = error.error
    if (typeof code === 'string' && typeof retryable === 'boolean') {
      const retryAfterSeconds = parseSeconds(response.headers.get('Retry-After'))
      return {
        kind: 'rejected',
        status,
        code,
        retryable,
        ...(retryAfterSeconds !== undefined && { retryAfterSeconds }),
      }
    }
  }
  return { kind: 'unexpected', status }
}

function parseSeconds(value: string | null): number | undefined {
  return value !== null && /^\d+$/.test(value) ? Number(value) : undefined
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
