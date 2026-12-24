import { cn } from '@/lib/utils'
import { buttonVariants } from './shadcn/button'

const TONES = {
  primary:
    'border-gym-accent bg-gym-accent text-gym-on-accent hover:bg-gym-accent active:border-gym-accent-pressed active:bg-gym-accent-pressed',
  outline:
    'border-gym-accent-text bg-gym-surface text-gym-accent-text hover:bg-gym-surface hover:text-gym-accent-text active:bg-gym-accent-soft',
  /** 확인창을 여는 위험한 동작 */
  danger:
    'border-gym-warn bg-gym-surface text-gym-warn hover:bg-gym-surface hover:text-gym-warn active:bg-gym-warn-soft',
  neutral:
    'border-gym-fill bg-gym-fill text-gym-text hover:bg-gym-fill hover:text-gym-text active:border-gym-fill-pressed active:bg-gym-fill-pressed',
  /** 확인창의 위험한 실행과 나가기 */
  'danger-fill':
    'border-gym-warn bg-gym-warn text-gym-on-warn hover:bg-gym-warn active:border-gym-warn-pressed active:bg-gym-warn-pressed',
  text: 'border-transparent bg-transparent text-gym-accent-text hover:bg-transparent hover:text-gym-accent-text active:bg-gym-accent-soft',
}

const VARIANTS = { primary: 'default', outline: 'outline', danger: 'outline', neutral: 'ghost', 'danger-fill': 'default', text: 'ghost' } as const

const BLOCKED =
  'aria-disabled:border-gym-disabled-bg aria-disabled:bg-gym-disabled-bg aria-disabled:text-gym-disabled-text'
const BLOCKED_TEXT =
  'aria-disabled:border-transparent aria-disabled:bg-transparent aria-disabled:text-gym-disabled-text'

export type ActionLook = {
  tone?: keyof typeof TONES
  /** 로그인 버튼처럼 큰 버튼 */
  large?: boolean
  className?: string
}

/** 시안의 버튼 모양. ActionButton과 ActionLink가 함께 쓴다. */
export function actionLook({ tone = 'outline', large, className }: ActionLook): string {
  return cn(
    buttonVariants({ variant: VARIANTS[tone] }),
    'h-auto gap-gym-6 rounded-gym-full border-gym-control bg-clip-border px-gym-16 pt-gym-2 pb-0 font-bold transition-none focus-visible:ring-0',
    large ? 'min-h-gym-field-height text-gym-button-17' : 'min-h-gym-touch-min text-gym-body-15',
    TONES[tone],
    tone === 'text' ? BLOCKED_TEXT : BLOCKED,
    className,
  )
}
