import type { Page } from '@playwright/test'
import { center, COACH, reject, succeed } from './fake/auth'
import { enterFromList, openSwitch, staffCenter } from './fake/centers'
import { makeType, serveClassTypes, TYPES_PATH } from './fake/class-types'
import { AS_OF, held, serveClasses } from './fake/classes'
import { leaveTo, menus, move } from './fake/frame'
import { byApp, byHead, HISTORY, parts, row, ROWS, serveHistory, WEEK, type Row } from './fake/history'
import { button, loginId, password, PASSWORD } from './fake/login'
import { serveNotices } from './fake/notices'
import { drawn, handStops } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { serveCoaches } from './fake/staff'
import { serveTemplates } from './fake/templates'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-60 처리 이력(작업 6-5). 화면의 시계는 2027-01-12 19:20이고 처음 기간은 1/6~1/12다.
test.use({ workScreens: true })
test.beforeEach(({ page }) => page.clock.install({ time: new Date(AS_OF) }))

const WIDTHS = [...ALL_WIDTHS, 599, 600]
const START = ['schedule_read', 'roster_read', 'attendance_write', 'notice_read'] as const
/** 이력 조회가 있는 코치. 회원 조회와 수강권 조회를 함께 가진다. */
const READER = [...START, 'member_read', 'pass_read', 'history_read'] as (typeof COACH)['centers'][number]['permissions']
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const denied = reject(403, 'ACCESS_DENIED')
const LONG = '한 번에 93일까지 볼 수 있어요. 기간을 줄여 주세요.'
const EDITED = '아래는 바꾸기 전에 고른 조건의 이력이에요. 바꾼 조건으로 보려면 “이력 보기”를 눌러 주세요.'
const RESET_FACTS = [
  '처리자앱 관리자',
  '직원 계정example-coach-2',
  '사유비밀번호를 잊었다고 전화로 요청함',
  '다음 로그인 때 비밀번호 변경바꾸기 전: 필요 없음바꾼 뒤: 필요',
]
const texts = (page: Page, eventId: Row) => parts(page).opener(eventId).locator('xpath=ancestor::tr').locator('td').allInnerTexts()
/** 이 줄이 화면의 위에서 떨어진 거리 */
const topOf = async (page: Page, it: Row) => (await parts(page).opener(it).boundingBox())!.y

test.describe('목록', () => {
  test('AW-60 log: 최근 이레를 최신순으로 20건씩 보이고, 한국 날짜로 끊는다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server)
    await menus(page).rail.getByRole('link', { name: '처리 이력' }).click()
    const it = parts(page)
    await expect(page).toHaveURL(HISTORY)
    await expect(it.title).toBeFocused()
    await expect(it.openers).toHaveCount(20)
    expect(fake.asked).toEqual([WEEK])
    await expect(it.from).toHaveValue('2027-01-06')
    await expect(it.to).toHaveValue('2027-01-12')
    await expect(it.operation).toHaveValue('')
    await expect(it.list).toContainText('2027-01-06 ~ 2027-01-12, 35건')
    await expect(it.list.getByRole('columnheader')).toHaveText(['시각', '한 일', '대상', '처리자', '펼치기'])
    const cells = async (row: Row) => (await texts(page, row)).slice(0, 4)
    expect(await cells(ROWS.attendance)).toEqual(['2027-01-12 19:05', '출석 체크·정정', '저녁 리포머 밸런스 · 2027-01-12 19:00\n예약, 최가상 회원', 'example-coach'])
    expect(await cells(ROWS.reset)).toEqual(['2027-01-12 11:20', '코치 비밀번호 초기화', 'example-coach-2\n직원 계정', '앱 관리자'])
    expect(await cells(ROWS.approve)).toEqual(['2027-01-12 10:05', '등록 신청 승인', '등록 신청', 'example-coach-4'])
    expect(await cells(ROWS.noticeGone)).toEqual(['2027-01-12 09:53', '공지 삭제', '공지', '앱 관리자'])
    await look(page, WIDTHS)

    await page.setViewportSize({ width: 1440, height: 900 })
    await it.more.click()
    await expect(it.openers).toHaveCount(35)
    // 새로 보인 첫 줄이 초점을 받는다.
    await expect(it.openers.nth(20)).toBeFocused()
    await expect(it.more).toHaveCount(0)
    // 서버의 2027-01-05T15:00Z는 한국의 1/6 00:00이라 처음 기간에 든다. 1분 앞은 1/5이라 빠진다.
    expect(await cells(ROWS.pass)).toEqual(['2027-01-06 00:00', '수강권 등록', '10회권\n수강권, 강예시 회원', 'example-head'])
    await expect(it.opener(ROWS.old)).toHaveCount(0)
    expect(fake.asked).toHaveLength(1)
  })

  test('20건이면 더 보기가 없고 21건이면 한 건을 더 보인다', async ({ page, server }) => {
    const many = (count: number) => Array.from({ length: count }, (_, index) => row(byHead, `2027-01-10 09:${String(index).padStart(2, '0')}`, 'edit_center', 'center', { targetId: 'c1', targetLabel: '가상 센터 c1' }))
    const fake = serveHistory(server, many(20))
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await expect(it.openers).toHaveCount(20)
    await expect(it.more).toHaveCount(0)
    fake.add(...many(1))
    await it.reload.click()
    await expect(it.more).toHaveText('1건 더 보기')
    await expect(it.openers).toHaveCount(20)
    await it.more.click()
    await expect(it.openers).toHaveCount(21)
    // 센터가 대상이면 종류를 되풀이하지 않는다.
    expect((await it.openers.first().locator('xpath=ancestor::tr').locator('td').allInnerTexts())[2]).toBe('가상 센터 c1')
  })

  test('AW-60 filtered: 고른 일 하나만 보내고, 바꾸기만 한 조건은 아직 보이지 않는다고 알린다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await expect(it.openers).toHaveCount(20)
    await expect(it.operation.locator('optgroup')).toHaveCount(8)
    await expect(it.operation.locator('option')).toHaveCount(37)
    await it.operation.selectOption('수강권 등록')
    await expect(it.form.getByRole('status')).toHaveText(EDITED)
    expect(fake.asked).toHaveLength(1)
    await look(page, WIDTHS)
    await it.operation.selectOption('전체')
    await expect(it.form.getByRole('status')).toHaveCount(0)
    await it.operation.selectOption('수강권 등록')
    await it.submit.click()
    await expect(it.openers).toHaveText(['수강권 등록'])
    await expect(it.form.getByRole('status')).toHaveCount(0)
    expect(fake.asked).toEqual([WEEK, `${WEEK}&operation=issue_pass`])
    await look(page, WIDTHS)
  })

  test('AW-60 none: 고른 일이 없으면 전체 보기로 그 기간을 모두 본다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.operation.selectOption('센터 복구')
    await it.submit.click()
    await expect(it.list).toHaveText('이 기간에 고른 일을 한 이력이 없어요기간이나 한 일을 바꿔 보세요.전체 보기')
    await look(page, WIDTHS)
    await button(page, '전체 보기').click()
    await expect(it.openers).toHaveCount(20)
    await expect(it.operation).toHaveValue('')
    await expect(it.title).toBeFocused()
    expect(fake.asked.at(-1)).toBe(WEEK)
  })

  test('AW-60 empty: 기간에 이력이 없으면 기간을 바꾸라고 한다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.from.fill('2026-08-01')
    await it.to.fill('2026-08-31')
    await it.submit.click()
    await expect(it.list).toHaveText('이 기간에 남은 이력이 없어요기간을 바꿔 보세요.')
    expect(fake.asked.at(-1)).toBe('fromDate=2026-08-01&untilDate=2026-09-01')
    await look(page, WIDTHS)
  })

  test('AW-60 too-long: 93일을 넘거나 거꾸로면 보내지 않고, 보이던 이력은 그대로다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await expect(it.openers).toHaveCount(20)
    await it.from.fill('2026-10-11')
    await it.submit.click()
    await expect(it.form.getByRole('alert')).toHaveText(`고칠 곳이 있어요${LONG}`)
    await expect(it.form.getByRole('alert')).toBeFocused()
    await expect(it.to).toHaveAccessibleDescription(LONG)
    await expect(it.openers).toHaveCount(20)
    await look(page, WIDTHS)
    // 시작일만 고쳐도 종료일의 오류가 풀린다.
    await it.from.fill('2026-10-12')
    await expect(it.form.getByRole('alert')).toHaveCount(0)
    await it.from.fill('2027-01-13')
    await it.submit.click()
    await expect(it.to).toHaveAccessibleDescription('종료일은 시작일과 같거나 뒤여야 해요.')
    await it.from.fill('')
    await it.submit.click()
    await expect(it.from).toHaveAccessibleDescription('시작일을 골라 주세요.')
    expect(fake.asked).toEqual([WEEK])
    await it.from.fill('2026-10-12')
    await it.submit.click()
    await expect(it.list).toContainText('2026-10-12 ~ 2027-01-12, 36건')
    expect(fake.asked.at(-1)).toBe('fromDate=2026-10-12&untilDate=2027-01-13')
  })

  test('AW-60 loading, error: 읽지 못하면 조건을 남기고 다시 읽는다', async ({ page, server }) => {
    const fake = serveHistory(server)
    const first = server.hold('activities')
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await expect(it.list).toHaveText('처리 이력을 불러오고 있어요')
    await look(page, WIDTHS)
    first.release()
    await expect(it.openers).toHaveCount(20)
    fake.list = unavailable
    await it.from.fill('2027-01-10')
    await it.operation.selectOption('공지 삭제')
    await it.submit.click()
    await expect(it.list).toHaveText('처리 이력을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await expect(it.from).toHaveValue('2027-01-10')
    await expect(it.operation).toHaveValue('delete_announcement')
    await look(page, WIDTHS)
    fake.list = null
    await button(page, '다시 시도').click()
    await expect(it.title).toBeFocused()
    await expect(it.openers).toHaveText(['공지 삭제'])

    fake.list = reject(400, 'INVALID_INPUT')
    await it.to.fill('2027-01-11')
    await it.submit.click()
    await expect(it.list).toHaveText('처리 이력을 불러오지 못했어요시작일, 종료일, 한 일을 다시 골라 주세요.다시 시도')
    await expect(it.to).toHaveValue('2027-01-11')
  })

  test('다시 읽기는 펼친 줄을 접고 처음 20건부터 새로 보이며, 실패하면 앞의 이력을 남기고 알린다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.more.click()
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(RESET_FACTS)
    fake.add(row(byHead, '2027-01-12 19:10', 'edit_center', 'center', { targetId: 'c1', targetLabel: '가상 센터 c1' }))
    const reading = server.hold('activities')
    await it.reload.click()
    await reading.arrived
    await expect(it.detail).toHaveCount(0)
    await expect(it.openers).toHaveCount(20)
    await expect(it.list.locator('[inert]')).toHaveCount(1)
    reading.release()
    await expect(it.openers.first()).toHaveText('센터 기본 정보 수정')
    await expect(it.list.locator('[inert]')).toHaveCount(0)
    fake.list = unavailable
    await it.reload.click()
    await expect(it.main.getByRole('alert')).toContainText('새로 읽지 못했어요')
    await expect(it.openers).toHaveCount(20)
    fake.list = null
    await button(page, '다시 시도').click()
    await expect(it.main.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('한 건 펼침', () => {
  test('AW-60 open: 앱 관리자가 한 일은 사유와 전후 값을 보이고 코치 상세로 간다', async ({ page, server }) => {
    const fake = serveHistory(server)
    serveCoaches(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    // 이름이 아니라 줄의 끝을 눌러도 펼친다.
    const line = (await it.opener(ROWS.reset).locator('xpath=ancestor::tr').boundingBox())!
    await page.mouse.click(line.x + line.width - 8, line.y + line.height / 2)
    await expect(it.facts).toHaveText(RESET_FACTS)
    await expect(it.opener(ROWS.reset)).toHaveAttribute('aria-expanded', 'true')
    expect(await it.opener(ROWS.reset).getAttribute('aria-controls')).toBe(await it.detail.getAttribute('id'))
    expect(fake.opened).toEqual([ROWS.reset.eventId])
    await expect(it.detail).not.toContainText('version')
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await it.detail.getByRole('link', { name: '코치 보기' }).click()
    await expect(page).toHaveURL('/centers/c1/coaches/account-example-coach-2')
    await expect(page.getByRole('heading', { name: 'example-coach-2' })).toBeVisible()
  })

  test('AW-60 open-plain: 직원이 한 일에는 사유 자리가 없고, 수업은 그날의 일정과 함께 연다', async ({ page, server }) => {
    serveHistory(server)
    serveClasses(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.more.click()
    await it.opener(ROWS.class).click()
    await expect(it.facts).toHaveText(['처리자최고 관리자 example-head', '수업강사 연습 수업 · 2027-01-14 10:00'])
    await look(page, WIDTHS)
    await it.detail.getByRole('link', { name: '수업 보기' }).click()
    await expect(page).toHaveURL('/centers/c1/classes/k13?date=2027-01-14')
    await page.goBack()
    // 폐강한 수업도 상세가 열린다.
    await it.opener(ROWS.closed).click()
    await it.detail.getByRole('link', { name: '수업 보기' }).click()
    await expect(page.getByRole('region', { name: '수업 상세' })).toContainText('폐강')
  })

  test('비활성 코치의 상세도 열리고, 최고 관리자가 대상이거나 갈 화면이 없는 일에는 버튼이 없다', async ({ page, server }) => {
    serveHistory(server)
    serveCoaches(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.more.click()
    for (const row of [ROWS.issueHead, ROWS.attendance, ROWS.approve, ROWS.noticeGone, ROWS.pass]) {
      await it.opener(row).click()
      await expect(it.facts.first()).toContainText('처리자')
      await expect(it.detail.getByRole('link')).toHaveCount(0)
    }
    await expect(it.facts).toHaveText(['처리자최고 관리자 example-head', '수강권10회권', '회원강예시'])
    await it.opener(ROWS.off).click()
    await it.detail.getByRole('link', { name: '코치 보기' }).click()
    await expect(page.getByRole('main')).toContainText('비활성')
  })

  test('AW-60 open-notice, open-notice-deleted, open-notice-gone: 지운 공지는 종류만 보이고, 읽은 뒤 지워졌으면 목록에서 알린다', async ({ page, server }) => {
    serveHistory(server)
    const notices = serveNotices(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.opener(ROWS.noticeGone).click()
    await expect(it.facts).toHaveText(['처리자앱 관리자', '대상공지'])
    await expect(it.detail.getByRole('link')).toHaveCount(0)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await it.more.click()
    await it.opener(ROWS.notice).click()
    await expect(it.facts).toHaveText(['처리자최고 관리자 example-head', '공지설 연휴 휴무 안내'])
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    notices.remove('n2')
    await it.detail.getByRole('link', { name: '공지 보기' }).click()
    await expect(page).toHaveURL('/centers/c1/notices')
    await expect(page.getByRole('alert')).toContainText('이미 삭제된 공지예요.')
    // 뒤로 오면 보던 줄이 펼쳐진 채다.
    await page.goBack()
    await expect(it.opener(ROWS.notice)).toHaveAttribute('aria-expanded', 'true')
  })

  test('템플릿은 수정 화면으로 가고, 읽은 뒤 지워졌으면 그 화면이 알린다', async ({ page, server }) => {
    serveHistory(server)
    const templates = serveTemplates(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.more.click()
    await it.opener(ROWS.template).click()
    await expect(it.facts).toHaveText(['처리자코치 example-coach-2', '수업 템플릿주말 매트'])
    templates.drop('g5')
    await it.detail.getByRole('link', { name: '템플릿 보기' }).click()
    await expect(page).toHaveURL('/centers/c1/class-templates/g5/edit')
    await expect(page.getByText('이 템플릿을 찾을 수 없어요')).toBeVisible()
  })

  test('AW-60 open-loading, open-error: 한 건만 다시 읽고, 다른 줄은 그대로 쓴다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    const reading = server.hold(ROWS.reset.eventId)
    await it.opener(ROWS.reset).click()
    await expect(it.detail).toHaveText('자세한 내용을 불러오고 있어요')
    await look(page, WIDTHS)
    fake.one = unavailable
    reading.release()
    await expect(it.detail).toHaveText('자세한 내용을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await look(page, WIDTHS)
    fake.one = null
    await it.detail.getByRole('button', { name: '다시 시도' }).click()
    await expect(it.opener(ROWS.reset)).toBeFocused()
    await expect(it.facts).toHaveText(RESET_FACTS)
    expect(fake.asked).toHaveLength(1)
  })

  test('빠르게 열고 닫아도 마지막에 누른 줄만 펼쳐지고, 늦게 온 답이 다른 줄에 나오지 않는다', async ({ page, server }) => {
    serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    const late = server.hold(ROWS.reset.eventId)
    await it.opener(ROWS.reset).click()
    await late.arrived
    await it.opener(ROWS.approve).click()
    await expect(it.facts).toHaveText(['처리자코치 example-coach-4', '대상등록 신청'])
    late.release()
    await it.opener(ROWS.approve).click()
    await expect(it.detail).toHaveCount(0)
    await it.opener(ROWS.reset).dblclick()
    await expect(it.detail).toHaveCount(0)
    await it.opener(ROWS.reset).press('Enter')
    await it.opener(ROWS.reset).press('Enter')
    await it.opener(ROWS.reset).press('Enter')
    await expect(it.facts).toHaveText(RESET_FACTS)
    await expect(it.detail).toHaveCount(1)
  })

  // Chrome은 위의 내용이 줄면 스크롤을 스스로 맞춘다. 그러지 않는 브라우저(Safari)에서도 같아야 해서 768에서만 켜 둔다.
  for (const [width, height, anchors] of [[1440, 900, false], [768, 1024, true], [360, 760, false]] as const) {
    test(`위의 줄이 접혀도 누른 줄이 제자리에 있고, 뒤로 오면 보던 자리다: ${width}`, async ({ page, server }) => {
      await page.setViewportSize({ width, height })
      serveHistory(server)
      serveNotices(server)
      await openAsHead(page, server, { path: HISTORY })
      if (!anchors) await page.addStyleTag({ content: '* { overflow-anchor: none !important }' })
      const it = parts(page)
      await it.more.click()
      await it.opener(ROWS.reset).click()
      await expect(it.facts).toHaveText(RESET_FACTS)
      await it.opener(ROWS.notice).scrollIntoViewIfNeeded()
      const before = await topOf(page, ROWS.notice)
      await it.opener(ROWS.notice).click()
      await expect(it.facts.last()).toContainText('설 연휴')
      expect(Math.abs((await topOf(page, ROWS.notice)) - before)).toBeLessThan(2)

      const link = it.detail.getByRole('link', { name: '공지 보기' })
      await link.scrollIntoViewIfNeeded()
      const left = await topOf(page, ROWS.notice)
      await link.click()
      await expect(page.getByRole('region', { name: '공지 상세' })).toBeVisible()
      const reading = server.hold('activities')
      await page.goBack()
      // 새로 읽는 답을 기다리지 않고 바로 보던 자리다.
      await reading.arrived
      await expect(it.opener(ROWS.notice)).toBeFocused()
      await expect(it.facts.last()).toContainText('설 연휴')
      await expect(it.openers).toHaveCount(35)
      expect(Math.abs((await topOf(page, ROWS.notice)) - left)).toBeLessThan(2)
      reading.release()
      await expect(it.list.getByRole('status')).toHaveCount(0)
      expect(Math.abs((await topOf(page, ROWS.notice)) - left)).toBeLessThan(2)
      // 주소와 방문 기록에는 아무것도 남기지 않는다.
      await expect(page).toHaveURL(HISTORY)
    })
  }

  test('뒤로 오면 고른 조건도 남고, 메뉴로 열면 처음부터다', async ({ page, server }) => {
    const fake = serveHistory(server)
    serveNotices(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.from.fill('2027-01-11')
    await it.operation.selectOption('공지 게시')
    await it.submit.click()
    await it.opener(ROWS.notice).click()
    await it.detail.getByRole('link', { name: '공지 보기' }).click()
    await expect(page.getByRole('region', { name: '공지 상세' })).toBeVisible()
    await page.goBack()
    await expect(it.from).toHaveValue('2027-01-11')
    await expect(it.operation).toHaveValue('publish_announcement')
    await expect(it.openers).toHaveText(['공지 게시'])
    await expect(it.facts.last()).toContainText('설 연휴')
    await menus(page).rail.getByRole('link', { name: '처리 이력' }).click()
    await expect(it.openers).toHaveCount(20)
    await expect(it.detail).toHaveCount(0)
    expect(fake.asked.at(-1)).toBe(WEEK)
  })

  test('한 건이 거절되면 펼친 내용을 지우고 권한을 다시 확인하며, 또 거절되면 볼 수 없다고 한다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await expect(it.openers).toHaveCount(20)
    fake.one = denied
    server.forget()
    await it.opener(ROWS.reset).click()
    await expect.poll(() => server.calls().filter((name) => name === 'centers').length).toBe(1)
    await expect(it.openers).toHaveCount(20)
    await expect(it.detail).toHaveCount(0)
    await it.opener(ROWS.reset).click()
    await expect(it.detail).toContainText('자세한 내용을 불러오지 못했어요')
    expect(server.calls().filter((name) => name === 'centers')).toHaveLength(1)
  })
})

test.describe('모르는 값', () => {
  test('이 앱이 모르는 행위, 대상, 전후 값이 와도 줄을 숨기지 않고 서버의 값을 보이지 않는다', async ({ page, server }) => {
    const odd = {
      ...row(byApp, '2027-01-12 19:15', 'edit_center', 'center'),
      operation: 'merge_center', targetType: 'branch', targetId: 'x1',
      reason: '첫 줄\n둘째 줄', before: { merged_from: 'c9', centerStatus: null }, after: null,
    } as unknown as Row
    const bare = { ...row(byHead, '2027-01-12 19:14', 'update_class', 'class'), actorLoginId: null, actorRole: null, targetType: null, reason: null, before: null, after: null } as unknown as Row
    serveHistory(server, [odd, bare])
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    expect((await texts(page, odd)).slice(1, 4)).toEqual(['이름을 확인하지 못한 일', '확인할 수 없음', '앱 관리자'])
    expect((await texts(page, bare)).slice(1, 4)).toEqual(['수업 수정', '확인할 수 없음', '확인할 수 없음'])
    await it.opener(odd).click()
    await expect(it.facts).toHaveText([
      '처리자앱 관리자', '대상확인할 수 없음', '사유첫 줄\n둘째 줄', '상태바꾸기 전: 확인할 수 없음바꾼 뒤: 확인할 수 없음',
      '그 밖의 값여기에 보이지 못한 값이 더 있어요.',
    ])
    await expect(it.list).not.toContainText(/merge|c9|branch|null|undefined/)
    await look(page, WIDTHS)
    await it.opener(bare).click()
    await expect(it.facts).toHaveText(['처리자확인할 수 없음', '대상확인할 수 없음'])
  })

  test('긴 이름과 사유도 화면을 넘치지 않는다', async ({ page, server }) => {
    const long = '띄어쓰기없이이어지는아주긴이름'.repeat(6)
    const wide = row(byApp, '2027-01-12 19:15', 'replace_coach_permissions', 'account', {
      targetId: 'account-long', targetLabel: 'a'.repeat(30), memberName: long, reason: long,
      before: { permissions: [], version: 1 }, after: { permissions: [...READER, 'class_manage', 'booking_manage', 'application_manage', 'pass_manage', 'notice_manage'], version: 2 },
    })
    serveHistory(server, [wide, row(byHead, '2027-01-12 19:14', 'create_class_template', 'classTemplate', { targetId: 'g9', targetLabel: long })])
    await openAsHead(page, server, { path: HISTORY })
    await parts(page).opener(wide).click()
    await expect(parts(page).facts).toHaveCount(5)
    await look(page, WIDTHS)
  })
})

test.describe('역할과 정지', () => {
  test('AW-60 coach, coach-open, coach-hidden: 계정의 이름과 사유, 전후 값 자리가 없고 볼 수 있는 화면으로만 간다', async ({ page, server }) => {
    serveHistory(server, undefined, { coach: true, permissions: READER })
    await openAsCoach(page, server, READER, { path: HISTORY })
    const it = parts(page)
    await expect(it.list).toContainText('35건')
    expect((await texts(page, ROWS.reset)).slice(1, 4)).toEqual(['코치 비밀번호 초기화', '직원 계정', '앱 관리자'])
    await look(page, WIDTHS)
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(['처리자앱 관리자', '대상직원 계정'])
    await expect(it.detail.getByRole('link')).toHaveCount(0)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await it.more.click()
    await it.opener(ROWS.template).click()
    await expect(it.facts).toHaveText(['처리자코치 example-coach-2', '대상수업 템플릿'])
    await expect(it.detail.getByRole('link')).toHaveCount(0)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const [row, name] of [[ROWS.class, '수업 보기'], [ROWS.notice, '공지 보기']] as const) {
      await it.opener(row).click()
      await expect(it.detail.getByRole('link')).toHaveText([name])
    }
  })

  test('이동 버튼은 그 화면의 권한이 있을 때만 있다. ID가 와도 권한이 없으면 없다', async ({ page, server }) => {
    // 서버가 늦게 반영해 최고 관리자의 답이 그대로 와도 화면의 권한으로 가른다.
    serveHistory(server)
    await openAsCoach(page, server, ['member_read', 'pass_read', 'history_read'], { path: HISTORY })
    const it = parts(page)
    await it.more.click()
    for (const row of [ROWS.class, ROWS.notice, ROWS.template, ROWS.off]) {
      await it.opener(row).click()
      await expect(it.facts).not.toHaveCount(0)
      await expect(it.detail.getByRole('link')).toHaveCount(0)
    }
  })

  test('AW-60 coach-none: 권한이 없으면 메뉴가 없고, 주소로 열어도 묻지 않는다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsCoach(page, server, [...START], { path: HISTORY })
    await expect(page.getByRole('heading', { name: '처리 이력' })).toHaveCount(0)
    await expect(menus(page).rail.getByRole('link', { name: '처리 이력' })).toHaveCount(0)
    expect(fake.asked).toEqual([])
    await look(page, WIDTHS)
  })

  test('AW-60 suspended: 정지 센터에서도 모두 보고 이동한다', async ({ page, server }) => {
    serveHistory(server)
    serveTemplates(server)
    await openAsHead(page, server, { path: HISTORY, suspended: true })
    const it = parts(page)
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(RESET_FACTS)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await it.more.click()
    await it.opener(ROWS.template).click()
    await it.detail.getByRole('link', { name: '템플릿 보기' }).click()
    await expect(page.getByRole('heading', { name: '템플릿 수정' })).toBeVisible()
  })

  test('다른 역할로 다시 로그인하면 앞사람이 펼친 내용과 조건이 남지 않는다. 뒤로 가도 같다', async ({ page, server }) => {
    const fake = serveHistory(server)
    serveNotices(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.from.fill('2027-01-11')
    await it.submit.click()
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(RESET_FACTS)
    await move(page, '/centers/c1/notices')
    await expect(page.getByText('설 연휴 휴무 안내')).toBeVisible()
    server.endSession()
    server.expireTokens()
    await move(page, '/centers/c1/members')
    await expect(page).toHaveURL('/login')
    await expect(page.locator('body')).not.toContainText('전화로 요청함')

    fake.viewer = { coach: true, permissions: READER }
    const reading = server.hold('activities')
    server.use({ ...COACH, centers: [{ ...center('coach', READER), centerName: '가상 센터 c1' }] })
    // 새로고침하면 메모리가 비어 이 시험의 뜻이 없다. 나온 로그인 화면에서 바로 로그인한다.
    await loginId(page).fill('example-coach')
    await password(page).fill(PASSWORD)
    await button(page, '로그인').click()
    await expect(page.getByRole('banner')).toContainText('가상 센터 c1')
    // 앞사람이 이력을 펼쳐 두고 떠난 칸으로 되짚어 간다. 코치에게는 그 칸도 처음부터 보인다.
    await page.evaluate(() => history.go(-(history.length - 2)))
    await expect(it.list).toHaveText('처리 이력을 불러오고 있어요')
    await expect(it.from).toHaveValue('2027-01-06')
    reading.release()
    await expect(it.openers).toHaveCount(20)
    await expect(it.detail).toHaveCount(0)
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(['처리자앱 관리자', '대상직원 계정'])
  })

  test('센터를 바꾸면 앞 센터의 이력과 펼친 내용이 바로 사라지고, 늦게 온 답도 나오지 않는다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsAppAdminInCenter(page, server, { path: HISTORY })
    const it = parts(page)
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(RESET_FACTS)
    const late = server.hold(ROWS.approve.eventId)
    await it.opener(ROWS.approve).click()
    await late.arrived
    fake.list = succeed([])
    const c2 = staffCenter('c2')
    await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: c2.name }).click()
    await expect(page).toHaveURL(/\/centers\/c2\//)
    await move(page, '/centers/c2/history')
    late.release()
    await expect(it.list).toContainText('이 기간에 남은 이력이 없어요')
    await expect(it.detail).toHaveCount(0)
  })

  test('센터에서 나갔다 다시 들어오면, 앞서 펼쳐 둔 칸으로 되짚어 가도 처음부터 보인다', async ({ page, server }) => {
    serveHistory(server)
    serveNotices(server)
    await openAsAppAdminInCenter(page, server, { path: HISTORY })
    const it = parts(page)
    await it.from.fill('2027-01-11')
    await it.submit.click()
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(RESET_FACTS)
    const at = await page.evaluate(() => history.length)
    await move(page, '/centers/c1/notices')
    await expect(page.getByText('설 연휴 휴무 안내')).toBeVisible()
    await move(page, '/platform/centers')
    await enterFromList(page, staffCenter('c1'))
    await expect(page).toHaveURL(/\/centers\/c1\//)
    // 한 칸씩 가면 센터 목록에서 다시 나온다. 뒤로 가기를 길게 눌러 그 칸을 고른 것과 같다.
    await page.evaluate((at) => history.go(at - history.length), at)
    await expect(page).toHaveURL(HISTORY)
    await expect(it.openers).toHaveCount(20)
    await expect(it.from).toHaveValue('2027-01-06')
    await expect(it.detail).toHaveCount(0)
  })
})

test.describe('시간이 지남과 새 이력', () => {
  test('화면을 켜 둔 채 자정을 넘기면 저절로 읽지 않고 알리며, 고른 일은 두고 오늘까지 옮긴다', async ({ page, server }) => {
    const fake = serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.operation.selectOption('공지 게시')
    await it.submit.click()
    await expect(it.openers).toHaveText(['공지 게시'])
    const asked = fake.asked.length
    await page.clock.fastForward((4 * 60 + 39) * 60_000)
    await expect(it.main).not.toContainText('날짜가 바뀌었어요')
    await page.clock.fastForward(2 * 60_000)
    await expect(it.main.getByRole('status').filter({ hasText: '날짜가 바뀌었어요' })).toHaveText('날짜가 바뀌었어요아래는 2027-01-12까지의 이력이에요.오늘까지 보기')
    expect(fake.asked).toHaveLength(asked)
    await look(page, WIDTHS)
    // 다시 읽기는 보이던 기간 그대로라 안내가 남는다.
    await it.reload.click()
    await expect.poll(() => fake.asked.at(-1)).toBe(`${WEEK}&operation=publish_announcement`)
    await expect(it.main).toContainText('날짜가 바뀌었어요')
    await button(page, '오늘까지 보기').click()
    await expect(it.list).toContainText('2027-01-07 ~ 2027-01-13, 1건')
    await expect(it.main).not.toContainText('날짜가 바뀌었어요')
    await expect(it.to).toHaveValue('2027-01-13')
    await expect(it.title).toBeFocused()
    expect(fake.asked.at(-1)).toBe('fromDate=2027-01-07&untilDate=2027-01-14&operation=publish_announcement')
  })

  test('지난 기간을 골라 보고 있으면 자정을 넘겨도 알리지 않는다', async ({ page, server }) => {
    serveHistory(server)
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.to.fill('2027-01-11')
    await it.submit.click()
    await expect(it.list).toContainText('2027-01-06 ~ 2027-01-11')
    await page.clock.fastForward(5 * 60 * 60_000)
    await page.clock.runFor(100)
    await expect(it.main).not.toContainText('날짜가 바뀌었어요')
  })

  test('다른 화면에서 일하고 돌아오면 새 이력이 보이고, 돌아온 뒤에 끝난 일도 보인다', async ({ page, server }) => {
    const fake = serveHistory(server)
    const types = serveClassTypes(server)
    const saving = held(types.usual.make)
    types.answers.make = saving.answer
    await openAsHead(page, server, { path: HISTORY })
    const it = parts(page)
    await it.opener(ROWS.reset).click()
    await expect(it.facts).toHaveText(RESET_FACTS)
    await move(page, TYPES_PATH)
    await makeType(page, '새 요가')
    await expect.poll(types.sent).toHaveLength(1)
    fake.add(row(byHead, '2027-01-12 19:19', 'edit_center', 'center', { targetId: 'c1', targetLabel: '가상 센터 c1' }))
    await page.goBack()
    // 만들기에 이어 누른 것으로 버려지지 않게 한다.
    await drawn(page.getByRole('dialog', { name: '처리 중인 일이 있어요' }))
    await handStops(page)
    await leaveTo(page, it.title, '처리 중인 일이 있어요')
    // 떠난 사이 다른 사람이 한 일이 보인다.
    await expect(it.openers.first()).toHaveText('센터 기본 정보 수정')
    await expect(it.facts).toHaveText(RESET_FACTS)
    // 돌아온 뒤에 끝난 일도 저절로 보이고, 펼친 줄은 그대로다.
    fake.add(row(byHead, '2027-01-12 19:20', 'create_class_type', 'classType', { targetId: 'type-new', targetLabel: '새 요가' }))
    saving.release()
    await expect(it.openers.first()).toHaveText('수업 종류 만들기')
    await expect(it.facts).toHaveText(RESET_FACTS)
  })
})
