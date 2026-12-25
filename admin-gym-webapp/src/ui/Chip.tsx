import { cn } from '@/lib/utils'

const TONES = {
  plain: 'bg-gym-fill text-gym-text',
  line: 'bg-gym-surface text-gym-text inset-ring inset-ring-gym-disabled',
  /** 회색 바탕 위의 흰 표시 */
  surface: 'bg-gym-surface text-gym-text',
  solid: 'bg-gym-accent text-gym-on-accent',
  accent: 'bg-gym-accent-soft text-gym-accent-text',
  warn: 'bg-gym-warn-soft text-gym-warn',
}

/** 짧은 상태 표시 */
export function Chip({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  return (
    <span
      data-chip={tone}
      className={cn(
        'inline-flex min-h-6 shrink-0 items-center rounded-gym-full px-gym-10 pt-gym-2 text-gym-small-13 leading-4.5 font-bold whitespace-nowrap',
        TONES[tone],
      )}
    >
      {children}
    </span>
  )
}
