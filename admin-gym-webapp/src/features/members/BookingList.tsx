import { useId, useState, type RefObject } from 'react'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { useCommandBlock } from '@/command/use-command'
import { CancelBookingDialog } from '@/features/bookings/CancelBookingDialog'
import { CancelButton } from '@/features/bookings/CancelButton'
import { CancelLost, CancelUnsure } from '@/features/bookings/CancelNotes'
import { useCancelBooking } from '@/features/bookings/use-cancel-booking'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { dateOf, dayLabel, timeRange } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { ExpandButton } from '@/ui/ExpandButton'
import { Panel } from '@/ui/Panel'

type Booking = CenterMember['bookings'][number]

const STATUS = { confirmed: '예약', waiting: '대기', cancelled: '취소됨', expired: '대기 종료' }
const ATTENDANCE = { present: '출석', absent: '결석' }

type Props = {
  member: CenterMember
  /** 새로 읽지 못했다는 안내의 id. 새로 읽은 값이면 비운다. */
  staleId?: string
  /** 상세의 제목. 취소한 줄의 버튼이 사라지면 초점을 받는다. */
  titleRef: RefObject<HTMLElement | null>
}

/** 회원 상세의 예약 구역. 처음에는 서버의 오늘 이후만 보인다. 확정 예약은 여기서 대리 취소한다. */
export function BookingList({ member, staleId, titleRef }: Props) {
  const { centerMemberId, name, bookings, passes = [], today } = member
  const center = useCenterScope()!
  const unsureId = useId()
  const cancel = useCancelBooking({
    path: `members/${centerMemberId}`,
    need: 'member_read',
    notice: '예약을 취소하지 못해 권한을 다시 확인했어요',
  })
  const canCancel = allows(center, 'booking_manage')
  const cancelBlockedBy = !canWrite(center) ? SUSPENDED_NOTE_ID : (staleId ?? (cancel.unsure ? unsureId : undefined))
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
      <CancelUnsure id={unsureId} cancel={cancel} className="mb-gym-12" />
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
              canCancel={canCancel}
              cancelBlockedBy={cancelBlockedBy}
              onCancel={(bookingId, cancelReview) =>
                cancel.ask({ bookingId, cancelReview, centerMemberId, name, classId: booking.classId })
              }
            />
          ))}
        </ul>
      )}
      <CancelBookingDialog dialog={cancel.dialog} titleRef={titleRef} />
    </Panel>
  )
}

type RowProps = {
  booking: Booking
  passName?: string
  open: boolean
  onToggle: () => void
  /** 예약 관리 권한이 있다. */
  canCancel: boolean
  /** 모든 줄의 대리 취소가 함께 막힌 까닭이 있는 곳의 id */
  cancelBlockedBy?: string
  onCancel: (bookingId: string, cancelReview: string) => void
}

/** 휴대폰에서는 누르면 할 일이 펼쳐지는 카드, 600px부터는 할 일까지 보이는 줄이다. */
function BookingRow({ booking, passName, open, onToggle, canCancel, cancelBlockedBy, onCancel }: RowProps) {
  const { centerId } = useCenterScope()!
  const { title, startsAt, endsAt, status, attendance, classId, bookingId, cancelReview } = booking
  const [lostId, savingId] = [useId(), useId()]
  const cancelable = canCancel && status === 'confirmed' && bookingId !== undefined && cancelReview !== undefined
  // 명단에서 저장하던 출석이 끝나기 전에 이 화면으로 왔을 수 있다.
  const input = { bookingId: bookingId ?? '' }
  const saving = useCommandBlock({ operation: 'set_attendance', centerId, input }) === 'running' && cancelable
  const block = useCommandBlock({ operation: 'admin_cancel_booking', centerId, input })
  const lost = block === 'unknown' && cancelable
  const hasActions = classId !== undefined || cancelable
  const date = dateOf(startsAt)
  const when = `${dayLabel(date)} ${timeRange(startsAt, endsAt)}`
  return (
    <li className="relative sm:flex-wrap max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-gym-12 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:px-gym-16 max-sm:py-gym-10 sm:flex sm:min-h-18 sm:items-center sm:border-t sm:border-gym-line sm:py-gym-12">
      <div className="min-w-0 sm:flex-1">
        <p className="text-gym-body-16 font-bold">
          <span className={cn(hasActions && 'max-sm:hidden')}>{title}</span>
          {hasActions && (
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
      {(hasActions || canCancel) && (
        <div
          className={cn(
            'relative z-1 flex sm:flex-none',
            // 버튼이 하나뿐이거나 없는 줄도 상태의 자리가 같다.
            canCancel && 'sm:w-49 lg:max-xl:w-45',
            open && hasActions
              ? 'max-sm:col-span-full max-sm:justify-between max-sm:gap-gym-8 max-sm:mt-gym-10 max-sm:border-t max-sm:border-gym-line max-sm:pt-gym-12 max-sm:pb-gym-4'
              : 'max-sm:hidden',
          )}
        >
          {/* 날짜를 붙여 수업 화면의 일정과 돌아가기가 그 수업의 날이 되게 한다. */}
          {classId && (
            <ActionLink to={`/centers/${centerId}/classes/${classId}?date=${date}`} aria-label={`${when} ${title} 수업 보기`}>
              수업 보기
            </ActionLink>
          )}
          {cancelable && (
            <div className="ml-auto flex">
              <CancelButton
                subject={`${when} ${title}`}
                busy={block === 'running'}
                blockedBy={cancelBlockedBy ?? (lost ? lostId : saving ? savingId : undefined)}
                onPress={() => onCancel(bookingId, cancelReview)}
              />
            </div>
          )}
        </div>
      )}
      {lost && <CancelLost id={lostId} className="col-span-full basis-full pt-gym-8" />}
      {saving && (
        <p id={savingId} className="col-span-full basis-full pt-gym-8 text-gym-label-14 text-gym-muted">
          출석을 저장하는 동안에는 대리 취소를 할 수 없어요.
        </p>
      )}
    </li>
  )
}
