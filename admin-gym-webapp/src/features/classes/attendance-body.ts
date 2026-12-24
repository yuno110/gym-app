import { setAttendance } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { AttendanceBody, BookingResult, RosterEntry } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { phaseOf } from './class-phase'

export type Mark = NonNullable<RosterEntry['attendance']>
export const MARK_NAMES: Record<Mark, string> = { present: '출석', absent: '결석' }

type WithoutId<B> = B extends unknown ? Omit<B, 'requestId'> : never
export type AttendanceInput = WithoutId<AttendanceBody>

/** 앱 관리자가 이미 체크한 값을 바꿀 때만 사유가 있어야 한다. */
export const needsReason = (byAppAdmin: boolean, seen: Mark | null) => byAppAdmin && seen !== null

/**
 * 역할과 경우별 본문. seen은 누를 때 화면에 보인 값이다.
 * 필요 없는 대조 값이나 사유는 키도 넣지 않는다. 넣으면 서버가 INVALID_INPUT으로 거절한다.
 */
export function attendanceInput(byAppAdmin: boolean, seen: Mark | null, attendance: Mark, reason = ''): AttendanceInput {
  if (!byAppAdmin) return { attendance }
  return seen === null ? { attendance, expectedAttendance: null } : { attendance, expectedAttendance: seen, reason }
}

/** 출석 한 건을 저장한다. 응답에 값이 없어 다시 읽어야 바뀐 값을 안다. 저장하는 사이 회원 상세로 갔을 수도 있다. */
export function saveAttendance(
  centerId: string,
  { bookingId, name }: Pick<RosterEntry, 'bookingId' | 'name'>,
  input: AttendanceInput,
): Command<BookingResult> {
  return {
    operation: 'set_attendance',
    centerId,
    input: { bookingId, ...input },
    confirm: 'x8',
    rereads: ['classRoster', 'member'],
    label: { name, done: '출석을 저장했어요' },
    send: (options, requestId) =>
      setAttendance({ ...options, path: { centerId, bookingId }, body: { ...input, requestId } }),
  }
}

/** 시작 정각부터 체크할 수 있다. 서버의 시각을 모르면 막지 않고 서버의 답으로 알린다. */
export const canCheckAt = (time: { startsAt: string; endsAt: string }, asOf: string | undefined) =>
  asOf === undefined || phaseOf(time, asOf) !== 'before'
