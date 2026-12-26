import type { To } from 'react-router'
import { cn } from '@/lib/utils'
import { timeOf } from '@/lib/datetime'
import { Chip } from '@/ui/Chip'
import { ListRow, RowLink } from '@/ui/ListRow'
import { classTags, coachLabel, endLabel, peopleLabel, showsWaiting, type AdminClass } from './class-phase'

type Props = {
  item: AdminClass
  /** 서버가 조회한 시각 */
  asOf: string
  current: boolean
  to: To
}

/** 일정의 수업 한 줄. 폐강한 수업은 인원을 비운다. */
export function ScheduleRow({ item, asOf, current, to }: Props) {
  const { title, startsAt, endsAt, classTypeName, instructorName, confirmedCount, capacity, waitingCount, waitCapacity } = item
  return (
    <ListRow current={current} className="flex gap-gym-8">
      <p className="w-12 shrink-0">
        <span className="block text-gym-body-16 font-bold">{timeOf(startsAt)}</span>
        <span className="block text-gym-small-13 text-gym-muted">~{endLabel(startsAt, endsAt)}</span>
      </p>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-x-gym-8">
          <RowLink to={to} current={current} className="block text-gym-body-16 font-bold">
            {title}
          </RowLink>
          <span className="inline-flex shrink-0 gap-gym-4">
            {classTags(item, asOf).map(({ name, tone }) => (
              <Chip key={name} tone={tone}>
                {name}
              </Chip>
            ))}
          </span>
        </div>
        <div className="mt-gym-2 flex items-start justify-between gap-x-gym-8 text-gym-small-13 text-gym-muted">
          <p>
            <span className="inline-block max-w-full">{classTypeName}</span> ·{' '}
            <span className="inline-block max-w-full">{coachLabel(instructorName)}</span>
          </p>
          {item.cancelledAt === null && (
            <p className="shrink-0 whitespace-nowrap">
              <strong className={cn(confirmedCount >= capacity ? 'text-gym-warn' : 'text-gym-text')}>
                {peopleLabel(confirmedCount, capacity)}
              </strong>
              {showsWaiting(waitingCount, waitCapacity) && ` · 대기 ${peopleLabel(waitingCount, waitCapacity)}`}
            </p>
          )}
        </div>
      </div>
    </ListRow>
  )
}
