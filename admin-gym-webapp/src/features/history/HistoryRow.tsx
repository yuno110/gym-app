import { ChevronDown, ChevronUp } from 'lucide-react'
import { useId, useRef } from 'react'
import type { Activity } from '../../../../contracts/generated/admin/types.gen.js'
import { dateOf, timeOf } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { HistoryDetail } from './HistoryDetail'
import { actorLine, operationName, targetName } from './operations'

const CELL = 'sm:border-t sm:border-gym-line sm:py-gym-12 sm:pr-gym-12 sm:align-top'
const SMALL = 'max-sm:text-gym-small-13 max-sm:text-gym-muted'

type Props = {
  activity: Activity
  open: boolean
  /** 누른 버튼을 준다. 앞서 펼친 줄이 접혀도 누른 줄이 제자리에 있게 한다. */
  onToggle: (button: HTMLElement) => void
}

/** 이력 한 줄. PC와 태블릿은 표의 줄, 휴대폰은 카드다. 줄 어디를 눌러도 바로 아래로 펼친다. */
export function HistoryRow({ activity, open, onToggle }: Props) {
  const moreId = useId()
  const openerRef = useRef<HTMLButtonElement>(null)
  const { eventId, occurredAt, operation, targetType, targetLabel, memberName } = activity
  const type = targetName(targetType)
  const sub = [targetLabel && targetType !== 'center' && type, memberName && `${memberName} 회원`].filter(Boolean).join(', ')
  const Icon = open ? ChevronUp : ChevronDown
  return (
    <tbody className="max-sm:block max-sm:rounded-gym-16 max-sm:bg-gym-surface">
      <tr
        className={cn(
          'relative max-sm:grid max-sm:min-h-gym-touch-min max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-gym-12 max-sm:gap-y-gym-2 max-sm:px-gym-16 max-sm:py-gym-12',
          open && 'sm:font-semibold',
        )}
      >
        <td className={cn(CELL, SMALL, 'whitespace-nowrap max-sm:col-span-full max-sm:row-start-2')}>
          {dateOf(occurredAt)} {timeOf(occurredAt)}
        </td>
        <td className={cn(CELL, 'max-sm:col-start-1 max-sm:row-start-1')}>
          <button
            ref={openerRef}
            type="button"
            data-event={eventId}
            aria-expanded={open}
            aria-controls={open ? moreId : undefined}
            onClick={({ currentTarget }) => onToggle(currentTarget)}
            className="text-left font-bold after:absolute after:inset-0 after:rounded-gym-16 outline-none! focus-visible:after:outline-(length:--gym-focus-width) focus-visible:after:-outline-offset-3 focus-visible:after:outline-gym-focus"
          >
            {operationName(operation)}
          </button>
        </td>
        <td className={cn(CELL, 'max-sm:col-start-1 max-sm:row-start-3')}>
          <span className="block whitespace-pre-wrap">{targetLabel || type}</span>
          {sub && <span className="block text-gym-small-13 text-gym-muted">{sub}</span>}
        </td>
        {/* 아이디가 길어도 휴대폰에서 한 일과 대상이 밀려 좁아지지 않게 한다. */}
        <td className={cn(CELL, SMALL, 'max-sm:max-w-36 max-sm:col-start-2 max-sm:row-start-3 max-sm:text-right max-sm:leading-(--gym-body-15-lh)')}>
          {actorLine(activity)}
        </td>
        <td className="text-gym-muted max-sm:col-start-2 max-sm:row-start-1 max-sm:self-center max-sm:justify-self-end sm:w-8 sm:border-t sm:border-gym-line sm:py-gym-12 sm:align-top">
          <Icon aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-16 sm:my-[calc((var(--gym-body-15-lh)-var(--gym-icon-16))/2)]" />
        </td>
      </tr>
      {open && (
        <tr id={moreId} className="max-sm:block max-sm:border-t max-sm:border-gym-line max-sm:px-gym-16 max-sm:py-gym-12">
          <td colSpan={5} className="max-sm:block sm:pt-gym-4 sm:pb-gym-20">
            <HistoryDetail eventId={eventId} openerRef={openerRef} />
          </td>
        </tr>
      )}
    </tbody>
  )
}
