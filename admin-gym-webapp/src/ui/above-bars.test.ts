import { expect, test } from 'vitest'
import { liftAbove } from './above-bars'

// 높이 760의 화면에서 아래로부터 96px 위에 놓인 높이 50의 알림
const box = { top: 614, bottom: 664 }
const tabs = { top: 683, bottom: 760 }

test('줄이 없거나 하단 탭만 있으면 제자리다', () => {
  expect(liftAbove(box, [])).toBe(0)
  expect(liftAbove(box, [tabs])).toBe(0)
})

test('하단 탭 위의 실행 줄에서 16px 위로 올린다. 적힌 차례는 상관없다', () => {
  const bar = { top: 606, bottom: 683 }
  expect(box.bottom - liftAbove(box, [bar, tabs])).toBe(606 - 16)
  expect(box.bottom - liftAbove(box, [tabs, bar])).toBe(606 - 16)
})

test('올린 자리가 또 다른 줄을 가리면 그 위로 올린다', () => {
  const [bar, above] = [{ top: 606, bottom: 683 }, { top: 500, bottom: 560 }]
  expect(box.bottom - liftAbove(box, [above, bar, tabs])).toBe(500 - 16)
})

test('알림보다 위에 있거나 닿지 않는 줄 때문에 움직이지 않는다', () => {
  expect(liftAbove(box, [{ top: 500, bottom: 614 }])).toBe(0)
  expect(liftAbove(box, [{ top: 680, bottom: 700 }])).toBe(0)
})
