import { expect, test } from 'vitest'
import { center } from '@/session/fake-server'
import { allows } from './permissions'

test('최고 관리자는 권한 목록과 관계없이 모두 할 수 있다', () => {
  expect(allows(center('c1', 'head'), 'head', 'class_manage', 'history_read')).toBe(true)
})

test('코치는 필요한 권한이 모두 있어야 한다', () => {
  const coach = center('c1', 'coach', ['member_read'])
  expect(allows(coach)).toBe(true)
  expect(allows(coach, 'member_read')).toBe(true)
  expect(allows(coach, 'member_read', 'pass_read')).toBe(false)
})

test('최고 관리자 전용은 권한을 다 가진 코치도 할 수 없다', () => {
  const coach = center('c1', 'coach', [
    'schedule_read', 'roster_read', 'attendance_write', 'notice_read', 'member_read', 'application_manage',
    'pass_read', 'pass_manage', 'class_manage', 'booking_manage', 'notice_manage', 'history_read',
  ])
  expect(allows(coach, 'head')).toBe(false)
})
