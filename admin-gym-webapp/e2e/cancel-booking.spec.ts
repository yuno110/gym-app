import type { Locator, Page } from '@playwright/test'
import { center, COACH, disconnect, reject } from './fake/auth'
import { serveCancel } from './fake/cancel'
import { FULL, held, WEEK } from './fake/classes'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, move } from './fake/frame'
import { button } from './fake/login'
import { monthPass, pass } from './fake/members'
import { drawn } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-27 대리 취소(4-2). 명단의 다섯째와 회원 상세의 m6은 알렉산드라 마리아 가상로바다. k7은 진행 중, k9는 마감 전, k3은 끝난 수업이다.
test.use({ workScreens: true })

const DAY = '?date=2027-01-12&view=day'
const classPath = (id: string) => `/centers/c1/classes/${id}${DAY}`
const MEMBER = '/centers/c1/members/m6'
const NAME = '알렉산드라 마리아 가상로바'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const STALE = '그사이 예약이 바뀌었어요취소하지 않았어요. 돌아가서 바뀐 예약을 확인해 주세요.'
const LOST = '취소됐는지 확인하지 못했어요. 다시 취소하지 마세요.'
const NEXT = '빈자리는 대기 1순위 회원에게 자동으로 넘어가요.'
const CLOSED = '취소 마감이 지나 빈자리가 대기자에게 넘어가지 않아요.'
const EITHER_PASS = '예약이 취소되고 횟수가 1회 복구돼요. 기간제 수강권은 횟수가 바뀌지 않아요.'
const EITHER = '취소 마감 전이면 빈자리가 대기 1순위 회원에게 자동으로 넘어가고, 마감 뒤면 넘어가지 않아요.'
/** 경고의 제목 아래. 아직 확인하지 않았을 때 */
const ACKNOWLEDGE = '확인했어요“확인했어요”를 선택해야 예약을 취소할 수 있어요.'

const dialog = (page: Page) => page.getByRole('dialog', { name: '예약 대리 취소' })
const run = (page: Page) => dialog(page).getByRole('button', { name: '예약 취소', exact: true })
const note = (page: Page) => dialog(page).getByRole('textbox', { name: /^사유/ })
const back = (page: Page) => dialog(page).getByRole('button', { name: '돌아가기' })
const alert = (page: Page) => dialog(page).getByRole('alert')
const effects = (page: Page) => dialog(page).getByRole('listitem')
const roster = (page: Page) => page.getByRole('region', { name: '명단' })
const line = (page: Page, name: string) => roster(page).getByRole('listitem').filter({ has: page.getByRole('group', { name: `${name} 출석` }) })
const opener = (page: Page, name = NAME) => button(page, `${name} 대리 취소`)
const detail = (page: Page) => page.getByRole('region', { name: '회원 상세' })
const bookingLine = (page: Page, title: string) => detail(page).getByRole('listitem').filter({ hasText: title })
const bookingOpener = (page: Page, title: string) => bookingLine(page, title).getByRole('button', { name: /대리 취소$/ })
const toast = (page: Page) => page.getByRole('status').filter({ hasText: '예약을 취소했어요' })
const scheduleRow = (page: Page, title: string) => page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: title })
/** 일정을 읽은 횟수 */
const LIST = '2027-01-12~2027-01-13'
/** 명단이 드러난 바로 뒤에는 출석을 받지 않는 0.5초를 넘긴다. */
const rowsSettle = (page: Page) => page.waitForTimeout(600)
const middle = async (target: Locator) => {
  const { x, y, width, height } = (await target.boundingBox())!
  return { x: x + width / 2, y: y + height / 2 }
}

test.describe('명단에서', () => {
  test('AW-27 cancel, cancel-busy, cancel-done: 누구의 어느 수업인지 보이고, 취소하면 명단과 일정의 인원이 함께 준다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('8/8명')
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    await expect(dialog(page).locator('dl')).toHaveText(
      '회원알렉산드라 마리아 가상로바 등록됨010-0000-0106수업저녁 리포머 밸런스2027-01-12(화) 19:00~19:50수강권그룹 10회권2027-01-04 ~ 2027-04-032 / 10회 남음',
    )
    await expect(effects(page)).toHaveText([
      '예약이 취소되고 횟수가 1회 복구돼요.',
      '회원의 취소 가능 횟수는 줄지 않아요.',
      '회원에게 수업 취소 알림이 가요.',
      '누가 언제 왜 취소했는지 이력에 남아요.',
      CLOSED,
    ])
    await expect(note(page)).toHaveAccessibleName('사유 (선택)')
    await expect(dialog(page)).not.toContainText('개인정보와 비밀번호')
    await look(page, ALL_WIDTHS)

    const answer = held(fake.cancel)
    fake.cancelReplies.set('k7-b5', answer.answer)
    await note(page).fill('  전화로 요청 ')
    await run(page).click()
    await expect(button(page, '취소하는 중')).toHaveAttribute('aria-busy', 'true')
    await page.keyboard.press('Escape')
    await look(page)
    await expect(dialog(page)).toBeVisible()
    await expect.poll(() => fake.cancels.length).toBe(1)
    // 여는 때와 보내기 직전에 한 번씩이다.
    expect(fake.reads('m6')).toBe(2)
    expect(server.calls().lastIndexOf('m6')).toBeLessThan(server.calls().indexOf('cancel'))
    answer.release()
    await expect(toast(page)).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    await expect(line(page, NAME)).toHaveCount(0)
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('7/8명')
    await expect(page.getByRole('heading', { name: '저녁 리포머 밸런스', level: 2 })).toBeFocused()
    expect(fake.cancels).toStrictEqual([
      {
        bookingId: 'k7-b5',
        body: { note: '전화로 요청', cancelReview: 'review-k7-b5', warningConfirmed: false, requestId: expect.any(String) },
      },
    ])
    expect(fake.reads('m6')).toBe(2)
    // 화면을 열 때와 취소한 뒤에 한 번씩이다. 명단의 인원이 바뀐 것을 보고 또 읽지 않는다.
    expect(fake.count(LIST)).toBe(2)
  })

  test('AW-27 cancel-checking: 읽는 동안에는 실행이 없고, 닫은 뒤에 온 답은 버린다', async ({ page, server }) => {
    const fake = serveCancel(server)
    const slow = held(fake.member)
    fake.memberReplies.set('m6', slow.answer)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(dialog(page).getByRole('status')).toHaveText('예약을 확인하고 있어요')
    await expect(run(page)).toHaveCount(0)
    await expect(note(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(opener(page)).toBeFocused()
    // 앞 회원의 늦은 답이 다른 회원의 창에 나오지 않는다.
    await opener(page, '최가상').click()
    await expect(dialog(page).locator('dl')).toContainText('최가상')
    const answered = page.waitForResponse((response) => response.url().endsWith('/members/m6'))
    slow.release()
    await answered
    await expect(dialog(page).locator('dl')).toContainText('최가상')
    await expect(dialog(page)).not.toContainText(NAME)
    expect(fake.cancels).toEqual([])
  })

  test('AW-27 cancel-next: 취소 마감 전이면 빈자리가 넘어간다고 알린다', async ({ page, server }) => {
    serveCancel(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await opener(page).click()
    await expect(effects(page).last()).toHaveText(NEXT)
  })

  test('수업을 읽지 못하면 두 경우를 모두 알리고 취소는 막지 않는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k9') })
    await expect(opener(page)).toBeVisible()
    fake.answers.info = reject(403, 'ACCESS_DENIED')
    await opener(page).click()
    await expect(effects(page).last()).toHaveText(EITHER)
    fake.answers.info = fake.usual.info
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels[0]!.body).toMatchObject({ note: null, warningConfirmed: false })
  })

  test('AW-27 cancel-warning: 경고를 확인해야 실행되고 확인한 것을 보낸다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.changes.set('k7-b5', { warningRequired: true })
    fake.people.set('m6', { passes: [pass({ revokedAt: '2027-01-12T01:00:00Z' })] })
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(alert(page)).toHaveText(`횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요${ACKNOWLEDGE}`)
    await expect(dialog(page).locator('dl')).toContainText('그룹 10회권 회수됨')
    await expect(run(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(run(page)).toHaveAccessibleDescription('“확인했어요”를 선택해야 예약을 취소할 수 있어요.')
    await look(page, ALL_WIDTHS)
    await run(page).click({ force: true })
    expect(fake.reads('m6')).toBe(1)
    await dialog(page).getByRole('checkbox', { name: '확인했어요' }).check()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels[0]!.body).toMatchObject({ warningConfirmed: true })
  })

  test('기간제 수강권의 경고는 횟수를 말하지 않는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.changes.set('k7-b5', { passId: 'p2', warningRequired: true })
    fake.people.set('m6', { passes: [pass(), monthPass()] })
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(alert(page)).toHaveText(`이 수강권은 지금 쓸 수 없어요${ACKNOWLEDGE}`)
    await expect(effects(page).first()).toHaveText('예약이 취소돼요. 기간제 수강권은 횟수가 바뀌지 않아요.')
    await look(page, ALL_WIDTHS)
    await dialog(page).getByRole('checkbox', { name: '확인했어요' }).check()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels[0]!.body).toMatchObject({ warningConfirmed: true })
  })

  test('AW-27 cancel-reason: 끝난 수업은 사유가 필수고 지난 기록의 취소라고 알린다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k3') })
    await opener(page).click()
    await expect(note(page)).toHaveAccessibleName('사유 (필수)')
    await expect(effects(page).nth(2)).toHaveText('회원에게 지난 기록을 취소했다는 알림이 가요.')
    await note(page).fill('   ')
    await run(page).click()
    await expect(alert(page)).toHaveText('사유를 적어 주세요.')
    await expect(note(page)).toBeFocused()
    await look(page, ALL_WIDTHS)
    expect(fake.reads('m6')).toBe(1)
    await note(page).fill('잘못 넣은 예약')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels[0]!.body).toMatchObject({ note: '잘못 넣은 예약' })
  })

  test('기간제와 연결이 끊긴 회원에게 맞는 말을 한다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.changes.set('k7-b5', { passId: 'p2' })
    fake.people.set('m6', { status: 'disconnected', passes: [pass(), monthPass()] })
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(dialog(page).locator('dl')).toContainText('요가 1개월권2026-12-01 ~ 2026-12-31무제한')
    await expect(dialog(page).locator('dl')).toContainText('연결 끊김')
    await expect(effects(page).first()).toHaveText('예약이 취소돼요. 기간제 수강권은 횟수가 바뀌지 않아요.')
    await expect(effects(page).nth(2)).toHaveText('연결이 끊긴 회원에게는 알림이 가지 않아요.')
  })
})

test.describe('그사이 바뀜', () => {
  test('AW-27 cancel-stale: 여는 때 이미 바뀌었으면 보내지 않고 명단을 다시 읽는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(opener(page)).toBeVisible()
    fake.cancelled.add('k7-b5')
    await opener(page).click()
    await expect(alert(page)).toHaveText(STALE)
    await expect(run(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await back(page).click()
    await expect(line(page, NAME)).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '저녁 리포머 밸런스', level: 2 })).toBeFocused()
    expect(fake.cancels).toEqual([])
  })

  test('여는 때 대조 값만 바뀌었어도 폼을 보이지 않는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(opener(page)).toBeVisible()
    fake.changes.set('k7-b5', { cancelReview: 'review-other' })
    await opener(page).click()
    await expect(alert(page)).toHaveText(STALE)
    await expect(run(page)).toHaveCount(0)
    expect(fake.cancels).toEqual([])
  })

  for (const [why, change] of [
    ['취소됨', { status: 'cancelled' }],
    ['대조 값이 바뀜', { cancelReview: 'review-other' }],
  ] as const) {
    test(`보내기 직전에 달라졌으면 보내지 않는다: ${why}`, async ({ page, server }) => {
      const fake = serveCancel(server)
      await openAsHead(page, server, { path: classPath('k7') })
      await opener(page).click()
      await expect(run(page)).toBeVisible()
      fake.changes.set('k7-b5', change)
      await run(page).click()
      await expect(alert(page)).toHaveText(STALE)
      // 누구의 예약이었는지는 남는다.
      await expect(dialog(page).locator('dl')).toContainText(NAME)
      expect(fake.reads('m6')).toBe(2)
      expect(fake.cancels).toEqual([])
    })
  }

  test('보내기 직전에 경고가 생겼으면 보내지 않고 다시 확인받는다. 적은 사유는 남는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await note(page).fill('전화로 요청')
    fake.changes.set('k7-b5', { warningRequired: true, cancelReview: 'review-warned' })
    fake.people.set('m6', { passes: [pass({ revokedAt: '2027-01-12T01:00:00Z' })] })
    await run(page).click()
    await expect(alert(page).first()).toHaveText('그사이 수강권이 바뀌었어요취소하지 않았어요. 바뀐 내용을 확인하고 다시 눌러 주세요.')
    await expect(dialog(page).locator('dl')).toContainText('회수됨')
    await expect(run(page)).toHaveAttribute('aria-disabled', 'true')
    await look(page, ALL_WIDTHS)
    expect(fake.cancels).toEqual([])
    await dialog(page).getByRole('checkbox', { name: '확인했어요' }).check()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels.map(({ body }) => body)).toStrictEqual([
      { note: '전화로 요청', cancelReview: 'review-warned', warningConfirmed: true, requestId: expect.any(String) },
    ])
    expect(fake.reads('m6')).toBe(3)
  })

  test('확인한 경고가 없어졌다 다시 생기면 처음부터 다시 확인받는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    const acknowledge = dialog(page).getByRole('checkbox', { name: '확인했어요' })
    fake.changes.set('k7-b5', { warningRequired: true })
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await acknowledge.check()
    fake.changes.set('k7-b5', { warningRequired: false, cancelReview: 'review-extended' })
    await run(page).click()
    await expect(alert(page)).toContainText('그사이 수강권이 바뀌었어요')
    await expect(acknowledge).toHaveCount(0)
    fake.changes.set('k7-b5', { warningRequired: true, cancelReview: 'review-revoked' })
    // 폼이 새로 나온 바로 뒤의 누름은 받지 않는다.
    await page.waitForTimeout(1_100)
    await run(page).click()
    await expect(acknowledge).toBeVisible()
    await expect(acknowledge).not.toBeChecked()
    await expect(run(page)).toHaveAttribute('aria-disabled', 'true')
    expect(fake.cancels).toEqual([])
  })

  test('보내기 직전에 수업이 끝났으면 사유를 받는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    fake.changes.set('k7-b5', { noteRequired: true })
    await run(page).click()
    await expect(alert(page)).toHaveText('그사이 수업이 끝났어요취소하지 않았어요. 사유를 적고 다시 눌러 주세요.')
    await expect(note(page)).toHaveAccessibleName('사유 (필수)')
    expect(fake.cancels).toEqual([])
    await note(page).fill('지난 예약 정리')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
  })

  test('서버가 바뀌었다고 거절하면 정지를 확인한 뒤 알리고 명단을 다시 읽는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', (route) => {
      fake.cancelled.add('k7-b5')
      return changed(route)
    })
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await run(page).click()
    await expect(alert(page)).toHaveText(STALE)
    await back(page).click()
    await expect(line(page, NAME)).toHaveCount(0)
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('7/8명')
  })

  test('서버가 사유를 받지 않으면 다시 받아 새 요청으로 보낸다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', reject(400, 'INVALID_INPUT'))
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await run(page).click()
    await expect(alert(page)).toHaveText('사유를 다시 적어 주세요취소하지 않았어요.')
    await expect(note(page)).toHaveAccessibleName('사유 (필수)')
    fake.cancelReplies.delete('k7-b5')
    await note(page).fill('끝난 수업 정리')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels.map(({ body }) => body.note)).toEqual([null, '끝난 수업 정리'])
    expect(new Set(fake.cancels.map(({ body }) => body.requestId)).size).toBe(2)
  })
})

test.describe('읽지 못함과 결과 모름', () => {
  test('여는 때 읽지 못하면 그 자리에서 다시 읽는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.memberReplies.set('m6', unavailable)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(alert(page)).toHaveText('예약을 확인하지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await expect(run(page)).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    fake.memberReplies.delete('m6')
    await button(page, '다시 시도').click()
    await expect(run(page)).toBeVisible()
    expect(await dialog(page).evaluate((box) => box.contains(document.activeElement))).toBe(true)
  })

  test('AW-27 cancel-error: 보내기 직전에 읽지 못하면 보내지 않고, 다시 시도하면 다시 견준 뒤 보낸다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    fake.memberReplies.set('m6', unavailable)
    await run(page).click()
    await expect(alert(page)).toHaveText('잠시 문제가 생겼어요취소하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await look(page, ALL_WIDTHS)
    expect(fake.cancels).toEqual([])
    fake.memberReplies.delete('m6')
    await button(page, '다시 시도').click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels).toHaveLength(1)
    expect(fake.reads('m6')).toBe(3)
  })

  test('명단을 새로 읽지 못하면 대리 취소를 막고 까닭을 잇는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(opener(page)).toBeVisible()
    fake.answers.roster = unavailable
    await button(page, '수업 상세 다시 읽기').click()
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page)).toHaveAccessibleDescription(/최신이 아닐 수 있어요/)
    await opener(page).click({ force: true })
    await expect(dialog(page)).toHaveCount(0)
    expect(fake.reads('m6')).toBe(0)
  })

  test('취소가 일시 장애면 같은 요청으로 다시 보낸다. 다시 시도할 때도 먼저 견준다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', unavailable)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    await drawn(dialog(page))
    await holdClock(page)
    await run(page).click()
    await passUntil(page, () => fake.cancels, 3)
    await expect(alert(page)).toHaveText('잠시 문제가 생겼어요취소하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await page.clock.resume()
    fake.cancelReplies.delete('k7-b5')
    await button(page, '다시 시도').click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels).toHaveLength(4)
    expect(new Set(fake.cancels.map(({ body }) => body.requestId)).size).toBe(1)
    expect(fake.reads('m6')).toBe(3)
  })

  test('AW-27 cancel-unknown: 결과를 모르면 그 예약의 대리 취소만 막는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', disconnect)
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await run(page).click()
    await expect(alert(page)).toHaveText(
      '취소됐는지 확인하지 못했어요다시 취소하지 마세요. 예약과 명단을 확인해 보고, 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    await look(page, ALL_WIDTHS)
    await back(page).click()
    await expect(line(page, NAME).getByRole('alert')).toHaveText(LOST)
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page)).toHaveAccessibleDescription(LOST)
    await expect(opener(page, '최가상')).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
    await rowsSettle(page)
    await button(page, `${NAME} 출석`).click()
    await expect(line(page, NAME).getByRole('group')).toHaveAccessibleName(`${NAME} 출석, 지금 출석`)
    // 회원 상세에서도 같은 예약만 막혀 있다.
    await roster(page).getByRole('link', { name: NAME }).click()
    await expect(bookingLine(page, '저녁 리포머 밸런스').first().getByRole('alert')).toHaveText(LOST)
    await expect(bookingOpener(page, '리커버리 요가').first()).not.toHaveAttribute('aria-disabled')
    expect(server.bodies('commandResult')).toStrictEqual([
      {
        operation: 'admin_cancel_booking',
        centerId: 'c1',
        input: { bookingId: 'k7-b5', note: null, cancelReview: 'review-k7-b5', warningConfirmed: false },
        requestId: fake.cancels[0]!.body.requestId,
      },
    ])
    expect(fake.cancels).toHaveLength(1)
  })

  test('응답이 끊겨도 물어본 결과가 완료면 끝난 것이다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', (route) => {
      fake.cancelled.add('k7-b5')
      return disconnect(route)
    })
    server.always('commandResult', DONE)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(line(page, NAME)).toHaveCount(0)
  })
})

test.describe('이어 누르기와 떠나기', () => {
  for (const width of [360, 1440]) {
    test(`${width}: 확인하는 동안 실행 버튼이 올 자리를 거듭 눌러도 취소되지 않고, 쉬었다 누르면 한 번만 간다`, async ({ page, server }) => {
      const fake = serveCancel(server)
      await page.setViewportSize({ width, height: 900 })
      await openAsHead(page, server, { path: classPath('k7') })
      if (width === 360) await button(page, `${NAME}, 할 일 펼치기`).click()
      await opener(page).click()
      await expect(run(page)).toBeVisible()
      const spot = await middle(run(page))
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toHaveCount(0)

      const slow = held(fake.member)
      fake.memberReplies.set('m6', slow.answer)
      await opener(page).click()
      await drawn(dialog(page))
      await page.mouse.click(spot.x, spot.y)
      slow.release()
      for (let press = 0; press < 12; press += 1) {
        await page.mouse.click(spot.x, spot.y)
        await page.waitForTimeout(50)
      }
      await expect(run(page)).toBeVisible()
      expect(fake.reads('m6')).toBe(2)
      await page.waitForTimeout(1_000)
      await page.mouse.dblclick(spot.x, spot.y)
      await expect(toast(page)).toBeVisible()
      expect(fake.cancels).toHaveLength(1)
      expect(fake.reads('m6')).toBe(3)
    })
  }

  test('다시 확인받으려고 폼이 돌아온 자리를 이어 눌러도 보내지 않는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.changes.set('k7-b5', { warningRequired: true })
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await dialog(page).getByRole('checkbox', { name: '확인했어요' }).check()
    const slow = held(fake.member)
    fake.memberReplies.set('m6', slow.answer)
    // 경고가 없어지면 폼이 돌아오자마자 실행할 수 있다.
    fake.changes.set('k7-b5', { warningRequired: false, cancelReview: 'review-extended' })
    const spot = await middle(run(page))
    await page.mouse.click(spot.x, spot.y)
    await expect(button(page, '취소하는 중')).toBeVisible()
    slow.release()
    for (let press = 0; press < 12; press += 1) {
      await page.mouse.click(spot.x, spot.y)
      await page.waitForTimeout(50)
    }
    await expect(alert(page)).toContainText('그사이 수강권이 바뀌었어요')
    expect(fake.reads('m6')).toBe(2)
    expect(fake.cancels).toEqual([])
  })

  test('보내기 직전의 확인을 기다리다 뒤로 가면 보내지 않는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: `/centers/c1/classes${DAY}` })
    await scheduleRow(page, '저녁 리포머 밸런스').click()
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    const slow = held(fake.member)
    fake.memberReplies.set('m6', slow.answer)
    await run(page).click()
    await expect.poll(() => fake.reads('m6')).toBe(2)
    await page.goBack()
    await expect(dialog(page)).toHaveCount(0)
    const answered = page.waitForResponse((response) => response.url().endsWith('/members/m6'))
    slow.release()
    await answered
    await page.waitForLoadState('networkidle')
    expect(fake.cancels).toEqual([])
  })

  test('취소를 보내는 중에 나갔다 돌아오면 그 줄의 출석과 대리 취소가 막혀 있고, 끝나면 알린다', async ({ page, server }) => {
    const fake = serveCancel(server)
    const answer = held(fake.cancel)
    fake.cancelReplies.set('k7-b5', answer.answer)
    await openAsHead(page, server, { path: `/centers/c1/classes${DAY}` })
    await scheduleRow(page, '저녁 리포머 밸런스').click()
    await opener(page).click()
    await run(page).click()
    await expect.poll(() => fake.cancels.length).toBe(1)
    await page.goBack()
    await leaveTo(page, page.getByText('수업을 골라 주세요'), '처리 중인 일이 있어요')
    await scheduleRow(page, '저녁 리포머 밸런스').click()
    await expect(opener(page)).toHaveAttribute('aria-busy', 'true')
    await expect(button(page, `${NAME} 출석`)).toHaveAttribute('aria-disabled', 'true')
    await expect(button(page, '최가상 출석')).toBeVisible()
    await rowsSettle(page)
    await button(page, `${NAME} 출석`).click({ force: true })
    answer.release()
    await expect(page.getByRole('status').filter({ hasText: '앞서 보낸 것이 처리됐어요' })).toContainText(`${NAME} · 예약을 취소했어요`)
    await expect(line(page, NAME)).toHaveCount(0)
    expect(fake.sent).toEqual([])
  })

  test('취소를 마치고 새 명단이 오기 전에는 그 줄의 출석과 대리 취소를 받지 않는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    const slow = held(fake.usual.roster)
    fake.answers.roster = slow.answer
    await run(page).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(opener(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(button(page, `${NAME} 출석`)).toHaveAttribute('aria-disabled', 'true')
    await expect(opener(page, '최가상')).not.toHaveAttribute('aria-disabled')
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('7/8명')
    slow.release()
    await expect(line(page, NAME)).toHaveCount(0)
    expect(fake.sent).toEqual([])
    // 일정이 먼저 왔으면 명단이 온 뒤에 또 읽지 않는다.
    await page.waitForLoadState('networkidle')
    expect(fake.count(LIST)).toBe(2)
  })
})

test.describe('회원 상세에서 보내고 처리 중에 떠남', () => {
  // 일정은 취소하기 전에 읽혀 8명으로 나왔다가, 취소가 끝나면 한 번 더 읽혀 7명이 된다.
  const send = async (page: Page) => {
    await bookingLine(page, '저녁 리포머 밸런스').first().getByRole('button', { name: /대리 취소$/ }).click()
    await run(page).click()
  }
  const leave = async (page: Page, path: string) => {
    await move(page, path)
    await leaveTo(page, page.getByRole('heading', { name: '수업 일정' }), '처리 중인 일이 있어요')
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('8/8명')
  }

  test('수업 일정에 가 있으면 끝난 뒤 그 줄의 인원이 준다', async ({ page, server }) => {
    const fake = serveCancel(server)
    const answer = held(fake.cancel)
    fake.cancelReplies.set('k7-b5', answer.answer)
    await openAsHead(page, server, { path: MEMBER })
    await send(page)
    await expect.poll(() => fake.cancels.length).toBe(1)
    await leave(page, `/centers/c1/classes${DAY}`)
    answer.release()
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('7/8명')
    expect(fake.count(LIST)).toBe(2)
  })

  test('수업 상세에 가서 명단이 취소한 뒤에 처음 와도 일정과 명단의 인원이 같다', async ({ page, server }) => {
    const fake = serveCancel(server)
    const answer = held(fake.cancel)
    fake.cancelReplies.set('k7-b5', answer.answer)
    const slow = held(fake.usual.roster)
    fake.answers.roster = slow.answer
    await openAsHead(page, server, { path: MEMBER })
    await send(page)
    await expect.poll(() => fake.cancels.length).toBe(1)
    await leave(page, classPath('k7'))
    answer.release()
    // 떠난 뒤의 명단을 기다리지 않고 일정부터 맞는다.
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('7/8명')
    slow.release()
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    await expect(line(page, NAME)).toHaveCount(0)
    await page.waitForLoadState('networkidle')
    expect(fake.count(LIST)).toBe(2)
  })

  test('응답이 끊겨 물어본 결과로 뒤늦게 끝난 것을 알아도 일정의 인원이 준다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', disconnect)
    const asked = held(DONE)
    server.always('commandResult', asked.answer)
    await openAsHead(page, server, { path: MEMBER })
    await send(page)
    await expect.poll(() => server.bodies('commandResult')).toHaveLength(1)
    await leave(page, `/centers/c1/classes${DAY}`)
    // 응답은 오지 않았지만 서버에서는 취소가 끝났다.
    fake.cancelled.add('k7-b5')
    asked.release()
    await expect(scheduleRow(page, '저녁 리포머 밸런스')).toContainText('7/8명')
    expect(fake.count(LIST)).toBe(2)
    expect(fake.cancels).toHaveLength(1)
  })
})

test.describe('출석과 함께', () => {
  test('하나라도 저장하는 동안에는 명단의 대리 취소를 모두 막는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    const saves = held(fake.save)
    fake.replies.set('k7-b7', saves.answer)
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(opener(page)).toBeVisible()
    await rowsSettle(page)
    await button(page, '한예제 출석').click()
    for (const name of ['한예제', NAME]) {
      await expect(opener(page, name)).toHaveAttribute('aria-disabled', 'true')
      await expect(opener(page, name)).toHaveAccessibleDescription('출석을 저장하는 동안에는 대리 취소와 폐강을 할 수 없어요.')
    }
    await opener(page).click({ force: true })
    await expect(dialog(page)).toHaveCount(0)
    saves.release()
    // 출석을 체크한 사람을 바로 이어서 취소할 수 있다.
    await expect(opener(page, '한예제')).not.toHaveAttribute('aria-disabled')
    await opener(page, '한예제').click()
    await expect(dialog(page).locator('dl')).toContainText('한예제')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels.map(({ bookingId }) => bookingId)).toEqual(['k7-b7'])
  })

  test('회원 상세에서는 같은 예약의 출석을 저장하는 동안만 막고 까닭을 보인다. 끝나면 새 값을 읽는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    const saves = held(fake.save)
    fake.replies.set('k7-b5', saves.answer)
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(opener(page)).toBeVisible()
    await rowsSettle(page)
    await button(page, `${NAME} 출석`).click()
    await roster(page).getByRole('link', { name: NAME }).click()
    await leaveTo(page, page.getByRole('heading', { name: NAME, level: 2 }), '처리 중인 일이 있어요')
    const own = bookingLine(page, '저녁 리포머 밸런스').first()
    const saving = '출석을 저장하는 동안에는 대리 취소를 할 수 없어요.'
    await expect(own).toContainText(saving)
    await expect(own.getByRole('button', { name: /대리 취소$/ })).toHaveAccessibleDescription(saving)
    await expect(bookingOpener(page, '리커버리 요가').first()).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
    await own.getByRole('button', { name: /대리 취소$/ }).click({ force: true })
    await expect(dialog(page)).toHaveCount(0)
    saves.release()
    await expect(own).not.toContainText(saving)
    await expect(own).toContainText('예약출석')
    await expect(own.getByRole('button', { name: /대리 취소$/ })).not.toHaveAttribute('aria-disabled')
  })

  for (const width of [768, 1440]) {
    test(`${width}: 취소 뒤 일정을 다시 읽는 동안에도 출석을 받는다`, async ({ page, server }) => {
      const fake = serveCancel(server)
      await page.setViewportSize({ width, height: 900 })
      await openAsHead(page, server, { path: classPath('k7') })
      await opener(page).click()
      await expect(run(page)).toBeVisible()
      const list = held(fake.usual.list)
      fake.answers.list = list.answer
      await run(page).click()
      await expect(line(page, NAME)).toHaveCount(0)
      await expect.poll(() => fake.count(LIST)).toBe(2)
      await rowsSettle(page)
      // 일정이 새로 와 왼쪽이 바뀐 바로 뒤에 누른 것도 받는다.
      const answered = page.waitForResponse((response) => response.url().includes('fromDate'))
      list.release()
      await answered
      const { x, y } = await middle(button(page, '한예제 출석'))
      await page.mouse.click(x, y)
      await expect(line(page, '한예제').getByRole('group')).toHaveAccessibleName('한예제 출석, 지금 출석')
      expect(fake.sent).toHaveLength(1)
      // 명단이 먼저 왔어도 이미 읽고 있던 일정을 또 읽지 않는다.
      expect(fake.count(LIST)).toBe(2)
    })
  }

  test('줄이 밀린 뒤 누른 대리 취소는 창에 그 줄의 사람이 나온다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: classPath('k7') })
    const { x, y } = await middle(opener(page))
    fake.cancelled.add('k7-b1')
    await button(page, '수업 상세 다시 읽기').click()
    await expect(line(page, '이샘플')).toHaveCount(0)
    await page.mouse.click(x, y)
    // 한 줄이 빠져 그 자리에는 다음 사람이 있다.
    await expect(dialog(page).locator('dl')).toContainText('김가상')
    await expect(dialog(page).locator('dl')).toContainText('010-0000-0103')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels.map(({ bookingId }) => bookingId)).toEqual(['k7-b6'])
  })
})

test.describe('회원 상세에서', () => {
  test('AW-13 cancel: 취소하면 그 예약이 취소됨으로 보인다', async ({ page, server }) => {
    const fake = serveCancel(server)
    await openAsHead(page, server, { path: MEMBER })
    const own = bookingLine(page, '저녁 리포머 밸런스').first()
    await own.getByRole('button', { name: /대리 취소$/ }).click()
    await expect(dialog(page).locator('dl')).toContainText('저녁 리포머 밸런스2027-01-12(화) 19:00~19:50')
    await expect(effects(page).last()).toHaveText(CLOSED)
    // 화면에 없던 취소 마감을 따로 읽는다.
    expect(fake.calls).toEqual(['info'])
    await look(page, ALL_WIDTHS)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(own).toContainText('취소됨')
    await expect(own.getByRole('button', { name: /대리 취소$/ })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: NAME, level: 2 })).toBeFocused()
    // 화면을 열 때, 창을 열 때, 보내기 직전, 끝난 뒤
    expect(fake.reads('m6')).toBe(4)
    expect(fake.calls).toEqual(['info'])
    await look(page, ALL_WIDTHS)
  })

  test('AW-13 cancel-unknown: 닫은 뒤 그 예약의 버튼만 막는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', disconnect)
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: MEMBER })
    const own = bookingLine(page, '저녁 리포머 밸런스').first()
    await own.getByRole('button', { name: /대리 취소$/ }).click()
    await run(page).click()
    await expect(alert(page)).toContainText('취소됐는지 확인하지 못했어요')
    await back(page).click()
    await expect(own.getByRole('alert')).toHaveText(LOST)
    await expect(own.getByRole('button', { name: /대리 취소$/ })).toHaveAccessibleDescription(LOST)
    await expect(bookingOpener(page, '리커버리 요가').first()).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
  })

  test('권한이 가장 적은 코치가 끝까지 취소한다. 볼 수 없는 것은 부르지 않는다', async ({ page, server }) => {
    const permissions = ['member_read', 'booking_manage'] as const
    const fake = serveCancel(server, { permissions: [...permissions] })
    await page.setViewportSize({ width: 360, height: 760 })
    await openAsCoach(page, server, [...permissions], { path: MEMBER })
    const own = bookingLine(page, '저녁 리포머 밸런스').first()
    await expect(page.getByRole('link', { name: /수업 보기$/ })).toHaveCount(0)
    await own.getByRole('button', { name: '저녁 리포머 밸런스, 할 일 펼치기' }).click()
    await look(page, [360])
    await own.getByRole('button', { name: /대리 취소$/ }).click()
    await expect(dialog(page).locator('dl')).toHaveText(
      '회원알렉산드라 마리아 가상로바 등록됨010-0000-0106수업저녁 리포머 밸런스2027-01-12(화) 19:00~19:50',
    )
    // 수강권을 볼 수 없어 기간제인지 모른다.
    await expect(effects(page).first()).toHaveText(EITHER_PASS)
    await expect(effects(page).last()).toHaveText(EITHER)
    await look(page, ALL_WIDTHS)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(own).toContainText('취소됨')
    expect(fake.calls).toEqual([])
    expect(fake.cancels.map(({ bookingId }) => bookingId)).toEqual(['k7-b5'])
  })

  test('수강권을 볼 수 없는 코치에게는 쓸 수 없다는 경고만 하고 횟수를 단정하지 않는다', async ({ page, server }) => {
    const permissions = ['member_read', 'booking_manage'] as const
    const fake = serveCancel(server, { permissions: [...permissions] })
    fake.changes.set('k7-b5', { warningRequired: true })
    await openAsCoach(page, server, [...permissions], { path: MEMBER })
    await bookingOpener(page, '저녁 리포머 밸런스').first().click()
    await expect(alert(page)).toHaveText(`이 수강권은 지금 쓸 수 없어요${ACKNOWLEDGE}`)
    await expect(effects(page).first()).toHaveText(EITHER_PASS)
    await look(page, ALL_WIDTHS)
  })

  test('예약 관리가 없는 코치에게는 버튼이 없다', async ({ page, server }) => {
    const permissions = ['member_read', 'schedule_read', 'roster_read', 'attendance_write'] as const
    serveCancel(server, { permissions: [...permissions] })
    await openAsCoach(page, server, [...permissions], { path: classPath('k7') })
    await expect(line(page, NAME)).toBeVisible()
    await expect(page.getByRole('button', { name: /대리 취소$/ })).toHaveCount(0)
    await roster(page).getByRole('link', { name: NAME }).click()
    await expect(bookingLine(page, '저녁 리포머 밸런스').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /대리 취소$/ })).toHaveCount(0)
  })
})

test.describe('역할과 정지', () => {
  test('앱 관리자는 끝나기 전에도 사유가 필수고 note로 보낸다', async ({ page, server }) => {
    const fake = serveCancel(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(note(page)).toHaveAccessibleName('사유 (필수)')
    await expect(note(page)).toHaveAccessibleDescription('이 센터의 최고 관리자와 앱 관리자가 볼 수 있어요. 개인정보와 비밀번호는 적지 마세요.')
    // 끝나지 않은 수업이다. 사유가 필수인 것만 보고 지난 기록이라고 하지 않는다.
    await expect(effects(page).nth(2)).toHaveText('회원에게 수업 취소 알림이 가요.')
    await run(page).click()
    await expect(alert(page)).toHaveText('사유를 적어 주세요.')
    expect(fake.reads('m6')).toBe(1)
    await note(page).fill('센터 요청')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.cancels[0]!.body).toStrictEqual({
      note: '센터 요청',
      cancelReview: 'review-k7-b5',
      warningConfirmed: false,
      requestId: expect.any(String),
    })
  })

  test('AW-27 suspended-cancel: 앱 관리자는 정지 중에도 취소하고 자동 확정이 멈춘다는 안내를 본다', async ({ page, server }) => {
    serveCancel(server, { classes: [FULL], byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: classPath('k9'), suspended: true })
    await opener(page).click()
    await expect(effects(page)).toHaveCount(7)
    await expect(effects(page).nth(4)).toHaveText(/^센터 정지 중에는 빈자리가 나도/)
    await expect(dialog(page)).not.toContainText('대기 1순위')
    await look(page, ALL_WIDTHS)
  })

  test('앱 관리자가 수업을 읽지 못하면 어느 알림이 가는지 말하지 않는다', async ({ page, server }) => {
    const fake = serveCancel(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: classPath('k3') })
    await expect(opener(page)).toBeVisible()
    fake.answers.info = unavailable
    await opener(page).click()
    await expect(effects(page).nth(2)).toHaveText('회원에게 알림이 가요.')
    await expect(effects(page).last()).toHaveText(EITHER)
  })

  for (const [where, path] of [
    ['명단', classPath('k7')],
    ['회원 상세', MEMBER],
  ] as const) {
    test(`정지 센터의 직원에게는 막고 까닭을 잇는다: ${where}`, async ({ page, server }) => {
      serveCancel(server)
      await openAsHead(page, server, { path, suspended: true })
      const own = where === '명단' ? opener(page) : bookingOpener(page, '저녁 리포머 밸런스').first()
      await expect(own).toHaveAttribute('aria-disabled', 'true')
      await expect(own).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
      await own.click({ force: true })
      await expect(dialog(page)).toHaveCount(0)
    })
  }

  test('보내는 사이 정지됐으면 알린다. 정지인지 모르는 채 닫으면 창 밖에서 다시 확인할 때까지 모두 막는다', async ({ page, server }) => {
    const fake = serveCancel(server)
    fake.cancelReplies.set('k7-b5', changed)
    await openAsHead(page, server, { path: classPath('k7') })
    await opener(page).click()
    await expect(run(page)).toBeVisible()
    server.next('centers', unavailable)
    await run(page).click()
    await expect(alert(page)).toHaveText('센터 상태를 확인하지 못했어요취소하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인')
    await back(page).click()
    const outside = roster(page).getByRole('alert')
    await expect(outside).toContainText('센터 상태를 확인하지 못했어요')
    for (const name of [`${NAME} 대리 취소`, '최가상 대리 취소', '최가상 출석']) {
      await expect(button(page, name)).toHaveAttribute('aria-disabled', 'true')
      await expect(button(page, name)).toHaveAccessibleDescription(/센터 상태를 확인하지 못했어요/)
    }
    await look(page, ALL_WIDTHS)
    server.use({ ...COACH, role: 'head', centers: [{ ...center('head'), centerStatus: 'suspended' }] } as never)
    await button(page, '다시 확인').click()
    await expect(outside).toHaveCount(0)
    await expect(opener(page)).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
  })

  for (const when of ['창을 열 때', '보낼 때'] as const) {
    test(`권한이 없어졌으면 다시 확인하고 버튼 없이 그 수업을 다시 연다: ${when}`, async ({ page, server }) => {
      const before = ['member_read', 'schedule_read', 'roster_read', 'booking_manage'] as const
      const fake = serveCancel(server, { permissions: [...before] })
      await openAsCoach(page, server, [...before], { path: classPath('k7') })
      await expect(opener(page)).toBeVisible()
      const lose = () => server.use({ ...COACH, centers: [{ ...center('coach', ['schedule_read', 'roster_read']), version: 2 }] })
      if (when === '창을 열 때') {
        lose()
        fake.memberReplies.set('m6', reject(403, 'ACCESS_DENIED'))
        await opener(page).click()
      } else {
        await opener(page).click()
        await expect(run(page)).toBeVisible()
        lose()
        fake.cancelReplies.set('k7-b5', reject(403, 'ACCESS_DENIED'))
        await run(page).click()
      }
      await expect(page.getByRole('status').filter({ hasText: '예약을 취소하지 못해 권한을 다시 확인했어요' })).toBeVisible()
      await expect(page).toHaveURL(classPath('k7'))
      await expect(roster(page)).toContainText(NAME)
      await expect(page.getByRole('button', { name: /대리 취소$/ })).toHaveCount(0)
      await expect(dialog(page)).toHaveCount(0)
    })
  }

  test('휴대폰: 카드를 펼치면 회원 보기와 대리 취소가 떨어져 있다', async ({ page, server }) => {
    serveCancel(server, { classes: WEEK })
    await page.setViewportSize({ width: 360, height: 760 })
    await openAsHead(page, server, { path: classPath('k7') })
    await expect(line(page, NAME)).toBeVisible()
    await expect(opener(page)).toBeHidden()
    await button(page, `${NAME}, 할 일 펼치기`).click()
    const left = (await roster(page).getByRole('link', { name: `${NAME} 회원 보기` }).boundingBox())!
    const right = (await opener(page).boundingBox())!
    expect(right.x - (left.x + left.width)).toBeGreaterThan(40)
    await look(page, [360])
  })
})
