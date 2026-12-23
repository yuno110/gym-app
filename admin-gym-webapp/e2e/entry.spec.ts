import {
  APP_ADMIN,
  COACH,
  COACH_WITHOUT_SCHEDULE,
  disconnect,
  HEAD,
  NO_CENTER,
  reject,
  TEMPORARY,
  TWO_CENTERS,
} from './fake/auth'
import { accountButton, logOut, menus } from './fake/frame'
import { button, CODE, code, submitLogin } from './fake/login'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

for (const [name, account, home] of [
  ['최고 관리자', HEAD, '/centers/c1/classes'],
  ['일정을 보는 코치', COACH, '/centers/c1/classes'],
  ['그 밖의 코치', COACH_WITHOUT_SCHEDULE, '/centers/c1/dashboard'],
  ['소속 없음', NO_CENTER, '/no-center'],
  ['소속 둘', TWO_CENTERS, '/no-center'],
  ['앱 관리자', APP_ADMIN, '/platform/centers'],
  ['임시 비밀번호', TEMPORARY, '/initial-password'],
] as const) {
  test(`갈래: ${name}의 첫 화면은 ${home}`, async ({ page, server }) => {
    server.use(account)
    await submitLogin(page, account.loginId)
    if (account === APP_ADMIN) {
      await code(page).fill(CODE)
      await button(page, '확인').click()
    }
    await expect(page).toHaveURL(home)
  })
}

// 라우터는 끝의 /와 대소문자가 달라도 같은 화면을 연다.
for (const path of [
  '/', '/login', '/login/', '/LOGIN', '/initial-password', '/initial-password/', '/no-center/', '/No-Center',
]) {
  test(`로그인된 채 ${path}를 열면 첫 화면으로 간다`, async ({ page, server }) => {
    server.signIn(HEAD)
    await page.goto(path)
    await expect(page).toHaveURL('/centers/c1/classes')
    expect(server.calls()).toEqual(['refresh', 'me', 'centers'])
  })
}

test('로그인된 앱 관리자가 /no-center/를 열어도 센터 목록으로 간다', async ({ page, server }) => {
  server.signIn(APP_ADMIN)
  await page.goto('/no-center/')
  await expect(page).toHaveURL('/platform/centers')
  await expect.poll(server.calls).toEqual(['refresh', 'me', 'platformCenters'])
})

test('새로고침은 보던 주소를 유지한다', async ({ page, server }) => {
  server.signIn(HEAD)
  await page.goto('/centers/c1/members')
  await expect(page.getByRole('heading', { name: '회원 목록' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '회원 목록' })).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/members')
})

test('갱신의 응답을 받기 전에 새로고침해도 앞 갱신이 끝나기를 기다려 로그인이 풀리지 않는다', async ({ page, server }) => {
  // 새 화면이 기다리는 시간은 시험이 넘긴다.
  await page.clock.install()
  server.signIn(HEAD)
  const held = server.hold('refresh')
  await page.goto('/centers/c1/members')
  await held.arrived
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('확인하는 중')
  await expect.poll(() => page.evaluate(async () => (await navigator.locks.query()).held?.length)).toBe(1)
  // 앞 갱신이 끝나기 전에 또 갱신하면 가짜 서버가 이미 쓴 쿠키로 보고 세션을 없앤다.
  expect(server.calls()).toEqual(['refresh'])
  held.release()
  await page.clock.runFor(3_000)
  await expect(page.getByRole('heading', { name: '회원 목록' })).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/members')
  expect(server.calls()).toEqual(['refresh', 'refresh', 'me', 'centers'])
})

test('로그인 쿠키를 바꾸는 요청은 화면이 닫혀도 끝까지 가도록 모두 keepalive로 보낸다', async ({ page, server }) => {
  const sent: string[] = []
  await page.exposeFunction('noteKeepalive', (path: string) => sent.push(path.split('/').at(-1)!))
  await page.addInitScript(() => {
    const { fetch } = window
    window.fetch = (input, init) => {
      const { keepalive, url } = input as Request
      if (keepalive) (window as unknown as { noteKeepalive: (path: string) => void }).noteKeepalive(url)
      return fetch(input, init)
    }
  })
  server.use(APP_ADMIN)
  await submitLogin(page, APP_ADMIN.loginId)
  await code(page).fill(CODE)
  await button(page, '확인').click()
  await expect(page).toHaveURL('/platform/centers')
  await logOut(page)
  await expect(page).toHaveURL('/login')
  expect(sent).toEqual(['refresh', 'login', 'verify', 'logout'])
})

test('로그인 전에는 어느 주소든 로그인 화면이고, 로그인하면 보던 주소가 아니라 첫 화면으로 간다', async ({ page }) => {
  await page.goto('/centers/c9/members')
  await expect(page).toHaveURL('/login')
  await submitLogin(page)
  await expect(page).toHaveURL('/centers/c1/classes')
})

test('임시 비밀번호 세션은 다른 주소로 가지 못한다', async ({ page, server }) => {
  server.use(TEMPORARY)
  await submitLogin(page)
  await expect(page).toHaveURL('/initial-password')
  await page.evaluate(() => {
    history.pushState(null, '', '/centers/c1/classes')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page).toHaveURL('/initial-password')
})

const NOT_CHECKED = '계정 확인로그인한 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.다시 시도'

for (const [name, request, answer] of [
  ['갱신이 503', 'refresh', reject(503, 'TEMPORARILY_UNAVAILABLE')],
  ['갱신의 응답이 없음', 'refresh', disconnect],
  ['본인 확인이 503', 'me', reject(503, 'TEMPORARILY_UNAVAILABLE')],
] as const) {
  test(`U97 시작할 때 ${name}이면 로그아웃시키지 않고 계정 확인을 다시 하게 한다`, async ({ page, server }) => {
    server.signIn(HEAD)
    server.next(request, answer)
    await page.goto('/centers/c1/members')
    await expect(page.getByRole('main')).toHaveText(NOT_CHECKED)
    await expect(page).toHaveURL('/centers/c1/members')
    for (const menu of Object.values(menus(page))) await expect(menu).toHaveCount(0)
    // 셋 다 같은 화면이다.
    if (name === '갱신이 503') await look(page, ALL_WIDTHS)

    const held = server.hold(request)
    await button(page, '다시 시도').click()
    await held.arrived
    await expect(button(page, '확인하는 중')).toHaveAttribute('aria-disabled', 'true')
    held.release()
    await expect(page.getByRole('heading', { name: '회원 목록' })).toBeFocused()
    await expect(page).toHaveURL('/centers/c1/members')
  })
}

test('U97 다시 시도가 담당 센터 확인 실패로 바뀌어도 초점을 잃지 않는다', async ({ page, server }) => {
  server.signIn(HEAD)
  server.next('me', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  server.next('centers', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await page.goto('/centers/c1/members')
  const main = page.getByRole('main')
  await expect(main).toHaveText(NOT_CHECKED)
  await expect(main).not.toBeFocused()
  await button(page, '다시 시도').press('Enter')
  await expect(main).toHaveText('담당 센터를 확인하지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expect(main).toBeFocused()
  await button(page, '다시 시도').press('Enter')
  await expect(page.getByRole('heading', { name: '회원 목록' })).toBeFocused()
})

test('U97 계정을 확인하지 못했으면 앱 관리자에게도 담당 센터를 말하지 않고, 계정 메뉴에 아이디를 지어내지 않는다', async ({
  page,
  server,
}) => {
  server.signIn(APP_ADMIN)
  server.next('me', disconnect)
  await page.goto('/')
  await expect(page.getByRole('main')).toHaveText(NOT_CHECKED)
  await accountButton(page).click()
  await expect(page.getByRole('dialog', { name: '계정' })).toHaveText(
    '비밀번호를 잊었을 때로그아웃조작이 없으면 자동으로 로그아웃돼요.',
  )
})

test('U97 갱신하지 못해 토큰이 없어도 계정 메뉴에서 로그아웃할 수 있다', async ({ page, server }) => {
  server.signIn(HEAD)
  server.next('refresh', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await page.goto('/')
  await expect(page.getByRole('main')).toHaveText(NOT_CHECKED)
  await logOut(page)
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toHaveCount(0)
  expect(server.calls()).toEqual(['refresh', 'logout', 'refresh', 'logout'])
})

test('확인하지 못한 화면에서 다른 탭의 로그인으로 계정이 바뀌면 그 계정의 첫 화면으로 간다', async ({ page, server }) => {
  server.signIn(HEAD)
  server.next('me', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await page.goto('/centers/c1/members')
  await expect(page.getByRole('main')).toHaveText(NOT_CHECKED)

  server.expireTokens()
  server.signIn(NO_CENTER)
  await button(page, '다시 시도').click()
  await expect(page.getByRole('heading', { name: '담당하는 센터가 없어요' })).toBeVisible()
  await expect(page).toHaveURL('/no-center')
  expect(server.calls()).toEqual(['refresh', 'me', 'me', 'refresh', 'me', 'centers'])
})

test('시작하는 동안 로그인 화면을 보이지 않는다', async ({ page, server }) => {
  server.signIn(HEAD)
  const held = server.hold('refresh')
  await page.goto('/')
  await held.arrived
  await expect(page.getByRole('status')).toHaveText('확인하는 중')
  await expect(button(page, '로그인')).toHaveCount(0)
  await look(page)
  held.release()
  await expect(page).toHaveURL('/centers/c1/classes')
})
