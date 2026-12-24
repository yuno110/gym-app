import type { Ref } from 'react'
import { cn } from '@/lib/utils'
import { Spinner } from '@/ui/Spinner'
import { MARK_NAMES, type Mark } from './attendance-body'

type Props = {
  /** 회원 이름 */
  name: string
  /** 서버가 확인한 지금 값 */
  now: Mark | null
  /** 저장 중인 값. 그 버튼에 돌아가는 표시가 붙는다. */
  saving: Mark | null
  blocked: boolean
  /** 막힌 까닭이 있는 곳의 id */
  blockedBy?: string
  onPress: (value: Mark) => void
  ref?: Ref<HTMLDivElement>
}

const LOOKS: Record<Mark, { sign: string; on: string }> = {
  present: { sign: '●', on: 'border-gym-accent bg-gym-accent text-gym-on-accent' },
  absent: { sign: '✕', on: 'border-gym-warn bg-gym-warn-soft text-gym-warn' },
}
const MARKS: Mark[] = ['present', 'absent']

/** 참석자 한 명의 출석과 결석. 켜진 쪽이 지금 값이고 누를 수 없다. */
export function AttendanceButtons({ name, now, saving, blocked, blockedBy, onPress, ref }: Props) {
  return (
    <div
      ref={ref}
      role="group"
      data-attendance
      aria-label={`${name} 출석, 지금 ${now ? MARK_NAMES[now] : '확인 전'}`}
      aria-busy={saving !== null || undefined}
      className="flex shrink-0 gap-gym-8"
    >
      {MARKS.map((mark) => {
        const on = now === mark
        const off = blocked || on
        return (
          <button
            key={mark}
            type="button"
            aria-label={`${name} ${MARK_NAMES[mark]}`}
            aria-pressed={on}
            aria-disabled={off || undefined}
            aria-describedby={blocked ? blockedBy : undefined}
            onClick={() => !off && onPress(mark)}
            className={cn(
              'inline-flex min-h-gym-touch-min w-21 items-center justify-center gap-gym-4 rounded-gym-full border-gym-control pt-gym-2 text-gym-body-15 font-bold whitespace-nowrap max-sm:w-18 lg:max-xl:w-18',
              on
                ? LOOKS[mark].on
                : off
                  ? 'border-gym-disabled-bg bg-gym-disabled-bg text-gym-disabled-text'
                  : 'border-gym-disabled bg-gym-surface active:bg-gym-fill',
            )}
          >
            {saving === mark && <Spinner className="size-3.5" />}
            {on && (
              <span aria-hidden="true" className="text-gym-caption-12">
                {LOOKS[mark].sign}
              </span>
            )}
            {MARK_NAMES[mark]}
          </button>
        )
      })}
    </div>
  )
}
