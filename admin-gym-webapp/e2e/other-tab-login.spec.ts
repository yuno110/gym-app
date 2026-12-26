import type { Page } from '@playwright/test'
import { APP_ADMIN, center, COACH, HEAD, type FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { AS_OF } from './fake/classes'
import { menus } from './fake/frame'
import { HISTORY, parts, ROWS, serveHistory } from './fake/history'
import { openLoginTab } from './fake/other-tab'
import { drawn, handStops } from './fake/press'
import { openAsHead } from './fake/session'
import { RULES, RULES_PATH, rulesParts, rulesTitle, serveSettings } from './fake/settings'
import { expect, test } from './fake/test'

// 로그아웃하지 않은 채 다른 탭에서 로그인한 때. 앞에 받은 토큰은 만료되지 않아, 서버는 앞 계정의 요청을 그대로 받아 준다.
test.use({ workScreens: true })
test.beforeEach(({ page }) => page.clock.install({ time: new Date(AS_OF) }))

const REASON = '비밀번호를 잊었다고 전화로 요청함'
const OTHER_COACH = { ...COACH, centers: [center('coach', ['member_read'])] }
const dashboard = (page: Page) => page.getByRole('heading', { name: '대시보드' })

/** 앞 계정의 업무와 견줘 말하지 않고, 브라우저 탭에도 새 계정의 화면만 보인다. */
async function expectFreshStart(page: Page) {
  await expect(page).toHaveTitle('대시보드 · 관리자 웹')
  // 알림은 4초 뒤 사라지므로, 없어질 때까지 기다리는 toHaveCount(0)으로 보지 않는다.
  expect(await page.getByText('맡은 업무가 바뀌어 첫 화면으로 왔어요').count()).toBe(0)
}

/** 처리 이력에서 사유를 펼쳐 둔 최고 관리자의 탭과, 그 옆의 로그인 화면 */
async function openHistory(page: Page, server: FakeAuth) {
  const fake = serveHistory(server)
  const other = await openLoginTab(page, server)
  await openAsHead(page, server, { path: HISTORY })
  const it = parts(page)
  await it.more.click()
  await it.opener(ROWS.reset).click()
  await expect(it.facts.filter({ hasText: REASON })).toBeVisible()
  return { fake, other, it }
}

/** 예약 규칙을 고치던 최고 관리자의 탭과, 그 옆의 로그인 화면 */
async function openRules(page: Page, server: FakeAuth) {
  const fake = serveSettings(server)
  const other = await openLoginTab(page, server)
  await openAsHead(page, server, { path: RULES_PATH })
  const it = rulesParts(page)
  await it.cancel.fill('180')
  return { fake, other, it }
}

async function save(page: Page, { submit, ask }: ReturnType<typeof rulesParts>) {
  await submit.click()
  await drawn(ask)
  await handStops(page)
  await ask.getByRole('button', { name: '저장', exact: true }).click()
}

for (const [name, act] of [
  ['다른 건을 펼치면', (page) => parts(page).opener(ROWS.pass).click()],
  ['메뉴를 누르면', (page) => menus(page).rail.getByRole('link', { name: '공지' }).click()],
] satisfies [string, (page: Page) => Promise<void>][]) {
  test(`다른 계정: ${name} 앞 계정으로 묻지 않고 새 계정의 첫 화면으로 간다`, async ({ page, server }) => {
    const { fake, other, it } = await openHistory(page, server)
    const opened = fake.opened.length
    await other.logIn(OTHER_COACH)
    // 누르기 전에는 묻지 않고 그대로다.
    await page.waitForTimeout(300)
    expect(server.calls()).toEqual([])
    await expect(it.facts.filter({ hasText: REASON })).toBeVisible()
    await expect(page).toHaveTitle('처리 이력 · 관리자 웹')

    const held = server.hold('me')
    await act(page)
    await held.arrived
    // 새 계정을 확인하는 동안에도 앞 화면의 이름이 남지 않는다.
    await expect(page).toHaveTitle('관리자 웹')
    held.release()
    await expect(page).toHaveURL('/centers/c1/dashboard')
    await expect(dashboard(page)).toBeVisible()
    await expectFreshStart(page)
    expect(await page.content()).not.toContain(REASON)
    expect(server.calls().slice(0, 3)).toEqual(['refresh', 'me', 'centers'])
    expect(server.calls()).not.toContain('announcements')
    expect(fake.opened).toHaveLength(opened)
  })
}

test('다른 계정: 저장을 누르면 어느 계정으로도 보내지 않고 새 계정의 첫 화면으로 간다', async ({ page, server }) => {
  const { fake, other, it } = await openRules(page, server)
  await it.submit.click()
  await drawn(it.ask)
  await other.logIn(OTHER_COACH)
  await handStops(page)
  await it.ask.getByRole('button', { name: '저장', exact: true }).click()
  await expect(page).toHaveURL('/centers/c1/dashboard')
  await expect(dashboard(page)).toBeVisible()
  await expectFreshStart(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('예약 규칙을 저장했어요')).toHaveCount(0)
  expect(fake.saved).toEqual([])
  expect(server.calls()).not.toContain('commandResult')
  expect(server.calls()[0]).toBe('refresh')
})

test('같은 계정: 적던 입력이 그대로이고, 한 번 갱신한 뒤 이어서 저장한다', async ({ page, server }) => {
  const { fake, other, it } = await openRules(page, server)
  await other.logIn(HEAD)
  await expect(it.cancel).toHaveValue('180')
  await save(page, it)
  await expect(it.ask).toHaveCount(0)
  await expect(rulesTitle(page)).toBeVisible()
  await expect(it.cancel).toHaveValue('180')
  expect(fake.saved).toMatchObject([{ ...RULES, cancelBeforeMin: 180 }])
  expect(server.calls().slice(0, 2)).toEqual(['refresh', 'settings'])
  expect(server.calls().filter((name) => name === 'refresh')).toHaveLength(1)
})

test('앱 관리자의 두 단계 로그인: 번호를 확인하기 전에는 하던 일을 이어 가고, 확인하면 앱 관리자의 첫 화면으로 간다', async ({ page, server }) => {
  serveCenters(server)
  const { other, it } = await openHistory(page, server)
  await other.logInHalf(APP_ADMIN)
  await it.opener(ROWS.pass).click()
  await expect(it.facts.filter({ hasText: '10회권' }).first()).toBeVisible()
  expect(server.calls()).toEqual([ROWS.pass.eventId])

  await other.sendCode()
  await it.opener(ROWS.notice).click()
  await expect(page).toHaveURL('/platform/centers')
  await expect(page.getByRole('heading', { name: '센터 목록' })).toBeVisible()
  expect(await page.content()).not.toContain(REASON)
  expect(server.calls()[0]).toBe('refresh')
})

test('표시를 놓친 탭: 앞처럼 이어 가다가 토큰이 만료된 다음 요청에서 새 계정의 첫 화면으로 간다', async ({ page, server }) => {
  const { other, it } = await openHistory(page, server)
  await other.logIn(OTHER_COACH)
  await other.tab.evaluate(() => localStorage.clear())
  await it.opener(ROWS.pass).click()
  await expect(it.facts.filter({ hasText: '10회권' }).first()).toBeVisible()
  expect(server.calls()).toEqual([ROWS.pass.eventId])

  server.forget()
  server.expireTokens()
  await it.opener(ROWS.notice).click()
  await expect(page).toHaveURL('/centers/c1/dashboard')
  expect(await page.content()).not.toContain(REASON)
  expect(server.calls().slice(0, 2)).toEqual([ROWS.notice.eventId, 'refresh'])
})
