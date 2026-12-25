import { adminCenters, adminMe } from '../../../contracts/generated/admin/sdk.gen.js'
import type { Access, Center } from '../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { callApi } from '@/api/client'
import { isAccessDenied } from '@/api/errors'
import { dropCenterQueries } from '@/lib/query'
import { onEntryRestart, pendingRefresh, refreshAccess, restartEntry } from './refresh'
import { beginSession, currentCredential, endSession, setView, useSession, type EntryOrigin, type SessionView } from './session'

let starting: Promise<void> | null = null

/** 앱이 열릴 때 부른다. 남아 있는 로그인을 갱신으로 이어 간다. StrictMode가 두 번 불러도 한 번만 한다. */
export function startSession(): Promise<void> {
  starting ??= checkEntry()
  return starting
}

/** 로그인이나 번호 확인에 성공했을 때 부른다. 결과는 useSession의 view로 나온다. */
export async function enterSession(access: Access): Promise<void> {
  beginSession(access, 'login')
  if (!access.passwordChangeRequired) await checkEntry()
}

/** 본인과 소속을 확인해 갈래를 정한다. 확인에 실패한 뒤의 "다시 시도"와 403을 받은 때에도 부른다. */
export async function checkEntry(): Promise<void> {
  const { view } = useSession.getState()
  const origin = 'origin' in view ? view.origin : 'reload'
  if (view.phase !== 'starting') setView({ phase: 'checking', origin, target: 'account' })

  if (!currentCredential()) {
    const refreshed = await refreshAccess()
    if (refreshed.kind === 'ended') return endSession('none')
    if (refreshed.kind === 'failed') return setView({ phase: 'check-failed', origin, target: 'account' })
    if (refreshed.kind !== 'refreshed' || currentCredential()?.restricted) return
  }

  const me = await callApi((options) => adminMe(options))
  if (me.kind === 'stale') return
  if (me.kind !== 'success') return setView({ phase: 'check-failed', origin, target: 'account' })

  // 앱 관리자에게는 소속이 없다. 빈 배열을 미배정으로 읽지 않게 부르지 않는다.
  const { loginId, isAppAdmin } = me.data
  if (isAppAdmin) {
    return setView({ phase: 'ready', loginId, isAppAdmin, centers: [], home: '/platform/centers' })
  }

  setView({ phase: 'checking', origin, target: 'centers', loginId })
  await checkCenters(loginId, origin)
}

/** 직원의 소속만 다시 확인한다. 담당 센터 안내의 "다시 확인"과 "다시 시도"가 부른다. */
export async function recheckCenters(): Promise<void> {
  const { view } = useSession.getState()
  if (!('loginId' in view)) return
  // 앱 관리자의 소속은 늘 비어 있어, 확인하면 센터 없는 직원이 된다.
  if (view.phase === 'ready' && view.isAppAdmin) return
  // 담당 센터가 없다는 화면은 확인하는 동안에도 그대로 둔다. 나머지는 확인하는 중으로 바꾼다.
  const staysOpen = view.phase === 'ready' && view.centers.length === 0
  if (!staysOpen) setView({ phase: 'checking', origin: 'reload', target: 'centers', loginId: view.loginId })
  await checkCenters(view.loginId, 'reload')
}

async function checkCenters(loginId: string, origin: EntryOrigin) {
  const centers = await callApi((options) => adminCenters(options))
  if (centers.kind === 'stale') return
  if (centers.kind !== 'success') return setView({ phase: 'check-failed', origin, target: 'centers', loginId })
  setView({ phase: 'ready', loginId, isAppAdmin: false, centers: centers.data, home: staffHome(centers.data) })
}

/**
 * 되살아난 화면이 지금 로그인한 계정과 센터의 것인지 확인한다. 화면을 내리지 않아 적던 입력이 남는다. RestoredCheck만 부른다.
 * 앞에 받은 접근 토큰은 다른 탭에서 계정이 바뀌어도 만료될 때까지 앞 계정으로 답한다. 모든 탭이 함께 쓰는 쿠키로 갱신해 본다.
 *
 * same이면 화면을 다시 보인다. left면 세션이 끝났거나 갈래부터 다시 하는 중이라 앞 화면이 이미 없다. failed면 모른다.
 */
export async function checkRestored(): Promise<'same' | 'left' | 'failed'> {
  const { sessionNo } = useSession.getState()
  // 떠나기 전에 보낸 갱신의 답은 그때의 계정이다.
  await pendingRefresh()
  if (useSession.getState().sessionNo !== sessionNo) return 'left'
  const refreshed = await refreshAccess()
  if (refreshed.kind === 'failed') return 'failed'
  if (refreshed.kind === 'ended') endSession('expired')
  if (refreshed.kind !== 'refreshed') return 'left'

  const { view } = useSession.getState()
  if (view.phase !== 'ready') return 'left'
  // 앱 관리자가 고른 센터는 탭마다 따로라 그사이 바뀌지 않는다.
  if (view.isAppAdmin) return 'same'
  const centers = await callApi((options) => adminCenters(options))
  if (centers.kind === 'stale') return 'left'
  if (centers.kind === 'success' && isSameAccess(view.centers, centers.data)) {
    // 정지 여부와 이름은 새로 읽은 것에 맞춘다.
    setView({ ...view, centers: centers.data })
    return 'same'
  }
  if (centers.kind !== 'success' && !isAccessDenied(centers)) return 'failed'
  dropCenterQueries()
  restartEntry()
  return 'left'
}

/** 볼 수 있는 센터와 그 안에서 할 수 있는 일이 같은지 */
function isSameAccess(before: Center[], now: Center[]): boolean {
  const access = (centers: Center[]) =>
    centers.map(({ centerId, role, permissions }) => [centerId, role, ...[...permissions].sort()].join()).sort().join(' ')
  return access(before) === access(now)
}

/** 읽은 소속에서 센터의 정지 여부만 맞춘다. 확인하는 중으로 바꾸지 않아 화면과 적던 입력이 그대로다. */
export function updateCenterStatus({ centerId, centerStatus, statusVersion }: Center) {
  const { view } = useSession.getState()
  if (view.phase !== 'ready') return
  const centers = view.centers.map((it) => (it.centerId === centerId ? { ...it, centerStatus, statusVersion } : it))
  setView({ ...view, centers })
}

/** 소속이 없거나 둘 이상이면 임의로 고르지 않는다. 어느 쪽인지는 /no-center가 centers의 수로 가른다. */
function staffHome(centers: Center[]): string {
  const [center] = centers
  if (!center || centers.length > 1) return '/no-center'
  return `/centers/${center.centerId}/${allows(center, 'schedule_read') ? 'classes' : 'dashboard'}`
}

/** 갈래가 정한 주소. 아직 정해지지 않았거나 지금 화면에 머물러야 하면 null이다. */
export function entryPath(view: SessionView): string | null {
  switch (view.phase) {
    case 'signed-out':
      return '/login'
    case 'restricted':
      return '/initial-password'
    case 'ready':
      return view.home
    default:
      return null
  }
}

onEntryRestart(() => void checkEntry())
