import type { Locator, Page } from '@playwright/test'
import type { AdminClassListSuccess, PlatformCenterSuccess, RosterSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, COACH, disconnect, HEAD, reject, succeed } from './fake/auth'
import { openSwitch, staffCenter } from './fake/centers'
import { adminClass, classList, FULL, held, rosterOf, serveAttendance, TEN, WEEK } from './fake/classes'
import { serveClose } from './fake/close'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo } from './fake/frame'
import { button } from './fake/login'
import { booking, personOf, useMembers } from './fake/members'
import { drawn, pressTwice } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-22의 출석 체크와 정정(4-1). 진행 중 수업 k7은 이샘플 출석, 강예시 결석, 다섯째부터 확인 전이다.
test.use({ workScreens: true })

const LIST = '/centers/c1/classes'
const DAY = '?date=2027-01-12&view=day'
const LIVE_PATH = `${LIST}/k7${DAY}`
const TEN_PATH = `${LIST}/k14${DAY}`
const changed = reject(409, 'STATE_CHANGED')
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const NOT_SAVED = '저장하지 않았어요. 지금 값을 확인해 주세요.'
const TAKEN = '그사이 출석이 바뀌었어요다른 사람이 먼저 체크해 명단을 다시 읽었어요. 지금 값을 확인해 주세요.'
const CHANGED = '지금은 체크할 수 없는 예약이에요그사이 예약이 바뀌어 명단을 다시 읽었어요.'
/** 저장하지 못한 채 명단에서 빠진 사람의 자리에 남는 한 줄 */
const dropped = (name: string) => `${name} 님은 명단에서 빠졌어요. 출석을 저장하지 않았어요.`
/** 저장됐는지 모르는 채 명단에서 빠진 사람의 자리에 남는 한 줄 */
const droppedUnsure = (name: string) => `${name} 님은 명단에서 빠졌어요. 출석이 저장됐는지 확인하지 못했어요.`
const UNSURE = '저장됐는지 확인하지 못했어요. 다시 누르지 말고 명단을 다시 읽어 확인해 주세요.'

const roster = (page: Page) => page.getByRole('region', { name: '명단' })
const line = (page: Page, name: string) => roster(page).getByRole('listitem').filter({ has: page.getByRole('group', { name: `${name} 출석` }) })
const mark = (page: Page, name: string, value: '출석' | '결석') => button(page, `${name} ${value}`)
const state = (page: Page, name: string) => line(page, name).getByRole('group')
const tally = (page: Page) => roster(page).getByRole('list', { name: '출석 현황' })
/** 왼쪽 일정에 있는 이 수업의 줄과 일정을 읽은 횟수 */
const liveRow = (page: Page) => page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: '저녁 리포머 밸런스' })
const LIST_READ = '2027-01-12~2027-01-13'
const reload = (page: Page) => button(page, '수업 상세 다시 읽기')
const dialog = (page: Page) => page.getByRole('dialog')
const reason = (page: Page) => dialog(page).getByRole('textbox', { name: /^사유/ })
const expectNow = (page: Page, name: string, now: string) =>
  expect(state(page, name)).toHaveAccessibleName(`${name} 출석, 지금 ${now}`)
/** 명단이 드러나거나 줄이 밀린 뒤 누른 것을 받지 않는 0.5초를 넘긴다. 창을 닫거나 look으로 크기를 바꾼 뒤에 명단의 버튼을 누를 때도 부른다. */
const rowsSettle = (page: Page) => page.waitForTimeout(600)
/** 명단이 나온 뒤 0.5초를 넘긴다. 화면을 열고 명단의 버튼을 누르기 전에 부른다. */
async function rosterSettles(page: Page) {
  await roster(page).getByRole('group').first().waitFor()
  await rowsSettle(page)
}
/**
 * 명단이나 창이 나온 뒤 1초를 넘긴다. 그 전에는 같은 자리(40px 안)를 0.5초 쉬지 않고 이어 누른 것을 받지 않는다.
 * 여러 줄을 쉬지 않고 누르는데 자리가 겹칠 수 있으면 누르기 전에 부른다. rowsSettle만으로는 PC가 빠를수록 걸린다.
 */
const passSecond = (page: Page) => page.waitForTimeout(1_100)
/** 지금 바꾼 배치를 화면에 그릴 때까지 기다린다. */
const painted = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve)))))
/** 버튼을 스크롤하지 않고 자리로 누른다. */
async function tap(page: Page, name: string, value: '출석' | '결석') {
  const { x, y, width, height } = (await mark(page, name, value).boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2)
}

test.describe('이어 누르기', () => {
  test('360에서 열 명을 이어 눌러 요청이 정확히 열 번이고 마지막 화면이 서버와 같다', async ({ page, server }) => {
    const fake = serveAttendance(server, [TEN])
    const saves = held(fake.save)
    const ids = Array.from({ length: 10 }, (_, index) => `k14-b${index + 1}`)
    for (const id of ids) fake.replies.set(id, saves.answer)
    await page.setViewportSize({ width: 360, height: 900 })
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await expect(tally(page)).toHaveText('● 출석 0명✕ 결석 0명○ 확인 전 10명')
    const groups = roster(page).getByRole('group')
    for (let index = 0; index < 10; index += 1) {
      // 셋째마다 결석이다.
      const target = groups.nth(index).getByRole('button').nth(index % 3 === 2 ? 1 : 0)
      const { x, y } = (await target.boundingBox())!
      await page.mouse.click(x + 30, y + 20)
    }
    await expect(roster(page).locator('[role=group][aria-busy=true]')).toHaveCount(10)
    // 보낸 값을 성공처럼 먼저 보이지 않는다.
    await expect(roster(page).locator('[aria-pressed=true]')).toHaveCount(0)
    await expect(tally(page)).toHaveText('● 출석 0명✕ 결석 0명○ 확인 전 10명')
    saves.release()
    await expect(tally(page)).toHaveText('● 출석 7명✕ 결석 3명○ 확인 전 0명')
    await expect(roster(page).locator('[aria-busy=true]')).toHaveCount(0)
    expect(fake.sent.map(({ bookingId }) => bookingId)).toEqual(ids)
    expect(fake.sent.map(({ body }) => body.attendance)).toEqual(ids.map((_, index) => (index % 3 === 2 ? 'absent' : 'present')))
    expect(new Set(fake.sent.map(({ body }) => body.requestId)).size).toBe(10)
    const shown = await groups.evaluateAll((all) => all.map((it) => it.querySelector('[aria-pressed=true]')?.textContent))
    expect(shown).toEqual(ids.map((id) => (fake.marks.get(id) === 'absent' ? '✕결석' : '●출석')))
  })

  test('같은 줄의 출석과 결석을 이어 누르면 먼저 누른 것 하나만 나가고, 끝난 뒤에는 바로 고칠 수 있다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const saves = held(fake.save)
    fake.replies.set('k7-b7', saves.answer)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await tap(page, '한예제', '출석')
    await tap(page, '한예제', '결석')
    await expect(mark(page, '한예제', '결석')).toHaveAttribute('aria-disabled', 'true')
    saves.release()
    await expectNow(page, '한예제', '출석')
    expect(fake.sent).toHaveLength(1)
    // 지금 값과 같은 버튼은 누를 수 없다.
    await tap(page, '한예제', '출석')
    await tap(page, '한예제', '결석')
    await expectNow(page, '한예제', '결석')
    expect(fake.sent.map(({ body }) => body.attendance)).toEqual(['present', 'absent'])
  })

  test('나중에 누른 줄의 답이 먼저 와도 줄마다 자기 답을 기다린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const first = held(fake.save)
    fake.replies.set('k7-b7', first.answer)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await tap(page, '한예제', '출석')
    await tap(page, '허보기', '결석')
    await expectNow(page, '허보기', '결석')
    await expect(state(page, '한예제')).toHaveAttribute('aria-busy', 'true')
    await expectNow(page, '한예제', '확인 전')
    first.release()
    await expectNow(page, '한예제', '출석')
    await expectNow(page, '허보기', '결석')
  })
})

test.describe('명단 다시 읽기', () => {
  test('늦으면 그 줄만 저장 중으로 남고, 먼저 보낸 명단의 늦은 답이 뒤의 값을 덮지 않는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await expectNow(page, '한예제', '확인 전')
    const slow = held(fake.usual.roster)
    fake.answers.roster = slow.answer
    await tap(page, '한예제', '출석')
    await expect.poll(() => fake.count('roster')).toBe(2)
    await expect(state(page, '한예제')).toHaveAttribute('aria-busy', 'true')
    await expectNow(page, '한예제', '확인 전')
    // 화면을 막지 않아 다른 줄을 이어서 누른다.
    await expect(roster(page).locator('xpath=ancestor::*[@inert]')).toHaveCount(0)
    fake.answers.roster = fake.usual.roster
    await tap(page, '허보기', '출석')
    await expectNow(page, '허보기', '출석')
    await expectNow(page, '한예제', '출석')
    // 붙들었던 첫 명단에는 허보기의 값이 없었던 것으로 답한다.
    fake.marks.delete('k7-b8')
    slow.release()
    await page.waitForLoadState('networkidle')
    await expectNow(page, '허보기', '출석')
    expect(fake.sent).toHaveLength(2)
  })

  test('실패하면 앞 값을 둔 채 누른 줄에 알리고 모두 막는다. 그 자리에서 다시 읽는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await expectNow(page, '한예제', '확인 전')
    fake.answers.roster = unavailable
    await tap(page, '한예제', '출석')
    await expect(line(page, '한예제').getByRole('alert')).toHaveText('저장했지만 명단을 새로 읽지 못했어요.다시 읽기')
    await expectNow(page, '한예제', '확인 전')
    await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
    await expect(mark(page, '허보기', '출석')).toHaveAccessibleDescription(/새로 읽지 못했어요/)
    await tap(page, '허보기', '출석')
    await look(page, [360, 1440])
    await rowsSettle(page)
    fake.answers.roster = fake.usual.roster
    await button(page, '한예제 출석 다시 읽기').click()
    await expectNow(page, '한예제', '출석')
    await expect(mark(page, '한예제', '출석')).toBeFocused()
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
    expect(fake.sent).toHaveLength(1)
  })
})

test.describe('역할과 경우별 본문', () => {
  const id = { requestId: expect.any(String) }
  const bodies = (fake: ReturnType<typeof serveAttendance>) => fake.sent.map(({ body }) => body)

  test('직원은 첫 체크와 정정 모두 값과 R만 보낸다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
    await mark(page, '강예시', '출석').click()
    await expectNow(page, '강예시', '출석')
    await expect(dialog(page)).toHaveCount(0)
    expect(bodies(fake)).toStrictEqual([{ attendance: 'present', ...id }, { attendance: 'present', ...id }])
  })

  test('AW-22 fix: 앱 관리자는 첫 체크에 대조 값만, 정정에 사유까지 보낸다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
    expect(bodies(fake)).toStrictEqual([{ attendance: 'present', expectedAttendance: null, ...id }])

    await mark(page, '이샘플', '결석').click()
    await expect(dialog(page)).toHaveAccessibleName('출석을 바꿀까요?')
    await expect(dialog(page)).toContainText('회원이샘플출석출석에서 결석으로')
    await expect(reason(page)).toBeFocused()
    await look(page, ALL_WIDTHS)
    await button(page, '바꾸기').click()
    await expect(dialog(page).getByRole('alert')).toHaveText('사유를 적어 주세요.')
    await expect(reason(page)).toBeFocused()
    await reason(page).fill('  잘못 눌렀어요 ')
    await button(page, '바꾸기').click()
    await expect(dialog(page)).toHaveCount(0)
    await expectNow(page, '이샘플', '결석')
    await expect(mark(page, '이샘플', '결석')).toBeFocused()
    expect(bodies(fake).slice(1)).toStrictEqual([
      { attendance: 'absent', expectedAttendance: 'present', reason: '잘못 눌렀어요', ...id },
    ])
  })

  test('서버가 사유를 받지 않으면 사유 창으로 돌아가 새 요청으로 보낸다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b1', reject(400, 'INVALID_INPUT'))
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '이샘플', '결석').click()
    await reason(page).fill('첫 사유')
    await button(page, '바꾸기').click()
    await expect(dialog(page).getByRole('alert')).toHaveText('사유를 다시 적어 주세요저장하지 않았어요.')
    await expect(reason(page)).toBeFocused()
    fake.replies.delete('k7-b1')
    await reason(page).fill('둘째 사유')
    await button(page, '바꾸기').click()
    await expectNow(page, '이샘플', '결석')
    expect(bodies(fake)).toStrictEqual(
      ['첫 사유', '둘째 사유'].map((reason) => ({ attendance: 'absent', expectedAttendance: 'present', reason, ...id })),
    )
    expect(new Set(fake.sent.map(({ body }) => body.requestId)).size).toBe(2)
  })

  test('사유 창은 360에서도 가운데 작은 창이고, 여는 버튼을 두 번 누른 것이 창의 버튼을 누르지 않는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await page.setViewportSize({ width: 360, height: 760 })
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    // 창의 아래쪽 버튼이 놓이는 높이에 여는 버튼이 오게 한다.
    await mark(page, '이샘플', '결석').click()
    await drawn(dialog(page))
    const run = (await button(page, '바꾸기').boundingBox())!
    const box = (await dialog(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(16)
    expect(box.height).toBeLessThan(700)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await mark(page, '이샘플', '결석').evaluate((element, y) => {
      const spacer = document.createElement('div')
      spacer.style.height = `${y - element.getBoundingClientRect().top}px`
      element.closest('section')!.before(spacer)
    }, run.y)
    await rowsSettle(page)
    const own = (await mark(page, '이샘플', '결석').boundingBox())!
    await pressTwice(page, { x: own.x + own.width / 2, y: own.y + own.height / 2 }, 200)
    await expect(dialog(page)).toBeVisible()
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
    expect(fake.sent).toEqual([])
  })
})

test.describe('저장하지 못한 줄', () => {
  test('AW-22 save-fail: 같은 R로 세 번 보낸 뒤 그 줄에서 다시 시도한다. 다른 줄은 쓸 수 있다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', unavailable)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await expectNow(page, '한예제', '확인 전')
    await holdClock(page)
    await mark(page, '한예제', '출석').click()
    await passUntil(page, () => fake.sent, 3)
    const alert = line(page, '한예제').getByRole('alert')
    await expect(alert).toHaveText('저장하지 못했어요.다시 시도')
    await page.clock.resume()
    await look(page, ALL_WIDTHS)
    await rowsSettle(page)
    await mark(page, '허보기', '결석').click()
    await expectNow(page, '허보기', '결석')
    await expect(alert).toBeVisible()
    fake.replies.delete('k7-b7')
    await button(page, '한예제 출석 다시 시도').click()
    await expect(mark(page, '한예제', '출석')).toBeFocused()
    await expectNow(page, '한예제', '출석')
    await expect(alert).toHaveCount(0)
    const own = fake.sent.filter(({ bookingId }) => bookingId === 'k7-b7').map(({ body }) => body.requestId)
    expect([own.length, new Set(own).size]).toEqual([4, 1])
  })

  test('AW-22 save-unknown: 그 줄의 두 버튼만 막고 이유를 그 자리에 보인다. 다시 읽어도 막혀 있다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', disconnect)
    server.always('commandResult', UNKNOWN)
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    const alert = line(page, '한예제').getByRole('alert')
    await expect(alert).toHaveText(UNSURE)
    for (const value of ['출석', '결석'] as const) {
      await expect(mark(page, '한예제', value)).toHaveAttribute('aria-disabled', 'true')
      await expect(mark(page, '한예제', value)).toHaveAccessibleDescription(UNSURE)
      await tap(page, '한예제', value)
    }
    expect(server.bodies('commandResult')).toStrictEqual([
      {
        operation: 'set_attendance',
        centerId: 'c1',
        input: { bookingId: 'k7-b7', attendance: 'present', expectedAttendance: null },
        requestId: fake.sent[0]!.body.requestId,
      },
    ])
    await look(page, ALL_WIDTHS)
    await rowsSettle(page)
    await mark(page, '허보기', '출석').click()
    await expectNow(page, '허보기', '출석')
    // 실제로는 저장됐던 때다. 새로 읽은 값은 보이되 화면이 성공이라고 말하지 않는다.
    fake.marks.set('k7-b7', 'present')
    await reload(page).click()
    await expectNow(page, '한예제', '출석')
    await expect(alert).toHaveText(UNSURE)
    expect(fake.sent).toHaveLength(2)
  })

  test('응답이 끊겨도 물어본 결과가 완료면 새로 읽은 값을 보인다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', (route) => {
      fake.marks.set('k7-b7', 'present')
      return disconnect(route)
    })
    server.always('commandResult', DONE)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
    expect(fake.sent).toHaveLength(1)
  })
})

test.describe('그사이 바뀜', () => {
  test('AW-22 save-changed: 예약이 취소됐으면 줄이 빠지고 명단 위와 그 자리에 알린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', (route) => {
      fake.cancelled.add('k7-b7')
      return changed(route)
    })
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expect(roster(page).getByRole('alert')).toHaveText([CHANGED, dropped('한예제')])
    await expect(line(page, '한예제')).toHaveCount(0)
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    await expect(tally(page)).toHaveText('● 출석 3명✕ 결석 1명○ 확인 전 3명')
    // 있던 자리에 버튼 없이 남는다.
    const rows = roster(page).getByRole('listitem').filter({ hasText: /박견본|한예제|허보기/ })
    await expect(rows.nth(-2)).toHaveText(dropped('한예제'))
    await expect(rows.nth(-1)).toContainText('허보기')
    await expect(rows.nth(-2).getByRole('button')).toHaveCount(0)
    // 출석은 일정을 다시 읽히지 않는다. 새 명단의 인원이 달라져 일정을 한 번 더 읽는다.
    await expect(liveRow(page)).toContainText('7/8명')
    expect(fake.count(LIST_READ)).toBe(2)
    await look(page, ALL_WIDTHS)
    await reload(page).click()
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
  })

  test('손으로 다시 읽은 명단의 인원이 다르면 일정도 맞춘다. 처음 읽던 일정의 늦은 옛 답은 버린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const old = held(succeed<AdminClassListSuccess>(classList(WEEK)))
    fake.answers.list = old.answer
    await openAsHead(page, server, { path: LIVE_PATH })
    await expect(line(page, '한예제')).toBeVisible()
    fake.answers.list = fake.usual.list
    fake.cancelled.add('k7-b7')
    await reload(page).click()
    await expect(line(page, '한예제')).toHaveCount(0)
    await expect(liveRow(page)).toContainText('7/8명')
    old.release()
    await page.waitForLoadState('networkidle')
    await expect(liveRow(page)).toContainText('7/8명')
    // 다 읽어 둔 일정도 한 번 더 읽어 맞춘다.
    const reads = fake.count(LIST_READ)
    fake.cancelled.add('k7-b8')
    await reload(page).click()
    await expect(liveRow(page)).toContainText('6/8명')
    expect(fake.count(LIST_READ)).toBe(reads + 1)
  })

  test('일정을 읽지 못해 다시 시도하는 중에 명단의 인원이 바뀌어도, 늦게 온 옛 답이 남지 않는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.answers.list = reject(503, 'TEMPORARILY_UNAVAILABLE')
    await openAsHead(page, server, { path: LIVE_PATH })
    await expect(line(page, '한예제')).toBeVisible()
    const old = held(succeed<AdminClassListSuccess>(classList(WEEK)))
    fake.answers.list = old.answer
    await button(page, '다시 시도').click()
    await expect.poll(() => fake.count(LIST_READ)).toBe(2)
    fake.answers.list = fake.usual.list
    fake.cancelled.add('k7-b7')
    await reload(page).click()
    await expect(line(page, '한예제')).toHaveCount(0)
    await expect(liveRow(page)).toContainText('7/8명')
    old.release()
    await page.waitForLoadState('networkidle')
    await expect(liveRow(page)).toContainText('7/8명')
    expect(fake.count(LIST_READ)).toBe(3)
  })

  test('확정은 그대로고 대기만 줄어도 일정의 대기 인원을 맞춘다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await openAsHead(page, server, { path: `/centers/c1/classes/${FULL.classId}?date=2027-01-12&view=day` })
    const row = page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: FULL.title })
    await expect(row).toContainText('대기 2/3명')
    await expect(roster(page).getByText('조예시')).toBeVisible()
    // 다른 화면에서 대기 하나가 취소됐다.
    const now = { ...FULL, waitingCount: 1 }
    fake.answers.list = succeed<AdminClassListSuccess>(classList([now]))
    fake.answers.roster = succeed<RosterSuccess>(rosterOf(now))
    await reload(page).click()
    await expect(roster(page).getByText('조예시')).toHaveCount(0)
    await expect(row).toContainText('대기 1/3명')
    await expect(row).toContainText('8/8명')
    expect(fake.count(LIST_READ)).toBe(2)
  })

  test('저장하는 사이 다른 줄의 다시 읽기로 줄이 먼저 빠져도 거절을 알린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const late = held(changed)
    fake.replies.set('k7-b7', late.answer)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    fake.cancelled.add('k7-b7')
    await mark(page, '허보기', '출석').click()
    await expect(line(page, '한예제')).toHaveCount(0)
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
    late.release()
    await expect(roster(page).getByRole('alert')).toHaveText([CHANGED, dropped('한예제')])
  })

  test('360: 잇달아 빠진 두 사람이 화면 안의 제자리에 각각 남고, 아래 줄은 움직이지 않는다', async ({ page, server }) => {
    const fake = serveAttendance(server, [TEN])
    for (const id of ['k14-b9', 'k14-b8']) {
      fake.replies.set(id, (route) => {
        fake.cancelled.add(id)
        return changed(route)
      })
    }
    await page.setViewportSize({ width: 360, height: 640 })
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await mark(page, '문가상', '결석').scrollIntoViewIfNeeded()
    await tap(page, '노샘플', '출석')
    await expect(page.getByText(dropped('노샘플'))).toBeInViewport({ ratio: 1 })
    await rowsSettle(page)
    const last = (await mark(page, '문가상', '출석').boundingBox())!
    await tap(page, '허보기', '결석')
    await expect(page.getByText(dropped('허보기'))).toBeInViewport({ ratio: 1 })
    await expect(roster(page).getByRole('alert')).toHaveText([CHANGED, dropped('허보기'), dropped('노샘플')])
    expect(Math.abs((await mark(page, '문가상', '출석').boundingBox())!.y - last.y)).toBeLessThan(2)
    await expect(tally(page)).toHaveText('● 출석 0명✕ 결석 0명○ 확인 전 8명')
    // 다른 줄을 저장해 명단을 다시 읽어도 남고, 손으로 다시 읽으면 사라진다.
    await tap(page, '문가상', '출석')
    await expectNow(page, '문가상', '출석')
    await expect(roster(page).getByRole('alert')).toHaveCount(3)
    await reload(page).click()
    await expect(page.getByText('명단에서 빠졌어요')).toHaveCount(0)
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
  })

  test('결과를 모르는 사람이 명단에서 빠지면 그 자리에 확인하지 못했다고 남기고, 손으로 다시 읽으면 사라진다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', disconnect)
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expect(line(page, '한예제').getByRole('alert')).toHaveText(UNSURE)
    await rowsSettle(page)
    fake.cancelled.add('k7-b7')
    const below = (await state(page, '허보기').boundingBox())!.y
    await tap(page, '강예시', '출석')
    await expect(line(page, '한예제')).toHaveCount(0)
    const rows = roster(page).getByRole('listitem').filter({ hasText: /박견본|한예제|허보기/ })
    await expect(rows.nth(-2)).toHaveText(droppedUnsure('한예제'))
    await expect(rows.nth(-1)).toContainText('허보기')
    await expect(rows.nth(-2).getByRole('button')).toHaveCount(0)
    await expect(roster(page).getByRole('alert')).toHaveCount(1)
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    // 줄 안의 안내가 사라진 만큼만 올라온다.
    expect(below - (await state(page, '허보기').boundingBox())!.y).toBeLessThan(44)
    await look(page, ALL_WIDTHS)
    // 다른 줄을 저장해 명단을 다시 읽어도 남는다. 폭이 바뀐 바로 뒤라 0.5초를 넘기고 누른다.
    await rowsSettle(page)
    await tap(page, '강예시', '결석')
    await expectNow(page, '강예시', '결석')
    await expect(page.getByText(droppedUnsure('한예제'))).toBeVisible()
    await reload(page).click()
    await expect(page.getByText('명단에서 빠졌어요')).toHaveCount(0)
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
  })

  test('결과를 모르는 사람이 빠진 것을 손으로 다시 읽어 알아도 남기고, 다른 화면에 다녀오면 남지 않는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', disconnect)
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expect(line(page, '한예제').getByRole('alert')).toHaveText(UNSURE)
    fake.cancelled.add('k7-b7')
    await reload(page).click()
    await expect(page.getByText(droppedUnsure('한예제'))).toBeVisible()
    await page.getByRole('link', { name: '회원', exact: true }).first().click()
    await expect(roster(page)).toHaveCount(0)
    await page.goBack()
    await expectNow(page, '허보기', '확인 전')
    await expect(page.getByText('한예제')).toHaveCount(0)
  })

  test('한 명뿐이던 사람이 빠져도 이름을 남기고, 다른 화면에 다녀오면 남지 않는다', async ({ page, server }) => {
    const alone = { ...TEN, confirmedCount: 1 }
    const fake = serveAttendance(server, [alone])
    fake.replies.set('k14-b1', (route) => {
      fake.cancelled.add('k14-b1')
      return changed(route)
    })
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await mark(page, '이샘플', '출석').click()
    await expect(page.getByText(dropped('이샘플'))).toBeVisible()
    await expect(roster(page).getByText('확정 예약이 없어요')).toBeVisible()
    await look(page, [360, 1440])
    await page.getByRole('link', { name: '회원', exact: true }).first().click()
    await expect(roster(page)).toHaveCount(0)
    await page.goBack()
    await expect(roster(page).getByText('확정 예약이 없어요')).toBeVisible()
    await expect(page.getByText('이샘플')).toHaveCount(0)
  })

  test('센터를 바꿨다 돌아오면 빠진 사람의 이름이 남지 않는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    server.always('c1', succeed<PlatformCenterSuccess>({ ...staffCenter('c1'), phone: '', openingHours: '', description: '' }))
    fake.replies.set('k7-b7', (route) => {
      fake.cancelled.add('k7-b7')
      return changed(route)
    })
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expect(page.getByText(dropped('한예제'))).toBeVisible()
    for (const id of ['c2', 'c1']) {
      const now = staffCenter(id === 'c2' ? 'c1' : 'c2')
      await (await openSwitch(page, now)).getByRole('button', { name: `가상 센터 ${id}` }).click()
      await expect(page).toHaveURL(`/centers/${id}/classes`)
      await expect(page.getByText('명단에서 빠졌어요')).toHaveCount(0)
    }
    await page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: '저녁 리포머 밸런스' }).click()
    await expectNow(page, '허보기', '확인 전')
    await expect(page.getByText('한예제')).toHaveCount(0)
  })

  test('거절을 확인하는 사이 손으로 다시 읽어도 저장하지 않았다고 알린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', (route) => {
      fake.marks.set('k7-b7', 'present')
      return changed(route)
    })
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await expectNow(page, '한예제', '확인 전')
    const suspended = server.hold('centers')
    await tap(page, '한예제', '결석')
    await suspended.arrived
    const reads = fake.count('roster')
    await reload(page).click()
    await expect.poll(() => fake.count('roster')).toBe(reads + 1)
    await expectNow(page, '한예제', '출석')
    suspended.release()
    await expect(roster(page).getByRole('alert')).toHaveText([TAKEN, NOT_SAVED])
    // 알린 뒤에 다시 읽으면 거둔다.
    await reload(page).click()
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
  })

  test('AW-22 save-taken: 여러 줄을 누른 뒤 1초 쉬고 거절된 줄을 다시 누르면 나간다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const late = held((route) => {
      fake.marks.set('k7-b5', 'present')
      return changed(route)
    })
    fake.replies.set('k7-b5', late.answer)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    const name = '알렉산드라 마리아 가상로바'
    await tap(page, name, '결석')
    await tap(page, '한예제', '출석')
    await tap(page, '허보기', '출석')
    late.release()
    await expect(roster(page).getByRole('alert')).toHaveText([TAKEN, NOT_SAVED])
    await expect(line(page, name).getByRole('alert')).toHaveText(NOT_SAVED)
    await expectNow(page, name, '출석')
    await expectNow(page, '허보기', '출석')
    await look(page, ALL_WIDTHS)
    fake.replies.delete('k7-b5')
    // 이어 누른 것으로 보는 1초를 넘긴다.
    await page.waitForTimeout(1_100)
    await mark(page, name, '결석').click()
    await expectNow(page, name, '결석')
    // 거절된 줄을 모두 다시 저장했으므로 명단 위의 안내도 사라진다.
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
    const own = fake.sent.filter(({ bookingId }) => bookingId === 'k7-b5').map(({ body }) => body.requestId)
    expect(new Set(own).size).toBe(2)
  })

  test('AW-22 save-refix: 앱 관리자의 첫 체크가 정정으로 바뀌면 사유부터 새 요청으로 받는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    server.always('c1', succeed<PlatformCenterSuccess>({ ...staffCenter('c1'), phone: '', openingHours: '', description: '' }))
    fake.replies.set('k7-b7', (route) => {
      fake.marks.set('k7-b7', 'present')
      return changed(route)
    })
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '결석').click()
    await expect(dialog(page).getByRole('alert')).toHaveText(
      '그사이 다른 사람이 출석을 체크했어요저장하지 않았어요. 바꾸려면 지금 값을 확인하고 사유를 적어 주세요.',
    )
    await expect(dialog(page)).toContainText('출석에서 결석으로')
    await look(page, ALL_WIDTHS)
    expect(fake.sent).toHaveLength(1)
    fake.replies.delete('k7-b7')
    await reason(page).fill('결석이 맞아요')
    await button(page, '바꾸기').click()
    await expectNow(page, '한예제', '결석')
    const [first, second] = fake.sent.map(({ body }) => body)
    expect(first).toStrictEqual({ attendance: 'absent', expectedAttendance: null, requestId: expect.any(String) })
    expect(second).toStrictEqual({
      attendance: 'absent',
      expectedAttendance: 'present',
      reason: '결석이 맞아요',
      requestId: expect.any(String),
    })
    expect(second!.requestId).not.toBe(first!.requestId)
  })

  test('거절된 줄이 둘이면 둘 다 다시 저장해야 명단 위의 안내가 사라진다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    for (const id of ['k7-b7', 'k7-b8']) {
      fake.replies.set(id, (route) => {
        fake.marks.set(id, 'present')
        return changed(route)
      })
    }
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '결석').click()
    await expect(line(page, '한예제').getByRole('alert')).toBeVisible()
    await rowsSettle(page)
    await mark(page, '허보기', '결석').click()
    await expect(roster(page).getByRole('alert')).toHaveText([TAKEN, NOT_SAVED, NOT_SAVED])
    fake.replies.clear()
    // 이어 누른 것으로 보는 1초를 넘긴다.
    await page.waitForTimeout(1_100)
    await mark(page, '한예제', '결석').click()
    await expectNow(page, '한예제', '결석')
    await expect(roster(page).getByRole('alert')).toHaveText([TAKEN, NOT_SAVED])
    await rowsSettle(page)
    await mark(page, '허보기', '결석').click()
    await expectNow(page, '허보기', '결석')
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
  })

  test('두 줄이 함께 정정으로 바뀌면 창은 하나만 열고, 다른 줄은 명단 위와 그 줄에 알린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    server.always('c1', succeed<PlatformCenterSuccess>({ ...staffCenter('c1'), phone: '', openingHours: '', description: '' }))
    const late = held(changed)
    for (const id of ['k7-b7', 'k7-b8']) fake.replies.set(id, late.answer)
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await tap(page, '한예제', '결석')
    await tap(page, '허보기', '결석')
    await expect.poll(() => fake.sent.length).toBe(2)
    for (const id of ['k7-b7', 'k7-b8']) fake.marks.set(id, 'present')
    late.release()
    await expect(dialog(page).getByRole('alert')).toContainText('그사이 다른 사람이 출석을 체크했어요')
    // 창 뒤의 명단은 읽히지 않으므로 창을 닫고 본다.
    await expect(roster(page).locator('[aria-busy=true]')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(roster(page).getByRole('alert')).toHaveText([TAKEN, NOT_SAVED, NOT_SAVED])
    await look(page, [360, 1440])
    expect(fake.sent).toHaveLength(2)
  })

  test('사유가 거절됐는데 다른 줄의 사유 창이 열려 있으면 그 줄에 알린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const late = held(reject(400, 'INVALID_INPUT'))
    fake.replies.set('k7-b1', late.answer)
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '이샘플', '결석').click()
    await reason(page).fill('첫 사유')
    await button(page, '바꾸기').click()
    await expect(dialog(page)).toHaveCount(0)
    await rowsSettle(page)
    await mark(page, '강예시', '출석').click()
    await reason(page).fill('적던 사유')
    late.release()
    await expect(roster(page).locator('[aria-busy=true]')).toHaveCount(0)
    await expect(dialog(page)).toContainText('강예시')
    await expect(reason(page)).toHaveValue('적던 사유')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(roster(page).getByRole('alert')).toHaveText([NOT_SAVED])
    await expect(line(page, '이샘플').getByRole('alert')).toHaveText(NOT_SAVED)
  })

  for (const width of [360, 1440]) {
    test(`${width}: 위쪽 줄에 안내가 생겨 줄이 밀린 바로 뒤에 옛 자리를 누른 것은 엉뚱한 사람에게 가지 않는다`, async ({ page, server }) => {
      const fake = serveAttendance(server)
      fake.replies.set('k7-b5', unavailable)
      await page.setViewportSize({ width, height: 900 })
      await openAsHead(page, server, { path: LIVE_PATH })
      await rosterSettles(page)
      await mark(page, '알렉산드라 마리아 가상로바', '출석').click()
      await expect(state(page, '알렉산드라 마리아 가상로바')).toHaveAttribute('aria-busy', 'true')
      const before = (await mark(page, '허보기', '출석').boundingBox())!
      // 안내가 그려지는 순간 허보기가 있던 자리를 누른다.
      const hit = await page.evaluate(
        ({ x, y }) =>
          new Promise<string>((resolve) => {
            new MutationObserver((_, observer) => {
              if (!document.body.innerText.includes('저장하지 못했어요.')) return
              observer.disconnect()
              requestAnimationFrame(() => {
                const target = document.elementFromPoint(x, y)
                target?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y }))
                resolve(target?.closest('button')?.getAttribute('aria-label') ?? `${target?.tagName} ${x},${y}`)
              })
            }).observe(document.body, { childList: true, subtree: true })
          }),
        { x: before.x + before.width / 2, y: before.y + before.height / 2 },
      )
      // 옛 자리에는 다른 사람의 버튼이 와 있다.
      expect(hit).toBe('한예제 출석')
      await rowsSettle(page)
      expect(new Set(fake.sent.map(({ bookingId }) => bookingId))).toEqual(new Set(['k7-b5']))
      // 멈춘 뒤에 누른 것은 받는다.
      await tap(page, '허보기', '출석')
      await expectNow(page, '허보기', '출석')
    })
  }
})

test.describe('줄이 화면에서 움직인 바로 뒤', () => {
  /** 낮은 창. 모두 명단을 담은 곳(문서나 상세 자리)이 스크롤한다. */
  const LOW = [[360, 640], [768, 600], [1024, 500], [1440, 500]] as const
  type Old = { button: Element; x: number; y: number; row: number }[]
  /** 지금 누를 수 있는 출석 버튼들의 가운데와 위아래 끝. row는 명단의 차례(1부터)다. 이름이 같은 사람도 버튼으로 가린다. */
  const remember = (page: Page) =>
    page.evaluateHandle((): Old => {
      const groups = [...document.querySelectorAll('[role=group][data-attendance]')]
      const all = groups.map((group, index) => ({ button: group.querySelector('button')!, row: index + 1 }))
      return [0.5, 0.15, 0.85].flatMap((part) =>
        all.flatMap(({ button, row }) => {
          const box = button.getBoundingClientRect()
          const [x, y] = [box.x + box.width / 2, box.y + box.height * part]
          return button.contains(document.elementFromPoint(x, y)) ? [{ button, row, x, y }] : []
        }),
      )
    })
  type Remembered = Awaited<ReturnType<typeof remember>>
  /** 가운데가 보이는 줄의 차례 */
  const rowsIn = (old: Remembered) => old.evaluate((all) => [...new Set(all.map(({ row }) => row))].sort((a, b) => a - b))

  type Press = (x: number, y: number) => Promise<void>

  /** 옛 자리 가운데 다른 사람의 누를 수 있는 버튼이 와 있는 곳을 누른다. 정하지 않으면 진짜 마우스다. 아무것도 나가지 않아야 한다. */
  async function pressOldPlace(
    page: Page,
    fake: ReturnType<typeof serveAttendance>,
    old: Remembered,
    press: Press = (x, y) => page.mouse.click(x, y),
  ) {
    // 이미 보낸 사람이면 잘못 받아도 드러나지 않을 수 있어 뺀다.
    const now = await old.evaluate((all, sent) =>
      all.flatMap(({ button, x, y }) => {
        const other = document.elementFromPoint(x, y)?.closest('[role=group][data-attendance] button')
        const row = all.find((it) => it.button === other || it.button.nextElementSibling === other)?.row
        const pressable = other && !other.ariaDisabled && other !== button && !sent.includes(`k14-b${row}`)
        return pressable ? [{ x, y }] : []
      })[0],
      fake.sent.map(({ bookingId }) => bookingId),
    )
    expect(now, '옛 자리에 다른 사람의 버튼이 와 있다').toBeDefined()
    const sent = fake.sent.length
    await press(now!.x, now!.y)
    await rowsSettle(page)
    expect(fake.sent.slice(sent).map(({ bookingId }) => bookingId)).toEqual([])
    // 멈춘 뒤에 같은 자리를 똑같이 누른 것은 받는다.
    await press(now!.x, now!.y)
    await expect.poll(() => fake.sent.length).toBe(sent + 1)
  }

  async function openTen(page: Page, server: Parameters<typeof serveAttendance>[0], width: number, height: number) {
    const fake = serveAttendance(server, [TEN])
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: TEN_PATH })
    await expectNow(page, '문가상', '확인 전')
    await rosterSettles(page)
    return fake
  }
  const top = async (page: Page) => (await mark(page, '이샘플', '출석').boundingBox())!.y
  /** 진짜 휠로 명단을 굴린다. 끝까지 굴러가 멈출 때까지 기다린다. */
  async function wheel(page: Page, down: number) {
    const { x } = (await mark(page, '이샘플', '출석').boundingBox())!
    await page.mouse.move(x - 60, 300)
    await page.mouse.wheel(0, down)
    await stops(page)
  }
  async function stops(page: Page) {
    let last = NaN
    await expect.poll(async () => last === (last = await top(page)), { intervals: [100] }).toBe(true)
  }
  const toEnd = (page: Page) => wheel(page, 3_000)
  /** 줄을 가운데로 누른다. 스크롤하지 않는다. */
  async function tapRow(page: Page, row: number) {
    const { x, y, width, height } = (await roster(page).getByRole('group').nth(row - 1).getByRole('button').first().boundingBox())!
    await page.mouse.click(x + width / 2, y + height / 2)
  }
  const rowCount = (page: Page, count: number) => expect(roster(page).getByRole('group')).toHaveCount(count)

  /** 둘째 사람을 누른 사이 그 예약이 취소돼 위쪽에 안내가 생기고 아래 줄이 움직인다. 움직이기 전의 자리를 준다. */
  async function shiftRows(page: Page, fake: ReturnType<typeof serveAttendance>) {
    await rowsSettle(page)
    const old = await remember(page)
    fake.replies.set('k14-b2', (route) => {
      fake.cancelled.add('k14-b2')
      return changed(route)
    })
    await tapRow(page, 2)
    await rowCount(page, 9)
    return old
  }
  /**
   * 첫째 사람의 저장이 끝나면 셋째 줄이 빠져, 다섯째의 자리에 여섯째가 온다. drop을 부르면 저장이 끝난다.
   * 다섯째의 옛 자리도 준다.
   */
  async function readyToDrop(page: Page, fake: ReturnType<typeof serveAttendance>) {
    await rowsSettle(page)
    const saved = held(fake.save)
    fake.replies.set('k14-b1', saved.answer)
    await tapRow(page, 1)
    await expect.poll(() => fake.sent.length).toBe(1)
    fake.cancelled.add('k14-b3')
    const { x, y, width, height } = (await roster(page).getByRole('group').nth(4).getByRole('button').first().boundingBox())!
    return { drop: saved.release, x: x + width / 2, y: y + height / 2 }
  }
  const buttonAt = (page: Page, x: number, y: number) =>
    page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.ariaLabel, [x, y])
  const sentIds = (fake: ReturnType<typeof serveAttendance>) => fake.sent.map(({ bookingId }) => bookingId)

  for (const width of [360, 1440]) {
    // 줄이 움직인 뒤 누르기 시작할 때까지, 누르고 있는 시간. 모두 0.5초가 지난 뒤에 뗀다.
    for (const [wait, hold] of [[50, 480], [200, 380]] as const) {
      test(`${width}: 줄이 움직인 ${wait}ms 뒤에 옛 자리를 눌러 ${hold}ms 있다가 떼도 받지 않는다`, async ({ page, server }) => {
        const fake = await openTen(page, server, width, 900)
        const old = await shiftRows(page, fake)
        await page.waitForTimeout(wait)
        await pressOldPlace(page, fake, old, (x, y) => page.mouse.click(x, y, { delay: hold }))
      })
    }

    test(`${width}: 옛 자리를 누르고 있는 사이 배치가 한 번 더 바뀌어도 받지 않는다`, async ({ page, server }) => {
      const fake = await openTen(page, server, width, 600)
      const old = await shiftRows(page, fake)
      let height = 600
      await pressOldPlace(page, fake, old, async (x, y) => {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.waitForTimeout(400)
        // 아래쪽만 길어져 누른 버튼은 그 자리에 그대로 있다.
        if (height === 600) await page.setViewportSize({ width, height: (height += 20) })
        await page.waitForTimeout(200)
        await page.mouse.up()
      })
    })
  }

  test('뗀 자리에는 줄곧 그 버튼이 있었어도, 누르기 시작한 자리가 아니었으면 받지 않는다', async ({ page, server }) => {
    const fake = await openTen(page, server, 1440, 500)
    await toEnd(page)
    await rowsSettle(page)
    const target = roster(page).getByRole('group').nth(7).getByRole('button').first()
    const before = (await target.boundingBox())!
    await page.setViewportSize({ width: 1440, height: 520 })
    await painted(page)
    const now = (await target.boundingBox())!
    const moved = now.y - before.y
    expect(Math.abs(moved)).toBeGreaterThan(8)
    expect(Math.abs(moved)).toBeLessThan(30)
    /** 새로 버튼이 온 끝에서 눌러, 앞에도 버튼이 있던 반대쪽 끝에서 뗀다. */
    async function drag() {
      const [top, bottom] = [now.y + 3, now.y + now.height - 3]
      await page.mouse.move(now.x + 30, moved > 0 ? bottom : top)
      await page.mouse.down()
      await page.mouse.move(now.x + 30, moved > 0 ? top : bottom)
      await page.mouse.up()
    }
    await drag()
    await rowsSettle(page)
    expect(sentIds(fake)).toEqual([])
    await drag()
    await expect.poll(() => sentIds(fake)).toEqual(['k14-b8'])
  })

  test('옛 자리를 아주 오래 누르고 있어 앞의 기록이 지워졌어도 받지 않는다', async ({ page, server }) => {
    const fake = await openTen(page, server, 360, 900)
    const old = await shiftRows(page, fake)
    let hold = 5_600
    await pressOldPlace(page, fake, old, async (x, y) => {
      await page.mouse.click(x, y, { delay: hold })
      hold = 0
    })
  })

  test('배치가 그대로면 아주 오래 누르고 있던 것도 받는다', async ({ page, server }) => {
    const fake = await openTen(page, server, 360, 900)
    const { x, y } = (await mark(page, '이샘플', '출석').boundingBox())!
    await page.mouse.click(x + 20, y + 20, { delay: 5_600 })
    await expectNow(page, '이샘플', '출석')
    expect(sentIds(fake)).toEqual(['k14-b1'])
  })

  test('바뀐 배치를 그리기 전에 화면이 멈추면, 멈춘 화면을 보고 누른 것은 0.5초가 지났어도 받지 않는다', async ({ page, server }) => {
    const fake = await openTen(page, server, 360, 900)
    const { drop, x, y } = await readyToDrop(page, fake)
    await page.mouse.move(x, y)
    await page.evaluate(() => {
      const list = document.querySelector('[role=group][data-attendance]')!.closest('ul')!
      new MutationObserver((_, observer) => {
        if (list.querySelectorAll('[role=group]').length !== 9) return
        observer.disconnect()
        // 바뀐 것을 잰 다음 그리지 못하고 멈춘다.
        dispatchEvent(new Event('resize'))
        const until = performance.now() + 1_500
        while (performance.now() < until);
      }).observe(list, { childList: true })
    })
    drop()
    await new Promise((resolve) => setTimeout(resolve, 1_000))
    await page.mouse.click(x, y)
    await rowsSettle(page)
    expect(await buttonAt(page, x, y)).toBe(await roster(page).getByRole('group').nth(4).getByRole('button').first().getAttribute('aria-label'))
    expect(sentIds(fake)).toEqual(['k14-b1'])
    await page.mouse.click(x, y)
    await expect.poll(() => sentIds(fake)).toEqual(['k14-b1', 'k14-b6'])
  })

  test('줄이 움직인 바로 뒤에도 키보드와 화면 읽기 프로그램은 초점이 있는 사람을 누른다', async ({ page, server }) => {
    const fake = await openTen(page, server, 360, 900)
    const { drop, x, y } = await readyToDrop(page, fake)
    const present = (row: number) => roster(page).getByRole('group').nth(row - 1).getByRole('button').first()
    await present(5).focus()
    drop()
    await rowCount(page, 9)
    // 누르기 시작해 다른 데서 뗀 마우스가 키보드의 누름을 막지 않는다.
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 150, y)
    await page.mouse.up()
    await present(4).focus()
    await page.keyboard.press('Enter')
    await present(5).focus()
    await page.keyboard.press('Space')
    // 화면 읽기 프로그램의 누름은 코드로 누른 것처럼 자리 없이 온다.
    await present(6).evaluate((button: HTMLElement) => button.click())
    await expect.poll(() => sentIds(fake)).toEqual(['k14-b1', 'k14-b5', 'k14-b6', 'k14-b7'])
  })

  for (const [width, height] of LOW) {
    for (const why of ['changed', 'taken'] as const) {
      test(`${width}: 화면 밖 위쪽에 안내가 생기며 보이는 줄이 빠져도 옛 자리를 누른 것을 받지 않는다 (${why})`, async ({ page, server }) => {
        const fake = await openTen(page, server, width, height)
        await wheel(page, width < 600 ? 240 : 320)
        const old = await remember(page)
        const seen = await rowsIn(old)
        // 보이는 줄의 맨 아래를 누른 사이 둘째 줄의 예약이 취소된다.
        const [pressed, dropping] = [seen.at(-1)!, seen[1]!]
        fake.replies.set(`k14-b${pressed}`, (route) => {
          fake.cancelled.add(`k14-b${dropping}`)
          if (why === 'changed') fake.cancelled.add(`k14-b${pressed}`)
          else fake.marks.set(`k14-b${pressed}`, 'absent')
          return changed(route)
        })
        await tapRow(page, pressed)
        await rowCount(page, why === 'changed' ? 8 : 9)
        await expect(roster(page).getByRole('alert').first()).toBeAttached()
        await pressOldPlace(page, fake, old)
      })
    }

    for (const gone of [[10], [9, 10]]) {
      test(`${width}: 맨 아래에서 ${gone.length}줄이 한 번에 빠져 위 줄이 내려오면 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
        const fake = await openTen(page, server, width, height)
        await toEnd(page)
        const old = await remember(page)
        for (const row of gone) fake.cancelled.add(`k14-b${row}`)
        await tapRow(page, 8)
        await rowCount(page, 10 - gone.length)
        await pressOldPlace(page, fake, old)
      })
    }

    test(`${width}: 맨 아래에서 안내가 사라져 위 줄이 내려오면 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
      const fake = await openTen(page, server, width, height)
      fake.replies.set('k14-b10', unavailable)
      await toEnd(page)
      await tapRow(page, 10)
      const alert = line(page, '문가상').getByRole('alert')
      await expect(alert).toBeVisible()
      await toEnd(page)
      await rowsSettle(page)
      const old = await remember(page)
      fake.replies.delete('k14-b10')
      await button(page, '문가상 출석 다시 시도').click()
      await expect(alert).toHaveCount(0)
      await expect(state(page, '문가상')).not.toHaveAttribute('aria-busy')
      await pressOldPlace(page, fake, old)
    })

    for (const [name, steps] of [['한 번에', [70]], ['14px씩 다섯 번', [14, 28, 42, 56, 70]], ['20px씩 세 번', [20, 40, 60]]] as const) {
      test(`${width}: 맨 아래에서 창이 ${name} 높아져 줄이 내려와도 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
        const fake = await openTen(page, server, width, height)
        await toEnd(page)
        const old = await remember(page)
        for (const more of steps) {
          await page.setViewportSize({ width, height: height + more })
          await painted(page)
        }
        await pressOldPlace(page, fake, old)
      })
    }

    test(`${width}: 수업 정보만 새로 읽지 못해 위쪽에 안내가 생겨도 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
      const fake = await openTen(page, server, width, 900)
      const late = held(unavailable)
      fake.answers.info = late.answer
      // 거절되면 명단과 수업 정보를 함께 다시 읽는다. 명단이 먼저 온다.
      fake.replies.set('k14-b1', changed)
      await tap(page, '이샘플', '출석')
      await expect(line(page, '이샘플').getByRole('alert')).toHaveText(NOT_SAVED)
      await rowsSettle(page)
      const old = await remember(page)
      late.release()
      await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
      await pressOldPlace(page, fake, old)
    })

    test(`${width}: 스크롤한 바로 뒤에 누른 것은 모두 받는다`, async ({ page, server }) => {
      const fake = await openTen(page, server, width, 500)
      await passSecond(page)
      const { x } = (await mark(page, '이샘플', '출석').boundingBox())!
      await page.mouse.move(x - 60, 300)
      for (const [index, down] of [220, 240, -200, 160].entries()) {
        const before = await top(page)
        await page.mouse.wheel(0, down)
        await expect.poll(async () => Math.abs((await top(page)) - before)).toBeGreaterThan(22)
        await page.mouse.click(...(await freeSpot(page)))
        await expect.poll(() => fake.sent.length).toBe(index + 1)
        await expect(roster(page).locator('[aria-pressed=true]')).toHaveCount(index + 1)
      }
    })
  }

  /** 화면 가운데에 있는, 아직 누르지 않은 사람 */
  const freeSpot = (page: Page) =>
    roster(page).getByRole('button', { name: /출석$/, pressed: false }).evaluateAll((all): [number, number] => {
      const seen = all.find((it) => {
        const { top, bottom } = it.getBoundingClientRect()
        return top > 130 && bottom < 420 && !it.ariaDisabled
      })!
      const { x, y, width, height } = seen.getBoundingClientRect()
      return [x + width / 2, y + height / 2]
    })

  test('360에서 열 명을 이어 누르면 저장이 하나씩 끝나고 명단이 다시 읽히는 동안에도 열 번 모두 나간다', async ({ page, server }) => {
    const fake = await openTen(page, server, 360, 900)
    for (let row = 1; row <= 10; row += 1) {
      await tapRow(page, row)
      await page.waitForTimeout(60)
    }
    await expect(tally(page)).toHaveText('● 출석 10명✕ 결석 0명○ 확인 전 0명')
    expect(fake.sent.map(({ bookingId }) => bookingId)).toEqual(Array.from({ length: 10 }, (_, index) => `k14-b${index + 1}`))
    // 누르는 사이에 명단이 다시 읽혔다.
    expect(fake.count('roster')).toBeGreaterThan(2)
  })

  test.describe('손가락', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } })

    type Kind = 'touchStart' | 'touchMove' | 'touchEnd'
    async function finger(page: Page) {
      const browser = await page.context().newCDPSession(page)
      return (type: Kind, x?: number, y?: number) =>
        browser.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] })
    }

    for (const [wait, hold] of [[50, 480], [200, 380]] as const) {
      test(`줄이 움직인 ${wait}ms 뒤에 옛 자리에 대고 ${hold}ms 있다가 떼도 받지 않는다`, async ({ page, server }) => {
        const fake = await openTen(page, server, 360, 900)
        const touch = await finger(page)
        const old = await shiftRows(page, fake)
        await page.waitForTimeout(wait)
        await pressOldPlace(page, fake, old, async (x, y) => {
          await touch('touchStart', x, y)
          await page.waitForTimeout(hold)
          await touch('touchEnd')
        })
      })
    }

    test('대고 있는 사이 줄이 빠져 다른 사람의 버튼이 손가락 밑에 와도 받지 않는다', async ({ page, server }) => {
      const fake = await openTen(page, server, 360, 900)
      const touch = await finger(page)
      const { drop, x, y } = await readyToDrop(page, fake)
      const mine = await buttonAt(page, x, y)
      await touch('touchStart', x, y)
      drop()
      await rowCount(page, 9)
      expect(await buttonAt(page, x, y)).not.toBe(mine)
      await rowsSettle(page)
      await touch('touchEnd')
      await rowsSettle(page)
      expect(sentIds(fake)).toEqual(['k14-b1'])
      await page.touchscreen.tap(x, y)
      await expect.poll(() => sentIds(fake)).toEqual(['k14-b1', 'k14-b6'])
    })

    test('대고 있는 사이 화면만 움직여 다른 사람의 버튼이 손가락 밑에 와도 받지 않는다', async ({ page, server }) => {
      const fake = await openTen(page, server, 360, 640)
      const touch = await finger(page)
      await rowsSettle(page)
      const present = (row: number) => roster(page).getByRole('group').nth(row - 1).getByRole('button').first()
      const [first, second] = [await present(1).boundingBox(), await present(2).boundingBox()]
      const [x, y] = [first!.x + first!.width / 2, first!.y + first!.height / 2]
      await touch('touchStart', x, y)
      await mark(page, '이샘플', '출석').evaluate((button, down) => {
        for (let box = button.parentElement; box; box = box.parentElement) box.scrollTop += down
      }, second!.y - first!.y)
      await expect.poll(() => buttonAt(page, x, y)).toBe('김가상 출석')
      await page.waitForTimeout(100)
      await touch('touchEnd')
      await rowsSettle(page)
      expect(sentIds(fake)).toEqual([])
      await page.touchscreen.tap(x, y)
      await expect.poll(() => sentIds(fake)).toEqual(['k14-b2'])
    })

    test('튕긴 바로 뒤에 누른 것은 모두 받는다', async ({ page, server }) => {
      const fake = await openTen(page, server, 360, 640)
      await passSecond(page)
      const touch = await finger(page)
      /** 손가락을 대고 빠르게 밀다가 뗀다. 뗀 뒤에도 구른다. */
      async function fling(distance: number) {
        await touch('touchStart', 60, 350)
        for (let step = 1; step <= 5; step += 1) await touch('touchMove', 60, 350 + (distance * step) / 5)
        await touch('touchEnd')
      }
      for (const [index, distance] of [-150, 120, -160].entries()) {
        const before = await top(page)
        await fling(distance)
        // 구르는 동안의 누름은 브라우저가 멈추는 데 쓴다. 멈춘 바로 뒤에 누른다.
        await expect.poll(async () => Math.abs((await top(page)) - before)).toBeGreaterThan(22)
        await stops(page)
        await page.touchscreen.tap(...(await freeSpot(page)))
        await expect.poll(() => fake.sent.length).toBe(index + 1)
        await expect(roster(page).locator('[aria-pressed=true]')).toHaveCount(index + 1)
      }
    })
  })
})

test.describe('명단이 드러난 바로 뒤', () => {
  type Box = { x: number; y: number; width: number; height: number }
  type Spot = { x: number; y: number }
  type Fake = ReturnType<typeof serveAttendance>
  const DAY_LIST = `${LIST}${DAY}`
  /** 하루에 열 개인 수업. 명단은 모두 열 명이다. */
  const TEN_CLASSES = [
    TEN,
    ...Array.from({ length: 9 }, (_, index) =>
      adminClass(`q${index}`, `2027-01-12T${String(8 + index).padStart(2, '0')}:00:00+09:00`, `수업 ${index}`, { confirmedCount: 10 }),
    ),
  ]
  const middle = ({ x, y, width, height }: Box): Spot => ({ x: x + width / 2, y: y + height / 2 })
  const boxes = (all: Locator) =>
    all.evaluateAll((all): Box[] => all.map((it) => it.getBoundingClientRect()).map(({ x, y, width, height }) => ({ x, y, width, height })))
  /** 앞의 것과 뒤에 드러날 버튼이 겹친 첫 자리의 가운데 */
  function overlap(front: Box[], behind: Box[]): Spot {
    const spots = front.flatMap((a) =>
      behind.flatMap((b) => {
        const [left, right] = [Math.max(a.x, b.x), Math.min(a.x + a.width, b.x + b.width)]
        const [top, bottom] = [Math.max(a.y, b.y), Math.min(a.y + a.height, b.y + b.height)]
        return right - left > 6 && bottom - top > 6 ? [{ x: (left + right) / 2, y: (top + bottom) / 2 }] : []
      }),
    )
    expect(spots.length, '앞의 것과 출석 버튼이 겹친다').toBeGreaterThan(0)
    return spots[0]!
  }
  const presents = (page: Page) => roster(page).getByRole('button', { name: /출석$/ })
  const ids = (fake: Fake) => fake.sent.map(({ bookingId }) => bookingId)
  const click = (page: Page, { x, y }: Spot) => page.mouse.click(x, y)
  const touch = (page: Page, { x, y }: Spot) => page.touchscreen.tap(x, y)

  /** 이샘플의 정정 창을 열고 사유까지 적는다. 바꾸기와 겹친 다른 사람의 버튼 자리를 준다. */
  async function openFix(page: Page, server: Parameters<typeof serveAttendance>[0]) {
    const fake = serveAttendance(server, [TEN])
    fake.marks.set('k14-b1', 'present')
    await openAsAppAdminInCenter(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await expectNow(page, '문가상', '확인 전')
    const others = (await boxes(presents(page))).concat(await boxes(roster(page).getByRole('button', { name: /결석$/ })))
    await mark(page, '이샘플', '결석').click()
    await reason(page).fill('잘못 눌렀어요')
    await drawn(dialog(page))
    const own = others[0]!
    const behind = others.filter(({ y }) => Math.abs(y - own.y) > 20)
    return { fake, behind, run: overlap(await boxes(button(page, '바꾸기')), behind) }
  }

  /** 일정을 열고, 줄과 뒤에 열릴 명단의 출석 버튼이 겹친 자리를 찾는다. */
  async function openDay(page: Page, server: Parameters<typeof serveAttendance>[0]) {
    const fake = serveAttendance(server, TEN_CLASSES)
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await expectNow(page, '문가상', '확인 전')
    const behind = await boxes(presents(page))
    await page.goto(DAY_LIST)
    const rows = page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ has: page.locator('a[href*="/classes/"]') })
    await expect(rows).toHaveCount(10)
    return { fake, behind, spot: overlap(await boxes(rows), behind) }
  }

  async function twiceOnFix(page: Page, server: Parameters<typeof serveAttendance>[0], press: typeof click, gap: number) {
    const { fake, run } = await openFix(page, server)
    await press(page, run)
    await page.waitForTimeout(gap)
    await press(page, run)
    await expectNow(page, '이샘플', '결석')
    await passSecond(page)
    expect(ids(fake)).toEqual(['k14-b1'])
    // 쉬었다 같은 자리를 누른 것은 받는다.
    await press(page, run)
    await expect.poll(() => fake.sent.length).toBe(2)
    expect(ids(fake)[1]).not.toBe('k14-b1')
  }
  async function twiceOnRow(page: Page, server: Parameters<typeof serveAttendance>[0], press: typeof click, gap: number) {
    const { fake, spot } = await openDay(page, server)
    await press(page, spot)
    await page.waitForTimeout(gap)
    await press(page, spot)
    await expect(presents(page)).toHaveCount(10)
    await passSecond(page)
    expect(ids(fake)).toEqual([])
    await press(page, spot)
    await expect.poll(() => fake.sent.length).toBe(1)
  }

  for (const gap of [120, 380]) {
    for (const width of [360, 768, 1440]) {
      test(`${width}: 정정 창의 바꾸기를 ${gap}ms 사이로 두 번 눌러도 뒤의 다른 사람이 저장되지 않는다`, async ({ page, server }) => {
        await page.setViewportSize({ width, height: 800 })
        await twiceOnFix(page, server, click, gap)
      })
    }
    for (const width of [360, 768]) {
      test(`${width}: 일정의 수업 줄을 ${gap}ms 사이로 두 번 눌러도 열린 명단의 사람이 저장되지 않는다`, async ({ page, server }) => {
        await page.setViewportSize({ width, height: 800 })
        await twiceOnRow(page, server, click, gap)
      })
    }
  }

  test.describe('손가락', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })
    test('정정 창의 바꾸기를 두 번 두드린 것', ({ page, server }) => twiceOnFix(page, server, touch, 200))
    test('일정의 수업 줄을 두 번 두드린 것', ({ page, server }) => twiceOnRow(page, server, touch, 200))
  })

  test('답이 늦어 명단이 한참 뒤에 나와도, 나온 바로 뒤에 같은 자리를 누른 것은 받지 않는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const { fake, spot } = await openDay(page, server)
    const slow = held(fake.usual.roster)
    fake.answers.roster = slow.answer
    await click(page, spot)
    await page.waitForTimeout(900)
    slow.release()
    await expect(presents(page)).toHaveCount(10)
    await painted(page)
    await click(page, spot)
    await passSecond(page)
    expect(ids(fake)).toEqual([])
    await click(page, spot)
    await expect.poll(() => fake.sent.length).toBe(1)
  })

  test('쉬지 않고 여러 번 누르면 명단이 드러난 지 1초가 지난 것부터 받는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const { fake, spot } = await openDay(page, server)
    await click(page, spot)
    await expect(presents(page)).toHaveCount(10)
    await painted(page)
    const shownAt = Date.now()
    // 0.5초가 지났어도 앞의 누름에 이어진 것이다.
    for (const at of [300, 650]) {
      await page.waitForTimeout(shownAt + at - Date.now())
      await click(page, spot)
    }
    await page.waitForTimeout(100)
    expect(ids(fake)).toEqual([])
    for (let count = 0; count < 5 && fake.sent.length === 0; count += 1) {
      await page.waitForTimeout(220)
      await click(page, spot)
    }
    await expect.poll(() => fake.sent.length).toBe(1)
  })

  test('명단을 그리기 전에 화면이 멈추면, 멈춘 화면을 보고 누른 것은 다른 자리여도 받지 않는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const { fake, behind, spot } = await openDay(page, server)
    await page.evaluate(() => {
      new MutationObserver((_, observer) => {
        if (!document.querySelector('[role=group][data-attendance]')) return
        observer.disconnect()
        const until = performance.now() + 1_500
        while (performance.now() < until);
      }).observe(document.body, { childList: true, subtree: true })
    })
    await click(page, spot)
    await new Promise((resolve) => setTimeout(resolve, 900))
    const other = middle(behind[5]!)
    await click(page, other)
    await passSecond(page)
    expect(ids(fake)).toEqual([])
    await click(page, other)
    await expect.poll(() => ids(fake)).toEqual(['k14-b6'])
  })

  test('드러난 지 0.5초가 지나기 전에는 어디를 눌러도 받지 않고, 지나면 이어 누른 것을 모두 받는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const { fake, behind, spot } = await openDay(page, server)
    await click(page, spot)
    await expect(presents(page)).toHaveCount(10)
    await painted(page)
    const others = behind.map(middle).filter(({ y }) => Math.abs(y - spot.y) > 45 && y < 780)
    expect(others.length).toBeGreaterThan(4)
    await click(page, others.at(-1)!)
    await rowsSettle(page)
    expect(ids(fake)).toEqual([])
    for (const other of others) await click(page, other)
    await expect.poll(() => fake.sent.length).toBe(others.length)
  })

  // 읽는 동안에는 명단을 담을 자리만 있다. 그 자리를 누른 것도 명단을 보고 누른 것이 아니다.
  async function thriceOnRow(page: Page, server: Parameters<typeof serveAttendance>[0], press: typeof click) {
    const { fake, spot } = await openDay(page, server)
    for (const [answer, second, third] of [[250, 130, 60], [400, 250, 350], [800, 300, 150]] as const) {
      await page.goto(DAY_LIST)
      await expect(page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').first()).toBeVisible()
      await rowsSettle(page)
      for (const kind of ['info', 'roster'] as const) {
        fake.answers[kind] = async (route) => {
          await new Promise((resolve) => setTimeout(resolve, answer))
          return fake.usual[kind](route)
        }
      }
      await press(page, spot)
      await page.waitForTimeout(second)
      await press(page, spot)
      await expect(presents(page)).toHaveCount(10)
      await page.waitForTimeout(third)
      await press(page, spot)
      await rowsSettle(page)
      expect(ids(fake), `답 ${answer}ms, 둘째 ${second}ms, 셋째 ${third}ms`).toEqual([])
    }
  }
  for (const width of [360, 768]) {
    test(`${width}: 답이 늦는 동안 같은 자리를 더 누르고 명단이 나온 바로 뒤에 또 눌러도 받지 않는다`, async ({ page, server }) => {
      await page.setViewportSize({ width, height: 800 })
      await thriceOnRow(page, server, click)
    })
  }
  test.describe('손가락, 늦은 답', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })
    test('답이 늦는 동안 같은 자리를 더 두드린 것', ({ page, server }) => thriceOnRow(page, server, touch))
  })

  for (const [name, close] of [
    ['바꾸기를 누른', (page: Page, run: Spot) => click(page, run)],
    ['Esc로 닫은', (page: Page) => page.keyboard.press('Escape')],
  ] as const) {
    test(`정정 창에서 ${name} 바로 뒤에는 다른 자리도 받지 않고, 0.5초가 지나면 그 사람을 바로 고칠 수 있다`, async ({ page, server }) => {
      await page.setViewportSize({ width: 360, height: 800 })
      const { fake, run } = await openFix(page, server)
      await close(page, run)
      await expect(dialog(page)).toHaveCount(0)
      await painted(page)
      await tap(page, '최가상', '출석')
      await rowsSettle(page)
      expect(ids(fake)).not.toContain('k14-b4')
      await tap(page, '최가상', '출석')
      await expect.poll(() => ids(fake)).toContain('k14-b4')
    })
  }

  test('덮고 있던 메뉴의 바깥을 두 번 누른 것도 뒤의 버튼을 누르지 않는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const fake = serveAttendance(server, [TEN])
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    const spot = middle((await boxes(presents(page)))[1]!)
    await button(page, '계정').click()
    await expect(dialog(page)).toBeVisible()
    await rowsSettle(page)
    await click(page, spot)
    await expect(dialog(page)).toHaveCount(0)
    await page.waitForTimeout(100)
    await click(page, spot)
    await passSecond(page)
    expect(ids(fake)).toEqual([])
    await click(page, spot)
    await expect.poll(() => ids(fake)).toEqual(['k14-b2'])
  })

  test('정정 창의 닫기를 두 번 누른 것도 뒤의 버튼을 누르지 않는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const { fake, behind } = await openFix(page, server)
    // 창의 높이에 따라 겹친다. 여기서는 닫기를 뒤의 버튼 위로 옮겨 그 모습을 만든다.
    const spot = middle(behind[4]!)
    await moveOver(dialog(page).getByRole('button', { name: '닫기' }), spot)
    await click(page, spot)
    await page.waitForTimeout(200)
    await click(page, spot)
    await passSecond(page)
    expect(ids(fake)).toEqual([])
    await click(page, spot)
    await expect.poll(() => fake.sent.length).toBe(1)
  })
  /** 버튼을 이 자리로 옮긴다. */
  const moveOver = (target: Locator, spot: Spot) =>
    target.evaluate((element: HTMLElement, { x, y }) => {
      const box = element.getBoundingClientRect()
      element.style.cssText += `position: relative; z-index: 99; translate: ${x - box.x - box.width / 2}px ${y - box.y - box.height / 2}px;`
    }, spot)

  test('나가기 확인을 스스로 닫았든 처리가 끝나 저절로 닫혔든, 닫힌 바로 뒤에는 어디를 눌러도 받지 않는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const fake = serveAttendance(server, [TEN])
    const saves = held(fake.save)
    fake.replies.set('k14-b1', saves.answer)
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await expectNow(page, '문가상', '확인 전')
    const [, second, , , fifth] = (await boxes(presents(page))).map(middle)
    await tap(page, '이샘플', '출석')
    const back = page.getByRole('link', { name: '수업 일정으로' })
    await back.click()
    await drawn(dialog(page))
    await button(page, '기다리기').click()
    await expect(dialog(page)).toHaveCount(0)
    await painted(page)
    await click(page, second!)
    await rowsSettle(page)
    expect(ids(fake)).toEqual(['k14-b1'])
    await click(page, second!)
    await expect.poll(() => ids(fake)).toEqual(['k14-b1', 'k14-b2'])
    await expect(roster(page).locator('[aria-pressed=true]')).toHaveCount(1)

    await back.click()
    await drawn(dialog(page))
    saves.release()
    await expect(dialog(page)).toHaveCount(0)
    await painted(page)
    await click(page, fifth!)
    await rowsSettle(page)
    expect(ids(fake)).toEqual(['k14-b1', 'k14-b2'])
    await click(page, fifth!)
    await expect.poll(() => ids(fake)).toEqual(['k14-b1', 'k14-b2', 'k14-b5'])
  })

  test('회원 상세에서 수업으로 가는 링크를 두 번 누른 것도, 뒤로 돌아온 화면도 같다', async ({ page, server }) => {
    await page.setViewportSize({ width: 768, height: 800 })
    useMembers(server, [{ ...personOf('m6'), bookings: [booking('k14', '2027-01-12', '19:00', '저녁 매트 베이직')] }])
    const fake = serveAttendance(server, [TEN])
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await expectNow(page, '문가상', '확인 전')
    const spots = (await boxes(presents(page))).map(middle)
    await page.goto('/centers/c1/members/m6')
    const link = page.locator('a[href*="/classes/k14"]').filter({ visible: true }).first()
    await link.scrollIntoViewIfNeeded()
    await moveOver(link, spots[3]!)
    await click(page, spots[3]!)
    await page.waitForTimeout(200)
    await click(page, spots[3]!)
    await expect(presents(page)).toHaveCount(10)
    await passSecond(page)
    expect(ids(fake)).toEqual([])

    await page.goBack()
    await expect(roster(page)).toHaveCount(0)
    await page.goForward()
    await expect(presents(page)).toHaveCount(10)
    await painted(page)
    await click(page, spots[5]!)
    await rowsSettle(page)
    expect(ids(fake)).toEqual([])
    await click(page, spots[5]!)
    await expect.poll(() => ids(fake)).toEqual(['k14-b6'])
  })

  test('거절돼 다시 열린 화면에서도 나온 바로 뒤에는 같은 자리도 다른 자리도 받지 않는다', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const fake = serveAttendance(server, [TEN])
    fake.replies.set('k14-b4', (route) => {
      fake.cancelled.add('k14-b2')
      return reject(403, 'ACCESS_DENIED')(route)
    })
    await openAsHead(page, server, { path: TEN_PATH })
    await rosterSettles(page)
    await expectNow(page, '문가상', '확인 전')
    const [, , , spot, , other] = (await boxes(presents(page))).map(middle) as [Spot, Spot, Spot, Spot, Spot, Spot]
    await click(page, spot)
    await expect(page.getByRole('status').filter({ hasText: '출석을 저장하지 못해 권한을 다시 확인했어요' })).toBeVisible()
    await expect(presents(page)).toHaveCount(9)
    await painted(page)
    await click(page, spot)
    await click(page, other)
    await passSecond(page)
    expect(ids(fake)).toEqual(['k14-b4'])
    await click(page, spot)
    await expect.poll(() => ids(fake)).toEqual(['k14-b4', 'k14-b5'])
  })
})

test.describe('저장 중에 떠나기', () => {
  test('묻고 나가면, 돌아왔을 때 그 줄이 저장 중이고 끝나면 알림과 함께 새 값을 보인다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const saves = held(fake.save)
    fake.replies.set('k7-b7', saves.answer)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    const other = page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: '리커버리 요가' })
    await other.click()
    await leaveTo(page, page.getByRole('heading', { name: '리커버리 요가', level: 2 }), '처리 중인 일이 있어요')
    await page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: '저녁 리포머 밸런스' }).click()
    await expect(state(page, '한예제')).toHaveAttribute('aria-busy', 'true')
    await expectNow(page, '한예제', '확인 전')
    await rowsSettle(page)
    await tap(page, '한예제', '결석')
    saves.release()
    await expect(page.getByRole('status').filter({ hasText: '앞서 보낸 것이 처리됐어요' })).toHaveText(
      '앞서 보낸 것이 처리됐어요한예제 · 출석을 저장했어요',
    )
    await expectNow(page, '한예제', '출석')
    await expect(state(page, '한예제')).not.toHaveAttribute('aria-busy')
    expect(fake.sent).toHaveLength(1)
  })

  test('다른 센터로 옮기면 앞 센터의 결과를 알리지도 읽지도 않는다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const saves = held(fake.save)
    fake.replies.set('k7-b7', saves.answer)
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: '가상 센터 c2' }).click()
    await leaveTo(page, page.getByRole('heading', { name: '수업 일정' }), '처리 중인 일이 있어요')
    await expect(page).toHaveURL('/centers/c2/classes')
    const reads = fake.count('roster')
    const answered = page.waitForResponse((response) => response.url().endsWith('/attendance'))
    saves.release()
    await answered
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('앞서 보낸 것이 처리됐어요')).toHaveCount(0)
    expect(fake.count('roster')).toBe(reads)
  })
})

test.describe('누를 수 있는 때와 역할', () => {
  test('AW-22 before: 시작 전이면 막고 이유를 잇는다. 다시 읽어 정각이 됐으면 켠다', async ({ page, server }) => {
    const soon = { ...WEEK.find(({ classId }) => classId === 'k7')!, startsAt: '2027-01-12T10:20:00.000Z' }
    const fake = serveClose(server, { classes: [soon] })
    // 수업의 시각이 아니라 서버의 지금을 바꾼다. 가짜 서버의 두 조회가 수업을 따로 들고 있어, 수업을 바꾸면 명단만 바뀐다.
    fake.clock.asOf = '2027-01-12T19:19:59.999+09:00'
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await expect(mark(page, '한예제', '출석')).toHaveAccessibleDescription(
      '수업이 시작한 뒤에 출석을 체크할 수 있어요 시작했다면 다시 읽어 주세요.',
    )
    await tap(page, '한예제', '출석')
    await look(page, ALL_WIDTHS)
    fake.clock.asOf = '2027-01-12T19:20:00+09:00'
    await reload(page).click()
    await expect(page.getByText('수업이 시작한 뒤에')).toHaveCount(0)
    await rowsSettle(page)
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
    expect(fake.sent).toHaveLength(1)
  })

  test('AW-22 info-error: 수업 정보를 읽지 못해도, 끝난 수업이어도 체크할 수 있다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.answers.info = unavailable
    await openAsHead(page, server, { path: `${LIST}/k3${DAY}` })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
    fake.answers.info = fake.usual.info
    await reload(page).click()
    await expect(page.getByText('수업 정보를 불러오지 못했어요')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '모닝 리포머', level: 2 })).toBeVisible()
    await rowsSettle(page)
    await mark(page, '허보기', '결석').click()
    await expectNow(page, '허보기', '결석')
  })

  test('출석 체크가 없는 코치에게는 글자만, 있는 코치에게는 버튼을 보인다', async ({ page, server }) => {
    serveAttendance(server)
    await openAsCoach(page, server, ['schedule_read', 'roster_read'], { path: LIVE_PATH })
    await expect(roster(page)).toContainText('✕ 결석')
    await expect(roster(page).getByRole('group')).toHaveCount(0)
    await expect(roster(page).getByRole('button')).toHaveCount(0)
    server.signIn({ ...COACH, centers: [center('coach', ['schedule_read', 'roster_read', 'attendance_write'])] })
    await page.reload()
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
  })

  test('정지 센터: 직원은 막고 앱 관리자는 그대로 쓴다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await openAsHead(page, server, { path: LIVE_PATH, suspended: true })
    await rosterSettles(page)
    await expect(mark(page, '한예제', '출석')).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    await tap(page, '한예제', '출석')
    expect(fake.sent).toEqual([])
  })

  test('정지 센터의 앱 관리자', async ({ page, server }) => {
    serveAttendance(server)
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH, suspended: true })
    await rosterSettles(page)
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
  })

  test('저장하는 사이 정지됐으면 그 줄에 알린다. 확인하지 못하면 그 줄에서 다시 확인한다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', changed)
    await openAsHead(page, server, { path: LIVE_PATH })
    await rosterSettles(page)
    await expectNow(page, '한예제', '확인 전')
    server.next('centers', unavailable)
    await mark(page, '한예제', '출석').click()
    const alert = line(page, '한예제').getByRole('alert')
    await expect(alert).toHaveText('센터 상태를 확인하지 못했어요. 저장하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인')
    await expect(mark(page, '한예제', '결석')).toHaveAttribute('aria-disabled', 'true')
    await look(page, [360, 1440])
    await rowsSettle(page)
    server.use({ ...HEAD, centers: [{ ...center('head'), centerStatus: 'suspended' }] })
    await button(page, '한예제 출석 다시 확인').click()
    await expect(alert).toHaveText('그사이 센터가 정지됐어요. 저장하지 않았어요. 정지가 풀리면 다시 저장해 주세요.')
    await expect(mark(page, '허보기', '출석')).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    expect(fake.sent).toHaveLength(1)
  })

  test('권한이 없어져 거절되면 다시 확인하고 버튼 없이 그 수업을 다시 연다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', reject(403, 'ACCESS_DENIED'))
    await openAsCoach(page, server, ['schedule_read', 'roster_read', 'attendance_write'], { path: LIVE_PATH })
    await rosterSettles(page)
    await expectNow(page, '한예제', '확인 전')
    server.use({ ...COACH, centers: [{ ...center('coach', ['schedule_read', 'roster_read']), version: 2 }] })
    await mark(page, '한예제', '출석').click()
    await expect(page.getByRole('status').filter({ hasText: '출석을 저장하지 못해 권한을 다시 확인했어요' })).toBeVisible()
    await expect(page).toHaveURL(LIVE_PATH)
    await expect(roster(page)).toContainText('한예제')
    await expect(roster(page).getByRole('group')).toHaveCount(0)
  })
})
