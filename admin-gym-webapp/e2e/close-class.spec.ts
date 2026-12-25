import type { Locator, Page } from '@playwright/test'
import type { PlatformCenterSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, COACH, disconnect, reject, succeed } from './fake/auth'
import { openSwitch, staffCenter } from './fake/centers'
import { held } from './fake/classes'
import { serveClose } from './fake/close'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, logOut } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-22 폐강(4-3). k9는 시작 전(확정 8, 대기 2), k7은 진행 중, k3은 끝남, k5는 이미 폐강, k13은 아무도 없는 수업이다.
test.use({ workScreens: true })

const DAY = '?date=2027-01-12&view=day'
const classPath = (id: string) => `/centers/c1/classes/${id}${DAY}`
const NAME = '알렉산드라 마리아 가상로바'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const denied = reject(403, 'ACCESS_DENIED')
const STALE = '그사이 수업이나 예약이 바뀌었어요폐강하지 않았어요. 돌아가서 지금 상태를 다시 확인해 주세요.'
const LOST = '폐강됐는지 확인하지 못했어요. 다시 폐강하지 마세요.'
const ALREADY = '이미 폐강한 수업이에요.'
const ENDED = '끝난 수업은 폐강할 수 없어요. 예약을 하나씩 대리 취소해 주세요.'
const SAVING = '출석을 저장하는 동안에는 대리 취소와 폐강을 할 수 없어요.'
const CLOSING = '폐강하는 동안에는 출석과 대리 취소를 할 수 없어요.'
const FACTS = (people: string) => `수업리커버리 요가2027-01-12(화) 21:00~21:50인원${people}이 창을 연 때의 인원이에요.`

const dialog = (page: Page) => page.getByRole('dialog', { name: '수업을 폐강할까요?' })
const run = (page: Page) => dialog(page).getByRole('button', { name: '폐강', exact: true })
const back = (page: Page) => dialog(page).getByRole('button', { name: '돌아가기' })
const alert = (page: Page) => dialog(page).getByRole('alert')
const reason = (page: Page) => dialog(page).getByRole('textbox', { name: /^사유/ })
const facts = (page: Page) => dialog(page).locator('dl')
const more = (page: Page) => button(page, '더보기')
const menu = (page: Page) => page.getByRole('dialog', { name: '수업 더보기' })
/** 창이 닫혀 있을 때 보이는 폐강 버튼. 넓으면 수업 정보 아래, 좁으면 더보기 안에 있다. */
const opener = (page: Page) => page.getByRole('button', { name: '폐강', exact: true })
const detail = (page: Page) => page.getByRole('region', { name: '수업 상세' })
const title = (page: Page) => detail(page).getByRole('heading', { level: 2 })
const roster = (page: Page) => page.getByRole('region', { name: '명단' })
const cancelButton = (page: Page) => button(page, `${NAME} 대리 취소`)
const schedule = (page: Page) => page.getByRole('region', { name: '수업 일정' })
const row = (page: Page, name: string) => schedule(page).getByRole('listitem').filter({ hasText: name })
const toast = (page: Page) => page.getByRole('status').filter({ hasText: '수업을 폐강했어요' })
const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })
const rowsSettle = (page: Page) => page.waitForTimeout(600)
const middle = async (target: Locator) => {
  const { x, y, width, height } = (await target.boundingBox())!
  return { x: x + width / 2, y: y + height / 2 }
}

test.describe('폐강하기', () => {
  test('AW-22 close: 새로 읽은 인원을 보이고, 폐강하면 일정의 줄과 상세가 함께 바뀐다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(row(page, '리커버리 요가')).toContainText('8/8명')
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 8명, 대기 2명'))
    await expect(dialog(page).getByRole('listitem')).toHaveText([
      '되돌릴 수 없어요.',
      '확정 예약이 모두 취소되고 예약마다 횟수가 1회 복구돼요. 기간제 수강권은 횟수가 바뀌지 않아요.',
      '출석을 체크한 예약도 함께 취소돼요.',
      '대기는 모두 끝나요.',
      '예약하거나 대기한 회원에게 폐강 알림이 가요. 연결이 끊긴 회원에게는 가지 않아요.',
      '회원의 취소 가능 횟수는 줄지 않아요.',
    ])
    await expect(reason(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    expect(fake.count('info')).toBe(2)
    expect(fake.count('roster')).toBe(2)

    const slow = held(fake.close)
    fake.closeReply = slow.answer
    await run(page).click()
    await expect(button(page, '폐강하는 중')).toHaveAttribute('aria-busy', 'true')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeVisible()
    await look(page)
    slow.release()
    await expect(toast(page)).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    await expect(title(page)).toBeFocused()
    await expect(row(page, '리커버리 요가')).toContainText('폐강')
    await expect(row(page, '리커버리 요가')).not.toContainText('8/8명')
    await expect(detail(page).locator('header')).toContainText('폐강')
    await expect(roster(page)).toContainText('폐강해서 예약이 모두 취소됐어요')
    await expect(roster(page).getByText('대기 명단')).toHaveCount(0)
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    expect(fake.closes).toStrictEqual([{ classId: 'k9', body: { requestId: expect.any(String) } }])
    // 화면을 열 때와 폐강한 뒤에 한 번씩이다. 명단이 빈 것을 보고 또 읽지 않는다.
    expect(fake.count('2027-01-12~2027-01-13')).toBe(2)
  })

  test('AW-22 more: 1280px보다 좁으면 더보기에서 열고, 닫으면 초점이 더보기로 돌아온다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    await expect(more(page)).toBeHidden()
    for (const width of [1279, 768, 360]) {
      await resize(page, width)
      await expect(opener(page)).toHaveCount(0)
      await more(page).click()
      await expect(menu(page)).toHaveText('수정이 수업으로 새로 개설폐강')
      await look(page, [width])
      await opener(page).click()
      await expect(menu(page)).toHaveCount(0)
      await expect(run(page)).toBeVisible()
      expect(await dialog(page).evaluate((box) => box.contains(document.activeElement))).toBe(true)
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toHaveCount(0)
      await expect(more(page)).toBeFocused()
    }
    // 휴대폰에서는 화면 전체를 쓴다.
    await more(page).click()
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    expect(await dialog(page).boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() })
    // 메뉴의 폐강과 창의 실행이 같은 자리에 온다. 이어 누른 것은 받지 않는다.
    await handStops(page)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(title(page)).toBeFocused()
    await more(page).click()
    await expect(menu(page)).toContainText(ALREADY)
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    await look(page, [360])
    expect(fake.closes).toHaveLength(1)
  })

  test('여는 자리와 실행을 이어 눌러도 한 번만 보낸다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    const open = await middle(opener(page))
    await page.mouse.dblclick(open.x, open.y)
    await expect(run(page)).toBeVisible()
    expect(fake.closes).toEqual([])
    const slow = held(fake.close)
    fake.closeReply = slow.answer
    await drawn(dialog(page))
    await page.waitForTimeout(1_100)
    const { x, y } = await middle(run(page))
    await page.mouse.dblclick(x, y)
    await page.mouse.click(x, y)
    slow.release()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes).toHaveLength(1)
  })

  test('폼이 늦게 나와도 그 자리를 이어 누른 것으로는 보내지 않는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await opener(page).click()
    const { x, y } = await middle(run(page))
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    const slow = held(fake.usual.info)
    fake.answers.info = slow.answer
    await opener(page).click()
    await drawn(dialog(page))
    // 창이 나온 지 1초가 지나면 이어 누른 것도 받는다. 폼이 나온 때부터 다시 세야만 막힌다.
    await page.waitForTimeout(1_300)
    async function press() {
      await page.mouse.click(x, y)
      await page.waitForTimeout(50)
    }
    for (let count = 0; count < 3; count += 1) await press()
    slow.release()
    await expect(async () => {
      await press()
      expect(await run(page).isVisible()).toBe(true)
    }).toPass({ intervals: [0] })
    for (let count = 0; count < 5; count += 1) await press()
    await page.waitForTimeout(300)
    expect(fake.closes).toEqual([])
    await expect(run(page)).toBeVisible()
  })
})

test.describe('앱 관리자', () => {
  test('확정이 있으면 사유가 필수고, 창에 보인 인원과 함께 보낸다', async ({ page, server }) => {
    const fake = serveClose(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    // 화면을 연 뒤에 한 명이 취소했다. 창은 새 인원을 보인다.
    fake.cancelled.add('k9-b1')
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 7명, 대기 2명'))
    await expect(reason(page)).toHaveAccessibleName('사유 (필수)')
    await look(page, ALL_WIDTHS)
    await run(page).click()
    await expect(alert(page)).toHaveText('사유를 적어 주세요.')
    expect(fake.closes).toEqual([])
    await reason(page).fill('  강사 사정 ')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes[0]!.body).toStrictEqual({
      expectedConfirmedCount: 7,
      expectedWaitingCount: 2,
      reason: '강사 사정',
      requestId: expect.any(String),
    })
  })

  test('AW-22 close-empty: 대기만 있으면 사유를 받지 않고 키도 보내지 않는다', async ({ page, server }) => {
    const fake = serveClose(server, { byAppAdmin: true })
    fake.now.set('k9', { confirmedCount: 0, waitingCount: 1 })
    await openAsAppAdminInCenter(page, server, { path: classPath('k9') })
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 0명, 대기 1명'))
    await expect(reason(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes[0]!.body).toStrictEqual({
      expectedConfirmedCount: 0,
      expectedWaitingCount: 1,
      requestId: expect.any(String),
    })
  })

  test('AW-22 close-changed: 창을 연 사이 0명이 1명이 되면 거절되고, 새 인원과 사유로 처음부터 확인받는다', async ({ page, server }) => {
    const fake = serveClose(server, { byAppAdmin: true })
    fake.now.set('k9', { confirmedCount: 0, waitingCount: 1 })
    await openAsAppAdminInCenter(page, server, { path: classPath('k9') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    fake.now.set('k9', { confirmedCount: 1, waitingCount: 0 })
    server.always('c1', succeed<PlatformCenterSuccess>({ ...staffCenter('c1'), phone: '', openingHours: '', description: '' }))
    await run(page).click()
    await expect(alert(page)).toHaveText(STALE)
    await expect(run(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    // 창이 열려 있는 동안 뒤의 화면을 새로 읽었다.
    await expect.poll(() => fake.count('info')).toBe(3)
    await back(page).click()
    await expect(title(page)).toBeFocused()
    await expect(roster(page)).toContainText('확정 명단1/8명')
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 1명, 대기 0명'))
    await expect(reason(page)).toHaveValue('')
    await reason(page).fill('강사 사정')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes.map(({ body }) => body)).toStrictEqual([
      { expectedConfirmedCount: 0, expectedWaitingCount: 1, requestId: expect.any(String) },
      { expectedConfirmedCount: 1, expectedWaitingCount: 0, reason: '강사 사정', requestId: expect.any(String) },
    ])
    expect(fake.closes[0]!.body.requestId).not.toBe(fake.closes[1]!.body.requestId)
  })

  test('적던 사유는 창을 닫으면 남지 않는다. 그사이 0명이 됐으면 사유 없이 보낸다', async ({ page, server }) => {
    const fake = serveClose(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: classPath('k9') })
    await opener(page).click()
    await reason(page).fill('적다 만 것')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await opener(page).click()
    await expect(reason(page)).toHaveValue('')
    await reason(page).fill('적다 만 것')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    fake.now.set('k9', { confirmedCount: 0, waitingCount: 0 })
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 0명, 대기 0명'))
    await expect(reason(page)).toHaveCount(0)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes.map(({ body }) => body)).toStrictEqual([
      { expectedConfirmedCount: 0, expectedWaitingCount: 0, requestId: expect.any(String) },
    ])
  })

  test('서버가 사유를 받지 않으면 적던 사유를 두고 새 요청으로 다시 보낸다', async ({ page, server }) => {
    const fake = serveClose(server, { byAppAdmin: true })
    fake.closeReply = reject(400, 'INVALID_INPUT')
    await openAsAppAdminInCenter(page, server, { path: classPath('k9') })
    await opener(page).click()
    await reason(page).fill('강사 사정')
    await run(page).click()
    await expect(alert(page)).toHaveText('사유를 다시 적어 주세요폐강하지 않았어요.')
    await expect(reason(page)).toHaveValue('강사 사정')
    await look(page, ALL_WIDTHS)
    fake.closeReply = null
    await reason(page).fill('강사 사정으로 폐강')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(new Set(fake.closes.map(({ body }) => body.requestId)).size).toBe(2)
  })

  test('정지 센터에서도 폐강한다', async ({ page, server }) => {
    const fake = serveClose(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: classPath('k9'), suspended: true })
    await opener(page).click()
    await reason(page).fill('센터 정지')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes).toHaveLength(1)
  })
})

test.describe('막는 때', () => {
  for (const [name, id, why] of [
    ['AW-22 ended: 끝난 수업', 'k3', ENDED],
    ['AW-22 closed: 이미 폐강한 수업', 'k5', ALREADY],
  ] as const) {
    test(`${name}은 막고 까닭을 보인다`, async ({ page, server }) => {
      const fake = serveClose(server)
      await openAsHead(page, server, { path: classPath(id) })
      await expect(page.getByText(why)).toBeVisible()
      await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
      await expect(opener(page)).toHaveAccessibleDescription(why)
      await look(page, ALL_WIDTHS)
      const before = fake.calls.length
      await opener(page).click({ force: true })
      await expect(dialog(page)).toHaveCount(0)
      for (const width of [768, 360]) {
        await resize(page, width)
        await more(page).click()
        await expect(menu(page).getByText(why)).toBeVisible()
        await expect(opener(page)).toHaveAccessibleDescription(why)
        await look(page, [width])
        await opener(page).click({ force: true })
        await expect(dialog(page)).toHaveCount(0)
        await page.keyboard.press('Escape')
        await expect(menu(page)).toHaveCount(0)
      }
      expect(fake.calls).toHaveLength(before)
    })
  }

  test('끝나기 바로 앞에는 켜져 있고, 여는 사이 종료 정각이 됐으면 폼을 보이지 않는다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.clock.asOf = '2027-01-12T19:49:59.999+09:00'
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(opener(page)).not.toHaveAttribute('aria-disabled')
    fake.clock.asOf = '2027-01-12T19:50:00+09:00'
    await opener(page).click()
    await expect(alert(page)).toHaveText(STALE)
    await expect(run(page)).toHaveCount(0)
    await back(page).click()
    await expect(opener(page)).toHaveAccessibleDescription(ENDED)
    await expect(title(page)).toBeFocused()
    expect(fake.closes).toEqual([])
  })

  test('여는 사이 다른 사람이 폐강했으면 알리고 화면을 다시 읽는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    fake.now.set('k9', { cancelledAt: '2027-01-12T19:21:00+09:00', confirmedCount: 0, waitingCount: 0 })
    await opener(page).click()
    await expect(alert(page)).toHaveText(STALE)
    await back(page).click()
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    await expect(row(page, '리커버리 요가')).toContainText('폐강')
    expect(fake.closes).toEqual([])
  })

  test('정지 센터의 직원에게는 막고 까닭을 잇는다', async ({ page, server }) => {
    serveClose(server)
    await openAsHead(page, server, { path: classPath('k9'), suspended: true })
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page)).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    await opener(page).click({ force: true })
    await expect(dialog(page)).toHaveCount(0)
    await resize(page, 768)
    await more(page).click()
    await expect(opener(page)).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    await opener(page).click({ force: true })
    await expect(dialog(page)).toHaveCount(0)
  })

  test('새로 읽지 못했으면 막고 까닭을 잇는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    fake.answers.info = unavailable
    await button(page, '수업 상세 다시 읽기').click()
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page)).toHaveAccessibleDescription(/최신이 아닐 수 있어요/)
  })

  test('수업 관리가 없는 코치에게는 폐강도 더보기도 없다', async ({ page, server }) => {
    const permissions = ['member_read', 'schedule_read', 'roster_read', 'attendance_write', 'booking_manage'] as const
    serveClose(server, { permissions: [...permissions] })
    await openAsCoach(page, server, [...permissions], { path: classPath('k9') })
    for (const width of [1440, 768]) {
      await resize(page, width)
      await expect(roster(page)).toContainText(NAME)
      await expect(opener(page)).toHaveCount(0)
      await expect(more(page)).toHaveCount(0)
    }
  })
})

test.describe('모르는 것과 바뀐 것', () => {
  test('명단 권한이 없는 코치는 수업 정보의 인원으로 확인하고 명단을 부르지 않는다', async ({ page, server }) => {
    const permissions = ['schedule_read', 'class_manage'] as const
    const fake = serveClose(server, { permissions: [...permissions] })
    await openAsCoach(page, server, [...permissions], { path: classPath('k9') })
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 8명, 대기 2명'))
    await look(page, ALL_WIDTHS)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    expect(fake.count('roster')).toBe(0)
    expect(fake.closes).toHaveLength(1)
  })

  test('수업 정보를 읽지 못해도 명단의 인원으로 폐강할 수 있다. 이름은 말하지 않는다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.answers.info = unavailable
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(page.getByText('명단은 계속 쓸 수 있어요.')).toBeVisible()
    await look(page, ALL_WIDTHS)
    await resize(page, 768)
    await more(page).click()
    await expect(menu(page)).toHaveText('폐강')
    await look(page, [768])
    await opener(page).click()
    await expect(facts(page)).toHaveText('수업2027-01-12(화) 21:00~21:50인원확정 8명, 대기 2명이 창을 연 때의 인원이에요.')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes).toHaveLength(1)
  })

  test('여는 때 읽는 동안에는 실행이 없고, 읽지 못하면 그 자리에서 다시 읽는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    const slow = held(unavailable)
    fake.answers.info = slow.answer
    fake.answers.roster = unavailable
    await opener(page).click()
    await expect(dialog(page).getByRole('status')).toHaveText('수업 정보를 불러오고 있어요')
    await expect(run(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    slow.release()
    await expect(alert(page)).toHaveText('수업 정보를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await look(page, ALL_WIDTHS)
    Object.assign(fake.answers, fake.usual)
    await button(page, '다시 시도').click()
    await expect(run(page)).toBeVisible()
  })

  test('닫았다 다시 연 창에 앞의 늦은 답이 와도 보인 인원이 바뀌지 않는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    const slow = held(fake.usual.roster)
    fake.answers.roster = slow.answer
    await opener(page).click()
    await expect(dialog(page).getByRole('status')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    fake.answers.roster = fake.usual.roster
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 8명, 대기 2명'))
    // 앞의 답에는 다른 인원이 들어 있다.
    fake.now.set('k9', { confirmedCount: 3, waitingCount: 0 })
    const answered = page.waitForResponse((response) => response.url().endsWith('/roster'))
    slow.release()
    await (await answered).finished()
    await page.waitForTimeout(300)
    await expect(facts(page)).toHaveText(FACTS('확정 8명, 대기 2명'))
  })

  test('닫은 뒤나 다른 수업으로 옮긴 뒤에 온 답은 버린다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    const slow = held(fake.usual.info)
    fake.answers.info = slow.answer
    await opener(page).click()
    await expect(dialog(page).getByRole('status')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(opener(page)).toBeFocused()
    fake.answers.info = fake.usual.info
    fake.now.set('k9', { confirmedCount: 3, waitingCount: 0 })
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 3명, 대기 0명'))
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await row(page, '저녁 리포머 밸런스').click()
    await expect(title(page)).toHaveText('저녁 리포머 밸런스')
    const answered = page.waitForResponse((response) => response.url().endsWith('classIds=k9'))
    slow.release()
    await answered
    await expect(dialog(page)).toHaveCount(0)
    await opener(page).click()
    await expect(facts(page)).toContainText('저녁 리포머 밸런스2027-01-12(화) 19:00~19:50')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes.map(({ classId }) => classId)).toEqual(['k7'])
  })

  test('창을 연 채 뒤로 가 다른 수업이 되면 창이 남지 않고, 다시 열면 그 수업이다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await row(page, '리커버리 요가').click()
    await expect(title(page)).toHaveText('리커버리 요가')
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    await page.goBack()
    await expect(title(page)).toHaveText('저녁 리포머 밸런스')
    await expect(dialog(page)).toHaveCount(0)
    await opener(page).click()
    await expect(facts(page)).toContainText('저녁 리포머 밸런스')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.closes.map(({ classId }) => classId)).toEqual(['k7'])
  })

  test('창을 여는 사이 화면을 떠났으면 늦은 거절로 권한을 다시 확인하거나 되돌아가지 않는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: `/centers/c1/classes${DAY}` })
    await row(page, '리커버리 요가').click()
    await expect(opener(page)).toBeVisible()
    const slow = held(denied)
    fake.answers.info = slow.answer
    await opener(page).click()
    await expect(dialog(page).getByRole('status')).toBeVisible()
    await page.goBack()
    const nothing = page.getByText('수업을 골라 주세요')
    await expect(nothing).toBeVisible()
    const before = server.calls().length
    const answered = page.waitForResponse((response) => response.url().endsWith('classIds=k9'))
    slow.release()
    await answered
    await page.waitForTimeout(300)
    await expect(nothing).toBeVisible()
    await expect(page).toHaveURL(`/centers/c1/classes${DAY}`)
    await expect(page.getByText('권한을 다시 확인했어요')).toHaveCount(0)
    expect(server.calls()).toHaveLength(before)
  })

  test('화면을 연 뒤 수업 이름이 바뀌었으면 창에는 새 이름을 보인다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    fake.now.set('k9', { title: '밤 스트레칭' })
    await opener(page).click()
    await expect(facts(page)).toHaveText(FACTS('확정 8명, 대기 2명').replace('리커버리 요가', '밤 스트레칭'))
  })

  test('일시 장애면 같은 요청으로 다시 보낸다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.closeReply = unavailable
    await openAsHead(page, server, { path: classPath('k9') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    await drawn(dialog(page))
    await holdClock(page)
    await run(page).click()
    await passUntil(page, () => fake.closes, 3)
    await expect(alert(page)).toHaveText('잠시 문제가 생겼어요폐강하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await page.clock.resume()
    fake.closeReply = null
    await button(page, '다시 시도').click()
    await expect(toast(page)).toBeVisible()
    expect(new Set(fake.closes.map(({ body }) => body.requestId)).size).toBe(1)
  })

  test('AW-22 close-unknown: 결과를 모르면 폐강만 막고, 다시 읽어 폐강돼 있으면 그렇게 알린다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.closeReply = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await run(page).click()
    await expect(alert(page)).toHaveText(
      '폐강됐는지 확인하지 못했어요다시 폐강하지 마세요. 수업 상태를 확인해 보고, 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    await look(page, ALL_WIDTHS)
    expect(server.bodies('commandResult')[0]).toMatchObject({ operation: 'cancel_class', input: { classId: 'k7' } })
    await back(page).click()
    await expect(title(page)).toBeFocused()
    await expect(detail(page).getByText(LOST)).toBeVisible()
    await expect(opener(page)).toHaveAccessibleDescription(LOST)
    await expect(cancelButton(page)).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
    await rowsSettle(page)
    await button(page, `${NAME} 출석`).click()
    await expect.poll(() => fake.sent.length).toBe(1)
    // 다른 수업의 폐강은 막지 않는다.
    await row(page, '리커버리 요가').click()
    await expect(title(page)).toHaveText('리커버리 요가')
    await expect(opener(page)).not.toHaveAttribute('aria-disabled')
    await row(page, '저녁 리포머 밸런스').click()
    await expect(opener(page)).toHaveAccessibleDescription(LOST)
    fake.now.set('k7', { cancelledAt: '2027-01-12T19:21:00+09:00', confirmedCount: 0 })
    await button(page, '수업 상세 다시 읽기').click()
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    await expect(detail(page).getByText(LOST)).toHaveCount(0)
  })

  test('응답을 받지 못했어도 물어서 끝난 것을 알면 폐강한 것으로 마친다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.closeReply = (route) => {
      fake.now.set('k9', { cancelledAt: '2027-01-12T19:21:00+09:00', confirmedCount: 0, waitingCount: 0 })
      return disconnect(route)
    }
    server.always('commandResult', DONE)
    await openAsHead(page, server, { path: classPath('k9') })
    await opener(page).click()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    expect(fake.closes).toHaveLength(1)
  })
})

test.describe('출석, 대리 취소와 함께', () => {
  test('출석을 하나라도 저장하는 동안에는 막고, 끝나면 풀린다', async ({ page, server }) => {
    const fake = serveClose(server)
    const slow = held(fake.save)
    fake.replies.set('k7-b7', slow.answer)
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(opener(page)).toBeVisible()
    await rowsSettle(page)
    await button(page, '한예제 출석').click()
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page)).toHaveAccessibleDescription(SAVING)
    await opener(page).click({ force: true })
    await expect(dialog(page)).toHaveCount(0)
    slow.release()
    await expect(opener(page)).not.toHaveAttribute('aria-disabled')
  })

  test('대리 취소를 보내고 돌아온 화면에서는 끝날 때까지 폐강을 막는다', async ({ page, server }) => {
    const fake = serveClose(server)
    const slow = held(fake.cancel)
    fake.cancelReplies.set('k7-b5', slow.answer)
    await openAsHead(page, server, { path: `/centers/c1/classes${DAY}` })
    await row(page, '저녁 리포머 밸런스').click()
    await cancelButton(page).click()
    await page.getByRole('dialog', { name: '예약 대리 취소' }).getByRole('button', { name: '예약 취소', exact: true }).click()
    await expect.poll(() => fake.cancels.length).toBe(1)
    await page.goBack()
    await leaveTo(page, page.getByText('수업을 골라 주세요'), '처리 중인 일이 있어요')
    await row(page, '저녁 리포머 밸런스').click()
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page)).toHaveAccessibleDescription('대리 취소를 하는 동안에는 폐강할 수 없어요.')
    slow.release()
    await expect(opener(page)).not.toHaveAttribute('aria-disabled')
    await opener(page).click()
    await expect(facts(page)).toContainText('확정 7명, 대기 0명')
  })

  test('폐강을 보내는 중에 나갔다 돌아오면 모두 막혀 있고, 끝나면 알리고 폐강으로 바뀐다', async ({ page, server }) => {
    const fake = serveClose(server)
    const slow = held(fake.close)
    fake.closeReply = slow.answer
    await openAsHead(page, server, { path: `/centers/c1/classes${DAY}` })
    await row(page, '저녁 리포머 밸런스').click()
    await opener(page).click()
    await run(page).click()
    await expect.poll(() => fake.closes.length).toBe(1)
    await page.goBack()
    await leaveTo(page, page.getByText('수업을 골라 주세요'), '처리 중인 일이 있어요')
    await row(page, '저녁 리포머 밸런스').click()
    await expect(opener(page)).toHaveAttribute('aria-busy', 'true')
    for (const target of [opener(page), cancelButton(page), button(page, `${NAME} 출석`)]) {
      await expect(target).toHaveAttribute('aria-disabled', 'true')
      await expect(target).toHaveAccessibleDescription(CLOSING)
    }
    await rowsSettle(page)
    await button(page, `${NAME} 출석`).click({ force: true })
    await cancelButton(page).click({ force: true })
    await opener(page).click({ force: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    slow.release()
    await expect(page.getByRole('status').filter({ hasText: '앞서 보낸 것이 처리됐어요' })).toContainText('저녁 리포머 밸런스 · 수업을 폐강했어요')
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    await expect(roster(page)).toContainText('폐강해서 예약이 모두 취소됐어요')
    await expect(row(page, '저녁 리포머 밸런스')).toContainText('폐강')
    expect(fake.sent).toEqual([])
    expect(fake.closes).toHaveLength(1)
  })

  test('나갔다 돌아온 사이 폐강이 거절되면 새로 읽은 뒤에 푼다', async ({ page, server }) => {
    const fake = serveClose(server)
    const slow = held(changed)
    fake.closeReply = slow.answer
    await openAsHead(page, server, { path: `/centers/c1/classes${DAY}` })
    await row(page, '저녁 리포머 밸런스').click()
    await opener(page).click()
    await run(page).click()
    await expect.poll(() => fake.closes.length).toBe(1)
    await page.goBack()
    await leaveTo(page, page.getByText('수업을 골라 주세요'), '처리 중인 일이 있어요')
    await row(page, '저녁 리포머 밸런스').click()
    await expect(opener(page)).toHaveAttribute('aria-busy', 'true')
    const info = held(fake.usual.info)
    fake.answers.info = info.answer
    fake.cancelled.add('k7-b1')
    const before = fake.count('info')
    slow.release()
    await expect.poll(() => fake.count('info')).toBeGreaterThan(before)
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    info.release()
    await expect(opener(page)).not.toHaveAttribute('aria-disabled')
    await expect(roster(page).getByText('7/8명')).toBeVisible()
  })

  test('폐강을 마치고 새 수업 정보가 오기 전에는 출석, 대리 취소, 폐강을 받지 않는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    const [info, people] = [held(fake.usual.info), held(fake.usual.roster)]
    fake.answers.info = info.answer
    fake.answers.roster = people.answer
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    for (const target of [opener(page), cancelButton(page), button(page, `${NAME} 출석`)]) {
      await expect(target).toHaveAttribute('aria-disabled', 'true')
      await expect(target).toHaveAccessibleDescription(CLOSING)
    }
    info.release()
    people.release()
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    expect(fake.sent).toEqual([])
  })

  test('폐강을 마치고 새 수업 정보를 읽지 못하면 기다리기를 그만두고, 최신이 아닐 수 있다고 막는다', async ({ page, server }) => {
    const fake = serveClose(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    fake.answers.info = unavailable
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(opener(page)).toHaveAccessibleDescription(/최신이 아닐 수 있어요/)
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page)).not.toHaveAttribute('aria-busy')
    await expect(detail(page).getByText(CLOSING)).toHaveCount(0)
    fake.answers.info = fake.usual.info
    await button(page, '수업 상세 다시 읽기').click()
    await expect(opener(page)).toHaveAccessibleDescription(ALREADY)
    expect(fake.closes).toHaveLength(1)
  })

  test('회원 상세의 예약도 폐강 뒤에는 취소됨이다', async ({ page, server }) => {
    serveClose(server)
    await openAsHead(page, server, { path: '/centers/c1/members/m6' })
    const own = page.getByRole('region', { name: '회원 상세' }).getByRole('listitem').filter({ hasText: '저녁 리포머 밸런스' }).first()
    await expect(own.getByRole('button', { name: /대리 취소$/ })).toBeVisible()
    await own.getByRole('link', { name: /수업 보기$/ }).click()
    await opener(page).click()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await page.goBack()
    await expect(own).toContainText('취소됨')
    await expect(own.getByRole('button', { name: /대리 취소$/ })).toHaveCount(0)
  })
})

test.describe('창이 열린 사이의 정지, 권한, 센터, 계정', () => {
  test('정지됐으면 알리고, 정지인지 모르는 채 닫으면 창 밖에서 다시 확인할 때까지 모두 막는다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.closeReply = changed
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    server.next('centers', unavailable)
    await run(page).click()
    await expect(alert(page)).toHaveText('센터 상태를 확인하지 못했어요폐강하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인')
    await back(page).click()
    const outside = detail(page).getByRole('alert')
    await expect(outside).toContainText('센터 상태를 확인하지 못했어요')
    for (const target of [opener(page), cancelButton(page), button(page, '최가상 출석')]) {
      await expect(target).toHaveAttribute('aria-disabled', 'true')
      await expect(target).toHaveAccessibleDescription(/센터 상태를 확인하지 못했어요/)
    }
    await look(page, ALL_WIDTHS)
    server.use({ ...COACH, role: 'head', centers: [{ ...center('head'), centerStatus: 'suspended' }] } as never)
    await button(page, '다시 확인').click()
    await expect(outside).toHaveCount(0)
    await expect(opener(page)).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
  })

  test('보내는 사이 정지됐으면 폐강하지 않았다고 알리고 버튼을 막는다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.closeReply = changed
    await openAsHead(page, server, { path: classPath('k9') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    server.use({ ...COACH, role: 'head', centers: [{ ...center('head'), centerStatus: 'suspended' }] } as never)
    await run(page).click()
    await expect(alert(page)).toHaveText('그사이 센터가 정지됐어요폐강하지 않았어요. 정지가 풀리면 다시 폐강해 주세요.')
    await look(page, ALL_WIDTHS)
    await back(page).click()
    await expect(opener(page)).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    await expect(opener(page)).toBeFocused()
  })

  for (const when of ['창을 열 때', '보낼 때'] as const) {
    test(`권한이 없어졌으면 다시 확인하고 버튼 없이 그 수업을 다시 연다: ${when}`, async ({ page, server }) => {
      const before = ['schedule_read', 'roster_read', 'class_manage'] as const
      const fake = serveClose(server, { permissions: [...before] })
      await openAsCoach(page, server, [...before], { path: classPath('k9') })
      await expect(opener(page)).toBeVisible()
      const lose = () => server.use({ ...COACH, centers: [{ ...center('coach', ['schedule_read', 'roster_read']), version: 2 }] })
      if (when === '창을 열 때') {
        lose()
        fake.answers.roster = (route) => {
          fake.answers.roster = fake.usual.roster
          return denied(route)
        }
        await opener(page).click()
      } else {
        await opener(page).click()
        await expect(run(page)).toBeVisible()
        lose()
        fake.closeReply = denied
        await run(page).click()
      }
      await expect(page.getByRole('status').filter({ hasText: '수업을 폐강하지 못해 권한을 다시 확인했어요' })).toBeVisible()
      await expect(page).toHaveURL(classPath('k9'))
      await expect(roster(page)).toContainText(NAME)
      await expect(opener(page)).toHaveCount(0)
      await expect(dialog(page)).toHaveCount(0)
    })
  }

  test('여는 조회를 기다리다 센터를 바꾸면 늦은 답으로 아무것도 하지 않는다', async ({ page, server }) => {
    const fake = serveClose(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    const slow = held(fake.usual.info)
    fake.answers.info = slow.answer
    await opener(page).click()
    await expect(dialog(page).getByRole('status')).toBeVisible()
    await page.keyboard.press('Escape')
    const picker = await openSwitch(page, staffCenter('c1'))
    await picker.getByRole('button', { name: /가상 센터 c2/ }).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    const answered = page.waitForResponse((response) => response.url().endsWith('classIds=k9')).catch(() => null)
    slow.release()
    await Promise.race([answered, page.waitForTimeout(500)])
    await expect(dialog(page)).toHaveCount(0)
    expect(fake.closes).toEqual([])
  })

  test('계정을 바꾸면 앞 계정이 모르던 폐강의 결과를 새 계정에 보이지 않는다', async ({ page, server }) => {
    const fake = serveClose(server)
    fake.closeReply = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: classPath('k9') })
    await opener(page).click()
    await run(page).click()
    await expect(alert(page)).toContainText('폐강됐는지 확인하지 못했어요')
    await back(page).click()
    await expect(detail(page).getByText(LOST)).toBeVisible()
    await logOut(page)
    await expect(button(page, '로그인')).toBeVisible()
    await expect(page.getByText(LOST)).toHaveCount(0)
    await expect(dialog(page)).toHaveCount(0)
  })
})
