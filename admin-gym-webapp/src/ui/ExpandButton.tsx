import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = {
  /** 카드의 이름. 버튼의 글이 된다. */
  name: string
  open: boolean
  onToggle: () => void
  className?: string
}

/** 휴대폰의 카드에서 할 일을 펼치는 이름. 600px부터는 할 일이 늘 보이므로 이 버튼이 없다. */
export function ExpandButton({ name, open, onToggle, className }: Props) {
  const Icon = open ? ChevronUp : ChevronDown
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={`${name}, 할 일 ${open ? '접기' : '펼치기'}`}
      onClick={onToggle}
      className={cn(
        'inline-flex min-h-gym-touch-min max-w-full items-center gap-gym-4 text-left text-gym-body-16 font-bold sm:hidden',
        className,
      )}
    >
      <span className="min-w-0">{name}</span>
      <Icon aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-16 shrink-0 text-gym-muted" />
    </button>
  )
}
