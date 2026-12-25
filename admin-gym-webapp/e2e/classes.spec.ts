import type { Page } from '@playwright/test'
import { center, COACH, disconnect, reject, succeed } from './fake/auth'
import { adminClass, BEFORE, CLOSED, FULL, held, HIDDEN, LIVE, rosterOf, serveClasses, WEEK } from './fake/classes'
import { menus, move, watchFor } from './fake/frame'
import { button } from './fake/login'
import { openSwitch, staffCenter } from './fake/centers'
import { parts, useMembers } from './fake/members'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'
import type { Center, RosterSuccess } from '../../contracts/generated/admin/types.gen.js'

// AW-20 수업 일정, AW-22 수업 상세의 조회. 서버의 지금은 2027-01-12(화) 19:20이다.
test.use({ workScreens: true })

const LIST = '/centers/c1/classes'
const DAY = `${LIST}?date=2027-01-12&view=day`
const LIST_WIDTHS = [...ALL_WIDTHS, 599, 600, 1023]
const DETAIL_WIDTHS = [...ALL_WIDTHS, 599, 600, 1023, 1279, 1280]

const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })
const title = (page: Page) => page.getByRole('heading', { name: '수업 일정', level: 1 })
const list = (page: Page) => page.getByRole('region', { name: '수업 일정' })
const rows = (page: Page) => list(page).getByRole('listitem')
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
const picked = (page: Page) => page.getByLabel('날짜 고르기')
const detail = (page: Page) => page.getByRole('region', { name: '수업 상세' })
const detailTitle = (page: Page) => detail(page).getByRole('heading', { level: 2 })
const roster = (page: Page) => page.getByRole('region', { name: '명단' })
const info = (page: Page) => page.getByRole('complementary', { name: '수업 정보' })
const back = (page: Page) => page.getByRole('link', { name: '수업 일정으로' })
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const accessDenied = reject(403, 'ACCESS_DENIED')
/** 상세가 거절돼 일정으로 돌아온 까닭. 결과 알림으로 나온다. */
const RETURNED = '수업 정보를 볼 수 없어 일정으로 돌아왔어요'
const toast = (page: Page) => page.getByRole('status').filter({ hasText: RETURNED })
/** 권한이 달라진 뒤의 같은 코치 */
const coachWith = (...permissions: Center['permissions']) => ({ ...COACH, centers: [{ ...center('coach', permissions), version: 2 }] })

test.describe('AW-20 수업 일정', () => {
  test('AW-20 home: 최고 관리자의 첫 화면이 서버의 오늘 하루다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server)
    await expect(rows(page)).toHaveText([
      '07:00~07:50모닝 리포머끝남그룹 필라테스 · 이예시 강사8/8명',
      '10:00~10:50매트 베이직끝남그룹 필라테스 · 박샘플 강사5/10명',
      '12:00~12:50점심 스트레칭폐강요가 · 최보기 강사',
      '17:00~17:50강사 연습 수업끝남미노출요가 · 최보기 강사0/10명',
      '19:00~19:50저녁 리포머 밸런스진행 중그룹 필라테스 · 이예시 강사8/8명 · 대기 0/3명',
      '20:00~20:50체형 교정을 위한 소도구 필라테스 집중 클래스그룹 필라테스 · 박샘플 강사7/8명',
      '21:00~21:50리커버리 요가요가 · 최보기 강사8/8명 · 대기 2/3명',
    ])
    await expect(page).toHaveURL(LIST)
    await expect(list(page).locator('label').first()).toHaveText('2027-01-12(화)')
    await expect(picked(page)).toHaveValue('2027-01-12')
    expect(fake.calls.at(-1)).toBe('2027-01-12~2027-01-13')
    await expect(page.getByRole('main').getByRole('button')).toHaveText(['', '', '', '오늘', '하루', '주'])
    await look(page, LIST_WIDTHS)
  })

  test('AW-20 none: 고르기 전에는 고르라고 안내한다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: LIST })
    await expect(detail(page)).toHaveText('수업을 골라 주세요목록에서 고르면 여기에 상세가 보여요.')
    await expect(back(page)).toHaveCount(0)
  })

  test('AW-20 week: 월요일부터 일요일까지 묶고, 휴대폰에서는 오늘만 펼쳐 둔다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await button(page, '주').click()
    await expect(page).toHaveURL(`${LIST}?date=2027-01-12&view=week`)
    const days = list(page).locator('summary')
    await expect(days).toHaveText([
      '2027-01-11(월)2개', '2027-01-12(화)오늘7개', '2027-01-13(수)1개', '2027-01-14(목)2개',
      '2027-01-15(금)수업 없음', '2027-01-16(토)1개', '2027-01-17(일)수업 없음',
    ])
    await expect(list(page).locator('label').first()).toHaveText('01-11 ~ 01-17')
    expect(fake.calls.at(-1)).toBe('2027-01-11~2027-01-18')
    await expect(rows(page)).toHaveCount(13)
    await look(page, LIST_WIDTHS)

    await resize(page, 360)
    await expect(rows(page)).toHaveCount(7)
    await days.first().click()
    await expect(rows(page)).toHaveCount(9)
    await look(page, [360])
    await resize(page, 1440)
    await expect(rows(page)).toHaveCount(13)

    await button(page, '다음 주').click()
    await expect(page).toHaveURL(`${LIST}?date=2027-01-19&view=week`)
    await expect(days.first()).toHaveText('2027-01-18(월)수업 없음')
    await expect(list(page).getByText('오늘')).toHaveCount(1)
  })

  test('AW-20 noclass: 수업이 없는 날', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}?date=2027-01-15` })
    await expect(list(page).getByText('이날은 수업이 없어요')).toBeVisible()
    await look(page, ALL_WIDTHS)
  })

  test('AW-20 loading, error: 읽는 동안과 실패를 빈 날로 보이지 않고, 다시 시도하면 제목에 초점이 간다', async ({ page, server }) => {
    const fake = serveClasses(server)
    const first = held(unavailable)
    fake.answers.list = first.answer
    await openAsHead(page, server, { path: DAY })
    await expect(list(page).getByRole('status').filter({ hasText: '수업' })).toHaveText('수업 일정을 불러오고 있어요')
    await look(page, ALL_WIDTHS)
    first.release()
    await expect(list(page).getByRole('alert')).toHaveText('수업 일정을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await expect(page.getByText('이날은 수업이 없어요')).toHaveCount(0)
    await expect(detail(page)).toBeEmpty()
    await look(page, ALL_WIDTHS)
    fake.answers.list = fake.usual.list
    await button(page, '다시 시도').click()
    await expect(rows(page)).toHaveCount(7)
    await expect(title(page)).toBeFocused()
  })

  test('AW-20 stale: 다시 읽지 못하면 내용을 두고 알린다. 다시 읽는 동안에는 누를 수 없다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveCount(7)
    const again = held(disconnect)
    fake.answers.list = again.answer
    await button(page, '수업 일정 다시 읽기').dblclick()
    await expect(list(page).locator('[inert]')).toHaveCount(1)
    again.release()
    await expect(list(page).getByRole('alert')).toHaveText('새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도')
    await expect(rows(page)).toHaveCount(7)
    expect(fake.calls).toHaveLength(2)
    await look(page, ALL_WIDTHS)
  })

  test('미노출·폐강 숨기기: 처음에는 모두 보이고, 상세를 오가도 남는다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveCount(7)
    await page.getByLabel('미노출·폐강 숨기기').check()
    await expect(rows(page)).toHaveCount(5)
    await expect(list(page).getByText(/^(미노출|폐강)$/)).toHaveCount(0)
    await row(page, '저녁 리포머 밸런스').click()
    await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
    await expect(rows(page)).toHaveCount(5)
  })

  test('미노출·폐강 숨기기로 모두 숨긴 날은 수업이 없는 날과 나눠 말한다', async ({ page, server }) => {
    serveClasses(server, [CLOSED, HIDDEN])
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveCount(2)
    await page.getByLabel('미노출·폐강 숨기기').check()
    await expect(rows(page)).toHaveCount(0)
    await expect(list(page).getByText('조건에 맞는 수업이 없어요')).toBeVisible()
    await expect(list(page).getByText('미노출·폐강 숨기기를 끄면 모두 보여요.')).toBeVisible()
    await expect(list(page).getByText('이날은 수업이 없어요')).toHaveCount(0)
    await look(page, ALL_WIDTHS)

    await button(page, '주').click()
    const days = list(page).locator('summary')
    await expect(days.nth(0)).toHaveText('2027-01-11(월)수업 없음')
    await expect(days.nth(1)).toHaveText('2027-01-12(화)오늘조건에 맞는 수업 없음')
    await look(page, ALL_WIDTHS)

    await button(page, '하루').click()
    await button(page, '다음 날').click()
    await expect(list(page).getByText('이날은 수업이 없어요')).toBeVisible()
    await expect(list(page).getByText(/조건에 맞는|숨기기를 끄면/)).toHaveCount(0)
  })

  test('확정이 정원을 넘으면 그대로 보이고, 대기를 받지 않아도 기다리는 사람이 있으면 보인다', async ({ page, server }) => {
    serveClasses(server, [
      adminClass('k1', '2027-01-12T23:30:00+09:00', '밤 수업', { confirmedCount: 13, capacity: 12, waitingCount: 1, instructorName: '' }),
    ])
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveText(['23:30~다음 날 00:20밤 수업그룹 필라테스 · 강사 미입력13/12명 · 대기 1/0명'])
    await look(page, ALL_WIDTHS)
  })
})

test.describe('오늘과 고른 날짜', () => {
  for (const [name, now, asked] of [
    ['하루 느린', '2027-01-11T10:00:00+09:00', '2027-01-11~2027-01-12'],
    ['하루 빠른', '2027-01-13T10:00:00+09:00', '2027-01-13~2027-01-14'],
  ] as const) {
    test(`${name} PC: 서버의 오늘로 다시 읽은 뒤에야 수업 없음을 보인다`, async ({ page, server }) => {
      await page.clock.setFixedTime(new Date(now))
      const fake = serveClasses(server, [])
      const usual = fake.usual.list
      const second = held(usual)
      let lists = 0
      fake.answers.list = (route) => (++lists === 1 ? usual : second.answer)(route)
      await openAsHead(page, server, { path: LIST })
      await expect.poll(() => fake.calls).toEqual([asked, '2027-01-12~2027-01-13'])
      await expect(list(page).getByText('수업 일정을 불러오고 있어요')).toBeVisible()
      await expect(page.getByText('이날은 수업이 없어요')).toHaveCount(0)
      second.release()
      await expect(page.getByText('이날은 수업이 없어요')).toBeVisible()
      await expect(picked(page)).toHaveValue('2027-01-12')
      expect(fake.calls).toHaveLength(2)
    })

    test(`${name} PC: 고른 날짜는 바꾸지 않고, 오늘을 누르면 서버의 오늘로 간다`, async ({ page, server }) => {
      await page.clock.setFixedTime(new Date(now))
      const fake = serveClasses(server)
      await openAsHead(page, server, { path: `${LIST}?date=2027-01-14` })
      await expect(rows(page)).toHaveCount(2)
      expect(fake.calls).toEqual(['2027-01-14~2027-01-15'])
      await button(page, '오늘').click()
      await expect(rows(page)).toHaveCount(7)
      await expect(page).toHaveURL(`${LIST}?view=day`)
      expect(fake.calls).toEqual(['2027-01-14~2027-01-15', '2027-01-12~2027-01-13'])
    })
  }

  test('켜 둔 채 날이 바뀌면 다시 읽을 때 새 오늘로 간다. 고른 날짜였으면 그대로다', async ({ page, server }) => {
    const more = { today: '2027-01-12', asOf: '2027-01-12T23:59:00+09:00' }
    serveClasses(server, WEEK, more)
    await openAsHead(page, server, { path: LIST })
    await expect(rows(page)).toHaveCount(7)
    Object.assign(more, { today: '2027-01-13', asOf: '2027-01-13T00:01:00+09:00' })
    await button(page, '수업 일정 다시 읽기').click()
    await expect(picked(page)).toHaveValue('2027-01-13')
    await button(page, '이전 날').click()
    await expect(rows(page)).toHaveCount(7)
    await button(page, '수업 일정 다시 읽기').click()
    await expect(rows(page)).toHaveCount(7)
    await expect(page).toHaveURL(DAY)
  })

  test('이전, 다음, 날짜 고르기: 고를 때마다 주소가 바뀌고, 앞 날짜의 늦은 응답은 버린다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveCount(7)
    const late = held(fake.usual.list)
    fake.answers.list = (route) => (route.request().url().includes('fromDate=2027-01-13') ? late.answer : fake.usual.list)(route)
    await button(page, '다음 날').click()
    await expect(page).toHaveURL(`${LIST}?date=2027-01-13&view=day`)
    await button(page, '다음 날').click()
    await expect(rows(page)).toHaveCount(2)
    late.release()
    await expect.poll(() => fake.calls).toContain('2027-01-13~2027-01-14')
    await expect(rows(page)).toHaveCount(2)
    await button(page, '이전 날').click()
    await expect(rows(page)).toHaveCount(1)
    await picked(page).fill('2027-01-16')
    await expect(rows(page)).toHaveText([/주말 매트 베이직/])
    await expect(page).toHaveURL(`${LIST}?date=2027-01-16&view=day`)
  })

  test('날짜 칸에 연도를 쳐도 중간 값으로 옮기지 않는다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveCount(7)
    await picked(page).focus()
    await page.keyboard.type('2028')
    await expect(page).toHaveURL(`${LIST}?date=2028-01-12&view=day`)
    await expect.poll(() => fake.calls).toEqual(['2027-01-12~2027-01-13', '2028-01-12~2028-01-13'])
  })

  test('날짜 칸에 여덟 자리를 이어 치면 그 날짜로 간다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveCount(7)
    await picked(page).focus()
    await page.keyboard.type('20280214')
    await expect(page).toHaveURL(`${LIST}?date=2028-02-14&view=day`)
    await expect(picked(page)).toHaveValue('2028-02-14')
  })

  test('느린 PC에서 월과 일을 쳐도 친 숫자가 지워지지 않는다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}?date=2027-01-12&view=week` })
    await expect(rows(page)).toHaveCount(13)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await picked(page).focus()
    await page.keyboard.press('ArrowRight')
    for (const [typed, date] of [['1123', '2027-11-23'], ['1028', '2027-10-28'], ['1217', '2027-12-17']] as const) {
      await page.keyboard.type(typed, { delay: 60 })
      await expect(page).toHaveURL(`${LIST}?date=${date}&view=week`)
      await expect(picked(page)).toHaveValue(date)
      await page.keyboard.press('ArrowLeft')
    }
  })

  for (const start of ['2027-10-28', '2027-11-23', '2027-12-17']) {
    test(`느린 PC에서 ${start}과 같은 월과 일로 끝나게 쳐도 마지막 숫자까지 옮긴다`, async ({ page, server }) => {
      serveClasses(server)
      await openAsHead(page, server, { path: `${LIST}?date=${start}&view=week` })
      await expect(list(page).locator('summary')).toHaveCount(7)
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
      const monthDay = start.slice(5).replace('-', '')
      for (const year of ['2028', '2027', '2028', '2027']) {
        await picked(page).focus()
        await page.keyboard.type(year + monthDay, { delay: 60 })
        await expect(page).toHaveURL(`${LIST}?date=${year}${start.slice(4)}&view=week`)
        await expect(picked(page)).toHaveValue(year + start.slice(4))
        await button(page, '주').focus()
      }
    })
  }

  test('날짜 칸에 초점을 둔 채 뒤로 가면 칸도 그 날짜가 되고, 이어 친 값은 그 연도와 월로 간다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await row(page, '저녁 리포머 밸런스').getByRole('link').click()
    await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
    await picked(page).focus()
    await page.keyboard.type('20280315')
    await expect(page).toHaveURL(`${LIST}/k7?date=2028-03-15&view=day`)
    await page.goBack()
    await expect(page).toHaveURL(DAY)
    await expect(picked(page)).toBeFocused()
    await expect(picked(page)).toHaveValue('2027-01-12')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.type('20')
    await expect(page).toHaveURL(`${LIST}?date=2027-01-20&view=day`)
  })

  test('첫 응답 전에 날짜 칸에 초점을 두어도 서버의 오늘로 맞고, 이어 친 값은 그 연도와 월로 간다', async ({ page, server }) => {
    await page.clock.setFixedTime(new Date('2026-12-24T10:00:00+09:00'))
    const fake = serveClasses(server)
    const first = held(fake.usual.list)
    fake.answers.list = first.answer
    await openAsHead(page, server, { path: LIST })
    await picked(page).focus()
    await expect(picked(page)).toHaveValue('2026-12-24')
    first.release()
    await expect(rows(page)).toHaveCount(7)
    await expect(picked(page)).toBeFocused()
    await expect(picked(page)).toHaveValue('2027-01-12')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.type('20')
    await expect(page).toHaveURL(`${LIST}?date=2027-01-20&view=day`)
  })

  test('날짜 칸을 비우고 떠나면 보던 날짜로 돌아온다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await expect(rows(page)).toHaveCount(7)
    await picked(page).focus()
    await page.keyboard.press('Delete')
    await expect(picked(page)).toHaveValue('')
    await button(page, '다음 날').focus()
    await expect(picked(page)).toHaveValue('2027-01-12')
    await expect(page).toHaveURL(DAY)
    await expect(rows(page)).toHaveCount(7)
    // 비운 날짜로 물었다면 다음 날보다 먼저 적힌다.
    await button(page, '다음 날').click()
    await expect(rows(page)).toHaveCount(1)
    expect(fake.calls.slice(-2)).toEqual(['2027-01-12~2027-01-13', '2027-01-13~2027-01-14'])
  })

  test('주소의 틀린 값은 오늘과 하루다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}?date=2027-02-30&view=month` })
    await expect(rows(page)).toHaveCount(7)
    await expect(button(page, '하루')).toHaveAttribute('aria-pressed', 'true')
    expect(fake.calls.at(-1)).toBe('2027-01-12~2027-01-13')
    await button(page, '하루').click()
    await expect(page).toHaveURL(`${LIST}?view=day`)
  })

  test('새로고침과 뒤로 가기: 일정과 상세에서 고른 날짜와 보기가 남는다', async ({ page, server }) => {
    serveClasses(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: DAY })
    await button(page, '주').click()
    await button(page, '이전 주').click()
    await button(page, '다음 주').click()
    await list(page).getByText('2027-01-14(목)').click()
    await row(page, '저녁 리포머 밸런스').last().click()
    const query = '?date=2027-01-12&view=week'
    await expect(page).toHaveURL(`${LIST}/k11${query}`)
    await expect(detailTitle(page)).toBeFocused()
    await page.reload()
    await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
    await expect(page).toHaveURL(`${LIST}/k11${query}`)
    await back(page).click()
    await expect(page).toHaveURL(LIST + query)
    await expect(list(page).locator('summary')).toHaveCount(7)
    await page.goBack()
    await expect(detailTitle(page)).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(LIST + query)
    await expect(title(page)).toBeFocused()
  })

  test('상세를 연 채 날짜를 옮기면 일정만 바뀐다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k7?date=2027-01-12&view=day` })
    await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
    await expect(page.locator('main [aria-current]')).toHaveText('저녁 리포머 밸런스')
    await button(page, '다음 날').click()
    await expect(rows(page)).toHaveCount(1)
    await expect(page).toHaveURL(`${LIST}/k7?date=2027-01-13&view=day`)
    await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
    expect([fake.count('info'), fake.count('roster')]).toEqual([1, 1])
  })
})

for (const timezoneId of ['America/Los_Angeles', 'UTC']) {
  test.describe(`PC 시간대 ${timezoneId}`, () => {
    test.use({ timezoneId })
    test('날짜와 시각이 한국 PC와 같다', async ({ page, server }) => {
      expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(timezoneId)
      // 한국은 12일 아침, 미국은 아직 11일이다.
      await page.clock.setFixedTime(new Date('2027-01-12T08:00:00+09:00'))
      const fake = serveClasses(server)
      await openAsHead(page, server, { path: LIST })
      await expect(rows(page)).toHaveCount(7)
      expect(fake.calls).toEqual(['2027-01-12~2027-01-13'])
      await expect(rows(page).first()).toContainText('07:00~07:50')
      await button(page, '주').click()
      await expect(list(page).locator('summary').first()).toHaveText('2027-01-11(월)2개')
      await row(page, '모닝 리포머').click()
      await expect(detail(page).locator('header p')).toContainText('2027-01-12(화) 07:00~07:50')
      await expect(info(page)).toContainText('예약 오픈2027-01-05(화) 07:00')
    })
  })
}

test.describe('AW-22 수업 상세', () => {
  test('AW-22 live: 명단, 출석 현황, 수업 정보를 서버 순서대로 글자로 보인다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    await row(page, '저녁 리포머 밸런스').click()
    await expect(detailTitle(page)).toBeFocused()
    await expect(detail(page).locator('header')).toContainText('저녁 리포머 밸런스진행 중2027-01-12(화) 19:00~19:50 · 그룹 필라테스 · 이예시 강사')
    await expect(roster(page).getByRole('list', { name: '출석 현황' })).toHaveText('● 출석 3명✕ 결석 1명○ 확인 전 4명')
    const people = roster(page).locator('ul').last().getByRole('listitem')
    await expect(people.getByRole('link')).toHaveText([
      '이샘플', '김가상', '강예시', '최가상', '알렉산드라 마리아 가상로바', '김가상', '한예제', '허보기',
    ])
    await expect(people.nth(2).getByRole('group')).toHaveAccessibleName('강예시 출석, 지금 결석')
    await expect(people.nth(3)).toContainText('대기에서 확정')
    await expect(roster(page).getByText('대기에서 확정')).toHaveCount(1)
    await expect(roster(page)).toContainText('대기 명단0/3명')
    await expect(info(page)).toHaveText(
      '수업 정보리포머로 균형과 코어를 다지는 수업이에요.종류·강사그룹 필라테스, 이예시 강사예약 오픈2027-01-05(화) 19:00예약 마감2027-01-12(화) 18:30취소 마감2027-01-12(화) 18:00시작 전 알림2027-01-12(화) 18:00이 수업으로 새로 개설',
    )
    // 다시 읽기, 여덟 명의 출석과 결석, 폐강뿐이다. 뒤 단계의 버튼과 안내는 자리도 두지 않는다. 대리 취소는 대조 값이 온 줄에만 있다.
    await expect(detail(page).getByRole('button').filter({ visible: true })).toHaveCount(1 + 8 * 2 + 1)
    await expect(detail(page).getByText(/수정|대리 취소|체크할 수/)).toHaveCount(0)
    expect(fake.calls.slice(-2).toSorted()).toEqual(['info', 'roster'])
    await look(page, DETAIL_WIDTHS)
  })

  test('AW-22 before: 시작 전 수업은 상태 표시가 없고 모두 확인 전이다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k8` })
    await expect(detail(page).locator('header')).toHaveText(new RegExp(`^${BEFORE.title}2027-01-12`))
    await expect(roster(page).getByRole('list', { name: '출석 현황' })).toHaveText('● 출석 0명✕ 결석 0명○ 확인 전 7명')
    await expect(roster(page).getByText('대기 명단')).toHaveCount(0)
    await look(page, DETAIL_WIDTHS)
  })

  test('AW-22 full: 정원이 찬 수업의 대기는 배열의 자리로 번호를 매긴다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k9` })
    await expect(roster(page).locator('ol').getByRole('listitem')).toHaveText(['1윤가상', '2조예시'])
    await expect(roster(page)).toContainText('확정 명단8/8명')
    await expect(roster(page)).toContainText('대기 명단2/3명')
    await expect(roster(page).getByText(/4[18]/)).toHaveCount(0)
    await look(page, DETAIL_WIDTHS)
  })

  test('AW-22 ended', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k3` })
    await expect(detail(page).locator('header')).toContainText('모닝 리포머끝남')
    await look(page, [360, 1440])
  })

  test('AW-22 closed: 인원을 비우고 예약이 모두 취소됐다고 알린다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k5` })
    await expect(detail(page).locator('header')).toContainText('점심 스트레칭폐강')
    await expect(roster(page)).toHaveText('확정 명단폐강해서 예약이 모두 취소됐어요')
    await look(page, DETAIL_WIDTHS)
  })

  test('AW-22 hidden: 미노출이고 예약이 없다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k6` })
    await expect(detail(page).locator('header')).toContainText('강사 연습 수업끝남미노출')
    await expect(roster(page)).toHaveText('확정 명단0/10명확정 예약이 없어요')
    await look(page, DETAIL_WIDTHS)
  })

  test('AW-22 info: 1280px부터 명단 오른쪽에 늘 보이고, 1279px까지는 접혀 있다가 명단 위에 펼쳐진다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k7` })
    await expect(roster(page)).toBeVisible()
    await resize(page, 1280)
    await expect(button(page, /^수업 정보/)).toHaveCount(0)
    const [side, people] = [await info(page).boundingBox(), await roster(page).boundingBox()]
    expect([side!.y, side!.width]).toEqual([people!.y, 272])
    expect(side!.x).toBe(people!.x + people!.width + 20)

    await resize(page, 1279)
    await expect(info(page)).toHaveCount(0)
    await button(page, '수업 정보 펼치기').click()
    await expect(button(page, '수업 정보 접기')).toHaveAttribute('aria-expanded', 'true')
    const [above, below] = [await info(page).boundingBox(), await roster(page).boundingBox()]
    expect([above!.x, above!.width]).toEqual([below!.x, below!.width])
    expect(above!.y + above!.height).toBeLessThan(below!.y)
    await look(page, DETAIL_WIDTHS)
    await resize(page, 360)
    await button(page, '수업 정보 접기').click()
    await expect(info(page)).toHaveCount(0)
  })

  test('AW-22 detail-loading, detail-error: 둘 다 읽지 못하면 오류이고, 다시 시도하면 제목에 초점이 간다', async ({ page, server }) => {
    const fake = serveClasses(server)
    const first = held(unavailable)
    fake.answers.info = first.answer
    fake.answers.roster = disconnect
    await openAsHead(page, server, { path: DAY })
    await row(page, '저녁 리포머 밸런스').click()
    await expect(detail(page).getByRole('status')).toHaveText('수업 정보를 불러오고 있어요')
    await expect(detailTitle(page)).toBeFocused()
    await look(page, ALL_WIDTHS)
    first.release()
    await expect(detail(page).getByRole('alert')).toHaveText('수업 정보를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await look(page, ALL_WIDTHS)
    Object.assign(fake.answers, fake.usual)
    await button(page, '다시 시도').click()
    await expect(roster(page)).toBeVisible()
    await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
    await expect(detailTitle(page)).toBeFocused()
  })

  test('AW-22 info-error: 수업 정보만 읽지 못하면 명단은 대기까지 쓸 수 있다', async ({ page, server }) => {
    const fake = serveClasses(server)
    fake.answers.info = unavailable
    await openAsHead(page, server, { path: `${LIST}/k9` })
    await expect(detail(page).getByRole('alert')).toHaveText('수업 정보를 불러오지 못했어요명단은 계속 쓸 수 있어요.다시 시도')
    await expect(detail(page).locator('header')).toHaveText('수업2027-01-12(화) 21:00~21:50')
    await expect(roster(page)).toContainText('확정 명단8명')
    await expect(roster(page)).toContainText('대기 명단2명1윤가상2조예시')
    await expect(info(page)).toHaveCount(0)
    await look(page, DETAIL_WIDTHS)
    const again = held(fake.usual.info)
    fake.answers.info = again.answer
    await button(page, '다시 시도').click()
    // 다시 읽는 동안에도 명단이 사라지지 않는다.
    await expect(button(page, '확인하는 중')).toBeVisible()
    await expect(roster(page)).toContainText('이샘플')
    again.release()
    await expect(info(page)).toBeVisible()
    await expect(detail(page).getByRole('alert')).toHaveCount(0)
    await expect(detailTitle(page)).toBeFocused()
  })

  test('명단만 읽지 못하면 수업 정보는 두고 명단 자리에 알린다', async ({ page, server }) => {
    const fake = serveClasses(server)
    fake.answers.roster = unavailable
    await openAsHead(page, server, { path: `${LIST}/k7` })
    await expect(roster(page)).toHaveText('확정 명단잠시 문제가 생겼어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await expect(roster(page).getByText('확정 예약이 없어요')).toHaveCount(0)
    await expect(info(page)).toBeVisible()
    await look(page, DETAIL_WIDTHS)
  })

  for (const [name, late] of [['명단', 'roster'], ['수업 정보', 'info']] as const) {
    test(`${name}만 늦으면 둘 다 올 때까지 읽는 중이다`, async ({ page, server }) => {
      const fake = serveClasses(server)
      const last = held(fake.usual[late])
      fake.answers[late] = last.answer
      const early = page.waitForResponse((response) => response.url().includes(late === 'roster' ? '?classIds=k7' : '/k7/roster'))
      await openAsHead(page, server, { path: `${LIST}/k7?date=2027-01-12&view=day` })
      await (await early).finished()
      // 먼저 온 응답이 화면에 닿고도 남게, 그 뒤에 물은 일정이 보일 때까지 기다린다.
      await button(page, '다음 날').click()
      await expect(rows(page)).toHaveCount(1)
      await expect(detail(page).getByRole('status')).toHaveText('수업 정보를 불러오고 있어요')
      await expect(detailTitle(page)).toHaveText('수업')
      await expect(detail(page).getByRole('alert')).toHaveCount(0)
      await expect(roster(page)).toHaveCount(0)
      await expect(info(page)).toHaveCount(0)
      last.release()
      await expect(roster(page)).toContainText('이샘플')
      await expect(info(page)).toBeVisible()
      await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
    })

    test(`${name}만 다시 읽지 못해도 내용을 두고 알린다. 다시 읽는 동안에는 누를 수 없다`, async ({ page, server }) => {
      const fake = serveClasses(server)
      await openAsHead(page, server, { path: `${LIST}/k7` })
      await expect(roster(page)).toContainText('이샘플')
      const blocked = detail(page).locator('[inert]')
      await expect(blocked).toHaveCount(0)
      const again = held(unavailable)
      fake.answers[late] = again.answer
      await button(page, '수업 상세 다시 읽기').click()
      await expect(blocked).toHaveCount(1)
      await expect(blocked).toContainText('이샘플')
      await expect(blocked).toContainText('예약 오픈')
      again.release()
      await expect(detail(page).getByRole('alert')).toHaveText('새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도')
      await expect(blocked).toHaveCount(0)
      await expect(roster(page)).toContainText('이샘플')
      await expect(info(page)).toBeVisible()
      await look(page, ALL_WIDTHS)
    })
  }

  test('날짜 없는 주소에서 열어도 보던 날짜가 상세의 주소에 남는다', async ({ page, server }) => {
    serveClasses(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: LIST })
    await expect(rows(page)).toHaveCount(7)
    await row(page, '저녁 리포머 밸런스').click()
    await expect(page).toHaveURL(`${LIST}/k7?date=2027-01-12&view=day`)
    await back(page).click()
    await expect(page).toHaveURL(DAY)
  })

  test('상세에서 다른 수업을 열면 제목에 초점이 가고 수업 정보는 다시 접혀 있다', async ({ page, server }) => {
    serveClasses(server)
    await resize(page, 1100)
    await openAsHead(page, server, { path: DAY })
    await row(page, '저녁 리포머 밸런스').click()
    await button(page, '수업 정보 펼치기').click()
    await expect(info(page)).toBeVisible()
    await row(page, '리커버리 요가').click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    await expect(detailTitle(page)).toBeFocused()
    await expect(button(page, '수업 정보 펼치기')).toBeVisible()
    await expect(info(page)).toHaveCount(0)
  })

  test('휴대폰: 하단 탭이 없고, 카드를 펼치면 회원 보기만 있다', async ({ page, server }) => {
    serveClasses(server)
    useMembers(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: DAY })
    await expect(menus(page).tabBar).toBeVisible()
    await row(page, '저녁 리포머 밸런스').click()
    await expect(detail(page).locator('header p')).toHaveText(/19:00~19:50.* · 8\/8명 · 진행 중$/)
    await expect(menus(page).tabBar).toHaveCount(0)
    await expect(back(page)).toBeVisible()
    await button(page, '최가상, 할 일 펼치기').click()
    await expect(roster(page).getByRole('link')).toHaveText(['회원 보기'])
    await look(page, [360])
    await button(page, '강예시, 할 일 펼치기').click()
    await expect(roster(page).getByRole('link')).toHaveCount(1)
    await page.getByRole('link', { name: '강예시 회원 보기' }).click()
    await expect(page).toHaveURL('/centers/c1/members/m1')
    await expect(parts(page).name).toHaveText('강예시')
  })
})

test.describe('두 응답 맞추기', () => {
  const moved = { ...LIVE, startsAt: '2027-01-12T10:10:00.000Z', endsAt: '2027-01-12T11:00:00.000Z' }

  test('시각이 다르면 둘 다 한 번 다시 읽고, 맞으면 새 시각을 보인다', async ({ page, server }) => {
    const fake = serveClasses(server, [moved])
    let sent = 0
    fake.answers.roster = (route) => succeed<RosterSuccess>(rosterOf(++sent === 1 ? LIVE : moved))(route)
    await openAsHead(page, server, { path: `${LIST}/k7` })
    await expect(detail(page).locator('header p')).toContainText('19:10~20:00')
    await expect(roster(page).locator('xpath=ancestor::*[@inert]')).toHaveCount(0)
    await expect(detail(page).getByRole('alert')).toHaveCount(0)
    expect([fake.count('info'), fake.count('roster')]).toEqual([2, 2])
  })

  for (const [name, answered] of [
    ['시각', { startsAt: moved.startsAt }],
    ['종류', { classTypeId: 'type-other' }],
  ] as const) {
    test(`${name}이 계속 다르면 되풀이하지 않고 최신이 아닐 수 있다고 알린다`, async ({ page, server }) => {
      const fake = serveClasses(server)
      fake.answers.roster = succeed<RosterSuccess>(rosterOf(LIVE, answered))
      await openAsHead(page, server, { path: `${LIST}/k7` })
      const alert = detail(page).getByRole('alert')
      const counts = () => [fake.count('info'), fake.count('roster')]
      await expect(alert).toHaveText('새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도')
      expect(counts()).toEqual([2, 2])
      await expect(roster(page)).toContainText('이샘플')

      await button(page, '다시 시도').click()
      await expect.poll(counts).toEqual([3, 3])
      await expect(alert).toBeVisible()
      // 응답이 화면에 닿은 뒤에도 더 보내지 않는다.
      await page.waitForLoadState('networkidle')
      expect(counts()).toEqual([3, 3])

      fake.answers.roster = fake.usual.roster
      await button(page, '다시 시도').click()
      // 알림은 다시 읽기 시작할 때 먼저 사라지므로, 둘 다 물은 뒤 읽기가 끝날 때까지 기다린다.
      await expect.poll(counts).toEqual([4, 4])
      await expect(detail(page).locator('[inert]')).toHaveCount(0)
      await expect(alert).toHaveCount(0)
      expect(counts()).toEqual([4, 4])
    })
  }
})

test.describe('역할과 권한', () => {
  test('AW-22 noroster: 명단 권한이 없으면 명단을 부르지 않고 인원을 수업 정보의 수로 보인다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsCoach(page, server, ['schedule_read'], { path: `${LIST}/k9` })
    await expect(info(page)).toBeVisible()
    await expect(detail(page).locator('header p')).toContainText('8/8명 · 대기 2/3명')
    await expect(roster(page)).toHaveCount(0)
    await button(page, '수업 상세 다시 읽기').click()
    await expect.poll(() => fake.count('info')).toBe(2)
    expect(fake.count('roster')).toBe(0)
    await look(page, DETAIL_WIDTHS)
  })

  test('명단 권한만 더 있으면 이름은 누를 수 없고 카드가 펼쳐지지 않으며, 출석은 글자다', async ({ page, server }) => {
    serveClasses(server)
    await openAsCoach(page, server, ['schedule_read', 'roster_read', 'notice_read'], { path: `${LIST}/k7` })
    await expect(roster(page)).toContainText('이샘플')
    await expect(roster(page).getByRole('link')).toHaveCount(0)
    await look(page, DETAIL_WIDTHS)
    await resize(page, 360)
    await expect(roster(page).getByRole('button')).toHaveCount(0)
  })

  test('회원 조회까지 있으면 이름에서 회원 상세로 간다', async ({ page, server }) => {
    serveClasses(server)
    useMembers(server, undefined, ['schedule_read', 'member_read'])
    await openAsCoach(page, server, ['schedule_read', 'roster_read', 'member_read'], { path: `${LIST}/k7` })
    await roster(page).getByRole('link', { name: '강예시' }).click()
    await expect(page).toHaveURL('/centers/c1/members/m1')
    await expect(parts(page).name).toHaveText('강예시')
  })

  for (const width of [360, 1440]) {
    test(`${width}px: 명단에서 회원 상세로, 예약에서 수업 상세로 오가고 뒤로 가면 보던 날짜와 보기가 남는다`, async ({ page, server }) => {
      serveClasses(server)
      useMembers(server)
      await resize(page, width)
      const phone = width < 600
      const { name } = parts(page)
      const openMember = async () => {
        if (phone) await button(page, '강예시, 할 일 펼치기').click()
        await roster(page).getByRole('link', { name: phone ? '강예시 회원 보기' : '강예시' }).click()
        await expect(page).toHaveURL('/centers/c1/members/m1')
        await expect(name).toHaveText('강예시')
        await expect(name).toBeFocused()
      }
      await openAsHead(page, server, { path: `${LIST}/k11?date=2027-01-14&view=week` })
      await expect(detailTitle(page)).toHaveText('저녁 리포머 밸런스')
      await openMember()

      if (phone) await button(page, '리커버리 요가, 할 일 펼치기').click()
      await page.getByRole('link', { name: '2027-01-12(화) 21:00~21:50 리커버리 요가 수업 보기' }).click()
      await expect(page).toHaveURL(`${LIST}/k9?date=2027-01-12`)
      await expect(detailTitle(page)).toHaveText('리커버리 요가')
      await expect(detailTitle(page)).toBeFocused()
      await openMember()

      await page.goBack()
      await expect(detailTitle(page)).toHaveText('리커버리 요가')
      await page.goBack()
      await expect(name).toHaveText('강예시')
      await page.goBack()
      await expect(page).toHaveURL(`${LIST}/k11?date=2027-01-14&view=week`)
      await expect(roster(page)).toContainText('강예시')
    })
  }

  test('AW-20 onlyall: 일정 권한이 없으면 메뉴에 없고 조회도 보내지 않는다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsCoach(page, server, ['notice_read'])
    await expect(page).toHaveURL('/centers/c1/dashboard')
    for (const path of [LIST, `${LIST}/k7`]) {
      await move(page, path)
      await expect(page.getByRole('main')).toContainText('볼 수 없는 화면이에요')
    }
    await resize(page, 360)
    await expect(menus(page).tabBar.getByRole('link')).toHaveText(['전체'])
    expect(fake.calls).toEqual([])
  })

  test('AW-20 suspended, AW-22 suspended-detail: 정지 센터의 직원도 조회한다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: DAY, suspended: true })
    await expect(page.getByText('센터 정지 중에는 조회만 할 수 있어요')).toBeVisible()
    await expect(rows(page)).toHaveCount(7)
    await look(page, ALL_WIDTHS)
    await row(page, '저녁 리포머 밸런스').click()
    await expect(roster(page)).toContainText('이샘플')
    await look(page, DETAIL_WIDTHS)
  })

  test('앱 관리자는 최고 관리자와 같고, 센터를 바꾸면 앞 센터의 일정과 상세가 남지 않는다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsAppAdminInCenter(page, server)
    await expect(rows(page)).toHaveCount(7)
    await row(page, '리커버리 요가').click()
    await expect(roster(page).locator('ol').getByRole('listitem')).toHaveCount(2)
    await look(page, DETAIL_WIDTHS)
    await resize(page, 1440)
    const late = held(fake.usual.list)
    fake.answers.list = late.answer
    await button(page, /센터 전환$/).click()
    await button(page, /가상 센터 c2/).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(rows(page)).toHaveCount(0)
    await expect(roster(page)).toHaveCount(0)
    late.release()
    await expect(rows(page)).toHaveCount(7)
  })

  test('볼 수 없는 수업: 소속을 다시 확인하고 보던 날짜와 보기의 일정으로 가서 알린다. ID를 나눠 다시 묻지 않는다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k99?date=2027-01-14&view=week` })
    await expect(page).toHaveURL(`${LIST}?date=2027-01-14&view=week`)
    await expect(toast(page)).toHaveText(RETURNED)
    await expect(list(page).locator('summary')).toHaveCount(7)
    await expect(title(page)).toBeFocused()
    expect(server.calls().filter((name) => name === 'me')).toHaveLength(2)
    expect(fake.count('info')).toBe(1)
    await look(page, [360, 1440])
    // 확인한 뒤에도 같은 수업이 거절되면 되풀이하지 않고 오류로 보인다.
    await expect(toast(page)).toHaveCount(0)
    await move(page, `${LIST}/k99`)
    await expect(detail(page).getByRole('alert')).toContainText('수업 정보를 불러오지 못했어요')
    await expect(toast(page)).toHaveCount(0)
    expect(server.calls().filter((name) => name === 'me')).toHaveLength(2)
  })

  test('볼 수 없는 수업: 날짜를 고르지 않은 주소였으면 서버의 오늘로 간다', async ({ page, server }) => {
    serveClasses(server)
    await openAsHead(page, server, { path: `${LIST}/k99` })
    await expect(toast(page)).toHaveText(RETURNED)
    await expect(page).toHaveURL(`${LIST}?view=day`)
    await expect(picked(page)).toHaveValue('2027-01-12')
    await expect(rows(page)).toHaveCount(7)
  })

  test('앱 관리자: 보던 수업이 거절되면 센터 목록이 아니라 그 센터의 일정으로 간다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsAppAdminInCenter(page, server, { path: `${LIST}/k11?date=2027-01-14&view=week` })
    await expect(roster(page)).toBeVisible()
    fake.answers.info = accessDenied
    fake.answers.roster = accessDenied
    await button(page, '수업 상세 다시 읽기').click()
    await expect(page).toHaveURL(`${LIST}?date=2027-01-14&view=week`)
    await expect(toast(page)).toHaveText(RETURNED)
    await expect(list(page).locator('summary')).toHaveCount(7)
    await expect(page.getByRole('banner')).toContainText('가상 센터 c1')
    expect(server.calls().filter((name) => name === 'me')).toHaveLength(2)

    // 알림이 떠 있는 동안 센터를 바꾸면 거둔다.
    await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: '가상 센터 c2' }).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(toast(page)).toHaveCount(0, { timeout: 500 })
  })

  test('명단 권한만 잃으면 일정으로 내보내지 않고 명단 없이 그 수업을 보인다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsCoach(page, server, ['schedule_read', 'roster_read'], { path: `${LIST}/k9?date=2027-01-12&view=week` })
    await expect(roster(page)).toContainText('이샘플')
    const told = await watchFor(page, RETURNED)
    fake.answers.roster = accessDenied
    server.use(coachWith('schedule_read'))
    await button(page, '수업 상세 다시 읽기').click()
    await expect(roster(page)).toHaveCount(0)
    await expect(detail(page).locator('header p')).toContainText('8/8명 · 대기 2/3명')
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    await expect(page).toHaveURL(`${LIST}/k9?date=2027-01-12&view=week`)
    await expect(page.getByText('이샘플')).toHaveCount(0)
    expect(fake.count('roster')).toBe(2)
    expect(await told()).toBe(0)
  })

  test('명단 권한이 있는데 명단이 거절되면 볼 수 없는 수업이다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsCoach(page, server, ['schedule_read', 'roster_read'], { path: `${LIST}/k9?date=2027-01-12&view=day` })
    await expect(roster(page)).toContainText('이샘플')
    fake.answers.roster = accessDenied
    await button(page, '수업 상세 다시 읽기').click()
    await expect(page).toHaveURL(DAY)
    await expect(toast(page)).toHaveText(RETURNED)
  })

  test('보는 사이 일정 권한이 없어지면 대시보드로 간다', async ({ page, server }) => {
    const fake = serveClasses(server)
    await openAsCoach(page, server, ['schedule_read', 'notice_read'], { path: `${LIST}/k7` })
    await expect(info(page)).toBeVisible()
    const told = await watchFor(page, RETURNED)
    fake.answers.info = accessDenied
    server.use(coachWith('notice_read'))
    await button(page, '수업 상세 다시 읽기').click()
    await expect(page).toHaveURL('/centers/c1/dashboard')
    await expect(page.getByText('저녁 리포머 밸런스')).toHaveCount(0)
    expect(await told()).toBe(0)
  })

  test('서버 자료를 바꾸는 호출을 하나도 보내지 않는다', async ({ page, server }) => {
    const sent = new Set<string>()
    page.on('request', (request) => {
      const { pathname } = new URL(request.url())
      if (pathname.startsWith('/api/') && !pathname.includes('/auth/')) sent.add(`${request.method()} ${pathname.split('/').at(-1)}`)
    })
    serveClasses(server)
    await openAsHead(page, server, { path: DAY })
    for (const it of [LIVE, FULL, CLOSED, HIDDEN]) {
      await row(page, it.title).click()
      await expect(detailTitle(page)).toHaveText(it.title)
      await expect(roster(page)).toBeVisible()
    }
    await button(page, '주').click()
    await button(page, '다음 주').click()
    await expect(list(page).locator('summary').first()).toContainText('수업 없음')
    await button(page, '수업 상세 다시 읽기').click()
    expect([...sent].toSorted()).toEqual(['GET centers', 'GET classes', 'GET pending-count', 'GET roster'])
  })
})
