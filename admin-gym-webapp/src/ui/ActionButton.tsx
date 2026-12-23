import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './shadcn/button'
import { Spinner } from './Spinner'

const TONES = {
  primary:
    'border-gym-accent bg-gym-accent text-gym-on-accent hover:bg-gym-accent active:border-gym-accent-pressed active:bg-gym-accent-pressed',
  outline:
    'border-gym-accent-text bg-gym-surface text-gym-accent-text hover:bg-gym-surface hover:text-gym-accent-text active:bg-gym-accent-soft',
  text: 'border-transparent bg-transparent text-gym-accent-text hover:bg-transparent hover:text-gym-accent-text active:bg-gym-accent-soft',
}

const BLOCKED =
  'aria-disabled:border-gym-disabled-bg aria-disabled:bg-gym-disabled-bg aria-disabled:text-gym-disabled-text'
const BLOCKED_TEXT =
  'aria-disabled:border-transparent aria-disabled:bg-transparent aria-disabled:text-gym-disabled-text'

type Props = Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'disabled' | 'className'> & {
  tone?: keyof typeof TONES
  /** 로그인 버튼처럼 큰 버튼 */
  large?: boolean
  /** 처리 중. 누를 수 없고 돌아가는 표시가 붙는다. */
  busy?: boolean
  /** 누를 수 없음. 이유는 aria-describedby로 잇는다. */
  blocked?: boolean
  className?: string
}

/**
 * 시안의 버튼. 누를 수 없을 때도 초점을 받을 수 있게 disabled 대신 aria-disabled를 쓴다.
 * 그때는 누르기와 Enter로 내는 폼 제출을 함께 막는다.
 */
export function ActionButton({ tone = 'outline', large, busy, blocked, className, onClick, children, ...props }: Props) {
  const stopped = busy || blocked
  return (
    <Button
      {...props}
      variant={tone === 'primary' ? 'default' : tone === 'outline' ? 'outline' : 'ghost'}
      aria-disabled={stopped || undefined}
      aria-busy={busy || undefined}
      onClick={(event) => {
        if (stopped) event.preventDefault()
        else onClick?.(event)
      }}
      className={cn(
        'h-auto gap-gym-6 rounded-gym-full border-gym-control bg-clip-border px-gym-16 pt-gym-2 pb-0 font-bold transition-none focus-visible:ring-0',
        large ? 'min-h-gym-field-height text-gym-button-17' : 'min-h-gym-touch-min text-gym-body-15',
        TONES[tone],
        tone === 'text' ? BLOCKED_TEXT : BLOCKED,
        className,
      )}
    >
      {busy && <Spinner />}
      {children}
    </Button>
  )
}
