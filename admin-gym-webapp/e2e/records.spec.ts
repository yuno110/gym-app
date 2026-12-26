import type { StaffCentersSuccess } from '../../contracts/generated/admin/types.gen.js'
import { serveAccounts } from './fake/accounts'
import { center, COACH, reject, succeed, type FakeAuth } from './fake/auth'
import { formParts, serveCenters } from './fake/center-detail'
import { MOCKUP_CENTERS, openSwitch, staffCenter } from './fake/centers'
import { AS_OF } from './fake/classes'
import { accountButton, leaveTo, logOut, menus, move } from './fake/frame'
import { button, loginId, PASSWORD } from './fake/login'
import { closeButton, expectClosed, inDialog, NEW_CODE, openFromMenu, serveOtp, servePassword } from './fake/my-account'
import { handStops } from './fake/press'
import { activity, login, many, recordParts, RECORDS, serveRecords, WEEK } from './fake/records'
import { comeBack, leaveSite } from './fake/restored'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-04 로그인 및 활동 기록(작업 7-6). 화면의 시계는 2027-01-12 19:20이고 처음 기간은 1/6~1/12다.
test.use({ workScreens: true })
test.beforeEach(({ page }) => page.clock.install({ time: new Date(AS_OF) }))

const WIDTHS = [...ALL_WIDTHS, 599, 600]
/** 200줄이 넘는 화면은 보는 데 오래 걸려 폭을 줄인다. */
const LONG = [360, 768, 1440]
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const invalid = reject(400, 'INVALID_INPUT')
const EDITED = '아래는 바꾸기 전에 고른 조건의 기록이에요. 바꾼 조건으로 보려면 “기록 보기”를 눌러 주세요.'
const NO_NAME = '센터 이름을 확인하지 못했어요'
const MORE_FAILED = '이전 기록을 더 불러오지 못했어요다시 시도'
const link = '로그인 및 활동 기록'

const centerReads = (server: FakeAuth) => server.calls().filter((name) => name === 'platformCenters').length
/** 활동 기록을 다시 읽고, 새로 읽은 것이 보일 때까지 기다린다. */
async function reread(it: ReturnType<typeof recordParts>, server: FakeAuth) {
  const held = server.hold('activity-history')
  await it.reload.click()
  await held.arrived
  await expect(it.list.locator('[inert]')).toHaveCount(1)
  held.release()
  await expect(it.list.locator('[inert]')).toHaveCount(0)
}

test.describe('두 기록', () => {
  test('AW-04 logs: 계정 메뉴에서 열면 최근 이레의 로그인 기록을 한국 날짜로 끊어 보인다', async ({ page, server }) => {
    const fake = serveRecords(server)
    await openAsAppAdmin(page, server)
    await accountButton(page).click()
    await page.getByRole('link', { name: link }).click()
    const it = recordParts(page)
    await expect(page).toHaveURL(RECORDS)
    await expect(it.title).toBeFocused()
    await expect(it.list).toHaveAccessibleName('로그인 기록')
    await expect(it.rows).toHaveText([
      '2027-01-12 19:03번호 확인(로그인)성공',
      '2027-01-12 19:02비밀번호 입력성공',
      '2027-01-11 18:38번호 확인(로그인)실패',
      '2027-01-11 18:38비밀번호 입력성공',
      '2027-01-07 10:46비밀번호 변경성공',
      '2027-01-07 10:45현재 비밀번호 확인실패',
      '2027-01-06 00:00로그아웃성공',
    ])
    await expect(it.from).toHaveValue('2027-01-06')
    await expect(it.to).toHaveValue('2027-01-12')
    await expect(it.more).toHaveCount(0)
    await expect(it.main).toContainText('내 기록만 보이고 1년 동안 보관해요.비밀번호 입력에 성공해도 번호까지 확인해야 로그인이 끝나요.실패한 이유는 보이지 않아요.')
    // 전체 건수를 말하지 않는다.
    await expect(it.main).not.toContainText(/\d건/)
    expect(fake.asked).toEqual({ login: [WEEK], activity: [] })
    await look(page, WIDTHS)
  })

  test('AW-04 logs-work: 활동은 같은 줄이 이어져도 그대로 두고 센터 이름을 맞춘다. 센터가 없으면 비운다', async ({ page, server }) => {
    const fake = serveRecords(server)
    server.useCenters(MOCKUP_CENTERS)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.rows).toHaveCount(7)
    // 로그인 기록만 볼 때는 센터 목록을 읽지 않는다.
    expect(server.calls().filter((name) => name === 'platformCenters')).toEqual([])
    await it.activity.click()
    await expect(it.activity).toBeFocused()
    await expect(it.activity).toHaveAttribute('aria-pressed', 'true')
    await expect(it.list).toHaveAccessibleName('활동 기록')
    const [c1, c3] = [MOCKUP_CENTERS[0]!.name, MOCKUP_CENTERS[2]!.name]
    await expect(it.rows).toHaveText([
      '2027-01-12 19:16전체 센터 목록 보기성공',
      `2027-01-12 11:20코치 비밀번호 초기화${c1}성공`,
      `2027-01-12 11:05회원 상세 보기${c1}성공`,
      `2027-01-12 11:05회원 상세 보기${c1}성공`,
      `2027-01-11 09:40연결할 회원 후보 보기${c3}실패`,
      '2027-01-06 14:01센터 생성실패',
    ])
    await expect(it.main).toContainText('화면을 하나 열어도 여러 줄이 남을 수 있어서 비슷한 줄이 이어지기도 해요.실패한 이유와 대상은 보이지 않아요.')
    expect(fake.asked).toEqual({ login: [WEEK], activity: [WEEK] })
    await expect(it.operation.locator('optgroup')).toHaveCount(9)
    await expect(it.operation.locator('option')).toHaveCount(60)
    await expect(it.center.locator('option')).toHaveCount(9)
    await look(page, WIDTHS)
  })

  test('기록을 바꾸면 앞에서 고른 조건을 버리고 처음 기간부터 보인다', async ({ page, server }) => {
    const fake = serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.from.fill('2027-01-05')
    await it.outcome.selectOption('실패')
    await it.submit.click()
    await expect(it.rows).toHaveCount(3)
    await it.activity.click()
    await expect(it.from).toHaveValue('2027-01-06')
    await expect(it.rows).toHaveCount(6)
    await it.login.click()
    await expect(it.from).toHaveValue('2027-01-06')
    await expect(it.outcome).toHaveValue('')
    await expect(it.rows).toHaveCount(7)
    expect(fake.asked.login).toEqual([WEEK, 'fromDate=2027-01-05&untilDate=2027-01-13&outcome=failure', WEEK])
  })

  test('모르는 이름과 결과가 와도 줄을 숨기지 않고, 서버의 값도 보이지 않는다', async ({ page, server }) => {
    serveRecords(server, {
      logins: [login('2027-01-12 10:00', 'passkey_login' as 'logout'), login('2027-01-12 09:00', 'logout', 'partial' as 'failure')],
      activities: [activity('2027-01-12 10:00', 'merge_center' as 'edit_center')],
    })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.rows).toHaveText(['2027-01-12 10:00이름을 확인하지 못한 일성공', '2027-01-12 09:00로그아웃확인할 수 없음'])
    await it.activity.click()
    await expect(it.rows).toHaveText(['2027-01-12 10:00이름을 확인하지 못한 일성공'])
    expect(await page.content()).not.toMatch(/passkey|merge_center|partial/)
  })
})

test.describe('조건', () => {
  test('고른 것만 보내고, 바꾸기만 한 조건은 아직 보이지 않는다고 알린다', async ({ page, server }) => {
    const fake = serveRecords(server)
    server.useCenters(MOCKUP_CENTERS)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    await expect(it.rows).toHaveCount(6)
    await it.center.selectOption('c1')
    await expect(it.form.getByRole('status')).toHaveText(EDITED)
    await expect(it.rows).toHaveCount(6)
    await look(page, WIDTHS)
    await it.operation.selectOption('회원 상세 보기')
    await it.submit.click()
    await expect(it.rows).toHaveCount(2)
    await expect(it.form.getByRole('status')).toHaveCount(0)
    await it.center.selectOption('전체')
    await it.submit.click()
    await expect.poll(() => fake.asked.activity).toEqual([
      WEEK,
      `${WEEK}&centerId=c1&operation=get_center_member`,
      `${WEEK}&operation=get_center_member`,
    ])
  })

  test('지난 기간을 골라 보고 있으면 날짜가 바뀌었다고 하지 않는다', async ({ page, server }) => {
    serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.to.fill('2027-01-11')
    await it.submit.click()
    await expect(it.rows).toHaveCount(5)
    await expect(it.main).not.toContainText('날짜가 바뀌었어요')
  })

  test('"기록 보기"는 고르기와 한 줄에 있으면 입력과 밑이 나란하고, 다음 줄로 가면 그 아래에 있다', async ({ page, server }) => {
    serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    const gap = async (field: typeof it.outcome) => {
      const [one, other] = [(await it.submit.boundingBox())!, (await field.boundingBox())!]
      return [one.x > other.x, Math.round(one.y + one.height - other.y - other.height)]
    }
    for (const [width, expected] of [[600, [true, 0]], [768, [false, 60]], [1440, [true, 0]]] as const) {
      await page.setViewportSize({ width, height: 800 })
      expect(await gap(it.outcome), String(width)).toEqual(expected)
    }
    await it.activity.click()
    for (const [width, expected] of [[1440, [true, 0]], [1024, [false, 60]], [768, [true, 0]], [600, [false, 60]]] as const) {
      await page.setViewportSize({ width, height: 800 })
      expect(await gap(it.operation), String(width)).toEqual(expected)
    }
  })

  test('틀린 기간은 보내지 않고 보이던 것을 둔다. 상한은 없고 종료일에 하루를 더한다', async ({ page, server }) => {
    const fake = serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.rows).toHaveCount(7)
    await it.from.fill('2027-01-13')
    await it.submit.click()
    const summary = it.form.getByRole('alert')
    await expect(summary).toHaveText('고칠 곳이 있어요종료일은 시작일과 같거나 뒤여야 해요.')
    await expect(summary).toBeFocused()
    await expect(it.rows).toHaveCount(7)
    await look(page, WIDTHS)
    await it.from.fill('')
    await it.to.fill('')
    await it.submit.click()
    await expect(summary).toHaveText('고칠 곳이 있어요시작일을 골라 주세요.종료일을 골라 주세요.')
    expect(fake.asked.login).toHaveLength(1)
    await it.from.fill('2000-01-01')
    await it.to.fill('2027-12-31')
    await it.submit.click()
    await expect(it.rows).toHaveCount(8)
    expect(fake.asked.login).toEqual([WEEK, 'fromDate=2000-01-01&untilDate=2028-01-01'])
  })

  test('자정을 넘기면 저절로 읽지 않고 날짜가 바뀌었다고 알리며, 누르면 오늘까지 보인다', async ({ page, server }) => {
    const fake = serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.outcome.selectOption('성공')
    await it.submit.click()
    await expect(it.rows).toHaveCount(5)
    await page.clock.setFixedTime(new Date('2027-01-13T00:01:00+09:00'))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(it.main).toContainText('날짜가 바뀌었어요아래는 2027-01-12까지의 기록이에요.')
    await look(page, WIDTHS)
    expect(fake.asked.login).toHaveLength(2)
    await button(page, '오늘까지 보기').click()
    await expect(it.title).toBeFocused()
    await expect(it.from).toHaveValue('2027-01-07')
    await expect(it.to).toHaveValue('2027-01-13')
    await expect(it.main).not.toContainText('날짜가 바뀌었어요')
    await expect(it.rows).toHaveCount(4)
    expect(fake.asked.login.at(-1)).toBe('fromDate=2027-01-07&untilDate=2027-01-14&outcome=success')
  })

  test('조건을 바꾼 뒤 늦게 온 앞 조건의 답은 섞이지 않는다', async ({ page, server }) => {
    const fake = serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.rows).toHaveCount(7)
    await it.outcome.selectOption('성공')
    const late = server.hold('login-history')
    await it.submit.click()
    await late.arrived
    // 앞 조건의 결과를 새 결과처럼 두지 않는다.
    await expect(it.list).toHaveText('기록을 불러오고 있어요')
    await it.outcome.selectOption('실패')
    await it.submit.click()
    await expect(it.rows).toHaveCount(2)
    late.release()
    await expect.poll(() => fake.asked.login.length).toBe(3)
    await page.waitForTimeout(200)
    await expect(it.rows).toHaveCount(2)
    await expect(it.rows.first()).toContainText('실패')
  })
})

test.describe('이어 보기', () => {
  test('199건이면 버튼이 없고, 정확히 400건이면 두 번 이어 본 뒤 버튼이 사라진다', async ({ page, server }) => {
    const rows = many(400)
    const fake = serveRecords(server, { activities: rows.slice(0, 199) })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    await expect(it.rows).toHaveCount(199)
    await expect(it.more).toHaveCount(0)

    fake.activities = rows
    await it.reload.click()
    await expect(it.rows).toHaveCount(200)
    await look(page, [1440])
    const next = server.hold('activity-history')
    await it.more.focus()
    await page.keyboard.press('Enter')
    await next.arrived
    await expect(it.more).toHaveText('불러오는 중')
    await expect(it.more).toBeFocused()
    // 다시 눌러도 한 번만 나간다.
    await page.keyboard.press('Enter')
    await it.more.click({ force: true })
    next.release()
    await expect(it.rows).toHaveCount(400)
    await expect(it.times.nth(200)).toBeFocused()
    // 버튼이 막히기 전에 잇달아 눌러도 한 번만 나간다.
    await it.more.evaluate((button: HTMLElement) => {
      button.focus()
      button.click()
      button.click()
    })
    await expect(it.more).toHaveCount(0)
    await expect(it.rows).toHaveCount(400)
    await expect(it.times.nth(399)).toBeFocused()
    expect(fake.asked.activity).toEqual([
      WEEK,
      WEEK,
      `${WEEK}&beforeEventId=${rows[199]!.eventId}`,
      `${WEEK}&beforeEventId=${rows[399]!.eventId}`,
    ])
  })

  test('조건을 고르고 이어 보면 그 조건의 줄만 잇는다', async ({ page, server }) => {
    const time = Date.parse('2027-01-12T19:00:00+09:00')
    const rows = Array.from({ length: 900 }, (_, index) =>
      activity(time - index * 60_000, index % 3 ? 'get_coach' : 'query_members', index % 2 ? 'c2' : 'c1'),
    )
    const logins = Array.from({ length: 500 }, (_, index) => login(time - index * 60_000, 'login_password', index % 2 ? 'failure' : 'success'))
    const fake = serveRecords(server, { activities: rows, logins })
    server.useCenters([staffCenter('c1'), staffCenter('c2')])
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.outcome.selectOption('실패')
    await it.submit.click()
    await it.more.click()
    await expect(it.rows).toHaveCount(250)
    await expect(it.rows.filter({ hasText: '실패' })).toHaveCount(250)
    const failed = logins.filter(({ outcome }) => outcome === 'failure')
    expect(fake.asked.login.at(-1)).toBe(`${WEEK}&outcome=failure&beforeEventId=${failed[199]!.eventId}`)

    await it.activity.click()
    await it.center.selectOption('c1')
    await it.operation.selectOption('코치 상세 보기')
    await it.submit.click()
    await expect(it.rows.first()).toContainText('코치 상세 보기가상 센터 c1')
    await it.more.click()
    await expect(it.rows).toHaveCount(300)
    await expect(it.rows.filter({ hasText: '코치 상세 보기가상 센터 c1' })).toHaveCount(300)
    const picked = rows.filter(({ centerId, operation }) => centerId === 'c1' && operation === 'get_coach')
    expect(fake.asked.activity.at(-1)).toBe(`${WEEK}&centerId=c1&operation=get_coach&beforeEventId=${picked[199]!.eventId}`)
  })

  test('이어 읽는 사이 다른 칸으로 갔으면 초점을 빼앗지 않는다', async ({ page, server }) => {
    serveRecords(server, { activities: many(250) })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    const next = server.hold('activity-history')
    await it.more.click()
    await next.arrived
    await it.operation.focus()
    next.release()
    await expect(it.rows).toHaveCount(250)
    await expect(it.operation).toBeFocused()
  })

  test('같은 시각의 줄이 쪽의 끝에 걸려도 빠지거나 겹치지 않고 온 차례대로 보인다', async ({ page, server }) => {
    const time = Date.parse('2027-01-12T12:00:00+09:00')
    const kinds = ['get_coach', 'list_coaches', 'query_members'] as const
    const rows = Array.from({ length: 205 }, (_, index) => activity(time, kinds[index % 3]!))
    serveRecords(server, { activities: rows })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    await expect(it.rows).toHaveCount(200)
    await it.more.click()
    await expect(it.rows).toHaveCount(205)
    const names = { get_coach: '코치 상세 보기', list_coaches: '코치 목록 보기', query_members: '회원 검색' }
    expect(await it.rows.locator('strong').allTextContents()).toEqual(rows.map(({ operation }) => names[operation as keyof typeof names]))
    await expect(it.more).toHaveCount(0)
  })

  test('AW-04 logs-more-error: 이어 보기에 실패하면 보인 줄을 남기고 그 자리에서 다시 시도한다', async ({ page, server }) => {
    const rows = many(250)
    const fake = serveRecords(server, { activities: rows })
    fake.next = unavailable
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    await it.more.click()
    const notice = it.list.getByRole('alert')
    await expect(notice).toHaveText(MORE_FAILED)
    const again = notice.getByRole('button')
    await expect(again).toBeFocused()
    await expect(it.rows).toHaveCount(200)
    await expect(it.more).toHaveCount(0)
    await look(page, LONG)
    // 또 실패해도 같다. 다시 시도하는 동안에는 버튼이 그렇다고 한다.
    const held = server.hold('activity-history')
    await again.click()
    await held.arrived
    await expect(it.more).toHaveText('불러오는 중')
    await expect(it.more).toBeFocused()
    held.release()
    await expect(notice).toHaveText(MORE_FAILED)
    fake.next = null
    await again.click()
    await expect(it.rows).toHaveCount(250)
    await expect(it.times.nth(200)).toBeFocused()
    expect(new Set(fake.asked.activity.slice(1))).toEqual(new Set([`${WEEK}&beforeEventId=${rows[199]!.eventId}`]))
  })

  test('이어 볼 자리가 사라졌으면 까닭을 알리고 처음부터 다시 읽게 한다', async ({ page, server }) => {
    const rows = many(450)
    const fake = serveRecords(server, { activities: rows })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    await it.more.click()
    await expect(it.rows).toHaveCount(400)
    fake.next = invalid
    await it.more.click()
    const notice = it.list.getByRole('alert')
    await expect(notice).toHaveText('이전 기록을 이어서 볼 수 없어요기록을 처음부터 다시 읽어 주세요.처음부터 다시 읽기')
    await expect(notice.getByRole('button')).toBeFocused()
    await expect(it.rows).toHaveCount(400)
    fake.next = null
    fake.activities = [activity('2027-01-12 19:19', 'list_coaches', 'c1'), ...rows]
    const asked = fake.asked.activity.length
    await notice.getByRole('button').click()
    await expect(it.title).toBeFocused()
    await expect(it.rows.first()).toContainText('코치 목록 보기')
    await expect(it.rows).toHaveCount(200)
    // 이어 본 만큼을 한꺼번에 다시 읽지 않는다.
    expect(fake.asked.activity.slice(asked)).toEqual([WEEK])
    await it.more.click()
    await expect(it.rows).toHaveCount(400)
    expect(fake.asked.activity.at(-1)).toBe(`${WEEK}&beforeEventId=${rows[198]!.eventId}`)
    // 초점은 새로 이어진 줄에 있고, 다른 곳을 눌러도 뒤늦게 끌려오지 않는다.
    await expect(it.times.nth(200)).toBeFocused()
  })

  test('이어 볼 수 없다는 안내의 모양', async ({ page, server }) => {
    serveRecords(server, { activities: many(200) }).next = invalid
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    await it.more.click()
    await expect(it.list.getByRole('alert')).toContainText('이전 기록을 이어서 볼 수 없어요')
    await look(page, LONG)
  })

  test('이어 읽는 중에 처음부터 다시 읽거나 조건을 바꾸면, 늦게 온 앞의 답을 붙이지 않는다', async ({ page, server }) => {
    const rows = many(250)
    const fake = serveRecords(server, { activities: rows })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    const late = server.hold('activity-history')
    await it.more.click()
    await late.arrived
    await it.reload.click()
    await expect.poll(() => fake.asked.activity).toEqual([WEEK, WEEK])
    await expect(it.more).toHaveText('이전 기록 더 보기')
    late.release()
    await expect.poll(() => fake.asked.activity.length).toBe(3)
    await page.waitForTimeout(200)
    await expect(it.rows).toHaveCount(200)

    const later = server.hold('activity-history')
    await it.more.click()
    await later.arrived
    await it.from.fill('2027-01-07')
    await it.submit.click()
    await expect.poll(() => fake.asked.activity.at(-1)).toBe('fromDate=2027-01-07&untilDate=2027-01-13')
    later.release()
    await expect.poll(() => fake.asked.activity.length).toBe(5)
    await page.waitForTimeout(200)
    await expect(it.rows).toHaveCount(200)
    await expect(it.more).toHaveText('이전 기록 더 보기')
  })
})

test.describe('읽지 못한 때', () => {
  test('AW-04 logs-empty: 맞는 기록이 없으면 조건을 바꾸라고 한다', async ({ page, server }) => {
    serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.from.fill('2026-12-24')
    await it.to.fill('2026-12-25')
    await it.submit.click()
    await expect(it.list).toHaveText('이 조건에 맞는 기록이 없어요기간이나 조건을 바꿔 보세요.')
    await look(page, WIDTHS)
  })

  test('AW-04 logs-error: 처음부터 읽지 못하면 빈 목록이 아니라 오류로 알리고 다시 시도한다', async ({ page, server }) => {
    serveRecords(server)
    server.next('login-history', unavailable, invalid)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.list).toHaveText('기록을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await look(page, WIDTHS)
    await it.list.getByRole('button').click()
    await expect(it.title).toBeFocused()
    await expect(it.list).toHaveText('기록을 불러오지 못했어요시작일, 종료일, 결과를 다시 골라 주세요.다시 시도')
    await it.list.getByRole('button').click()
    await expect(it.rows).toHaveCount(7)
    server.next('activity-history', invalid)
    await it.activity.click()
    await expect(it.list).toContainText('시작일, 종료일, 센터, 한 일을 다시 골라 주세요.')
  })

  test('다시 읽지 못하면 보이던 것을 남기고 최신이 아닐 수 있다고 하며, 이어 보기는 거둔다', async ({ page, server }) => {
    const rows = many(250)
    const fake = serveRecords(server, { activities: rows })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.activity.click()
    await expect(it.rows).toHaveCount(200)
    const held = server.hold('activity-history')
    await it.reload.click()
    await held.arrived
    await expect(it.list.getByRole('status')).toHaveText('기록을 불러오고 있어요')
    await expect(it.list.locator('[inert]')).toHaveCount(1)
    // 두 번 눌러도 한 번만 나간다.
    await it.reload.click()
    server.next('activity-history', unavailable)
    held.release()
    const stale = it.main.getByRole('alert')
    await expect(stale).toHaveText('새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도')
    await expect(it.rows).toHaveCount(200)
    await expect(it.more).toHaveCount(0)
    await look(page, LONG)
    await stale.getByRole('button').click()
    await expect(stale).toHaveCount(0)
    await expect(it.title).toBeFocused()
    await expect(it.more).toHaveCount(1)
    expect(fake.asked.activity).toHaveLength(2)
  })

  test('센터를 읽지 못하거나 맞는 센터가 없으면 기록은 그대로 보이고 이름만 확인하지 못했다고 한다', async ({ page, server }) => {
    serveRecords(server)
    server.useCenters([MOCKUP_CENTERS[0]!])
    server.next('platformCenters', unavailable)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    const reads = () => centerReads(server)
    const held = server.hold('platformCenters')
    await it.activity.click()
    await held.arrived
    await expect(it.rows.nth(1)).toContainText('센터 이름을 불러오고 있어요')
    held.release()
    await expect(it.rows.nth(1)).toContainText(NO_NAME)
    // 센터가 없는 일에는 그렇게 말하지 않는다.
    await expect(it.rows.first()).toHaveText('2027-01-12 19:16전체 센터 목록 보기성공')
    await expect(it.center).toHaveAccessibleDescription('센터를 불러오지 못했어요. 기록을 다시 읽으면 센터도 다시 불러와요.')
    await look(page, WIDTHS)
    await it.reload.click()
    await expect(it.rows.nth(1)).toContainText(MOCKUP_CENTERS[0]!.name)
    await expect(it.rows.nth(4)).toContainText(NO_NAME)
    await expect(it.center).not.toHaveAccessibleDescription(/불러오지 못했어요/)
    // 다시 읽어도 없던 센터 때문에 또 읽지는 않는다. 읽을 때마다 활동 기록이 한 줄 는다.
    await reread(it, server)
    expect(reads()).toBe(2)
  })

  test('센터를 읽은 뒤에 생긴 센터의 이름은 다시 읽기, 기록 보기, 이어 보기에서 한 번에 나온다', async ({ page, server }) => {
    const rows = many(250)
    const fake = serveRecords(server, { activities: rows })
    const centers = [staffCenter('c1')]
    server.useCenters(centers)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    const reads = () => centerReads(server)
    /** 다른 탭에서 센터를 만들고 그 센터의 일을 했다. */
    const make = (centerId: string, place = 0) => {
      centers.push(staffCenter(centerId))
      server.useCenters(centers)
      fake.activities.splice(place, 0, activity(Date.parse(fake.activities[place]!.occurredAt), 'edit_center', centerId))
    }
    await it.activity.click()
    await expect(it.rows).toHaveCount(200)
    expect(reads()).toBe(1)

    make('c2')
    const held = server.hold('platformCenters')
    await it.reload.click()
    await held.arrived
    await expect(it.rows.first()).toContainText('센터 이름을 불러오고 있어요')
    await expect(it.rows.nth(1)).toContainText('가상 센터 c1')
    held.release()
    await expect(it.rows.first()).toContainText('가상 센터 c2')
    expect(reads()).toBe(2)

    make('c3')
    await it.from.fill('2027-01-07')
    await it.submit.click()
    await expect(it.rows.first()).toContainText('가상 센터 c3')
    expect(reads()).toBe(3)

    make('c4', 220)
    await it.more.click()
    await expect(it.rows.nth(220)).toContainText('가상 센터 c4')
    // 이름을 맞추는 사이에도 초점은 새로 보인 첫 줄에 있다.
    await expect(it.times.nth(200)).toBeFocused()
    expect(reads()).toBe(4)
    await expect(it.list).not.toContainText(NO_NAME)
  })

  test('읽던 센터 목록이 기록보다 앞선 것이면, 끝난 뒤 한 번 더 읽어 이름을 맞춘다', async ({ page, server }) => {
    serveRecords(server, { activities: [activity('2027-01-12 19:10', 'edit_center', 'c2')] })
    server.useCenters([staffCenter('c1'), staffCenter('c2')])
    server.next('platformCenters', succeed<StaffCentersSuccess>([staffCenter('c1')]))
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    const held = server.hold('platformCenters')
    await it.activity.click()
    await held.arrived
    await expect(it.rows).toHaveCount(1)
    expect(centerReads(server)).toBe(1)
    held.release()
    await expect(it.rows).toContainText('가상 센터 c2')
    expect(centerReads(server)).toBe(2)
  })

  test('끝내 못 맞추는 센터가 있어도 한 번만 다시 읽고, 센터를 읽지 못했으면 누를 때마다 한 번씩만 읽는다', async ({ page, server }) => {
    const fake = serveRecords(server, { activities: many(250) })
    server.useCenters([staffCenter('c1')])
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    const reads = () => centerReads(server)
    await it.activity.click()
    await expect(it.rows).toHaveCount(200)
    fake.activities.unshift(activity('2027-01-12 19:10', 'edit_center', 'gone'))
    server.next('platformCenters', unavailable)
    await reread(it, server)
    await expect.poll(reads).toBe(2)
    await expect(it.rows.first()).toContainText(NO_NAME)
    // 읽지 못한 것은 저절로 다시 시도하지 않고, 다음에 누를 때 읽는다. 앞서 맞춘 이름은 남는다.
    await expect(it.rows.nth(1)).toContainText('가상 센터 c1')
    await reread(it, server)
    await expect.poll(reads).toBe(3)
    await expect(it.rows.first()).toContainText(NO_NAME)
    await reread(it, server)
    await it.more.click()
    await expect(it.rows).toHaveCount(251)
    await it.from.fill('2027-01-07')
    await it.submit.click()
    await expect(it.rows).toHaveCount(200)
    await expect(it.rows.first()).toContainText(NO_NAME)
    expect(reads()).toBe(3)
  })
})

test.describe('누가 언제 보는지', () => {
  test('앱 관리자가 아니면 메뉴에 없고, 주소로 열어도 읽지 않는다', async ({ page, server }) => {
    const fake = serveRecords(server)
    await openAsHead(page, server, { path: '/centers/c1/dashboard' })
    await accountButton(page).click()
    await expect(button(page, '로그아웃')).toBeVisible()
    await expect(page.getByRole('link', { name: link })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await move(page, RECORDS)
    await expect(page.getByRole('heading', { name: '볼 수 없는 화면이에요' })).toBeVisible()
    expect(fake.asked).toEqual({ login: [], activity: [] })
  })

  test('들어간 센터에서 열면 그 센터의 메뉴와 전환이 남고, 센터를 바꾸면 그 센터로 간다', async ({ page, server }) => {
    serveRecords(server)
    await openAsAppAdminInCenter(page, server)
    await accountButton(page).click()
    await page.getByRole('link', { name: link }).click()
    const it = recordParts(page)
    await expect(it.title).toBeFocused()
    await expect(it.rows).toHaveCount(7)
    await expect(page.getByRole('banner')).toHaveText('앱 관리자 모드가상 센터 c1계정')
    await expect(menus(page).rail.getByRole('link', { name: '대시보드' })).toBeVisible()
    await expect(menus(page).rail.locator('[aria-current]')).toHaveCount(0)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    const list = await openSwitch(page, staffCenter('c1'))
    await list.getByRole('button', { name: /가상 센터 c2/ }).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(it.list).toHaveCount(0)
  })

  test('보는 중에 메뉴로 다시 열면 처음부터 보이고, 이어 본 만큼을 다시 읽지 않는다', async ({ page, server }) => {
    const fake = serveRecords(server, { logins: Array.from({ length: 300 }, () => login('2027-01-12 10:00', 'logout')) })
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await it.more.click()
    await expect(it.rows).toHaveCount(300)
    await accountButton(page).click()
    await page.getByRole('link', { name: link }).click()
    await expect(it.rows).toHaveCount(200)
    await expect(it.title).toBeFocused()
    await page.waitForTimeout(200)
    expect(fake.asked.login.map((asked) => asked.replace(/record-\d+/, '…'))).toEqual([WEEK, `${WEEK}&beforeEventId=…`, WEEK])
  })

  test('보는 중에 비밀번호나 인증 앱을 바꿔도 보던 기록과 고치던 조건이 그대로고, 다시 읽으면 그 일이 보인다', async ({ page, server }) => {
    const fake = serveRecords(server)
    servePassword(server)
    serveOtp(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.rows).toHaveCount(7)
    await it.from.fill('2027-01-07')
    const isSame = async () => {
      await expectClosed(page)
      await expect(accountButton(page)).toBeFocused()
      await expect(page).toHaveURL(RECORDS)
      await expect(it.rows).toHaveCount(7)
      await expect(it.from).toHaveValue('2027-01-07')
      await expect(it.form.getByRole('status')).toHaveText(EDITED)
      expect(fake.asked.login).toEqual([WEEK])
    }

    await openFromMenu(page, '비밀번호 변경')
    await page.getByLabel('지금 비밀번호 (필수)').fill(PASSWORD)
    for (const name of ['새 비밀번호 (필수)', '새 비밀번호 확인 (필수)']) await page.getByLabel(name).fill('Example!22')
    await inDialog(page, '바꾸기').click()
    await expect(page.getByRole('status').filter({ hasText: '비밀번호를 바꿨어요.' })).toBeVisible()
    await isSame()

    await openFromMenu(page, 'OTP 다시 등록')
    await expect(page.getByLabel('지금 비밀번호 (필수)')).toBeFocused()
    await page.getByLabel('지금 비밀번호 (필수)').fill(PASSWORD)
    await inDialog(page, '다음').click()
    await expect(page.getByRole('img', { name: '새 등록 QR' })).toBeVisible()
    await handStops(page)
    await inDialog(page, '번호 입력하기').click()
    await page.getByLabel('새 인증 앱 번호 (필수)').fill(NEW_CODE)
    await handStops(page)
    await inDialog(page, '확인').click()
    await expect(page.getByRole('dialog')).toContainText('새 인증 앱으로 바꿨어요.')
    await closeButton(page).click()
    await isSame()

    fake.logins.unshift(login('2027-01-12 19:21', 'replace_confirm'), login('2027-01-12 19:20', 'password_change'))
    await it.reload.click()
    await expect(it.rows).toHaveCount(9)
    await expect(it.rows.first()).toHaveText('2027-01-12 19:21OTP 다시 등록 완료성공')
    await expect(it.rows.nth(1)).toHaveText('2027-01-12 19:20비밀번호 변경성공')
  })

  test('창을 닫고 기록을 열면 제목이, 기록에서 창을 열면 첫 칸이 초점을 받고, 뒤로 가면 창도 닫힌다', async ({ page, server }) => {
    serveRecords(server)
    const otp = serveOtp(server)
    await openAsAppAdmin(page, server)
    const first = page.url()
    const it = recordParts(page)
    await openFromMenu(page, '비밀번호 변경')
    await closeButton(page).click()
    await expect(accountButton(page)).toBeFocused()
    // 옮겨 가는 사이 계정 버튼이 초점을 받으면 화면 낭독기가 그 이름부터 읽는다.
    const passed = await accountButton(page).evaluateHandle((button) => {
      const passed = { count: 0 }
      // 메뉴가 닫힌 뒤에 받은 것만 센다. 메뉴를 열 때 누른 버튼도 초점을 받는다.
      button.addEventListener('focus', () => {
        if (button.getAttribute('aria-expanded') !== 'true') passed.count += 1
      })
      return passed
    })
    const start = () => passed.evaluate((it) => void (it.count = 0))
    const count = () => passed.evaluate((it) => it.count)
    await accountButton(page).click()
    await start()
    await page.getByRole('link', { name: link }).click()
    await expect(it.title).toBeFocused()
    expect(await count()).toBe(0)
    await accountButton(page).click()
    await start()
    await button(page, 'OTP 다시 등록').click()
    await expect(page.getByLabel('지금 비밀번호 (필수)')).toBeFocused()
    expect(await count()).toBe(0)
    await page.getByLabel('지금 비밀번호 (필수)').fill(PASSWORD)
    await inDialog(page, '다음').click()
    await expect(page.getByRole('img', { name: '새 등록 QR' })).toBeVisible()
    await page.goBack()
    await expectClosed(page)
    await expect(page).toHaveURL(first)
    await expect(it.list).toHaveCount(0)
    expect(otp.canceled()).toEqual(['replace-1'])
  })

  test('적던 내용이 있으면 메뉴로 열 때 먼저 묻는다', async ({ page, server }) => {
    serveCenters(server)
    serveRecords(server)
    await openAsAppAdmin(page, server, { path: '/platform/centers/c2/edit' })
    await formParts(page, '센터 기본 정보').phone.fill('010-0000-0099')
    await accountButton(page).click()
    await page.getByRole('link', { name: link }).click()
    await leaveTo(page, recordParts(page).title, '입력한 내용이 사라져요')
    await expect(page).toHaveURL(RECORDS)
  })

  test('자격을 잃으면 내용을 지우고 첫 화면으로 간다', async ({ page, server }) => {
    serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.rows).toHaveCount(7)
    server.next('login-history', reject(403, 'ACCESS_DENIED'))
    server.signIn({ ...COACH, centers: [center('coach', ['member_read'])] })
    await it.reload.click()
    await expect(page).toHaveURL('/centers/c1/dashboard')
    expect(await page.content()).not.toContain('번호 확인(로그인)')
  })

  test('로그아웃하고 다른 계정으로 로그인하면 앞의 기록이 남지 않는다', async ({ page, server }) => {
    serveAccounts(server)
    serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    await expect(recordParts(page).rows).toHaveCount(7)
    const kept = () =>
      page.evaluate(async (path) => {
        const { queryClient } = (await import(path)) as typeof import('../src/lib/query')
        return queryClient.getQueryCache().getAll().map(({ queryKey }) => queryKey[2])
      }, '/src/lib/query.ts')
    expect(await kept()).toContain('loginHistory')
    // 다른 화면으로 가기만 해도 읽은 것을 버린다.
    await move(page, '/platform/accounts')
    await expect(page.getByRole('heading', { name: '관리자 계정 목록' })).toBeVisible()
    await expect.poll(kept).not.toContain('loginHistory')
    await move(page, RECORDS)
    await expect(recordParts(page).rows).toHaveCount(7)
    await logOut(page)
    await expect(loginId(page)).toBeVisible()
    expect(await kept()).toEqual([])
    expect(await page.content()).not.toContain('2027-01-12 19:03')
  })

  test('되살아난 화면은 확인하는 동안 기록을 숨기고, 같은 계정이면 다시 읽지 않고 그대로 보인다', async ({ page, server }) => {
    const fake = serveRecords(server)
    await openAsAppAdmin(page, server, { path: RECORDS })
    const it = recordParts(page)
    await expect(it.rows).toHaveCount(7)
    expect((await leaveSite(page)).trim()).toBe('확인하는 중')
    await comeBack(page)
    await expect(it.rows).toHaveCount(7)
    expect(fake.asked.login).toHaveLength(1)
    await leaveSite(page)
    server.signIn({ ...COACH, centers: [center('coach', ['member_read'])] })
    await comeBack(page)
    await expect(page).toHaveURL('/centers/c1/dashboard')
    expect(await page.content()).not.toContain('번호 확인(로그인)')
  })
})
