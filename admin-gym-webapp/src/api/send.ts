import { client } from '../../../contracts/generated/admin/client.gen.js'
import { currentCredential } from '@/session/session'
import { parseBaseUrl } from './base-url'
import { toReply, type Reply, type SdkResult } from './result'

// 서버는 DB 문장을 10초까지 기다린 뒤 503을 준다. 그 답을 받을 수 있게 더 기다린다.
const TIMEOUT_MS = 15_000

client.setConfig({
  baseUrl: parseBaseUrl(import.meta.env.VITE_API_BASE_URL),
  credentials: 'include',
  parseAs: 'json',
})

/** /auth/ 아래의 POST와 PUT에 꼭 붙이는 헤더 */
export const ADMIN_REQUEST = { 'X-Admin-Request': '1' } as const

/** SDK 함수를 부르는 함수. 받은 값을 SDK에 그대로 펼쳐 넣는다. 토큰을 쓰지 않는 호출은 auth만 빼고 넣는다. */
export type Send<T> = (options: { auth?: string; signal: AbortSignal; keepalive: boolean }) => Promise<SdkResult<T>>

/**
 * 지금 토큰으로 한 번만 보낸다. 갱신하지 않는다. 화면은 이것 대신 callApi를 쓴다.
 * keepalive면 화면이 닫혀도 브라우저가 요청을 끝까지 보내고 응답의 쿠키를 저장한다.
 */
export async function sendOnce<T>(send: Send<T>, { keepalive = false } = {}): Promise<Reply<T>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const sdk = await send({ auth: currentCredential()?.accessToken, signal: controller.signal, keepalive })
    return toReply(sdk, controller.signal.aborted)
  } finally {
    clearTimeout(timer)
  }
}
