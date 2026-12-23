import { expect, test } from 'vitest'
import { countChars, trimEnds } from './text'

test('글자 수: 이모지와 한글을 섞은 100자와 101자를 서버처럼 코드 포인트로 센다', () => {
  const hundred = '가😀'.repeat(50)
  expect(countChars(hundred)).toBe(100)
  expect(countChars(`${hundred}나`)).toBe(101)
  // UTF-16으로 세면 150자다.
  expect(hundred).toHaveLength(150)
  // 이어 붙인 이모지는 하나로 보여도 서버가 코드 포인트마다 센다.
  expect(countChars('👨‍👩‍👧')).toBe(5)
  expect(countChars('')).toBe(0)
})

test('앞뒤 공백만 빼고 가운데 공백은 그대로 둔다', () => {
  expect(trimEnds('  그룹  수업 ')).toBe('그룹  수업')
  expect(trimEnds(' \n\t　')).toBe('')
})
