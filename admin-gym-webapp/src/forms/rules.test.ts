import { expect, test } from 'vitest'
import { dateProblem, numberProblem, textProblem, toInteger } from './rules'

test('글자 칸: 100자까지 받고 101자부터 넘쳤다고 한다', () => {
  const rule = { label: '제목', max: 100, empty: '제목을 입력해 주세요.' }
  expect(textProblem('가😀'.repeat(50), rule)).toBeUndefined()
  expect(textProblem('가😀'.repeat(50) + '나', rule)).toBe('제목은 100자까지 적을 수 있어요.')
  expect(textProblem('  ', rule)).toBe('제목을 입력해 주세요.')
  expect(textProblem('', { label: '설명', max: 2000 })).toBeUndefined()
  expect(textProblem('가'.repeat(2001), { label: '설명', max: 2000 })).toBe('설명은 2,000자까지 적을 수 있어요.')
})

test('글자 칸: 앞뒤 공백을 빼고 보내는 칸은 뺀 글자로 센다', () => {
  const name = ` ${'가'.repeat(50)} `
  expect(textProblem(name, { label: '종류 이름', max: 50, trims: true })).toBeUndefined()
  expect(textProblem(name, { label: '종류 이름', max: 50 })).toBe('종류 이름은 50자까지 적을 수 있어요.')
})

test('숫자 칸: 0부터 int32까지의 정수만 받는다', () => {
  const rule = { label: '전체 횟수', empty: '전체 횟수를 입력해 주세요.' }
  for (const value of ['0', '20', ' 007 ', '2147483647']) expect(numberProblem(value, rule)).toBeUndefined()
  expect(numberProblem('2147483648', rule)).toBe('전체 횟수는 2,147,483,647 이하의 숫자로 입력해 주세요.')
  for (const value of ['-1', '1.5', '1e3', '열', '１', '0x10']) {
    expect(numberProblem(value, rule), value).toBe('전체 횟수는 0 이상의 숫자로 입력해 주세요.')
  }
  expect(numberProblem(' ', rule)).toBe('전체 횟수를 입력해 주세요.')
  expect(numberProblem('0', { label: '정원', min: 1 })).toBe('정원은 1 이상의 숫자로 입력해 주세요.')
  expect(numberProblem('', { label: '대기 정원' })).toBeUndefined()
  expect(toInteger(' 007 ')).toBe(7)
})

test('날짜 칸: 비었거나 정한 날짜를 넘으면 알린다', () => {
  const empty = '시작일을 골라 주세요.'
  expect(dateProblem('9999-12-31', { empty })).toBeUndefined()
  expect(dateProblem('', { empty })).toBe(empty)
  expect(dateProblem('10000-01-01', { empty })).toBe('9999-12-31까지의 날짜로 골라 주세요.')
  expect(dateProblem('9999-12-31', { empty, last: '9999-12-30' })).toBe('9999-12-30까지의 날짜로 골라 주세요.')
})

test('날짜 칸: 연도를 다 치지 않은 날짜는 받지 않고, 2000년부터는 지난 날짜도 받는다', () => {
  const empty = '시작일을 골라 주세요.'
  for (const value of ['0002-01-14', '0027-01-14', '0202-01-14', '1999-12-31']) {
    expect(dateProblem(value, { empty }), value).toBe('연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.')
  }
  expect(dateProblem('2000-01-01', { empty })).toBeUndefined()
})
