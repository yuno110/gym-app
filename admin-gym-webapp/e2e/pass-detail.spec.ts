import type { Locator, Page } from '@playwright/test'
import { COACH, center, disconnect, HEAD, notOurs, reject } from './fake/auth'
import { held } from './fake/classes'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, move } from './fake/frame'
import { button } from './fake/login'
import { booking, crowd, LONG_NAMES, monthPass, pass, personOf, TODAY } from './fake/members'
import { parts, passPath, serveRevoke } from './fake/pass-detail'
import { drawn, handStops } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-31 수강권 상세와 회수(5-1). m6은 알렉산드라 마리아 가상로바이고 p1은 횟수제, p2는 기간이 끝난 기간제다.
test.use({ workScreens: true })

const DETAIL = passPath('m6', 'p1')
const MEMBER = '/centers/c1/members/m6'
const NAME = '알렉산드라 마리아 가상로바'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const accessDenied = reject(403, 'ACCESS_DENIED')
const LOADING = '수강권을 불러오고 있어요'
const FAILED = '수강권을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도'
const STALE = '새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도'
const MISSING = '이 수강권을 찾을 수 없어요회원 상세에서 수강권을 다시 확인해 주세요.회원 상세로'
const ALREADY = '이미 회수된 수강권이에요다른 사람이 먼저 회수했어요. 돌아가면 수강권을 다시 읽어요.'
const LOST = '회수됐는지 확인하지 못했어요. 다시 회수하지 마세요.다시 읽어 회수됨으로 바뀌었는지 확인해 주세요.'
const SUSPENDED = '그사이 센터가 정지됐어요회수하지 않았어요. 정지가 풀리면 다시 회수해 주세요.'

const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 900 })
const middle = async (target: Locator) => {
  const { x, y, width, height } = (await target.boundingBox())!
  return { x: x + width / 2, y: y + height / 2 }
}
/** 확인창을 열고 화면에 나올 때까지 기다린다. */
async function ask(page: Page) {
  const { opener, dialog } = parts(page)
  await opener.click()
  await drawn(dialog)
}

test.describe('상세', () => {
  test('AW-31 detail: 회원 상세의 수강권을 누르면 열리고, 목록과 기본 정보와 홀딩을 보인다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    server.always('query', unavailable)
    await openAsHead(page, server, { path: MEMBER })
    await page.getByRole('link', { name: '그룹 10회권' }).click()
    await expect(page).toHaveURL(DETAIL)
    const { title, rows, facts, holds, history, bookings, opener } = parts(page)
    await expect(title).toHaveText('그룹 10회권')
    await expect(title).toBeFocused()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NAME)
    await expect(rows).toHaveText(['그룹 10회권2027-01-04 ~ 2027-04-032 / 10회', '요가 1개월권2026-12-01 ~ 2026-12-31무제한만료'])
    await expect(rows.first().getByRole('link')).toHaveAttribute('aria-current', 'true')
    await expect(facts).toHaveText(
      '종류횟수제기간2027-01-04 ~ 2027-04-03남은 횟수2회 / 전체 10회남은 취소5회 / 한도 5회홀딩 한도14일 · 2회수업 종류그룹 필라테스, 요가',
    )
    await expect(holds).toHaveText('홀딩남은 일수 14일남은 횟수 2회홀딩한 기록이 없어요.')
    await expect(history).toBeHidden()
    await expect(bookings).toBeHidden()
    await expect(opener).toHaveCount(1)
    // 5-2에서 만들 것은 자리도 보이지 않는다.
    await expect(page.getByText('홀딩 신청')).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await page.getByRole('link', { name: '회원 상세로' }).click()
    await expect(page).toHaveURL(MEMBER)
    expect(fake.sent).toEqual([])
  })

  test('AW-31 history: 단추로 바꿔 보고, 수업이 없는 이력도 종류와 증감을 보인다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { tab, holds, history } = parts(page)
    await tab('사용 이력').click()
    await expect(tab('사용 이력')).toHaveAttribute('aria-pressed', 'true')
    await expect(tab('홀딩')).toHaveAttribute('aria-pressed', 'false')
    await expect(holds).toBeHidden()
    const lines = history.getByRole('listitem')
    await expect(lines).toHaveCount(9)
    await expect(lines.nth(0)).toHaveText('센터 조정2027-01-12 11:30+1회')
    await expect(lines.nth(1)).toHaveText('복구2027-01-11 11:00+1회')
    await expect(lines.nth(2)).toHaveText('차감 · 저녁 리포머 밸런스 2027-01-14(목) 19:002027-01-09 09:45-1회')
    await look(page, ALL_WIDTHS)
  })

  test('AW-31 bookings: 같은 수강권의 예약만 지난 것까지 보인다', async ({ page, server }) => {
    const m6 = personOf('m6')
    serveRevoke(server, {
      people: [{ ...m6, bookings: [...m6.bookings, booking('k9', '2027-01-20', '10:00', '다른 수강권의 요가', { passId: 'p2' })] }],
    })
    await openAsHead(page, server, { path: DETAIL })
    const { tab, bookings } = parts(page)
    await tab('예약').click()
    const lines = bookings.getByRole('listitem')
    await expect(lines).toHaveCount(8)
    await expect(lines.nth(0)).toHaveText('매트 베이직2027-01-11(월) 10:00~10:50출석')
    await expect(lines.nth(2)).toHaveText('매트 베이직2027-01-12(화) 10:00~10:50결석')
    await expect(lines.nth(3)).toHaveText('저녁 리포머 밸런스2027-01-12(화) 19:00~19:50예약')
    await expect(lines.nth(7)).toHaveText('주말 매트 베이직2027-01-16(토) 10:00~10:50대기')
    await look(page, ALL_WIDTHS)
  })

  test('AW-31 unlimited: 기간제는 무제한과 제한 없음이고, 이력이 없는 까닭을 말한다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsHead(page, server, { path: passPath('m6', 'p2') })
    const { detail, facts, tab, history, bookings } = parts(page)
    await expect(detail.locator('header')).toContainText('요가 1개월권만료')
    await expect(facts).toHaveText(
      '종류기간제기간2026-12-01 ~ 2026-12-31남은 횟수무제한남은 취소제한 없음홀딩 한도14일 · 2회수업 종류요가',
    )
    await tab('사용 이력').click()
    await expect(history).toHaveText('사용 이력기간제는 횟수를 차감하지 않아 이력이 없어요.')
    await tab('예약').click()
    await expect(bookings).toHaveText('이 수강권의 예약예약한 기록이 없어요.')
    await look(page, ALL_WIDTHS)
  })

  test('AW-31 holding: 홀딩의 상태 다섯을 서버의 값으로 보인다', async ({ page, server }) => {
    const hold = (holdId: string, startsOn: string, end: string, status: 'ended' | 'ended_early' | 'cancelled' | 'ongoing' | 'scheduled', effectiveEnd = end) =>
      ({ holdId, startsOn, requestedEnd: end, effectiveEnd, status })
    const holds = [
      hold('h1', '2026-12-01', '2026-12-03', 'ended'),
      hold('h2', '2026-12-10', '2026-12-15', 'ended_early', '2026-12-12'),
      hold('h3', '2026-12-20', '2026-12-20', 'cancelled'),
      hold('h4', TODAY, '2027-01-18', 'ongoing'),
      hold('h5', '2027-02-01', '2027-02-02', 'scheduled'),
    ]
    serveRevoke(server, { people: [{ ...personOf('m5'), passes: [pass({ holds, holdDaysLeft: 0, holdsLeft: 0 })] }] })
    await openAsHead(page, server, { path: passPath('m5', 'p1') })
    const { detail, holds: region } = parts(page)
    await expect(detail.locator('header')).toContainText('그룹 10회권홀딩 중')
    await expect(region).toContainText('남은 일수 0일남은 횟수 0회')
    await expect(region.getByRole('listitem')).toHaveText([
      '2026-12-01 ~ 2026-12-03끝남',
      '2026-12-10 ~ 2026-12-152026-12-12에 끝났어요조기 종료',
      '2026-12-20 ~ 2026-12-20취소됨',
      '2027-01-12 ~ 2027-01-18진행 중',
      '2027-02-01 ~ 2027-02-02예정',
    ])
    await look(page, ALL_WIDTHS)
  })

  test('AW-31 revoked: 회수된 때를 보이고 회수 버튼이 어느 폭에도 없다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsHead(page, server, { path: passPath('m4', 'p3') })
    const { detail, facts, opener } = parts(page)
    await expect(detail.locator('header')).toContainText('그룹 10회권회수됨')
    await expect(facts).toContainText('회수한 때2026-11-12 14:20')
    await expect(opener).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await resize(page, 360)
    await expect(opener).toHaveCount(0)
    await expect(detail.getByText('회수하면 되돌릴 수 없어요.')).toHaveCount(0)
  })

  test('AW-31 loading: 읽는 동안 제목이 초점을 받고, 이름이 와도 초점이 사라지지 않는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: '/centers/c1/members/m6/passes/p2' })
    const { detail, title, opener } = parts(page)
    await expect(title).toHaveText('요가 1개월권')
    const slow = held(fake.member)
    fake.answers.member = slow.answer
    await move(page, passPath('m5', 'p1'))
    await expect(detail).toHaveText(`수강권 상세${LOADING}`)
    await expect(title).toBeFocused()
    await expect(opener).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    slow.release()
    await expect(title).toHaveText('그룹 10회권')
    await expect(title).toBeFocused()
  })

  for (const [name, answer] of [
    ['503', unavailable],
    ['응답 없음', disconnect],
    ['모르는 응답', notOurs],
  ] as const) {
    test(`AW-31 error: ${name}이면 없는 수강권이라고 하지 않고 다시 시도하게 한다`, async ({ page, server }) => {
      const fake = serveRevoke(server)
      fake.answers.member = answer
      await openAsHead(page, server, { path: DETAIL })
      const { detail, title, facts } = parts(page)
      await expect(detail.getByRole('alert')).toHaveText(FAILED)
      if (name === '503') await look(page, ALL_WIDTHS)
      fake.answers.member = fake.member
      await button(page, '다시 시도').click()
      await expect(facts).toContainText('횟수제')
      await expect(title).toBeFocused()
    })
  }

  test('AW-31 missing: 없는 수강권이면 비슷한 것을 열지 않고 회원 상세로 보낸다', async ({ page, server }) => {
    serveRevoke(server)
    server.always('query', unavailable)
    await openAsHead(page, server, { path: passPath('m6', 'p9') })
    const { detail, rows, opener } = parts(page)
    await expect(detail).toHaveText(`수강권 상세${MISSING}`)
    await expect(rows).toHaveCount(2)
    await expect(page.locator('main [aria-current]')).toHaveCount(0)
    await expect(opener).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await resize(page, 360)
    await detail.getByRole('link', { name: '회원 상세로' }).click()
    await expect(page).toHaveURL(MEMBER)
  })

  test('AW-31 types-error: 종류의 이름을 읽지 못하면 몇 개인지만 보이고, 다시 읽으면 이름이 나온다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.types.answers.list = unavailable
    await openAsHead(page, server, { path: DETAIL })
    const { facts, reload, detail } = parts(page)
    await expect(facts).toContainText('수업 종류종류 2개')
    await expect(detail.getByRole('alert')).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    fake.types.answers.list = fake.types.usual.list
    await reload.click()
    await expect(facts).toContainText('수업 종류그룹 필라테스, 요가')
  })

  test('다시 읽지 못하면 앞의 내용을 두고 알리며, 그동안 회수를 막는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { detail, reload, facts, opener, dialog, title } = parts(page)
    await expect(facts).toContainText('횟수제')
    const slow = held(unavailable)
    fake.answers.member = slow.answer
    await reload.click()
    await expect(detail.locator('[inert]').last()).toHaveCSS('opacity', '0.5')
    slow.release()
    await expect(detail.getByRole('alert')).toHaveText(STALE)
    await expect(facts).toContainText('횟수제')
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    await expect(opener).toHaveAccessibleDescription(/새로 읽지 못했어요/)
    await opener.click({ force: true })
    await expect(dialog).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    fake.answers.member = fake.member
    await button(page, '다시 시도').click()
    await expect(detail.getByRole('alert')).toHaveCount(0)
    await expect(title).toBeFocused()
    await expect(opener).not.toHaveAttribute('aria-disabled')
  })

  test('이력이 많으면 50건씩 보이고, 긴 이름과 많은 예약이 넘치지 않는다', async ({ page, server }) => {
    const long = LONG_NAMES.joined
    const lesson = { title: long, startsAt: '2027-01-11T01:00:00Z', endsAt: '2027-01-11T01:50:00Z' }
    const history = Array.from({ length: 120 }, () => ({ kind: 'debit' as const, delta: -1, lesson, createdAt: '2027-01-10T01:00:00Z' }))
    const bookings = Array.from({ length: 120 }, (_, at) => booking(`c${at}`, '2027-01-13', '10:00', long))
    serveRevoke(server, {
      people: [{ ...crowd(1)[0]!, centerMemberId: 'm6', name: long, bookings, passes: [pass({ name: long, history }), monthPass({ name: LONG_NAMES.spaced })] }],
    })
    await openAsHead(page, server, { path: DETAIL })
    const { tab, history: region, bookings: own, dialog, run } = parts(page)
    await tab('사용 이력').click()
    await expect(region.getByRole('listitem')).toHaveCount(50)
    await button(page, '50건 더 보기').click()
    await expect(region.getByRole('listitem')).toHaveCount(100)
    await button(page, '20건 더 보기').click()
    await expect(region.getByRole('listitem')).toHaveCount(120)
    await expect(region.getByRole('button')).toHaveCount(0)
    await tab('예약').click()
    await expect(own.getByRole('listitem')).toHaveCount(120)
    await look(page, [360, 1440])
    await ask(page)
    await expect(dialog.locator('dl')).toContainText('예약 120건 · 대기 0건')
    // 창의 내용이 길어 안에서 스크롤한다. 실행 버튼은 아래에 붙어 있고 가로로는 넘치지 않는다.
    for (const width of [360, 1440]) {
      await resize(page, width)
      await expect(run).toBeInViewport({ ratio: 1 })
      const wide = await dialog.evaluate((box) => [box, ...box.querySelectorAll('div, dd, li')].filter((it) => it.scrollWidth > it.clientWidth + 1 && it.clientWidth > 0).length)
      expect(wide, `${width}px`).toBe(0)
    }
  })
})

test.describe('권한과 정지', () => {
  test('AW-31 suspended: 정지 센터의 직원은 보기만 하고 회수가 막힌다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL, suspended: true })
    const { facts, opener, dialog } = parts(page)
    await expect(facts).toContainText('횟수제')
    for (const width of [1440, 360]) {
      await resize(page, width)
      await expect(opener).toHaveAttribute('aria-disabled', 'true')
      await expect(opener).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
      await opener.click({ force: true })
      await expect(dialog).toHaveCount(0)
    }
    await look(page, ALL_WIDTHS)
    expect(fake.sent).toEqual([])
  })

  test('AW-31 denied-coach: 수강권 조회가 없는 코치에게는 주소로 열어도 조회하지 않는다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsCoach(page, server, ['schedule_read', 'member_read'], { path: DETAIL })
    await expect(page.getByRole('main')).toHaveText(
      '볼 수 없는 화면이에요지금 계정으로 쓸 수 있는 첫 화면으로 가 주세요.첫 화면으로 가기',
    )
    await look(page, ALL_WIDTHS)
    expect(server.calls()).toEqual(['refresh', 'me', 'centers'])
  })

  test('수강권 조회만 있는 코치에게는 회수 버튼이 없고, 권한이 없어 오지 않은 값이 없어도 예약이 보인다', async ({ page, server }) => {
    const permissions = ['member_read', 'pass_read'] as const
    serveRevoke(server, { permissions: [...permissions] })
    await openAsCoach(page, server, [...permissions], { path: DETAIL })
    const { facts, opener, bookings, detail } = parts(page)
    await expect(facts).toContainText('그룹 필라테스, 요가')
    await expect(opener).toHaveCount(0)
    await resize(page, 360)
    await expect(opener).toHaveCount(0)
    await expect(detail.getByText('회수하면 되돌릴 수 없어요.')).toHaveCount(0)
    await expect(bookings.getByRole('listitem')).toHaveCount(8)
  })

  test('연결이 끊긴 회원의 수강권도 회수하고, 알림이 가지 않는다고 알린다', async ({ page, server }) => {
    const fake = serveRevoke(server, { people: [{ ...personOf('m4'), passes: [pass({ passId: 'p3' })] }] })
    await openAsHead(page, server, { path: passPath('m4', 'p3') })
    await ask(page)
    const { effects, run, toast } = parts(page)
    await expect(effects.nth(3)).toHaveText('등록된 회원이 아니어서 알림은 가지 않아요.')
    await run.click()
    await expect(toast).toBeVisible()
    expect(fake.sent.map(({ passId }) => passId)).toEqual(['p3'])
  })
})

test.describe('회수', () => {
  test('AW-31 revoke: 누구의 어느 수강권인지와 생기는 일을 보이고, 끝나면 회수됨으로 바뀐다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { dialog, effects, reason, run, toast, title, detail, facts, rows, opener, tab, bookings } = parts(page)
    await ask(page)
    await expect(dialog.locator('dl')).toHaveText(
      '회원알렉산드라 마리아 가상로바010-0000-0106수강권그룹 10회권2027-01-04 ~ 2027-04-03오늘 이후 예약예약 6건 · 대기 1건' +
        '오늘 07:00 모닝 리포머오늘 10:00 매트 베이직오늘 19:00 저녁 리포머 밸런스오늘 20:00 체형 교정을 위한 소도구 필라테스 집중 클래스오늘 21:00 리커버리 요가',
    )
    await expect(effects).toHaveText([
      '시작 전인 예약과 대기가 모두 취소돼요. 취소된 예약의 횟수는 기록에 복구로 남아요.',
      '오늘 이미 시작한 수업의 예약은 취소되지 않아요.',
      '예정된 홀딩은 취소되고, 진행 중인 홀딩은 오늘로 끝나요.',
      '회원 앱의 수강권 목록에서 사라져요.',
      '회원에게 수강권 변경, 예약 취소, 대기 종료 알림이 가요.',
      '되돌릴 수 없어요. 다시 쓰게 하려면 새로 등록해야 해요.',
    ])
    await expect(reason).toHaveCount(0)
    await look(page, ALL_WIDTHS)

    const slow = held(fake.make)
    fake.answers.revoke = slow.answer
    await run.click()
    const busy = dialog.getByRole('button', { name: '회수하는 중' })
    await expect(busy).toHaveAttribute('aria-busy', 'true')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    slow.release()
    await expect(toast).toBeVisible()
    await expect(dialog).toHaveCount(0)
    await expect(title).toBeFocused()
    await expect(detail.locator('header')).toContainText('그룹 10회권회수됨')
    await expect(facts).toContainText('회수한 때2027-01-12 19:20')
    await expect(rows.first()).toContainText('회수됨')
    await expect(opener).toHaveCount(0)
    await tab('예약').click()
    await expect(bookings.getByRole('listitem').nth(3)).toContainText('19:00~19:50예약')
    await expect(bookings.getByRole('listitem').nth(4)).toContainText('취소됨')
    expect(fake.sent).toStrictEqual([{ passId: 'p1', body: { requestId: expect.any(String) } }])
    expect(fake.reads('m6')).toBe(2)
  })

  test('회수한 뒤 회원 상세로 가면 거기에도 회수됨이고 예약도 바뀌어 있다', async ({ page, server }) => {
    serveRevoke(server)
    server.always('query', unavailable)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, detail } = parts(page)
    await run.click()
    await expect(detail.locator('header')).toContainText('회수됨')
    await page.getByRole('link', { name: '회원 상세로' }).click()
    const member = page.getByRole('region', { name: '회원 상세' })
    await expect(member.getByRole('region', { name: '수강권' }).getByRole('listitem').first()).toContainText('그룹 10회권회수됨')
    await expect(member.getByRole('listitem').filter({ hasText: '리커버리 요가' })).toContainText('취소됨')
  })

  test('앱 관리자는 정지 센터에서도 회수하고, 사유가 비면 보내지 않는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsAppAdminInCenter(page, server, { path: DETAIL, suspended: true })
    await ask(page)
    const { reason, run, alert, toast } = parts(page)
    await expect(reason).toHaveAccessibleName('사유 (필수)')
    await reason.fill('   ')
    await run.click()
    await expect(alert).toHaveText('사유를 적어 주세요.')
    await expect(reason).toBeFocused()
    await look(page, ALL_WIDTHS)
    expect(fake.sent).toEqual([])
    await reason.fill('  환불 요청 ')
    await run.click()
    await expect(toast).toBeVisible()
    expect(fake.sent).toStrictEqual([{ passId: 'p1', body: { reason: '환불 요청', requestId: expect.any(String) } }])
  })

  test('앱 관리자의 사유를 서버가 받지 않으면 적던 것을 두고 다시 받는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = reject(400, 'INVALID_INPUT')
    await openAsAppAdminInCenter(page, server, { path: DETAIL })
    await ask(page)
    const { reason, run, alert, toast } = parts(page)
    await reason.fill('환불')
    await run.click()
    await expect(alert).toHaveText('사유를 다시 적어 주세요회수하지 않았어요.')
    await expect(reason).toHaveValue('환불')
    fake.answers.revoke = fake.make
    await reason.fill('환불 요청')
    await handStops(page)
    await run.click()
    await expect(toast).toBeVisible()
    expect(new Set(fake.sent.map(({ body }) => body.requestId)).size).toBe(2)
  })

  test('AW-31 revoke-changed: 다른 사람이 먼저 회수했으면 그렇게 말하고, 뒤의 화면은 이미 회수됨이다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    fake.revokeNow('p1')
    const { run, alert, back, dialog, detail, title, opener, toast } = parts(page)
    await run.click()
    await expect(alert).toHaveText(ALREADY)
    await expect(run).toHaveCount(0)
    await expect(dialog.locator('dl')).toContainText(NAME)
    await look(page, ALL_WIDTHS)
    await back.click()
    await expect(detail.locator('header')).toContainText('회수됨')
    await expect(title).toBeFocused()
    await expect(opener).toHaveCount(0)
    await expect(toast).toHaveCount(0)
    expect(fake.sent).toHaveLength(1)
  })

  test('409인데 정지도 아니고 회수돼 있지도 않으면 다른 사람이 회수했다고 하지 않는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = changed
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, alert, back, opener } = parts(page)
    const slow = held(fake.member)
    fake.answers.member = slow.answer
    await run.click()
    // 정지가 아닌 것을 알아도 회수됐는지 다 읽기 전에는 까닭을 말하지 않는다.
    await expect.poll(() => fake.reads('m6')).toBe(2)
    await expect(alert).toHaveText('센터 상태를 확인하고 있어요회수하지 않았어요.')
    slow.release()
    await expect(alert).toHaveText('잠시 문제가 생겼어요회수하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await back.click()
    await expect(opener).not.toHaveAttribute('aria-disabled')
  })

  test('창이 열린 사이 센터가 정지되면 정지라고 말하고, 닫은 뒤에도 회수가 막혀 있다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = changed
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    server.signIn({ ...HEAD, centers: [{ ...center('head'), centerStatus: 'suspended' }] })
    const { run, alert, back, opener } = parts(page)
    await run.click()
    await expect(alert).toHaveText(SUSPENDED)
    await back.click()
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    await expect(opener).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
  })

  test('정지됐는지 확인하지 못한 채 창을 닫으면 상세에서 다시 확인하고, 그동안 회수가 막힌다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = changed
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    server.always('centers', unavailable)
    const { run, alert, back, opener, detail } = parts(page)
    await run.click()
    await expect(alert).toContainText('센터 상태를 확인하지 못했어요')
    await back.click()
    await expect(detail.getByRole('alert')).toHaveText(
      '센터 상태를 확인하지 못했어요회수하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인',
    )
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    await expect(opener).toHaveAccessibleDescription(/센터 상태를 확인하지 못했어요/)
    await look(page, [360, 1440])
    expect(fake.sent).toHaveLength(1)
  })

  test('창이 열린 사이 권한을 잃으면 다시 확인하고, 수강권 조회가 남았으면 상세를 버튼 없이 다시 연다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = accessDenied
    await openAsCoach(page, server, ['schedule_read', 'member_read', 'pass_read', 'pass_manage'], { path: DETAIL })
    await ask(page)
    server.signIn({ ...COACH, centers: [center('coach', ['schedule_read', 'member_read', 'pass_read'])] })
    const { run, dialog, facts, opener } = parts(page)
    await run.click()
    await expect(page.getByRole('status').filter({ hasText: '수강권을 회수하지 못해 권한을 다시 확인했어요' })).toBeVisible()
    await expect(page).toHaveURL(DETAIL)
    await expect(facts).toContainText('횟수제')
    await expect(dialog).toHaveCount(0)
    await expect(opener).toHaveCount(0)
  })

  test('수강권 조회까지 잃었으면 회원 상세를 연다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    server.always('query', unavailable)
    fake.answers.revoke = accessDenied
    await openAsCoach(page, server, ['schedule_read', 'member_read', 'pass_read', 'pass_manage'], { path: DETAIL })
    await ask(page)
    server.signIn({ ...COACH, centers: [center('coach', ['schedule_read', 'member_read'])] })
    await parts(page).run.click()
    await expect(page).toHaveURL(MEMBER)
  })

  test('창이 열린 사이 다른 탭에서 계정이 바뀌었으면 새 계정으로 회수하지 않고 그 계정의 첫 화면으로 간다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, dialog, toast } = parts(page)
    server.expireTokens()
    server.signIn({ ...HEAD, accountId: 'account-other', loginId: 'example-other', centers: [center('head', [], 'c2')] })
    fake.answers.revoke = reject(401, 'SESSION_INVALID')
    await run.click()
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(page.getByRole('banner')).toContainText('가상 센터 c2')
    await expect(dialog).toHaveCount(0)
    await expect(toast).toHaveCount(0)
    expect(server.calls().filter((name) => name === 'revoke').length).toBeLessThanOrEqual(1)
    expect(fake.reads('m6')).toBe(1)
  })

  test('일시 장애면 같은 요청으로 다시 보내고, 다시 시도도 같은 요청이다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = unavailable
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, alert, dialog, toast } = parts(page)
    await holdClock(page)
    await run.click()
    await passUntil(page, () => fake.sent, 3)
    await expect(alert).toHaveText('잠시 문제가 생겼어요회수하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await page.clock.resume()
    fake.answers.revoke = fake.make
    await dialog.getByRole('button', { name: '다시 시도' }).click()
    await expect(toast).toBeVisible()
    expect(new Set(fake.sent.map(({ body }) => body.requestId)).size).toBe(1)
  })
})

test.describe('결과 모름', () => {
  test('AW-31 revoke-unknown: 다시 회수하지 말라고 하고, 그 수강권의 회수만 막는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, alert, back, detail, opener, rows, title, dialog } = parts(page)
    await run.click()
    await expect(alert).toHaveText(
      '회수됐는지 확인하지 못했어요다시 회수하지 마세요. 수강권을 다시 읽어 회수됨으로 바뀌었는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    await expect(run).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await back.click()
    await expect(detail.getByRole('alert')).toHaveText(LOST)
    await expect(title).toBeFocused()
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    await expect(opener).toHaveAccessibleDescription(/다시 회수하지 마세요/)
    await opener.click({ force: true })
    await expect(dialog).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    // 다른 수강권은 막지 않고, 다녀와도 막혀 있다.
    await resize(page, 1440)
    await rows.nth(1).click()
    await expect(title).toHaveText('요가 1개월권')
    await expect(opener).not.toHaveAttribute('aria-disabled')
    await expect(detail.getByRole('alert')).toHaveCount(0)
    await rows.nth(0).click()
    await expect(detail.getByRole('alert')).toHaveText(LOST)
    expect(fake.sent).toHaveLength(1)
    expect(server.bodies('commandResult')).toStrictEqual([
      { operation: 'revoke_pass', centerId: 'c1', input: { passId: 'p1' }, requestId: fake.sent[0]!.body.requestId },
    ])
  })

  test('결과를 모른 뒤 다시 읽어 회수돼 있으면 안내와 버튼이 사라진다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, back, detail, opener, reload } = parts(page)
    await run.click()
    await back.click()
    await expect(detail.getByRole('alert')).toHaveText(LOST)
    // 서버가 뒤늦게 끝냈다.
    fake.revokeNow('p1')
    await reload.click()
    await expect(detail.locator('header')).toContainText('회수됨')
    await expect(detail.getByRole('alert')).toHaveCount(0)
    await expect(opener).toHaveCount(0)
  })

  test('응답이 끊겨도 물어본 결과가 완료면 끝난 것이다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.revoke = (route) => {
      fake.revokeNow('p1')
      return disconnect(route)
    }
    server.always('commandResult', DONE)
    await openAsAppAdminInCenter(page, server, { path: DETAIL })
    await ask(page)
    const { reason, run, toast, detail } = parts(page)
    await reason.fill('환불 요청')
    await run.click()
    await expect(toast).toBeVisible()
    await expect(detail.locator('header')).toContainText('회수됨')
    expect(server.bodies('commandResult')).toMatchObject([{ operation: 'revoke_pass', input: { passId: 'p1', reason: '환불 요청' } }])
  })
})

test.describe('다른 수강권이 회수되지 않는다', () => {
  test('수강권을 옮겨 가면 창과 보내는 것이 모두 새로 연 수강권이다', async ({ page, server }) => {
    const people = [{ ...personOf('m6'), passes: [pass(), pass({ passId: 'p5', endsOn: '2027-05-03' }), monthPass()] }]
    const fake = serveRevoke(server, { people })
    await openAsHead(page, server, { path: DETAIL })
    const { rows, dialog, run, toast, title } = parts(page)
    await ask(page)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    // 이름이 같은 다른 수강권으로 옮긴 바로 뒤에 누른다.
    await rows.nth(1).click()
    await ask(page)
    await expect(page).toHaveURL(passPath('m6', 'p5'))
    await expect(dialog.locator('dl')).toContainText('2027-01-04 ~ 2027-05-03')
    await expect(dialog.locator('dl')).toContainText('예약 0건 · 대기 0건')
    await run.click()
    await expect(toast).toBeVisible()
    await expect(rows.nth(1)).toContainText('회수됨')
    await expect(rows.nth(0)).not.toContainText('회수됨')
    await expect(title).toHaveText('그룹 10회권')
    expect(fake.sent.map(({ passId }) => passId)).toEqual(['p5'])
  })

  test('다시 읽는 답을 기다리는 동안에는 옮길 수도 회수할 수도 없다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { reload, opener, dialog, rows, facts } = parts(page)
    await expect(facts).toContainText('횟수제')
    const [spot, other] = [await middle(opener), await middle(rows.nth(1))]
    const slow = held(fake.member)
    fake.answers.member = slow.answer
    await reload.click()
    await expect(page.locator('main ul[inert]')).toHaveCount(1)
    await page.mouse.click(other.x, other.y)
    await page.mouse.click(spot.x, spot.y)
    await expect(page).toHaveURL(DETAIL)
    await expect(dialog).toHaveCount(0)
    slow.release()
    await opener.click()
    await expect(dialog).toBeVisible()
  })

  test('창이 열린 사이 뒤로 갔다 다른 수강권을 열면 창이 남지 않고, 보낸 것도 없다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: passPath('m6', 'p2') })
    const { rows, dialog, title } = parts(page)
    await rows.nth(0).click()
    await expect(title).toHaveText('그룹 10회권')
    await ask(page)
    await page.goBack()
    await expect(title).toHaveText('요가 1개월권')
    await expect(dialog).toHaveCount(0)
    expect(fake.sent).toEqual([])
  })

  test('보내는 중에 떠나 다른 수강권을 보면 그 화면은 그대로이고, 끝나면 누구의 어느 수강권인지 알린다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    const slow = held(fake.make)
    fake.answers.revoke = slow.answer
    await openAsHead(page, server, { path: passPath('m6', 'p2') })
    const { rows, run, title, opener, detail } = parts(page)
    await rows.nth(0).click()
    await ask(page)
    await run.click()
    await expect.poll(() => fake.sent.length).toBe(1)
    await page.goBack()
    await leaveTo(page, title.filter({ hasText: '요가 1개월권' }), '처리 중인 일이 있어요')
    await expect(opener).not.toHaveAttribute('aria-busy')
    // 보낸 수강권으로 돌아오면 끝날 때까지 다시 누를 수 없다.
    await rows.nth(0).click()
    await expect(opener).toHaveText('회수하는 중')
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    slow.release()
    await expect(page.getByRole('status').filter({ hasText: '앞서 보낸 것이 처리됐어요' })).toContainText(
      `${NAME} 그룹 10회권 · 수강권을 회수했어요`,
    )
    await expect(detail.locator('header')).toContainText('회수됨')
    expect(fake.sent.map(({ passId }) => passId)).toEqual(['p1'])
  })

  for (const width of [360, 1440]) {
    test(`${width}: 여는 버튼과 실행 버튼을 거듭 눌러도 읽을 새 없이 회수되지 않고, 실행을 두 번 눌러도 한 번만 간다`, async ({ page, server }) => {
      const fake = serveRevoke(server)
      await resize(page, width)
      await openAsHead(page, server, { path: DETAIL })
      const { dialog, run, opener, toast } = parts(page)
      await ask(page)
      const spot = await middle(run)
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await opener.click()
      for (let press = 0; press < 12; press += 1) {
        await page.mouse.click(spot.x, spot.y)
        await page.waitForTimeout(50)
      }
      await expect(dialog).toBeVisible()
      expect(fake.sent).toEqual([])
      await handStops(page)
      await page.mouse.dblclick(spot.x, spot.y)
      await expect(toast).toBeVisible()
      expect(fake.sent).toHaveLength(1)
    })
  }

  test('회수를 마치고 새 값이 오기 전에는 회수를 다시 누를 수 없다. 읽지 못하면 막힌 채로 알린다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const slow = held(unavailable)
    const { run, dialog, opener, toast, detail } = parts(page)
    fake.answers.revoke = (route) => {
      fake.answers.member = slow.answer
      return fake.make(route)
    }
    await run.click()
    await expect(toast).toBeVisible()
    await expect(dialog).toHaveCount(0)
    await opener.click({ force: true })
    await expect(dialog).toHaveCount(0)
    slow.release()
    await expect(detail.getByRole('alert')).toHaveText(STALE)
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    expect(fake.sent).toHaveLength(1)
  })
})

test('AW-31 360: 회수 버튼은 예약 아래 맨 끝에 하나이고, PC에서는 머리에 다시 읽기와 떨어져 하나다', async ({ page, server }) => {
  serveRevoke(server)
  await openAsHead(page, server, { path: DETAIL })
  const { facts, holds, history, bookings, opener, reload, detail } = parts(page)
  await expect(facts).toContainText('횟수제')
  const [own, other] = [(await opener.boundingBox())!, (await reload.boundingBox())!]
  expect(own.x - (other.x + other.width)).toBeGreaterThanOrEqual(16)
  expect(Math.abs(own.y - other.y)).toBeLessThan(2)

  for (const width of [360, 768]) {
    await resize(page, width)
    await expect(opener).toHaveCount(1)
    await expect(detail.getByRole('group', { name: '보는 내용' })).toHaveCount(0)
    const tops = await Promise.all([facts, holds, history, bookings, opener].map(async (it) => (await it.boundingBox())!.y))
    expect(tops).toEqual([...tops].sort((a, b) => a - b))
    const last = await detail.evaluate((box) => [...box.querySelectorAll('button')].filter((it) => it.checkVisibility()).at(-1)!.textContent)
    expect(last).toBe('수강권 회수')
  }
})
