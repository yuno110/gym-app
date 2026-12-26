import { adminRefresh } from '../../../contracts/generated/admin/sdk.gen.js'
import type { Access } from '../../../contracts/generated/admin/types.gen.js'
import type { Need } from '@/access/permissions'
import { errorHandling, isSessionInvalid } from '@/api/errors'
import type { Reply } from '@/api/result'
import { ADMIN_REQUEST } from '@/api/send'
import { readLoginMark, rememberLogin } from './login-mark'
import { sendWithCookieLock } from './cookie-lock'
import { beginSession, currentCredential, updateCredential, useSession, type SessionView } from './session'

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

/** 다시 확인한 뒤 첫 화면 대신 열 센터 화면. 그 업무를 볼 수 없게 됐으면 첫 화면이 열린다. */
export type ReturnTo = {
  /** /centers/{centerId} 아래의 주소 */
  path: string
  need: Need
  /** 그 화면으로 갔을 때 보일 결과 알림. 첫 화면으로 가면 보이지 않는다. */
  notice?: string
  /** 거절된 까닭이 이 권한을 잃은 것이면 대신 열 화면. 알림은 보이지 않는다. */
  lost?: { need: Need; path: string }
}

/** before는 다시 하기 바로 전의 상태다. 확인한 뒤 무엇이 바뀌었는지 견준다. */
type RestartHandler = (returnTo: ReturnTo | undefined, before: SessionView) => void
const restartHandlers = new Set<RestartHandler>()

/**
 * 갈래부터 다시 할 때의 일을 더한다.
 * entry.ts는 본인과 소속을 다시 확인하고, SessionGate는 보던 주소를 떠난다.
 * 돌려주는 함수를 부르면 뺀다.
 */
export function onEntryRestart(handler: RestartHandler): () => void {
  restartHandlers.add(handler)
  return () => {
    restartHandlers.delete(handler)
  }
}

/** 갈래부터 다시 한다. 갱신이 다른 계정을 가져왔을 때와 조회가 403으로 거절됐을 때 부른다. */
export function restartEntry(returnTo?: ReturnTo) {
  const { view } = useSession.getState()
  for (const handle of restartHandlers) handle(returnTo, view)
}

/** 이 탭에서 진행 중인 갱신 */
export function pendingRefresh(): Promise<RefreshResult> | undefined {
  return inFlight?.promise
}

/** 접근 토큰을 갱신한다. 여러 곳에서 함께 불러도 요청은 하나다. 화면은 직접 부르지 않는다. */
export function refreshAccess(): Promise<RefreshResult> {
  const { sessionNo } = useSession.getState()
  if (inFlight?.sessionNo === sessionNo) return inFlight.promise

  let mark: string | null = null
  const promise = sendWithCookieLock(({ signal, keepalive }) => {
    mark = readLoginMark()
    return adminRefresh({ signal, keepalive, headers: ADMIN_REQUEST })
  })
    .then((reply) => applyRefresh(reply, sessionNo, mark))
    .finally(() => {
      if (inFlight?.promise === promise) inFlight = null
    })
  inFlight = { sessionNo, promise }
  return promise
}

function applyRefresh(reply: Reply<Access>, sessionNo: number, mark: string | null): RefreshResult {
  if (useSession.getState().sessionNo !== sessionNo) return { kind: 'stale' }
  if (isSessionInvalid(reply)) return { kind: 'ended' }
  if (reply.kind === 'no-response') return { kind: 'failed', reason: 'no-response' }
  if (reply.kind !== 'success') {
    const busy = reply.kind === 'rejected' && errorHandling(reply.code) === 'try-later'
    return { kind: 'failed', reason: busy ? 'unavailable' : 'error' }
  }

  rememberLogin(mark)
  const before = currentCredential()
  if (before?.accountId === reply.data.accountId) {
    updateCredential(reply.data)
    return { kind: 'refreshed' }
  }
  beginSession(reply.data, 'reload')
  if (!before) return { kind: 'refreshed' }
  restartEntry()
  return { kind: 'account-changed' }
}
