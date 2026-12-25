import { expect, test } from 'vitest'
import type { StaffAccount } from '../../../../../contracts/generated/admin/types.gen.js'
import { headOf } from './center-head'

const head = (centerId: string, loginId = `head-${centerId}`): StaffAccount => ({
  accountId: `account-${loginId}`,
  centerId,
  loginId,
  role: 'head',
  version: 1,
})
const APP_ADMIN: StaffAccount = { accountId: 'account-app', centerId: null, loginId: 'example-app', role: 'app_admin', version: null }

test.each<[string, boolean, StaffAccount[], ReturnType<typeof headOf>]>([
  ['발급됐고 계정도 있다', true, [APP_ADMIN, head('c2'), head('c1')], { kind: 'issued', accountId: 'account-head-c1', loginId: 'head-c1' }],
  ['발급 전이고 계정도 없다', false, [APP_ADMIN, head('c2')], { kind: 'none' }],
  ['발급됐다는데 계정이 없다', true, [APP_ADMIN, head('c2')], { kind: 'mismatch' }],
  ['발급 전이라는데 계정이 있다', false, [head('c1')], { kind: 'mismatch' }],
  ['계정이 둘이면 어느 쪽인지 모른다', true, [head('c1'), head('c1', 'other')], { kind: 'mismatch' }],
  ['목록이 비었고 발급 전이다', false, [], { kind: 'none' }],
])('%s', (_, headIssued, accounts, expected) => {
  expect(headOf({ centerId: 'c1', headIssued }, accounts)).toEqual(expected)
})
