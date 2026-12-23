import { useState } from 'react'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterScope } from '@/access/scope'
import { dateOf, dayLabel, timeRange } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { ExpandButton } from '@/ui/ExpandButton'
import { Panel } from '@/ui/Panel'

type Booking = CenterMember['bookings'][number]

const STATUS = { confirmed: '예약', waiting: '대기', cancelled: '취소됨', expired: '대기 종료' }
const ATTENDANCE = { present: '출석', absent: '결석' }

/** 회원 상세의 예약 구역. 처음에는 서버의 오늘 이후만 보인다. */
export function BookingList({ bookings, passes = [], today }: Pick<CenterMember, 'bookings' | 'passes' | 'today'>) {
  const [past, setPast] = useState(false)
  // 자리가 아니라 받은 예약 그대로를 기억한다. 다시 읽어 그 자리에 다른 예약이 오면 접힌다.
  // 달라진 것이 없는 예약은 다시 읽어도 같은 객체라(TanStack Query) 펼친 채로 남는다.
  // 예약의 ID는 예약 관리 권한이 있을 때만 와서 쓰지 못한다.
  const [open, setOpen] = useState<Booking>()
  const shown = bookings.map((booking, at) => ({ booking, at })).filter(({ booking }) => past || dateOf(booking.startsAt) >= today)
  return (
    <Panel
      title="예약"
      rows
      aside={
        <ActionButton tone="text" aria-pressed={past} onClick={() => setPast(!past)} className="border-x-0 px-0">
          {past ? '오늘 이후만 보기' : '지난 예약 보기'}
        </ActionButton>
      }
    >
      {shown.length === 0 ? (
        <p className="text-gym-muted max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:p-gym-16 sm:py-gym-12">
          {past ? '예약한 기록이 없어요.' : '오늘 이후 예약이 없어요.'}
        </p>
      ) : (
        <ul className="max-sm:grid max-sm:gap-gym-8">
          {shown.map(({ booking, at }) => (
            <BookingRow
              key={at}
              booking={booking}
              passName={passes.find(({ passId }) => passId === booking.passId)?.name}
              open={open === booking}
              onToggle={() => setOpen(open === booking ? undefined : booking)}
            />
          ))}
        </ul>
      )}
    </Panel>
  )
}

type RowProps = { booking: Booking; passName?: string; open: boolean; onToggle: () => void }

/** 휴대폰에서는 누르면 할 일이 펼쳐지는 카드, 600px부터는 할 일까지 보이는 줄이다. */
function BookingRow({ booking, passName, open, onToggle }: RowProps) {
  const center = useCenterScope()
  const { title, startsAt, endsAt, status, attendance, classId } = booking
  const date = dateOf(startsAt)
  const when = `${dayLabel(date)} ${timeRange(startsAt, endsAt)}`
  return (
    <li className="relative max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-gym-12 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:px-gym-16 max-sm:py-gym-10 sm:flex sm:min-h-18 sm:items-center sm:border-t sm:border-gym-line sm:py-gym-12">
      <div className="min-w-0 sm:flex-1">
        <p className="text-gym-body-16 font-bold">
          <span className={cn(classId && 'max-sm:hidden')}>{title}</span>
          {classId && (
            // 카드 어디를 눌러도 펼쳐진다.
            <ExpandButton
              name={title}
              open={open}
              onToggle={onToggle}
              className="min-h-0 after:absolute after:inset-0 after:rounded-gym-16"
            />
          )}
        </p>
        <p className="text-gym-small-13 text-gym-muted">
          <span className="whitespace-nowrap">{when}</span>
          {passName && ` · ${passName}`}
        </p>
      </div>
      <p className="flex flex-col max-sm:text-right sm:w-20 sm:flex-none lg:max-xl:w-16">
        <strong className="font-bold">{STATUS[status]}</strong>
        {status === 'confirmed' && (
          <span className="text-gym-small-13 text-gym-muted">{attendance ? ATTENDANCE[attendance] : '확인 전'}</span>
        )}
      </p>
      {classId && center && (
        <div
          className={cn(
            'relative z-1 flex sm:flex-none',
            open
              ? 'max-sm:col-span-full max-sm:mt-gym-10 max-sm:border-t max-sm:border-gym-line max-sm:pt-gym-12 max-sm:pb-gym-4'
              : 'max-sm:hidden',
          )}
        >
          {/* 날짜를 붙여 수업 화면의 일정과 돌아가기가 그 수업의 날이 되게 한다. */}
          <ActionLink
            to={`/centers/${center.centerId}/classes/${classId}?date=${date}`}
            aria-label={`${when} ${title} 수업 보기`}
          >
            수업 보기
          </ActionLink>
        </div>
      )}
    </li>
  )
}
