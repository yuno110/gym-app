import { ChevronDown } from 'lucide-react'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { dayLabel } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { Chip } from '@/ui/Chip'

// theme.css의 sm과 같은 폭이다. 접힌 것을 읽어 주는 상태까지 폭에 따라 달라 CSS로는 정할 수 없다.
const notPhone = window.matchMedia('(min-width: 600px)')
function onWidthChange(changed: () => void) {
  notPhone.addEventListener('change', changed)
  return () => notPhone.removeEventListener('change', changed)
}

type Props = {
  date: string
  isToday: boolean
  count: number
  /** 보일 수업이 없을 때 수 대신 적는 글 */
  emptyLabel: string
  /** 그날 수업의 줄. 수업이 없으면 비운다. */
  children: ReactNode
}

/** 주 보기의 하루. 휴대폰에서는 오늘만 펼쳐 두고, 600px부터는 모두 펼쳐 둔다. */
export function DayGroup({ date, isToday, count, emptyLabel, children }: Props) {
  const isWide = useSyncExternalStore(onWidthChange, () => notPhone.matches)
  const [chosen, setChosen] = useState<boolean | null>(null)
  const open = chosen ?? (isWide || isToday)
  return (
    <details open={open}>
      <summary
        onClick={(event) => {
          // 펼침은 state만 정한다. 브라우저가 스스로 바꾸면 폭이 바뀔 때 어긋난다.
          event.preventDefault()
          setChosen(!open)
        }}
        className="flex min-h-12 cursor-pointer list-none items-center gap-gym-8 text-gym-label-14 sm:border-b sm:border-gym-line sm:bg-gym-bg sm:px-gym-20 [&::-webkit-details-marker]:hidden"
      >
        <span className="font-bold">{dayLabel(date)}</span>
        {isToday && <Chip tone="plain">오늘</Chip>}
        <span className="text-gym-muted">{count > 0 ? `${count}개` : emptyLabel}</span>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.8}
          className={cn('ml-auto size-gym-icon-16 shrink-0 text-gym-muted', open && 'rotate-180')}
        />
      </summary>
      {children}
    </details>
  )
}
