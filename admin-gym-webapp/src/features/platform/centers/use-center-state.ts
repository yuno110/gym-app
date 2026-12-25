import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CenterRef, PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import { dropUnknown, useCommands } from '@/command/command-store'
import { commandKey } from '@/command/command-target'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { dropAllQueries, rereadQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import { showToast } from '@/ui/show-toast'
import { CENTER_REREADS, changedNotice, DONE, refusedNotice, stateCommand, WORDS, type StateAction } from './center-state'

type Props = {
  /** 지금 상세에 보이는 센터. 다시 읽으면 새 값이 온다. */
  center: PlatformCenter
  /** 새로 읽지 못했다는 안내의 id. 새로 읽은 값이면 비운다. */
  staleId?: string
}

/**
 * 센터의 정지와 복구. 지금 상태에서 할 수 있는 하나만 연다. 센터마다 새로 만들어지는 상세에서 쓰고 창은 CenterStateDialog로 그린다.
 * 읽은 버전을 함께 보내므로, 결과를 모르던 것은 다시 읽은 버전이 그보다 오르면 더는 처리될 수 없다. 그때 다시 열어 준다.
 */
export function useCenterState({ center, staleId }: Props) {
  const { centerId } = center
  const action: StateAction = center.centerStatus === 'active' ? 'suspend' : 'resume'
  const [open, setOpen] = useState(false)
  // 닫히는 동안에도 앞의 내용을 두려고 창이 닫혀도 비우지 않는다. 뒤에서 센터를 다시 읽어도 창의 내용은 바뀌지 않는다.
  const [asked, setAsked] = useState<{ action: StateAction; center: PlatformCenter } | null>(null)
  /** 여는 버튼이 다른 버튼으로 바뀌거나 막히므로 창이 닫힌 뒤 초점을 상세의 제목에 둔다. */
  const toTitle = useRef(false)
  const noteId = useId()

  const { state, run, reset } = useCommand<CenterRef>(() => {
    toTitle.current = true
    setOpen(false)
    showToast(DONE[asked!.action])
  }, null)
  const blocks = { suspend: useBlock('suspend', center), resume: useBlock('resume', center) }
  const running = (['suspend', 'resume'] as const).find((it) => blocks[it] === 'running')

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const onSettled = useEffectEvent(() => {
    // 결과를 모를 때 다시 읽는 것은 변경을 맡은 곳이 한다.
    toTitle.current = state.kind === 'unknown' || state.kind === 'rejected'
    if (handling === 'recheck-access') {
      showToast(`센터를 ${WORDS[asked!.action].notDone} 센터 목록에서 다시 확인해 주세요.`)
      dropAllQueries()
      restartEntry()
    } else if (state.kind === 'rejected') {
      // 창이 열려 있는 동안 뒤의 화면을 미리 다시 읽는다.
      rereadQueries(centerId, CENTER_REREADS)
    }
  })
  useLayoutEffect(() => {
    if (state.kind !== 'idle' && state.kind !== 'running') onSettled()
  }, [state])

  const rejected =
    asked === null
      ? undefined
      : handling === 'reread'
        ? changedNotice(asked.action)
        : handling === 'fix-input'
          ? refusedNotice(asked.action)
          : undefined
  /** 결과를 모르는지. 창이 열려 있으면 창이 말한다. */
  const isLost = blocks[action] === 'unknown' && !open
  return {
    action,
    /** 처리 중인 동작. 떠났다 돌아와도 안다. */
    running,
    isLost,
    /** 버튼 옆의 글. 막혔을 때도 까닭이 여기에 있다. */
    noteId,
    blockedBy: blocks[action] === 'unknown' || running ? noteId : staleId,
    ask: () => {
      toTitle.current = false
      setAsked({ action, center })
      setOpen(true)
    },
    /** CenterStateDialog에 그대로 준다. */
    dialog: {
      open,
      asked,
      command: { state, reset },
      rejected,
      close: () => setOpen(false),
      send: (reason: string) => {
        if (!asked) return
        if (blocks[asked.action] === 'over') dropUnknown(subjectOf(asked.action, centerId))
        run(stateCommand(asked.action, asked.center, reason))
      },
      goesToTitle: () => toTitle.current,
    },
  }
}

const subjectOf = (action: StateAction, centerId: string) =>
  ({ operation: `${action}_center`, centerId, input: {} }) as const

/** useCommandBlock에, 결과를 모르던 것이 보낸 버전보다 지금 버전이 올랐으면 over를 더한다. */
function useBlock(action: StateAction, { centerId, statusVersion }: PlatformCenter) {
  const subject = subjectOf(action, centerId)
  const block = useCommandBlock(subject)
  const key = commandKey(subject)
  const sentVersion = useCommands(({ entries }) => {
    const input = entries.find((it) => it.key === key && it.phase === 'unknown')?.command.input
    return input && 'expectedStatusVersion' in input ? Number(input.expectedStatusVersion) : null
  })
  return block === 'unknown' && sentVersion !== null && statusVersion > sentVersion ? 'over' : block
}

export type CenterStateDialogState = ReturnType<typeof useCenterState>['dialog']
