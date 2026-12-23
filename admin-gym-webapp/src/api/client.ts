import { useCenterSelection } from '@/access/center-selection'
import { refreshAccess } from '@/session/refresh'
import { currentCredential, endSession, useSession } from '@/session/session'
import { isSessionInvalid, TEMPORARILY_UNAVAILABLE } from './errors'
import type { ApiResult } from './result'
import { sendOnce, type Send } from './send'

/**
 * 서버 호출이 모두 거치는 곳. 접근 토큰이 만료됐으면 갱신하고 그 호출만 한 번 다시 보낸다.
 * 로그인 쿠키를 바꾸는 네 호출(로그인, 번호 확인, 로그아웃, 갱신)만 sendWithCookieLock으로 보낸다.
 *
 *   const result = await callApi((options) => getCenterMember({ ...options, path }))
 *
 * dropOnCenterChange를 주면 보낸 뒤 앱 관리자가 센터를 바꾸거나 나왔을 때도 stale이다. 센터의 조회에 준다.
 */
export async function callApi<T>(
  send: Send<T>,
  { dropOnCenterChange = false }: { dropOnCenterChange?: boolean } = {},
): Promise<ApiResult<T>> {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  const isStale = () => useSession.getState().sessionNo !== sessionNo
  const leftCenter = () => dropOnCenterChange && useCenterSelection.getState().scopeNo !== scopeNo
  const used = currentCredential()

  const first = await sendOnce(send)
  if (isStale()) return { kind: 'stale' }
  // 센터를 떠났어도 401이면 갱신까지는 한다. 세션이 끝났는지는 센터와 관계없다.
  if (!used || !isSessionInvalid(first)) return leftCenter() ? { kind: 'stale' } : first

  if (used.restricted) {
    // 임시 비밀번호 세션은 갱신할 수 없다.
    endSession('temporary-expired')
    return { kind: 'stale' }
  }
  // 기다리는 동안 다른 호출이 이미 갱신했으면 새 토큰으로 바로 다시 보낸다.
  if (currentCredential()?.accessToken === used.accessToken) {
    const refreshed = await refreshAccess()
    if (isStale()) return { kind: 'stale' }
    if (refreshed.kind === 'ended') {
      endSession('expired')
      return { kind: 'stale' }
    }
    // 원래 호출은 401로 거절돼 효과가 없다. 갱신의 응답을 잃었어도 "결과 모름"이 아니다.
    if (refreshed.kind === 'failed') return leftCenter() ? { kind: 'stale' } : TEMPORARILY_UNAVAILABLE
  }

  if (leftCenter()) return { kind: 'stale' }

  const second = await sendOnce(send)
  if (isStale()) return { kind: 'stale' }
  if (isSessionInvalid(second)) {
    endSession('expired')
    return { kind: 'stale' }
  }
  return leftCenter() ? { kind: 'stale' } : second
}
