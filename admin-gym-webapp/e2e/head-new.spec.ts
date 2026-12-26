import type { Locator, Page } from '@playwright/test'
import type { CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import {
  accountParts,
  accountRows,
  ACCOUNTS_PATH,
  accountTitle,
  askHead,
  HEAD_NEW,
  headId,
  headParts,
  headPath,
  listTitle,
  makeHead,
  newTitle,
  serveAccounts,
} from './fake/accounts'
import { disconnect, reject, succeed } from './fake/auth'
import { detailParts } from './fake/center-detail'
import { MOCKUP_CENTERS, staffCenter } from './fake/centers'
import { holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, menus, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops, pressSettles } from './fake/press'
import { unseen } from './fake/secret'
import { openAsAppAdmin } from './fake/session'
import { closeSecret, passwordOf, secret } from './fake/staff'
import { ALL_WIDTHS, expect, expectOnPlate, expectReasonStays, look, SIZES, test } from './fake/test'

// AW-75 최고 관리자 계정 생성(작업 7-3). 이어 누르기는 dialog-press.spec.ts에도 있다.

const WIDTHS = [...ALL_WIDTHS, 1023]
const C6 = MOCKUP_CENTERS[5]!
/** 최고 관리자가 없는 센터를 하나 더 둔다. 정지한 곳이다. */
const C9 = staffCenter('c9', { name: '가상 노을 요가', address: '가상시 남구 예시로 9', headIssued: false, centerStatus: 'suspended' })
const TWO = { centers: [...MOCKUP_CENTERS, C9] }
const FROM_C6 = `${HEAD_NEW}?centerId=c6`
const R = expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string
const TAKEN = '이미 쓰는 아이디예요. 다른 아이디를 입력해 주세요.'
const LOST = '생성됐는지 확인하지 못했어요. 다시 생성하지 마세요.'
const HOLD_OFF =
  '계정 목록에 이 센터의 최고 관리자가 보여도 이번 생성의 결과가 아닐 수 있어요. 결과가 확인될 때까지 비밀번호를 초기화하거나 전달하지 마세요. 계속 확인되지 않으면 운영 기록을 확인해 주세요.'
const HAS_HEAD = '이 센터에는 이미 최고 관리자가 있어요'
const EFFECTS = [
  '이 센터가 회원 앱에서 검색되고 등록 신청을 받을 수 있어요.',
  '임시 비밀번호는 바로 다음 창에서 한 번만 보여요. 본인이 맞는지 확인한 뒤 직접 전달해 주세요.',
]
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const doneOf = (centerId: string) =>
  succeed<CommandResultSuccess>({ state: 'DONE', result: { accountId: `account-head-${centerId}` } })

const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text })
const run = (dialog: Locator, name = '생성') => dialog.getByRole('button', { name, exact: true })
const isBlocked = (it: Locator) => expect(it).toHaveAttribute('aria-disabled', 'true')
const isOpen = (it: Locator) => expect(it).not.toHaveAttribute('aria-disabled')

test('AW-75 new: 메뉴에서 열면 비어 있고, 최고 관리자가 없는 센터만 고를 수 있다', async ({ page, server }) => {
  serveAccounts(server, TWO)
  await openAsAppAdmin(page, server, { path: ACCOUNTS_PATH })
  await expect(accountRows(page)).toHaveCount(9)
  await menus(page).subNav.getByRole('link', { name: '최고 관리자 계정 생성' }).click()
  await expect(page).toHaveURL(HEAD_NEW)
  await expect(newTitle(page)).toBeFocused()
  const { form, center, loginId, submit } = headParts(page)
  await expect(center).toHaveValue('')
  await expect(center.getByRole('option')).toHaveText([
    '골라 주세요',
    '가상 움직임 연구소 (가상시 서구 예시로 7, 3층)',
    '가상 노을 요가 (가상시 남구 예시로 9)',
  ])
  await expect(center).toHaveAccessibleDescription('최고 관리자가 없는 센터만 고를 수 있어요.')
  await expect(loginId).toHaveValue('')
  await expect(form.getByRole('listitem')).toHaveText([
    '비밀번호는 정하지 않아요. 만들면 임시 비밀번호가 한 번만 보여요.',
    '본인이 맞는지 확인하고 직접 전달해 주세요. 처음 로그인할 때 새 비밀번호를 정해요.',
  ])
  await isOpen(submit)
  await look(page, WIDTHS)
  // 적은 것이 없으면 묻지 않고 돌아간다.
  await form.getByRole('link', { name: '취소' }).click()
  await expect(listTitle(page)).toBeVisible()
})

test('AW-75 new-filled, new-ask: 센터 상세에서 들어오면 그 센터가 골라져 있고, 다듬은 아이디로 확인받아 한 번 보낸다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  await openAsAppAdmin(page, server, { path: '/platform/centers/c6' })
  await page.getByRole('link', { name: '최고 관리자 계정 생성' }).click()
  await expect(page).toHaveURL(FROM_C6)
  const { center, loginId, submit, asks } = headParts(page)
  await expect(center).toHaveValue('c6')
  await loginId.fill('  Example-Head-C6 ')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await submit.click()
  await drawn(asks)
  await expect(asks.getByRole('definition')).toHaveText([`${C6.name}${C6.address}`, 'example-head-c6'])
  await expect(asks.getByRole('listitem')).toHaveText(EFFECTS)
  await expect(asks.getByLabel('사유')).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  // 닫으면 보내지 않고 적은 것이 남는다.
  await page.keyboard.press('Escape')
  await expect(asks).toHaveCount(0)
  await expect(submit).toBeFocused()
  await expect(loginId).toHaveValue('  Example-Head-C6 ')
  expect(fake.issues()).toEqual([])

  await submit.click()
  await drawn(asks)
  const held = server.hold('head')
  await run(asks).dblclick()
  await held.arrived
  await expect(run(asks, '생성하는 중')).toBeVisible()
  held.release()
  await expect(page).toHaveURL(headPath('c6'))
  await expect(secret(page)).toContainText(`아이디example-head-c6임시 비밀번호${passwordOf(1)}`)
  expect(fake.issues()).toEqual([{ loginId: 'example-head-c6', requestId: R }])
  await closeSecret(page)
  await expect(accountTitle(page, headId('c6'))).toBeFocused()
  await expect(accountParts(page).info).toContainText(`센터${C6.name}${C6.address}`)
  await expect(accountRows(page)).toHaveCount(10)
  await isOpen(accountParts(page).reset)

  // 센터 상세와 목록의 발급 표시도 새로 읽는다. 뒤로 가도 이미 보낸 입력에 돌아오지 않는다.
  await page.goBack()
  await expect(page).toHaveURL('/platform/centers/c6')
  const detail = page.getByRole('region', { name: '센터 상세' })
  await expect(detail.locator('header')).toContainText('최고 관리자 발급됨')
  await expect(detail.getByRole('region', { name: '최고 관리자' })).toHaveText('최고 관리자아이디example-head-c6')
  await expect(page.getByRole('region', { name: '센터 목록' }).getByRole('listitem').filter({ hasText: C6.name })).toContainText('최고 관리자 발급됨')
})

test('취소와 뒤로는 온 곳으로 간다. 적은 것이 있으면 먼저 묻는다', async ({ page, server }) => {
  serveAccounts(server)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { form, center, loginId } = headParts(page)
  await expect(center).toHaveValue('c6')
  // 센터 상세에서 고른 센터만으로는 묻지 않는다.
  await form.getByRole('link', { name: '취소' }).click()
  await expect(page).toHaveURL('/platform/centers/c6')
  await page.goBack()
  await loginId.fill('example-head-c6')
  await page.setViewportSize({ width: 1023, height: 800 })
  await page.getByRole('link', { name: '센터 상세로' }).click()
  await leaveTo(page, page.getByRole('heading', { name: C6.name, level: 2 }), '입력한 내용이 사라져요')
  await expect(page).toHaveURL('/platform/centers/c6')
  await move(page, HEAD_NEW)
  await expect(page.getByRole('link', { name: '계정 목록으로' })).toHaveAttribute('href', ACCOUNTS_PATH)
})

test('정지한 센터에도 만들 수 있고, 복구할 때까지 등록 신청은 받지 않는다고 알린다', async ({ page, server }) => {
  const fake = serveAccounts(server, TWO)
  await openAsAppAdmin(page, server, { path: HEAD_NEW })
  const asks = await askHead(page, 'c9', headId('c9'))
  await expect(asks.getByRole('listitem')).toHaveText([
    '이 센터가 회원 앱에서 검색돼요.',
    '지금은 정지된 센터라, 복구할 때까지 등록 신청은 받지 않아요.',
    EFFECTS[1]!,
  ])
  await look(page, WIDTHS)
  await run(asks).click()
  await expect(secret(page)).toBeVisible()
  await closeSecret(page)
  expect(fake.now('c9')).toMatchObject({ headIssued: true, centerStatus: 'suspended' })
})

test('AW-75 new-invalid: 고르지 않았거나 규칙에 맞지 않으면 확인창을 열지 않고 요약과 칸에 알린다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  await openAsAppAdmin(page, server, { path: HEAD_NEW })
  const { form, center, loginId, submit, asks } = headParts(page)
  await loginId.fill('ab')
  await submit.click()
  await expect(center).toHaveAccessibleDescription(/센터를 골라 주세요\./)
  await expect(loginId).toHaveAccessibleDescription(/아이디는 영문 소문자, 숫자, 점\(\.\), 밑줄\(_\), 붙임표\(-\)로 4~30자까지 적을 수 있어요\./)
  await expect(asks).toHaveCount(0)
  await look(page, WIDTHS)
  await form.getByRole('button', { name: /센터를 골라 주세요/ }).click()
  await expect(center).toBeFocused()
  await center.selectOption('c6')
  await loginId.fill('   ')
  await submit.click()
  await expect(loginId).toHaveAccessibleDescription(/아이디를 입력해 주세요\./)
  expect(fake.issues()).toEqual([])
})

test('AW-75 new-taken: 창을 닫고 칸에 알리며, 다듬은 값이 같으면 다시 보내지 않고 고치면 만든다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { center, loginId, submit, asks } = headParts(page)
  // 계정 목록에 없는 코치의 아이디여도 센터가 그대로면 아이디 때문이다.
  await makeHead(page, 'c6', 'example-coach')
  await expect(asks).toHaveCount(0)
  await expect(loginId).toHaveAccessibleDescription(new RegExp(TAKEN))
  await expect(loginId).toBeFocused()
  await expect(center).toHaveValue('c6')
  await look(page, WIDTHS)
  await loginId.fill(' EXAMPLE-coach')
  await submit.click()
  await expect(loginId).toHaveAccessibleDescription(new RegExp(TAKEN))
  await expect(asks).toHaveCount(0)
  expect(fake.issues()).toHaveLength(1)
  await loginId.fill(headId('c6'))
  await submit.click()
  await drawn(asks)
  await run(asks).click()
  await expect(secret(page)).toBeVisible()
  await closeSecret(page)
})

test('AW-75 new-issued: 그사이 최고 관리자가 생겼으면 만들지 않고, 돌아가면 센터를 비우고 아이디는 남긴다', async ({ page, server }) => {
  const fake = serveAccounts(server, TWO)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { center, loginId, asks } = headParts(page)
  await askHead(page, 'c6', headId('c6'))
  fake.issue('c6', 'example-someone')
  await run(asks).click()
  await expect(asks.getByRole('alert')).toHaveText(`${HAS_HEAD}만들지 않았어요. 돌아가면 센터를 다시 읽어요.`)
  await expect(run(asks)).toHaveCount(0)
  // 창 뒤의 칸은 돌아갈 때 비운다.
  await expect(page.locator('form select')).toHaveValue('c6')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await run(asks, '돌아가기').click()
  await expect(asks).toHaveCount(0)
  await expect(center).toHaveValue('')
  await expect(center).toBeFocused()
  await expect(center.getByRole('option')).toHaveCount(2)
  await expect(loginId).toHaveValue(headId('c6'))
  await expect(page.getByRole('alert')).toHaveCount(0)
  // 다른 센터에는 이어서 만들 수 있다.
  await makeHead(page, 'c9')
  await expect(secret(page)).toBeVisible()
  await closeSecret(page)
})

test('거절된 까닭을 가르지 못하면 단정하지 않고 다시 확인하게 하며, 만드는 요청은 다시 보내지 않는다', async ({ page, server }) => {
  const fake = serveAccounts(server, TWO)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { center, loginId, asks } = headParts(page)
  await askHead(page, 'c6', headId('c6'))
  fake.issue('c6', 'example-someone')
  server.next('platformCenters', unavailable)
  const reading = server.hold('platformCenters')
  await run(asks).click()
  await reading.arrived
  await expect(asks.getByRole('alert')).toHaveText('생성하지 못한 까닭을 확인하고 있어요생성하지 않았어요.')
  await look(page, WIDTHS)
  reading.release()
  await expect(asks.getByRole('alert')).toHaveText(
    '생성하지 못한 까닭을 확인하지 못했어요생성하지 않았어요. 이 센터에 이미 최고 관리자가 있거나, 이미 쓰는 아이디예요.다시 확인',
  )
  await look(page, WIDTHS)
  await run(asks, '다시 확인').click()
  await expect(asks.getByRole('alert')).toContainText(HAS_HEAD)
  await run(asks, '돌아가기').click()
  await expect(center).toHaveValue('')
  expect(fake.issues()).toHaveLength(1)

  // 확인하는 중에 창을 닫았으면 안 것을 칸에 알린다.
  for (const cause of ['taken', 'issued'] as const) {
    await pressSettles(page)
    await askHead(page, 'c9', cause === 'taken' ? 'example-coach' : 'example-head-c9')
    if (cause === 'issued') fake.issue('c9', 'example-other')
    const again = server.hold('platformCenters')
    await run(asks).click()
    await again.arrived
    await run(asks, '돌아가기').click()
    await expect(asks).toHaveCount(0)
    if (cause === 'issued') break
    again.release()
    await expect(loginId).toHaveAccessibleDescription(new RegExp(TAKEN))
    await expect(center).toHaveValue('c9')
  }
})

test('확인하는 중에 창을 닫은 뒤 그 센터에 최고 관리자가 생긴 것을 알면, 센터를 비우고 칸에 알린다', async ({ page, server }) => {
  const fake = serveAccounts(server, TWO)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { center, asks } = headParts(page)
  await askHead(page, 'c6', headId('c6'))
  fake.issue('c6', 'example-someone')
  const reading = server.hold('platformCenters')
  await run(asks).click()
  await reading.arrived
  await run(asks, '돌아가기').click()
  await expect(asks).toHaveCount(0)
  await expect(center).toHaveValue('c6')
  reading.release()
  await expect(center).toHaveValue('')
  await expect(center).toHaveAccessibleDescription(new RegExp(HAS_HEAD))
})

test('까닭을 확인하는 중에 닫고 아이디를 고쳐 다시 열면, 늦게 온 앞의 답이 새 창을 닫지 않는다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { loginId, submit, asks } = headParts(page)
  await askHead(page, 'c6', 'example-coach')
  const late = server.hold('platformCenters')
  await run(asks).click()
  await late.arrived
  await expect(asks.getByRole('alert')).toContainText('생성하지 못한 까닭을 확인하고 있어요')
  await run(asks, '돌아가기').click()
  await expect(asks).toHaveCount(0)
  await handStops(page)
  await loginId.fill(headId('c6'))
  await submit.click()
  await drawn(asks)
  late.release()
  // 새로 읽은 센터가 화면에 온 뒤에도 창과 적은 것이 그대로다.
  await expect.poll(() => fake.reads.list).toBe(2)
  await page.waitForTimeout(300)
  await expect(asks.getByRole('definition').last()).toHaveText(headId('c6'))
  await expect(asks.getByRole('alert')).toHaveCount(0)
  await run(asks).click()
  await expect(secret(page)).toContainText('아이디example-head-c6')
  await closeSecret(page)
  expect(fake.issues().map(({ loginId }) => loginId)).toEqual(['example-coach', headId('c6')])
})

test('확인창을 연 적이 없어도, 고른 센터에 최고 관리자가 생긴 것을 알면 비우고 까닭을 칸에 알린다', async ({ page, server }) => {
  const fake = serveAccounts(server, TWO)
  await openAsAppAdmin(page, server, { path: '/platform/centers/c3' })
  // 다른 센터의 정지를 처리하는 중에 옮겨 온다. 정지가 끝나면 센터를 다시 읽는다.
  const { suspend, asksSuspend } = detailParts(page)
  await suspend.click()
  await drawn(asksSuspend)
  await asksSuspend.getByLabel('사유').fill('가상 점검')
  const held = server.hold('suspend')
  await asksSuspend.getByRole('button', { name: '센터 정지', exact: true }).click()
  await held.arrived
  await move(page, HEAD_NEW)
  await handStops(page)
  await leaveTo(page, newTitle(page), '처리 중인 일이 있어요')
  const { center, loginId, submit } = headParts(page)
  await center.selectOption('c6')
  await loginId.fill(headId('c6'))
  fake.issue('c6', 'example-someone')
  held.release()
  await expect(center).toHaveValue('')
  await expect(center).toHaveAccessibleDescription(new RegExp(`${HAS_HEAD}\\.`))
  await expect(loginId).toHaveValue(headId('c6'))
  await look(page, WIDTHS)
  await center.selectOption('c9')
  await expect(center).not.toHaveAccessibleDescription(new RegExp(HAS_HEAD))
  await isOpen(submit)
  expect(fake.issues()).toEqual([])
})

test('다른 센터에서 다시 들어오면 앞에 적은 것 없이 그 센터로 시작한다', async ({ page, server }) => {
  serveAccounts(server, TWO)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { center, loginId } = headParts(page)
  await expect(center).toHaveValue('c6')
  await loginId.fill(headId('c6'))
  await move(page, `${HEAD_NEW}?centerId=c9`)
  await leaveTo(page, newTitle(page), '입력한 내용이 사라져요')
  await expect(center).toHaveValue('c9')
  await expect(loginId).toHaveValue('')
})

test('AW-75 new-unknown: 아이디를 바꿔도 그 센터만 막고, 다른 센터에는 만들 수 있다', async ({ page, server }) => {
  const fake = serveAccounts(server, TWO)
  fake.answers.create = disconnect
  server.always('commandResult', UNKNOWN)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { form, center, loginId, submit, asks } = headParts(page)
  await makeHead(page)
  await expect(asks.getByRole('alert')).toHaveText(`생성됐는지 확인하지 못했어요다시 생성하지 마세요. ${HOLD_OFF}`)
  expect(server.bodies('commandResult')[0]).toEqual({
    operation: 'issue_head',
    centerId: 'c6',
    input: { loginId: 'example-head-c6' },
    requestId: R,
  })
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await run(asks, '돌아가기').click()
  await expect(alert(page, LOST)).toHaveText(`${LOST}${HOLD_OFF}목록에서 확인`)
  await isBlocked(submit)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await loginId.fill('example-new-id')
  await isBlocked(submit)
  await loginId.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  fake.answers.create = fake.usual.create
  await center.selectOption('c9')
  await expect(alert(page, LOST)).toHaveCount(0)
  await isOpen(submit)
  // 되돌아오면 다시 막힌다. 나갔다 와도 같다.
  await center.selectOption('c6')
  await isBlocked(submit)
  await form.getByRole('link', { name: '취소' }).click()
  await leaveTo(page, page.getByRole('heading', { name: C6.name, level: 2 }), '입력한 내용이 사라져요')
  await move(page, FROM_C6)
  await expect(alert(page, LOST)).toBeVisible()
  await isBlocked(submit)
  await makeHead(page, 'c9')
  await expect(secret(page)).toBeVisible()
  await closeSecret(page)
  expect(fake.issues()).toHaveLength(2)
})

test('서버가 만들었지만 결과를 모르는 센터는 고른 채로 남아 까닭을 보이고, 끝난 것을 알면 비우고 초기화하라고 알린다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  fake.answers.create = async (route) => {
    fake.issue('c6', headId('c6'))
    await disconnect(route)
  }
  server.always('commandResult', unavailable)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { center, submit, asks } = headParts(page)
  await askHead(page, 'c6', headId('c6'))
  await holdClock(page)
  await run(asks).click()
  await passUntil(page, () => server.bodies('commandResult'), 6)
  await page.clock.resume()
  await run(asks, '돌아가기').click()
  // 다시 읽은 센터에는 최고 관리자가 있지만, 없는 센터가 없다고 하지 않는다.
  await expect.poll(() => fake.reads.list).toBeGreaterThan(1)
  await expect(center).toHaveValue('c6')
  await expect(alert(page, LOST)).toBeVisible()
  await isBlocked(submit)

  server.always('commandResult', doneOf('c6'))
  await page.evaluate(() => dispatchEvent(new Event('online')))
  await expect(toast(page, 'example-head-c6 · 최고 관리자 계정을 만들었어요')).toBeVisible()
  await expect(unseen(page)).toHaveText(
    '임시 비밀번호를 보여 드리지 못했어요“example-head-c6” 계정은 만들었어요. 임시 비밀번호는 다시 볼 수 없으니, 방금 만든 계정이 맞는지 확인한 뒤 비밀번호를 초기화해서 전달해 주세요.확인했어요',
  )
  await expect(page.getByText('최고 관리자가 없는 센터가 없어요')).toBeVisible()
  expect(fake.issues()).toHaveLength(1)
})

test('응답이 끊겨 서버에 물어 안 성공이면 그 계정을 열고, 비밀번호 없이 초기화해서 전달하라고 알린다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  fake.answers.create = async (route) => {
    fake.issue('c6', headId('c6'))
    await disconnect(route)
  }
  server.always('commandResult', doneOf('c6'))
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  await makeHead(page)
  await expect(page).toHaveURL(headPath('c6'))
  await expect(toast(page, '최고 관리자 계정을 만들었어요')).toBeVisible()
  await expect(unseen(page)).toContainText('“example-head-c6” 계정은 만들었어요.')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await isOpen(accountParts(page).reset)
  await look(page, WIDTHS)
})

test('AW-75 new-none, new-error: 모두 발급됐거나 센터를 읽지 못하면 칸 대신 까닭을 보인다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  server.next('platformCenters', unavailable)
  const held = server.hold('platformCenters')
  await openAsAppAdmin(page, server, { path: HEAD_NEW })
  const { form } = headParts(page)
  const main = page.getByRole('main')
  await expect(main.getByRole('status')).toHaveText('센터를 불러오고 있어요')
  await expectOnPlate(page, '센터를 불러오고 있어요')
  await look(page, WIDTHS)
  held.release()
  await expect(main.getByRole('alert')).toHaveText('센터를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expect(form).toHaveCount(0)
  await expectOnPlate(page, '센터를 불러오지 못했어요')
  await look(page, WIDTHS)
  fake.issue('c6', 'example-someone')
  await button(page, '다시 시도').click()
  await expect(main).toContainText(
    '최고 관리자가 없는 센터가 없어요센터마다 최고 관리자는 한 명이에요. 비밀번호를 잊었다면 계정 상세에서 초기화해 주세요.계정 목록으로',
  )
  await expect(newTitle(page)).toBeFocused()
  await expect(form).toHaveCount(0)
  await expectOnPlate(page, '최고 관리자가 없는 센터가 없어요')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await main.getByRole('link', { name: '계정 목록으로' }).click()
  await expect(listTitle(page)).toBeVisible()
})

test('주소의 센터에 이미 최고 관리자가 있거나 없는 센터면, 고르지 않은 채 까닭을 알린다', async ({ page, server }) => {
  serveAccounts(server)
  await openAsAppAdmin(page, server, { path: `${HEAD_NEW}?centerId=c1` })
  const { center } = headParts(page)
  const note = page.getByRole('status').filter({ hasText: '다른 센터를 골라 주세요.' })
  await expect(note).toHaveText(`${HAS_HEAD}가상 강변 필라테스 (가상시 강변구 예시로 1). 다른 센터를 골라 주세요.`)
  await expect(center).toHaveValue('')
  await look(page, WIDTHS)
  await center.selectOption('c6')
  await expect(note).toHaveCount(0)
  await move(page, '/platform/centers')
  await leaveTo(page, page.getByRole('heading', { name: '센터 목록' }), '입력한 내용이 사라져요')
  await move(page, `${HEAD_NEW}?centerId=none`)
  await expect(note).toHaveText('이 센터를 볼 수 없어요다른 센터를 골라 주세요.')
  await expect(headParts(page).form.getByRole('link', { name: '취소' })).toHaveAttribute('href', ACCOUNTS_PATH)
})

test('앞서 읽은 센터가 옛것이면 새로 읽은 뒤에 칸을 연다', async ({ page, server }) => {
  const fake = serveAccounts(server, TWO)
  await openAsAppAdmin(page, server)
  await expect(page.getByRole('region', { name: '센터 목록' }).getByRole('listitem')).toHaveCount(9)
  fake.issue('c6', 'example-someone')
  const held = server.hold('platformCenters')
  await move(page, FROM_C6)
  await held.arrived
  await expect(page.getByRole('main')).toContainText('센터를 불러오고 있어요')
  held.release()
  await expect(headParts(page).center.getByRole('option')).toHaveCount(2)
  await expect(page.getByRole('status').filter({ hasText: HAS_HEAD })).toBeVisible()
})

test('일시 장애면 같은 요청으로 다시 시도하고, 서버가 값을 받지 않으면 입력을 남긴다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  fake.answers.create = unavailable
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { loginId, asks } = headParts(page)
  await askHead(page, 'c6', headId('c6'))
  await holdClock(page)
  await run(asks).click()
  await passUntil(page, fake.issues, 3)
  await page.clock.resume()
  await expect(asks.getByRole('alert')).toHaveText('잠시 문제가 생겼어요생성하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  fake.answers.create = reject(400, 'INVALID_INPUT')
  await run(asks, '다시 시도').click()
  await expect(asks.getByRole('alert')).toHaveText('생성하지 못했어요센터와 아이디를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.')
  expect(new Set(fake.issues().map(({ requestId }) => requestId)).size).toBe(1)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await run(asks, '돌아가기').click()
  await expect(loginId).toHaveValue(headId('c6'))
})

test('권한으로 거절되면 본인부터 다시 확인하고 센터 목록에서 알린다', async ({ page, server }) => {
  const fake = serveAccounts(server)
  fake.answers.create = reject(403, 'ACCESS_DENIED')
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  await makeHead(page)
  await expect(page).toHaveURL('/platform/centers')
  await expect(toast(page, '최고 관리자 계정을 만들지 않았어요. 계정 목록에서 다시 확인해 주세요.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('만드는 중에 떠났다가 돌아오면 막혀 있고, 끝나면 알린다', async ({ page, server }) => {
  serveAccounts(server)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const { submit } = headParts(page)
  const held = server.hold('head')
  await makeHead(page)
  await held.arrived
  await move(page, ACCOUNTS_PATH)
  await handStops(page)
  await leaveTo(page, listTitle(page), '처리 중인 일이 있어요')
  await move(page, FROM_C6)
  await expect(submit).toHaveText('생성하는 중')
  held.release()
  await expect(unseen(page)).toContainText('“example-head-c6” 계정은 만들었어요.')
  await expect(page.getByText('최고 관리자가 없는 센터가 없어요')).toBeVisible()
  await expect(page.getByText(passwordOf(1))).toHaveCount(0)
})

test('만드는 중에 떠나 센터 상세를 보고 있으면, 끝난 때 발급 표시와 최고 관리자를 새로 읽는다', async ({ page, server }) => {
  serveAccounts(server)
  await openAsAppAdmin(page, server, { path: FROM_C6 })
  const held = server.hold('head')
  await makeHead(page)
  await held.arrived
  await move(page, '/platform/centers/c6')
  await handStops(page)
  await leaveTo(page, page.getByRole('heading', { name: C6.name, level: 2 }), '처리 중인 일이 있어요')
  const detail = page.getByRole('region', { name: '센터 상세' })
  const row = page.getByRole('region', { name: '센터 목록' }).getByRole('listitem').filter({ hasText: C6.name })
  await expect(detail.locator('header')).toContainText('최고 관리자 미발급')
  await expect(detail.getByRole('link', { name: '최고 관리자 계정 생성' })).toBeVisible()
  await expect(row).toContainText('최고 관리자 미발급')
  held.release()
  await expect(detail.locator('header')).toContainText('최고 관리자 발급됨')
  await expect(detail.getByRole('link', { name: headId('c6') })).toBeVisible()
  await expect(row).toContainText('최고 관리자 발급됨')
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: 결과를 모르는 채 창을 닫아도 막힌 이유가 어디서나 보인다`, async ({ page, server }) => {
    const fake = serveAccounts(server)
    fake.answers.create = disconnect
    server.always('commandResult', UNKNOWN)
    await page.setViewportSize({ width, height })
    await openAsAppAdmin(page, server, { path: FROM_C6 })
    const { submit, asks } = headParts(page)
    await makeHead(page)
    await run(asks, '돌아가기').click()
    await expect(asks).toHaveCount(0)
    await expectReasonStays(page, LOST, submit)
  })
}
