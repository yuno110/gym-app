import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { adminCenters, getPlatformCenter } from '../../../contracts/generated/admin/sdk.gen.js'
import { callApi } from '@/api/client'
import { errorHandling } from '@/api/errors'
import type { CommandState } from '@/command/use-command'
import { updateCenterStatus } from '@/session/entry'
import { restartEntry } from '@/session/refresh'
import { updateChosenCenter } from './center-selection'
import { canWrite, useCenterScope, type CenterScope } from './scope'

export type SuspendedCheck =
  /** 그사이 센터가 정지돼 직원이 바꿀 수 없다. 입력을 남기고 정지라고 알린다. 앱 관리자에게는 나오지 않는다. */
  | 'suspended'
  /** 정지 때문이 아니다. 화면이 단계 문서에 적힌 조회를 다시 읽고 새로 확인받는다. */
  | 'active'
  /** 확인하지 못했다. 정지라고도 아니라고도 말하지 않는다. 바꾸는 것을 미루고 다시 확인하게 한다. */
  | 'unknown'
  /** 세션이나 센터가 바뀌었거나 이 센터를 볼 수 없게 됐다. 화면은 아무것도 하지 않는다. */
  | 'left'

/**
 * 변경이 409 STATE_CHANGED로 거절된 뒤 센터가 정지됐는지 확인한다. 변경은 다시 보내지 않는다.
 * 읽은 정지 여부를 세션의 소속이나 고른 센터에 맞추므로 canWrite와 상단 안내가 함께 바뀐다.
 * 화면은 내려가지 않고 적던 입력도 남는다. recheckCenters와 checkEntry는 화면을 내리므로 여기에 쓰지 않는다.
 * 화면은 useSuspendedCheck로 쓴다.
 */
export async function checkSuspended(center: Pick<CenterScope, 'centerId' | 'byAppAdmin'>): Promise<SuspendedCheck> {
  const { centerId, byAppAdmin } = center
  const drop = { dropOnCenterChange: true }
  const read = byAppAdmin
    ? await callApi((options) => getPlatformCenter({ ...options, path: { centerId } }), drop)
    : await callApi((options) => adminCenters(options), drop)
  if (read.kind === 'stale') return 'left'
  if (read.kind === 'rejected' && errorHandling(read.code) === 'recheck-access') return leave()
  if (read.kind !== 'success') return 'unknown'

  let centerStatus: CenterScope['centerStatus']
  if (Array.isArray(read.data)) {
    // 직원의 소속은 하나여야 한다. 사라졌거나 늘었으면 첫 화면의 갈래부터 다시 한다.
    const [found, more] = read.data
    if (more || found?.centerId !== centerId) return leave()
    updateCenterStatus(found)
    centerStatus = found.centerStatus
  } else {
    updateChosenCenter([read.data])
    centerStatus = read.data.centerStatus
  }
  return canWrite({ centerStatus, byAppAdmin }) ? 'active' : 'suspended'
}

function leave() {
  restartEntry()
  return 'left' as const
}

type Check = {
  /** 이 state에 대한 답이다. state가 바뀌면 끝난 답은 거둔다. */
  about: CommandState
  result: SuspendedCheck | 'checking'
  /** "다시 확인"을 눌러 다시 묻는 중 */
  rechecking: boolean
}

/**
 * useCommand의 state가 409 STATE_CHANGED로 거절되면 바로 정지부터 확인한다. 거절마다 한 번이다.
 * result는 그런 거절이 아니면 null, 확인하는 동안 checking이다. 문구는 suspendedNotice가 준다.
 *
 * 답을 받기 전에는 안내를 거두거나 창을 닫아도 checking과 unknown이 남는다. blocks가 true인 동안 여는 버튼을 막고,
 * 창 밖에도 안내를 보여 "다시 확인"을 누를 수 있게 한다.
 *
 * 센터 화면에서 쓴다. 센터 밖 화면은 물을 센터가 없어 묻지 않고 active다. 그 화면은 자기 조회로 정지를 확인한다.
 *
 *   const check = useSuspendedCheck(command.state)
 */
export function useSuspendedCheck(state: CommandState) {
  const { centerId, byAppAdmin } = useCenterScope() ?? {}
  const [check, setCheck] = useState<Check | null>(null)
  if (state.kind === 'rejected' && errorHandling(state.code) === 'reread' && check?.about !== state) {
    setCheck({ about: state, result: centerId === undefined ? 'active' : 'checking', rechecking: false })
  }
  const latest = useRef(state)
  useLayoutEffect(() => {
    latest.current = state
  })

  const asking = check?.result === 'checking' ? check : null
  useEffect(() => {
    if (!asking || centerId === undefined || byAppAdmin === undefined) return
    let old = false
    void checkSuspended({ centerId, byAppAdmin }).then((result) => {
      // 기다리는 사이 창을 닫았어도 답을 볼 수 있게 지금의 state에 잇는다.
      if (!old) setCheck({ about: latest.current, result, rechecking: false })
    })
    return () => {
      old = true
    }
  }, [asking, centerId, byAppAdmin])

  const again = useCallback(
    () => setCheck((now) => (now?.result === 'unknown' ? { ...now, result: 'checking', rechecking: true } : now)),
    [],
  )
  const blocks = check?.result === 'checking' || check?.result === 'unknown'
  return {
    result: check && (blocks || check.about === state) ? check.result : null,
    /** unknown일 때의 "다시 확인" */
    again,
    rechecking: check?.rechecking ?? false,
    /** 정지됐는지 아직 모른다. 같은 화면의 변경을 다시 열지 않는다. */
    blocks,
  }
}
