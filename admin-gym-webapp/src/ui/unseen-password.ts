import { create } from 'zustand'
import { currentCredential, useSession } from '@/session/session'

// 만들거나 초기화하거나 재활성화했지만 임시 비밀번호를 보이지 못한 계정. 하는 중에 화면을 떠났거나, 응답이 끊겨 서버에 물어 안 때다.
// 임시 비밀번호는 다시 받을 수 없으므로 목록 위에 알려 초기화하게 한다. 아이디만 메모리에 두고 새로고침하면 사라진다.

/** 무엇을 하다 임시 비밀번호가 생겼는지 */
export type UnseenBy = 'issued' | 'reset' | 'reactivated'

type Unseen = {
  /** 한 직원의 계정. 다른 계정이 로그인하면 버린다. */
  by: string | undefined
  /** 코치의 센터. 최고 관리자 계정은 센터 밖의 목록 하나에서 다루므로 null이다. */
  centerId: string | null
  loginId: string
  how: UnseenBy
}

export const useUnseen = create<{ list: readonly Unseen[] }>()(() => ({ list: [] }))

useSession.subscribe(() => {
  const now = currentCredential()?.accountId
  const { list } = useUnseen.getState()
  if (now && list.some(({ by }) => by !== now)) useUnseen.setState({ list: list.filter(({ by }) => by === now) })
})

const without = (list: readonly Unseen[], centerId: string | null, loginId: string) =>
  list.filter((it) => !(it.centerId === centerId && it.loginId === loginId))

/** 누른 때의 계정을 적어 두고, 부르면 알릴 것에 더하는 함수를 준다. 부를 때 다른 계정이면 더하지 않는다. */
export function keepUnseen(centerId: string | null, loginId: string, how: UnseenBy) {
  const by = currentCredential()?.accountId
  return () => {
    if (currentCredential()?.accountId !== by) return
    useUnseen.setState(({ list }) => ({ list: [...without(list, centerId, loginId), { by, centerId, loginId, how }] }))
  }
}

/** 임시 비밀번호를 보였거나 안내를 읽었다. */
export const dropUnseen = (centerId: string | null, loginId: string) =>
  useUnseen.setState(({ list }) => ({ list: without(list, centerId, loginId) }))

/** 이 센터의 코치 가운데 임시 비밀번호를 보이지 못한 것. null이면 최고 관리자다. */
export const useUnseenPasswords = (centerId: string | null) =>
  useUnseen(({ list }) => list).filter((it) => it.centerId === centerId)
