import { expect, test } from 'vitest'
import {
  dropPermission,
  PERMISSION_RULES,
  permissionNames,
  pickPermission,
  relyingOn,
  START_PERMISSIONS,
} from './permission-rules'
import type { Permission } from './permissions'

const ALL = PERMISSION_RULES.map(({ id }) => id)

// 단계 6 문서의 표를 그대로 옮겼다. 규칙 파일에서 만들지 않는다.
const NEEDS: [Permission, Permission[]][] = [
  ['roster_read', ['schedule_read']],
  ['attendance_write', ['schedule_read', 'roster_read']],
  ['class_manage', ['schedule_read']],
  ['application_manage', ['member_read']],
  ['booking_manage', ['member_read']],
  ['pass_read', ['member_read']],
  ['pass_manage', ['member_read', 'pass_read']],
  ['history_read', ['member_read', 'pass_read']],
  ['notice_manage', ['notice_read']],
]

test('권한은 열둘이고 처음에는 넷을 고른다', () => {
  expect(new Set(ALL).size).toBe(12)
  expect(START_PERMISSIONS).toEqual(['schedule_read', 'roster_read', 'attendance_write', 'notice_read'])
  expect(permissionNames(['notice_read', 'schedule_read'])).toEqual(['수업 일정 조회', '공지 조회'])
  expect(permissionNames([])).toEqual([])
})

test.each(NEEDS)('%s를 고르면 %j도 함께 고른다', (id, needs) => {
  const { picked, added } = pickPermission([], id)
  expect(added).toEqual(needs)
  expect(picked.toSorted()).toEqual([...needs, id].toSorted())
  // 이미 고른 것은 함께 골랐다고 하지 않는다.
  expect(pickPermission(needs, id).added).toEqual([])
})

test('선행 권한이 없는 셋은 그것만 고른다', () => {
  for (const id of ['schedule_read', 'member_read', 'notice_read'] as const) {
    expect(pickPermission([], id)).toEqual({ picked: [id], added: [] })
  }
  expect(PERMISSION_RULES.filter(({ needs }) => needs).map(({ id }) => id)).toEqual(NEEDS.map(([id]) => id))
})

test.each<[Permission, Permission[]]>([
  ['schedule_read', ['roster_read', 'attendance_write', 'class_manage']],
  ['roster_read', ['attendance_write']],
  ['member_read', ['application_manage', 'booking_manage', 'pass_read', 'pass_manage', 'history_read']],
  ['pass_read', ['pass_manage', 'history_read']],
  ['notice_read', ['notice_manage']],
  ['attendance_write', []],
  ['class_manage', []],
  ['application_manage', []],
  ['booking_manage', []],
  ['pass_manage', []],
  ['history_read', []],
  ['notice_manage', []],
])('모두 고른 데서 %s를 풀면 간접 영향까지 %j도 풀린다', (id, relying) => {
  expect(relyingOn(ALL, id)).toEqual(relying)
  expect(dropPermission(ALL, id)).toEqual(ALL.filter((it) => it !== id && !relying.includes(it)))
  // 고르지 않은 업무는 함께 풀린다고 하지 않는다.
  expect(relyingOn([id], id)).toEqual([])
})

test('어떻게 고르고 풀어도 선행 권한이 빠진 목록이 나오지 않고, 순서는 표의 순서다', () => {
  let picked: Permission[] = [...START_PERMISSIONS]
  // 같은 차례가 되풀이되게 정해 둔 수로 고른다.
  for (let step = 0, at = 7; step < 2_000; step += 1) {
    at = (at * 31 + 11) % 997
    const id = ALL[at % ALL.length]!
    picked = picked.includes(id) ? dropPermission(picked, id) : pickPermission(picked, id).picked
    for (const [each, needs] of NEEDS) if (picked.includes(each)) expect(picked).toEqual(expect.arrayContaining(needs))
    expect(picked).toEqual(ALL.filter((it) => picked.includes(it)))
  }
  for (const id of ALL) picked = dropPermission(picked, id)
  expect(picked).toEqual([])
})
