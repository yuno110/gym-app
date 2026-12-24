import { expect, test } from 'vitest'
import { isSavingAttendance } from './use-attendance'

type Entries = Parameters<typeof isSavingAttendance>[0]['entries']
const entry = (operation: string, bookingId: string, { phase = 'running', centerId = 'c1' } = {}) =>
  ({ phase, command: { operation, centerId, input: { bookingId } } }) as unknown as Entries[number]
const roster = { confirmed: [{ bookingId: 'b1' }, { bookingId: 'b2' }] } as Parameters<typeof isSavingAttendance>[2]
const isSaving = (...entries: Entries[number][]) => isSavingAttendance({ entries }, 'c1', roster)

test('이 명단의 출석을 하나라도 저장하는 동안에만 대리 취소와 폐강을 막는다', () => {
  expect(isSaving()).toBe(false)
  expect(isSaving(entry('set_attendance', 'b2'))).toBe(true)
  expect(isSaving(entry('set_attendance', 'b1', { phase: 'unknown' }), entry('set_attendance', 'b2'))).toBe(true)
})

test('다른 명단이나 센터의 출석, 다른 동작, 결과를 모르는 출석은 저장 중이 아니다', () => {
  expect(isSaving(entry('set_attendance', 'b9'))).toBe(false)
  expect(isSaving(entry('set_attendance', 'b1', { centerId: 'c2' }))).toBe(false)
  expect(isSaving(entry('admin_cancel_booking', 'b1'))).toBe(false)
  expect(isSaving(entry('set_attendance', 'b1', { phase: 'unknown' }))).toBe(false)
})
