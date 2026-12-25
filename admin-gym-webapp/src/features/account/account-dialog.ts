import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import { flushSync } from 'react-dom'
import type { FieldPath, FieldPathValue, FieldValues, UseFormSetValue } from 'react-hook-form'
import { useLocation } from 'react-router'
import type { Lock } from '@/features/auth/lock'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { useCountdown } from '@/lib/use-countdown'
import type { PageDialog } from '@/ui/PageDialog'

/** 계정 메뉴에서 여는 창이 받는 것 */
export type AccountDialogProps = {
  open: boolean
  onClose: () => void
  /** 비밀번호 관리자가 어느 계정의 것인지 알게 한다. */
  loginId: string
  finalFocus: ComponentProps<typeof PageDialog>['finalFocus']
}

/** 폼 위에 보일 문제. changed는 인증 앱을 다시 등록하려는데 등록이나 비밀번호가 바뀐 것이다. */
export type Problem = Lock | { kind: 'down' | 'changed' }

/** 창의 문제와 잠긴 동안 남은 초. 창을 다시 열어도 잠긴 것은 이어진다. */
export function useProblem() {
  const [problem, setProblem] = useState<Problem | null>(null)
  const lockedFor = useCountdown(problem?.kind === 'locked' ? problem.wait : null)
  return {
    problem,
    lockedFor,
    setProblem,
    /** 잠긴 것만 남기고 거둔다. */
    clearProblem: () => setProblem((before) => (before?.kind === 'locked' ? before : null)),
  }
}

/** 창은 화면의 틀에 있어 주소가 바뀌어도 남는다. */
const staysOpen = () => true

/**
 * 창이 열린 채 화면을 떠나면 닫는다. 뒤로 가기, 다른 사이트로 가기, 새로고침, 화면의 틀이 사라지는 것이 모두 떠나는 것이다.
 * 다른 사이트에서 뒤로 오면 브라우저가 화면을 그대로 되살리므로 멈추기 전에 닫아 적은 것을 비운다.
 * 처리 중이면 결과를 보여야 하므로 닫지 않는다. 그때 새로고침하거나 탭을 닫으면 브라우저가 먼저 묻는다.
 */
export function useCloseOnLeave(open: boolean, busy: boolean, close: () => void) {
  const { pathname } = useLocation()
  useLeaveGuard(open && busy, true, staysOpen)
  const leave = useEffectEvent(() => {
    if (open && !busy) close()
  })
  useEffect(() => () => leave(), [pathname])
  useEffect(() => {
    const onHide = () => flushSync(leave)
    addEventListener('pagehide', onHide)
    return () => removeEventListener('pagehide', onHide)
  }, [])
}

/** 이 화면이 아직 있는지. 늦게 온 답을 창에 보일 수 있는지 볼 때 쓴다. */
export function useIsHere() {
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  return () => here.current
}

/**
 * 창이 닫히거나 폼이 사라질 때 칸과 폼이 들고 있던 비밀번호와 번호를 비운다. 앞서 그린 화면의 함수들이 폼과 칸을 한동안
 * 붙들고 있어 화면에서 사라지는 것만으로는 메모리에 남는다. 창의 내용은 닫힌 뒤에도 잠깐 남으므로 닫힌 것도 함께 본다.
 */
export function useWipe<T extends FieldValues>(open: boolean, setValue: UseFormSetValue<T>, names: readonly FieldPath<T>[]) {
  const wipe = useEffectEvent(() => {
    for (const name of names) setValue(name, '' as FieldPathValue<T, typeof name>)
  })
  // 칸이 떨어져 나가기 전에 비워야 칸의 값도 비워진다.
  useLayoutEffect(() => () => wipe(), [open])
}
