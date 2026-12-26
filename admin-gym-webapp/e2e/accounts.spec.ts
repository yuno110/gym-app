import type { Locator, Page } from '@playwright/test'
import type { CommandResultSuccess, StaffCentersSuccess } from '../../contracts/generated/admin/types.gen.js'
import {
  accountParts,
  accountRows,
  ACCOUNTS_PATH,
  accountTitle,
  askHead,
  HEAD_NEW,
  headId,
  headPath,
  listTitle,
  resetHead,
  serveAccounts,
} from './fake/accounts'
import { APP_ADMIN, disconnect, HEAD, reject, succeed, type FakeAuth } from './fake/auth'
import { MOCKUP_CENTERS } from './fake/centers'
import { holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, menus, move, watchFor } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops, pressSettles } from './fake/press'
import { unseen } from './fake/secret'
import { openAsAppAdmin } from './fake/session'
import { closeSecret, passwordOf, secret } from './fake/staff'
import { ALL_WIDTHS, expect, expectDetailState, look, test } from './fake/test'

// AW-74 관리자 계정 목록, AW-76 계정 상세와 초기화(작업 7-3). 임시 비밀번호가 남지 않는 것은 head-password.spec.ts에서 본다.

const WIDTHS = [...ALL_WIDTHS, 1023]
const [C1, C3, C6] = [MOCKUP_CENTERS[0]!, MOCKUP_CENTERS[2]!, MOCKUP_CENTERS[5]!]
const R = expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string
const FORGOT = '최고 관리자가 비밀번호를 잊었을 때 임시 비밀번호를 새로 만들어요.'
const RESET_LOST =
  '초기화됐는지 확인하지 못했어요. 다시 초기화하지 마세요. 전에 만든 임시 비밀번호도 전달하지 말고, 최고 관리자가 지금 비밀번호로 로그인되는지 확인해 주세요. 로그인되는데도 초기화해야 하면 브라우저를 새로고침한 뒤 다시 해 주세요.'
const RESET_OVER = '앞서 보낸 초기화가 됐을 수 있어요. 최고 관리자가 지금 비밀번호로 로그인하지 못할 때만 다시 초기화해 주세요.'
const ISSUE_LOST =
  '이 센터의 최고 관리자 계정이 생성됐는지 확인하지 못했어요. 결과가 확인될 때까지 비밀번호를 초기화하거나 전달하지 마세요. 계속 확인되지 않으면 운영 기록을 확인해 주세요.'
const NO_NAME = '센터 이름을 확인하지 못했어요'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const doneOf = (centerId: string) =>
  succeed<CommandResultSuccess>({ state: 'DONE', result: { accountId: `account-head-${centerId}` } })

const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text })
const run = (dialog: Locator, name = '초기화') => dialog.getByRole('button', { name, exact: true })
const isBlocked = (it: Locator) => expect(it).toHaveAttribute('aria-disabled', 'true')
const isOpen = (it: Locator) => expect(it).not.toHaveAttribute('aria-disabled')
const search = (page: Page) => page.getByRole('searchbox', { name: '아이디로 찾기' })
const open = (page: Page, server: FakeAuth, path: string) => openAsAppAdmin(page, server, { path })

test.describe('목록', () => {
  test('AW-74 list: 메뉴에서 열면 최고 관리자에게만 센터 이름이 있고, 고르기 전에는 옆이 비어 있다', async ({ page, server }) => {
    serveAccounts(server)
    await openAsAppAdmin(page, server)
    await menus(page).rail.getByRole('link', { name: '계정 관리' }).click()
    await expect(page).toHaveURL(ACCOUNTS_PATH)
    await expect(listTitle(page)).toBeFocused()
    await expect(accountRows(page)).toHaveCount(9)
    await expect(accountRows(page)).toHaveText([
      'example-admin앱 관리자',
      'example-admin-2앱 관리자',
      ...MOCKUP_CENTERS.filter(({ headIssued }) => headIssued).map(({ centerId, name }) => `${headId(centerId)}${name}최고 관리자`),
    ])
    await expect(page.getByRole('region', { name: '관리자 계정 목록' })).toContainText('9개')
    await expect(accountParts(page).detail).toHaveText('계정을 골라 주세요목록에서 고르면 여기에 상세가 보여요.')
    await look(page, WIDTHS)
  })

  test('고른 줄의 초록 표시는 1024px부터 희게 바뀌어 줄의 바탕에 묻히지 않는다', async ({ page, server }) => {
    serveAccounts(server)
    await open(page, server, headPath('c1'))
    const row = accountRows(page).filter({ has: page.locator('[aria-current=true]') })
    const other = accountRows(page).filter({ hasText: headId('c3') })
    const [white, green] = ['rgb(255, 255, 255)', 'rgb(221, 242, 236)']
    for (const [width, back, chip] of [[1024, green, white], [1440, green, white]] as const) {
      await page.setViewportSize({ width, height: 900 })
      await expect(row).toHaveCSS('background-color', back)
      await expect(row.locator('[data-chip=accent]')).toHaveCSS('background-color', chip)
      await expect(other.locator('[data-chip=accent]')).toHaveCSS('background-color', green)
    }
  })

  test('AW-74 list-search: 아이디로만 찾고, 없으면 검색어를 지우게 한다', async ({ page, server }) => {
    serveAccounts(server)
    await open(page, server, ACCOUNTS_PATH)
    await search(page).fill('  HEAD-C3 ')
    await expect(accountRows(page)).toHaveText([`example-head-c3${C3.name}최고 관리자`])
    // 보이지만 찾는 칸의 이름에 없는 센터 이름으로는 찾지 않는다.
    await search(page).fill('필라테스')
    await expect(accountRows(page)).toHaveCount(0)
    await expect(page.getByText('찾는 아이디가 없어요')).toBeVisible()
    await expect(page.getByText(/^\d개$/)).toHaveCount(0)
    await look(page, WIDTHS)
    await button(page, '검색어 지우기').click()
    await expect(accountRows(page)).toHaveCount(9)
    await expect(search(page)).toBeFocused()
  })

  test('AW-74 list-loading, list-error: 읽지 못하면 없다고 하지 않고, 다시 읽다 실패하면 앞의 목록이 남는다', async ({ page, server }) => {
    serveAccounts(server)
    server.next('accounts', unavailable)
    const held = server.hold('accounts')
    await open(page, server, ACCOUNTS_PATH)
    await expect(page.getByRole('status').filter({ hasText: '관리자 계정을 불러오고 있어요' })).toBeVisible()
    await look(page, WIDTHS)
    held.release()
    await expect(alert(page, '관리자 계정을 불러오지 못했어요')).toBeVisible()
    await expect(page.getByText('찾는 아이디가 없어요')).toHaveCount(0)
    await look(page, WIDTHS)
    await button(page, '다시 시도').click()
    await expect(accountRows(page)).toHaveCount(9)
    await expect(listTitle(page)).toBeFocused()

    server.next('accounts', unavailable)
    await button(page, '관리자 계정 목록 다시 읽기').click()
    await expect(alert(page, '새로 읽지 못했어요')).toBeVisible()
    await expect(accountRows(page)).toHaveCount(9)
    await look(page)
  })

  test('센터를 읽지 못했거나 맞는 센터가 없으면 이름을 확인하지 못했다고 하고, 그 계정의 초기화를 막는다', async ({ page, server }) => {
    serveAccounts(server)
    const everyCenter = succeed<StaffCentersSuccess>(MOCKUP_CENTERS)
    server.always('platformCenters', unavailable)
    await open(page, server, headPath('c1'))
    const { info, password, reset, reread } = accountParts(page)
    await expect(accountRows(page).filter({ hasText: NO_NAME })).toHaveCount(7)
    await expect(accountRows(page).filter({ hasText: '앱 관리자' }).first()).toHaveText('example-admin앱 관리자')
    await expect(info).toContainText(`센터${NO_NAME}`)
    await expect(info.getByRole('link')).toHaveCount(0)
    await isBlocked(reset)
    const why = '센터를 확인하지 못해 초기화할 수 없어요. 다시 읽어서 어느 센터의 계정인지 확인해 주세요.'
    await expect(password).toContainText(why)
    await expect(reset).toHaveAccessibleDescription(why)
    await look(page, WIDTHS)

    await page.setViewportSize({ width: 1440, height: 900 })
    server.always('platformCenters', succeed<StaffCentersSuccess>(MOCKUP_CENTERS.filter(({ centerId }) => centerId !== 'c1')))
    await reread.click()
    await expect(accountRows(page).filter({ hasText: NO_NAME })).toHaveText([`example-head-c1${NO_NAME}최고 관리자`])
    await isBlocked(reset)

    server.always('platformCenters', everyCenter)
    await reread.click()
    await expect(accountTitle(page, headId('c1'))).toBeFocused()
    await expect(info).toContainText(`센터${C1.name}${C1.address}`)
    await isOpen(reset)
    await expect(password).toContainText(FORGOT)
  })
})

test.describe('상세', () => {
  test('AW-76 detail: 목록에서 고르면 새로 읽어 열고, 센터 상세로 이어진다', async ({ page, server }) => {
    serveAccounts(server)
    await open(page, server, ACCOUNTS_PATH)
    await expect(accountRows(page)).toHaveCount(9)
    server.forget()
    await accountRows(page).filter({ hasText: headId('c3') }).getByRole('link').click()
    await expect(page).toHaveURL(headPath('c3'))
    await expect(accountTitle(page, headId('c3'))).toBeFocused()
    const { detail, info, password, reset } = accountParts(page)
    await expect(detail.locator('header')).toHaveText('example-head-c3최고 관리자')
    await expect(info).toHaveText(`계정 정보아이디example-head-c3역할최고 관리자센터${C3.name}${C3.address}`)
    await expect(password).toHaveText(`비밀번호${FORGOT}비밀번호 초기화`)
    await isOpen(reset)
    await expect(accountRows(page).filter({ hasText: headId('c3') }).getByRole('link')).toHaveAttribute('aria-current', 'true')
    // 계정마다 센터 목록을 다시 읽지 않는다.
    expect(server.calls()).toEqual(['account-head-c3'])
    await look(page, WIDTHS)

    await page.setViewportSize({ width: 1023, height: 800 })
    await expect(listTitle(page)).toBeHidden()
    await page.getByRole('link', { name: '계정 목록으로' }).click()
    await expect(page).toHaveURL(ACCOUNTS_PATH)
    await expect(listTitle(page)).toBeFocused()

    await move(page, headPath('c3'))
    await info.getByRole('link', { name: C3.name }).click()
    await expect(page).toHaveURL('/platform/centers/c3')
    // 센터 상세의 최고 관리자 줄도 이 화면으로 이어진다.
    await page.getByRole('link', { name: headId('c3') }).click()
    await expect(page).toHaveURL(headPath('c3'))
    await expect(accountTitle(page, headId('c3'))).toBeVisible()
  })

  test('AW-76 detail-app: 앱 관리자와 내 계정에는 초기화가 없고, 안내가 다르다', async ({ page, server }) => {
    serveAccounts(server)
    await open(page, server, `${ACCOUNTS_PATH}/account-admin-2`)
    const { info, password } = accountParts(page)
    await expect(info).toHaveText('계정 정보아이디example-admin-2역할앱 관리자')
    await expect(password).toHaveText('비밀번호앱 관리자의 비밀번호는 본인이 계정 메뉴에서 바꿔요. 잊었다면 서버에서 초기화해야 해요.')
    await expect(password.getByRole('button')).toHaveCount(0)
    await look(page, WIDTHS)
    await move(page, `${ACCOUNTS_PATH}/${APP_ADMIN.accountId}`)
    await expect(password).toHaveText('비밀번호내 비밀번호는 오른쪽 위 계정 메뉴에서 바꿔 주세요.')
    await expect(password.getByRole('button')).toHaveCount(0)
  })

  test('AW-76 detail-loading, detail-error: 읽지 못하면 다시 시도하고, 다시 읽다 실패하면 내용은 두고 초기화를 막는다', async ({ page, server }) => {
    serveAccounts(server)
    server.next('account-head-c3', unavailable)
    const held = server.hold('account-head-c3')
    await open(page, server, headPath('c3'))
    const { detail, info, reset, reread } = accountParts(page)
    await expect(detail.getByRole('status')).toHaveText('계정 정보를 불러오고 있어요')
    await expectDetailState(page, '계정 정보를 불러오고 있어요')
    await look(page, WIDTHS)
    held.release()
    await expect(detail.getByRole('alert')).toHaveText('계정 정보를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await expectDetailState(page, '계정 정보를 불러오지 못했어요')
    await look(page, WIDTHS)
    await button(page, '다시 시도').click()
    await expect(info).toContainText(headId('c3'))
    await expect(accountTitle(page, headId('c3'))).toBeFocused()

    server.next('account-head-c3', unavailable)
    const again = server.hold('account-head-c3')
    await reread.click()
    await again.arrived
    // 읽는 동안에는 누르지 못한다.
    await expect(detail.locator('div[inert]')).toHaveCount(1)
    again.release()
    await expect(detail.getByRole('alert')).toContainText('새로 읽지 못했어요')
    await expect(info).toContainText(headId('c3'))
    await isBlocked(reset)
    await expect(reset).toHaveAccessibleDescription(/새로 읽지 못했어요/)
    await reset.click({ force: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('AW-76 detail-missing: 없는 계정과 코치의 주소는 볼 수 없다고 하고 목록으로 보낸다', async ({ page, server }) => {
    serveAccounts(server)
    server.always('account-coach', reject(400, 'INVALID_INPUT'))
    await open(page, server, `${ACCOUNTS_PATH}/account-coach`)
    const { detail } = accountParts(page)
    await expect(detail).toHaveText('계정 상세이 계정을 볼 수 없어요계정 목록에서 다시 확인해 주세요.계정 목록으로')
    await expect(accountRows(page)).toHaveCount(9)
    await expectDetailState(page, '이 계정을 볼 수 없어요')
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await detail.getByRole('link', { name: '계정 목록으로' }).click()
    await expect(page).toHaveURL(ACCOUNTS_PATH)
  })

  test('본인을 확인하지 못하면 계정 화면을 열지 않아 초기화할 수 없다', async ({ page, server }) => {
    serveAccounts(server)
    server.next('me', unavailable)
    server.signIn(APP_ADMIN)
    await page.goto(headPath('c3'))
    await expect(page.getByText('로그인한 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.')).toBeVisible()
    await expect(button(page, '비밀번호 초기화')).toHaveCount(0)
    expect(server.calls()).toEqual(['refresh', 'me'])
    await button(page, '다시 시도').click()
    await isOpen(accountParts(page).reset)
  })

  test('최고 관리자와 코치는 주소로 들어와도 계정을 조회하지 않는다', async ({ page, server }) => {
    serveAccounts(server)
    server.signIn(HEAD)
    for (const path of [ACCOUNTS_PATH, headPath('c1'), HEAD_NEW]) {
      await page.goto(path)
      await expect(page.getByRole('main')).toContainText('볼 수 없는 화면이에요')
    }
    expect(server.calls()).not.toContain('accounts')
    expect(server.calls()).not.toContain('account-head-c1')
  })
})

test.describe('초기화', () => {
  test('AW-76 reset, reset-reason, reset-done: 무엇이 달라지는지 확인받고, 사유와 읽은 버전을 한 번 보낸 뒤 임시 비밀번호를 보인다', async ({
    page,
    server,
  }) => {
    const fake = serveAccounts(server)
    fake.renew('account-head-c3')
    await open(page, server, headPath('c3'))
    const { reset, resetting } = accountParts(page)
    await reset.click()
    await drawn(resetting)
    await expect(resetting.getByRole('definition')).toHaveText([`${C3.name}${C3.address}`, 'example-head-c3'])
    await expect(resetting.getByRole('listitem')).toHaveText([
      '지금 비밀번호와 전에 만든 임시 비밀번호는 바로 못 쓰게 돼요.',
      '로그인한 모든 기기에서 로그아웃돼요.',
      '임시 비밀번호는 바로 다음 창에서 한 번만 보여요. 본인이 맞는지 확인한 뒤 직접 전달해 주세요.',
      '최고 관리자는 로그인할 때 새 비밀번호를 정해야 해요.',
    ])
    await look(page, WIDTHS)
    for (const empty of ['', '  \n ']) {
      await resetting.getByLabel('사유').fill(empty)
      await run(resetting).click()
      await expect(resetting.getByText('사유를 적어 주세요.')).toBeVisible()
      await expect(resetting.getByLabel('사유')).toBeFocused()
    }
    await look(page, WIDTHS)
    expect(fake.resets()).toEqual([])

    // 닫으면 보내지 않는다.
    await page.keyboard.press('Escape')
    await expect(resetting).toHaveCount(0)
    await expect(reset).toBeFocused()
    await reset.click()
    await expect(resetting.getByLabel('사유')).toHaveValue('')

    await resetting.getByLabel('사유').fill('  비밀번호를 잊었어요 ')
    const held = server.hold('reset')
    await run(resetting).dblclick()
    await held.arrived
    await expect(run(resetting, '초기화하는 중')).toBeVisible()
    await look(page)
    held.release()
    await expect(secret(page)).toContainText(passwordOf(1))
    await expect(secret(page)).toContainText('아이디example-head-c3')
    expect(fake.resets()).toEqual([{ expectedVersion: 2, reason: '비밀번호를 잊었어요', requestId: R }])
    await look(page, WIDTHS)
    await closeSecret(page)
    await expect(accountTitle(page, headId('c3'))).toBeFocused()
    await expect(unseen(page)).toHaveCount(0)

    // 새 버전으로 바로 다시 초기화할 수 있다.
    await isOpen(reset)
    await pressSettles(page)
    await resetHead(page)
    await expect(secret(page)).toContainText(passwordOf(2))
    expect(fake.resets().at(-1)).toMatchObject({ expectedVersion: 3 })
    await closeSecret(page)
  })

  test('AW-76 reset-changed: 그사이 계정이 바뀌었으면 초기화하지 않고, 돌아가면 새로 읽은 값이다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    await open(page, server, headPath('c3'))
    const { reset, resetting } = accountParts(page)
    await isOpen(reset)
    fake.renew('account-head-c3')
    await resetHead(page)
    await expect(resetting.getByRole('alert')).toHaveText('그사이 계정이 바뀌었어요초기화하지 않았어요. 돌아가면 계정 정보를 다시 읽어요.')
    await expect(run(resetting)).toHaveCount(0)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await run(resetting, '돌아가기').click()
    await expect(accountTitle(page, headId('c3'))).toBeFocused()
    await expect(accountParts(page).password).toContainText(FORGOT)
    await pressSettles(page)
    await resetHead(page)
    await expect(secret(page)).toBeVisible()
    expect(fake.resets().map(({ expectedVersion }) => expectedVersion)).toEqual([1, 2])
    await closeSecret(page)
  })

  test('AW-76 reset-unknown: 그 계정만 막고, 다시 읽어 버전이 오른 것을 알면 까닭을 말하고 다시 연다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    fake.answers.reset = disconnect
    server.always('commandResult', UNKNOWN)
    await open(page, server, headPath('c3'))
    const { password, reset, resetting, reread } = accountParts(page)
    await resetHead(page)
    await expect(resetting.getByRole('alert')).toHaveText(
      '초기화됐는지 확인하지 못했어요다시 초기화하지 마세요. 최고 관리자가 지금 비밀번호로 로그인되는지 확인해 주세요. 계속 확인되지 않으면 운영 기록을 확인해 주세요.',
    )
    expect(server.bodies('commandResult')[0]).toEqual({
      operation: 'reset_head',
      centerId: null,
      input: { accountId: 'account-head-c3', expectedVersion: 1, reason: '비밀번호를 잊었어요' },
      requestId: R,
    })
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await run(resetting, '돌아가기').click()
    await expect(password).toContainText(RESET_LOST)
    await isBlocked(reset)
    await expect(reset).toHaveAccessibleDescription(RESET_LOST)
    await look(page, WIDTHS)
    // 버전이 그대로면 아직 처리될 수 있다. 다른 계정에 다녀와도 막혀 있다.
    await reread.click()
    await expect(password).toContainText(RESET_LOST)
    await move(page, headPath('c1'))
    await expect(password).toContainText(FORGOT)
    await isOpen(reset)
    await move(page, headPath('c3'))
    await expect(password).toContainText(RESET_LOST)

    fake.renew('account-head-c3')
    await reread.click()
    await expect(password).toContainText(RESET_OVER)
    await isOpen(reset)
    await look(page, WIDTHS)
    fake.answers.reset = fake.usual.reset
    await pressSettles(page)
    await resetHead(page)
    await expect(secret(page)).toContainText(passwordOf(1))
    await closeSecret(page)
    await expect(password).toContainText(FORGOT)
  })

  test('새 임시 비밀번호를 보인 뒤에는 앞의 초기화가 끝난 것을 물어도 다시 초기화하라고 하지 않는다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    // 서버는 처리했지만 응답이 오지 않았고, 물어도 답이 없다.
    fake.answers.reset = async (route) => {
      fake.renew('account-head-c3')
      await disconnect(route)
    }
    server.always('commandResult', unavailable)
    await open(page, server, headPath('c3'))
    const { password, reset, resetting } = accountParts(page)
    await reset.click()
    await drawn(resetting)
    await resetting.getByLabel('사유').fill('비밀번호를 잊었어요')
    await holdClock(page)
    await run(resetting).click()
    await passUntil(page, () => server.bodies('commandResult'), 6)
    await page.clock.resume()
    await run(resetting, '돌아가기').click()
    await expect(password).toContainText(RESET_OVER)
    fake.answers.reset = fake.usual.reset
    await pressSettles(page)
    await resetHead(page)
    await expect(secret(page)).toContainText(passwordOf(1))
    await closeSecret(page)

    server.always('commandResult', doneOf('c3'))
    const asked = server.bodies('commandResult').length
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await move(page, ACCOUNTS_PATH)
    await expect(accountRows(page)).toHaveCount(9)
    await page.waitForTimeout(300)
    await expect(unseen(page)).toHaveCount(0)
    expect(server.bodies('commandResult')).toHaveLength(asked)
  })

  test('응답이 끊겨 서버에 물어 안 초기화와, 하는 중에 떠난 초기화는 비밀번호 없이 한 번 더 초기화하라고 알린다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    fake.answers.reset = async (route) => {
      fake.renew('account-head-c3')
      await disconnect(route)
    }
    server.always('commandResult', doneOf('c3'))
    const text = `임시 비밀번호를 보여 드리지 못했어요“example-head-c3” 비밀번호는 초기화했어요. 임시 비밀번호는 다시 볼 수 없으니, 한 번 더 초기화해서 전달해 주세요.확인했어요`
    await open(page, server, headPath('c3'))
    const { reset } = accountParts(page)
    await resetHead(page)
    await expect(toast(page, '비밀번호를 초기화했어요')).toBeVisible()
    await expect(unseen(page)).toHaveText(text)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 360, height: 760 })
    await unseen(page).getByRole('button', { name: '확인했어요' }).click()
    await expect(unseen(page)).toHaveCount(0)
    await expect(accountTitle(page, headId('c3'))).toBeFocused()

    fake.answers.reset = fake.usual.reset
    const shown = await watchFor(page, passwordOf(1))
    const held = server.hold('reset')
    await pressSettles(page)
    await resetHead(page)
    await held.arrived
    await move(page, '/platform/centers')
    await handStops(page)
    await leaveTo(page, page.getByRole('heading', { name: '센터 목록' }), '처리 중인 일이 있어요')
    held.release()
    await move(page, headPath('c3'))
    await expect(unseen(page)).toHaveText(text)
    await isOpen(reset)
    await pressSettles(page)
    await resetHead(page)
    await expect(secret(page)).toContainText(passwordOf(2))
    await closeSecret(page)
    await expect(unseen(page)).toHaveCount(0)
    expect(await shown()).toBe(0)
  })

  test('확인창을 연 채 다른 계정으로 옮기면 창과 적던 사유가 이어지지 않는다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    // 앞서 읽은 계정이라야 읽는 중을 거치지 않고 바로 바뀐다.
    await open(page, server, headPath('c1'))
    const { info, reset, resetting } = accountParts(page)
    await expect(info).toContainText(C1.name)
    await move(page, headPath('c3'))
    await expect(info).toContainText(C3.name)
    await reset.click()
    await drawn(resetting)
    await resetting.getByLabel('사유').fill('비밀번호를 잊었어요')
    await move(page, headPath('c1'))
    await expect(accountTitle(page, headId('c1'))).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await reset.click()
    await drawn(resetting)
    await expect(resetting.getByRole('definition').last()).toHaveText(headId('c1'))
    await expect(resetting.getByLabel('사유')).toHaveValue('')
    expect(fake.resets()).toEqual([])
  })

  test('일시 장애면 같은 요청으로 다시 시도하고, 서버가 받지 않으면 계정 정보를 다시 읽는다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    fake.answers.reset = unavailable
    await open(page, server, headPath('c3'))
    const { reset, resetting } = accountParts(page)
    await reset.click()
    await drawn(resetting)
    await resetting.getByLabel('사유').fill('비밀번호를 잊었어요')
    await holdClock(page)
    await run(resetting).click()
    await passUntil(page, fake.resets, 3)
    await page.clock.resume()
    await expect(resetting.getByRole('alert')).toHaveText('잠시 문제가 생겼어요초기화하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await expect(resetting.getByLabel('사유')).toHaveValue('비밀번호를 잊었어요')
    fake.answers.reset = reject(400, 'INVALID_INPUT')
    await run(resetting, '다시 시도').click()
    await expect(resetting.getByRole('alert')).toHaveText(
      '계정 정보를 다시 확인해 주세요초기화하지 않았어요. 돌아가면 계정 정보를 다시 읽어요.',
    )
    expect(new Set(fake.resets().map(({ requestId }) => requestId)).size).toBe(1)
    await look(page, WIDTHS)
  })

  test('권한으로 거절되면 본인부터 다시 확인하고 센터 목록에서 알린다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    fake.answers.reset = reject(403, 'ACCESS_DENIED')
    await open(page, server, headPath('c3'))
    await resetHead(page)
    await expect(page).toHaveURL('/platform/centers')
    await expect(toast(page, '비밀번호를 초기화하지 않았어요. 계정 목록에서 다시 확인해 주세요.')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})

test.describe('생성의 결과를 모르는 동안', () => {
  test('AW-76 detail-issue-unknown: 목록에 보여도 그 센터의 초기화를 막고, 끝난 것을 알면 풀고 초기화해서 전달하라고 한다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    fake.answers.create = async (route) => {
      fake.issue('c6', headId('c6'))
      await disconnect(route)
    }
    server.always('commandResult', unavailable)
    await open(page, server, HEAD_NEW)
    const asks = await askHead(page, 'c6', headId('c6'))
    await holdClock(page)
    await run(asks, '생성').click()
    await passUntil(page, () => server.bodies('commandResult'), 6)
    await page.clock.resume()
    await run(asks, '돌아가기').click()
    await page.getByRole('link', { name: '목록에서 확인' }).click()
    await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
    await accountRows(page).filter({ hasText: headId('c6') }).getByRole('link').click()
    const { password, reset, info } = accountParts(page)
    await expect(info).toContainText(`센터${C6.name}`)
    await expect(password).toContainText(ISSUE_LOST)
    await isBlocked(reset)
    await expect(reset).toHaveAccessibleDescription(ISSUE_LOST)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await reset.click({ force: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // 다른 센터의 최고 관리자는 초기화할 수 있다.
    await move(page, headPath('c1'))
    await isOpen(reset)

    await move(page, headPath('c6'))
    await expect(password).toContainText(ISSUE_LOST)
    server.always('commandResult', doneOf('c6'))
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await expect(toast(page, 'example-head-c6 · 최고 관리자 계정을 만들었어요')).toBeVisible()
    await expect(unseen(page)).toContainText('“example-head-c6” 계정은 만들었어요. 임시 비밀번호는 다시 볼 수 없으니')
    await isOpen(reset)
    await expect(password).toContainText(FORGOT)
  })

  test('생성하는 중에 떠나 그 계정을 열면 초기화를 막고, 끝나면 푼다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    // 서버는 만들었고 답이 오는 중이다.
    let answer = () => {}
    const waits = new Promise<void>((resolve) => (answer = resolve))
    fake.answers.create = async (route) => {
      fake.answers.create = async (route) => route.abort()
      fake.issue('c6', headId('c6'))
      await waits
      await succeed({ accountId: 'account-head-c6', temporaryPassword: passwordOf(1), temporaryUntil: '2027-01-13T10:05:00Z' })(route)
    }
    await open(page, server, HEAD_NEW)
    const asks = await askHead(page, 'c6', headId('c6'))
    await run(asks, '생성').click()
    await expect(run(asks, '생성하는 중')).toBeVisible()
    await move(page, headPath('c6'))
    await handStops(page)
    await leaveTo(page, accountTitle(page, headId('c6')), '처리 중인 일이 있어요')
    const { password, reset } = accountParts(page)
    await expect(password).toContainText('이 센터의 최고 관리자 계정을 생성하는 중이에요.')
    await isBlocked(reset)
    answer()
    await isOpen(reset)
    await expect(unseen(page)).toBeVisible()
    await expect(page.getByText(passwordOf(1))).toHaveCount(0)
  })
})
