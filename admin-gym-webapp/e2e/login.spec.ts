import type { Page } from '@playwright/test'
import { disconnect, HEAD, notOurs, reject, TEMPORARY, type FakeAuth } from './fake/auth'
import { inHeap } from './fake/heap'
import { button, loginId, password, PASSWORD, submitLogin } from './fake/login'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

test('AW-01 login: 처음 들어오면 안내 없이 아이디와 비밀번호를 받는다', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('heading', { name: '관리자 웹' })).toBeVisible()
  await expect(page.getByRole('main')).toHaveText(
    [
      '관리자 웹',
      '발급받은 아이디로 로그인해 주세요.',
      '아이디',
      '비밀번호',
      '로그인',
      '비밀번호를 잊었을 때',
      '코치는 센터 최고 관리자에게 초기화를 요청해 주세요.',
      '최고 관리자는 앱 관리자에게 초기화를 요청해 주세요.',
      '계정이 없을 때',
      '따로 가입하지 않아요.',
      '코치 계정은 센터 최고 관리자가, 최고 관리자 계정은 앱 관리자가 만들어요.',
    ].join(''),
  )
  await expect(loginId(page)).toHaveAttribute('autocomplete', 'username')
  await expect(password(page)).toHaveAttribute('autocomplete', 'current-password')
  await expect(password(page)).toHaveAttribute('type', 'password')
  await look(page, ALL_WIDTHS)
})

test('AW-01 login: 키보드만으로 로그인을 끝내고, 본문은 다듬은 아이디와 비밀번호뿐이다', async ({ page, server }) => {
  await page.goto('/login')
  await expect(loginId(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.type(' Example-Head ')
  await page.keyboard.press('Tab')
  await page.keyboard.type(PASSWORD)
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeFocused()
  expect(server.calls()).toEqual(['refresh', 'login', 'me', 'centers'])
  expect(server.requests[1]).toEqual({
    name: 'login',
    body: { loginId: 'example-head', password: PASSWORD },
    adminHeader: '1',
    withToken: false,
  })
})

test('AW-01 ended: 쓰던 중에 세션이 끝나면 이유를 보인다', async ({ page, server }) => {
  server.signIn()
  server.next('me', reject(401, 'SESSION_INVALID'), reject(401, 'SESSION_INVALID'))
  await page.goto('/centers/c1/members')
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toHaveText('로그인이 끝났어요다시 로그인해 주세요.')
  await look(page)

  // 다시 내면 안내를 치운다.
  await button(page, '로그인').click()
  await expect(page.getByText('로그인이 끝났어요')).toBeHidden()
})

test('AW-01 empty: 빈 칸은 보내지 않고 처음 틀린 칸으로 간다', async ({ page, server }) => {
  await page.goto('/login')
  await button(page, '로그인').click()
  await expect(loginId(page)).toHaveAccessibleDescription('아이디를 입력해 주세요.')
  await expect(password(page)).toHaveAccessibleDescription('비밀번호를 입력해 주세요.')
  await expect(loginId(page)).toBeFocused()
  await look(page)
  expect(server.calls()).toEqual(['refresh'])
})

test('AW-01 format: 아이디 형식이 틀리면 보내지 않는다', async ({ page, server }) => {
  await submitLogin(page, '가상코치')
  await expect(loginId(page)).toHaveAccessibleDescription(
    '영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자를 입력해 주세요.',
  )
  await expect(loginId(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(password(page)).not.toHaveAttribute('aria-invalid')
  await look(page)
  expect(server.calls()).toEqual(['refresh'])
})

test('AW-01 busy: 보내는 동안 막고, 연타해도 한 번만 보낸다', async ({ page, server }) => {
  const held = server.hold('login')
  await page.goto('/login')
  await loginId(page).fill('example-head')
  await password(page).fill(PASSWORD)
  await button(page, '로그인').evaluate((element: HTMLElement) => {
    for (let count = 0; count < 5; count += 1) element.click()
  })
  await held.arrived

  const busy = button(page, '확인하는 중')
  await expect(busy).toHaveAttribute('aria-disabled', 'true')
  await expect(busy).toHaveAttribute('aria-busy', 'true')
  await expect(loginId(page)).not.toBeEditable()
  await expect(password(page)).not.toBeEditable()
  await busy.click({ force: true })
  await password(page).press('Enter')
  await look(page)

  held.release()
  await expect(page).toHaveURL('/centers/c1/classes')
  expect(server.bodies('login')).toHaveLength(1)
})

test('AW-01 wrong: 어느 쪽이 틀렸는지 말하지 않고 비밀번호만 비운다', async ({ page, server }) => {
  server.next('login', reject(400, 'INVALID_INPUT'))
  await submitLogin(page)
  await expect(page.getByRole('alert')).toHaveText(
    '아이디나 비밀번호가 맞지 않아요임시 비밀번호는 한 번만 쓸 수 있어요. 비밀번호를 잊었거나 임시 비밀번호로 안 되면 아래 안내를 확인해 주세요.',
  )
  await expect(loginId(page)).toHaveValue('example-head')
  await expect(password(page)).toHaveValue('')
  await expect(password(page)).toBeFocused()
  await look(page, ALL_WIDTHS)

  await password(page).fill(PASSWORD)
  await password(page).press('Enter')
  await expect(page).toHaveURL('/centers/c1/classes')
})

/** 잠기면 아이디만 남는다. 그대로 누르면 앞의 비밀번호가 가지 않고, 새로 적은 값만 간다. */
async function expectNewPasswordNeeded(page: Page, server: FakeAuth) {
  await expect(loginId(page)).toHaveValue('example-head')
  await expect(password(page)).toHaveValue('')
  await button(page, '로그인').click()
  await expect(password(page)).toHaveAccessibleDescription('비밀번호를 입력해 주세요.')
  expect(server.bodies('login')).toHaveLength(1)

  await password(page).fill('Another!33')
  await button(page, '로그인').click()
  await expect(page).toHaveURL('/centers/c1/classes')
  expect(server.bodies('login')).toEqual([
    { loginId: 'example-head', password: PASSWORD },
    { loginId: 'example-head', password: 'Another!33' },
  ])
}

test('AW-01 locked: 남은 시간을 보이며 제출을 막고, 시간이 지나도 저절로 보내지 않는다', async ({ page, server }) => {
  server.next('login', reject(429, 'LOGIN_LOCKED', { 'Retry-After': '870' }))
  await page.clock.install({ time: new Date('2027-01-12T10:00:00+09:00') })
  await page.goto('/login')
  await loginId(page).fill('example-head')
  await password(page).fill(PASSWORD)
  await page.clock.pauseAt(new Date('2027-01-12T10:05:00+09:00'))
  await button(page, '로그인').click()

  const alert = page.getByRole('alert')
  await expect(alert).toHaveText('지금은 로그인할 수 없어요14분 30초 뒤에 다시 시도해 주세요.')
  await expect(button(page, '로그인')).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, '로그인')).toHaveAccessibleDescription(/14분 30초 뒤에/)
  await expect(loginId(page)).toHaveValue('example-head')
  await expect(password(page)).toHaveValue('')
  // 기다리는 동안에는 새로 적어도 보내지 않는다.
  await password(page).fill(PASSWORD)
  await button(page, '로그인').click({ force: true })
  await password(page).press('Enter')

  await page.clock.runFor(30_000)
  await expect(alert).toHaveText('지금은 로그인할 수 없어요14분 뒤에 다시 시도해 주세요.')
  await page.clock.runFor(839_000)
  await expect(alert).toHaveText('지금은 로그인할 수 없어요1초 뒤에 다시 시도해 주세요.')
  await page.clock.runFor(1_000)
  await expect(alert).toBeHidden()
  await expect(button(page, '로그인')).not.toHaveAttribute('aria-disabled')
  await page.clock.runFor(60_000)
  expect(server.bodies('login')).toHaveLength(1)

  await password(page).fill('')
  await expectNewPasswordNeeded(page, server)
})

test('AW-01 locked: 잠기면 비밀번호를 버려, 풀린 뒤 그대로 눌러도 앞의 값이 가지 않는다', async ({ page, server }) => {
  server.next('login', reject(429, 'LOGIN_LOCKED', { 'Retry-After': '900' }))
  await page.clock.install()
  await submitLogin(page)
  await expect(page.getByRole('alert')).toContainText('지금은 로그인할 수 없어요')
  await page.clock.runFor(900_000)
  await expect(button(page, '로그인')).not.toHaveAttribute('aria-disabled')
  await expectNewPasswordNeeded(page, server)
})

test('AW-01 locked: 폭마다 본다', async ({ page, server }) => {
  server.next('login', reject(429, 'LOGIN_LOCKED', { 'Retry-After': '3600' }))
  await submitLogin(page)
  await expect(page.getByRole('alert')).toContainText('뒤에 다시 시도해 주세요.')
  await look(page)
})

for (const [name, headers] of [
  ['없으면', undefined],
  ['숫자가 아니면', { 'Retry-After': 'Tue, 12 Jan 2027 01:00:00 GMT' }],
] as const) {
  test(`AW-01 limited: 기다릴 시간이 ${name} 시간을 말하지 않는다`, async ({ page, server }) => {
    server.next('login', reject(429, 'LOGIN_LOCKED', headers))
    await submitLogin(page)
    await expect(page.getByRole('alert')).toHaveText('지금은 로그인할 수 없어요잠시 뒤 다시 시도해 주세요.')
    await expect(button(page, '로그인')).not.toHaveAttribute('aria-disabled')
    if (name === '없으면') await look(page)
    await expectNewPasswordNeeded(page, server)
  })
}

for (const [name, answer] of [
  ['503', reject(503, 'TEMPORARILY_UNAVAILABLE')],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['응답 없음', disconnect],
  ['알 수 없는 응답', notOurs],
] as const) {
  test(`AW-01 down: ${name}이면 아이디를 남기고 저절로 다시 보내지 않는다`, async ({ page, server }) => {
    server.next('login', answer)
    await page.clock.install()
    await submitLogin(page)
    await expect(page.getByRole('alert')).toHaveText(
      '잠시 문제가 생겼어요로그인 버튼을 눌러 다시 시도해 주세요.',
    )
    await expect(loginId(page)).toHaveValue('example-head')
    await page.clock.runFor(60_000)
    expect(server.calls()).toEqual(['refresh', 'login'])
    if (name === '503') await look(page)

    await button(page, '로그인').click()
    await expect(page).toHaveURL('/centers/c1/classes')
  })
}

test('AW-01 check: 본인이나 소속을 확인하지 못하면 확인만 다시 한다', async ({ page, server }) => {
  server.next('me', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  server.next('centers', disconnect)
  await submitLogin(page)
  await expect(page.getByRole('heading', { name: '계정 확인' })).toBeFocused()
  await expect(page.getByRole('main')).toHaveText(
    '계정 확인로그인한 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.다시 시도',
  )
  await expect(page).toHaveURL('/login')
  await look(page)

  // 이번에는 소속에서 실패한다. 확인하는 동안에도 같은 화면에 머문다.
  const held = server.hold('me')
  await button(page, '다시 시도').click()
  await held.arrived
  await expect(button(page, '확인하는 중')).toHaveAttribute('aria-disabled', 'true')
  held.release()
  await expect(button(page, '다시 시도')).toBeVisible()

  await button(page, '다시 시도').click()
  await expect(page).toHaveURL('/centers/c1/classes')
  expect(server.calls()).toEqual(['refresh', 'login', 'me', 'me', 'centers', 'me', 'centers'])
})

test('AW-01 ended: 로그인 직후 확인하는 사이 세션이 끝나면 다시 로그인을 받는다', async ({ page, server }) => {
  server.next('me', reject(401, 'SESSION_INVALID'), reject(401, 'SESSION_INVALID'))
  await submitLogin(page)
  await expect(page.getByRole('status')).toContainText('로그인이 끝났어요')
  await expect(button(page, '로그인')).not.toHaveAttribute('aria-disabled')
})

test('AW-01 temporary: 임시 비밀번호로 로그인하면 다른 조회 없이 필수 변경으로 간다', async ({ page, server }) => {
  server.use(TEMPORARY)
  await submitLogin(page)
  await expect(page).toHaveURL('/initial-password')
  await expect(page.getByRole('heading', { name: '새 비밀번호를 정해 주세요' })).toBeFocused()
  expect(server.calls()).toEqual(['refresh', 'login'])
})

test.describe('메모리', () => {
  // 떼어 낸 칸은 업무 화면의 부품(steady-press.ts)이 마지막 누름과 함께 붙들고 있다. 업무 화면을 바꿔 놓으면 그 부품이 없어 언제나 통과한다.
  test.use({ workScreens: true })

  for (const [name, account, refused, shown] of [
    ['로그인하면', HEAD, null, '수업 일정'],
    ['503 뒤 그대로 다시 눌러 로그인하면', HEAD, reject(503, 'TEMPORARILY_UNAVAILABLE'), '수업 일정'],
    ['임시 비밀번호로 로그인하면', TEMPORARY, null, '새 비밀번호를 정해 주세요'],
  ] as const) {
    test(`AW-01: ${name} 앞서 그린 화면이 붙들고 있는 메모리에도 비밀번호가 남지 않는다`, async ({ page, server }) => {
      test.setTimeout(60_000)
      server.use(account)
      if (refused) server.next('login', refused)
      await page.goto('/login')
      await loginId(page).click()
      await page.keyboard.type('example-head')
      await password(page).click()
      await page.keyboard.type(PASSWORD)
      // 칸이 있을 때는 찾아야, 사라진 뒤 없다는 것을 믿을 수 있다.
      expect(await inHeap(page, PASSWORD)).toBe(true)
      await button(page, '로그인').click()
      if (refused) {
        await expect(page.getByRole('alert')).toContainText('잠시 문제가 생겼어요')
        await expect(password(page)).toHaveValue(PASSWORD)
        await button(page, '로그인').click()
      }
      await expect(page.getByRole('heading', { name: shown })).toBeVisible()
      await expect(password(page)).toHaveCount(0)
      expect(await inHeap(page, PASSWORD)).toBe(false)
    })
  }
})
