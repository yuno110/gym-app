import type { Reply } from '@/api/result'
import { sendOnce, type Send } from '@/api/send'

/**
 * 로그인 쿠키를 바꾸는 호출(로그인, 번호 확인, 로그아웃, 갱신)을 모든 탭에서 하나씩 보낸다.
 * 이미 쓴 갱신 쿠키를 다시 보내면 서버가 그 세션을 없애기 때문이다.
 *
 * 잠금 안에서는 요청 하나만 보낸다. send 안에서 callApi, refreshAccess, 이 함수를 부르면
 * 자기가 쥔 잠금을 기다리며 멈춘다.
 *
 *   sendWithCookieLock(({ signal }) => adminLogin({ signal, headers: ADMIN_REQUEST, body }))
 */
export function sendWithCookieLock<T>(send: Send<T>): Promise<Reply<T>> {
  return navigator.locks.request('gym-admin-cookie', () => sendOnce(send))
}
