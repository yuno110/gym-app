import { cn } from '@/lib/utils'

const TONES = {
  solid: 'bg-gym-accent text-gym-on-accent',
  accent: 'bg-gym-accent-soft text-gym-accent-text',
  warn: 'bg-gym-warn-soft text-gym-warn',
}

/** 짧은 상태 표시 */
export function Chip({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  return (
    <span
      className={cn(
        'inline-flex min-h-6 shrink-0 items-center rounded-gym-full px-gym-10 pt-gym-2 text-gym-small-13 leading-4.5 font-bold whitespace-nowrap',
        TONES[tone],
      )}
    >
      {children}
    </span>
  )
}
