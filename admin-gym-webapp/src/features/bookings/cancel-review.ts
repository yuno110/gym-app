import { adminCancelBooking } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { AdminClassList, BookingResult, CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'

type Booking = CenterMember['bookings'][number]

/** 대리 취소를 누른 줄의 예약. cancelReview는 그 줄을 읽을 때 서버가 준 값이다. */
export type CancelTarget = {
  bookingId: string
  centerMemberId: string
  /** 회원의 이름 */
  name: string
  cancelReview: string
  /** 일정 조회 권한이 있을 때만 안다. */
  classId?: string
}

/** 회원을 다시 읽어 찾은 확정 예약. 대조 값, 경고, 사유가 있어야 하는지는 모두 서버가 준 그대로다. */
export type Review = {
  member: CenterMember
  booking: Booking
  cancelReview: string
  warningRequired: boolean
  noteRequired: boolean
}

/** 확정 예약이 아니거나 없으면 null이다. 대조 값은 확정 예약에만 온다. */
export function findReview(member: CenterMember, bookingId: string): Review | null {
  const booking = member.bookings.find((it) => it.bookingId === bookingId)
  if (booking?.status !== 'confirmed') return null
  const { cancelReview, warningRequired, noteRequired } = booking
  if (cancelReview === undefined || warningRequired === undefined || noteRequired === undefined) return null
  return { member, booking, cancelReview, warningRequired, noteRequired }
}

/**
 * 보내기 직전에 다시 읽은 것이 창에 보인 것과 같은지.
 * 경고가 바뀌면 서버의 대조 값도 함께 바뀌므로 경고부터 본다. 바뀐 내용을 보이고 다시 확인받는다.
 */
export function compareReview(seen: Review, now: Review | null, note: string): 'same' | 'changed' | 'warning' | 'note' {
  if (!now) return 'changed'
  if (now.warningRequired !== seen.warningRequired) return 'warning'
  if (now.cancelReview !== seen.cancelReview) return 'changed'
  return now.noteRequired && !note ? 'note' : 'same'
}

/** 안내에만 쓰는 수업 한 건의 시각 */
export type ClassTimes = Pick<AdminClassList['classes'][number], 'cancelClosesAt' | 'endsAt'> & Pick<AdminClassList, 'asOf'>

/** 빈자리가 대기자에게 넘어가는지. 취소 마감 정각부터 넘어가지 않는다. 수업을 읽지 못했으면 모른다. */
export function vacancyOf(times: ClassTimes | null): 'passes' | 'stays' | 'unknown' {
  if (!times) return 'unknown'
  return Date.parse(times.asOf) < Date.parse(times.cancelClosesAt) ? 'passes' : 'stays'
}

const VACANCY = {
  passes: '빈자리는 대기 1순위 회원에게 자동으로 넘어가요.',
  stays: '취소 마감이 지나 빈자리가 대기자에게 넘어가지 않아요.',
  unknown: '취소 마감 전이면 빈자리가 대기 1순위 회원에게 자동으로 넘어가고, 마감 뒤면 넘어가지 않아요.',
}
const SUSPENDED_VACANCY = [
  '센터 정지 중에는 빈자리가 나도 대기자가 자동으로 확정되지 않아요. 대기 순서는 그대로예요.',
  '정지 중에도 취소 마감이 되면 남은 대기는 끝나고 대기 종료 알림이 가요.',
  '복구하면 취소 마감 전인 수업만 기존 순서대로 다시 확인해 확정해요.',
]

type Situation = { times: ClassTimes | null; suspended: boolean; byAppAdmin: boolean }

/** 예약에 쓴 수강권. 수강권 조회 권한이 없으면 passes가 오지 않아 모른다. */
export const passOf = ({ member, booking }: Review) => member.passes?.find(({ passId }) => passId === booking.passId)

/** 지금 쓸 수 없는 수강권의 경고. 횟수가 복구된다는 말은 횟수제인 것을 알 때만 한다. */
export const warningOf = (review: Review): string =>
  passOf(review)?.kind === 'count' ? '횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요' : '이 수강권은 지금 쓸 수 없어요'

/** 예약에 쓴 수강권에 생기는 일. 수강권 조회 권한이 없으면 기간제인지 모르므로 두 경우를 모두 적는다. */
function refundOf(review: Review): string {
  if (!review.member.passes) return '예약이 취소되고 횟수가 1회 복구돼요. 기간제 수강권은 횟수가 바뀌지 않아요.'
  return passOf(review)?.kind === 'unlimited' ? '예약이 취소돼요. 기간제 수강권은 횟수가 바뀌지 않아요.' : '예약이 취소되고 횟수가 1회 복구돼요.'
}

/**
 * 어느 알림이 가는지. 직원은 끝난 수업부터 사유가 있어야 한다. 앱 관리자는 늘 있어야 해서 수업의 시각으로 알고, 그 수업을
 * 읽지 못했으면 종류를 말하지 않는다.
 */
function notifiedOf({ noteRequired }: Review, { times, byAppAdmin }: Situation): string {
  const ended = byAppAdmin ? times && Date.parse(times.asOf) >= Date.parse(times.endsAt) : noteRequired
  if (ended === null) return '회원에게 알림이 가요.'
  return ended ? '회원에게 지난 기록을 취소했다는 알림이 가요.' : '회원에게 수업 취소 알림이 가요.'
}

/** 취소하면 생기는 일 */
export function cancelEffects(review: Review, situation: Situation): string[] {
  return [
    refundOf(review),
    '회원의 취소 가능 횟수는 줄지 않아요.',
    {
      active: notifiedOf(review, situation),
      disconnected: '연결이 끊긴 회원에게는 알림이 가지 않아요.',
      withdrawn: '탈퇴한 회원에게는 알림이 가지 않아요.',
    }[review.member.status],
    '누가 언제 왜 취소했는지 이력에 남아요.',
    ...(situation.suspended ? SUSPENDED_VACANCY : [VACANCY[vacancyOf(situation.times)]]),
  ]
}

/** 예약 한 건을 대리 취소한다. 네 값을 늘 보낸다. note는 앱 관리자의 사유도 받고, 비우면 null이다. */
export function cancelBooking(
  centerId: string,
  { bookingId, name }: Pick<CancelTarget, 'bookingId' | 'name'>,
  { cancelReview, warningRequired }: Pick<Review, 'cancelReview' | 'warningRequired'>,
  note: string,
): Command<BookingResult> {
  const input = { note: note || null, cancelReview, warningConfirmed: warningRequired }
  return {
    operation: 'admin_cancel_booking',
    centerId,
    input: { bookingId, ...input },
    confirm: 'x8',
    rereads: CANCEL_REREADS,
    label: { name, done: CANCELLED },
    send: (options, requestId) =>
      adminCancelBooking({ ...options, path: { centerId, bookingId }, body: { ...input, requestId } }),
  }
}

export const CANCELLED = '예약을 취소했어요'
/** 볼 권한이 있어 화면에 떠 있는 것만 다시 읽힌다. 처리 중에 일정이나 수업 상세로 갔어도 일정의 인원이 맞는다. */
export const CANCEL_REREADS: Command<BookingResult>['rereads'] = ['member', 'class', 'classRoster', 'classes']
