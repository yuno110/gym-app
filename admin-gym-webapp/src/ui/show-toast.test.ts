import { afterEach, beforeEach, expect, test, vi } from 'vitest'

let toast: typeof import('./show-toast')
beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  toast = await import('./show-toast')
})
afterEach(() => vi.useRealTimers())

const shown = () => toast.useToast.getState().toast?.text
const queue = (text: string, stillWanted = () => true) => toast.queueToast({ text, stillWanted })

test('함께 온 차례 알림은 하나씩 4초 동안 보인다', () => {
  for (const text of ['가', '나', '다']) queue(text)
  for (const text of ['가', '나', '다']) {
    expect(shown()).toBe(text)
    vi.advanceTimersByTime(3_999)
    expect(shown()).toBe(text)
    vi.advanceTimersByTime(1)
  }
  expect(shown()).toBeUndefined()
})

test('떠 있는 완료 알림을 밀어내지 않고, 완료 알림에 밀리면 그 뒤에 다시 보인다', () => {
  toast.showToast('저장했어요')
  queue('가')
  queue('나')
  expect(shown()).toBe('저장했어요')
  vi.advanceTimersByTime(4_000)
  expect(shown()).toBe('가')
  vi.advanceTimersByTime(1_000)
  const hide = toast.showToast('또 저장했어요')
  expect(shown()).toBe('또 저장했어요')
  hide()
  expect(shown()).toBe('가')
  vi.advanceTimersByTime(4_000)
  expect(shown()).toBe('나')
})

test('센터를 바꾸면 결과 알림과 앞 센터의 차례 알림은 거두고, 센터와 상관없는 것은 남긴다', () => {
  let here = true
  toast.showToast('저장했어요')
  queue('가', () => here)
  queue('나', () => here)
  queue('센터 밖의 일')
  toast.dropToast()
  expect(shown()).toBe('가')
  here = false
  toast.dropToast()
  expect(shown()).toBe('센터 밖의 일')
  toast.dropToast()
  expect(shown()).toBe('센터 밖의 일')
  vi.advanceTimersByTime(4_000)
  expect(shown()).toBeUndefined()
})

test('차례가 왔을 때 필요 없어진 것은 건너뛴다', () => {
  let here = true
  queue('가')
  queue('나', () => here)
  queue('다')
  here = false
  vi.advanceTimersByTime(4_000)
  expect(shown()).toBe('다')
})
