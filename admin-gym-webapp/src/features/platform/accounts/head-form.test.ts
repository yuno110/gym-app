import { expect, it } from 'vitest'
import type { StaffAccount, StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'
import { centerName, centerOf } from './account-text'
import { headSchema, optionOf, pickable, refusedBy } from './head-form'

const center = (centerId: string, headIssued: boolean, name = `가상 센터 ${centerId}`): StaffCenters[number] => ({
  centerId,
  name,
  address: `가상시 예시로 ${centerId.slice(1)}`,
  headIssued,
  centerStatus: 'active',
  statusVersion: 1,
})
const CENTERS = [center('c1', true), center('c2', false), center('c3', true, '가상 새벽 요가'), center('c4', false, '가상 새벽 요가')]
const head = (centerId: string): StaffAccount => ({ accountId: `a-${centerId}`, loginId: 'example-head', role: 'head', centerId, version: 1 })
const ADMIN: StaffAccount = { accountId: 'a0', loginId: 'example-admin', role: 'app_admin', centerId: null, version: null }

it('계정의 센터 이름을 centerId로 맞추고, 이름이 같은 센터를 섞지 않는다', () => {
  expect(centerOf(head('c4'), CENTERS)).toBe(CENTERS[3])
  expect(centerName(head('c1'), CENTERS, false)).toBe('가상 센터 c1')
  expect(centerOf(ADMIN, CENTERS)).toBeUndefined()
})

it('맞는 센터가 없거나 센터를 읽지 못했으면 이름을 확인하지 못했다고 한다', () => {
  expect(centerName(head('c9'), CENTERS, false)).toBe('센터 이름을 확인하지 못했어요')
  expect(centerName(head('c1'), undefined, false)).toBe('센터 이름을 확인하지 못했어요')
  expect(centerName(head('c1'), undefined, true)).toBe('센터 이름을 불러오고 있어요')
})

it('최고 관리자가 없는 센터만 고르고, 생성의 결과를 모르는 센터는 그사이 생겼어도 남긴다', () => {
  expect(pickable(CENTERS, []).map(optionOf)).toEqual([
    { id: 'c2', name: '가상 센터 c2 (가상시 예시로 2)' },
    { id: 'c4', name: '가상 새벽 요가 (가상시 예시로 4)' },
  ])
  expect(pickable(CENTERS, ['c3']).map(({ centerId }) => centerId)).toEqual(['c2', 'c3', 'c4'])
})

it('거절된 까닭은 그 센터에 최고 관리자가 생겼으면 발급이고, 아니면 아이디다', () => {
  expect(refusedBy('c1', CENTERS)).toBe('issued')
  expect(refusedBy('c2', CENTERS)).toBe('taken')
  // 센터를 지우는 길은 없다. 목록에 없으면 최고 관리자가 생긴 것으로 보지 않는다.
  expect(refusedBy('c9', CENTERS)).toBe('taken')
})

it('센터를 고르고 규칙에 맞는 아이디를 적어야 하며, 서버가 쓴다고 한 아이디는 다듬은 값으로 막는다', () => {
  const problems = (form: object, taken: string | null = null) =>
    headSchema(taken).safeParse(form).error?.issues.map(({ path, message }) => [path[0], message]) ?? []
  expect(problems({ centerId: '', loginId: 'ab' }).map(([field]) => field)).toEqual(['centerId', 'loginId'])
  expect(problems({ centerId: 'c2', loginId: ' Example-Head ' })).toEqual([])
  expect(problems({ centerId: 'c2', loginId: ' Example-Head ' }, 'example-head')).toEqual([
    ['loginId', '이미 쓰는 아이디예요. 다른 아이디를 입력해 주세요.'],
  ])
})
