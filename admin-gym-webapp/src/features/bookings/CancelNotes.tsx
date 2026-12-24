import type { CommandState } from '@/command/use-command'
import { cn } from '@/lib/utils'
import { CommandNotice } from '@/ui/CommandNotice'
import { CANCEL_WORDS, type CancelBooking } from './use-cancel-booking'

const REFUSED: CommandState = { kind: 'rejected', code: 'STATE_CHANGED' }

/** 정지됐는지 모르는 채 창을 닫았으면 줄들의 위쪽에서 다시 확인한다. */
export function CancelUnsure({ id, cancel, className }: { id: string; cancel: CancelBooking; className?: string }) {
  if (!cancel.unsure || cancel.dialog.open) return null
  return (
    <div className={className}>
      <CommandNotice id={id} state={REFUSED} words={CANCEL_WORDS} rejected={cancel.notice} howToCheck="" />
    </div>
  )
}

/** 취소됐는지 모르는 예약의 줄에 남는 안내. 그 예약의 대리 취소만 막는다. */
export function CancelLost({ id, className }: { id: string; className?: string }) {
  return (
    <p id={id} role="alert" className={cn('text-gym-label-14 font-semibold text-gym-warn', className)}>
      {CANCEL_WORDS.unknown}. {CANCEL_WORDS.doNotRepeat}
    </p>
  )
}
