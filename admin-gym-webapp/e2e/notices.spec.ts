import type { Page } from '@playwright/test'
import { reject } from './fake/auth'
import { menus, move } from './fake/frame'
import { button } from './fake/login'
import { LIST, notice, NOTICES, parts, serveNotices, WRITE } from './fake/notices'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { expect, look, test } from './fake/test'

test.use({ workScreens: true })

const WIDTHS = [360, 768, 1440]
const PC = { width: 1440, height: 900 }
const PHONE = { width: 360, height: 760 }
const PICK = '공지를 골라 주세요목록에서 고르면 여기에 내용이 보여요.'
const GONE = '이미 삭제된 공지예요.공지 목록을 새로 불러왔어요.'
const SUSPENDED = '센터 정지 중에는 조회만 할 수 있어요'
const LONG = NOTICES[3]!
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const accessDenied = reject(403, 'ACCESS_DENIED')

const reads = (calls: string[], name: string) => calls.filter((it) => it === name).length

/** 열리고 다시 읽는 것까지 끝났다. */
async function openList(page: Page, server: Parameters<typeof serveNotices>[0], open = openAsHead) {
  await open(page, server, { path: LIST })
  await expect(parts(page).rows).toHaveCount(4)
}

/** 줄마다 지금 폭에서 보이는 글 */
const shownRows = (page: Page) =>
  parts(page).rows.evaluateAll((rows) => rows.map((row) => (row as HTMLElement).innerText.replaceAll(/\s*\n\s*/g, '|')))

test('AW-40 list: 서버의 차례대로 고정 표시와 게시 일시가 보이고, PC에서는 옆에서 고르라고 안내한다', async ({ page, server }) => {
  serveNotices(server)
  await openList(page, server)
  const it = parts(page)
  expect(await shownRows(page)).toEqual([
    '센터 이용 안내|2026-12-01 10:00|고정',
    '설 연휴 휴무 안내|2027-01-11 11:30',
    '토요일 오전 매트 수업이 새로 열려요|2027-01-08 15:10',
    `${LONG.title}|2027-01-04 09:00`,
  ])
  await expect(it.list).toContainText('4개')
  await expect(it.detail).toHaveText(PICK)
  await look(page, WIDTHS)
  // 휴대폰에서는 날짜만 보이고, 공지 작성은 아래에 고정된다.
  await page.setViewportSize(PHONE)
  expect((await shownRows(page))[1]).toBe('설 연휴 휴무 안내|2027-01-11')
  await expect(it.write).toHaveCount(1)
  await expect(it.write).toBeInViewport({ ratio: 1 })
  await expect(it.write).toHaveAttribute('href', WRITE)
})

test('목록이 짧아도 길어도 휴대폰의 공지 작성은 하단 탭 바로 위에 있다', async ({ page, server }) => {
  const many = Array.from({ length: 120 }, (_, index) =>
    notice(`x${index}`, `가상 공지 ${index + 1}번`, '2027-01-04T00:00:00.000000Z', '본문'),
  )
  await page.setViewportSize(PHONE)
  for (const list of [NOTICES.slice(0, 1), [], many]) {
    serveNotices(server, list)
    await openAsHead(page, server, { path: LIST })
    const it = parts(page)
    await expect(it.rows).toHaveCount(Math.min(list.length, 50))
    const bar = it.list.locator('[data-bottom-bar]')
    const gap = async () => {
      const [own, tabs] = [(await bar.boundingBox())!, (await menus(page).tabBar.boundingBox())!]
      return Math.round(own.y + own.height - tabs.y)
    }
    await expect.poll(gap, `${list.length}건`).toBe(0)
  }
  // 아주 긴 목록은 50건씩 더 그린다. 서버에는 다시 묻지 않는다.
  server.forget()
  await button(page, '50개 더 보기').click()
  await expect(parts(page).rows).toHaveCount(100)
  await expect(parts(page).row('가상 공지 51번')).toBeFocused()
  await button(page, '20개 더 보기').click()
  await expect(parts(page).rows).toHaveCount(120)
  await expect(button(page, /더 보기$/)).toHaveCount(0)
  await look(page, [360, 1440])
  expect(server.calls()).toEqual([])
})

test('AW-40 list-search: 제목으로만 거르고, 맞는 것이 없으면 검색어를 지울 수 있다', async ({ page, server }) => {
  serveNotices(server)
  await openList(page, server)
  const it = parts(page)
  server.forget()
  await it.search.fill(' 안내 ')
  await expect(it.rows).toHaveCount(2)
  await expect(it.list).toContainText('2개')
  // 본문에만 있는 말로는 찾지 않는다.
  await it.search.fill('미끄럼')
  await expect(it.list).toContainText('제목이 맞는 공지가 없어요')
  await expect(it.rows).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await button(page, '검색어 지우기').click()
  await expect(it.search).toBeFocused()
  await expect(it.rows).toHaveCount(4)
  expect(server.calls()).toEqual([])
})

test('AW-40 list-empty: 빈 배열은 공지가 없는 것이고 권한을 더 확인하지 않는다', async ({ page, server }) => {
  serveNotices(server, [])
  server.forget()
  await openAsHead(page, server, { path: LIST })
  const it = parts(page)
  await expect(it.list).toContainText('게시한 공지가 없어요')
  await expect(it.list).not.toContainText('개')
  expect(reads(server.calls(), 'me')).toBe(1)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  // 머리와 빈 자리에 하나씩 있다.
  await expect(it.write).toHaveCount(2)
})

test('AW-40 list-loading, list-error: 읽지 못한 것을 빈 목록으로 보이지 않고, 다시 읽지 못하면 앞의 목록을 둔다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.list = unavailable
  const held = server.hold('announcements')
  await openAsHead(page, server, { path: LIST })
  await held.arrived
  const it = parts(page)
  await expect(it.list).toContainText('공지를 불러오고 있어요')
  await look(page, WIDTHS)
  held.release()
  await expect(it.list.getByRole('alert')).toHaveText('공지를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expect(it.detail).toBeEmpty()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  fake.answers.list = fake.list
  await button(page, '다시 시도').click()
  await expect(it.title).toBeFocused()
  await expect(it.rows).toHaveCount(4)

  fake.answers.list = unavailable
  await it.reload.click()
  await expect(it.list.getByRole('alert')).toContainText('새로 읽지 못했어요')
  await expect(it.rows).toHaveCount(4)
  await look(page, WIDTHS)
})

test('AW-42 detail: 줄을 누르면 PC는 옆에, 휴대폰은 새 화면에 본문이 줄바꿈까지 보이고, 뒤로 가면 보던 목록이다', async ({ page, server }) => {
  serveNotices(server)
  await openList(page, server)
  const it = parts(page)
  await it.row('센터 이용 안내').click()
  await expect(page).toHaveURL(`${LIST}/n1`)
  await expect(it.name).toBeFocused()
  await expect(it.detail).toHaveText(`센터 이용 안내고정2026-12-01 10:00 게시수정${NOTICES[0]!.body}삭제하면 되돌릴 수 없어요.삭제`)
  await expect(it.row('센터 이용 안내')).toHaveAttribute('aria-current', 'true')
  const body = it.detail.getByText('수업 시작 10분 전까지')
  expect(await body.evaluate((element: HTMLElement) => element.innerText)).toBe(NOTICES[0]!.body)
  await expect(it.edit).toHaveAttribute('href', `${LIST}/n1/edit`)
  await expect(it.remove).toHaveAccessibleDescription('삭제하면 되돌릴 수 없어요.')
  await look(page, WIDTHS)
  await page.setViewportSize(PHONE)
  await expect(it.list).toBeHidden()
  await page.getByRole('banner').getByRole('link', { name: '공지 목록으로' }).click()
  await expect(page).toHaveURL(LIST)
  await expect(it.title).toBeFocused()
  await expect(it.rows).toHaveCount(4)
})

test('AW-42 detail-long: 긴 제목, 아주 긴 낱말, 긴 본문이 넘치지 않는다', async ({ page, server }) => {
  const word = 'https://example.invalid/'.padEnd(100, 'a')
  serveNotices(server, [LONG, notice('w1', word, '2027-01-04T00:00:00.000000Z', `${'가'.repeat(4900)}\n${word.slice(0, 99)}`, true)])
  await openAsHead(page, server, { path: `${LIST}/n4` })
  await expect(parts(page).name).toHaveText(LONG.title)
  await look(page, WIDTHS)
  await move(page, `${LIST}/w1`)
  await expect(parts(page).name).toHaveText(word)
  await look(page, WIDTHS)
  await move(page, LIST)
  await expect(parts(page).rows).toHaveCount(2)
  await look(page, WIDTHS)
})

test('본문과 제목의 <script>, 태그, 링크는 글자로만 보이고 실행되지 않는다', async ({ page, server }) => {
  const title = '<img src=x onerror="document.title=1"> 안내'
  const body = '  앞 공백\n<script>window.hacked = true</script>\n<a href="https://example.invalid">누르기</a>\nhttps://example.invalid 👨‍👩‍👧\n\n끝  '
  serveNotices(server, [notice('s1', title, '2027-01-04T00:00:00.000000Z', body)])
  await openAsHead(page, server, { path: `${LIST}/s1` })
  const it = parts(page)
  await expect(it.name).toHaveText(title)
  // 앞뒤 공백과 빈 줄까지 저장한 그대로다.
  const shown = it.detail.getByText('window.hacked')
  expect(await shown.evaluate((element) => [element.textContent, getComputedStyle(element).whiteSpace])).toEqual([body, 'pre-wrap'])
  expect(await shown.evaluate((element) => element.childElementCount)).toBe(0)
  await expect(it.detail.locator('img, script')).toHaveCount(0)
  await expect(it.detail.getByRole('link')).toHaveText(['수정'])
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
  await look(page, WIDTHS)
})

test('AW-42 detail-loading, detail-error: 읽는 중과 읽지 못한 것을 보이고 다시 시도한다', async ({ page, server }) => {
  serveNotices(server)
  server.next('n2', unavailable)
  const held = server.hold('n2')
  await openAsHead(page, server, { path: `${LIST}/n2` })
  await held.arrived
  const it = parts(page)
  await expect(it.detail).toContainText('공지를 불러오고 있어요')
  await expect(it.rows).toHaveCount(4)
  await look(page, WIDTHS)
  held.release()
  await expect(it.detail.getByRole('alert')).toHaveText('공지를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await button(page, '다시 시도').click()
  await expect(it.name).toBeFocused()
  await expect(it.name).toHaveText('설 연휴 휴무 안내')
  // 앞서 읽은 것이 있으면 다시 읽지 못해도 지우지 않는다.
  await it.row('센터 이용 안내').click()
  await expect(it.name).toHaveText('센터 이용 안내')
  server.next('n2', unavailable)
  await it.row('설 연휴 휴무 안내').click()
  await expect(it.detail.getByRole('alert')).toContainText('새로 읽지 못했어요')
  await expect(it.name).toHaveText('설 연휴 휴무 안내')
})

test('AW-42 detail-missing: 403이면 권한을 한 번 다시 확인하고, 그대로면 이 공지를 볼 수 없다고 알린다', async ({ page, server }) => {
  serveNotices(server)
  server.always('n9', accessDenied)
  await openAsHead(page, server, { path: `${LIST}/n9` })
  const it = parts(page)
  await expect(it.detail).toContainText('이 공지를 볼 수 없어요공지 목록에서 다시 확인해 주세요.공지 목록으로')
  await expect(page).toHaveURL(`${LIST}/n9`)
  await expect(it.gone).toHaveCount(0)
  expect(reads(server.calls(), 'me')).toBe(2)
  await look(page, WIDTHS)
  await page.setViewportSize(PHONE)
  await it.detail.getByRole('link', { name: '공지 목록으로' }).click()
  await expect(it.rows).toHaveCount(4)
})

for (const size of [PC, PHONE]) {
  test(`AW-40 list-open-gone, list-gone ${size.width}px: 지운 공지를 열면 목록으로 와서 알리고 새로 읽는다`, async ({ page, server }) => {
    const fake = serveNotices(server)
    await page.setViewportSize(size)
    await openList(page, server)
    fake.remove('n3')
    const it = parts(page)
    const before = fake.lists()
    await it.row('토요일 오전').click()
    await expect(it.gone).toHaveText(GONE)
    await expect(page).toHaveURL(LIST)
    await expect(it.rows).toHaveCount(3)
    expect(fake.lists()).toBe(before + 1)
    // 권한을 잃은 것이 아니므로 다시 확인하지 않는다.
    expect(reads(server.calls(), 'me')).toBe(1)
    await look(page, WIDTHS)
    await page.setViewportSize(size)
    // 다른 공지를 열면 안내를 거두고, 돌아와도 나오지 않는다.
    await it.row('센터 이용 안내').click()
    await expect(it.name).toHaveText('센터 이용 안내')
    await expect(page.getByText('이미 삭제된 공지예요.')).toHaveCount(0)
    await move(page, LIST)
    await expect(it.rows).toHaveCount(3)
    await expect(page.getByText('이미 삭제된 공지예요.')).toHaveCount(0)
    // 지운 공지의 주소로 뒤로 가지 않는다.
    await page.goBack()
    await expect(it.name).toHaveText('센터 이용 안내')
  })
}

test('지운 공지의 주소로 바로 열어도 목록에서 알리고, 목록을 읽지 못하면 새로 불러왔다고 하지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.remove('n3')
  fake.answers.list = unavailable
  await openAsHead(page, server, { path: `${LIST}/n3` })
  const it = parts(page)
  await expect(it.gone).toHaveText('이미 삭제된 공지예요.')
  await expect(it.list).toContainText('공지를 불러오지 못했어요')
  await expect(page).toHaveURL(LIST)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  fake.answers.list = fake.list
  await button(page, '다시 시도').click()
  await expect(it.gone).toHaveText(GONE)
  await it.reload.click()
  await expect(it.gone).toHaveCount(0)
})

test('AW-40 list-suspended, AW-42 detail-suspended: 정지 센터의 직원은 읽기만 하고 공지 작성이 막힌다', async ({ page, server }) => {
  serveNotices(server)
  await openAsHead(page, server, { path: LIST, suspended: true })
  const it = parts(page)
  await expect(it.rows).toHaveCount(4)
  for (const size of [PC, PHONE]) {
    await page.setViewportSize(size)
    await expect(it.write).toHaveCount(0)
    await expect(it.blockedWrite).toHaveAttribute('aria-disabled', 'true')
    await expect(it.blockedWrite).toHaveAccessibleDescription(SUSPENDED)
    await it.blockedWrite.click({ force: true })
    await expect(page).toHaveURL(LIST)
  }
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await it.row('설 연휴').click()
  await expect(it.name).toHaveText('설 연휴 휴무 안내')
  await expect(it.edit).toHaveCount(0)
  for (const name of ['수정', '삭제']) {
    const blocked = it.detail.getByRole('button', { name })
    await expect(blocked).toHaveAttribute('aria-disabled', 'true')
    await expect(blocked).toHaveAccessibleDescription(SUSPENDED)
    await blocked.click({ force: true })
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(`${LIST}/n2`)
  await look(page, WIDTHS)
  // 앱 관리자는 정지 센터에서도 게시하고 고치고 지울 수 있다.
  await openAsAppAdminInCenter(page, server, { path: LIST, suspended: true })
  await expect(it.write).toHaveAttribute('href', WRITE)
  await page.setViewportSize(PC)
  await it.row('설 연휴').click()
  await expect(it.edit).toBeVisible()
  await expect(it.remove).not.toHaveAttribute('aria-disabled', 'true')
})

test('AW-40 list-coach, AW-42 detail-coach: 공지 관리가 없는 코치에게는 공지 작성이 없다', async ({ page, server }) => {
  serveNotices(server, [])
  await openAsCoach(page, server, ['schedule_read', 'notice_read'], { path: LIST })
  await expect(parts(page).list).toContainText('게시한 공지가 없어요')
  await expect(page.getByText('공지 작성')).toHaveCount(0)
  serveNotices(server)
  await parts(page).reload.click()
  await expect(parts(page).rows).toHaveCount(4)
  await expect(page.getByText('공지 작성')).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await parts(page).row('센터 이용 안내').click()
  await expect(parts(page).name).toHaveText('센터 이용 안내')
  await expect(parts(page).detail.getByText(/^(수정|삭제|삭제하면 되돌릴 수 없어요\.)$/)).toHaveCount(0)
  await look(page, WIDTHS)
})
