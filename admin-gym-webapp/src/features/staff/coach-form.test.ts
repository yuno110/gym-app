import { expect, test } from 'vitest'
import { PERMISSION_RULES } from '@/access/permission-rules'
import { coachSchema, EMPTY_COACH, isTouched, permissionLines, permissionSummary } from './coach-form'

const EMPTY = '아이디를 입력해 주세요.'
const WRONG = '아이디는 영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자까지 적을 수 있어요.'
const TAKEN = '이미 쓰는 아이디예요. 다른 아이디를 입력해 주세요.'

const problems = (loginId: string, taken: string | null = null) =>
  coachSchema(taken).safeParse({ ...EMPTY_COACH, loginId }).error?.issues.map(({ path, message }) => [path.join('.'), message]) ?? []

test.each([
  ['', EMPTY],
  [' \t ', EMPTY],
  ['abc', WRONG],
  ['a'.repeat(31), WRONG],
  ['가상코치', WRONG],
  ['ab cd', WRONG],
  ['ab@cd', WRONG],
  // 모양만 영문인 전각 글자
  ['ａｂｃｄ', WRONG],
])('아이디 %j는 받지 않는다', (loginId, message) => {
  expect(problems(loginId)).toEqual([['loginId', message]])
})

test('대문자와 앞뒤 공백은 다듬어 보므로 받는다', () => {
  for (const loginId of ['abcd', 'a'.repeat(30), '  Example.Coach_5-A ', 'ABCD\u00a0']) expect(problems(loginId)).toEqual([])
})

test('이미 쓰는 아이디는 다듬은 값이 같은 동안만 막는다', () => {
  expect(problems(' Example-Coach ', 'example-coach')).toEqual([['loginId', TAKEN]])
  expect(problems('example-coach-5', 'example-coach')).toEqual([])
})

test('적거나 고른 것이 있을 때만 버리기 전에 묻는다', () => {
  expect(isTouched(EMPTY_COACH)).toBe(false)
  expect(isTouched({ ...EMPTY_COACH, loginId: '  ' })).toBe(false)
  expect(isTouched({ ...EMPTY_COACH, loginId: 'a' })).toBe(true)
  expect(isTouched({ ...EMPTY_COACH, permissions: [] })).toBe(true)
})

test('권한의 요약은 앞 둘과 나머지의 수다', () => {
  expect(permissionSummary([])).toBe('맡은 업무 없음')
  expect(permissionSummary(['notice_read', 'schedule_read'])).toBe('수업 일정 조회, 공지 조회')
  expect(permissionSummary(PERMISSION_RULES.map(({ id }) => id))).toBe('수업 일정 조회, 수업 참석자 명단 조회 외 10개')
  expect(permissionLines([])).toEqual(['없음(대시보드만 볼 수 있어요)'])
  expect(permissionLines(['notice_read'])).toEqual(['공지 조회'])
})
