import { useId, useLayoutEffect } from 'react'
import { useLeaving } from './leave-state'

/**
 * 저장하지 않은 입력을 두고 나갈 때 묻게 한다. 메뉴, 센터 전환, 뒤로 가기, 로그아웃에서 묻고
 * 새로고침과 탭 닫기는 브라우저가 묻는다. 처리 중에 나가는 것은 useCommand만 써도 묻는다.
 *
 * dirty에는 폼의 formState.isDirty를, sending에는 그 입력을 보내는 변경이 처리 중인지를 준다.
 * 저장이 끝나 다른 화면으로 옮길 때는 leaveNow로 감싸 묻지 않게 한다.
 * 입력을 맡아 두어 어느 주소로 가면 그대로 남는다면 그 주소를 keptAt에 준다.
 *
 *   useLeaveGuard(formState.isDirty, save.state.kind === 'running')
 *   leaveNow(() => void navigate(path))
 */
export function useLeaveGuard(dirty: boolean, sending = false, keptAt?: string) {
  const id = useId()
  useLayoutEffect(() => {
    if (!dirty) return
    useLeaving.setState(({ inputs }) => ({ inputs: [...inputs, { id, sending, keptAt }] }))
    return () => useLeaving.setState(({ inputs }) => ({ inputs: inputs.filter((input) => input.id !== id) }))
  }, [id, dirty, sending, keptAt])
}
