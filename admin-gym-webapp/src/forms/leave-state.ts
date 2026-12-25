import type { Path } from 'react-router'
import { create } from 'zustand'
import { useCommands } from '@/command/command-store'
import { useSession } from '@/session/session'

export type KeptAt = (to: Path) => boolean

type LeaveState = {
  /** 저장하지 않은 입력이 있는 화면. sending이면 그 입력을 지금 보내고 있다. keptAt은 그 주소로 가면 입력이 남는지다. secret이면 입력이 아니라 한 번만 보이는 임시 비밀번호다. */
  inputs: readonly { id: string; sending: boolean; keptAt?: KeptAt; secret?: true }[]
  /** 센터 전환이나 로그아웃을 하려다 물은 것. 나가기를 누르면 go를 한다. 주소를 옮기다 물은 것은 LeaveDialog가 갖는다. */
  asked: { go: () => void } | null
  /** 나갈지 물은 횟수 */
  times: number
}

export const useLeaving = create<LeaveState>()(() => ({ inputs: [], asked: null, times: 0 }))

/**
 * 부른 뒤로 나갈지 물은 적이 있는지 나중에 묻는 함수. 저장을 누르고 답을 기다렸다가 확인창을 여는 화면이 쓴다.
 * 물었으면 확인창을 열지 않는다. 묻는 창 위에 겹치거나 떠나는 화면에 뜬다. 머물기를 골랐으면 저장을 다시 누른다.
 */
export function watchLeaving() {
  const { times } = useLeaving.getState()
  return () => useLeaving.getState().times !== times
}

/** 지금 보내고 있는 입력과 임시 비밀번호 말고 저장하지 않은 입력이 또 있는지. 나가면 그것도 사라진다. */
export const hasOtherInput = ({ inputs }: LeaveState) => inputs.some(({ sending, secret }) => !sending && !secret)

/** 나가면 임시 비밀번호를 다시 볼 수 없는지 */
export const losesPassword = ({ inputs }: LeaveState) => inputs.some(({ secret }) => secret)

/** leaveNow로 나가는 중이라 묻지 않는다. */
let passing = false

/** 처리 중인 변경이 하나라도 있는지. 이미 떠난 화면의 것도 센다. */
export const hasRunning = ({ entries }: ReturnType<typeof useCommands.getState>) =>
  entries.some(({ phase }) => phase === 'running')

/** 지금 화면에서 누른 변경이 처리 중인지. 떠난 화면의 것은 떠날 때 이미 물었다. */
export const hasRunningHere = ({ entries }: ReturnType<typeof useCommands.getState>) =>
  entries.some(({ phase, notify }) => phase === 'running' && notify !== undefined)

/** 지금 화면을 떠나기 전에 물어야 하는지. 세션이 끝났거나 권한을 다시 확인하러 갈 때는 묻지 않는다. to는 갈 주소다. */
export const mustAsk = (to?: Path) =>
  !passing &&
  useSession.getState().view.phase === 'ready' &&
  (useLeaving.getState().inputs.some(({ keptAt }) => !(to && keptAt?.(to))) || hasRunningHere(useCommands.getState()))

/** 물을 것이 있으면 먼저 묻고, 나가기를 고르면 go를 한다. 없으면 바로 한다. */
export function askToLeave(go: () => void) {
  if (mustAsk()) useLeaving.setState({ asked: { go } })
  else go()
}

/**
 * 묻지 않고 나간다. 사용자가 나가기를 골랐거나, 저장이 끝나 지킬 입력이 없을 때 쓴다.
 * go 안에서 바로 부른 navigate(주소)만 묻지 않는다. 기다렸다가 부르거나 navigate(-1)로 돌아가면 묻는다.
 */
export function leaveNow(go: () => void) {
  passing = true
  try {
    go()
  } finally {
    passing = false
  }
}
