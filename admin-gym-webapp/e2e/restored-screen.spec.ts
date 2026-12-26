import type { Page } from '@playwright/test'
import { center, COACH, disconnect, HEAD, reject, TEMPORARY } from './fake/auth'
import { detailParts, formParts, serveCenters } from './fake/center-detail'
import { MOCKUP_CENTERS, staffCenter } from './fake/centers'
import { AS_OF } from './fake/classes'
import { accountButton } from './fake/frame'
import { HISTORY, parts, ROWS, serveHistory } from './fake/history'
import { button, loginId, submitLogin } from './fake/login'
import { openLoginTab } from './fake/other-tab'
import { drawn, handStops } from './fake/press'
import { comeBack, leaveSite } from './fake/restored'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsHead } from './fake/session'
import { RULES, RULES_PATH, rulesParts, serveSettings } from './fake/settings'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// 되살아난 화면(RestoredCheck)은 지금 로그인한 계정과 센터를 확인할 때까지 앞 내용을 보이지 않는다.
test.use({ workScreens: true })
test.beforeEach(({ page }) => page.clock.install({ time: new Date(AS_OF) }))

const REASON = '전화로 요청함'
const WORK_CHANGED = '맡은 업무가 바뀌어 첫 화면으로 왔어요'
const ACCOUNT_CHECK = '로그인한 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const checking = (page: Page) => page.getByRole('status').filter({ hasText: '확인하는 중' })
const failed = (page: Page) => page.getByRole('alert').filter({ hasText: ACCOUNT_CHECK })
const retry = (page: Page) => button(page, '다시 시도')
const cover = (page: Page) => page.locator('[data-restored-check]')

/** 앱 관리자가 한 일의 사유를 펼쳐 두고 떠난다. */
async function leaveWithReason(page: Page) {
  const it = parts(page)
  await it.more.click()
  await it.opener(ROWS.reset).click()
  await expect(it.facts.filter({ hasText: REASON })).toBeVisible()
  const seen = await leaveSite(page)
  expect(seen.trim()).toBe('확인하는 중')
  return it
}

for (const [width, height] of [[1440, 900], [768, 1024], [360, 760]] as const) {
  test(`같은 계정이면 확인한 뒤 보던 자리와 초점이 그대로다: ${width}`, async ({ page, server }) => {
    await page.setViewportSize({ width, height })
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.more.click()
    await it.opener(ROWS.pass).click()
    await expect(it.facts.first()).toBeVisible()
    await it.opener(ROWS.pass).focus()
    const top = (await it.opener(ROWS.pass).boundingBox())!.y
    const asked = fake.asked.length
    server.forget()

    expect((await leaveSite(page)).trim()).toBe('확인하는 중')
    const held = server.hold('refresh')
    expect((await comeBack(page)).trim()).toBe('확인하는 중')
    await held.arrived
    await expect(it.title).toBeHidden()
    await expect(page.getByRole('main')).toHaveCount(1)
    // 가린 동안 휠을 굴리고 Tab을 눌러도 뒤의 화면은 그대로다.
    await page.mouse.move(100, 300)
    await page.mouse.wheel(0, -500)
    await page.waitForTimeout(200)
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.closest('#root'))).toBeNull()
    held.release()

    await expect(it.facts.first()).toBeVisible()
    await expect(cover(page)).toHaveCount(0)
    await expect(it.opener(ROWS.pass)).toBeFocused()
    expect((await it.opener(ROWS.pass).boundingBox())!.y).toBeCloseTo(top, 0)
    expect(server.calls()).toEqual(['refresh', 'centers'])
    expect(fake.asked).toHaveLength(asked)
  })
}

test('다른 탭에서 계정이 바뀌었으면 앞 계정의 내용을 보이지 않고 새 계정의 첫 화면으로 간다', async ({ page, server }) => {
  serveHistory(server)
  await openAsHead(page, server, { path: HISTORY })
  await leaveWithReason(page)
  server.signIn({ ...COACH, centers: [center('coach', ['member_read'])] })
  // 앞 사람의 토큰은 아직 만료되지 않았다. 확인하는 동안과 끝난 뒤 어느 때에도 앞 내용이 그려지지 않는다.
  const shown = await page.evaluateHandle((reason) => {
    const seen = { times: 0 }
    const look = () => {
      if (document.body.innerText.includes(reason)) seen.times += 1
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
    return seen
  }, REASON)
  await comeBack(page)
  await expect(page).toHaveURL('/centers/c1/dashboard')
  await expect(page.getByRole('heading', { name: '대시보드' })).toBeVisible()
  await expect(page.getByText(WORK_CHANGED)).toHaveCount(0, { timeout: 500 })
  await expect(cover(page)).toHaveCount(0)
  expect(await shown.evaluate(({ times }) => times)).toBe(0)
  expect(await page.content()).not.toContain(REASON)
})

test('그사이 로그인이 끝났으면 앞 내용을 지우고 로그인 화면으로 간다', async ({ page, server }) => {
  serveHistory(server)
  await openAsHead(page, server, { path: HISTORY })
  await leaveWithReason(page)
  server.endSession()
  await comeBack(page)
  await expect(page).toHaveURL('/login')
  await expect(loginId(page)).toBeVisible()
  expect(await page.content()).not.toContain(REASON)
})

test('같은 계정이라도 권한이 줄었으면 앞 내용을 지우고 첫 화면으로 간다', async ({ page, server }) => {
  serveHistory(server)
  await openAsHead(page, server, { path: HISTORY })
  await leaveWithReason(page)
  server.signIn({ ...HEAD, centers: [center('coach', ['member_read'])] })
  await comeBack(page)
  await expect(page).toHaveURL('/centers/c1/dashboard')
  await expect(page.getByRole('status').filter({ hasText: WORK_CHANGED })).toHaveText(WORK_CHANGED)
  expect(await page.content()).not.toContain(REASON)
})

test('소속을 볼 수 없다고 하면 다시 시도하게 하지 않고, 앞 내용을 지우고 갈래부터 다시 한다', async ({ page, server }) => {
  serveHistory(server)
  await openAsHead(page, server, { path: HISTORY })
  await leaveWithReason(page)
  server.next('centers', reject(403, 'ACCESS_DENIED'))
  server.forget()
  await comeBack(page)
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await expect(cover(page)).toHaveCount(0)
  expect(server.calls().slice(0, 4)).toEqual(['refresh', 'centers', 'me', 'centers'])
  expect(await page.content()).not.toContain(REASON)
})

test('확인하지 못하면 앞 내용을 보이지 않은 채 다시 시도하게 하고, 확인되면 적던 입력이 그대로다', async ({ page, server }) => {
  const fake = serveSettings(server)
  await openAsHead(page, server, { path: RULES_PATH })
  const { cancel } = rulesParts(page)
  await cancel.fill('180')
  await leaveSite(page)
  server.next('refresh', disconnect, reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await comeBack(page)
  await expect(failed(page)).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByText('예약 규칙 설정').filter({ visible: true })).toHaveCount(0)
  await look(page, ALL_WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })

  // 또 실패하면 그대로 남는다. 보내는 동안에는 버튼이 그렇다고 한다.
  const second = server.hold('refresh')
  await retry(page).click()
  await second.arrived
  await expect(button(page, '확인하는 중')).toBeVisible()
  second.release()
  await expect(retry(page)).toBeVisible()
  await expect(cancel).toBeHidden()

  // 계정은 확인했지만 센터를 확인하지 못한 때도 같다.
  server.next('centers', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  server.forget()
  await retry(page).click()
  await expect.poll(server.calls).toEqual(['refresh', 'centers'])
  await expect(retry(page)).toBeVisible()
  await expect(cancel).toBeHidden()

  await retry(page).click()
  await expect(cancel).toBeVisible()
  await expect(cancel).toHaveValue('180')
  await expect(cancel).toBeFocused()
  expect(fake.saved).toEqual([])
})

test('열어 둔 확인창도 함께 숨기고, 다시 시도하는 동안 닫히지 않으며, 확인되면 이어서 저장한다', async ({ page, server }) => {
  const fake = serveSettings(server)
  await openAsHead(page, server, { path: RULES_PATH })
  const { cancel, submit, ask } = rulesParts(page)
  await cancel.fill('180')
  await submit.click()
  await drawn(ask)
  expect((await leaveSite(page)).trim()).toBe('확인하는 중')
  server.next('refresh', disconnect)
  await comeBack(page)
  await expect(failed(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await retry(page).click()
  await drawn(ask)
  await handStops(page)
  await ask.getByRole('button', { name: '저장', exact: true }).click()
  await expect(ask).toHaveCount(0)
  expect(fake.saved).toMatchObject([{ ...RULES, cancelBeforeMin: 180 }])
})

test('확인하는 사이 또 떠났다 돌아오면 나중의 확인을 따른다', async ({ page, server }) => {
  serveHistory(server)
  await openAsHead(page, server, { path: HISTORY })
  const it = await leaveWithReason(page)
  const first = server.hold('centers')
  await comeBack(page)
  await first.arrived
  await leaveSite(page)
  const second = server.hold('refresh')
  await comeBack(page)
  await second.arrived
  first.release()
  await page.waitForTimeout(300)
  await expect(checking(page)).toBeVisible()
  await expect(it.title).toBeHidden()
  second.release()
  await expect(it.facts.filter({ hasText: REASON })).toBeVisible()
})

test('확인하는 사이 또 떠났다 돌아와도 처음 떠날 때의 자리와 초점으로 돌아온다', async ({ page, server }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  serveHistory(server)
  await openAsHead(page, server, { path: HISTORY })
  const it = parts(page)
  await it.more.click()
  await it.opener(ROWS.pass).click()
  await it.opener(ROWS.pass).focus()
  const top = await page.evaluate(() => scrollY)
  expect(top).toBeGreaterThan(300)
  await leaveSite(page)
  const first = server.hold('refresh')
  await comeBack(page)
  await first.arrived
  // 가린 동안 초점은 사라지고, 휠은 뒤의 문서를 움직인다.
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
  await page.evaluate(() => scrollTo(0, 0))
  await leaveSite(page)
  await comeBack(page)
  first.release()
  await expect(cover(page)).toHaveCount(0)
  await expect(it.opener(ROWS.pass)).toBeFocused()
  expect(await page.evaluate(() => scrollY)).toBe(top)
})

test('확인하지 못한 화면에서 "본문으로 건너뛰기"는 숨긴 앞 화면이 아니라 보이는 본문으로 간다', async ({ page, server }) => {
  serveHistory(server)
  await openAsHead(page, server, { path: HISTORY })
  await leaveSite(page)
  server.next('refresh', disconnect)
  await comeBack(page)
  await expect(failed(page)).toBeVisible()
  const skip = cover(page).getByRole('link', { name: '본문으로 건너뛰기' })
  await skip.focus()
  await page.keyboard.press('Enter')
  await expect(cover(page).getByRole('main')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(retry(page)).toBeFocused()
})

test('앱 관리자는 소속을 묻지 않고, 이 탭에서 고른 센터로 돌아온다', async ({ page, server }) => {
  serveHistory(server)
  await openAsAppAdminInCenter(page, server, { path: HISTORY })
  const it = await leaveWithReason(page)
  server.forget()
  await comeBack(page)
  await expect(it.facts.filter({ hasText: REASON })).toBeVisible()
  await expect(page.getByRole('banner')).toContainText(staffCenter('c1').name)
  expect(server.calls()).toEqual(['refresh'])
})

test('센터를 고르기 전의 앱 관리자 화면도 숨겼다가, 같은 계정이면 적던 입력으로 돌아오고 다른 계정이면 지운다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: '/platform/centers/c2/edit' })
  const { phone } = formParts(page, '센터 기본 정보')
  await phone.fill('010-0000-0099')
  expect((await leaveSite(page)).trim()).toBe('확인하는 중')
  server.forget()
  await comeBack(page)
  await expect(phone).toBeFocused()
  await expect(phone).toHaveValue('010-0000-0099')
  expect(server.calls()).toEqual(['refresh'])

  await leaveSite(page)
  server.signIn({ ...COACH, centers: [center('coach', ['member_read'])] })
  await comeBack(page)
  await expect(page).toHaveURL('/centers/c1/dashboard')
  await expect(detailParts(page).detail).toHaveCount(0)
  expect(await page.content()).not.toContain(MOCKUP_CENTERS[1]!.name)
})

test('로그인 전과 새 비밀번호를 정하는 화면은 숨기지 않고 묻지도 않는다', async ({ page, server }) => {
  server.use(TEMPORARY)
  await page.goto('/login')
  await loginId(page).fill('example-head')
  server.forget()
  await leaveSite(page)
  await comeBack(page)
  await expect(loginId(page)).toHaveValue('example-head')
  expect(server.calls()).toEqual([])

  await submitLogin(page, TEMPORARY.loginId)
  await expect(page).toHaveURL('/initial-password')
  server.forget()
  await leaveSite(page)
  await comeBack(page)
  await expect(page.getByRole('heading', { name: '새 비밀번호를 정해 주세요' })).toBeVisible()
  expect(server.calls()).toEqual([])
})

test('보통 탭은 다른 탭에 다녀와도 묻지 않는다. 다음 요청에서 안다', async ({ page, server }) => {
  const fake = serveHistory(server)
  const other = await openLoginTab(page, server)
  await openAsHead(page, server, { path: HISTORY })
  const it = parts(page)
  await expect(it.openers).toHaveCount(20)
  await other.logIn({ ...COACH, centers: [center('coach', ['member_read'])] })
  await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }))
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))
  })
  await expect(accountButton(page)).toBeVisible()
  await expect(cover(page)).toHaveCount(0)
  await expect(it.title).toBeVisible()
  expect(server.calls()).toEqual([])

  await it.openers.first().click()
  await expect(page).toHaveURL('/centers/c1/dashboard')
  await expect(page.getByRole('heading', { name: '대시보드' })).toBeVisible()
  expect(server.calls()[0]).toBe('refresh')
  expect(fake.opened).toEqual([])
})
