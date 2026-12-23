import { useCallback, useEffect, useRef, useState } from 'react'
import { leaveCommand, startCommand, useCommands } from './command-store'
import { commandKey, type CommandSubject } from './command-target'
import type { Command, Outcome } from './run-command'

/** 화면이 그릴 변경의 상태. 끝나면 idle로 돌아가고 onDone이 불린다. */
export type CommandState =
  | { kind: 'idle' | 'running' }
  /** 일시 장애. 효과가 없고 run을 다시 부르면 같은 R로 보낸다. */
  | { kind: 'busy' }
  /** 서버가 거절했다. 코드로 가른다. */
  | { kind: 'rejected'; code: string }
  /** 결과를 모른다. 같은 대상의 같은 동작은 useCommandBlock이 막는다. */
  | { kind: 'unknown' }

type Pressed = { requestId: string; command: Command<unknown>; phase: 'running' | 'busy' | 'settled' }

/**
 * 변경을 보낸다. R이 있는 모든 변경은 이것으로 보낸다. ConfirmDialog에 그대로 넘긴다.
 * onDone은 이 화면이 남아 있을 때만 불린다. 화면을 떠나거나 센터를 바꿔도 처리는 이어진다.
 *
 *   const revoke = useCommand<PassResult>(() => showToast('수강권을 회수했어요'))
 *   revoke.run(revokePass(centerId, passId))
 */
export function useCommand<R>(onDone: (result: R, confirmed: 'response' | 'x8') => void) {
  const [state, setState] = useState<CommandState>({ kind: 'idle' })
  const pressed = useRef<Pressed>(null)
  const latest = useRef(onDone)
  useEffect(() => {
    latest.current = onDone
  })

  useEffect(
    () => () => {
      if (pressed.current) leaveCommand(pressed.current.requestId)
    },
    [],
  )

  /** 실행을 누른 순간 부른다. 연달아 불러도 하나만 간다. 일시 장애 뒤에 고치지 않고 다시 누른 것만 같은 R을 쓴다. */
  const run = useCallback((command: Command<R>) => {
    const before = pressed.current
    if (before?.phase === 'running') return
    const again = before?.phase === 'busy' && isSame(before.command, command)
    const requestId = again ? before.requestId : crypto.randomUUID()

    function receive(outcome: Outcome<R>) {
      if (pressed.current?.requestId !== requestId) return
      if (outcome.kind === 'done') {
        pressed.current = null
        setState({ kind: 'idle' })
        latest.current(outcome.result, outcome.confirmed)
        return
      }
      pressed.current.phase = outcome.kind === 'busy' ? 'busy' : 'settled'
      setState(outcome)
    }

    if (!startCommand(command, requestId, receive)) return
    if (before && !again) leaveCommand(before.requestId)
    pressed.current = { requestId, command: command as Command<unknown>, phase: 'running' }
    setState({ kind: 'running' })
  }, [])

  /** 안내를 거둔다. 처리 중에는 거두지 않는다. 결과를 모르는 건은 계속 막혀 있고, 나중에 끝난 것을 알면 onDone이 불린다. */
  const reset = useCallback(() => {
    if (pressed.current?.phase === 'running') return
    if (pressed.current?.phase === 'busy') pressed.current = null
    setState({ kind: 'idle' })
  }, [])

  return { state, run, reset }
}

export type CommandRun<R> = ReturnType<typeof useCommand<R>>

const isSame = (a: Command<unknown>, b: Command<unknown>) =>
  a.operation === b.operation && a.centerId === b.centerId && JSON.stringify(a.input) === JSON.stringify(b.input)

/**
 * 이 대상의 같은 동작이 처리 중(running)이거나 결과를 모르는지(unknown). 실행 버튼을 막고 이유를 보인다.
 * 창을 닫거나 다른 화면에 다녀와도 남는다. 만들기는 입력 칸의 지금 값을 넣으면 값을 바꿀 때 풀린다.
 *
 *   const block = useCommandBlock({ operation: 'create_class_type', centerId, input: { name } })
 */
export function useCommandBlock(subject: CommandSubject): 'running' | 'unknown' | null {
  const key = commandKey(subject)
  return useCommands(({ entries }) => entries.find((entry) => entry.key === key)?.phase ?? null)
}
