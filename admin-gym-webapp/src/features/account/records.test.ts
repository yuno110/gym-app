import { describe, expect, test } from 'vitest'
import { APP_OPERATION_GROUPS, appOperationName, OPERATION_GROUPS, OPERATIONS, VIEWS } from '../history/operations'
import { LOGIN_OPERATIONS, loginName } from './login-operations'
import { activitySchema, loginSchema, nextOf } from './records-form'

const page = (count: number) => Array.from({ length: count }, (_, index) => ({ eventId: `e${index + 1}` }))

test('이어 볼 자리는 200건을 채웠을 때만 있고, 마지막 줄이다', () => {
  expect(nextOf([])).toBeUndefined()
  expect(nextOf(page(1))).toBeUndefined()
  expect(nextOf(page(199))).toBeUndefined()
  expect(nextOf(page(200))).toBe('e200')
})

describe('기간. 상한은 없고 나머지는 처리 이력과 같다', () => {
  test.each<[string, string, string, Record<string, string>]>([
    ['하루', '2027-01-12', '2027-01-12', {}],
    ['94일', '2026-10-11', '2027-01-12', {}],
    ['가장 긴 기간', '2000-01-01', '9999-12-30', {}],
    ['거꾸로', '2027-01-12', '2027-01-11', { to: '종료일은 시작일과 같거나 뒤여야 해요.' }],
    ['비움', '', '', { from: '시작일을 골라 주세요.', to: '종료일을 골라 주세요.' }],
    ['첫날보다 앞', '1999-12-31', '2027-01-12', { from: '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.' }],
    ['마지막 날을 넘김', '2027-01-12', '9999-12-31', { to: '9999-12-30까지의 날짜로 골라 주세요.' }],
  ])('%s', (_, from, to, expected) => {
    for (const result of [
      loginSchema.safeParse({ from, to, outcome: '' }),
      activitySchema.safeParse({ from, to, centerId: '', operation: '' }),
    ]) {
      const found = result.success ? {} : Object.fromEntries(result.error.issues.map(({ path, message }) => [path.join(), message]))
      expect(found).toEqual(expected)
    }
  })
})

test('활동 이름은 변경 36개와 조회 23개이고, 조회는 끝에 한 묶음으로 고른다', () => {
  expect(Object.keys(VIEWS)).toHaveLength(23)
  expect(new Set([...Object.keys(OPERATIONS), ...Object.keys(VIEWS)]).size).toBe(59)
  expect(APP_OPERATION_GROUPS.slice(0, 8)).toEqual(OPERATION_GROUPS)
  expect(APP_OPERATION_GROUPS.slice(8).map(({ name, options }) => [name, options.length])).toEqual([['조회', 23]])
  const names = APP_OPERATION_GROUPS.flatMap(({ options }) => options.map(({ name }) => name))
  expect(new Set(names).size).toBe(59)
  for (const name of names) expect(name).not.toMatch(/[a-z_]/i)
  expect([appOperationName('edit_center'), appOperationName('query_members')]).toEqual(['센터 기본 정보 수정', '회원 검색'])
})

test('로그인 이름은 15개이고 겹치지 않는다', () => {
  const names = Object.values(LOGIN_OPERATIONS)
  expect(new Set(names).size).toBe(15)
  // QR과 OTP만 영문이다.
  for (const name of names) expect(name.replace(/QR|OTP/, '')).not.toMatch(/[a-z_]/i)
  expect(loginName('login_otp')).toBe('번호 확인(로그인)')
  expect(['replace_start', 'replace_confirm', 'replace_cancel', 'replace_lock'].map(loginName)).toEqual([
    'OTP 다시 등록 시작', 'OTP 다시 등록 완료', 'OTP 다시 등록 취소', 'OTP 다시 등록 잠김',
  ])
})

test('모르는 이름은 서버의 값을 보이지 않는다', () => {
  for (const name of ['merge_center', 'toString', '__proto__', '', null as unknown as string]) {
    expect([appOperationName(name), loginName(name)], name).toEqual(['이름을 확인하지 못한 일', '이름을 확인하지 못한 일'])
  }
})
