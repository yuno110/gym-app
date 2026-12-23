import { expect, test } from 'vitest'
import { passwordProblem } from './password-rule'

test.each([
  ['Abcdef1!', null],
  ['Abcde1!', 'weak'],
  ['abcdef1!', 'weak'],
  ['ABCDEF1!', 'weak'],
  ['Abcdefg!', 'weak'],
  ['Abcdefg1', 'weak'],
  // 목록에 없는 기호는 특수문자가 아니다.
  ['Abcdef1€', 'weak'],
  ['Abcdef1 ', 'weak'],
])('비밀번호 %j의 규칙 검사는 %s', (value, expected) => {
  expect(passwordProblem(value)).toBe(expected)
})

test('특수문자 목록의 글자는 모두 특수문자로 본다', () => {
  for (const special of '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~') {
    expect(passwordProblem(`Abcdef1${special}`), special).toBeNull()
  }
})

test('글자 수는 코드 포인트로 센다', () => {
  // 그림 글자는 UTF-16으로 두 칸이지만 한 글자다.
  expect(passwordProblem('Aa1!😀😀😀')).toBe('weak')
  expect(passwordProblem('Aa1!😀😀😀😀')).toBeNull()
})

test('길이의 한도는 UTF-8 72바이트이고 한글은 한 글자가 3바이트다', () => {
  expect(passwordProblem(`Aa1!${'a'.repeat(68)}`)).toBeNull()
  expect(passwordProblem(`Aa1!${'a'.repeat(69)}`)).toBe('too-long')
  // 6 + 22 × 3 = 72바이트
  expect(passwordProblem(`Aa1!bb${'가'.repeat(22)}`)).toBeNull()
  expect(passwordProblem(`Aa1!bbb${'가'.repeat(22)}`)).toBe('too-long')
  // 규칙도 어기고 길기도 하면 길다고 알린다.
  expect(passwordProblem('가'.repeat(25))).toBe('too-long')
})
