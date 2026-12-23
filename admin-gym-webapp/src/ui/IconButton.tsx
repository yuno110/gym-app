import type { LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { ActionButton } from './ActionButton'

type Props = Omit<ComponentProps<typeof ActionButton>, 'tone' | 'large' | 'children' | 'aria-label'> & {
  /** neutral은 옅은 바탕이 있는 버튼. 휴대폰에서는 흰 바탕이다. */
  tone?: 'text' | 'neutral'
  icon: LucideIcon
  /** 읽어 주는 이름 */
  label: string
}

/** 아이콘만 있는 버튼 */
export function IconButton({ tone = 'text', icon: Icon, label, className, ...props }: Props) {
  return (
    <ActionButton
      {...props}
      tone={tone}
      aria-label={label}
      className={cn(
        'w-gym-touch-min p-0 text-gym-text hover:text-gym-text active:bg-gym-fill-pressed aria-expanded:text-gym-text',
        tone === 'text' && 'aria-expanded:bg-transparent',
        tone === 'neutral' && 'max-sm:border-gym-surface max-sm:bg-gym-surface',
        className,
      )}
    >
      <Icon aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
    </ActionButton>
  )
}
