import { describe, expect, test } from 'vitest'
import { FIRST_SEARCH, fromOneField, looksForAllActive, queryOf, toOneField, type MemberSearch } from './member-search'

const bodyOf = (more: Partial<MemberSearch>) => queryOf({ ...FIRST_SEARCH, ...more }).body

test('처음에는 등록됨만 고른 조건이고 다른 키는 없다', () => {
  expect(bodyOf({})).toStrictEqual({ statuses: ['active'] })
})

describe('이름', () => {
  test.each([
    ['  김가상 ', '김가상'],
    ['\t김가상\u3000', '김가상'],
    ['\u3000김 가상\n', '김 가상'],
    ['Kim', 'Kim'],
  ])('%j는 앞뒤 공백만 뺀다', (name, sent) => {
    expect(bodyOf({ name })).toStrictEqual({ name: sent, statuses: ['active'] })
  })

  test.each(['', '   ', '\t', '\u3000 \u3000'])('%j는 비었으므로 키를 뺀다', (name) => {
    expect(bodyOf({ name })).toStrictEqual({ statuses: ['active'] })
  })
})

describe('번호', () => {
  test.each([
    ['010-0000-0106', '01000000106'],
    ['010 0000\u30000106', '01000000106'],
    ['0', '0'],
    ['0106', '0106'],
    ['821000000106', '821000000106'],
  ])('%j는 %j로 보낸다. 82를 붙여 적어도 010으로 바꾸지 않는다', (phone, sent) => {
    expect(bodyOf({ phone })).toStrictEqual({ phoneDigits: sent, statuses: ['active'] })
  })

  test.each(['', ' ', '-', ' - '])('%j는 숫자가 없으므로 키를 뺀다', (phone) => {
    expect(bodyOf({ phone })).toStrictEqual({ statuses: ['active'] })
  })

  test.each(['010-가나다', '010a', '０１０', '+82', '010.0000', '1234567890123'])('%j는 보내지 않는다', (phone) => {
    expect(queryOf({ ...FIRST_SEARCH, phone })).toEqual({ body: null, badDigits: true, noStatus: false })
  })
})

describe('상태', () => {
  test('모두 풀면 보내지 않는다', () => {
    expect(queryOf({ ...FIRST_SEARCH, statuses: [] })).toEqual({ body: null, badDigits: false, noStatus: true })
  })

  test('셋을 모두 고르면 키를 뺀다', () => {
    expect(bodyOf({ statuses: ['withdrawn', 'active', 'disconnected'] })).toStrictEqual({})
  })

  test('고른 차례가 달라도 같은 본문이다', () => {
    const expected = { statuses: ['active', 'withdrawn'] }
    expect(bodyOf({ statuses: ['withdrawn', 'active'] })).toStrictEqual(expected)
    expect(bodyOf({ statuses: ['active', 'withdrawn'] })).toStrictEqual(expected)
  })
})

describe('휴대폰의 한 칸', () => {
  const EMPTY = { name: '', phone: '' }

  test.each(['010', '010-0000', '0106 ', ' 01 0', '-', ''])('%j는 번호다', (value) => {
    expect(fromOneField(value, EMPTY)).toEqual({ name: '', phone: value })
  })

  test.each(['김가상', '김1', '010가', '０１０', 'a', '010.'])('%j는 이름이다', (value) => {
    expect(fromOneField(value, EMPTY)).toEqual({ name: value, phone: '' })
  })

  test('적은 글자가 그대로 보이고, 두 칸을 모두 적었으면 둘 다 보인다', () => {
    for (const value of ['김가상 ', '010-', ' ']) expect(toOneField({ ...FIRST_SEARCH, ...fromOneField(value, EMPTY) })).toBe(value)
    expect(toOneField({ ...FIRST_SEARCH, name: '김가상', phone: '010' })).toBe('김가상 010')
  })

  test.each([
    ['번호를 이어 적음', '김가상 0103', { name: '김가상', phone: '0103' }],
    ['번호를 줄임', '김가상 01', { name: '김가상', phone: '01' }],
    ['번호에 공백을 적음', '김가상 010 ', { name: '김가상', phone: '010 ' }],
    ['이름을 고침', '김가 010', { name: '김가', phone: '010' }],
    ['이름 앞에 적음', '새 김가상 010', { name: '새 김가상', phone: '010' }],
    ['이름을 다 지움', ' 010', { name: '', phone: ' 010' }],
    ['번호를 다 지움', '김가상 ', { name: '김가상 ', phone: '' }],
    ['번호 뒤에 글자를 적음', '김가상 010가', { name: '김가상 010가', phone: '' }],
    ['통째로 바꿈', '이샘플', { name: '이샘플', phone: '' }],
  ])('두 칸을 모두 적고 폭을 줄인 뒤 %s: 고친 쪽만 바뀌고 적은 글자가 그대로 보인다', (_, value, texts) => {
    expect(fromOneField(value, { name: '김가상', phone: '010' })).toEqual(texts)
    expect(toOneField(texts)).toBe(value)
  })

  test('이름에 숫자와 공백이 있어도 이름의 자리는 그대로다', () => {
    const before = { name: '김 1', phone: '010' }
    expect(fromOneField('김 1 0103', before)).toEqual({ name: '김 1', phone: '0103' })
  })

  test('번호 없이 적은 이름은 뒤에 숫자가 있어도 이름이다', () => {
    const before = { name: '김가상', phone: '' }
    expect(fromOneField('김가상 0103', before)).toEqual({ name: '김가상 0103', phone: '' })
  })
})

test('등록된 회원 전체를 물었을 때만 빈 결과가 "아직 없음"이다', () => {
  expect(looksForAllActive({ statuses: ['active'] })).toBe(true)
  expect(looksForAllActive({ statuses: ['active', 'withdrawn'] })).toBe(true)
  expect(looksForAllActive({})).toBe(true)
  expect(looksForAllActive({ statuses: ['withdrawn'] })).toBe(false)
  expect(looksForAllActive({ name: '김' })).toBe(false)
  expect(looksForAllActive({ phoneDigits: '0' })).toBe(false)
})
