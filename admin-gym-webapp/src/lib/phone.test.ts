import { expect, test } from 'vitest'
import { phoneLabel } from './phone'

test('8210과 8자리를 010-0000-0000 꼴로 보인다', () => {
  expect(phoneLabel('821000000101')).toBe('010-0000-0101')
})

test.each(['01000000101', '82100000010', '8210000001011', '821100000101', ''])('꼴이 다른 %j는 그대로 둔다', (phone) => {
  expect(phoneLabel(phone)).toBe(phone)
})
