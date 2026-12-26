import type { Locator, Page } from '@playwright/test'
import type { CenterRefSuccess, CommandResultSuccess, StaffAccountsSuccess } from '../../contracts/generated/admin/types.gen.js'
import { disconnect, HEAD, reject, succeed } from './fake/auth'
import { detailOf, detailParts, headOf, serveCenters } from './fake/center-detail'
import { MOCKUP_CENTERS } from './fake/centers'
import { holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdmin } from './fake/session'
import { expect, expectDetailState, look, test } from './fake/test'

const WIDTHS = [360, 768, 1440]
const [, BODY, , , SUSPENDED, UNISSUED] = MOCKUP_CENTERS as [
  unknown,
  (typeof MOCKUP_CENTERS)[number],
  unknown,
  unknown,
  (typeof MOCKUP_CENTERS)[number],
  (typeof MOCKUP_CENTERS)[number],
]
const pathOf = ({ centerId }: { centerId: string }) => `/platform/centers/${centerId}`
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const STALE = '새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도'
const LOST = '정지됐는지 확인하지 못했어요. 다시 정지하지 마세요. 상태가 바뀌지 않았으면 브라우저를 새로고침한 뒤 다시 해 주세요.'
const RESUME_LOST =
  '복구됐는지 확인하지 못했어요. 다시 복구하지 마세요. 상태가 바뀌지 않았으면 브라우저를 새로고침한 뒤 다시 해 주세요.'
// 확정한 글(flows/temp-phrases.md)을 옮겨 적었다. 코드의 글과 견주면 글이 틀려도 모른다.
const LIMITS = [
  '직원은 조회만 할 수 있어요. 앱 관리자는 평소처럼 조회하고 변경할 수 있어요.',
  '회원은 내 기록 보기, 기존 예약·대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절된 신청 카드 지우기만 할 수 있어요.',
  '이미 잡힌 수업과 예약은 자동으로 취소되지 않아요.',
  '빈자리가 나도 대기자가 자동으로 확정되지 않고, 횟수 차감과 알림도 없어요. 대기 순서는 그대로예요.',
  '정지 중에도 취소 마감이 되면 남은 대기는 끝나고 대기 종료 알림이 가요.',
  '수업 시작 전 알림과 수강권 만료 알림은 그대로 가요.',
  '수강권 기간은 그대로 흘러요. 필요한 회원만 종료일을 늘려 주세요.',
]
const SEARCHED = '회원 앱 검색에는 계속 보이지만 새 등록 신청은 받지 않아요. 회원에게는 “지금은 새 등록을 받지 않아요”라고만 보여요.'
const NOT_SEARCHED = '최고 관리자 계정을 만들기 전이라 회원 앱에서 검색되지 않아요.'

const rows = (page: Page) => page.getByRole('region', { name: '센터 목록' }).getByRole('listitem')
const listTitle = (page: Page) => page.getByRole('heading', { name: '센터 목록', level: 1 })
const banner = (page: Page) => page.getByRole('banner')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const runIn = (dialog: Locator, name: string) => dialog.getByRole('button', { name, exact: true }).filter({ visible: true }).last()
const reason = (dialog: Locator) => dialog.getByLabel(/^사유/)

/** 확인창을 열어 사유를 적고 실행한다. */
async function go(opener: Locator, dialog: Locator, name: '센터 정지' | '센터 복구', why = '가상 점검') {
  await opener.click()
  await drawn(dialog)
  await reason(dialog).fill(why)
  await runIn(dialog, name).click()
}
const isBlocked = (it: Locator) => expect(it).toHaveAttribute('aria-disabled', 'true')
const isOpen = (it: Locator) => expect(it).not.toHaveAttribute('aria-disabled', 'true')

test('AW-72 detail: 목록에서 고르면 새로 읽은 기본 정보와 최고 관리자를 보인다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server)
  await rows(page).filter({ hasText: BODY.name }).getByRole('link').click()
  await expect(page).toHaveURL(pathOf(BODY))
  const { detail, title, panel, suspend, resume } = detailParts(page)
  await expect(title(BODY.name)).toBeFocused()
  await expect(detail.locator('header')).toHaveText(`${BODY.name}운영 중최고 관리자 발급됨센터 들어가기`)
  await expect(panel('기본 정보').getByRole('definition')).toHaveText([
    BODY.address,
    '010-0000-0002',
    '평일 07:00~22:00\n토요일 09:00~17:00\n일요일 쉼',
    '기구와 매트 수업을 함께 하는 가상 센터예요.',
  ])
  await expect(panel('기본 정보').getByRole('definition').nth(2).locator('span')).toHaveCSS('white-space', 'pre-wrap')
  await expect(panel('최고 관리자')).toHaveText('최고 관리자아이디example-head-c2')
  await expect(panel('최고 관리자').getByRole('link', { name: 'example-head-c2' })).toHaveAttribute(
    'href',
    '/platform/accounts/account-head-c2',
  )
  await expect(panel('정지 중에 할 수 있는 일')).toHaveCount(0)
  await expect(detail).toContainText('정지하면 직원은 조회만 할 수 있어요.')
  await isOpen(suspend)
  await expect(resume).toHaveCount(0)
  await expect(rows(page).filter({ hasText: BODY.name }).getByRole('link')).toHaveAttribute('aria-current', 'true')
  await look(page, WIDTHS)
  expect(server.calls()).toEqual(['refresh', 'me', 'platformCenters', 'c2', 'accounts'])

  // 1024px보다 좁으면 상세만 보이고, 뒤로 가면 목록의 자리로 돌아온다.
  await page.setViewportSize({ width: 1023, height: 800 })
  await expect(listTitle(page)).toBeHidden()
  await page.getByRole('link', { name: '센터 목록으로' }).click()
  await expect(page).toHaveURL('/platform/centers')
  await expect(listTitle(page)).toBeFocused()
})

test('AW-72 unissued, suspended: 발급 전과 정지의 안내가 다르고, 발급 전에는 그 센터의 계정 생성으로 보낸다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(UNISSUED) })
  const { detail, panel, suspend, resume } = detailParts(page)
  await expect(detail.locator('header')).toContainText('운영 중최고 관리자 미발급')
  await expect(panel('최고 관리자')).toHaveText(
    '최고 관리자최고 관리자 계정을 만들어야 회원 앱에서 검색되고 등록 신청을 받을 수 있어요.최고 관리자 계정 생성',
  )
  await expect(panel('최고 관리자').getByRole('link', { name: '최고 관리자 계정 생성' })).toHaveAttribute(
    'href',
    '/platform/accounts/new?centerId=c6',
  )
  // 버튼은 어느 폭에서나 글 옆이 아니라 아래에 있다.
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    const words = (await panel('최고 관리자').getByText('최고 관리자 계정을 만들어야').boundingBox())!
    const link = (await panel('최고 관리자').getByRole('link').boundingBox())!
    expect(link.y, `${width}px`).toBeGreaterThanOrEqual(words.y + words.height)
    expect(link.x, `${width}px`).toBe(words.x)
  }
  await look(page, WIDTHS)

  await move(page, pathOf(SUSPENDED))
  await expect(detail.locator('header')).toContainText('정지최고 관리자 발급됨')
  await expect(panel('정지 중에 할 수 있는 일').getByRole('listitem')).toHaveText([...LIMITS, SEARCHED])
  await expect(detail).toContainText('복구하면 정지로 막혔던 일을 다시 할 수 있어요.')
  await isOpen(resume)
  await expect(suspend).toHaveCount(0)
  await look(page, WIDTHS)
})

test('AW-72 detail-loading, detail-error: 읽지 못하면 다시 시도하고, 다시 읽다 실패하면 내용은 두고 들어가기와 정지를 막는다', async ({
  page,
  server,
}) => {
  serveCenters(server)
  server.next('c2', unavailable)
  const held = server.hold('c2')
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  await held.arrived
  const { detail, title, reread, enter, suspend } = detailParts(page)
  await expect(detail.getByRole('status')).toHaveText('센터 정보를 불러오고 있어요')
  await expectDetailState(page, '센터 정보를 불러오고 있어요')
  await look(page, WIDTHS)
  held.release()
  await expect(detail).toHaveText('센터 상세센터 정보를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expectDetailState(page, '센터 정보를 불러오지 못했어요')
  await look(page, WIDTHS)
  await button(page, '다시 시도').click()
  await expect(title(BODY.name)).toBeFocused()

  server.next('c2', disconnect)
  const again = server.hold('c2')
  await reread.click()
  await again.arrived
  await expect(detail.locator('[inert]')).toHaveCount(1)
  await isBlocked(enter)
  again.release()
  await expect(page.getByRole('alert')).toHaveText(STALE)
  await expect(title(BODY.name)).toBeVisible()
  for (const it of [enter, suspend]) {
    await isBlocked(it)
    await expect(it).toHaveAccessibleDescription(/새로 읽지 못했어요/)
    await it.click({ force: true })
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(pathOf(BODY))
  await look(page, WIDTHS)
  await button(page, '다시 시도').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await isOpen(enter)
  await isOpen(suspend)
})

test('없는 센터는 볼 수 없다고 하고 목록으로 보낸다', async ({ page, server }) => {
  serveCenters(server)
  server.always('c99', reject(400, 'INVALID_INPUT'))
  await openAsAppAdmin(page, server, { path: '/platform/centers/c99' })
  const { detail } = detailParts(page)
  await expect(detail).toHaveText('센터 상세이 센터를 볼 수 없어요센터 목록에서 다시 확인해 주세요.센터 목록으로')
  await expectDetailState(page, '이 센터를 볼 수 없어요')
  await look(page, WIDTHS)
  await detail.getByRole('link', { name: '센터 목록으로' }).click()
  await expect(page).toHaveURL('/platform/centers')
})

test('발급 여부와 계정 목록이 어긋나거나 계정을 읽지 못하면 그 줄만 다시 읽게 한다', async ({ page, server }) => {
  const fake = serveCenters(server)
  const accounts = fake.accounts
  fake.accounts = accounts.filter(({ centerId }) => centerId !== 'c2')
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { detail, title, panel, suspend, enter } = detailParts(page)
  const head = panel('최고 관리자')
  await expect(head).toHaveText(
    '최고 관리자최고 관리자 계정을 확인하지 못했어요발급 여부와 계정 목록이 서로 달라요. 다시 읽어서 확인해 주세요.다시 읽기',
  )
  // 어느 쪽이 맞는지 모르므로 발급됐다고도 하지 않는다. 나머지는 그대로 쓸 수 있다.
  await expect(detail.locator('header')).toHaveText(`${BODY.name}운영 중센터 들어가기`)
  await isOpen(suspend)
  await isOpen(enter)
  await look(page, WIDTHS)

  server.forget()
  fake.accounts = accounts
  await head.getByRole('button', { name: '다시 읽기' }).click()
  await expect(head).toHaveText('최고 관리자아이디example-head-c2')
  await expect(title(BODY.name)).toBeFocused()
  await expect(detail.locator('header')).toContainText('최고 관리자 발급됨')
  // 어긋나면 어느 쪽이 옛것인지 모르므로 둘 다 읽는다.
  expect(server.calls().sort()).toEqual(['accounts', 'c2'])

  // 계정 목록만 읽지 못했다. 앞서 읽은 아이디도 확인된 것으로 보이지 않는다.
  server.next('accounts', unavailable)
  await button(page, '센터 상세 다시 읽기').click()
  await expect(head).toHaveText('최고 관리자최고 관리자 계정을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 읽기')
  await expect(page.getByRole('alert')).toHaveCount(1)
  await isOpen(suspend)
  await look(page, WIDTHS)
  server.forget()
  const held = server.hold('accounts')
  await head.getByRole('button', { name: '다시 읽기' }).click()
  await held.arrived
  await expect(head).toHaveText('최고 관리자최고 관리자 계정을 불러오고 있어요')
  held.release()
  await expect(head).toHaveText('최고 관리자아이디example-head-c2')
  expect(server.calls()).toEqual(['accounts'])
})

test('미발급인데 계정이 있으면 발급하라고 하지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  fake.accounts = [...fake.accounts, headOf(UNISSUED)]
  await openAsAppAdmin(page, server, { path: pathOf(UNISSUED) })
  await expect(detailParts(page).panel('최고 관리자')).toContainText('최고 관리자 계정을 확인하지 못했어요')
  await expect(page.getByText('최고 관리자 미발급')).toHaveCount(1)
})

test('AW-72 suspend, suspend-reason, suspend-busy: 무엇이 달라지는지 확인받고, 사유와 방금 읽은 버전을 한 번만 보낸다', async ({
  page,
  server,
}) => {
  const fake = serveCenters(server)
  fake.change('c2', { statusVersion: 7 })
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { detail, title, suspend, resume, asksSuspend } = detailParts(page)
  await suspend.click()
  await drawn(asksSuspend)
  await expect(asksSuspend.getByRole('definition')).toHaveText([BODY.name, BODY.address, 'c2', '운영 중'])
  await expect(asksSuspend.getByRole('listitem')).toHaveText([...LIMITS, SEARCHED])
  await look(page, WIDTHS)

  // 비었거나 공백뿐인 사유는 보내지 않는다.
  await handStops(page)
  for (const blank of ['', ' \n　']) {
    await reason(asksSuspend).fill(blank)
    await runIn(asksSuspend, '센터 정지').click()
    await expect(asksSuspend).toContainText('사유를 적어 주세요.')
    await expect(reason(asksSuspend)).toBeFocused()
  }
  await look(page, WIDTHS)
  expect(server.bodies('suspend')).toEqual([])

  await reason(asksSuspend).fill('  가상 점검\n둘째 줄  ')
  const held = server.hold('suspend')
  const run = runIn(asksSuspend, '센터 정지')
  await run.dblclick()
  await held.arrived
  await expect(runIn(asksSuspend, '정지하는 중')).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')
  await expect(asksSuspend).toBeVisible()
  await look(page, WIDTHS)
  held.release()
  await expect(toast(page, '센터를 정지했어요')).toBeVisible()
  await expect(asksSuspend).toHaveCount(0)
  await expect(title(BODY.name)).toBeFocused()
  await expect(detail.locator('header')).toContainText('정지최고 관리자 발급됨')
  await isOpen(resume)
  // 옆의 목록도 함께 바뀐다.
  await expect(rows(page).filter({ hasText: BODY.name })).toContainText('정지')
  expect(server.bodies('suspend')).toEqual([
    { expectedStatusVersion: 7, reason: '가상 점검\n둘째 줄', requestId: expect.any(String) },
  ])
})

test('AW-72 suspend-unissued: 발급 전 센터에는 검색에 보인다고 하지 않는다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(UNISSUED) })
  const { suspend, asksSuspend } = detailParts(page)
  await suspend.click()
  await expect(asksSuspend.getByRole('listitem')).toHaveText([...LIMITS, NOT_SEARCHED])
  await expect(asksSuspend).not.toContainText('회원 앱 검색에는 계속 보이지만')
  await look(page, WIDTHS)
  await page.keyboard.press('Escape')
  await expect(suspend).toBeFocused()
  expect(server.calls()).not.toContain('suspend')
})

test('AW-72 resume: 복구하고 이어서 다시 정지할 수 있다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(SUSPENDED) })
  const { suspend, resume, asksSuspend, asksResume, panel } = detailParts(page)
  await resume.click()
  await drawn(asksResume)
  await expect(asksResume.getByRole('definition').last()).toHaveText('정지')
  await expect(asksResume.getByRole('listitem')).toHaveText([
    '정지로 막혔던 일을 다시 할 수 있어요.',
    '취소 마감 전인 수업만 대기자를 기존 순서대로 다시 확인해 확정해요.',
    '확정된 회원에게 알림이 가고, 횟수제는 횟수가 차감돼요. 예약할 수 없게 된 대기는 끝나고 대기 종료 알림이 가요.',
  ])
  await look(page, WIDTHS)
  await reason(asksResume).fill('점검 끝')
  await handStops(page)
  await runIn(asksResume, '센터 복구').click()
  await expect(toast(page, '센터를 복구했어요')).toBeVisible()
  await expect(panel('정지 중에 할 수 있는 일')).toHaveCount(0)
  await go(suspend, asksSuspend, '센터 정지')
  await expect(toast(page, '센터를 정지했어요')).toBeVisible()
  expect(server.bodies('resume')).toMatchObject([{ expectedStatusVersion: 1, reason: '점검 끝' }])
  expect(server.bodies('suspend')).toMatchObject([{ expectedStatusVersion: 2 }])
})

for (const [name, change, seen] of [
  ['이미 정지됨', { centerStatus: 'suspended', statusVersion: 2 }, 'resume'],
  ['정지했다 복구함', { centerStatus: 'active', statusVersion: 3 }, 'suspend'],
] as const) {
  test(`AW-72 suspend-changed: 다른 관리자가 먼저 바꿨으면(${name}) 정지하지 않고 지금 상태를 다시 읽는다`, async ({ page, server }) => {
    const fake = serveCenters(server)
    await openAsAppAdmin(page, server, { path: pathOf(BODY) })
    const parts = detailParts(page)
    const { title, suspend, asksSuspend } = parts
    await expect(suspend).toBeVisible()
    fake.change('c2', change)
    await go(suspend, asksSuspend, '센터 정지')
    await expect(asksSuspend.getByRole('alert')).toHaveText(
      '그사이 센터 상태가 바뀌었어요정지하지 않았어요. 돌아가서 지금 상태를 다시 확인해 주세요.',
    )
    await expect(runIn(asksSuspend, '센터 정지')).toHaveCount(0)
    await look(page, WIDTHS)
    await runIn(asksSuspend, '돌아가기').click()
    await expect(title(BODY.name)).toBeFocused()
    await isOpen(parts[seen])
    // 다시 확인받으면 새로 읽은 버전으로 보낸다.
    const [dialog, run] = seen === 'resume' ? ([parts.asksResume, '센터 복구'] as const) : ([asksSuspend, '센터 정지'] as const)
    await go(parts[seen], dialog, run)
    await expect(toast(page, seen === 'resume' ? '센터를 복구했어요' : '센터를 정지했어요')).toBeVisible()
    expect(server.bodies(seen).at(-1)).toMatchObject({ expectedStatusVersion: change.statusVersion })
  })
}

test('AW-72 suspend-unknown: 다시 보내지 않고 막아 두며, 다시 읽어 상태가 바뀐 것을 알면 그 상태에서 할 일을 연다', async ({
  page,
  server,
}) => {
  const fake = serveCenters(server)
  server.next('suspend', disconnect)
  server.always('commandResult', UNKNOWN)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { detail, title, reread, suspend, resume, asksSuspend, asksResume } = detailParts(page)
  await go(suspend, asksSuspend, '센터 정지')
  await expect(asksSuspend.getByRole('alert')).toHaveText(
    '정지됐는지 확인하지 못했어요다시 정지하지 마세요. 센터 상태를 확인해 보고, 계속 확인되지 않으면 운영 기록을 확인해 주세요.',
  )
  const { requestId, ...body } = server.bodies('suspend')[0] as { requestId: string }
  expect(server.bodies('commandResult')).toEqual([{ operation: 'suspend_center', centerId: 'c2', input: body, requestId }])
  await look(page, WIDTHS)
  await runIn(asksSuspend, '돌아가기').click()
  await expect(title(BODY.name)).toBeFocused()
  await expect(detail).toContainText(LOST)
  await isBlocked(suspend)
  await expect(suspend).toHaveAccessibleDescription(LOST)
  await suspend.click({ force: true })
  await expect(asksSuspend).toHaveCount(0)
  await look(page, WIDTHS)

  // 다시 읽어도 그대로면 아직 모른다. 다른 센터는 막지 않고, 다녀와도 막혀 있다.
  await page.setViewportSize({ width: 1440, height: 900 })
  await reread.click()
  await expect(detail.locator('[inert]')).toHaveCount(0)
  await isBlocked(suspend)
  await rows(page).filter({ hasText: UNISSUED.name }).getByRole('link').click()
  await expect(title(UNISSUED.name)).toBeVisible()
  await isOpen(suspend)
  await rows(page).filter({ hasText: BODY.name }).getByRole('link').click()
  await expect(title(BODY.name)).toBeVisible()
  await isBlocked(suspend)

  // 정지돼 있었다. 지금 상태에서 복구할 수 있고, 복구한 뒤에는 다시 정지할 수 있다.
  fake.flip('c2')
  await reread.click()
  await isOpen(resume)
  await expect(detail).not.toContainText(LOST)
  await go(resume, asksResume, '센터 복구')
  await expect(toast(page, '센터를 복구했어요')).toBeVisible()
  await isOpen(suspend)
  await go(suspend, asksSuspend, '센터 정지')
  await expect(toast(page, '센터를 정지했어요')).toBeVisible()
  expect(server.bodies('suspend')).toMatchObject([{ expectedStatusVersion: 1 }, { expectedStatusVersion: 3 }])
})

test('AW-72 resume-unknown: 복구의 결과를 모르면 복구만 막는다', async ({ page, server }) => {
  serveCenters(server)
  server.next('resume', disconnect)
  server.always('commandResult', UNKNOWN)
  await openAsAppAdmin(page, server, { path: pathOf(SUSPENDED) })
  const { detail, resume, asksResume } = detailParts(page)
  await go(resume, asksResume, '센터 복구')
  await expect(asksResume.getByRole('alert')).toHaveText(
    '복구됐는지 확인하지 못했어요다시 복구하지 마세요. 센터 상태를 확인해 보고, 계속 확인되지 않으면 운영 기록을 확인해 주세요.',
  )
  await look(page, WIDTHS)
  await runIn(asksResume, '돌아가기').click()
  await expect(detail).toContainText(RESUME_LOST)
  await isBlocked(resume)
})

test('응답을 잃어도 서버에 물어 끝난 것을 알면 정지한 것으로 보인다', async ({ page, server }) => {
  const fake = serveCenters(server)
  server.next('suspend', async (route) => {
    fake.flip('c2')
    await disconnect(route)
  })
  server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { centerId: 'c2' } }))
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { suspend, resume, asksSuspend } = detailParts(page)
  await go(suspend, asksSuspend, '센터 정지')
  await expect(toast(page, '센터를 정지했어요')).toBeVisible()
  await isOpen(resume)
  expect(server.bodies('suspend')).toHaveLength(1)
})

test('일시 장애면 같은 요청으로 다시 시도하고, 서버가 받지 않으면 까닭을 단정하지 않는다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { suspend, asksSuspend, title } = detailParts(page)
  server.next('suspend', unavailable, unavailable, unavailable)
  await suspend.click()
  await drawn(asksSuspend)
  await reason(asksSuspend).fill('가상 점검')
  await runIn(asksSuspend, '센터 정지').click()
  await expect(asksSuspend.getByRole('alert')).toHaveText('잠시 문제가 생겼어요정지하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await expect(reason(asksSuspend)).toHaveValue('가상 점검')
  server.next('suspend', reject(400, 'INVALID_INPUT'))
  await runIn(asksSuspend, '다시 시도').click()
  await expect(asksSuspend.getByRole('alert')).toHaveText(
    '센터 정보를 다시 확인해 주세요정지하지 않았어요. 돌아가면 센터 정보를 다시 읽어요.',
  )
  await runIn(asksSuspend, '돌아가기').click()
  await expect(title(BODY.name)).toBeFocused()
  await isOpen(suspend)
  const ids = server.bodies('suspend').map((body) => (body as { requestId: string }).requestId)
  expect(ids).toHaveLength(4)
  expect(new Set(ids).size).toBe(1)
})

test('권한으로 거절되면 본인부터 다시 확인해, 그대로면 목록에서 알리고 잃었으면 그 계정의 첫 화면으로 간다', async ({ page, server }) => {
  serveCenters(server)
  server.next('suspend', reject(403, 'ACCESS_DENIED'))
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { suspend, asksSuspend } = detailParts(page)
  await go(suspend, asksSuspend, '센터 정지')
  await expect(page).toHaveURL('/platform/centers')
  await expect(toast(page, '센터를 정지하지 않았어요. 센터 목록에서 다시 확인해 주세요.')).toBeVisible()
  await expect(rows(page)).toHaveCount(8)

  await rows(page).filter({ hasText: BODY.name }).getByRole('link').click()
  await isOpen(suspend)
  server.signIn(HEAD)
  server.next('suspend', reject(403, 'ACCESS_DENIED'))
  await go(suspend, asksSuspend, '센터 정지', '두 번째 점검')
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('다른 곳에서 바뀐 센터의 상세를 열면 목록의 줄과 "들어가기"도 새 상태와 이름을 따른다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server)
  await expect(rows(page)).toHaveCount(8)
  fake.flip('c2')
  fake.change('c2', { name: '가상 새 이름' })
  await rows(page).filter({ hasText: BODY.name }).getByRole('link').click()
  await expect(detailParts(page).title('가상 새 이름')).toBeVisible()
  const row = rows(page).filter({ hasText: '가상 새 이름' })
  await expect(row).toContainText('정지')
  await expect(rows(page).filter({ hasText: BODY.name })).toHaveCount(0)
  // 목록은 다시 읽지 않았다.
  expect(fake.reads.list).toBe(1)
  await row.getByRole('button').click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(banner(page)).toHaveText('앱 관리자 모드가상 새 이름정지계정')
})

test('목록을 새로 읽으면, 그보다 앞서 읽은 상세가 목록의 줄을 옛 이름으로 되돌리지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  await expect(detailParts(page).title(BODY.name)).toBeVisible()
  await expect(rows(page)).toHaveCount(8)
  // 이름을 바꾸면 버전은 오르지 않는다. 읽은 때로 가른다.
  fake.change('c2', { name: '가상 새 이름' })
  await button(page, '센터 목록 다시 읽기').click()
  const row = rows(page).filter({ hasText: '가상 새 이름' })
  await expect(row).toBeVisible()
  // 상세를 새로 그려도(다른 화면에 다녀와 캐시의 상세가 먼저 나와도) 그대로다.
  await move(page, '/platform/accounts')
  await expect(page.getByRole('heading', { name: '관리자 계정 목록' })).toBeVisible()
  const [reading, listing] = [server.hold('c2'), server.hold('platformCenters')]
  await move(page, pathOf(BODY))
  await Promise.all([reading.arrived, listing.arrived])
  await expect(row).toBeVisible()
  await page.waitForTimeout(200)
  await expect(row).toBeVisible()
  listing.release()
  reading.release()
  await expect(detailParts(page).title('가상 새 이름')).toBeVisible()
})

test('목록을 새로 읽지 못했다는 안내는 상세를 새로 읽어도 남는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server)
  await expect(rows(page)).toHaveCount(8)
  server.next('platformCenters', unavailable)
  await button(page, '센터 목록 다시 읽기').click()
  const notice = page.getByRole('region', { name: '센터 목록' }).getByRole('alert')
  await expect(notice).toHaveText(STALE)
  fake.flip('c2')
  await rows(page).filter({ hasText: BODY.name }).getByRole('link').click()
  await expect(rows(page).filter({ hasText: BODY.name })).toContainText('정지')
  await expect(notice).toHaveText(STALE)
  await expect(rows(page).filter({ hasText: BODY.name }).getByRole('button')).toHaveAttribute('aria-disabled', 'true')
})

test('정지하는 중에 그 센터에 들어가면, 끝났을 때 상단 바의 정지 표시가 바로 바뀐다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { suspend, asksSuspend } = detailParts(page)
  const held = server.hold('suspend')
  await go(suspend, asksSuspend, '센터 정지')
  await held.arrived
  await move(page, '/platform/centers')
  await leaveTo(page, listTitle(page), '처리 중인 일이 있어요')
  await rows(page).filter({ hasText: BODY.name }).getByRole('button').click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(banner(page)).toHaveText(`앱 관리자 모드${BODY.name}계정`)
  held.release()
  await expect(banner(page)).toHaveText(`앱 관리자 모드${BODY.name}정지계정`)

  // 전환 목록을 열어도 앞서 읽은 옛 상태로 되돌아가지 않는다.
  const reading = server.hold('platformCenters')
  await button(page, `${BODY.name}, 센터 전환`).click()
  await reading.arrived
  await expect(banner(page)).toContainText('정지')
  reading.release()
  await expect(page.getByRole('dialog', { name: '센터 전환' }).getByRole('listitem')).toHaveCount(8)
  await expect(banner(page)).toContainText('정지')
})

test('정지하는 중에 다른 센터에 들어갔으면 그 센터의 표시는 그대로다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { suspend, asksSuspend } = detailParts(page)
  const held = server.hold('suspend')
  await go(suspend, asksSuspend, '센터 정지')
  await held.arrived
  await move(page, '/platform/centers')
  await leaveTo(page, listTitle(page), '처리 중인 일이 있어요')
  await rows(page).first().getByRole('button').click()
  await expect(page).toHaveURL('/centers/c1/classes')
  const done = page.waitForResponse('**/suspend')
  held.release()
  await (await done).finished()
  await expect.poll(() => fake.now('c2').centerStatus).toBe('suspended')
  await expect(banner(page)).toHaveText(`앱 관리자 모드${MOCKUP_CENTERS[0]!.name}계정`)
  await expect(page.getByText('앞서 보낸 것이 처리됐어요')).toHaveCount(0)
})

test('정지하는 중에 떠났다 돌아오면 처리 중으로 막혀 있고, 끝나면 알린다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { title, suspend, resume, asksSuspend } = detailParts(page)
  const held = server.hold('suspend')
  await go(suspend, asksSuspend, '센터 정지')
  await held.arrived
  await move(page, pathOf(UNISSUED))
  await leaveTo(page, title(UNISSUED.name), '처리 중인 일이 있어요')
  await isOpen(suspend)
  // 그사이 다른 센터에 들어갔다 와도 같다. 정지는 고른 센터와 상관없는 변경이다.
  await rows(page).first().getByRole('button').click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await move(page, pathOf(BODY))
  await expect(title(BODY.name)).toBeVisible()
  await expect(suspend).toHaveText('정지하는 중')
  await isBlocked(suspend)
  held.release()
  await expect(toast(page, `${BODY.name} · 센터를 정지했어요`)).toBeVisible()
  await isOpen(resume)
})

test('정지하는 중에 상태가 먼저 바뀌어 보이면, 정지가 끝날 때까지 복구를 막고 까닭을 보인다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { detail, title, suspend, resume, asksSuspend } = detailParts(page)
  const held = server.hold('suspend')
  await go(suspend, asksSuspend, '센터 정지')
  await held.arrived
  await move(page, pathOf(UNISSUED))
  await leaveTo(page, title(UNISSUED.name), '처리 중인 일이 있어요')
  // 서버는 끝냈지만 응답은 아직 오지 않았다.
  fake.flip('c2')
  server.next('suspend', succeed<CenterRefSuccess>({ centerId: 'c2' }))
  await rows(page).filter({ hasText: BODY.name }).getByRole('link').click()
  await expect(resume).toBeVisible()
  await isBlocked(resume)
  await expect(resume).toHaveAccessibleDescription('정지하는 중이에요.')
  await expect(detail).toContainText('정지하는 중이에요.')
  held.release()
  await isOpen(resume)
})

test('네트워크가 돌아와 늦게 끝난 것을 알아도, 그 뒤의 상태를 아는 센터의 표시는 되돌리지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { reread, suspend, asksSuspend } = detailParts(page)
  await suspend.click()
  await drawn(asksSuspend)
  await reason(asksSuspend).fill('가상 점검')
  await holdClock(page)
  server.always('suspend', disconnect)
  server.always('commandResult', disconnect)
  await runIn(asksSuspend, '센터 정지').click()
  await passUntil(page, () => server.bodies('commandResult'), 6)
  await page.clock.resume()
  await expect(asksSuspend.getByRole('alert')).toContainText('정지됐는지 확인하지 못했어요')
  await runIn(asksSuspend, '돌아가기').click()
  // 정지됐다가 다른 관리자가 복구했다.
  fake.change('c2', { statusVersion: 3 })
  await reread.click()
  await isOpen(suspend)
  await button(page, '센터 들어가기').click()
  await expect(page).toHaveURL('/centers/c2/classes')
  server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { centerId: 'c2' } }))
  await page.evaluate(() => dispatchEvent(new Event('online')))
  await expect.poll(() => server.bodies('commandResult')).toHaveLength(7)
  await expect.poll(() => page.evaluate(async (path) => ((await import(path)) as typeof import('../src/command/command-store')).useCommands.getState().entries.length, '/src/command/command-store.ts')).toBe(0)
  await expect(banner(page)).toHaveText(`앱 관리자 모드${BODY.name}계정`)
})

test('길고 줄이 많은 값과 빈 값도 넘치지 않고 보인다', async ({ page, server }) => {
  const fake = serveCenters(server)
  fake.change('c2', {
    ...detailOf(BODY),
    name: '가'.repeat(100),
    address: 'a'.repeat(200),
    phone: '',
    openingHours: '  들여 쓴 줄\n\n빈 줄 다음',
    description: '소개'.repeat(1_000),
  })
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  const { panel, suspend, asksSuspend } = detailParts(page)
  await expect(panel('기본 정보').getByRole('definition').nth(1)).toHaveText('비어 있어요')
  await look(page, [360, 1024, 1440])
  await suspend.click()
  await expect(asksSuspend).toBeVisible()
  await look(page, [360, 1440])
})

test('403: 상세를 읽을 권한이 없으면 본인을 다시 확인하고 목록부터 다시 연다', async ({ page, server }) => {
  serveCenters(server)
  server.next('c2', reject(403, 'ACCESS_DENIED'))
  server.next('accounts', succeed<StaffAccountsSuccess>([]))
  await openAsAppAdmin(page, server, { path: pathOf(BODY) })
  await expect(page).toHaveURL('/platform/centers')
  await expect(rows(page)).toHaveCount(8)
})
