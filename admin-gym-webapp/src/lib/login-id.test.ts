import { expect, test } from 'vitest'
import { isLoginId, normalizeLoginId } from './login-id'

test('아이디의 앞뒤 공백을 빼고 영문 대문자를 소문자로 바꾼다', () => {
  expect(normalizeLoginId('  Example.Head_1-A\t')).toBe('example.head_1-a')
  expect(normalizeLoginId('가운데 공백')).toBe('가운데 공백')
})

test.each([
  ['abcd', true],
  ['a.b_c-9', true],
  ['a'.repeat(30), true],
  ['abc', false],
  ['a'.repeat(31), false],
  ['Abcd', false],
  ['ab cd', false],
  ['가상코치', false],
  // 소문자로 바꾸면 k가 되는 켈빈 기호. 영문이 아니므로 받지 않는다.
  [normalizeLoginId('\u212Aabc'), false],
])('아이디 %j의 규칙 검사는 %s', (value, expected) => {
  expect(isLoginId(value)).toBe(expected)
})
