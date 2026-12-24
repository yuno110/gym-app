import { beforeEach, expect, test, vi } from 'vitest'

let isOpeningPress: typeof import('./opening-press').isOpeningPress
beforeEach(async () => {
  vi.resetModules()
  ;({ isOpeningPress } = await import('./opening-press'))
})

const send = (type: string, timeStamp: number, values: object = {}) => {
  const event = new Event(type)
  for (const [key, value] of Object.entries({ timeStamp, ...values })) Object.defineProperty(event, key, { value })
  dispatchEvent(event)
}
/** 마우스나 손가락으로 누른다. */
function tap(at: number, x = 100, y = 100) {
  send('pointerdown', at, { clientX: x, clientY: y })
  send('click', at + 60, { clientX: x, clientY: y, detail: 1 })
}
const key = (at: number, name: string, repeat = false) => send('keydown', at, { key: name, repeat })
/** 키보드가 낸 click에는 자리도 횟수도 없다. */
const keyClick = (at: number) => send('click', at, { clientX: 0, clientY: 0, detail: 0 })
function press(at: number, name: string) {
  key(at, name)
  keyClick(at + 60)
}

test('창이 나오기 전에 누르기 시작한 것은 자리나 간격이 어떻든 받지 않는다', () => {
  tap(1_000)
  tap(1_120)
  expect(isOpeningPress(Infinity)).toBe(true)
  expect(isOpeningPress(2_000)).toBe(true)
  tap(1_900, 700, 500)
  expect(isOpeningPress(2_000)).toBe(true)
  // 나온 뒤에 뗐어도 누르기 시작한 때로 본다.
  expect(isOpeningPress(1_930)).toBe(true)
})

test('나온 뒤에는 다른 자리를 누른 것을 바로 받는다', () => {
  tap(1_000)
  tap(1_100, 141, 100)
  expect(isOpeningPress(1_050)).toBe(false)
})

test('같은 자리는 0.5초 쉬었다 누를 때까지 이어 누른 것이고, 손이 조금 흔들려도 같다', () => {
  tap(1_000)
  for (let at = 1_180; at < 1_600; at += 180) {
    tap(at, 100 + (at % 30), 90)
    expect(isOpeningPress(1_050)).toBe(true)
  }
  tap(2_100)
  expect(isOpeningPress(1_050)).toBe(false)
})

test('같은 자리를 쉬지 않고 되풀이해 눌러도 창이 나온 지 1초가 지나면 받는다', () => {
  tap(1_000)
  for (let at = 1_300; at < 2_050; at += 150) {
    tap(at)
    expect(isOpeningPress(1_050), `${at}`).toBe(true)
  }
  tap(2_049)
  expect(isOpeningPress(1_050)).toBe(true)
  tap(2_051)
  expect(isOpeningPress(1_050)).toBe(false)
})

test('창이 늦게 나왔으면 연 때가 아니라 나온 때부터 1초를 센다', () => {
  tap(1_000)
  tap(2_300)
  expect(isOpeningPress(2_100)).toBe(true)
  // 화면이 멈춘 사이에 누른 것은 몇 초 뒤에 처리해도 나오기 전의 것이다.
  expect(isOpeningPress(9_000)).toBe(true)
})

test('오래 멈췄다 창이 나온 직후 같은 자리를 다시 눌러도 이어 누른 것이다', () => {
  tap(1_000)
  tap(2_200)
  expect(isOpeningPress(2_100)).toBe(true)
  tap(2_800)
  expect(isOpeningPress(2_100)).toBe(false)
})

for (const name of ['Enter', ' ']) {
  test(`"${name}"을 누르고 있으면 몇 초가 지나도 창을 연 누름이고, 떼고 다시 누르면 받는다`, () => {
    key(1_000, name)
    keyClick(1_001)
    for (let at = 1_500; at < 5_000; at += 33) {
      key(at, name, true)
      keyClick(at + 1)
      expect(isOpeningPress(1_050)).toBe(true)
    }
    press(5_200, name)
    expect(isOpeningPress(1_050)).toBe(false)
  })

  test(`"${name}"을 두 번 누르거나 잠깐 누르고 있다 다시 눌러도 0.5초 쉬기 전에는 받지 않는다`, () => {
    press(1_000, name)
    press(1_150, name)
    expect(isOpeningPress(1_050)).toBe(true)
    key(1_300, name)
    key(1_600, name, true)
    keyClick(1_601)
    press(1_900, name)
    expect(isOpeningPress(1_050)).toBe(true)
  })
}

test('창이 나온 뒤에 누르기 시작했으면 스페이스를 길게 눌렀다 떼도 받는다', () => {
  tap(1_000)
  key(1_200, ' ')
  for (let at = 1_700; at < 3_000; at += 33) key(at, ' ', true)
  keyClick(3_000)
  expect(isOpeningPress(1_050)).toBe(false)
})

test('Tab으로 옮겨 가 누른 Enter는 앞의 Enter에 이어 누른 것이 아니다', () => {
  press(1_000, 'Enter')
  key(1_200, 'Tab')
  press(1_300, 'Enter')
  expect(isOpeningPress(1_100)).toBe(false)
})

test('자리도 키도 없이 온 누르기는 창이 나오기 전의 것과 바로 이어진 것만 받지 않는다', () => {
  tap(1_000)
  keyClick(1_100)
  expect(isOpeningPress(1_200)).toBe(true)
  expect(isOpeningPress(1_050)).toBe(false)
  keyClick(1_300)
  expect(isOpeningPress(1_050)).toBe(true)
  keyClick(1_900)
  expect(isOpeningPress(1_050)).toBe(false)
})
