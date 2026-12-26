import type { Page } from '@playwright/test'
import { APP_ADMIN, disconnect, NEW_APP_ADMIN, notOurs, reject, type FakeAuth } from './fake/auth'
import { inHeap } from './fake/heap'
import { button, CODE, code, loginId, password, PASSWORD, submitLogin } from './fake/login'
import { FAKE_QR_PNG } from './fake/qr'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

const LOST_PHONE = '휴대폰을 쓸 수 없을 때로그인할 수 없으면 서버에서 인증 앱 등록을 초기화해야 해요.'
const RESTART = '아이디와 비밀번호부터 다시 입력해 주세요.'
const VOID = `이 로그인은 이어갈 수 없어요${RESTART}`

async function openQr(page: Page, server: FakeAuth) {
  server.use(NEW_APP_ADMIN)
  await submitLogin(page, 'example-admin')
  await expect(page.getByRole('heading', { name: '인증 앱 등록' })).toBeVisible()
}

async function openCode(page: Page, server: FakeAuth) {
  server.use(APP_ADMIN)
  await submitLogin(page, 'example-admin')
  await expect(code(page)).toBeFocused()
}

async function submitCode(page: Page) {
  await code(page).fill(CODE)
  await button(page, '확인').click()
}

/** 시도를 버리고 아이디와 비밀번호부터 받는다. 아이디는 남는다. */
async function expectRestarted(page: Page, message: string) {
  await expect(page.getByRole('alert')).toHaveText(message)
  await expect(loginId(page)).toBeFocused()
  await expect(loginId(page)).toHaveValue('example-admin')
  await expect(password(page)).toHaveValue('')
}

test('AW-01 qr: 첫 등록이면 QR을 한 번 받는다', async ({ page, server }) => {
  await openQr(page, server)
  await expect(page.getByRole('heading', { name: '인증 앱 등록' })).toBeFocused()
  await expect(page.getByRole('img', { name: '등록 QR' })).toBeVisible()
  await expect(page.getByRole('main')).toHaveText(
    [
      '인증 앱 등록',
      '인증 앱으로 QR을 스캔해 등록해 주세요.',
      '컴퓨터나 다른 기기에서 관리자 웹을 열고 이 휴대폰의 인증 앱으로 QR을 스캔해 주세요.',
      '5분 안에 번호까지 확인해 주세요. QR을 다시 받으면 앞의 QR은 쓸 수 없고 시간은 늘지 않아요.',
      'QR 다시 받기',
      '번호 입력하기',
      LOST_PHONE,
    ].join(''),
  )
  await look(page, ALL_WIDTHS)
  expect(server.calls()).toEqual(['refresh', 'login', 'enrollment'])
  expect(server.requests[2]).toEqual({
    name: 'enrollment',
    body: { challengeId: 'fake-challenge' },
    adminHeader: '1',
    withToken: false,
  })
})

test('AW-01 qr: 키보드만으로 등록과 번호 확인까지 끝낸다', async ({ page, server }) => {
  await openQr(page, server)
  await expect(page.getByRole('img', { name: '등록 QR' })).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(button(page, '번호 입력하기')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(code(page)).toBeFocused()
  await expect(page.getByRole('img')).toHaveCount(0)
  await page.keyboard.type(CODE)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/platform/centers')
  await expect.poll(server.calls).toEqual(['refresh', 'login', 'enrollment', 'verify', 'me', 'platformCenters'])
  expect(server.bodies('verify')).toEqual([{ challengeId: 'fake-challenge', code: CODE }])
})

test('AW-01 qr: 다시 받는 동안 앞의 QR을 지우고 한 번만 요청한다', async ({ page, server }) => {
  await openQr(page, server)
  await expect(page.getByRole('img')).toBeVisible()
  const held = server.hold('enrollment')
  await button(page, 'QR 다시 받기').evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await expect(page.getByRole('img')).toHaveCount(0)
  await expect(button(page, 'QR 다시 받는 중')).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, '번호 입력하기')).toHaveAttribute('aria-disabled', 'true')
  await look(page)
  held.release()
  await expect(page.getByRole('img')).toBeVisible()
  expect(server.bodies('enrollment')).toHaveLength(2)
})

for (const [name, answer] of [
  ['503', reject(503, 'TEMPORARILY_UNAVAILABLE')],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['응답 없음', disconnect],
] as const) {
  test(`AW-01 qr 받지 못함: ${name}이면 저절로 다시 받지 않는다`, async ({ page, server }) => {
    server.next('enrollment', answer)
    await page.clock.install()
    await openQr(page, server)
    await expect(page.getByRole('alert')).toHaveText('잠시 문제가 생겼어요잠시 뒤 다시 시도해 주세요.')
    await expect(button(page, '번호 입력하기')).toHaveAttribute('aria-disabled', 'true')
    await page.clock.runFor(60_000)
    expect(server.bodies('enrollment')).toHaveLength(1)
    if (name === '503') await look(page)

    await button(page, 'QR 다시 받기').click()
    await expect(page.getByRole('img')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}

for (const [name, answer, message] of [
  ['otp-expired', reject(400, 'OTP_EXPIRED'), `시간이 지났어요${RESTART}`],
  ['otp-void 409', reject(409, 'STATE_CHANGED'), VOID],
  ['otp-void 403', reject(403, 'ACCESS_DENIED'), VOID],
  ['otp-void 400', reject(400, 'INVALID_INPUT'), VOID],
  ['limited', reject(429, 'LOGIN_LOCKED'), '지금은 로그인할 수 없어요잠시 뒤 다시 시도해 주세요.'],
] as const) {
  test(`AW-01 ${name}: QR 단계에서도 아이디와 비밀번호부터 다시 받는다`, async ({ page, server }) => {
    server.use(NEW_APP_ADMIN)
    server.next('enrollment', answer)
    await submitLogin(page, 'example-admin')
    await expectRestarted(page, message)
  })
}

test('AW-01 otp: 등록했으면 번호만 받고, 로그인되면 센터 목록으로 간다', async ({ page, server }) => {
  await openCode(page, server)
  await expect(page.getByRole('main')).toHaveText(
    [
      '번호 확인',
      '로그인하려면 번호를 확인해야 해요.',
      '인증 앱 번호',
      '인증 앱에 보이는 숫자 6자리를 입력해 주세요.',
      '확인',
      '처음부터 다시 로그인하기',
      LOST_PHONE,
    ].join(''),
  )
  await expect(code(page)).toHaveAttribute('autocomplete', 'one-time-code')
  await expect(code(page)).toHaveAttribute('inputmode', 'numeric')
  await look(page, ALL_WIDTHS)

  await submitCode(page)
  await expect(page).toHaveURL('/platform/centers')
  // 앱 관리자에게는 소속을 묻지 않는다.
  await expect.poll(server.calls).toEqual(['refresh', 'login', 'verify', 'me', 'platformCenters'])
  expect(server.requests[2]).toEqual({
    name: 'verify',
    body: { challengeId: 'fake-challenge', code: CODE },
    adminHeader: '1',
    withToken: false,
  })
})

test('AW-01 otp: 6자리 숫자가 아니면 보내지 않는다', async ({ page, server }) => {
  await openCode(page, server)
  await code(page).fill('12345')
  await button(page, '확인').click()
  await expect(page.getByRole('alert')).toHaveText('숫자 6자리를 입력해 주세요.')
  await expect(code(page)).toBeFocused()
  expect(server.bodies('verify')).toEqual([])
})

test('AW-01 otp busy: 연타해도 번호를 한 번만 보낸다', async ({ page, server }) => {
  await openCode(page, server)
  const held = server.hold('verify')
  await code(page).fill(CODE)
  await button(page, '확인').evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await expect(button(page, '확인하는 중')).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, '처음부터 다시 로그인하기')).toHaveAttribute('aria-disabled', 'true')
  await code(page).press('Enter')
  await look(page)
  held.release()
  await expect(page).toHaveURL('/platform/centers')
  expect(server.bodies('verify')).toHaveLength(1)
})

test('AW-01 otp-wrong: 번호 칸만 비우고 같은 시도를 이어 쓴다', async ({ page, server }) => {
  server.next('verify', reject(400, 'INVALID_INPUT'))
  await openCode(page, server)
  await submitCode(page)
  await expect(page.getByRole('alert')).toHaveText('번호가 맞지 않아요. 인증 앱의 새 번호를 입력해 주세요.')
  await expect(code(page)).toHaveValue('')
  await expect(code(page)).toBeFocused()
  await expect(code(page)).toHaveAttribute('aria-invalid', 'true')
  await look(page)

  await code(page).fill('654321')
  await button(page, '확인').click()
  await expect(page).toHaveURL('/platform/centers')
  expect(server.bodies('verify')).toEqual([
    { challengeId: 'fake-challenge', code: CODE },
    { challengeId: 'fake-challenge', code: '654321' },
  ])
  expect(server.bodies('login')).toHaveLength(1)
})

test('AW-01 otp 503: 효과가 없으므로 같은 시도에서 사용자가 다시 누른다', async ({ page, server }) => {
  server.next('verify', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await page.clock.install()
  await openCode(page, server)
  await submitCode(page)
  await expect(page.getByRole('alert')).toHaveText('잠시 문제가 생겼어요잠시 뒤 다시 시도해 주세요.')
  await page.clock.runFor(60_000)
  expect(server.calls()).toEqual(['refresh', 'login', 'verify'])
  await look(page)
  await button(page, '확인').click()
  await expect(page).toHaveURL('/platform/centers')
})

for (const [name, answer, message] of [
  ['otp-expired', reject(400, 'OTP_EXPIRED'), `시간이 지났어요${RESTART}`],
  ['otp-void 409', reject(409, 'STATE_CHANGED'), VOID],
  ['otp-void 403', reject(403, 'ACCESS_DENIED'), VOID],
] as const) {
  test(`AW-01 ${name}: 아이디와 비밀번호부터 다시 받는다`, async ({ page, server }) => {
    server.next('verify', answer)
    await openCode(page, server)
    await submitCode(page)
    await expectRestarted(page, message)
    // otp-void 둘은 같은 화면이다.
    if (name !== 'otp-void 403') await look(page)
    expect(server.calls()).toEqual(['refresh', 'login', 'verify'])
  })
}

for (const [name, answer] of [
  ['응답 없음', disconnect],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['알 수 없는 응답', notOurs],
] as const) {
  test(`AW-01 otp-lost: ${name}이면 번호를 다시 보내거나 갱신으로 확인하지 않는다`, async ({ page, server }) => {
    server.next('verify', answer)
    await page.clock.install()
    await openCode(page, server)
    await submitCode(page)
    await expectRestarted(
      page,
      '로그인됐는지 확인하지 못했어요아이디와 비밀번호부터 다시 로그인해 주세요. 번호는 인증 앱에 새로 나온 것을 입력해 주세요.',
    )
    await page.clock.runFor(60_000)
    if (name === '응답 없음') await look(page)
    expect(server.calls()).toEqual(['refresh', 'login', 'verify'])
  })
}

test('AW-01 otp-lost: 시간 제한을 넘겨 늦게 온 성공은 버린다', async ({ page, server }) => {
  await page.clock.install()
  await openCode(page, server)
  const held = server.hold('verify')
  await submitCode(page)
  await held.arrived
  await page.clock.runFor(15_000)
  await expect(page.getByRole('alert')).toContainText('로그인됐는지 확인하지 못했어요')
  held.release()
  // 늦은 응답이 처리됐다면 본인 확인이 나갔을 것이다. 새 로그인이 끝날 때까지 하나도 없어야 한다.
  await password(page).fill(PASSWORD)
  await button(page, '로그인').click()
  await expect(code(page)).toBeFocused()
  expect(server.calls()).toEqual(['refresh', 'login', 'verify', 'login'])
})

test('AW-01 번호 단계의 잠김: 시도를 버리고 기다린 뒤 아이디와 비밀번호부터', async ({ page, server }) => {
  server.next('verify', reject(429, 'LOGIN_LOCKED', { 'Retry-After': '900' }))
  await openCode(page, server)
  await submitCode(page)
  await expect(page.getByRole('alert')).toContainText('지금은 로그인할 수 없어요')
  await expect(loginId(page)).toBeFocused()
  await expect(button(page, '로그인')).toHaveAttribute('aria-disabled', 'true')
  await look(page)
})

test('AW-01 otp: 처음부터 다시 로그인하기와 새로고침은 아이디와 비밀번호부터 다시 한다', async ({ page, server }) => {
  await openCode(page, server)
  await button(page, '처음부터 다시 로그인하기').click()
  await expect(loginId(page)).toBeFocused()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await password(page).fill(PASSWORD)
  await button(page, '로그인').click()
  await expect(code(page)).toBeFocused()
  await page.reload()
  await expect(loginId(page)).toHaveValue('')
  expect(server.calls()).toEqual(['refresh', 'login', 'login', 'refresh'])
})

test.describe('메모리', () => {
  // 떼어 낸 칸은 업무 화면의 부품(steady-press.ts)이 마지막 누름과 함께 붙들고 있다. 업무 화면을 바꿔 놓으면 그 부품이 없어 언제나 통과한다.
  test.use({ workScreens: true })

  const MARKED = '738159'

  test('AW-01 qr, otp: 앞서 그린 화면이 붙들고 있는 메모리에도 비밀번호, QR, 번호가 남지 않는다', async ({ page, server }) => {
    // 메모리를 일곱 번 떠 본다.
    test.setTimeout(120_000)
    server.use(NEW_APP_ADMIN)
    await page.goto('/login')
    await loginId(page).click()
    await page.keyboard.type('example-admin')
    await password(page).click()
    await page.keyboard.type(PASSWORD)
    await button(page, '로그인').click()
    await expect(page.getByRole('img', { name: '등록 QR' })).toBeVisible()
    // 있을 때는 찾아야, 사라진 뒤 없다는 것을 믿을 수 있다.
    expect(await inHeap(page, FAKE_QR_PNG)).toBe(true)
    await button(page, '번호 입력하기').click()
    await expect(code(page)).toBeFocused()
    for (const secret of [PASSWORD, FAKE_QR_PNG]) expect(await inHeap(page, secret), secret).toBe(false)
    await page.keyboard.type(MARKED)
    expect(await inHeap(page, MARKED)).toBe(true)
    await button(page, '확인').click()
    await expect(page.getByRole('heading', { name: '센터 목록' })).toBeVisible()
    for (const secret of [PASSWORD, FAKE_QR_PNG, MARKED]) expect(await inHeap(page, secret), secret).toBe(false)
  })

  test('AW-01 otp: 번호를 적다 처음부터 다시 하면 번호가 메모리에도 남지 않는다', async ({ page, server }) => {
    test.setTimeout(60_000)
    await openCode(page, server)
    await code(page).click()
    await page.keyboard.type(MARKED)
    expect(await inHeap(page, MARKED)).toBe(true)
    await button(page, '처음부터 다시 로그인하기').click()
    await expect(loginId(page)).toBeFocused()
    expect(await inHeap(page, MARKED)).toBe(false)
  })
})
