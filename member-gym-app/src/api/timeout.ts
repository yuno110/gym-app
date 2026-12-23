// 서버는 DB 처리를 최대 10초 기다린 뒤 503을 준다. 그 답을 받을 수 있게 조금 더 기다린다.
const TIMEOUT_MS = 15_000;

/**
 * 시간 제한을 걸고 보낸다. 조회는 기다릴 필요가 없어졌을 때 끊을 수 있게 cancelled를 준다.
 * 그 결과는 아무도 쓰지 않는다.
 */
export async function withTimeout<T>(
  send: (signal: AbortSignal) => Promise<T>,
  cancelled?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  if (cancelled?.aborted) abort();
  cancelled?.addEventListener('abort', abort);
  try {
    return await send(controller.signal);
  } finally {
    clearTimeout(timer);
    cancelled?.removeEventListener('abort', abort);
  }
}
