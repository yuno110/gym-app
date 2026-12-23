import { create } from 'zustand'
import type { Access, Center } from '../../../contracts/generated/admin/types.gen.js'
import { queryClient } from '@/lib/query'

/** 로그인 직후인지, 새로고침 등으로 이어 온 것인지. 확인에 실패했을 때 보일 화면이 다르다. */
export type EntryOrigin = 'login' | 'reload'

/** 로그인 화면이 보일 안내를 가른다. none이면 안내가 없다. */
export type SignedOutReason =
  | 'none'
  /** 쓰던 중에 세션이 끝났다. */
  | 'expired'
  /** 새 비밀번호를 정하기 전에 임시 비밀번호 세션이 끝났다. 임시 비밀번호를 다시 받아야 한다. */
  | 'temporary-expired'
  /** 임시 비밀번호를 바꿔 서버가 세션을 끝냈다. */
  | 'password-changed'
  /** 그사이 계정 상태가 바뀌어 임시 비밀번호를 바꾸지 못했다. */
  | 'password-not-changed'

/**
 * 무엇을 확인하는지. account면 누구인지도 모르므로 역할을 단정하지 않는다.
 * centers면 센터 직원인 것까지 알고 소속만 모른다.
 */
type EntryCheck = { target: 'account' } | { target: 'centers'; loginId: string }

export type SessionView =
  | { phase: 'starting' }
  | { phase: 'signed-out'; reason: SignedOutReason }
  /** 임시 비밀번호로 로그인했다. 새 비밀번호 정하기와 로그아웃만 된다. */
  | { phase: 'restricted' }
  /** 본인과 소속을 확인하는 중이거나 확인하지 못했다. */
  | ({ phase: 'checking' | 'check-failed'; origin: EntryOrigin } & EntryCheck)
  /** home은 로그인 뒤 갈래가 정한 첫 화면의 주소다. */
  | { phase: 'ready'; loginId: string; isAppAdmin: boolean; centers: Center[]; home: string }
  /** 로그아웃됐는지 알 수 없다. 토큰만 남아 있고 logout()을 다시 부를 수 있다. */
  | { phase: 'logout-failed' }

type Credential = { accessToken: string; accountId: string; restricted: boolean }

/** 접근 토큰은 이 변수에만 둔다. 상태나 브라우저 저장소에 넣지 않고 로그에 남기지 않는다. */
let credential: Credential | null = null

/** 화면이 읽는 세션 상태. 바꾸는 것은 session 폴더의 함수만 한다. */
export const useSession = create<{
  /** 로그인, 로그아웃, 계정 바뀜마다 오른다. 조회 키에 넣고, 늦게 온 응답을 버리는 데 쓴다. */
  sessionNo: number
  view: SessionView
}>()(() => ({ sessionNo: 0, view: { phase: 'starting' } }))

export function currentCredential(): Readonly<Credential> | null {
  return credential
}

export function setView(view: SessionView) {
  useSession.setState({ view })
}

/** 새 세션을 시작한다. 본인과 소속은 checkEntry가 이어서 확인한다. */
export function beginSession(access: Access, origin: EntryOrigin) {
  updateCredential(access)
  changeSession(access.passwordChangeRequired ? { phase: 'restricted' } : { phase: 'checking', origin, target: 'account' })
}

/** 같은 계정의 새 토큰으로 바꾼다. 세션 번호와 화면은 그대로다. */
export function updateCredential(access: Access) {
  credential = {
    accessToken: access.accessToken,
    accountId: access.accountId,
    restricted: access.passwordChangeRequired,
  }
}

/** 세션을 끝낸다. 사용자가 누른 로그아웃이면 이유는 none이다. */
export function endSession(reason: SignedOutReason) {
  credential = null
  changeSession({ phase: 'signed-out', reason })
}

/** 로그아웃됐는지 모를 때. 다시 시도할 수 있게 토큰만 남긴다. */
export function failLogout() {
  changeSession({ phase: 'logout-failed' })
}

function changeSession(view: SessionView) {
  // 화면 자료를 지운다. 고른 센터는 center-selection.ts가 세션 번호를 보고 스스로 버린다.
  void queryClient.cancelQueries()
  queryClient.clear()
  useSession.setState(({ sessionNo }) => ({ sessionNo: sessionNo + 1, view }))
}
