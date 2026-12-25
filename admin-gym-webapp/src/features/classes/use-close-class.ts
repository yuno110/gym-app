import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { getClassRoster, listAdminClasses } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { ClassResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { callApi } from '@/api/client'
import { errorHandling, isAccessDenied } from '@/api/errors'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
import { dropCenterQueries, readAtOf, rereadQueries } from '@/lib/query'
import { restartEntry, type ReturnTo } from '@/session/refresh'
import { showToast } from '@/ui/show-toast'
import { closeClass, CLOSED, closeInput, CLOSE_REREADS, closeTarget, CLOSE_WORDS, needsCloseReason, type CloseTarget } from './close-body'

const CHANGED = { title: '그사이 수업이나 예약이 바뀌었어요', text: '폐강하지 않았어요. 돌아가서 지금 상태를 다시 확인해 주세요.' }

type Asked = {
  /** 창을 열고 읽는 중, 읽지 못함, 다시 읽는 중. changed는 읽으니 이미 폐강했거나 끝난 것이다. */
  step: 'reading' | 'failed' | 'retrying' | 'form' | 'changed'
  target: CloseTarget | null
}

// 창이 견주는 값이라 그릴 때마다 새로 만들지 않는다.
const IDLE: CommandState = { kind: 'idle' }
const REFUSED: CommandState = { kind: 'rejected', code: 'STATE_CHANGED' }

type Props = {
  classId: string
  /** 화면이 아는 수업 이름. 창을 열며 수업 정보만 읽지 못했을 때 쓴다. */
  title?: string
  /** 명단 권한이 없으면 명단을 읽지 않는다. */
  withRoster: boolean
  /** 화면의 수업 정보를 마지막으로 읽어 온 때와, 새로 읽지 못했는지 */
  info: { dataUpdatedAt: number; isError: boolean; isFetching: boolean }
  /** 권한이 없어 거절되면 본인과 소속을 다시 확인하고 갈 곳 */
  returnTo: ReturnTo
}

/**
 * 수업 한 건의 폐강. 수업 상세에 하나 두고 창은 CloseClassDialog로 그린다.
 * 창을 열 때마다 수업 한 건과 명단을 새로 읽어 그 인원을 보이고, 앱 관리자는 보인 인원을 그대로 보낸다.
 * 거절되면 앞의 인원이나 사유를 이어 쓰지 않는다. 창을 닫고 처음부터 다시 확인받는다.
 */
export function useCloseClass({ classId, title, withRoster, info, returnTo }: Props) {
  const { centerId, byAppAdmin } = useCenterScope()!
  const [open, setOpen] = useState(false)
  // 닫히는 동안에도 앞의 내용을 두려고 창이 닫혀도 비우지 않는다.
  const [asked, setAsked] = useState<Asked | null>(null)
  /** 창을 열거나 닫을 때마다 바뀐다. 앞에 보낸 조회의 답을 버린다. */
  const turn = useRef(0)
  /** 버튼이 막히거나 수업이 달라졌으므로 창이 닫힌 뒤 초점을 상세의 제목에 둔다. */
  const toTitle = useRef(false)
  /** 폐강이 끝나 새 수업 정보를 기다린다. 이보다 나중에 읽은 것만 바뀐 값이다. */
  const [since, setSince] = useState<number | null>(null)
  const waitForInfo = () => setSince(readAtOf(centerId, 'class', classId))

  function endTurn() {
    turn.current += 1
  }
  const onUnmount = useEffectEvent(endTurn)
  useEffect(() => () => onUnmount(), [])

  const { state, run, reset } = useCommand<ClassResult>(() => {
    waitForInfo()
    toTitle.current = true
    close()
    showToast(CLOSED)
  }, null)
  const check = useSuspendedCheck(state)
  const block = useCommandBlock({ operation: 'cancel_class', centerId, input: { classId } })

  function close() {
    endTurn()
    setOpen(false)
  }

  /** 볼 수 없게 됐다. 본인과 소속을 다시 확인한다. */
  function leave() {
    endTurn()
    dropCenterQueries()
    restartEntry(returnTo)
  }

  /** 수업이나 예약이 바뀌었다. 뒤의 화면을 다시 읽는다. */
  function reread() {
    toTitle.current = true
    rereadQueries(centerId, CLOSE_REREADS)
  }

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  /** 서버가 사유를 받지 않았다. 창에서 다시 받는다. */
  const reasonRefused = handling === 'fix-input' && !!asked?.target && needsCloseReason(byAppAdmin, asked.target)
  const onSettled = useEffectEvent(() => {
    if (state.kind === 'unknown') toTitle.current = true
    if (handling === 'recheck-access') leave()
    else if (handling !== null && handling !== 'reread' && !reasonRefused) reread()
  })
  useLayoutEffect(() => onSettled(), [state])

  // 정지 때문이 아니면 수업이나 인원이 바뀐 것이다. 창을 닫은 뒤에 알았어도 다시 읽는다.
  const isChanged = check.result === 'active'
  const onChanged = useEffectEvent(reread)
  useLayoutEffect(() => {
    if (isChanged) onChanged()
  }, [isChanged])

  // 떠났다 돌아온 화면에는 앞서 보낸 것의 막힘만 있다. 어떻게 끝났든 새로 읽은 뒤에 푼다.
  const elsewhere = block === 'running' && state.kind !== 'running'
  const wasElsewhere = useRef(false)
  const onElsewhereDone = useEffectEvent(() => {
    rereadQueries(centerId, CLOSE_REREADS)
    waitForInfo()
  })
  useLayoutEffect(() => {
    if (wasElsewhere.current && block === null) onElsewhereDone()
    wasElsewhere.current = elsewhere
  }, [elsewhere, block])

  // 창에 보인 인원과 보낸 인원이 같도록 화면의 캐시를 쓰지 않고 바로 읽는다.
  async function read() {
    const now = turn.current
    const options = { dropOnCenterChange: true }
    const [info, roster] = await Promise.all([
      callApi((send) => listAdminClasses({ ...send, path: { centerId }, query: { classIds: [classId] } }), options),
      withRoster ? callApi((send) => getClassRoster({ ...send, path: { centerId, classId } }), options) : null,
    ])
    if (turn.current !== now || info.kind === 'stale' || roster?.kind === 'stale') return
    if (isAccessDenied(info) || (roster && isAccessDenied(roster))) return leave()
    const target = closeTarget(
      info.kind === 'success' ? info.data : null,
      roster?.kind === 'success' ? roster.data : null,
    )
    if (target === null) return setAsked({ step: 'failed', target: null })
    if (target !== 'changed') return setAsked({ step: 'form', target: { ...target, title: target.title ?? title } })
    setAsked({ step: 'changed', target: null })
    reread()
  }

  /** "폐강"을 눌렀다. */
  function ask() {
    endTurn()
    toTitle.current = false
    setAsked({ step: 'reading', target: null })
    setOpen(true)
    void read()
  }

  /** 창에 보인 수업과 인원을 그대로 보낸다. reason은 앞뒤 공백을 뺀 사유다. */
  function send(reason: string) {
    if (asked?.target) run(closeClass(centerId, asked.target, closeInput(byAppAdmin, asked.target, reason)))
  }

  const notice = suspendedNotice(check, CLOSE_WORDS, CHANGED, { noInput: true })
  const isWaiting = since !== null && info.dataUpdatedAt <= since && !(info.isError && !info.isFetching)
  return {
    ask,
    /** 폐강을 보내는 중이거나, 끝나고 새 수업 정보를 기다린다. 그동안 이 수업의 다른 변경도 막는다. */
    busy: block === 'running' || isWaiting,
    /** 폐강됐는지 모른다. */
    lost: block === 'unknown',
    /** 정지됐는지 아직 모른다. 여는 버튼과 같은 화면의 변경을 막고 창 밖에도 notice를 보인다. */
    unsure: check.blocks,
    notice,
    /** CloseClassDialog에 그대로 준다. */
    dialog: {
      open,
      asked,
      command: { state: asked?.step === 'changed' ? REFUSED : reasonRefused ? IDLE : state, reset },
      rejected: asked?.step === 'changed' ? CHANGED : notice,
      reasonRefused,
      needsReason: !!asked?.target && needsCloseReason(byAppAdmin, asked.target),
      close,
      send,
      retry: () => {
        setAsked({ step: 'retrying', target: null })
        void read()
      },
      goesToTitle: () => toTitle.current,
    },
  }
}

export type CloseClass = ReturnType<typeof useCloseClass>
