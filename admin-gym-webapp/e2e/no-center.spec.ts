import type { Page } from '@playwright/test'
import { disconnect, HEAD, NO_CENTER, reject, TWO_CENTERS } from './fake/auth'
import { accountButton, logOut, menus } from './fake/frame'
import { button } from './fake/login'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

const NONE =
  '담당하는 센터가 없어요앱 관리자에게 센터 배정을 확인해 달라고 요청해 주세요.코치의 업무 권한은 센터 최고 관리자에게 요청해 주세요.다시 확인'
const CHECKING = '담당 센터를 확인하고 있어요'
const FAILED = '담당 센터를 확인하지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')

const main = (page: Page) => page.getByRole('main')

/** 상단 바와 계정 메뉴만 있고 어느 폭에서도 다른 메뉴가 없다. */
async function expectBare(page: Page, loginId: string) {
  await expect(page.getByRole('banner')).toHaveText('관리자 웹계정')
  await look(page, ALL_WIDTHS)
  for (const width of [360, 599, 600, 1023, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    for (const menu of Object.values(menus(page))) await expect(menu).toHaveCount(0)
  }
  await accountButton(page).click()
  await expect(page.getByRole('dialog', { name: '계정' })).toContainText(loginId)
  await page.keyboard.press('Escape')
}

test('AW-03 scope-none: 메뉴 없이 안내하고 로그아웃할 수 있다', async ({ page, server }) => {
  server.signIn(NO_CENTER)
  await page.goto('/')
  await expect(page).toHaveURL('/no-center')
  await expect(main(page)).toHaveText(NONE)
  await expectBare(page, 'example-none')
  await logOut(page)
  await expect(page).toHaveURL('/login')
})

test('AW-03 scope-none: 다시 확인해도 없으면 화면을 두고 알림을 4초 보인다', async ({ page, server }) => {
  await page.clock.install()
  server.signIn(NO_CENTER)
  await page.goto('/')
  await expect(main(page)).toHaveText(NONE)
  server.forget()
  await page.clock.pauseAt(Date.now() + 60_000)

  const held = server.hold('centers')
  await button(page, '다시 확인').click()
  await held.arrived
  await expect(button(page, '확인하는 중')).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('heading', { name: '담당하는 센터가 없어요' })).toBeVisible()
  held.release()

  const toast = page.getByRole('status')
  await expect(toast).toHaveText('아직 담당하는 센터가 없어요')
  await expect(button(page, '다시 확인')).toBeFocused()
  expect(server.calls()).toEqual(['centers'])
  await page.clock.runFor(3_999)
  await expect(toast).toHaveText('아직 담당하는 센터가 없어요')
  await page.clock.runFor(1)
  await expect(toast).toHaveText('')
})

for (const width of [360, 1440]) {
  test(`결과 알림: ${width}px에서 넘치지 않고 아래 버튼을 가리지 않는다`, async ({ page, server }) => {
    server.signIn(NO_CENTER)
    await page.goto('/')
    await button(page, '다시 확인').click()
    await expect(page.getByRole('status')).toHaveText('아직 담당하는 센터가 없어요')
    await look(page, [width])
  })
}

test('AW-03 scope-none: 다시 확인해 센터가 생겼으면 첫 화면으로 간다', async ({ page, server }) => {
  server.signIn(NO_CENTER)
  await page.goto('/')
  await expect(main(page)).toHaveText(NONE)
  server.use({ ...NO_CENTER, centers: HEAD.centers })
  await button(page, '다시 확인').click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('status')).toHaveText('')
})

for (const [name, answer] of [
  ['503', unavailable],
  ['응답 없음', disconnect],
] as const) {
  test(`AW-03 scope-error: 다시 확인이 ${name}이면 담당 센터가 없다고 말하지 않는다`, async ({ page, server }) => {
    server.signIn(NO_CENTER)
    await page.goto('/')
    await expect(main(page)).toHaveText(NONE)
    server.next('centers', answer)
    await button(page, '다시 확인').click()
    await expect(main(page)).toHaveText(FAILED)
    // 누른 버튼이 든 화면이 통째로 바뀌어도 초점을 잃지 않는다.
    await expect(main(page)).toBeFocused()
  })
}

test('AW-03 scope-check, scope-error: 새로고침 때 소속만 확인하지 못하면 소속만 다시 확인한다', async ({ page, server }) => {
  server.signIn(HEAD)
  server.next('centers', unavailable)
  const first = server.hold('centers')
  await page.goto('/centers/c1/members')
  await first.arrived
  await expect(main(page)).toHaveText(CHECKING)
  await expectBare(page, 'example-head')
  first.release()

  await expect(main(page)).toHaveText(FAILED)
  await expect(page).toHaveURL('/centers/c1/members')
  await expectBare(page, 'example-head')
  server.forget()

  const second = server.hold('centers')
  await button(page, '다시 시도').click()
  await second.arrived
  await expect(main(page)).toHaveText(CHECKING)
  await expect(main(page)).toBeFocused()
  second.release()
  await expect(page.getByRole('heading', { name: '회원 목록' })).toBeFocused()
  await expect(page).toHaveURL('/centers/c1/members')
  expect(server.calls()).toEqual(['centers'])
})

test('AW-03 scope-error: 소속이 둘이면 어느 센터도 열지 않는다', async ({ page, server }) => {
  server.signIn(TWO_CENTERS)
  for (const path of ['/', '/centers/c1/classes', '/centers/c2/classes', '/platform/centers']) {
    await page.goto(path)
    await expect(page).toHaveURL('/no-center')
    await expect(main(page)).toHaveText(FAILED)
  }
  expect(new Set(server.calls())).toEqual(new Set(['refresh', 'me', 'centers']))
  await logOut(page)
  await expect(page).toHaveURL('/login')
})

test('AW-03 scope-error: 소속이 둘이다가 하나가 되면 다시 시도로 첫 화면이 열리고 제목으로 초점이 간다', async ({
  page,
  server,
}) => {
  server.signIn(TWO_CENTERS)
  await page.goto('/')
  await expect(main(page)).toHaveText(FAILED)
  // 처음 여는 화면은 초점을 옮기지 않는다.
  await expect(main(page)).not.toBeFocused()
  const held = server.hold('centers')
  await button(page, '다시 시도').click()
  await held.arrived
  await expect(main(page)).toHaveText(CHECKING)
  await expect(main(page)).toBeFocused()
  held.release()
  await expect(main(page)).toHaveText(FAILED)
  await expect(main(page)).toBeFocused()
  server.use({ ...TWO_CENTERS, centers: HEAD.centers })
  await button(page, '다시 시도').click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeFocused()
})

test('AW-03 담당 센터가 있으면 이 주소에서 첫 화면으로 간다', async ({ page, server }) => {
  server.signIn(HEAD)
  await page.goto('/no-center')
  await expect(page).toHaveURL('/centers/c1/classes')
})
