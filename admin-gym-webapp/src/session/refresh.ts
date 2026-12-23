import { adminRefresh } from '../../../contracts/generated/admin/sdk.gen.js'
import type { Access } from '../../../contracts/generated/admin/types.gen.js'
import { errorHandling, isSessionInvalid } from '@/api/errors'
import type { Reply } from '@/api/result'
import { ADMIN_REQUEST } from '@/api/send'
import { sendWithCookieLock } from './cookie-lock'
import { beginSession, currentCredential, updateCredential, useSession } from './session'

export type RefreshResult =
  | { kind: 'refreshed' }
  /** 다른 탭에서 다른 계정으로 로그인했다. 이미 새 세션으로 바꾸고 갈래를 다시 시작했다. */
  | { kind: 'account-changed' }
  /** 401. 서버에 세션이 없다. 끝내는 일은 부른 쪽이 한다. */
  | { kind: 'ended' }
  /** 세션이 살아 있는지 모른다. 끝내지 않는다. */
  | { kind: 'failed'; reason: 'unavailable' | 'no-response' | 'error' }
  /** 기다리는 동안 세션이 바뀌어 결과를 버렸다. */
  | { kind: 'stale' }

let inFlight: { sessionNo: number; promise: Promise<RefreshResult> } | null = null

let recheckEntry = () => {}

/** 계정이 바뀌었을 때 갈래를 다시 할 함수. entry.ts가 넣는다(두 파일이 서로를 가져오지 않게 한다). */
export function onAccountChanged(handler: () => void) {
  recheckEntry = handler
}

/** 이 탭에서 진행 중인 갱신 */
export function pendingRefresh(): Promise<RefreshResult> | undefined {
  return inFlight?.promise
}

/** 접근 토큰을 갱신한다. 여러 곳에서 함께 불러도 요청은 하나다. 화면은 직접 부르지 않는다. */
export function refreshAccess(): Promise<RefreshResult> {
  const { sessionNo } = useSession.getState()
  if (inFlight?.sessionNo === sessionNo) return inFlight.promise

  const promise = sendWithCookieLock(({ signal }) => adminRefresh({ signal, headers: ADMIN_REQUEST }))
    .then((reply) => applyRefresh(reply, sessionNo))
    .finally(() => {
      if (inFlight?.promise === promise) inFlight = null
    })
  inFlight = { sessionNo, promise }
  return promise
}

function applyRefresh(reply: Reply<Access>, sessionNo: number): RefreshResult {
  if (useSession.getState().sessionNo !== sessionNo) return { kind: 'stale' }
  if (isSessionInvalid(reply)) return { kind: 'ended' }
  if (reply.kind === 'no-response') return { kind: 'failed', reason: 'no-response' }
  if (reply.kind !== 'success') {
    const busy = reply.kind === 'rejected' && errorHandling(reply.code) === 'try-later'
    return { kind: 'failed', reason: busy ? 'unavailable' : 'error' }
  }

  const before = currentCredential()
  if (before?.accountId === reply.data.accountId) {
    updateCredential(reply.data)
    return { kind: 'refreshed' }
  }
  beginSession(reply.data, 'reload')
  if (!before) return { kind: 'refreshed' }
  recheckEntry()
  return { kind: 'account-changed' }
}
