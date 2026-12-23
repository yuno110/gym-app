import type { ComponentProps } from 'react'
import { actionLook, type ActionLook } from './action-look'
import { Button } from './shadcn/button'
import { Spinner } from './Spinner'

type Props = Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'disabled' | 'className'> &
  ActionLook & {
    /** 처리 중. 누를 수 없고 돌아가는 표시가 붙는다. */
    busy?: boolean
    /** 누를 수 없음. 이유는 aria-describedby로 잇는다. */
    blocked?: boolean
  }

/**
 * 시안의 버튼. 누를 수 없을 때도 초점을 받을 수 있게 disabled 대신 aria-disabled를 쓴다.
 * 그때는 누르기와 Enter로 내는 폼 제출을 함께 막는다. 다른 화면으로 가는 것은 ActionLink를 쓴다.
 */
export function ActionButton({ tone, large, busy, blocked, className, onClick, children, ...props }: Props) {
  const stopped = busy || blocked
  return (
    <Button
      {...props}
      aria-disabled={stopped || undefined}
      aria-busy={busy || undefined}
      onClick={(event) => {
        if (stopped) event.preventDefault()
        else onClick?.(event)
      }}
      className={actionLook({ tone, large, className })}
    >
      {busy && <Spinner />}
      {children}
    </Button>
  )
}
