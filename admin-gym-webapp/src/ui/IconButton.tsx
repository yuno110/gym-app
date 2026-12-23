import type { LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { ActionButton } from './ActionButton'

type Props = Omit<ComponentProps<typeof ActionButton>, 'tone' | 'large' | 'children' | 'aria-label'> & {
  icon: LucideIcon
  /** 읽어 주는 이름 */
  label: string
}

/** 아이콘만 있는 버튼 */
export function IconButton({ icon: Icon, label, className, ...props }: Props) {
  return (
    <ActionButton
      {...props}
      tone="text"
      aria-label={label}
      className={cn(
        'w-gym-touch-min p-0 text-gym-text hover:text-gym-text active:bg-gym-fill-pressed aria-expanded:bg-transparent aria-expanded:text-gym-text',
        className,
      )}
    >
      <Icon aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
    </ActionButton>
  )
}
