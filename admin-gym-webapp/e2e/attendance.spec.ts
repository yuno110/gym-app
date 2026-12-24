import type { Page } from '@playwright/test'
import type { PlatformCenterSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, COACH, disconnect, HEAD, reject, succeed } from './fake/auth'
import { openSwitch, staffCenter } from './fake/centers'
import { held, serveAttendance, TEN, WEEK } from './fake/classes'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { button } from './fake/login'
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
const UNSURE = '저장됐는지 확인하지 못했어요. 다시 누르지 말고 명단을 다시 읽어 확인해 주세요.'

const roster = (page: Page) => page.getByRole('region', { name: '명단' })
const line = (page: Page, name: string) => roster(page).getByRole('listitem').filter({ has: page.getByRole('group', { name: `${name} 출석` }) })
const mark = (page: Page, name: string, value: '출석' | '결석') => button(page, `${name} ${value}`)
const state = (page: Page, name: string) => line(page, name).getByRole('group')
const tally = (page: Page) => roster(page).getByRole('list', { name: '출석 현황' })
const reload = (page: Page) => button(page, '수업 상세 다시 읽기')
const dialog = (page: Page) => page.getByRole('dialog')
const reason = (page: Page) => dialog(page).getByRole('textbox', { name: /^사유/ })
const expectNow = (page: Page, name: string, now: string) =>
  expect(state(page, name)).toHaveAccessibleName(`${name} 출석, 지금 ${now}`)
/** 줄이 밀린 바로 뒤에 누른 것은 받지 않는 0.5초를 넘긴다. */
const rowsSettle = (page: Page) => page.waitForTimeout(600)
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
    await expectNow(page, '한예제', '확인 전')
    fake.answers.roster = unavailable
    await tap(page, '한예제', '출석')
    await expect(line(page, '한예제').getByRole('alert')).toHaveText('저장했지만 명단을 새로 읽지 못했어요.다시 읽기')
    await expectNow(page, '한예제', '확인 전')
    await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
    await expect(mark(page, '허보기', '출석')).toHaveAccessibleDescription(/새로 읽지 못했어요/)
    await tap(page, '허보기', '출석')
    await look(page, [360, 1440])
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
    // 창의 아래쪽 버튼이 놓이는 높이에 여는 버튼이 오게 한다.
    await mark(page, '이샘플', '결석').click()
    await drawn(page)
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
    await expectNow(page, '한예제', '확인 전')
    await holdClock(page)
    await mark(page, '한예제', '출석').click()
    await passUntil(page, () => fake.sent, 3)
    const alert = line(page, '한예제').getByRole('alert')
    await expect(alert).toHaveText('저장하지 못했어요.다시 시도')
    await page.clock.resume()
    await look(page, ALL_WIDTHS)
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
    await look(page, ALL_WIDTHS)
    await reload(page).click()
    await expect(roster(page).getByRole('alert')).toHaveCount(0)
  })

  test('저장하는 사이 다른 줄의 다시 읽기로 줄이 먼저 빠져도 거절을 알린다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const late = held(changed)
    fake.replies.set('k7-b7', late.answer)
    await openAsHead(page, server, { path: LIVE_PATH })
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

  test('한 명뿐이던 사람이 빠져도 이름을 남기고, 다른 화면에 다녀오면 남지 않는다', async ({ page, server }) => {
    const alone = { ...TEN, confirmedCount: 1 }
    const fake = serveAttendance(server, [alone])
    fake.replies.set('k14-b1', (route) => {
      fake.cancelled.add('k14-b1')
      return changed(route)
    })
    await openAsHead(page, server, { path: TEN_PATH })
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
    await mark(page, '이샘플', '결석').click()
    await reason(page).fill('첫 사유')
    await button(page, '바꾸기').click()
    await expect(dialog(page)).toHaveCount(0)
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
  type Point = { x: number; y: number }
  const middle = async (page: Page, name: string): Promise<Point> => {
    const { x, y, width, height } = (await mark(page, name, '출석').boundingBox())!
    return { x: x + width / 2, y: y + height / 2 }
  }
  const under = (page: Page, point: Point) =>
    page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label'), point)
  /** 명단을 담고 스크롤하는 곳(문서나 상세 자리)을 끝까지 내린다. */
  const toEnd = async (page: Page) => {
    await roster(page).evaluate((element) => {
      for (let box: Element | null = element; box; box = box.parentElement) box.scrollTop = box.scrollHeight
    })
    await drawn(page)
  }
  /** 옛 자리를 진짜 마우스로 누른다. 거기에 다른 사람의 버튼이 와 있어야 한다. */
  async function pressOldPlace(page: Page, point: Point, nowThere: string) {
    expect(await under(page, point)).toBe(nowThere)
    await page.mouse.click(point.x, point.y)
    await rowsSettle(page)
  }
  const bookings = (fake: ReturnType<typeof serveAttendance>) => [...new Set(fake.sent.map(({ bookingId }) => bookingId))]

  for (const [width, height] of [[360, 760], [1440, 620]] as const) {
    test(`${width}: 맨 아래에서 아래 줄이 빠져 위 줄이 내려오면 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
      const fake = serveAttendance(server, [TEN])
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: TEN_PATH })
      await expectNow(page, '문가상', '확인 전')
      await toEnd(page)
      const before = await middle(page, '한예제')
      fake.cancelled.add('k14-b10')
      await tap(page, '허보기', '출석')
      await expect(line(page, '문가상')).toHaveCount(0)
      await pressOldPlace(page, before, '김가상 출석')
      expect(bookings(fake)).toEqual(['k14-b8'])
      // 멈춘 뒤에 누른 것은 받는다.
      await tap(page, '한예제', '출석')
      await expectNow(page, '한예제', '출석')
    })

    test(`${width}: 맨 아래에서 안내가 사라져 위 줄이 내려오면 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
      const fake = serveAttendance(server, [TEN])
      fake.replies.set('k14-b10', unavailable)
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: TEN_PATH })
      await mark(page, '문가상', '출석').click()
      await expect(line(page, '문가상').getByRole('alert')).toBeVisible()
      await toEnd(page)
      await rowsSettle(page)
      const before = await middle(page, '허보기')
      fake.replies.delete('k14-b10')
      await button(page, '문가상 출석 다시 시도').click()
      await expect(line(page, '문가상').getByRole('alert')).toHaveCount(0)
      await pressOldPlace(page, before, '한예제 출석')
      expect(bookings(fake)).toEqual(['k14-b10'])
      await tap(page, '허보기', '출석')
      await expectNow(page, '허보기', '출석')
    })

    test(`${width}: 맨 아래에서 창이 높아져 줄이 내려와도 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
      const fake = serveAttendance(server, [TEN])
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: TEN_PATH })
      await expectNow(page, '문가상', '확인 전')
      await toEnd(page)
      const before = await middle(page, '허보기')
      const pitch = before.y - (await middle(page, '한예제')).y
      await page.setViewportSize({ width, height: height + pitch })
      await pressOldPlace(page, before, '한예제 출석')
      expect(bookings(fake)).toEqual([])
      await tap(page, '허보기', '출석')
      await expectNow(page, '허보기', '출석')
    })

    test(`${width}: 수업 정보만 새로 읽지 못해 위쪽에 안내가 생겨도 옛 자리를 누른 것을 받지 않는다`, async ({ page, server }) => {
      const fake = serveAttendance(server, [TEN])
      await page.setViewportSize({ width, height: 900 })
      await openAsHead(page, server, { path: TEN_PATH })
      await expectNow(page, '이샘플', '확인 전')
      const late = held(unavailable)
      fake.answers.info = late.answer
      // 거절되면 명단과 수업 정보를 함께 다시 읽는다. 명단이 먼저 온다.
      fake.replies.set('k14-b1', changed)
      await tap(page, '이샘플', '출석')
      await expect(line(page, '이샘플').getByRole('alert')).toHaveText(NOT_SAVED)
      await rowsSettle(page)
      // 밀리는 높이가 줄 간격과 달라, 버튼마다 위, 가운데, 아래를 적어 두고 다른 사람의 버튼이 온 자리를 고른다.
      const old = await roster(page).getByRole('button', { name: /출석$/ }).evaluateAll((all) =>
        all.flatMap((it) => {
          const { x, y, width, height } = it.getBoundingClientRect()
          return [6, height / 2, height - 6].map((down) => ({ x: x + width / 2, y: y + down, name: it.ariaLabel! }))
        }),
      )
      late.release()
      await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
      const moved = await page.evaluate(
        (old) =>
          old.flatMap(({ x, y, name }) => {
            const now = document.elementFromPoint(x, y)?.closest('button[aria-pressed=false]:not([aria-disabled])')?.ariaLabel
            // 이미 보낸 이샘플이면 잘못 받아도 드러나지 않는다.
            return now && now !== name && now !== '이샘플 출석' ? [{ x, y, now }] : []
          })[0]!,
        old,
      )
      await pressOldPlace(page, moved, moved.now)
      expect(bookings(fake)).toEqual(['k14-b1'])
      await tap(page, '강예시', '출석')
      await expectNow(page, '강예시', '출석')
    })

    test(`${width}: 스크롤한 바로 뒤에 누른 것은 모두 받는다`, async ({ page, server }) => {
      const fake = serveAttendance(server, [TEN])
      await page.setViewportSize({ width, height: 500 })
      await openAsHead(page, server, { path: TEN_PATH })
      await expectNow(page, '이샘플', '확인 전')
      const { x } = await middle(page, '이샘플')
      await page.mouse.move(x - 120, 300)
      let pressed = 0
      for (const down of [220, 240, -200, 160]) {
        const top = (await middle(page, '이샘플')).y
        await page.mouse.wheel(0, down)
        await expect.poll(async () => Math.abs((await middle(page, '이샘플')).y - top)).toBeGreaterThan(22)
        // 화면 가운데에 있는 확인 전인 사람
        const target = await roster(page).getByRole('button', { name: /출석$/, pressed: false }).evaluateAll((all) => {
          const seen = all.find((it) => {
            const { top, bottom } = it.getBoundingClientRect()
            return top > 130 && bottom < 420 && !it.ariaDisabled
          })!
          const { x, y, width, height } = seen.getBoundingClientRect()
          return { x: x + width / 2, y: y + height / 2 }
        })
        await page.mouse.click(target.x, target.y)
        pressed += 1
        await expect(roster(page).locator('[aria-pressed=true]')).toHaveCount(pressed)
      }
      expect(bookings(fake)).toHaveLength(4)
    })
  }
})

test.describe('저장 중에 떠나기', () => {
  test('묻고 나가면, 돌아왔을 때 그 줄이 저장 중이고 끝나면 알림과 함께 새 값을 보인다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    const saves = held(fake.save)
    fake.replies.set('k7-b7', saves.answer)
    await openAsHead(page, server, { path: LIVE_PATH })
    await mark(page, '한예제', '출석').click()
    const other = page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: '리커버리 요가' })
    await other.click()
    await expect(dialog(page)).toHaveAccessibleName('처리 중인 일이 있어요')
    await button(page, '나가기').click()
    await expect(page.getByRole('heading', { name: '리커버리 요가', level: 2 })).toBeVisible()
    await page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: '저녁 리포머 밸런스' }).click()
    await expect(state(page, '한예제')).toHaveAttribute('aria-busy', 'true')
    await expectNow(page, '한예제', '확인 전')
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
    await mark(page, '한예제', '출석').click()
    await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: '가상 센터 c2' }).click()
    await button(page, '나가기').click()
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
    const soon = { ...WEEK.find(({ classId }) => classId === 'k7')!, startsAt: '2027-01-12T10:20:00.001Z' }
    const fake = serveAttendance(server, [soon])
    await openAsHead(page, server, { path: LIVE_PATH })
    await expect(mark(page, '한예제', '출석')).toHaveAccessibleDescription(
      '수업이 시작한 뒤에 출석을 체크할 수 있어요 시작했다면 다시 읽어 주세요.',
    )
    await tap(page, '한예제', '출석')
    await look(page, ALL_WIDTHS)
    soon.startsAt = '2027-01-12T10:20:00.000Z'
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
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
  })

  test('정지 센터: 직원은 막고 앱 관리자는 그대로 쓴다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    await openAsHead(page, server, { path: LIVE_PATH, suspended: true })
    await expect(mark(page, '한예제', '출석')).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    await tap(page, '한예제', '출석')
    expect(fake.sent).toEqual([])
  })

  test('정지 센터의 앱 관리자', async ({ page, server }) => {
    serveAttendance(server)
    await openAsAppAdminInCenter(page, server, { path: LIVE_PATH, suspended: true })
    await mark(page, '한예제', '출석').click()
    await expectNow(page, '한예제', '출석')
  })

  test('저장하는 사이 정지됐으면 그 줄에 알린다. 확인하지 못하면 그 줄에서 다시 확인한다', async ({ page, server }) => {
    const fake = serveAttendance(server)
    fake.replies.set('k7-b7', changed)
    await openAsHead(page, server, { path: LIVE_PATH })
    await expectNow(page, '한예제', '확인 전')
    server.next('centers', unavailable)
    await mark(page, '한예제', '출석').click()
    const alert = line(page, '한예제').getByRole('alert')
    await expect(alert).toHaveText('센터 상태를 확인하지 못했어요. 저장하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인')
    await expect(mark(page, '한예제', '결석')).toHaveAttribute('aria-disabled', 'true')
    await look(page, [360, 1440])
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
    await expectNow(page, '한예제', '확인 전')
    server.use({ ...COACH, centers: [{ ...center('coach', ['schedule_read', 'roster_read']), version: 2 }] })
    await mark(page, '한예제', '출석').click()
    await expect(page.getByRole('status').filter({ hasText: '출석을 저장하지 못해 권한을 다시 확인했어요' })).toBeVisible()
    await expect(page).toHaveURL(LIVE_PATH)
    await expect(roster(page)).toContainText('한예제')
    await expect(roster(page).getByRole('group')).toHaveCount(0)
  })
})
