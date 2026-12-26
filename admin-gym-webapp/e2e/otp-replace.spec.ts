import type { Page } from '@playwright/test'
import type { OtpStatus } from '../../contracts/generated/admin/types.gen.js'
import { disconnect, notOurs, reject, succeed, type FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { accountButton, move } from './fake/frame'
import { inHeap } from './fake/heap'
import { PASSWORD } from './fake/login'
import {
  closeButton,
  expectClosed,
  inDialog,
  leftWhenHidden,
  NEW_CODE,
  openFromMenu,
  serveOtp,
  WRONG_CODE,
} from './fake/my-account'
import { handStops } from './fake/press'
import { FAKE_QR_PNG } from './fake/qr'
import { comeBack } from './fake/restored'
import { everythingKept } from './fake/secret'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-04 OTP 다시 등록. 앱 관리자만 쓴다.

const TITLE = 'OTP 다시 등록'
const DOWN = '잠시 문제가 생겼어요잠시 뒤 다시 시도해 주세요.'
const RESTART = '이 QR로는 바꿀 수 없어요시간이 지났거나 등록 상태가 바뀌었어요. 지금 비밀번호부터 다시 시작해 주세요.'
const PENDING =
  '아직 바뀌지 않았어요이전 인증 앱을 그대로 쓰고 있어요. 등록 상태를 다시 확인하거나 닫고 처음부터 다시 해 주세요.'
const UNKNOWN =
  '인증 앱이 바뀌었는지 확인하지 못했어요번호를 다시 보내지 말고 등록 상태를 확인해 주세요. 로그인할 수 없으면 서버에서 인증 앱 등록을 초기화해야 해요.'
const DONE =
  '새 인증 앱으로 바꿨어요.이전 휴대폰의 번호는 이제 쓸 수 없어요.다른 기기의 로그인은 모두 끝났어요.인증 앱에 같은 이름이 둘 이상 보이면 마지막에 스캔한 등록만 두고 지워 주세요.'

const dialog = (page: Page) => page.getByRole('dialog', { name: TITLE })
const now = (page: Page) => page.getByLabel('지금 비밀번호 (필수)')
const code = (page: Page) => page.getByLabel('새 인증 앱 번호 (필수)')
const qr = (page: Page) => page.getByRole('img', { name: '새 등록 QR' })
const alert = (page: Page) => page.getByRole('dialog').getByRole('alert')
const kept = (page: Page) => page.getByRole('status').filter({ hasText: '인증 앱을 바꾸지 않았어요' })
/** 알림은 저절로 사라지므로 없어질 때까지 기다리지 않고 지금 없는지 본다. */
const notKept = async (page: Page) => expect(await kept(page).count()).toBe(0)
const recheck = (page: Page) => inDialog(page, '등록 상태 다시 확인')
const OTP_CALLS = ['replacements', 'confirm', 'cancel', 'status']
const sent = (server: FakeAuth) => server.calls().filter((name) => OTP_CALLS.includes(name))

async function open(page: Page, server: FakeAuth) {
  await openAsAppAdmin(page, server)
  const fake = serveOtp(server)
  await openFromMenu(page, TITLE)
  server.forget()
  return fake
}

async function toQr(page: Page) {
  await now(page).fill(PASSWORD)
  await inDialog(page, '다음').click()
  await expect(qr(page)).toBeVisible()
  await handStops(page)
}

async function toCode(page: Page) {
  await toQr(page)
  await inDialog(page, '번호 입력하기').click()
  await expect(code(page)).toBeFocused()
  await handStops(page)
}

async function submit(page: Page, value = NEW_CODE) {
  await code(page).fill(value)
  await inDialog(page, '확인').click()
}

const readAs = (status: Partial<OtpStatus>) =>
  succeed<{ ok: true; error: null; data: OtpStatus }>({
    registered: true,
    version: 3,
    replacementId: 'replace-1',
    state: 'pending',
    expiresAt: null,
    ...status,
  })

for (const [name, enter] of [
  ['최고 관리자', (page: Page, server: FakeAuth) => openAsHead(page, server)],
  ['코치', (page: Page, server: FakeAuth) => openAsCoach(page, server, ['schedule_read'])],
] as const) {
  test(`AW-04 otp: ${name}의 계정 메뉴에는 없고 등록 상태도 묻지 않는다`, async ({ page, server }) => {
    await enter(page, server)
    await accountButton(page).click()
    const menu = page.getByRole('dialog', { name: '계정' })
    await expect(menu).toContainText('비밀번호 변경')
    await expect(menu).not.toContainText('OTP')
    expect(sent(server)).toEqual([])
  })
}

test('AW-04 otp: 키보드로 비밀번호, QR, 새 번호를 차례로 끝내고, 이 화면에 그대로 로그인되어 있다', async ({ page, server }) => {
  const fake = await open(page, server)
  await expect(now(page)).toBeFocused()
  await expect(now(page)).toHaveAttribute('autocomplete', 'current-password')
  await expect(dialog(page)).toHaveText(
    `${TITLE}지금 비밀번호로 본인인지 먼저 확인해요. 이전 휴대폰의 번호는 필요하지 않아요.지금 비밀번호 (필수)닫기다음`,
  )
  expect(server.calls()).toEqual([])
  await look(page, ALL_WIDTHS)

  await page.keyboard.type(PASSWORD)
  await page.keyboard.press('Enter')
  await expect(qr(page)).toHaveAttribute('src', `data:image/png;base64,${FAKE_QR_PNG}`)
  await expect(dialog(page)).toBeFocused()
  await expect(dialog(page)).toHaveText(
    [
      TITLE,
      '새 휴대폰의 인증 앱으로 QR을 스캔해 주세요. 5분 동안 쓸 수 있어요.',
      '컴퓨터나 다른 기기에서 관리자 웹을 열고 이 휴대폰의 인증 앱으로 QR을 스캔해 주세요.',
      '새 번호를 확인할 때까지 이전 인증 앱을 그대로 쓸 수 있어요.',
      '다 끝날 때까지 이전 인증 앱의 등록을 지우지 마세요.',
      '닫기',
      '번호 입력하기',
    ].join(''),
  )
  // 초점을 받은 창의 설명으로 바뀐 내용이 읽힌다.
  await expect(dialog(page)).toHaveAccessibleDescription(/^새 휴대폰의 인증 앱으로 QR을 스캔해 주세요\..*지우지 마세요\.$/)
  await look(page, ALL_WIDTHS)

  await page.setViewportSize({ width: 1440, height: 900 })
  await inDialog(page, '번호 입력하기').focus()
  await page.keyboard.press('Enter')
  await expect(code(page)).toBeFocused()
  await expect(qr(page)).toHaveCount(0)
  await expect(dialog(page)).toHaveAccessibleDescription('')
  await expect(dialog(page)).toHaveText(
    `${TITLE}새 번호가 맞을 때만 인증 앱이 바뀌어요.새 인증 앱 번호 (필수)새 인증 앱에 보이는 숫자 6자리를 입력해 주세요.닫기확인`,
  )
  await expect(code(page)).toHaveAttribute('autocomplete', 'one-time-code')
  await expect(code(page)).toHaveAttribute('inputmode', 'numeric')
  await look(page, ALL_WIDTHS)

  await page.keyboard.type(NEW_CODE)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveText(`${TITLE}${DONE}닫기`)
  await expect(dialog(page)).toBeFocused()
  await expect(dialog(page)).toHaveAccessibleDescription(/^새 인증 앱으로 바꿨어요\..*모두 끝났어요\.$/)
  await look(page, ALL_WIDTHS)
  expect(server.requests).toEqual([
    { name: 'replacements', body: { password: PASSWORD }, adminHeader: '1', withToken: true },
    {
      name: 'confirm',
      body: { replacementId: 'replace-1', expectedVersion: 3, code: NEW_CODE },
      adminHeader: '1',
      withToken: true,
    },
  ])

  // 끝난 것은 취소하지 않고, 이 세션은 남는다.
  await closeButton(page).click()
  await expectClosed(page)
  await expect(accountButton(page)).toBeFocused()
  await notKept(page)
  expect(fake.canceled()).toEqual([])
  expect(server.calls()).toEqual(['replacements', 'confirm'])
  const left = await everythingKept(page)
  for (const secret of [PASSWORD, NEW_CODE, FAKE_QR_PNG]) expect(left).not.toContain(secret)
})

test('AW-04 otp: 들어간 센터가 정지됐어도 앱 관리자는 다시 등록한다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server, { suspended: true })
  serveOtp(server)
  await openFromMenu(page, TITLE)
  await toCode(page)
  await submit(page)
  await expect(dialog(page)).toContainText(DONE)
})

test('AW-04 otp: 비었거나 숫자 6자리가 아니면 보내지 않는다', async ({ page, server }) => {
  await open(page, server)
  await inDialog(page, '다음').click()
  await expect(alert(page)).toHaveText('고칠 곳이 있어요지금 비밀번호를 입력해 주세요.')
  await expect(alert(page)).toBeFocused()
  expect(sent(server)).toEqual([])
  await toCode(page)
  // 단계를 넘긴 누름이 빈 번호를 함께 내지 않는다.
  await expect(alert(page)).toHaveCount(0)
  await submit(page, '12345')
  await expect(alert(page)).toHaveText('고칠 곳이 있어요숫자 6자리를 입력해 주세요.')
  expect(sent(server)).toEqual(['replacements'])
})

test('AW-04 otp: 지금 비밀번호가 틀리면 비우고 다시 받으며 QR은 나오지 않는다', async ({ page, server }) => {
  await open(page, server)
  await now(page).fill('Wrong!pass1')
  await inDialog(page, '다음').click()
  await expect(alert(page)).toHaveText('지금 비밀번호가 맞지 않아요.')
  await expect(now(page)).toHaveValue('')
  await expect(now(page)).toBeFocused()
  await expect(qr(page)).toHaveCount(0)
  await look(page, ALL_WIDTHS)
  await toQr(page)
})

for (const [name, answer] of [
  ['503', reject(503, 'TEMPORARILY_UNAVAILABLE')],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['답이 없음', disconnect],
  ['우리 것이 아닌 답', notOurs],
] as const) {
  test(`AW-04 otp QR을 받지 못함(${name}): 저절로 다시 보내지 않고 지금 비밀번호부터 다시 받는다`, async ({ page, server }) => {
    await page.clock.install()
    await open(page, server)
    server.next('replacements', answer)
    await now(page).fill(PASSWORD)
    await inDialog(page, '다음').click()
    await expect(alert(page)).toHaveText(DOWN)
    await expect(now(page)).toHaveValue('')
    await page.clock.runFor(60_000)
    expect(sent(server)).toEqual(['replacements'])
    await now(page).fill(PASSWORD)
    await inDialog(page, '다음').click()
    await expect(qr(page)).toBeVisible()
  })
}

test('AW-04 otp: 시작할 때 비밀번호나 등록이 바뀌었으면 그렇다고 알리고 다시 받는다', async ({ page, server }) => {
  await open(page, server)
  server.next('replacements', reject(409, 'STATE_CHANGED'))
  await now(page).fill(PASSWORD)
  await inDialog(page, '다음').click()
  await expect(alert(page)).toHaveText(
    '그사이 비밀번호나 인증 앱이 바뀌었어요지금 비밀번호를 다시 입력해 주세요. 계속 안 되면 로그아웃한 뒤 다시 로그인해 주세요.',
  )
  await expect(now(page)).toHaveValue('')
  await look(page, ALL_WIDTHS)
})

test('AW-04 otp-wrong: 틀린 번호면 비우고 같은 QR로 새 번호를 다시 받는다', async ({ page, server }) => {
  const fake = await open(page, server)
  await toCode(page)
  await submit(page, WRONG_CODE)
  await expect(alert(page)).toHaveText('번호가 맞지 않아요. 인증 앱의 새 번호를 입력해 주세요.')
  await expect(code(page)).toHaveValue('')
  await expect(code(page)).toBeFocused()
  await look(page, ALL_WIDTHS)
  await submit(page)
  await expect(dialog(page)).toContainText(DONE)
  expect(server.bodies('confirm')).toEqual([
    { replacementId: 'replace-1', expectedVersion: 3, code: WRONG_CODE },
    { replacementId: 'replace-1', expectedVersion: 3, code: NEW_CODE },
  ])
  expect(fake.canceled()).toEqual([])
})

for (const [step, call] of [['지금 비밀번호', 'replacements'], ['새 번호', 'confirm']] as const) {
  test(`AW-04 otp 잠김: ${step}에서 잠기면 지금 비밀번호부터 다시 받고, 남은 시간 동안 막는다`, async ({ page, server }) => {
    const fake = await open(page, server)
    if (call === 'confirm') await toCode(page)
    server.next(call, reject(429, 'LOGIN_LOCKED', { 'Retry-After': '870' }))
    if (call === 'confirm') await submit(page, WRONG_CODE)
    else {
      await now(page).fill(PASSWORD)
      await inDialog(page, '다음').click()
    }
    await expect(alert(page)).toHaveText(/^지금은 확인할 수 없어요14분 (30|2\d)초 뒤에 다시 시도해 주세요\.$/)
    await expect(now(page)).toHaveValue('')
    await expect(inDialog(page, '다음')).toHaveAttribute('aria-disabled', 'true')
    await expect(inDialog(page, '다음')).toHaveAccessibleDescription(/14분/)
    await look(page, ALL_WIDTHS)
    // 서버가 이미 후보를 버렸으므로 닫을 때 취소하지 않는다.
    await closeButton(page).click()
    await expectClosed(page)
    await notKept(page)
    expect(fake.canceled()).toEqual([])
    await openFromMenu(page, TITLE)
    await expect(alert(page)).toContainText('지금은 확인할 수 없어요')
    // 비밀번호 변경의 잠김과는 따로다.
    await closeButton(page).click()
    await openFromMenu(page, '비밀번호 변경')
    await expect(alert(page)).toHaveCount(0)
  })
}

test('AW-04 otp-restart: 시간이 지난 QR이면 상태를 한 번 읽어 확인하고, 지금 비밀번호부터 새로 시작한다', async ({ page, server }) => {
  const fake = await open(page, server)
  await toCode(page)
  fake.now.latest!.state = 'expired'
  await submit(page)
  await expect(alert(page)).toHaveText(RESTART)
  await expect(dialog(page)).toHaveText(`${TITLE}${RESTART}닫기처음부터 다시 하기`)
  await look(page, ALL_WIDTHS)
  expect(sent(server)).toEqual(['replacements', 'confirm', 'status'])
  await handStops(page)
  await inDialog(page, '처음부터 다시 하기').click()
  await expect(now(page)).toBeFocused()
  await expect(alert(page)).toHaveCount(0)
  await handStops(page)
  await toCode(page)
  await submit(page)
  await expect(dialog(page)).toContainText(DONE)
  expect(fake.canceled()).toEqual([])
})

for (const [name, status] of [
  ['다른 창이 새로 시작했음', readAs({ replacementId: 'replace-2' })],
  ['이 후보가 남아 있음', readAs({})],
] as const) {
  test(`AW-04 otp-restart: 확인이 STATE_CHANGED로 거절됐으면 ${name}이라도 기다리게 하지 않고 처음부터 다시 하게 한다`, async ({
    page,
    server,
  }) => {
    await open(page, server)
    await toCode(page)
    server.next('confirm', reject(409, 'STATE_CHANGED'))
    server.next('status', status)
    await submit(page)
    await expect(dialog(page)).toHaveText(`${TITLE}${RESTART}닫기처음부터 다시 하기`)
    expect(sent(server)).toEqual(['replacements', 'confirm', 'status'])
  })
}

for (const [name, answer] of [
  ['답이 없음', disconnect],
  ['503', reject(503, 'TEMPORARILY_UNAVAILABLE')],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['우리 것이 아닌 답', notOurs],
] as const) {
  test(`AW-04 otp-pending: 확인의 결과를 모르면(${name}) 번호를 다시 보내지 않고 상태를 읽는다. 아직이면 누를 때만 다시 읽는다`, async ({
    page,
    server,
  }) => {
    await page.clock.install()
    const fake = await open(page, server)
    await now(page).fill(PASSWORD)
    await inDialog(page, '다음').click()
    await expect(qr(page)).toBeVisible()
    await page.clock.runFor(1_500)
    await inDialog(page, '번호 입력하기').click()
    await page.clock.runFor(1_500)
    server.next('confirm', answer)
    await submit(page)
    await expect(dialog(page)).toHaveText(`${TITLE}${PENDING}닫기등록 상태 다시 확인`)
    if (name === '답이 없음') await look(page, ALL_WIDTHS)
    await page.clock.runFor(60_000)
    expect(sent(server)).toEqual(['replacements', 'confirm', 'status'])

    await recheck(page).click()
    await expect.poll(() => sent(server)).toEqual(['replacements', 'confirm', 'status', 'status'])
    await expect(alert(page)).toHaveText(PENDING)
    await expect(recheck(page)).toBeFocused()
    // 늦게 처리됐으면 다시 읽을 때 안다.
    fake.now.latest!.state = 'completed'
    fake.now.version += 1
    await recheck(page).click()
    await expect(dialog(page)).toContainText(DONE)
    expect(server.bodies('confirm')).toHaveLength(1)
  })
}

test('AW-04 otp: 서버가 처리하고 답만 잃었으면 상태를 읽어 끝난 것을 안다', async ({ page, server }) => {
  const fake = await open(page, server)
  await toCode(page)
  fake.loseConfirm()
  await submit(page)
  await expect(dialog(page)).toContainText(DONE)
  expect(sent(server)).toEqual(['replacements', 'confirm', 'status'])
  await closeButton(page).click()
  expect(fake.canceled()).toEqual([])
})

for (const [name, answer] of [
  ['다른 창이 새 후보를 만들었음', readAs({ replacementId: 'replace-2' })],
  ['다른 후보가 완료됨', readAs({ replacementId: 'replace-2', state: 'completed', version: 4 })],
  ['버전이 둘 올랐음', readAs({ state: 'completed', version: 5 })],
  ['상태도 읽지 못함', disconnect],
] as const) {
  test(`AW-04 otp-unknown: ${name}이면 바뀌었다고도 아니라고도 하지 않고, 닫을 때 이 후보만 취소한다`, async ({ page, server }) => {
    const fake = await open(page, server)
    await toCode(page)
    server.next('confirm', disconnect)
    server.next('status', answer, answer)
    await submit(page)
    await expect(dialog(page)).toHaveText(`${TITLE}${UNKNOWN}닫기등록 상태 다시 확인`)
    if (name === '상태도 읽지 못함') await look(page, ALL_WIDTHS)
    await handStops(page)
    await recheck(page).click()
    await expect.poll(() => server.bodies('status')).toHaveLength(2)
    await expect(alert(page)).toHaveText(UNKNOWN)
    await expect(recheck(page)).not.toHaveAttribute('aria-disabled')
    await closeButton(page).click()
    await expectClosed(page)
    await expect.poll(fake.canceled).toEqual(['replace-1'])
    await notKept(page)
    expect(server.bodies('confirm')).toHaveLength(1)
  })
}

for (const [name, width, step, close] of [
  ['QR에서 Esc', 1440, toQr, (page: Page) => page.keyboard.press('Escape')],
  ['번호를 적다가 닫기', 1440, toCode, (page: Page) => closeButton(page).click()],
  ['휴대폰의 QR에서 위쪽의 닫기', 360, toQr, (page: Page) => closeButton(page).click()],
  ['번호를 적다가 뒤로 가기', 1440, toCode, (page: Page) => page.goBack()],
] as const) {
  test(`AW-04 otp 닫기: ${name}로 닫으면 한 번 취소하고, 이전 인증 앱을 그대로 쓰라고 알린다`, async ({ page, server }) => {
    await page.setViewportSize({ width, height: 800 })
    serveCenters(server)
    await openAsAppAdmin(page, server)
    await move(page, '/platform/accounts')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('관리자 계정 목록')
    const fake = serveOtp(server)
    await openFromMenu(page, TITLE)
    server.forget()
    await step(page)
    if (step === toCode) await code(page).fill('0004')
    // 바깥을 눌러서는 닫히지 않는다.
    if (width > 640) await page.mouse.click(5, 400)
    await expect(dialog(page)).toBeVisible()
    // 취소가 실패해도 되풀이하지 않는다.
    server.next('cancel', reject(503, 'TEMPORARILY_UNAVAILABLE'))
    await close(page)
    await expectClosed(page)
    await expect(kept(page)).toHaveText('인증 앱을 바꾸지 않았어요이전 인증 앱의 번호를 그대로 써 주세요.')
    await page.waitForTimeout(500)
    expect(fake.canceled()).toEqual(['replace-1'])
    const left = await everythingKept(page)
    for (const secret of [PASSWORD, '0004', FAKE_QR_PNG]) expect(left).not.toContain(secret)
    // 다시 열면 지금 비밀번호부터다.
    await openFromMenu(page, TITLE)
    await expect(now(page)).toHaveValue('')
    await expect(qr(page)).toHaveCount(0)
  })
}

for (const [name, prepare] of [
  ['다른 창이 그사이 새 인증 앱으로 바꿨으면', (_: FakeAuth, fake: ReturnType<typeof serveOtp>) => {
    fake.start()
    Object.assign(fake.now, { version: 4, latest: { id: 'replace-2', state: 'completed' } })
  }],
  ['취소도 등록 상태도 답을 받지 못했으면', (server: FakeAuth) => {
    server.next('cancel', disconnect)
    server.next('status', disconnect)
  }],
] as const) {
  test(`AW-04 otp 닫기: ${name} 인증 앱을 바꾸지 않았다고 하지 않는다`, async ({ page, server }) => {
    const fake = await open(page, server)
    await toQr(page)
    prepare(server, fake)
    await closeButton(page).click()
    await expectClosed(page)
    await expect.poll(() => sent(server)).toEqual(['replacements', 'cancel', 'status'])
    await page.waitForTimeout(500)
    await notKept(page)
    expect(sent(server)).toEqual(['replacements', 'cancel', 'status'])
  })
}

test('AW-04 otp: 늦게 닿은 취소는 그 뒤에 새로 시작한 것을 지우지 않는다', async ({ page, server }) => {
  const fake = await open(page, server)
  await toQr(page)
  const late = server.hold('cancel')
  await closeButton(page).click()
  await late.arrived
  await openFromMenu(page, TITLE)
  await toCode(page)
  late.release()
  await expect.poll(() => fake.now.latest).toEqual({ id: 'replace-2', state: 'pending' })
  await submit(page)
  await expect(dialog(page)).toContainText(DONE)
  expect(fake.canceled()).toEqual(['replace-1'])
})

test('AW-04 otp 처리 중: 연타해도 한 번만 보내고 닫히지 않으며, 새로고침은 묻고, 뒤로 가도 결과를 보인다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server)
  await move(page, '/platform/accounts')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('관리자 계정 목록')
  const fake = serveOtp(server)
  await openFromMenu(page, TITLE)
  server.forget()
  const starting = server.hold('replacements')
  await now(page).fill(PASSWORD)
  await inDialog(page, '다음').evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await starting.arrived
  await expect(inDialog(page, '확인하는 중')).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  starting.release()
  await expect(qr(page)).toBeVisible()
  await handStops(page)
  await inDialog(page, '번호 입력하기').click()
  await handStops(page)
  await code(page).fill(NEW_CODE)
  const held = server.hold('confirm')
  await inDialog(page, '확인').evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await expect(inDialog(page, '확인하는 중')).toHaveAttribute('aria-disabled', 'true')
  await expect(closeButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(code(page)).not.toBeEditable()
  await look(page, ALL_WIDTHS)
  await code(page).press('Enter')
  await page.keyboard.press('Escape')

  const asked = page.waitForEvent('dialog')
  await page.evaluate(() => void setTimeout(() => location.reload()))
  const leaving = await asked
  expect(leaving.type()).toBe('beforeunload')
  await leaving.dismiss()
  await page.goBack()
  await expect(page).toHaveURL('/platform/centers')
  await expect(dialog(page)).toBeVisible()
  held.release()
  await expect(dialog(page)).toContainText(DONE)
  expect(sent(server)).toEqual(['replacements', 'confirm'])
  expect(fake.canceled()).toEqual([])
})

for (const [call, told] of [
  ['replacements', null],
  ['confirm', '새 인증 앱으로 바꿨어요.이전 휴대폰의 번호는 이제 쓸 수 없어요.'],
] as const) {
  test(`AW-04 otp: ${call}를 보내는 사이 화면의 틀이 바뀌어 창이 사라져도 ${told ? '결과를 알린다' : '늦게 받은 것을 취소한다'}`, async ({
    page,
    server,
  }) => {
    await openAsAppAdminInCenter(page, server)
    const fake = serveOtp(server)
    const centers = server.hold('platformCenters')
    await page.reload()
    await centers.arrived
    await openFromMenu(page, TITLE)
    if (told) {
      await toCode(page)
      await code(page).fill(NEW_CODE)
    } else await now(page).fill(PASSWORD)
    const held = server.hold(call)
    await inDialog(page, told ? '확인' : '다음').click()
    await held.arrived
    centers.release()
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await expectClosed(page)
    held.release()
    if (told) await expect(page.getByRole('status').filter({ hasText: told })).toBeVisible()
    else await expect.poll(fake.canceled).toEqual(['replace-1'])
    await page.waitForTimeout(300)
    expect(fake.canceled()).toHaveLength(told ? 0 : 1)
  })
}

test('AW-04 otp: 이 창에서 시작한 것이 아니라고 하면 본인을 다시 읽고, 앱 관리자면 지금 비밀번호부터 다시 한다', async ({
  page,
  server,
}) => {
  const fake = await open(page, server)
  await toCode(page)
  server.next('confirm', reject(403, 'ACCESS_DENIED'))
  await submit(page)
  await expect(alert(page)).toHaveText(RESTART)
  expect(server.calls()).toEqual(['replacements', 'confirm', 'me'])
  expect(fake.canceled()).toEqual([])
})

test('AW-04 otp: 거절된 뒤 더는 앱 관리자가 아니면 창을 내리고 갈래부터 다시 한다', async ({ page, server }) => {
  await open(page, server)
  await toCode(page)
  server.use({ accountId: 'account-admin', loginId: 'example-admin', isAppAdmin: false, centers: [], login: 'access' })
  server.next('confirm', reject(403, 'ACCESS_DENIED'))
  await submit(page)
  await expect(page).toHaveURL('/no-center')
  await expectClosed(page)
  await accountButton(page).click()
  await expect(page.getByRole('dialog', { name: '계정' })).not.toContainText('OTP')
})

test('AW-04 otp: 번호를 보내다 로그인이 끝났으면 다 지우고 로그인 화면으로 간다. 취소는 보내지 않는다', async ({ page, server }) => {
  const fake = await open(page, server)
  await toCode(page)
  server.endSession()
  await submit(page)
  await expect(page).toHaveURL('/login')
  await page.waitForTimeout(300)
  expect(fake.canceled()).toEqual([])
  const left = await everythingKept(page)
  for (const secret of [PASSWORD, NEW_CODE, FAKE_QR_PNG]) expect(left).not.toContain(secret)
})

test('AW-04 otp: 다른 사이트로 가며 화면이 숨으면 그 자리에서 비우고 취소한다', async ({ page, server }) => {
  const fake = await open(page, server)
  await toQr(page)
  expect(await leftWhenHidden(page)).toEqual([])
  await expect.poll(fake.canceled).toEqual(['replace-1'])
  await comeBack(page)
  await expect(page.locator('[data-restored-check]')).toHaveCount(0)
  await expectClosed(page)
})

test('AW-04 otp: 새로고침하면 묻지 않고, 남은 후보를 취소한다', async ({ page, server }) => {
  // 닫히는 화면이 보낸 요청은 Playwright가 보지 못한다. 화면이 보낸 것을 적어 두었다가 다시 열린 뒤에 읽는다.
  await page.addInitScript(() => {
    const send = window.fetch
    window.fetch = async (input, init) => {
      if (input instanceof Request && input.url.endsWith('/replacements/cancel')) {
        sessionStorage.setItem('test-cancel', `${sessionStorage.getItem('test-cancel') ?? ''}keepalive=${input.keepalive};`)
      }
      return send(input, init)
    }
  })
  await open(page, server)
  await toQr(page)
  await page.reload()
  await expect(accountButton(page)).toBeVisible()
  const canceled = await page.evaluate(() => {
    const kept = sessionStorage.getItem('test-cancel')
    sessionStorage.removeItem('test-cancel')
    return kept
  })
  expect(canceled).toBe('keepalive=true;')
  await expect(qr(page)).toHaveCount(0)
})

for (const [name, finish] of [
  ['적다가 닫으면', async (page: Page) => {
    await closeButton(page).click()
    await expect(kept(page)).toBeVisible()
  }],
  ['끝내고 닫으면', async (page: Page) => {
    await inDialog(page, '확인').click()
    await expect(dialog(page)).toContainText(DONE)
    await closeButton(page).click()
  }],
] as const) {
  test(`AW-04 otp: ${name} 메모리에도 비밀번호, QR, 번호가 남지 않는다`, async ({ page, server }) => {
    test.setTimeout(60_000)
    await open(page, server)
    await now(page).click()
    await page.keyboard.type(PASSWORD)
    await inDialog(page, '다음').click()
    await expect(qr(page)).toBeVisible()
    // 창이 열려 있을 때는 찾아야, 닫은 뒤 없다는 것을 믿을 수 있다.
    expect(await inHeap(page, FAKE_QR_PNG)).toBe(true)
    await handStops(page)
    await inDialog(page, '번호 입력하기').click()
    await expect(code(page)).toBeFocused()
    await handStops(page)
    // 번호 단계로 가면 QR은 벌써 없다.
    expect(await inHeap(page, FAKE_QR_PNG)).toBe(false)
    await page.keyboard.type(NEW_CODE)
    await finish(page)
    await expectClosed(page)
    for (const secret of [PASSWORD, NEW_CODE, FAKE_QR_PNG]) expect(await inHeap(page, secret), secret).toBe(false)
  })
}

for (const [name, enter, mine] of [
  ['앱 관리자', (page: Page, server: FakeAuth) => openAsAppAdmin(page, server), [TITLE, '로그인 및 활동 기록']],
  ['센터에 들어간 앱 관리자', (page: Page, server: FakeAuth) => openAsAppAdminInCenter(page, server), [TITLE, '로그인 및 활동 기록']],
  ['최고 관리자', (page: Page, server: FakeAuth) => openAsHead(page, server), []],
  ['코치', (page: Page, server: FakeAuth) => openAsCoach(page, server, ['schedule_read']), []],
] as const) {
  test(`AW-04 계정 메뉴의 차례: ${name}`, async ({ page, server }) => {
    await enter(page, server)
    await accountButton(page).click()
    const items = page.getByRole('dialog', { name: '계정' }).locator('button, a')
    await expect(items).toHaveText(['비밀번호 변경', '비밀번호를 잊었을 때', ...mine, '로그아웃'])
    await look(page, ALL_WIDTHS)
    await expect(items.first()).toBeVisible()
  })
}
