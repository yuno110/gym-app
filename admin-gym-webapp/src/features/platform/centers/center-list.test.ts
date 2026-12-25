import { expect, it } from 'vitest'
import type { PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'
import { followDetail } from './center-list'

const row = (centerId: string, more: Partial<PlatformCenter> = {}) => ({
  centerId,
  name: `가상 센터 ${centerId}`,
  address: '가상시 예시로 1',
  headIssued: true,
  centerStatus: 'active' as const,
  statusVersion: 2,
  ...more,
})
const detail = (more: Partial<PlatformCenter> = {}): PlatformCenter => ({
  ...row('c1'),
  phone: '010-0000-0001',
  openingHours: '',
  description: '',
  ...more,
})
const LIST = [row('c1'), row('c2')]

it('상세가 뒤에 읽은 것이면 이름, 주소, 발급, 상태를 그 줄에만 맞춘다', () => {
  const now = { name: '새 이름', address: '새 주소', headIssued: false, centerStatus: 'suspended' as const, statusVersion: 3 }
  expect(followDetail(LIST, detail(now), true)).toEqual([row('c1', now), LIST[1]])
})

it('버전이 같으면 목록보다 앞서 읽은 상세를 따르지 않는다', () => {
  expect(followDetail(LIST, detail({ name: '옛 이름' }), false)).toBe(LIST)
  expect(followDetail(LIST, detail({ name: '새 이름' }), true)[0]!.name).toBe('새 이름')
})

it('버전이 오른 상세는 언제 읽었든 따르고, 앞선 버전은 따르지 않는다', () => {
  const suspended = detail({ centerStatus: 'suspended', statusVersion: 3 })
  expect(followDetail(LIST, suspended, false)[0]!.centerStatus).toBe('suspended')
  expect(followDetail(LIST, detail({ centerStatus: 'suspended', statusVersion: 1 }), true)).toBe(LIST)
})

it('같거나 목록에 없는 센터면 받은 목록 그대로다', () => {
  expect(followDetail(LIST, detail(), true)).toBe(LIST)
  expect(followDetail(LIST, detail({ centerId: 'c9' }), true)).toBe(LIST)
})
