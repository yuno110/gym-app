import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { queueToast } from '@/ui/show-toast'
import { blockOf, finishCommand, leaveCommand, releaseCommand, sameScope, startCommand, useCommands, watchTarget } from './command-store'
import { commandKey, type CommandSubject } from './command-target'
import { lateDone } from './command-words'
import { forgetSettled, isRepeat, settleContent } from './repeat-press'
import type { Command, Outcome } from './run-command'

/** 화면이 그릴 변경의 상태 */
export type CommandState =
  /** running은 끝난 뒤에도 화면이 넘어가거나 창이 닫힐 때까지 이어진다. */
  | { kind: 'idle' | 'running' }
  /** 일시 장애. 효과가 없고 run을 다시 부르면 같은 R로 보낸다. */
  | { kind: 'busy' }
  /** 서버가 거절했다. 코드로 가른다. */
  | { kind: 'rejected'; code: string }
  /** 결과를 모른다. 같은 대상의 같은 동작은 useCommandBlock이 막는다. */
  | { kind: 'unknown' }

type Pressed = {
  requestId: string
  command: Command<unknown>
  phase: 'running' | 'busy' | 'settled' | 'finished'
}

type DoneHow = {
  /** x8이면 서버에 물어 안 결과다. 임시 비밀번호는 응답에만 있다. */
  confirmed: 'response' | 'x8'
  /** 이 화면에 머물며 이어서 저장할 수 있게 푼다. 부르지 않으면 화면이 넘어갈 때까지 막혀 있다. */
  stay: () => void
}

/**
 * 변경을 보낸다. R이 있는 모든 변경은 이것으로 보낸다. ConfirmDialog에 그대로 넘긴다.
 *
 * onDone은 누른 그 입력이 화면에 그대로 있을 때만 불린다. 안내를 거뒀거나 draft가 바뀐 뒤에 끝난 것을 알면
 * 적던 내용을 건드리지 않고 결과 알림으로만 알린다. 화면을 떠나거나 센터를 바꾸면 부르지 않고 처리만 이어진다.
 *
 * 끝난 뒤에도 state는 running으로 남아 다시 누를 수 없다. 화면이 넘어가거나 ConfirmDialog가 닫히면 풀린다.
 * 확인창 없이 저장하고 그 화면에 머물면 onDone이 받은 stay를 부른다.
 *
 *   const revoke = useCommand<PassResult>(() => { setAsking(false); showToast('수강권을 회수했어요') }, null)
 *   const save = useCommand<ClassResult>((_, { stay }) => { stay(); showToast('수업을 수정했어요') }, form)
 *
 * draft는 사용자가 적고 고른 값이다. 적는 것이 없는 화면은 null을 준다. 확인창의 사유는 넣지 않아도 된다.
 */
export function useCommand<R>(onDone: (result: R, how: DoneHow) => void, draft: unknown) {
  const [state, setState] = useState<CommandState>({ kind: 'idle' })
  const pressed = useRef<Pressed>(null)
  /** 이 화면에서 보낸 것. 안내를 거둔 뒤에도 끝난 것을 알려야 한다. */
  const sent = useRef<string[]>([])
  const latest = useRef({ onDone, draft })
  useLayoutEffect(() => {
    latest.current = { onDone, draft }
  })

  useEffect(
    () => () => {
      for (const requestId of sent.current) leaveCommand(requestId)
      if (pressed.current) releaseCommand(pressed.current.requestId)
    },
    [],
  )

  /** 안내를 거두고 처음으로 돌아간다. 처리 중에는 하지 않는다. 결과를 모르는 건은 계속 막혀 있다. */
  const reset = useCallback(() => {
    if (pressed.current?.phase === 'running') return
    if (pressed.current) releaseCommand(pressed.current.requestId)
    pressed.current = null
    setState({ kind: 'idle' })
  }, [])

  /**
   * 실행을 누른 순간 부른다. 연달아 불러도 하나만 간다. 일시 장애 뒤에 고치지 않고 다시 누른 것만 같은 R을 쓴다.
   * 결과가 나온 것과 똑같은 것을 아직 이어 누르고 있으면 새 동작이 아니므로 받지 않는다.
   */
  const run = useCallback((command: Command<R>) => {
    const before = pressed.current
    if (before?.phase === 'running' || before?.phase === 'finished' || isRepeat(command)) return
    const again = before?.phase === 'busy' && isSame(before.command, command)
    const requestId = again ? before.requestId : crypto.randomUUID()
    /** 누른 때의 입력 */
    const draftThen = JSON.stringify(latest.current.draft)

    function receive(outcome: Outcome<R>) {
      const own = pressed.current?.requestId === requestId ? pressed.current : null
      // 일시 장애 뒤의 "다시 시도"는 같은 R이라 이어 눌러도 된다.
      if (outcome.kind !== 'busy') settleContent(command)
      if (outcome.kind === 'done' && !(own && draftThen === JSON.stringify(latest.current.draft))) {
        if (own) {
          pressed.current = null
          setState({ kind: 'idle' })
        }
        // 여럿이 함께 끝나도 하나씩 차례로 보인다.
        queueToast({ ...lateDone(command.label), stillWanted: sameScope(command) })
        return
      }
      if (!own) return
      if (outcome.kind === 'done') {
        own.phase = 'finished'
        setState({ kind: 'running' })
        finishCommand(own.command, requestId)
        latest.current.onDone(outcome.result, { confirmed: outcome.confirmed, stay: reset })
        return
      }
      own.phase = outcome.kind === 'busy' ? 'busy' : 'settled'
      setState(outcome)
    }

    if (!startCommand(command, requestId, receive)) return
    forgetSettled()
    if (!again) sent.current.push(requestId)
    pressed.current = { requestId, command: command as Command<unknown>, phase: 'running' }
    setState({ kind: 'running' })
  }, [reset])

  return { state, run, reset }
}

export type CommandRun<R> = ReturnType<typeof useCommand<R>>

const isSame = (a: Command<unknown>, b: Command<unknown>) =>
  a.operation === b.operation && a.centerId === b.centerId && JSON.stringify(a.input) === JSON.stringify(b.input)

/**
 * 이 대상의 같은 동작이 처리 중(running)이거나 결과를 모르는지(unknown). 실행 버튼을 막고 이유를 보인다.
 * 창을 닫거나 다른 화면에 다녀와도 남는다. 만들기는 입력 칸의 지금 값을 넣으면 값을 바꿀 때 풀린다.
 * 떠난 화면에서 보낸 것이 이 훅을 쓰는 화면에 있는 동안 끝나면 결과 알림으로 알린다. 버튼이 말없이 풀리지 않는다.
 *
 *   const block = useCommandBlock({ operation: 'create_class_type', centerId, input: { name } })
 */
export function useCommandBlock(subject: CommandSubject): 'running' | 'unknown' | null {
  const key = commandKey(subject)
  useEffect(() => watchTarget(key), [key])
  return useCommands((commands) => blockOf(commands, key))
}

/**
 * 읽은 버전을 함께 보내는 변경의 useCommandBlock. 결과를 모르던 것이 보낸 버전보다 지금 버전이 올랐으면 그것은 이제 처리될 수 없으므로
 * unknown 대신 over다. 화면은 다시 열어 주고, 다시 보내기 바로 전에 dropUnknown으로 앞의 것을 버린다.
 */
export function useVersionedBlock(subject: CommandSubject, version: number) {
  const block = useCommandBlock(subject)
  const key = commandKey(subject)
  const sentVersion = useCommands(({ entries }) => {
    const input: Record<string, unknown> = entries.find((it) => it.key === key && it.phase === 'unknown')?.command.input ?? {}
    return input.expectedVersion ?? input.expectedStatusVersion
  })
  return block === 'unknown' && typeof sentVersion === 'number' && version > sentVersion ? 'over' : block
}
