import { client } from '../../../contracts/generated/member/client.gen';
import { parseBaseUrl } from './base-url';
import { toApiResult, type ApiResult } from './result';
import { withTimeout } from './timeout';

// EXPO_PUBLIC_ 값은 번들을 만들 때 글자로 바뀌므로 process.env.이름을 그대로 적어야 한다.
client.setConfig({
  baseUrl: parseBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL, 'EXPO_PUBLIC_API_BASE_URL', 8080),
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
  return withTimeout(async (signal) => {
    const result = await send(signal);
    return toApiResult(result, signal.aborted);
  }, cancelled);
}
