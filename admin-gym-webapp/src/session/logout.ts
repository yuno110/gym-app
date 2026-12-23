import { adminLogout } from '../../../contracts/generated/admin/sdk.gen.js'
import { isSessionInvalid } from '@/api/errors'
import { ADMIN_REQUEST } from '@/api/send'
import { sendWithCookieLock } from './cookie-lock'
import { pendingRefresh, refreshAccess } from './refresh'
import { currentCredential, endSession, failLogout } from './session'

/** failed면 로그아웃됐는지 알 수 없다. "다시 시도"는 logout()을 다시 부르면 된다. */
export type LogoutResult = 'signed-out' | 'failed' | 'account-changed'

let inFlight: Promise<LogoutResult> | null = null

/** 로그아웃한다. 연타해도 한 번만 한다. 화면 상태는 useSession의 view로 나온다. */
export function logout(): Promise<LogoutResult> {
  inFlight ??= run().finally(() => {
    inFlight = null
  })
  return inFlight
}

async function run(): Promise<LogoutResult> {
  // 누를 때 있던 토큰이 사라지면 다른 호출이 이 세션을 끝낸 것이다. 이어서 보내면 토큰 없이
  // 갱신해, 그사이 다른 탭에서 로그인한 계정의 토큰을 받아 그 계정을 로그아웃한다.
  const signedIn = currentCredential() !== null
  const endedElsewhere = () => signedIn && currentCredential() === null

  // 진행 중인 갱신이 다른 계정을 가져오면 그 계정을 로그아웃하지 않는다.
  const pending = await pendingRefresh()
  if (pending?.kind === 'account-changed') return 'account-changed'
  // 서버에 세션이 없다. 로그아웃을 보내면 그사이 다른 탭에서 로그인한 계정을 끝낼 수 있다.
  if (pending?.kind === 'ended' || endedElsewhere()) return finish()

  const restricted = currentCredential()?.restricted
  const first = await sendLogout()
  if (first.kind === 'success') return finish()
  if (!isSessionInvalid(first)) return fail()
  if (restricted || endedElsewhere()) return finish()

  // 여기서는 잠금이 풀려 있다. 갱신은 언제나 잠금 밖에서 한다.
  const refreshed = await refreshAccess()
  if (refreshed.kind === 'account-changed') return 'account-changed'
  if (refreshed.kind === 'ended') return finish()
  if (refreshed.kind === 'failed') return fail()
  // 그사이 다른 호출이 세션을 끝냈다면 로그아웃된 것이고, 새 세션이 시작됐다면 건드리지 않는다.
  if (refreshed.kind === 'stale') return currentCredential() ? 'account-changed' : finish()

  const second = await sendLogout()
  return second.kind === 'success' || isSessionInvalid(second) ? finish() : fail()
}

function sendLogout() {
  return sendWithCookieLock((options) => adminLogout({ ...options, headers: ADMIN_REQUEST }))
}

function finish(): LogoutResult {
  endSession('none')
  return 'signed-out'
}

function fail(): LogoutResult {
  failLogout()
  return 'failed'
}
