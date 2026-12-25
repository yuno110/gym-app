import type { Page } from '@playwright/test'
import { APP_ADMIN, COACH, disconnect, HEAD, notOurs, reject, type FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { accountButton, move } from './fake/frame'
import { inHeap } from './fake/heap'
import { button, PASSWORD } from './fake/login'
import { closeButton, expectClosed, inDialog, leftWhenHidden, openFromMenu, servePassword } from './fake/my-account'
import { drawn } from './fake/press'
import { comeBack } from './fake/restored'
import { everythingKept } from './fake/secret'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-04 비밀번호 변경

const NEW = 'Example!22'
const WRONG = 'Wrong!pass1'
const RULE = '8자 이상으로, 영문 대문자·소문자·숫자·특수문자를 모두 넣어 주세요.'
const CHANGED = '비밀번호를 바꿨어요. 다른 기기에서는 로그아웃돼요.'
const DOWN = '잠시 문제가 생겼어요잠시 뒤 다시 시도해 주세요.'
const LOST =
  '비밀번호가 바뀌었는지 확인하지 못했어요다음에 로그인할 때 새 비밀번호로 안 되면 지금 비밀번호로 로그인해 주세요.'

const now = (page: Page) => page.getByLabel('지금 비밀번호 (필수)')
const next = (page: Page) => page.getByLabel('새 비밀번호 (필수)')
const again = (page: Page) => page.getByLabel('새 비밀번호 확인 (필수)')
const run = (page: Page) => inDialog(page, '바꾸기')
const alert = (page: Page) => page.getByRole('dialog').getByRole('alert')
const toast = (page: Page) => page.getByRole('status').filter({ hasText: CHANGED })
const open = (page: Page) => openFromMenu(page, '비밀번호 변경')
const sent = (server: FakeAuth) => server.calls().filter((name) => name.startsWith('password'))

async function fill(page: Page, { password = PASSWORD, to = NEW } = {}) {
  await now(page).fill(password)
  await next(page).fill(to)
  await again(page).fill(to)
}

async function openAndChange(page: Page, server: FakeAuth) {
  servePassword(server)
  await openAsHead(page, server)
  await open(page)
  await fill(page)
  server.forget()
  await run(page).click()
}

const isEmpty = async (page: Page) => {
  for (const field of [now(page), next(page), again(page)]) await expect(field).toHaveValue('')
}

test('AW-04 password: 세 칸과 규칙이 보이고 지금 비밀번호부터 적는다', async ({ page, server }) => {
  await openAsHead(page, server)
  server.forget()
  const dialog = await open(page)
  await expect(now(page)).toBeFocused()
  await expect(dialog).toHaveText(
    ['비밀번호 변경', '지금 비밀번호 (필수)', '새 비밀번호 (필수)', RULE, '새 비밀번호 확인 (필수)', '닫기', '바꾸기'].join(''),
  )
  // 비밀번호 관리자가 지금 것은 채우고 새것은 이 계정에 저장한다.
  await expect(now(page)).toHaveAttribute('autocomplete', 'current-password')
  for (const field of [next(page), again(page)]) await expect(field).toHaveAttribute('autocomplete', 'new-password')
  for (const field of [now(page), next(page), again(page)]) await expect(field).toHaveAttribute('type', 'password')
  const account = dialog.locator('input[autocomplete=username]')
  await expect(account).toHaveValue(HEAD.loginId)
  await expect(account).toBeHidden()
  await look(page, ALL_WIDTHS)
  expect(server.calls()).toEqual([])
})

test('AW-04 password: 키보드로 바꾸면 확인과 저장을 차례로 보내고, 알린 뒤 이 화면에 그대로 있다', async ({ page, server }) => {
  servePassword(server)
  await openAsHead(page, server)
  const address = page.url()
  await open(page)
  server.forget()
  for (const value of [PASSWORD, NEW, NEW]) {
    await page.keyboard.type(value)
    await page.keyboard.press('Tab')
  }
  await again(page).press('Enter')
  await expect(toast(page)).toBeVisible()
  await expectClosed(page)
  await expect(accountButton(page)).toBeFocused()
  // 확인 칸은 가지 않는다. 이 세션은 남으므로 로그아웃도 갱신도 하지 않는다.
  expect(server.requests).toEqual([
    { name: 'password-check', body: { password: PASSWORD }, adminHeader: '1', withToken: true },
    { name: 'password', body: { password: NEW }, adminHeader: '1', withToken: true },
  ])
  expect(page.url()).toBe(address)
  const kept = await everythingKept(page)
  for (const secret of [PASSWORD, NEW]) expect(kept).not.toContain(secret)
})

for (const [name, enter] of [
  ['최고 관리자(정지 센터)', (page: Page, server: FakeAuth) => openAsHead(page, server, { suspended: true })],
  ['코치', (page: Page, server: FakeAuth) => openAsCoach(page, server, ['schedule_read'])],
  ['담당 센터가 없는 코치', async (page: Page, server: FakeAuth) => {
    server.signIn({ ...COACH, centers: [] })
    await page.goto('/')
    await expect(page).toHaveURL('/no-center')
  }],
  ['앱 관리자', (page: Page, server: FakeAuth) => openAsAppAdmin(page, server)],
] as const) {
  test(`AW-04 password: ${name}도 바꾼다`, async ({ page, server }) => {
    servePassword(server)
    await enter(page, server)
    await open(page)
    await fill(page)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expectClosed(page)
    expect(sent(server)).toEqual(['password-check', 'password'])
  })
}

test('AW-04 password-invalid: 보내지 않고 고칠 곳을 모아 보이며, 누르면 그 칸으로 간다', async ({ page, server }) => {
  await openAsHead(page, server)
  await open(page)
  server.forget()
  await run(page).click()
  await expect(alert(page)).toHaveText(
    '고칠 곳이 있어요지금 비밀번호를 입력해 주세요.새 비밀번호를 입력해 주세요.새 비밀번호를 한 번 더 입력해 주세요.',
  )
  await expect(alert(page)).toBeFocused()
  await now(page).fill(PASSWORD)
  await next(page).fill('example')
  await again(page).fill('exampl')
  await expect(alert(page)).toHaveText('고칠 곳이 있어요비밀번호 규칙에 맞지 않아요.새 비밀번호와 달라요.')
  await look(page, ALL_WIDTHS)

  await button(page, '새 비밀번호와 달라요.').click()
  await expect(again(page)).toBeFocused()
  await expect(next(page)).toHaveAccessibleDescription(`비밀번호 규칙에 맞지 않아요. ${RULE}`)
  await next(page).fill(PASSWORD)
  await again(page).fill(PASSWORD)
  await expect(alert(page)).toHaveText('고칠 곳이 있어요지금 비밀번호와 다르게 정해 주세요.')
  // 지금 비밀번호를 고쳐 달라지면 새 비밀번호의 말도 사라진다.
  await now(page).fill(`${PASSWORD}1`)
  await expect(alert(page)).toHaveCount(0)
  expect(server.calls()).toEqual([])
})

test('AW-04 password-wrong: 지금 비밀번호만 비우고 새 비밀번호는 보내지 않으며, 고쳐 다시 보낼 수 있다', async ({ page, server }) => {
  servePassword(server)
  await openAsHead(page, server)
  await open(page)
  await fill(page, { password: WRONG })
  await run(page).click()
  await expect(alert(page)).toHaveText('지금 비밀번호가 맞지 않아요.')
  await expect(now(page)).toBeFocused()
  await expect(now(page)).toHaveValue('')
  await expect(next(page)).toHaveValue(NEW)
  await expect(again(page)).toHaveValue(NEW)
  expect(sent(server)).toEqual(['password-check'])
  await look(page, ALL_WIDTHS)

  await now(page).fill(PASSWORD)
  await expect(alert(page)).toHaveCount(0)
  await run(page).click()
  await expect(toast(page)).toBeVisible()
  expect(sent(server)).toEqual(['password-check', 'password-check', 'password'])
})

test('AW-04 password-locked: 남은 시간을 보이고 그동안 막으며, 닫았다 열어도 이어지고, 풀려도 저절로 보내지 않는다', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: new Date('2027-01-12T10:00:00+09:00') })
  servePassword(server)
  await openAsHead(page, server)
  await open(page)
  await fill(page, { password: WRONG })
  server.next('password-check', reject(429, 'LOGIN_LOCKED', { 'Retry-After': '870' }))
  await page.clock.pauseAt(new Date('2027-01-12T10:01:00+09:00'))
  await run(page).click()
  await expect(alert(page)).toHaveText('지금은 확인할 수 없어요14분 30초 뒤에 다시 시도해 주세요.')
  await expect(run(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(run(page)).toHaveAccessibleDescription('지금은 확인할 수 없어요 14분 30초 뒤에 다시 시도해 주세요.')
  await expect(now(page)).toHaveValue('')
  await now(page).fill(PASSWORD)
  await now(page).press('Enter')
  expect(sent(server)).toEqual(['password-check'])

  await page.keyboard.press('Escape')
  // 멈춘 시계에서는 닫히는 움직임이 끝나지 않는다.
  await page.clock.runFor(30_000)
  await expectClosed(page)
  await accountButton(page).click()
  await button(page, '비밀번호 변경').click()
  await expect(alert(page)).toHaveText('지금은 확인할 수 없어요14분 뒤에 다시 시도해 주세요.')
  await isEmpty(page)
  await fill(page)
  await page.clock.runFor(840_000)
  await expect(alert(page)).toHaveCount(0)
  await expect(run(page)).not.toHaveAttribute('aria-disabled')
  await page.clock.runFor(60_000)
  expect(sent(server)).toEqual(['password-check'])
  await run(page).click()
  await expect(toast(page)).toBeVisible()
})

test('AW-04 password-locked: 폭마다의 모습', async ({ page, server }) => {
  server.next('password-check', reject(429, 'LOGIN_LOCKED', { 'Retry-After': '870' }))
  await openAndChange(page, server)
  await expect(alert(page)).toContainText('지금은 확인할 수 없어요')
  await look(page, ALL_WIDTHS)
})

test('AW-04 password-locked: 기다릴 시간을 받지 못하면 시간을 지어내지 않고 막지도 않는다', async ({ page, server }) => {
  servePassword(server)
  server.next('password-check', reject(429, 'LOGIN_LOCKED'))
  await openAsHead(page, server)
  await open(page)
  await fill(page)
  await run(page).click()
  await expect(alert(page)).toHaveText('지금은 확인할 수 없어요잠시 뒤 다시 시도해 주세요.')
  await expect(run(page)).not.toHaveAttribute('aria-disabled')
  await expect(now(page)).toHaveValue('')
})

for (const [name, call, answer] of [
  ['확인이 503', 'password-check', reject(503, 'TEMPORARILY_UNAVAILABLE')],
  ['확인이 500', 'password-check', reject(500, 'INTERNAL_ERROR')],
  ['확인의 답이 없음', 'password-check', disconnect],
  ['확인의 답이 우리 것이 아님', 'password-check', notOurs],
  ['저장이 503', 'password', reject(503, 'TEMPORARILY_UNAVAILABLE')],
] as const) {
  test(`AW-04 password 일시 장애: ${name}이면 바뀌지 않았다. 적은 것을 두고, 누를 때만 확인부터 다시 보낸다`, async ({ page, server }) => {
    await page.clock.install()
    server.next(call, answer)
    await openAndChange(page, server)
    await expect(alert(page)).toHaveText(DOWN)
    for (const [field, value] of [[now(page), PASSWORD], [next(page), NEW], [again(page), NEW]] as const) {
      await expect(field).toHaveValue(value)
    }
    await page.clock.runFor(60_000)
    const first = call === 'password' ? ['password-check', 'password'] : ['password-check']
    expect(sent(server)).toEqual(first)
    if (name === '저장이 503') await look(page, ALL_WIDTHS)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(sent(server)).toEqual([...first, 'password-check', 'password'])
  })
}

for (const [name, answer] of [
  ['답이 없음', disconnect],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['우리 것이 아닌 답', notOurs],
] as const) {
  test(`AW-04 password-unknown: 저장의 결과를 모르면(${name}) 단정하지 않고 다시 보내지도 않는다`, async ({ page, server }) => {
    await page.clock.install()
    server.next('password', answer)
    await openAndChange(page, server)
    const dialog = page.getByRole('dialog', { name: '비밀번호 변경' })
    await expect(alert(page)).toHaveText(LOST)
    await expect(dialog).toHaveText(`비밀번호 변경${LOST}닫기`)
    await expect(dialog.locator('input')).toHaveCount(0)
    await expect(dialog).toBeFocused()
    await expect(toast(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await page.clock.runFor(60_000)
    expect(sent(server)).toEqual(['password-check', 'password'])

    await closeButton(page).click()
    await expectClosed(page)
    // 다시 열면 처음부터다.
    await open(page)
    await isEmpty(page)
    await expect(alert(page)).toHaveCount(0)
  })
}

for (const [status, code] of [
  [403, 'REAUTH_REQUIRED'],
  [409, 'STATE_CHANGED'],
  [400, 'PASSWORD_REUSED'],
] as const) {
  test(`AW-04 password-unknown: 저장은 처리됐고 브라우저가 다시 보낸 둘째가 ${code}로 거절돼도 바꾸지 않았다고 하지 않는다`, async ({
    page,
    server,
  }) => {
    const fake = servePassword(server)
    await openAsHead(page, server)
    fake.loseSave(reject(status, code))
    await open(page)
    await fill(page)
    server.forget()
    await run(page).click()
    await expect(page.getByRole('dialog', { name: '비밀번호 변경' })).toHaveText(`비밀번호 변경${LOST}닫기`)
    expect(sent(server)).toEqual(['password-check', 'password'])

    // 이제 새 비밀번호가 지금 비밀번호다.
    await closeButton(page).click()
    await open(page)
    await fill(page, { password: NEW, to: 'Another!33' })
    await run(page).click()
    await expect(toast(page)).toBeVisible()
  })
}

test('AW-04 password 저장 거절: 규칙에 맞지 않으면 새 비밀번호를 다시 받는다', async ({ page, server }) => {
  server.next('password', reject(400, 'INVALID_INPUT'))
  await openAndChange(page, server)
  await expect(alert(page)).toHaveText('비밀번호 규칙에 맞지 않아요.')
  await expect(next(page)).toBeFocused()
  await expect(next(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(now(page)).toHaveValue(PASSWORD)
  await expect(next(page)).toHaveValue('')
  await expect(again(page)).toHaveValue('')
  await look(page, ALL_WIDTHS)
  await fill(page, { to: 'Another!33' })
  await run(page).click()
  await expect(toast(page)).toBeVisible()
})

for (const call of ['password-check', 'password'] as const) {
  test(`AW-04 password: ${call}가 ACCESS_DENIED면 본인과 소속부터 다시 확인한다`, async ({ page, server }) => {
    server.next(call, reject(403, 'ACCESS_DENIED'))
    await openAndChange(page, server)
    await expect.poll(() => server.calls().slice(-2)).toEqual(['me', 'centers'])
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await expectClosed(page)
  })

  test(`AW-04 password: ${call}에서 토큰이 만료됐으면 갱신해 이어 간다. 로그인이 끝났으면 로그인 화면으로 간다`, async ({ page, server }) => {
    const expired = reject(401, 'SESSION_INVALID')
    server.next(call, expired)
    await openAndChange(page, server)
    await expect(toast(page)).toBeVisible()
    expect(sent(server)).toHaveLength(3)

    await open(page)
    await fill(page)
    server.next(call, expired)
    server.next('refresh', expired)
    await run(page).click()
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('status')).toHaveText('로그인이 끝났어요다시 로그인해 주세요.')
    const kept = await everythingKept(page)
    for (const secret of [PASSWORD, NEW]) expect(kept).not.toContain(secret)
  })
}

test('AW-04 password 처리 중: 연타해도 한 번씩만 보내고 닫히지 않으며, 새로고침은 묻고, 뒤로 가도 창이 남아 결과를 보인다', async ({
  page,
  server,
}) => {
  servePassword(server)
  await openAsHead(page, server, { path: '/centers/c1/members' })
  await move(page, '/centers/c1/classes')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await open(page)
  await fill(page)
  server.forget()
  const held = server.hold('password')
  await run(page).evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await expect(inDialog(page, '바꾸는 중')).toHaveAttribute('aria-disabled', 'true')
  await expect(closeButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(now(page)).not.toBeEditable()
  await look(page, ALL_WIDTHS)
  await again(page).press('Enter')
  await page.keyboard.press('Escape')
  await closeButton(page).click({ force: true })
  await expect(page.getByRole('dialog')).toBeVisible()

  const asked = page.waitForEvent('dialog')
  await page.evaluate(() => void setTimeout(() => location.reload()))
  const leaving = await asked
  expect(leaving.type()).toBe('beforeunload')
  await leaving.dismiss()

  await page.goBack()
  await expect(page).toHaveURL('/centers/c1/members')
  await expect(page.getByRole('dialog', { name: '비밀번호 변경' })).toBeVisible()
  held.release()
  await expect(toast(page)).toBeVisible()
  await expectClosed(page)
  expect(sent(server)).toEqual(['password-check', 'password'])
})

for (const [name, width, close] of [
  ['Esc', 1440, (page: Page) => page.keyboard.press('Escape')],
  ['닫기', 1440, (page: Page) => closeButton(page).click()],
  ['휴대폰 위쪽의 닫기', 360, (page: Page) => closeButton(page).click()],
  ['뒤로 가기', 1440, (page: Page) => page.goBack()],
] as const) {
  test(`AW-04 password: 적다가 ${name}로 닫으면 묻지 않고 지운다`, async ({ page, server }) => {
    await page.setViewportSize({ width, height: 800 })
    await openAsHead(page, server, { path: '/centers/c1/members' })
    await move(page, '/centers/c1/classes')
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await open(page)
    await fill(page)
    server.forget()
    // 바깥을 눌러서는 닫히지 않는다.
    if (width > 640) {
      await page.mouse.click(5, 400)
      await expect(now(page)).toHaveValue(PASSWORD)
    }
    await close(page)
    await expectClosed(page)
    if (name !== '뒤로 가기') await expect(accountButton(page)).toBeFocused()
    else await expect(page).toHaveURL('/centers/c1/members')
    const kept = await everythingKept(page)
    for (const secret of [PASSWORD, NEW]) expect(kept).not.toContain(secret)
    await open(page)
    await isEmpty(page)
    expect(sent(server)).toEqual([])
  })
}

test('AW-04 password: 다른 사이트로 가며 화면이 숨으면 그 자리에서 닫고 비운다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server)
  await open(page)
  await fill(page)
  expect(await leftWhenHidden(page)).toEqual([])
  await comeBack(page)
  await expect(page.locator('[data-restored-check]')).toHaveCount(0)
  await expectClosed(page)
  await open(page)
  await isEmpty(page)
})

test('AW-04 password: 본인을 확인하기 전의 계정 메뉴에는 비밀번호 변경이 없다', async ({ page, server }) => {
  server.signIn(APP_ADMIN)
  server.next('me', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await page.goto('/')
  await accountButton(page).click()
  const menu = page.getByRole('dialog', { name: '계정' })
  await expect(menu).toContainText('비밀번호를 잊었을 때')
  await expect(menu).not.toContainText('비밀번호 변경')
  await expect(menu).not.toContainText('OTP')
})

for (const [name, answer, told] of [
  ['성공', null, CHANGED],
  ['결과 모름', disconnect, LOST],
  ['저장의 REAUTH_REQUIRED', reject(403, 'REAUTH_REQUIRED'), LOST],
  ['저장의 STATE_CHANGED', reject(409, 'STATE_CHANGED'), LOST],
  ['저장의 PASSWORD_REUSED', reject(400, 'PASSWORD_REUSED'), LOST],
] as const) {
  test(`AW-04 password: 보내는 사이 화면의 틀이 바뀌어 창이 사라져도 결과를 알린다(${name})`, async ({ page, server }) => {
    servePassword(server)
    await openAsAppAdminInCenter(page, server)
    // 새로고침한 뒤 고른 센터를 되찾는 동안에는 틀이 다르다.
    const centers = server.hold('platformCenters')
    await page.reload()
    await centers.arrived
    await open(page)
    await fill(page)
    const held = server.hold('password')
    if (answer) server.next('password', answer)
    await run(page).click()
    await held.arrived
    centers.release()
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await expectClosed(page)
    held.release()
    await expect(page.getByRole('status').filter({ hasText: told })).toBeVisible()
  })
}

for (const [name, finish] of [
  ['적다가 닫으면', async (page: Page) => void (await closeButton(page).click())],
  ['바꾸고 나면', async (page: Page) => {
    await run(page).click()
    await expect(toast(page)).toBeVisible()
  }],
] as const) {
  test(`AW-04 password: ${name} 앞서 그린 화면이 붙들고 있는 메모리에도 비밀번호가 남지 않는다`, async ({ page, server }) => {
    test.setTimeout(60_000)
    servePassword(server)
    await openAsHead(page, server)
    const dialog = await open(page)
    await drawn(dialog)
    for (const [field, value] of [[now(page), PASSWORD], [next(page), NEW], [again(page), NEW]] as const) {
      await field.click()
      await page.keyboard.type(value)
    }
    // 창이 열려 있을 때는 찾아야, 닫은 뒤 없다는 것을 믿을 수 있다.
    expect(await inHeap(page, NEW)).toBe(true)
    await finish(page)
    await expectClosed(page)
    for (const secret of [PASSWORD, NEW]) expect(await inHeap(page, secret), secret).toBe(false)
  })
}
