import { useCenterSelection } from '@/access/center-selection'
import { refreshAccess } from '@/session/refresh'
import { isLoginChanged } from '@/session/login-mark'
import { currentCredential, endSession, useSession } from '@/session/session'
import { isSessionInvalid, TEMPORARILY_UNAVAILABLE } from './errors'
import type { ApiResult } from './result'
import { sendOnce, type Send } from './send'

/**
 * 서버 호출이 모두 거치는 곳. 접근 토큰이 만료됐으면 갱신하고 그 호출만 한 번 다시 보낸다.
 * 다른 탭에서 로그인했으면 보내기 전에 갱신한다. 계정이 바뀌었으면 보내지 않고 stale이다.
 * 로그인 쿠키를 바꾸는 네 호출만 이것을 거치지 않는다. 로그인과 번호 확인은 sendLogin, 로그아웃과 갱신은 sendWithCookieLock으로 보낸다.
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
  /** 갱신한다. 이 호출을 이어 가지 못하면 대신 돌려줄 결과를 준다. */
  const refresh = async (): Promise<ApiResult<T> | null> => {
    const refreshed = await refreshAccess()
    if (isStale()) return { kind: 'stale' }
    if (refreshed.kind === 'ended') {
      endSession('expired')
      return { kind: 'stale' }
    }
    if (leftCenter()) return { kind: 'stale' }
    // 원래 호출은 보내지 않았거나 401로 거절돼 효과가 없다. 갱신의 응답을 잃었어도 "결과 모름"이 아니다.
    return refreshed.kind === 'failed' ? TEMPORARILY_UNAVAILABLE : null
  }

  // 앞 계정의 토큰도 만료될 때까지 받아들여지므로 모든 탭이 함께 쓰는 쿠키로 갱신해 지금 계정을 안다.
  // 이미 가던 갱신은 그 로그인보다 먼저 나갔을 수 있어, 그 뒤에도 다르면 한 번 더 한다. 임시 비밀번호 세션은 갱신할 수 없다.
  while (currentCredential()?.restricted === false && isLoginChanged()) {
    const stopped = await refresh()
    if (stopped) return stopped
  }
  const used = currentCredential()

  const first = await sendOnce(send)
  if (isStale()) return { kind: 'stale' }
  // 센터를 떠났어도 401이면 갱신까지는 한다. 세션이 끝났는지는 센터와 관계없다.
  if (!used || !isSessionInvalid(first)) return leftCenter() ? { kind: 'stale' } : first

  // 임시 비밀번호 세션은 갱신할 수 없다. 비밀번호를 바꿔도 세션이 사라지므로 끝난 까닭은 화면이 가른다.
  if (used.restricted) return first
  // 기다리는 동안 다른 호출이 이미 갱신했으면 새 토큰으로 바로 다시 보낸다.
  if (currentCredential()?.accessToken === used.accessToken) {
    const stopped = await refresh()
    if (stopped) return stopped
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
