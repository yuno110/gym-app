import { expect, test } from 'vitest'
import { endsMidSyllable } from './typing'

test.each(['ㅋ', '김ㄱ', '김 ㅏ', '새벽ㄳ', 'ㅋ ', 'ㆍ', '\u1100'])('%j는 끝 글자를 아직 적는 중이다', (text) => {
  expect(endsMidSyllable(text)).toBe(true)
})

test.each(['', '김', '샙', 'ㅋ김', '김1', 'Kim', '김 ', '각'.normalize('NFD')])('%j는 끝 글자가 완성됐다', (text) => {
  expect(endsMidSyllable(text)).toBe(false)
})
