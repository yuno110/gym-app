import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useLayoutEffect, useRef, type MouseEvent } from 'react'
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
  /** 돌아오기 전에 고른 날짜로 다시 그려야 한다. */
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

const isFirefox = CSS.supports('-moz-appearance', 'none')

/**
 * Firefox는 달력 그림이 있는 오른쪽 끝을 눌러야만 달력을 열고, 그 그림의 자리는 넓힐 수 없다. 마우스로 어디를 눌러도 열게 한다.
 * 그림을 누르면 브라우저가 방금 연 것을 도로 닫으므로 기본 동작은 막는다. 다른 브라우저와 휴대폰은 스스로 연다.
 */
function openInFirefox(event: MouseEvent<HTMLInputElement>) {
  if (!isFirefox || (event.nativeEvent as PointerEvent).pointerType !== 'mouse') return
  event.preventDefault()
  event.currentTarget.showPicker()
}

/**
 * 버튼 위에 투명하게 덮은 날짜 칸. 어디를 눌러도 브라우저의 달력이 열린다.
 * 보이는 날짜가 바뀔 때와 칸을 떠날 때 칸을 맞춘다. 고른 날짜는 onPick 안에서 다 그려져 칸과 이미 같으므로, 이어 치는 숫자를 덮지 않는다.
 */
function DateInput({ date, onPick }: Pick<Props, 'date' | 'onPick'>) {
  const ref = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (ref.current && ref.current.value !== date) ref.current.value = date
  }, [date])
  return (
    <input
      ref={ref}
      type="date"
      aria-label="날짜 고르기"
      defaultValue={date}
      // 없으면 연도 칸이 여섯 자리까지 받아, 여덟 자리를 이어 칠 때 월로 넘어가지 않는다.
      max={LAST_DATE}
      onClick={openInFirefox}
      onChange={({ target }) => isPickable(target.value) && onPick(target.value)}
      onBlur={({ target }) => (target.value = date)}
      className="absolute -inset-(--gym-border-control) h-[calc(100%+2*var(--gym-border-control))] w-[calc(100%+2*var(--gym-border-control))] cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
    />
  )
}
