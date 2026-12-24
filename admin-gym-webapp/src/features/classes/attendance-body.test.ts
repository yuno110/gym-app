import { expect, test } from 'vitest'
import { attendanceInput, canCheckAt, needsReason, saveAttendance } from './attendance-body'

test.each([
  ['직원의 첫 체크', false, null, { attendance: 'present' }],
  ['직원의 정정', false, 'absent', { attendance: 'present' }],
  ['앱 관리자의 첫 체크', true, null, { attendance: 'present', expectedAttendance: null }],
  ['앱 관리자의 정정', true, 'absent', { attendance: 'present', expectedAttendance: 'absent', reason: '잘못 눌렀어요' }],
] as const)('본문: %s', (_, byAppAdmin, seen, input) => {
  // 사유를 함께 주어도 필요 없는 경우에는 키가 없다.
  expect(attendanceInput(byAppAdmin, seen, 'present', '잘못 눌렀어요')).toStrictEqual(input)
})

test('사유는 앱 관리자가 이미 체크한 값을 바꿀 때만 받는다', () => {
  expect([needsReason(false, null), needsReason(false, 'present'), needsReason(true, null)]).toEqual([false, false, false])
  expect(needsReason(true, 'present')).toBe(true)
})

test('결과를 묻는 입력에는 예약과 보낸 값만 있고, 끝나면 명단과 회원 상세를 다시 읽는다', () => {
  const command = saveAttendance('c1', { bookingId: 'b1', name: '강예시' }, attendanceInput(true, null, 'absent'))
  expect(command.input).toStrictEqual({ bookingId: 'b1', attendance: 'absent', expectedAttendance: null })
  expect(command.rereads).toEqual(['classRoster', 'member'])
})

const time = { startsAt: '2027-01-12T10:00:00Z', endsAt: '2027-01-12T10:50:00Z' }

test.each([
  ['2027-01-12T09:59:59.999Z', false],
  ['2027-01-12T10:00:00Z', true],
  ['2027-01-12T19:00:00+09:00', true],
  ['2027-01-12T12:00:00Z', true],
  // 수업 정보를 읽지 못해 서버의 시각을 모른다. PC의 시계를 쓰지 않는다.
  [undefined, true],
])('서버의 시각이 %s이면 체크할 수 있는지: %s', (asOf, can) => {
  expect(canCheckAt(time, asOf)).toBe(can)
})
