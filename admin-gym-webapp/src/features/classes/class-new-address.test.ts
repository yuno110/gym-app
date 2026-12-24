import { expect, test } from 'vitest'
import { classNewSearch, readClassNewAddress } from './class-new-address'

const NONE = { date: null, copy: null, template: null, type: null }
const read = (search: string) => readClassNewAddress(new URLSearchParams(search))

test('날짜와 ID를 읽고, 같은 차례의 주소로 되돌린다', () => {
  const id = '0b7e2f64-5c1d-4a39-9f0e-2d6c8a1b3e57'
  const search = `date=2027-01-15&copy=${id}&template=${id}&type=${id}`
  expect(read(search)).toEqual({ date: '2027-01-15', copy: id, template: id, type: id })
  expect(classNewSearch(read(search))).toBe(search)
  expect(classNewSearch(NONE)).toBe('')
})

test.each([
  'date=2027-02-30', 'date=2027-1-5', 'date=0002-01-15', 'date=9999-01-01', 'date=', 'date=오늘',
  'copy=', 'copy=a/b', 'copy=../x', 'type=%3Cb%3E', `type=${'a'.repeat(37)}`, 'template=a%20b', 'from=class-new',
])('형식이 틀린 값은 버린다: %s', (search) => {
  expect(read(search)).toEqual(NONE)
})
