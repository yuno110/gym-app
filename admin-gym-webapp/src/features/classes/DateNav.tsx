import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { addDays, dayLabel, periodLabel } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { actionLook } from '@/ui/action-look'
import { IconButton } from '@/ui/IconButton'
import { isPickable, LAST_DATE, type ScheduleView } from './schedule-address'

type Props = {
  /** 보이는 날짜. 주 보기에서는 그 주의 하루다. */
  date: string
  /** 보이는 날들. 하루면 하나다. */
  days: string[]
  view: ScheduleView
  onPick: (date: string) => void
  onToday: () => void
}

/** 날짜 이동: 이전, 날짜 고르기, 다음, 오늘 */
export function DateNav({ date, days, view, onPick, onToday }: Props) {
  const [unit, step] = view === 'week' ? ['주', 7] : ['날', 1]
  const label = view === 'week' ? periodLabel(days[0]!.slice(5), days.at(-1)!.slice(5)) : dayLabel(date)
  const move = (amount: number) => {
    const moved = addDays(date, amount)
    if (isPickable(moved)) onPick(moved)
  }
  return (
    <div className="flex gap-gym-8">
      <IconButton tone="neutral" icon={ChevronLeft} label={`이전 ${unit}`} onClick={() => move(-step)} />
      <label
        className={cn(
          actionLook({ tone: 'neutral' }),
          'relative min-w-0 flex-1 cursor-pointer px-gym-8 max-sm:border-gym-surface max-sm:bg-gym-surface max-sm:text-gym-label-14 lg:max-xl:gap-gym-4 lg:max-xl:text-gym-label-14',
          'focus-within:outline-(length:--gym-focus-width) focus-within:outline-offset-(--gym-focus-offset) focus-within:outline-gym-focus',
        )}
      >
        <span aria-hidden="true">{label}</span>
        <ChevronDown aria-hidden="true" strokeWidth={1.8} className="-mt-gym-2 size-gym-icon-16" />
        <DateInput date={date} onPick={onPick} />
      </label>
      <IconButton tone="neutral" icon={ChevronRight} label={`다음 ${unit}`} onClick={() => move(step)} />
      <ActionButton onClick={onToday}>오늘</ActionButton>
    </div>
  )
}

/**
 * 버튼 위에 투명하게 덮은 날짜 칸. 어디를 눌러도 브라우저의 달력이 열린다.
 * 치는 중간의 날짜로도 화면이 옮겨 가므로, 초점이 있는 동안 보이는 날짜로 맞추면 그사이 더 친 숫자가 지워진다. 칸을 떠날 때 맞춘다.
 */
function DateInput({ date, onPick }: Pick<Props, 'date' | 'onPick'>) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const input = ref.current
    if (input && input !== document.activeElement && input.value !== date) input.value = date
  }, [date])
  return (
    <input
      ref={ref}
      type="date"
      aria-label="날짜 고르기"
      defaultValue={date}
      // 없으면 연도 칸이 여섯 자리까지 받아, 여덟 자리를 이어 칠 때 월로 넘어가지 않는다.
      max={LAST_DATE}
      onChange={({ target }) => isPickable(target.value) && target.value !== date && onPick(target.value)}
      onBlur={({ target }) => (target.value = date)}
      className="absolute -inset-(--gym-border-control) h-[calc(100%+2*var(--gym-border-control))] w-[calc(100%+2*var(--gym-border-control))] cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
    />
  )
}
