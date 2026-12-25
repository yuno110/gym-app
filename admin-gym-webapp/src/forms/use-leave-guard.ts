import { useId, useLayoutEffect } from 'react'
import { useLeaving, type KeptAt } from './leave-state'

/**
 * 저장하지 않은 입력을 두고 나갈 때 묻게 한다. 메뉴, 센터 전환, 뒤로 가기, 로그아웃에서 묻고
 * 새로고침과 탭 닫기는 브라우저가 묻는다. 처리 중에 나가는 것은 useCommand만 써도 묻는다.
 *
 * dirty에는 폼의 formState.isDirty를, sending에는 그 입력을 보내는 변경이 처리 중인지를 준다.
 * 저장이 끝나 다른 화면으로 옮길 때는 leaveNow로 감싸 묻지 않게 한다.
 * 입력을 맡아 두어 어떤 주소로 가면 그대로 남는다면 그 주소인지 답하는 함수를 keptAt에 준다. 그릴 때마다 새로 만들지 않는다.
 *
 *   useLeaveGuard(formState.isDirty, save.state.kind === 'running')
 *   leaveNow(() => void navigate(path))
 */
export function useLeaveGuard(dirty: boolean, sending = false, keptAt?: KeptAt) {
  const id = useId()
  useLayoutEffect(() => {
    if (!dirty) return
    useLeaving.setState(({ inputs }) => ({ inputs: [...inputs, { id, sending, keptAt }] }))
    return () => useLeaving.setState(({ inputs }) => ({ inputs: inputs.filter((input) => input.id !== id) }))
  }, [id, dirty, sending, keptAt])
}

/** 한 번만 보이는 임시 비밀번호를 두고 나갈 때 묻게 한다. TemporaryPasswordDialog가 쓴다. */
export function useSecretGuard(shown: boolean) {
  const id = useId()
  useLayoutEffect(() => {
    if (!shown) return
    useLeaving.setState(({ inputs }) => ({ inputs: [...inputs, { id, sending: false, secret: true }] }))
    return () => useLeaving.setState(({ inputs }) => ({ inputs: inputs.filter((input) => input.id !== id) }))
  }, [id, shown])
}
