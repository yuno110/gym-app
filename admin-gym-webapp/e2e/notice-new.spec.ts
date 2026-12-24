import type { Page } from '@playwright/test'
import type { AdminCentersSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed, type FakeAuth } from './fake/auth'
import { enterFromList, openSwitch, staffCenter } from './fake/centers'
import { holdClock, passUntil } from './fake/commands'
import { checkBeforeAddress, leaveTo, logOut, move, STILL_CHECKING } from './fake/frame'
import { button, loginId, password, PASSWORD } from './fake/login'
import { ASK, askNotice, confirm, FILLED, fillNotice, form, LIST, parts, run, serveNotices, WRITE } from './fake/notices'
import { drawn, handStops, pressSettles } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { expect, expectReasonStays, look, scrollTo, SIZES, test } from './fake/test'

test.use({ workScreens: true })

const WIDTHS = [360, 768, 1440]
const PC = { width: 1440, height: 900 }
const TOAST = '공지를 게시했어요. 등록된 회원에게 알림이 갔어요.'
const DENIED = '공지를 게시하지 않았어요. 내용을 확인하고 다시 게시해 주세요.'
const LOST = '올라갔는지 확인하지 못했어요. 목록에서 확인해 주세요.'
const LOST_TEXT = `${LOST}“${FILLED.title}” 공지가 목록에 없으면 쓰던 내용으로 다시 게시할 수 있어요.목록에 있어요쓰던 내용 열기`
const AGAIN = '쓰던 내용을 다시 채웠어요앞서 올라갔는지 확인하지 못한 공지예요. 목록에 없을 때만 다시 게시해 주세요.비우고 새로 쓰기'
const SUSPENDED = '센터 정지 중에는 조회만 할 수 있어요'
const REQUEST_ID = expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
const BODY = { ...FILLED, isPinned: false, requestId: REQUEST_ID }
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const accessDenied = reject(403, 'ACCESS_DENIED')
const stateChanged = reject(409, 'STATE_CHANGED')

const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const leave = (page: Page) => button(page, '나가기').click()
/** 결과를 묻는 호출(X8)을 한 번도 하지 않았다. */
const expectNeverAsked = (server: FakeAuth) => expect(server.calls()).not.toContain('commandResult')

async function expectEmpty(page: Page) {
  await expect(form(page).title).toHaveValue('')
  await expect(form(page).body).toHaveValue('')
  await expect(form(page).pin('고정 안 함')).toBeChecked()
  await expect(form(page).again).toHaveCount(0)
}
async function expectFilled(page: Page) {
  await expect(form(page).title).toHaveValue(FILLED.title)
  await expect(form(page).body).toHaveValue(FILLED.body)
}

/**
 * 본문 칸은 높다. 아래에서 Shift+Tab으로 돌아오면 브라우저는 칸 전체가 아니라 글자를 넣는 자리를 보이게 한다.
 * 그래서 칸 전체를 보는 expectTabUncovered 대신, 내려갈 때는 칸 전체가, 돌아올 때는 글의 끝이 붙은 줄과 상단 바 사이에 있는지 본다.
 */
async function expectTabReachesBody(page: Page) {
  const box = () =>
    form(page).body.evaluate((body) => {
      const { top, bottom } = body.getBoundingClientRect()
      const bar = document.querySelector('[data-form-bar]')!.getBoundingClientRect().top
      const header = document.querySelector('header')!.getBoundingClientRect().bottom
      return { top: top >= header, end: bottom - 40 >= header && bottom <= bar }
    })
  await scrollTo(page, 0)
  await form(page).title.focus()
  await page.keyboard.press('Tab')
  await expect(form(page).body).toBeFocused()
  expect(await box()).toEqual({ top: true, end: true })
  for (let press = 0; press < 4; press += 1) await page.keyboard.press('Tab')
  await expect(form(page).submit).toBeFocused()
  for (let press = 0; press < 4; press += 1) await page.keyboard.press('Shift+Tab')
  await expect(form(page).body).toBeFocused()
  expect(await box()).toMatchObject({ end: true })
}

/** 게시의 응답을 받지 못해 목록으로 온 때까지. 게시는 되지 않았다. */
async function loseNotice(page: Page, server: FakeAuth, open: () => Promise<void> = () => openAsHead(page, server, { path: WRITE })) {
  const fake = serveNotices(server)
  fake.answers.make = disconnect
  await open()
  await askNotice(page)
  await run(page).click()
  await expect(parts(page).lost).toBeVisible()
  await expect(page).toHaveURL(LIST)
  await expect(parts(page).rows).toHaveCount(4)
  fake.answers.make = fake.make
  return fake
}

test('AW-41 write: 목록의 버튼으로 들어오고, 빈 칸과 알림 안내, 미리 보기가 보인다', async ({ page, server }) => {
  serveNotices(server)
  await openAsHead(page, server, { path: LIST })
  await parts(page).write.click()
  await expect(page).toHaveURL(WRITE)
  const it = form(page)
  await expect(it.heading).toBeFocused()
  await expectEmpty(page)
  await expect(page.getByRole('main')).toContainText(
    '게시하면 등록된 회원 모두에게 알림이 한 번 가요게시한 뒤에도 고치거나 지울 수 있어요. 고쳐도 알림은 다시 가지 않아요.',
  )
  await expect(it.preview).toContainText('제목이 여기에 보여요')
  await expect(it.preview).toContainText('본문이 여기에 보여요')
  await look(page, WIDTHS)
  // 적은 것이 없으면 묻지 않고 나간다.
  await page.setViewportSize(PC)
  await it.cancelLink.click()
  await expect(page).toHaveURL(LIST)
})

test('AW-41 write-filled, write-ask, write-done: 미리 보고 확인한 뒤 한 번 보내면 새 공지의 상세가 열린다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: LIST })
  await expect(parts(page).rows).toHaveCount(4)
  await parts(page).write.click()
  await fillNotice(page)
  const it = form(page)
  await it.pin('고정').check()
  await expect(it.preview.getByText(FILLED.title)).toHaveCount(2)
  await expect(it.preview.getByText('고정', { exact: true })).toHaveCount(2)
  const shown = it.preview.getByText('1월 25일')
  expect(await shown.evaluate((element: HTMLElement) => element.innerText)).toBe(FILLED.body)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await it.submit.click()
  await expect(confirm(page)).toContainText(`제목${FILLED.title}고정고정본문`)
  await expect(confirm(page)).toContainText('…')
  await expect(confirm(page).getByRole('listitem')).toHaveText([
    '등록된 회원 모두에게 공지사항 등록 알림이 가요. 연결이 끊긴 회원에게는 가지 않아요.',
    '알림은 게시할 때 한 번만 가요. 나중에 고쳐도 다시 가지 않아요.',
    '회원 앱 공지사항 탭의 맨 위에 바로 보여요.',
  ])
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await drawn(confirm(page))
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(page).toHaveURL(`${LIST}/made-4`)
  await expect(parts(page).name).toHaveText(FILLED.title)
  await expect(parts(page).name).toBeFocused()
  await expect(parts(page).rows).toHaveCount(5)
  await expect(parts(page).lost).toHaveCount(0)
  expect(fake.sent()).toEqual([{ ...BODY, isPinned: true }])
  expectNeverAsked(server)
  // 뒤로 가도 게시한 입력으로 돌아오지 않는다.
  await page.goBack()
  await expect(page).toHaveURL(LIST)
})

test('휴대폰에서는 미리 보기를 눌러서 편다', async ({ page, server }) => {
  serveNotices(server)
  await page.setViewportSize({ width: 360, height: 760 })
  await openAsHead(page, server, { path: WRITE })
  await fillNotice(page)
  const it = form(page)
  await expect(it.preview.getByText(FILLED.title)).toHaveCount(2)
  await expect(it.preview.getByText(FILLED.title).first()).toBeHidden()
  await button(page, '미리 보기 펼치기').click()
  await expect(it.preview.getByText(FILLED.title).first()).toBeVisible()
  await expect(button(page, '미리 보기 접기')).toHaveAttribute('aria-expanded', 'true')
  await look(page, [360])
  await button(page, '미리 보기 접기').click()
  await expect(it.preview.getByText(FILLED.title).first()).toBeHidden()
})

test('적은 그대로 보낸다: 앞뒤 공백과 빈 줄을 다듬지 않고, 태그는 미리 보기와 확인창에서도 글자다', async ({ page, server }) => {
  const fake = serveNotices(server)
  const odd = { title: ' <b>굵게</b> 😀 ', body: '\n<script>window.hacked = true</script>\n\n끝 ' }
  await openAsHead(page, server, { path: WRITE })
  await fillNotice(page, odd)
  await expect(form(page).preview.locator('b, script')).toHaveCount(0)
  await expect(form(page).preview).toContainText('<script>window.hacked = true</script>')
  await form(page).submit.click()
  await expect(confirm(page)).toContainText('<b>굵게</b> 😀')
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.sent()).toEqual([{ ...odd, isPinned: false, requestId: REQUEST_ID }])
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
})

test('AW-41 write-invalid: 비었거나 길면 요약과 칸에 알리고 확인창을 열지 않는다. 100자와 5,000자까지는 된다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: WRITE })
  const it = form(page)
  await fillNotice(page, { title: '  ', body: '\n ' })
  await it.submit.click()
  await expect(it.form.getByRole('alert').first()).toContainText('제목을 입력해 주세요.')
  await expect(it.title).toHaveAccessibleDescription(/제목을 입력해 주세요\./)
  await expect(it.body).toHaveAccessibleDescription(/본문을 입력해 주세요\./)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  // 이모지는 하나로 센다. 서버도 코드 포인트로 센다.
  await fillNotice(page, { title: '😀'.repeat(101), body: `${'가'.repeat(4999)}😀나` })
  await it.submit.click()
  await expect(it.title).toHaveAccessibleDescription(/제목은 100자까지/)
  await expect(it.body).toHaveAccessibleDescription(/본문은 5,000자까지/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await askNotice(page, { title: '😀'.repeat(100), body: `${'가'.repeat(4999)}😀` })
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.sent()).toHaveLength(1)
})

test('AW-41 write-leave: 적던 것이 있으면 나갈지 묻고, 나가면 남지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: LIST })
  await parts(page).write.click()
  await fillNotice(page)
  await form(page).cancelLink.click()
  await expect(page.getByRole('dialog', { name: '입력한 내용이 사라져요' })).toBeVisible()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await button(page, '계속 입력하기').click()
  await expectFilled(page)
  await page.goBack()
  await leaveTo(page, parts(page).title)
  await expect(parts(page).lost).toHaveCount(0)
  await parts(page).write.click()
  await expectEmpty(page)
  expect(fake.sent()).toEqual([])
})

test('AW-41 write-error: 503이면 같은 요청을 두 번 더 보내 보고, 다시 시도를 누르면 이어서 게시한다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = unavailable
  await openAsHead(page, server, { path: WRITE })
  await askNotice(page)
  await holdClock(page)
  await run(page).click()
  await passUntil(page, fake.sent, 3)
  await expect(confirm(page).getByRole('alert')).toHaveText('잠시 문제가 생겼어요게시하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await page.clock.resume()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  fake.answers.make = fake.make
  await run(page, '다시 시도').click()
  await expect(toast(page, TOAST)).toBeVisible()
  const ids = fake.sent().map(({ requestId }) => requestId)
  expect(ids).toHaveLength(4)
  expect(new Set(ids).size).toBe(1)
  expectNeverAsked(server)
})

for (const [name, answer] of [
  ['응답이 끊기면', disconnect],
  ['500이면', reject(500, 'INTERNAL_ERROR')],
] as const) {
  test(`AW-41 write-lost, AW-40 list-unknown-out: ${name} 다시 보내지도 묻지도 않고 목록을 새로 읽어 확인하게 한다`, async ({ page, server }) => {
    const fake = serveNotices(server)
    fake.answers.make = answer
    await openAsHead(page, server, { path: LIST })
    await expect(parts(page).rows).toHaveCount(4)
    const lists = fake.lists()
    await parts(page).write.click()
    await askNotice(page)
    await run(page).click()
    await expect(page).toHaveURL(LIST)
    await expect(parts(page).lost).toHaveText(LOST_TEXT)
    await expect(parts(page).title).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect.poll(fake.lists).toBe(lists + 1)
    expect(fake.sent()).toHaveLength(1)
    expectNeverAsked(server)
    await look(page, WIDTHS)
  })
}

test('AW-40 list-unknown-in: 게시됐지만 응답만 끊겼으면 목록에서 보고 목록에 있어요로 끝낸다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = fake.makeAndCut
  await openAsHead(page, server, { path: WRITE })
  await askNotice(page)
  await run(page).click()
  await expect(parts(page).lost).toBeVisible()
  await expect(parts(page).rows).toHaveCount(5)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await button(page, '목록에 있어요').click()
  await expect(parts(page).lost).toHaveCount(0)
  await expect(parts(page).title).toBeFocused()
  await parts(page).write.click()
  await expectEmpty(page)
  expect(fake.sent()).toHaveLength(1)
})

test('AW-40 list-unknown-error: 목록도 읽지 못하면 두 안내를 함께 보이고, 다른 화면에 갔다 와도 남는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = disconnect
  fake.answers.list = unavailable
  await openAsHead(page, server, { path: WRITE })
  await askNotice(page)
  await run(page).click()
  await expect(parts(page).lost).toHaveText(LOST_TEXT)
  await expect(parts(page).list).toContainText('공지를 불러오지 못했어요')
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  fake.answers.list = fake.list
  await button(page, '다시 시도').click()
  await expect(parts(page).rows).toHaveCount(4)
  await parts(page).row('센터 이용 안내').click()
  await expect(parts(page).name).toHaveText('센터 이용 안내')
  await expect(parts(page).lost).toBeVisible()
  await move(page, '/centers/c1/dashboard')
  await expect(page.getByRole('heading', { name: '대시보드' })).toBeVisible()
  await move(page, LIST)
  await expect(parts(page).lost).toHaveText(LOST_TEXT)
})

test('AW-41 write-again: 쓰던 내용을 열어 새 요청으로 다시 게시한다', async ({ page, server }) => {
  const fake = await loseNotice(page, server)
  await page.getByRole('link', { name: '쓰던 내용 열기' }).click()
  await expect(form(page).again).toHaveText(AGAIN)
  await expectFilled(page)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await pressSettles(page)
  await form(page).submit.click()
  await drawn(confirm(page))
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  const [first, second] = fake.sent()
  expect([first, second]).toEqual([BODY, BODY])
  expect(second!.requestId).not.toBe(first!.requestId)
  await move(page, LIST)
  await expect(parts(page).rows).toHaveCount(5)
  await expect(parts(page).lost).toHaveCount(0)
})

test('다시 연 글을 게시하지 않고 나가면 한 번 묻고 버리며, 목록의 안내도 끝난다', async ({ page, server }) => {
  await loseNotice(page, server)
  await page.getByRole('link', { name: '쓰던 내용 열기' }).click()
  await expectFilled(page)
  // 고치지 않았어도 묻는다. 목록을 확인하러 가는 것도 같다.
  await form(page).cancelLink.click()
  await leaveTo(page, parts(page).title, '입력한 내용이 사라져요')
  await expect(parts(page).rows).toHaveCount(4)
  await expect(parts(page).lost).toHaveCount(0)
  await parts(page).write.click()
  await expectEmpty(page)
})

test('메뉴로 공지 작성에 들어가도 채워지고, 비우고 새로 쓰기를 누르면 빈 화면에서 시작한다', async ({ page, server }) => {
  const fake = await loseNotice(page, server)
  await move(page, '/centers/c1/classes')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await move(page, WRITE)
  await expect(form(page).again).toHaveText(AGAIN)
  await expectFilled(page)
  await button(page, '비우고 새로 쓰기').click()
  await expectEmpty(page)
  await expect(form(page).heading).toBeFocused()
  // 비웠으므로 묻지 않고 나가고, 목록의 안내도 없다.
  await form(page).cancelLink.click()
  await expect(parts(page).rows).toHaveCount(4)
  await expect(parts(page).lost).toHaveCount(0)
  // 결과를 모르는 공지가 있어도 다음 공지를 막지 않는다.
  await parts(page).write.click()
  await askNotice(page, { title: '다른 공지', body: '본문' })
  await run(page).click()
  await expect(parts(page).name).toHaveText('다른 공지')
  expect(fake.sent()).toHaveLength(2)
})

test('처리 중에 나가도 결과를 모르면 목록 위에 알리고 쓰던 글을 둔다. 끝나면 두지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: LIST })
  for (const [answer, lost] of [[disconnect, 1], [fake.make, 0]] as const) {
    await expect(parts(page).rows).toHaveCount(4)
    fake.answers.make = answer
    await parts(page).write.click()
    if (lost === 0) await button(page, '비우고 새로 쓰기').click()
    await askNotice(page)
    const held = server.hold('announcements')
    await run(page).click()
    await held.arrived
    await page.goBack()
    await leaveTo(page, parts(page).title, '처리 중인 일이 있어요')
    await expect(parts(page).lost).toHaveCount(0)
    held.release()
    if (lost) await expect(parts(page).lost).toHaveText(LOST_TEXT)
    else await expect(parts(page).rows).toHaveCount(5)
    await expect(parts(page).lost).toHaveCount(lost)
  }
  expect(fake.sent()).toHaveLength(2)
})

const PREVIOUS = { title: '앞의 공지', body: '앞의 본문' }
const NEXT = { title: '새로 적던 공지', body: '새로 적던 본문' }
/** 공지 작성의 위쪽에서, 채우지 않은 앞의 글을 알리는 안내 */
const unsure = (page: Page) => page.getByRole('main').getByRole('alert').filter({ hasText: '올라갔는지 확인하지 못했어요' })
const lostText = (title: string, buttons: string) => `${LOST}“${title}” 공지가 목록에 없으면 쓰던 내용으로 다시 게시할 수 있어요.${buttons}`
/** 공지 작성에서는 "쓰던 내용"이 지금 칸의 글로 읽히지 않게 다르게 말한다. */
const unsureText = (title: string) => `${LOST}“${title}” 공지가 목록에 없으면 그 목록에서 다시 열어 게시할 수 있어요.공지 목록으로`

/** 앞의 공지를 게시하고 처리 중에 나와 목록에 있다. 돌려받은 것을 풀면 응답이 끊긴다. */
async function leaveWhileSending(page: Page, server: FakeAuth) {
  const fake = serveNotices(server)
  fake.answers.make = fake.makeAndCut
  await openAsHead(page, server, { path: LIST })
  await parts(page).write.click()
  await askNotice(page, PREVIOUS)
  const held = server.hold('announcements')
  await run(page).click()
  await held.arrived
  await page.goBack()
  await leaveTo(page, parts(page).title, '처리 중인 일이 있어요')
  return { fake, held }
}

for (const times of [1, 3]) {
  test(`처리 중에 나갔다가 공지 작성을 ${times}번째로 다시 연 화면에서 결과를 모르게 되면, 적던 글을 두고 알리며 확인창에서도 알린다`, async ({
    page,
    server,
  }) => {
    const { fake, held } = await leaveWhileSending(page, server)
    for (let time = 1; time <= times; time += 1) {
      await parts(page).write.click()
      await expectEmpty(page)
      await expect(form(page).submit).toHaveText('게시하는 중')
      if (time < times) await form(page).cancelLink.click()
    }
    await fillNotice(page, NEXT)
    await expect(unsure(page)).toHaveCount(0)
    held.release()
    await expect(unsure(page)).toHaveText(unsureText(PREVIOUS.title))
    await expect(form(page).submit).toHaveText('게시')
    // 위쪽 안내가 보이지 않게 내려온 화면에서도 버튼 곁에서 까닭이 보인다.
    await expect(form(page).submit).toHaveAccessibleDescription(LOST)
    await page.setViewportSize({ width: 360, height: 760 })
    await scrollTo(page, 9_999)
    await expect(unsure(page)).not.toBeInViewport()
    await expect(form(page).form.getByText(LOST)).toBeInViewport({ ratio: 1 })
    await expect(form(page).title).toHaveValue(NEXT.title)
    await expect(form(page).body).toHaveValue(NEXT.body)
    // 막힌 것이 아니므로 600px부터는 실행 줄이 화면에 붙지 않는다.
    for (const size of [{ width: 768, height: 600 }, { width: 1440, height: 500 }]) {
      await page.setViewportSize(size)
      await scrollTo(page, 0)
      await expect(form(page).submit).not.toBeInViewport()
    }
    await look(page, WIDTHS)
    await page.setViewportSize(PC)
    // 다음 공지를 막지는 않지만(U92) 확인하지 못한 것을 한 번 더 알린다.
    await form(page).submit.click()
    await drawn(confirm(page))
    const head = `“${PREVIOUS.title}” 공지가 올라갔는지 확인하지 못했어요`
    await expect(confirm(page)).toContainText(head)
    await expect(run(page)).toHaveAccessibleDescription(head)
    await look(page, WIDTHS)
    await page.setViewportSize(PC)
    await run(page, '닫기').click()
    expect(fake.sent()).toHaveLength(1)
    // 목록에도 같은 안내가 있고, 열면 앞의 글이 채워진다.
    await unsure(page).getByRole('link', { name: '공지 목록으로' }).click()
    await leaveTo(page, parts(page).title, '입력한 내용이 사라져요')
    await expect(parts(page).lost).toHaveText(lostText(PREVIOUS.title, '목록에 있어요쓰던 내용 열기'))
    await expect(parts(page).rows).toHaveCount(5)
    await page.getByRole('link', { name: '쓰던 내용 열기' }).click()
    await expect(form(page).again).toHaveText(AGAIN)
    await expect(form(page).title).toHaveValue(PREVIOUS.title)
    await expect(unsure(page)).toHaveCount(0)
    expectNeverAsked(server)
  })
}

test('확인하지 못한 공지가 있는데 다음 공지도 결과를 모르게 되면, 뒤의 것을 끝낸 뒤 앞의 것을 알린다', async ({ page, server }) => {
  const { fake, held } = await leaveWhileSending(page, server)
  await parts(page).write.click()
  await expectEmpty(page)
  held.release()
  await expect(unsure(page)).toBeVisible()
  await askNotice(page, NEXT)
  await run(page).click()
  await expect(page).toHaveURL(LIST)
  const buttons = '목록에 있어요쓰던 내용 열기'
  await expect(parts(page).lost).toHaveText(lostText(NEXT.title, buttons))
  // 두 번 눌러도 그 자리에 드러난 앞의 공지까지 끝내지 않는다. 화면이 나온 지 오래여도 새로 드러난 때부터 센다.
  await pressSettles(page)
  await button(page, '목록에 있어요').dblclick()
  await expect(parts(page).lost).toHaveText(lostText(PREVIOUS.title, buttons))
  await page.waitForTimeout(300)
  await expect(parts(page).lost).toHaveText(lostText(PREVIOUS.title, buttons))
  await handStops(page)
  await button(page, '목록에 있어요').click()
  await expect(parts(page).lost).toHaveCount(0)
  expect(fake.sent()).toHaveLength(2)
  expectNeverAsked(server)
})

test('앞의 글이 채워진 화면에서 뒤의 공지도 결과를 모르게 되면, 제목으로 갈라 둘 다 알리고 확인창에서도 알린다', async ({ page, server }) => {
  const { fake, held } = await leaveWhileSending(page, server)
  await parts(page).write.click()
  await expectEmpty(page)
  held.release()
  await expect(unsure(page)).toHaveText(unsureText(PREVIOUS.title))
  const long = { title: '새로 적던 공지의 긴 제목이에요. '.repeat(5).trim(), body: NEXT.body }
  await askNotice(page, long)
  const next = server.hold('announcements')
  await run(page).click()
  await next.arrived
  await page.goBack()
  await leaveTo(page, parts(page).title, '처리 중인 일이 있어요')
  await parts(page).write.click()
  await expect(form(page).again).toHaveText(AGAIN)
  await expect(form(page).title).toHaveValue(PREVIOUS.title)
  await expect(form(page).submit).toHaveText('게시하는 중')
  await expect(unsure(page)).toHaveCount(0)
  next.release()
  await expect(unsure(page)).toHaveText(unsureText(long.title))
  await expect(form(page).again).toHaveText(AGAIN.replace('채웠어요', `채웠어요“${PREVIOUS.title}” 공지예요.`))
  await expect(form(page).title).toHaveValue(PREVIOUS.title)
  // 버튼 곁의 글도 어느 공지인지 말한다. 긴 제목은 줄인다.
  await expect(form(page).submit).toHaveAccessibleDescription(
    `“${[...long.title].slice(0, 30).join('')}…” 공지가 올라갔는지 확인하지 못했어요`,
  )
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await form(page).submit.click()
  await drawn(confirm(page))
  await expect(run(page)).toHaveAccessibleDescription(`“${long.title}” 공지가 올라갔는지 확인하지 못했어요`)
  await run(page, '닫기').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // 채운 글을 비워도 뒤의 공지의 안내는 남는다.
  await button(page, '비우고 새로 쓰기').click()
  await expectEmpty(page)
  await expect(unsure(page)).toHaveText(unsureText(long.title))
  expect(fake.sent()).toHaveLength(2)
  expectNeverAsked(server)
})

test('다음 공지가 끝나거나 권한으로 거절돼 돌아와도 앞의 공지의 안내는 남는다', async ({ page, server }) => {
  const { fake, held } = await leaveWhileSending(page, server)
  await parts(page).write.click()
  await expectEmpty(page)
  held.release()
  await expect(unsure(page)).toBeVisible()
  fake.answers.make = accessDenied
  await askNotice(page, NEXT)
  await run(page).click()
  await expect(toast(page, DENIED)).toBeVisible()
  await expect(form(page).title).toHaveValue(NEXT.title)
  await expect(unsure(page)).toHaveText(unsureText(PREVIOUS.title))
  fake.answers.make = fake.make
  await pressSettles(page)
  await form(page).submit.click()
  await drawn(confirm(page))
  await run(page).click()
  await expect(parts(page).name).toHaveText(NEXT.title)
  await expect(parts(page).lost).toHaveText(lostText(PREVIOUS.title, '목록에 있어요쓰던 내용 열기'))
})

for (const [where, path, name] of [
  ['공지 상세', `${LIST}/n1`, '센터 이용 안내'],
  ['다른 메뉴', '/centers/c1/dashboard', '대시보드'],
] as const) {
  test(`${where}에 있을 때 결과를 모르게 돼도 공지 작성을 열면 채워진다`, async ({ page, server }) => {
    const { held } = await leaveWhileSending(page, server)
    await move(page, path)
    await expect(page.getByRole('heading', { name })).toBeVisible()
    held.release()
    await expect.poll(() => page.evaluate(async (store) => {
      const { useCommands } = (await import(store)) as typeof import('../src/command/command-store')
      return useCommands.getState().entries.length
    }, '/src/command/command-store.ts')).toBe(0)
    await move(page, WRITE)
    await expect(form(page).again).toHaveText(AGAIN)
    await expect(form(page).title).toHaveValue(PREVIOUS.title)
  })
}

test('센터를 나갔다 같은 센터로 돌아온 화면에서 결과를 모르게 되면 글은 없지만 까닭을 알린다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = disconnect
  await openAsAppAdminInCenter(page, server, { path: WRITE })
  await askNotice(page)
  const held = server.hold('announcements')
  await run(page).click()
  await held.arrived
  await move(page, '/platform/centers')
  await leave(page)
  await enterFromList(page, staffCenter('c1'))
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await move(page, WRITE)
  await expect(form(page).submit).toHaveText('게시하는 중')
  held.release()
  await expect(toast(page, LOST)).toHaveText(`${LOST}${FILLED.title}`)
  await expect(form(page).submit).toHaveText('게시')
  await expectEmpty(page)
})

/** 두 버튼을 같은 자리에 둔다. 화면의 폭과 글의 길이에 따라 겹치는 경우를 어느 폭에서나 만든다. */
async function putTogether(page: Page, ...selectors: string[]) {
  await page.addStyleTag({
    content: `${selectors.join(',')} { position: fixed !important; left: 90px; top: 320px; width: 150px; height: 44px; z-index: 60 }`,
  })
  return { x: 165, y: 342 }
}
const pressAt = async (page: Page, { x, y }: { x: number; y: number }, times: number, gap = 120) => {
  for (let time = 0; time < times; time += 1) {
    if (time > 0) await page.waitForTimeout(gap)
    await page.mouse.click(x, y)
  }
}

for (const width of [360, 1440]) {
  test(`${width}px: 쓰던 내용 열기를 잇달아 눌러도 드러난 비우고 새로 쓰기가 눌리지 않고, 손을 멈추거나 키보드로 누르면 비운다`, async ({
    page,
    server,
  }) => {
    await loseNotice(page, server)
    for (const way of ['마우스', '키보드']) {
      await page.setViewportSize({ width, height: 760 })
      const spot = await putTogether(page, '[role=alert] a[href$="/notices/new"]', 'main [role=status] button')
      await pressAt(page, spot, 4)
      await expect(form(page).again).toBeVisible()
      await page.waitForTimeout(300)
      await expectFilled(page)
      if (way === '마우스') {
        await handStops(page)
        await page.mouse.click(spot.x, spot.y)
      } else {
        // 다른 키로 옮겨 가 누른 것은 쉬지 않아도 바로 받는다.
        for (let press = 0; press < 2 && !(await button(page, '비우고 새로 쓰기').evaluate((it) => it === document.activeElement)); press += 1)
          await page.keyboard.press('Tab')
        await page.keyboard.press('Enter')
      }
      await expectEmpty(page)
      if (way === '마우스') {
        await page.reload()
        await loseNotice(page, server)
      }
    }
  })
}

test('확인창의 게시를 계속 눌러도 목록에 드러난 목록에 있어요가 눌려 글이 사라지지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = disconnect
  await page.setViewportSize({ width: 360, height: 760 })
  await openAsHead(page, server, { path: WRITE })
  await askNotice(page)
  const spot = await putTogether(page, '[role=dialog] [data-bottom-bar] button:last-child', '[role=alert] button')
  await handStops(page)
  const held = server.hold('announcements')
  await page.mouse.click(spot.x, spot.y)
  await held.arrived
  held.release()
  await pressAt(page, spot, 6)
  await expect(parts(page).lost).toHaveText(LOST_TEXT)
  expect(fake.sent()).toHaveLength(1)
  await handStops(page)
  await page.mouse.click(spot.x, spot.y)
  await expect(parts(page).lost).toHaveCount(0)
})

test('새로고침하거나 로그아웃하면 쓰던 글과 안내가 사라진다', async ({ page, server }) => {
  await loseNotice(page, server)
  await page.reload()
  await expect(parts(page).rows).toHaveCount(4)
  await expect(parts(page).lost).toHaveCount(0)
  await move(page, WRITE)
  await expectEmpty(page)

  await loseNotice(page, server)
  await logOut(page)
  // 새로 열면 메모리가 저절로 비므로 같은 화면에서 다시 로그인한다.
  await loginId(page).fill('example-head')
  await password(page).fill(PASSWORD)
  await button(page, '로그인').click()
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await move(page, LIST)
  await expect(parts(page).rows).toHaveCount(4)
  await expect(parts(page).lost).toHaveCount(0)
})

test('다른 센터로 옮기면 사라지고, 새 센터에도 돌아온 센터에도 나오지 않는다', async ({ page, server }) => {
  await loseNotice(page, server, () => openAsAppAdminInCenter(page, server, { path: WRITE }))
  const [c1, c2] = [staffCenter('c1'), staffCenter('c2')]
  for (const [from, to] of [[c1, c2], [c2, c1]] as const) {
    const list = await openSwitch(page, from)
    await list.getByRole('button', { name: new RegExp(`^${to.name}`) }).click()
    await expect(page.getByRole('banner')).toContainText(to.name)
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await move(page, `/centers/${to.centerId}/notices`)
    await expect(parts(page).rows).toHaveCount(4)
    await expect(page.getByText(LOST)).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(FILLED.title)
  }
  // 작성 화면은 열릴 때 맡은 글을 비우므로 마지막에 한 번만 연다.
  await move(page, WRITE)
  await expectEmpty(page)
})

test('처리 중에 다른 센터로 옮긴 뒤 결과를 모르게 돼도 새 센터에 쓰던 글이 나오지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = disconnect
  await openAsAppAdminInCenter(page, server, { path: WRITE })
  await askNotice(page)
  const held = server.hold('announcements')
  await run(page).click()
  await held.arrived
  await move(page, '/platform/centers')
  await leave(page)
  await enterFromList(page, staffCenter('c2'))
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  held.release()
  await move(page, '/centers/c2/notices')
  await expect(parts(page).rows).toHaveCount(4)
  await expect(page.getByText(LOST)).toHaveCount(0)
  await move(page, '/centers/c2/notices/new')
  await expectEmpty(page)
})

test('거절되면 권한을 확인하고 돌아와 적던 글이 있고, 나가면 남지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = accessDenied
  const holdAddress = await checkBeforeAddress(page)
  await openAsHead(page, server, { path: WRITE })
  await askNotice(page)
  const seen = await holdAddress()
  await run(page).click()
  await expect(toast(page, DENIED)).toBeVisible()
  await expect(page).toHaveURL(WRITE)
  await expectFilled(page)
  // 게시되지 않은 것이 확실하므로 목록에서 확인하라고 하지 않는다.
  await expect(form(page).again).toHaveCount(0)
  expect(await seen()).toEqual(STILL_CHECKING)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await form(page).cancelLink.click()
  await leaveTo(page, parts(page).title)
  await expect(parts(page).lost).toHaveCount(0)
  await parts(page).write.click()
  await expectEmpty(page)
})

test('AW-41 write-denied: 공지 관리가 없어졌으면 첫 화면으로 가고 쓰던 글이 남지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = accessDenied
  await openAsCoach(page, server, ['schedule_read', 'notice_read', 'notice_manage'], { path: WRITE })
  await askNotice(page)
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('coach', ['schedule_read', 'notice_read']), version: 2 }]))
  await run(page).click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(toast(page, DENIED)).toHaveCount(0)
  await move(page, WRITE)
  await expect(page.getByRole('main')).toContainText('볼 수 없는 화면이에요')
  await expect(page.locator('body')).not.toContainText(FILLED.title)
  await look(page, WIDTHS)
})

test('값을 받지 않거나 까닭 없는 409면 글을 남기고 알린다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: WRITE })
  await fillNotice(page)
  for (const [answer, text] of [
    [reject(400, 'INVALID_INPUT'), '게시하지 못했어요제목과 본문을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.'],
    [stateChanged, '잠시 문제가 생겼어요게시하지 않았어요. 잠시 뒤 다시 시도해 주세요.'],
  ] as const) {
    fake.answers.make = answer
    await pressSettles(page)
    await form(page).submit.click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(text)
    await look(page, [360, 1440])
    await run(page, '돌아가기').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectFilled(page)
    await expect(form(page).submit).not.toHaveAttribute('aria-disabled', 'true')
  }
})

test('그사이 센터가 정지됐는지 모르면 실행 줄에도 까닭이 보이고, 정지됐으면 글을 남기고 막는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.make = stateChanged
  await openAsHead(page, server, { path: WRITE })
  await askNotice(page)
  server.always('centers', unavailable)
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
  await run(page, '돌아가기').click()
  const reason = '센터 상태를 확인하지 못했어요'
  await expect(form(page).submit).toHaveAccessibleDescription(reason)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await expectReasonStays(page, reason, form(page).submit)
  }
  await page.setViewportSize({ width: 360, height: 760 })
  await expectTabReachesBody(page)
  await look(page)
  server.always('centers', succeed<AdminCentersSuccess>([{ ...HEAD.centers[0]!, centerStatus: 'suspended', statusVersion: 2 }]))
  await button(page, '다시 확인').click()
  await expect(page.getByRole('alert')).toHaveText(
    '그사이 센터가 정지됐어요게시하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 게시해 주세요.',
  )
  await expect(form(page).submit).toHaveAccessibleDescription(SUSPENDED)
  await expectFilled(page)
  expect(fake.sent()).toHaveLength(1)
})

test('AW-41 write-suspended: 정지 센터의 직원은 쓰던 글을 볼 수만 있고 다시 게시하라고 하지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: WRITE, suspended: true })
  await expect(form(page).submit).toHaveAttribute('aria-disabled', 'true')
  await expect(form(page).submit).toHaveAccessibleDescription(SUSPENDED)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await fillNotice(page)
  await form(page).submit.click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(fake.sent()).toEqual([])
})

test('AW-40 list-unknown-suspended: 결과를 모르는 사이 정지되면 다시 게시하는 길을 보이지 않는다', async ({ page, server }) => {
  const fake = await loseNotice(page, server)
  server.always('centers', succeed<AdminCentersSuccess>([{ ...HEAD.centers[0]!, centerStatus: 'suspended', statusVersion: 2 }]))
  // 목록이 거절되면 소속을 다시 읽고, 정지를 알게 된다.
  fake.answers.list = accessDenied
  await parts(page).reload.click()
  await expect(page.getByText(SUSPENDED)).toBeVisible()
  fake.answers.list = fake.list
  await move(page, LIST)
  await expect(parts(page).lost).toHaveText(`${LOST}목록에 있어요`)
  await look(page, WIDTHS)
  await move(page, WRITE)
  await expect(form(page).again).toHaveText('쓰던 내용을 다시 채웠어요앞서 올라갔는지 확인하지 못한 공지예요.비우고 새로 쓰기')
  await expectFilled(page)
})

test('앱 관리자는 정지 센터에서도 사유 없이 같은 값으로 게시한다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsAppAdminInCenter(page, server, { path: WRITE, suspended: true })
  await askNotice(page)
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.sent()).toEqual([BODY])
})

test('공지 조회가 없으면 상세를 열지 않고 성공만 알리며, 결과를 모르면 이 화면에서 알린다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsCoach(page, server, ['schedule_read', 'notice_manage'], { path: WRITE })
  await expect(form(page).heading).toBeVisible()
  await askNotice(page, { title: '앞의 공지', body: '본문' })
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(page).toHaveURL(WRITE)
  await expectEmpty(page)
  await expect(form(page).heading).toBeFocused()

  fake.answers.make = disconnect
  await askNotice(page)
  await run(page).click()
  await expect(
    page.getByRole('status').filter({ hasText: '올라갔는지 확인하지 못했어요' }),
  ).toHaveText(
    `올라갔는지 확인하지 못했어요“${FILLED.title}” 공지예요.공지 목록을 볼 수 있는 사람에게 확인하고, 목록에 없을 때만 다시 게시해 주세요.비우고 새로 쓰기`,
  )
  // 이어 누른 것이 쓰던 글을 비우지 않게 안내 안의 버튼에 초점을 두지 않는다.
  await expect(form(page).heading).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expectFilled(page)
  await look(page, WIDTHS)
  expect(fake.lists()).toBe(0)
  expectNeverAsked(server)
})

test('공지 조회가 없는 사람이 처리 중에 나갔다 돌아온 화면에서 결과를 모르게 되면 알리고, 적던 것이 없을 때만 쓰던 글을 연다', async ({
  page,
  server,
}) => {
  const fake = serveNotices(server)
  fake.answers.make = disconnect
  await openAsCoach(page, server, ['schedule_read', 'notice_manage'], { path: WRITE })
  await askNotice(page)
  const held = server.hold('announcements')
  await run(page).click()
  await held.arrived
  await move(page, '/centers/c1/classes')
  await leaveTo(page, page.getByRole('heading', { name: '수업 일정' }), '처리 중인 일이 있어요')
  await move(page, WRITE)
  await expectEmpty(page)
  await fillNotice(page, NEXT)
  held.release()
  const text = `올라갔는지 확인하지 못했어요“${FILLED.title}” 공지예요.공지 목록을 볼 수 있는 사람에게 확인하고, 목록에 없을 때만 다시 게시해 주세요.`
  await expect(unsure(page)).toHaveText(text)
  await expect(form(page).submit).toHaveAccessibleDescription(`“${FILLED.title}” 공지가 올라갔는지 확인하지 못했어요`)
  await expect(form(page).title).toHaveValue(NEXT.title)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 360, height: 760 })
  await fillNotice(page, { title: '', body: '' })
  await expect(unsure(page)).toHaveText(`${text}쓰던 내용 열기`)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 360, height: 760 })
  const spot = await putTogether(page, 'main [role=alert] button', 'main [role=status] button')
  await pressAt(page, spot, 3)
  await expect(unsure(page)).toHaveCount(0)
  await expectFilled(page)
  await expect(button(page, '비우고 새로 쓰기')).toBeVisible()
  await handStops(page)
  await page.mouse.click(spot.x, spot.y)
  await expectEmpty(page)
  expect(fake.lists()).toBe(0)
})

for (const [width, height] of [[1440, 900], [360, 760]] as const) {
  test(`${width}px: 화면의 게시나 확인창의 게시를 잇달아 눌러도 한 번만 게시된다`, async ({ page, server }) => {
    const fake = serveNotices(server)
    await openAsHead(page, server, { path: WRITE })
    await fillNotice(page)
    await page.setViewportSize({ width, height })
    await form(page).submit.dblclick()
    await drawn(page.getByRole('dialog', { name: ASK }))
    await page.waitForTimeout(500)
    expect(fake.sent()).toEqual([])
    const box = (await run(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const press = async (times: number) => {
      for (let count = 0; count < times; count += 1) {
        await page.mouse.down()
        await page.mouse.up()
        await page.waitForTimeout(80)
      }
    }
    const held = server.hold('announcements')
    await press(6)
    await held.arrived
    expect(fake.sent()).toHaveLength(1)
    held.release()
    await press(4)
    await expect(toast(page, TOAST)).toBeVisible()
    await page.waitForTimeout(500)
    expect(fake.sent()).toHaveLength(1)
  })
}
