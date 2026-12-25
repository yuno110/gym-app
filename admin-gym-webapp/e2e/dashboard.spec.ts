import type { Page } from '@playwright/test'
import { reject } from './fake/auth'
import { held, serveAttendance } from './fake/classes'
import { DASHBOARD, dashboardTitle, serveDashboard, SUMMARY, tile, tiles } from './fake/dashboard'
import { leaveTo, menus, move } from './fake/frame'
import { button } from './fake/login'
import { useRequests } from './fake/requests'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-05 대시보드(작업 6-4)
test.use({ workScreens: true })

const WIDTHS = [...ALL_WIDTHS, 599, 600, 1023]
const NAMES = ['오늘 수업', '확정 예약', '출석 미체크', '등록 승인 대기']
const TODAY = '2027-01-12(화) 19:20 기준'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const main = (page: Page) => page.getByRole('main')
const alert = (page: Page) => main(page).getByRole('alert')
const reread = (page: Page) => button(page, '오늘 현황 다시 읽기')

/** 칸 넷의 글 */
const HOME = ['오늘 수업6개미노출 1폐강 1', '확정 예약36명대기 2', '출석 미체크5명출석 13결석 3', '등록 승인 대기3건날짜와 상관없이 지금 기다리는 신청이에요.']
async function expectTiles(page: Page, texts: string[]) {
  await expect(tiles(page)).toHaveText(NAMES.slice(0, texts.length))
  for (const [index, text] of texts.entries()) await expect(tile(page, NAMES[index]!)).toHaveText(text)
}

test('AW-05 home: 네 숫자가 차례대로 보이고, 누르면 센 날의 일정과 등록 신청으로 간다', async ({ page, server }) => {
  serveAttendance(server)
  useRequests(server)
  // useRequests의 건수 대신 이 화면의 건수를 쓴다.
  const fake = serveDashboard(server)
  await openAsHead(page, server)
  await menus(page).rail.getByRole('link', { name: '대시보드' }).click()
  await expect(page).toHaveURL(DASHBOARD)
  await expect(dashboardTitle(page)).toBeFocused()
  await expect(main(page).locator('header')).toHaveText(`대시보드가상 센터 c1 · ${TODAY}`)
  await expectTiles(page, HOME)
  expect(fake.reads()).toBe(1)
  await look(page, WIDTHS)

  for (const name of NAMES.slice(0, 3)) {
    // 글자가 아니라 칸의 빈 곳을 눌러도 간다.
    const box = (await tile(page, name).boundingBox())!
    await page.mouse.click(box.x + box.width - 12, box.y + box.height - 12)
    await expect(page).toHaveURL('/centers/c1/classes?date=2027-01-12&view=day')
    await page.goBack()
    await expect(tile(page, name)).toContainText(/\d/)
  }
  await tile(page, '등록 승인 대기').getByRole('link').click()
  await expect(page).toHaveURL('/centers/c1/requests')
})

test('AW-05 loading: 읽는 동안 숫자를 비우고 0으로 채우지 않는다', async ({ page, server }) => {
  serveDashboard(server)
  const [today, pending] = [server.hold('today'), server.hold('pending-count')]
  await openAsHead(page, server, { path: DASHBOARD })
  await expectTiles(page, NAMES.map((name) => `${name}불러오는 중–`))
  await expect(main(page).locator('header')).toHaveText('대시보드가상 센터 c1')
  await look(page, WIDTHS)
  // 하나가 먼저 와도 다른 것을 기다리지 않는다.
  pending.release()
  await expect(tile(page, '등록 승인 대기')).toHaveText(HOME[3]!)
  await expect(tile(page, '오늘 수업')).toHaveText('오늘 수업불러오는 중–')
  today.release()
  await expectTiles(page, HOME)
})

test('AW-05 part-error: 승인 대기만 읽지 못하면 그 칸에만 알리고, 그 칸만 다시 읽는다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  fake.pending = unavailable
  await openAsHead(page, server, { path: DASHBOARD })
  await expectTiles(page, [...HOME.slice(0, 3), '등록 승인 대기불러오지 못했어요다시 시도'])
  await expect(alert(page)).toHaveCount(1)
  await look(page, WIDTHS)
  // 좁은 칸에서도 글이 한 글자씩 꺾이지 않고 두 줄을 넘지 않는다.
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })
    expect((await alert(page).getByText('불러오지 못했어요').boundingBox())!.height, `${width}px`).toBeLessThan(45)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  fake.pending = null
  // 칸 전체가 링크지만 버튼을 누르면 가지 않고 다시 읽는다.
  await button(page, '다시 시도').click()
  await expectTiles(page, HOME)
  await expect(page).toHaveURL(DASHBOARD)
  await expect(dashboardTitle(page)).toBeFocused()
  expect(fake.reads()).toBe(1)
})

test('AW-05 error: 오늘 현황을 읽지 못하면 세 칸을 숨기고, 승인 대기는 그대로 보인다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  fake.today = unavailable
  await openAsHead(page, server, { path: DASHBOARD })
  await expect(alert(page)).toHaveText('오늘 수업·예약·출석을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expect(tiles(page)).toHaveText(['등록 승인 대기'])
  await expect(tile(page, '등록 승인 대기')).toHaveText(HOME[3]!)
  await expect(main(page).locator('header')).toHaveText('대시보드가상 센터 c1')
  await look(page, WIDTHS)
  const asked = server.pendingCounts()
  fake.today = null
  await button(page, '다시 시도').click()
  await expectTiles(page, HOME)
  await expect(dashboardTitle(page)).toBeFocused()
  expect(server.pendingCounts()).toBe(asked)
})

test('다시 읽다 실패하면 앞의 숫자를 지금 것처럼 두지 않는다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  await openAsHead(page, server, { path: DASHBOARD })
  await expectTiles(page, HOME)
  fake.today = unavailable
  fake.pending = unavailable
  await reread(page).click()
  await expect(alert(page)).toHaveCount(2)
  await expect(tiles(page)).toHaveText(['등록 승인 대기'])
  await expect(main(page)).not.toContainText('36')
  await expect(tile(page, '등록 승인 대기')).toHaveText('등록 승인 대기불러오지 못했어요다시 시도')
})

test('AW-05 quiet: 0은 0으로 보이고, 출석을 체크할 예약이 없으면 그렇게 알린다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  fake.waiting = 0
  fake.now = {
    ...SUMMARY,
    classes: { total: 0, hidden: 0, cancelled: 0 },
    bookings: { confirmed: 0, waiting: 0 },
    attendance: { target: 0, present: 0, absent: 0, unchecked: 0 },
  }
  await openAsHead(page, server, { path: DASHBOARD })
  await expectTiles(page, [
    '오늘 수업0개미노출 0폐강 0',
    '확정 예약0명대기 0',
    '출석 미체크0명아직 출석을 체크할 예약이 없어요.',
    '등록 승인 대기0건날짜와 상관없이 지금 기다리는 신청이에요.',
  ])
  await look(page)
})

test('AW-05 limited: 업무 권한이 없는 코치의 첫 화면이고, 숫자만 보이며 승인 대기를 묻지 않는다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  await openAsCoach(page, server, [])
  await expect(page).toHaveURL(DASHBOARD)
  await expectTiles(page, HOME.slice(0, 3))
  await expect(main(page).getByRole('link')).toHaveCount(0)
  await look(page, WIDTHS)
  // 다시 읽기를 눌러도 권한이 없는 조회는 나가지 않는다.
  await reread(page).click()
  await expect.poll(fake.reads).toBe(2)
  await expectTiles(page, HOME.slice(0, 3))
  expect(server.pendingCounts()).toBe(0)
})

for (const [name, permission, links] of [
  ['일정 조회', 'schedule_read', NAMES.slice(0, 3)],
  ['회원 등록 신청 관리', 'application_manage', ['등록 승인 대기']],
] as const) {
  test(`${name}만 있는 코치는 그 권한의 칸만 눌러 갈 수 있다`, async ({ page, server }) => {
    serveDashboard(server)
    await openAsCoach(page, server, [permission], { path: DASHBOARD })
    await expectTiles(page, permission === 'application_manage' ? HOME : HOME.slice(0, 3))
    await expect(main(page).getByRole('link')).toHaveText([...links])
  })
}

test('AW-05 suspended: 정지 센터에서도 최고 관리자와 앱 관리자가 본다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  await openAsHead(page, server, { path: DASHBOARD, suspended: true })
  await expect(page.getByText('센터 정지 중에는 조회만 할 수 있어요')).toBeVisible()
  await expectTiles(page, HOME)
  await look(page, WIDTHS)
  await openAsAppAdminInCenter(page, server, { path: DASHBOARD, suspended: true })
  await expectTiles(page, HOME)
  expect(fake.reads()).toBe(2)
})

test('돌아오면 새로 읽고, 읽는 동안 앞의 숫자를 보이지 않는다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  await openAsHead(page, server, { path: DASHBOARD })
  await expectTiles(page, HOME)
  await move(page, '/centers/c1/members')
  await expect(page.getByRole('heading', { name: '회원 목록', level: 1 })).toBeVisible()
  fake.now = { ...SUMMARY, bookings: { confirmed: 35, waiting: 1 } }
  fake.waiting = 2
  const [today, pending] = [server.hold('today'), server.hold('pending-count')]
  await move(page, DASHBOARD)
  await expectTiles(page, NAMES.map((name) => `${name}불러오는 중–`))
  today.release()
  pending.release()
  await expect(tile(page, '확정 예약')).toHaveText('확정 예약35명대기 1')
  await expect(tile(page, '등록 승인 대기')).toContainText('2건')
})

test('출석을 저장하는 중에 옮겨 왔으면, 저장이 끝난 뒤 오늘 현황을 다시 읽는다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  const attendance = serveAttendance(server)
  const saves = held(attendance.save)
  attendance.replies.set('k7-b7', saves.answer)
  await openAsHead(page, server, { path: '/centers/c1/classes/k7?date=2027-01-12&view=day' })
  const mark = button(page, '한예제 출석')
  await expect(mark).toBeVisible()
  // 명단이 나온 바로 뒤의 누름은 받지 않는다.
  await page.waitForTimeout(600)
  await mark.click()
  await move(page, DASHBOARD)
  await leaveTo(page, dashboardTitle(page), '처리 중인 일이 있어요')
  await expect(tile(page, '출석 미체크')).toHaveText(HOME[2]!)
  fake.now = { ...SUMMARY, attendance: { target: 21, present: 14, absent: 3, unchecked: 4 } }
  saves.release()
  await expect(tile(page, '출석 미체크')).toHaveText('출석 미체크4명출석 14결석 3')
  expect(fake.reads()).toBe(2)
})

test('신청을 승인하는 중에 옮겨 왔으면, 끝난 뒤 승인 대기만 다시 읽는다', async ({ page, server }) => {
  useRequests(server)
  const fake = serveDashboard(server)
  await openAsHead(page, server, { path: '/centers/c1/requests/j2' })
  await button(page, '승인').click()
  const ask = page.getByRole('dialog')
  await expect(ask).toBeVisible()
  await page.waitForTimeout(700)
  const saving = server.hold('approve')
  await ask.getByRole('button', { name: '승인', exact: true }).click()
  await saving.arrived
  await move(page, DASHBOARD)
  await leaveTo(page, dashboardTitle(page), '처리 중인 일이 있어요')
  await expect(tile(page, '등록 승인 대기')).toContainText('3건')
  fake.waiting = 2
  saving.release()
  await expect(tile(page, '등록 승인 대기')).toContainText('2건')
  expect(fake.reads()).toBe(1)
})

test('켜 둔 채 자정을 넘기면 저절로 읽지 않고 알리며, 링크는 숫자를 센 날로 간다', async ({ page, server }) => {
  const fake = serveDashboard(server)
  await page.clock.install()
  await openAsHead(page, server, { path: DASHBOARD })
  await expectTiles(page, HOME)
  const notice = main(page).getByRole('status').filter({ hasText: '날짜가 바뀌었어요' })
  const link = tile(page, '오늘 수업').getByRole('link')
  // 19:20에 읽었으므로 자정까지 4시간 40분이다.
  await page.clock.fastForward('04:39:00')
  await page.clock.runFor(31_000)
  await expect(notice).toHaveCount(0)
  await page.clock.runFor(61_000)
  await expect(notice).toHaveText(
    '날짜가 바뀌었어요아래는 2027-01-12(화)의 현황이에요. 다시 읽으면 오늘 현황이 보여요.다시 읽기',
  )
  expect(fake.reads()).toBe(1)
  await expect(link).toHaveAttribute('href', '/centers/c1/classes?date=2027-01-12&view=day')
  await look(page)
  fake.now = { ...SUMMARY, today: '2027-01-13', asOf: '2027-01-13T00:01:00+09:00' }
  await button(page, '다시 읽기').click()
  await expect(notice).toHaveCount(0)
  await expect(dashboardTitle(page)).toBeFocused()
  await expect(main(page).locator('header')).toContainText('2027-01-13(수) 00:01 기준')
  await expect(link).toHaveAttribute('href', '/centers/c1/classes?date=2027-01-13&view=day')
})
