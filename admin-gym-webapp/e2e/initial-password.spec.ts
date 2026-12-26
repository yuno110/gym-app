import type { Page } from '@playwright/test'
import { disconnect, notOurs, reject, TEMPORARY, type FakeAuth } from './fake/auth'
import { inHeap } from './fake/heap'
import { button, submitLogin } from './fake/login'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

const NEW_PASSWORD = 'Changed!22'
const RULE = '8자 이상으로, 영문 대문자·소문자·숫자·특수문자를 모두 넣어 주세요.'

const title = (page: Page) => page.getByRole('heading', { name: '새 비밀번호를 정해 주세요' })
const next = (page: Page) => page.getByLabel('새 비밀번호 (필수)')
const again = (page: Page) => page.getByLabel('새 비밀번호 확인 (필수)')

async function open(page: Page, server: FakeAuth) {
  server.use(TEMPORARY)
  await submitLogin(page)
  await expect(page).toHaveURL('/initial-password')
  // 주소가 먼저 바뀐다. 10분은 칸이 나온 때부터 세므로 그 뒤에 시계를 옮긴다.
  await expect(next(page)).toBeVisible()
  server.forget()
}

async function change(page: Page) {
  await next(page).fill(NEW_PASSWORD)
  await again(page).fill(NEW_PASSWORD)
  await button(page, '바꾸기').click()
}

test('AW-04 initial: 메뉴 없이 새 비밀번호 두 칸과 로그아웃만 있다', async ({ page, server }) => {
  await open(page, server)
  await expect(page.locator('#root')).toHaveText(
    [
      '본문으로 건너뛰기',
      '관리자 웹',
      '로그아웃',
      '새 비밀번호를 정해 주세요',
      '임시 비밀번호로 로그인했어요. 비밀번호를 바꾸면 업무를 시작할 수 있어요.',
      '새 비밀번호 (필수)',
      RULE,
      '새 비밀번호 확인 (필수)',
      '바꾸기',
    ].join(''),
  )
  await expect(next(page)).toHaveAttribute('autocomplete', 'new-password')
  await expect(again(page)).toHaveAttribute('autocomplete', 'new-password')
  await look(page, ALL_WIDTHS)
})

test('AW-04 initial: 휴대폰에서는 바꾸기 버튼이 화면 아래에 붙는다', async ({ page, server }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await open(page, server)
  const box = await button(page, '바꾸기').boundingBox()
  expect(box!.y + box!.height).toBeGreaterThan(740)
})

test('AW-04 initial: 1024px부터 1279px까지는 화면과 판의 여백을 줄인다', async ({ page, server }) => {
  await open(page, server)
  for (const [width, title, field] of [
    [1024, 20, 40],
    [1279, 20, 40],
    [1280, 32, 56],
  ] as const) {
    await page.setViewportSize({ width, height: 768 })
    expect((await page.getByRole('heading').boundingBox())!.x, `${width}px`).toBe(title)
    expect((await next(page).boundingBox())!.x, `${width}px`).toBe(field)
  }
})

test('AW-04 initial, AW-01 changed: 키보드로 바꾸면 새 비밀번호로 다시 로그인하게 한다', async ({ page, server }) => {
  await open(page, server)
  await expect(title(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.type(NEW_PASSWORD)
  await page.keyboard.press('Tab')
  await page.keyboard.type(NEW_PASSWORD)
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toHaveText('비밀번호를 바꿨어요새 비밀번호로 다시 로그인해 주세요.')
  await look(page)
  // 확인 칸의 값은 가지 않는다.
  expect(server.requests).toEqual([
    { name: 'initial-password', body: { password: NEW_PASSWORD }, adminHeader: '1', withToken: true },
  ])
})

test('AW-04 initial 고칠 곳: 보내지 않고 위쪽 요약으로 초점이 가며, 누르면 그 칸으로 간다', async ({ page, server }) => {
  await open(page, server)
  await button(page, '바꾸기').click()
  const summary = page.getByRole('alert')
  await expect(summary).toBeFocused()
  await expect(summary).toHaveText(
    '고칠 곳이 있어요새 비밀번호를 입력해 주세요.새 비밀번호를 한 번 더 입력해 주세요.',
  )
  await look(page)

  await button(page, '새 비밀번호를 입력해 주세요.').click()
  await expect(next(page)).toBeFocused()
  await next(page).fill('short')
  await expect(next(page)).toHaveAccessibleDescription(`비밀번호 규칙에 맞지 않아요. ${RULE}`)
  await next(page).fill(NEW_PASSWORD)
  await again(page).fill('Changed!23')
  await expect(summary).toHaveText('고칠 곳이 있어요새 비밀번호와 달라요.')
  // 앞 칸을 고쳐 같아지면 뒤 칸의 오류도 사라진다.
  await next(page).fill('Changed!23')
  await expect(summary).toHaveCount(0)
  expect(server.calls()).toEqual([])
})

test('AW-04 initial busy: 연타해도 한 번만 보내고 로그아웃도 막는다', async ({ page, server }) => {
  await open(page, server)
  const held = server.hold('initial-password')
  await next(page).fill(NEW_PASSWORD)
  await again(page).fill(NEW_PASSWORD)
  await button(page, '바꾸기').evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await expect(button(page, '바꾸는 중')).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, '로그아웃')).toHaveAttribute('aria-disabled', 'true')
  await expect(next(page)).not.toBeEditable()
  await again(page).press('Enter')
  await look(page)
  held.release()
  await expect(page).toHaveURL('/login')
  expect(server.calls()).toEqual(['initial-password'])
})

test('AW-04 initial-reused: 쓰던 비밀번호면 다른 것을 받는다', async ({ page, server }) => {
  server.next('initial-password', reject(400, 'PASSWORD_REUSED'))
  await open(page, server)
  await change(page)
  await expect(page.getByRole('alert')).toHaveText('지금까지 쓰던 비밀번호나 임시 비밀번호와 다르게 정해 주세요.')
  await expect(next(page)).toBeFocused()
  await expect(next(page)).toHaveAttribute('aria-invalid', 'true')
  await look(page)

  await next(page).fill('Another!33')
  await again(page).fill('Another!33')
  await button(page, '바꾸기').click()
  await expect(page).toHaveURL('/login')
})

test('AW-04 initial 규칙 위반: 서버가 거절하면 칸을 비우고 규칙을 다시 보인다', async ({ page, server }) => {
  server.next('initial-password', reject(400, 'INVALID_INPUT'))
  await open(page, server)
  await change(page)
  await expect(page.getByRole('alert')).toHaveText('비밀번호 규칙에 맞지 않아요.')
  await expect(next(page)).toHaveValue('')
  await expect(next(page)).toHaveAccessibleDescription(`비밀번호 규칙에 맞지 않아요. ${RULE}`)
  await expect(next(page)).toBeFocused()
  await look(page)
})

test('AW-04 initial 503: 저절로 다시 보내지 않고 사용자가 다시 누른다', async ({ page, server }) => {
  server.next('initial-password', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await page.clock.install()
  await open(page, server)
  await change(page)
  await expect(page.getByRole('alert')).toHaveText('잠시 문제가 생겼어요잠시 뒤 다시 시도해 주세요.')
  await page.clock.runFor(60_000)
  expect(server.calls()).toEqual(['initial-password'])
  await look(page)
  await button(page, '바꾸기').click()
  await expect(page).toHaveURL('/login')
})

for (const [status, code] of [
  [409, 'STATE_CHANGED'],
  [403, 'ACCESS_DENIED'],
] as const) {
  test(`AW-04 initial ${status}: 바꾸지 못했다고 알리고 로그인 화면으로 보낸다`, async ({ page, server }) => {
    server.next('initial-password', reject(status, code))
    await open(page, server)
    await change(page)
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('alert')).toHaveText(
      '바꾸지 않았어요임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고 관리자에게, 최고 관리자는 앱 관리자에게 요청해 주세요.',
    )
    if (status === 409) await look(page)
    expect(server.calls()).toEqual(['initial-password'])
  })
}

for (const [name, answer] of [
  ['응답 없음', disconnect],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['알 수 없는 응답', notOurs],
] as const) {
  test(`AW-04 initial-unknown: ${name}이면 다시 보내지 않고 새 비밀번호로 로그인해 보게 한다`, async ({ page, server }) => {
    server.next('initial-password', answer)
    await page.clock.install()
    await open(page, server)
    await change(page)
    await expect(page.getByRole('alert')).toHaveText(
      '비밀번호가 바뀌었는지 확인하지 못했어요새 비밀번호로 로그인해 보세요. 안 되면 임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고 관리자에게, 최고 관리자는 앱 관리자에게 요청해 주세요.',
    )
    await expect(next(page)).toHaveCount(0)
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    await expect(title(page)).toBeFocused()
    // 안내 상자는 화면 여백 32px을 뺀 폭을 다 쓴다.
    expect((await page.getByRole('alert').boundingBox())!.width).toBe(1440 - 32 * 2)
    await page.clock.runFor(60_000)
    expect(server.calls()).toEqual(['initial-password'])
    if (name === '응답 없음') await look(page)

    await button(page, '로그인 화면으로 가기').click()
    await expect(page).toHaveURL('/login')
    await expect(button(page, '로그인')).toBeVisible()
  })
}

test('AW-04 initial-unknown: 바뀌고 답을 잃어 브라우저가 다시 보낸 둘째가 401이어도 임시 비밀번호부터 다시 받으라고 하지 않는다', async ({
  page,
  server,
}) => {
  await open(page, server)
  server.endSession()
  await change(page)
  await expect(page.getByRole('alert')).toHaveText(
    '비밀번호가 바뀌었는지 확인하지 못했어요새 비밀번호로 로그인해 보세요. 안 되면 임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고 관리자에게, 최고 관리자는 앱 관리자에게 요청해 주세요.',
  )
  await expect(page).toHaveURL('/initial-password')
  expect(server.calls()).toEqual(['initial-password'])
  await button(page, '로그인 화면으로 가기').click()
  await expect(page).toHaveURL('/login')
  await expect(button(page, '로그인')).toBeVisible()
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('AW-04 initial-unknown: 화면을 연 지 10분이 되기 전의 401은 로그인이 끝났다고 하지 않는다', async ({ page, server }) => {
  await page.clock.install()
  await open(page, server)
  await page.clock.fastForward(9 * 60_000)
  server.endSession()
  await change(page)
  await expect(page.getByRole('alert')).toContainText('비밀번호가 바뀌었는지 확인하지 못했어요')
  await expect(page).toHaveURL('/initial-password')
  expect(server.calls()).toEqual(['initial-password'])
})

test('AW-04 initial-unknown: 10분이 되기 전에 누른 것은 답이 10분 뒤에 와도 로그인이 끝났다고 하지 않는다', async ({ page, server }) => {
  await page.clock.install()
  await open(page, server)
  await page.clock.fastForward(10 * 60_000 - 5_000)
  const held = server.hold('initial-password')
  await change(page)
  await held.arrived
  // 답을 기다리는 시간(15초)이 끝나기 전에 10분을 넘긴다.
  await page.clock.fastForward(10_000)
  server.endSession()
  held.release()
  await expect(page.getByRole('alert')).toContainText('비밀번호가 바뀌었는지 확인하지 못했어요')
  await expect(page).toHaveURL('/initial-password')
  expect(server.calls()).toEqual(['initial-password'])
})

test('AW-04 initial 세션 끝남: 10분이 지난 뒤 누른 것이면 갱신하지 않고 로그인 화면에서 재발급을 안내한다', async ({ page, server }) => {
  await page.clock.install()
  await open(page, server)
  await page.clock.fastForward(10 * 60_000)
  server.endSession()
  await change(page)
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toHaveText(
    '로그인이 끝났어요임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고 관리자에게, 최고 관리자는 앱 관리자에게 요청해 주세요.',
  )
  await look(page)
  expect(server.calls()).toEqual(['initial-password'])
})

test('AW-04 initial: 로그아웃할 수 있다', async ({ page, server }) => {
  await open(page, server)
  await button(page, '로그아웃').click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toHaveCount(0)
  expect(server.calls()).toEqual(['logout'])
})

test.describe('메모리', () => {
  // 떼어 낸 칸은 업무 화면의 부품(steady-press.ts)이 마지막 누름과 함께 붙들고 있다. 업무 화면을 바꿔 놓으면 그 부품이 없어 언제나 통과한다.
  test.use({ workScreens: true })

  for (const [name, answer, told] of [
    ['바꾸고 나면', null, '비밀번호를 바꿨어요'],
    ['결과를 모르면', disconnect, '비밀번호가 바뀌었는지 확인하지 못했어요'],
    ['바꾸지 못하고 로그인이 끝나면', reject(409, 'STATE_CHANGED'), '바꾸지 않았어요'],
  ] as const) {
    test(`AW-04 initial: ${name} 앞서 그린 화면이 붙들고 있는 메모리에도 새 비밀번호가 남지 않는다`, async ({ page, server }) => {
      test.setTimeout(60_000)
      if (answer) server.next('initial-password', answer)
      await open(page, server)
      for (const field of [next(page), again(page)]) {
        await field.click()
        await page.keyboard.type(NEW_PASSWORD)
      }
      // 칸이 있을 때는 찾아야, 사라진 뒤 없다는 것을 믿을 수 있다.
      expect(await inHeap(page, NEW_PASSWORD)).toBe(true)
      await button(page, '바꾸기').click()
      await expect(page.getByText(told)).toBeVisible()
      await expect(next(page)).toHaveCount(0)
      expect(await inHeap(page, NEW_PASSWORD)).toBe(false)
    })
  }
})
