import { client } from '../../../contracts/generated/member/client.gen';
import { parseBaseUrl } from './base-url';
import { toApiResult, type ApiResult } from './result';

// 서버는 DB 처리를 최대 10초 기다린 뒤 503을 준다. 그 답을 받을 수 있게 조금 더 기다린다.
const TIMEOUT_MS = 15_000;

// EXPO_PUBLIC_ 값은 번들을 만들 때 글자로 바뀌므로 process.env.이름을 그대로 적어야 한다.
client.setConfig({
  baseUrl: parseBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL),
  parseAs: 'json',
});

/**
 * 모든 SDK 호출이 거치는 곳. 시간 제한을 걸고 결과를 ApiResult로 바꾼다.
 * 조회는 기다릴 필요가 없어졌을 때 끊을 수 있게 cancelled를 준다. 그 결과는 아무도 쓰지 않는다.
 */
export async function callApi<T>(
  send: (signal: AbortSignal) => Promise<Parameters<typeof toApiResult<T>>[0]>,
  cancelled?: AbortSignal,
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  if (cancelled?.aborted) abort();
  cancelled?.addEventListener('abort', abort);
  try {
    const result = await send(controller.signal);
    return toApiResult(result, controller.signal.aborted);
  } finally {
    clearTimeout(timer);
    cancelled?.removeEventListener('abort', abort);
  }
}
