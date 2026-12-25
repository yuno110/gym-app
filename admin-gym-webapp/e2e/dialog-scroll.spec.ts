import type { Locator, Page } from '@playwright/test'
import { serveCancel } from './fake/cancel'
import { confirm as confirmEdit, fill as fillClass, saveButton, serveEdit } from './fake/class-edit'
import { held } from './fake/classes'
import { serveClose } from './fake/close'
import { move } from './fake/frame'
import { button } from './fake/login'
import { booking, personOf, TODAY } from './fake/members'
import { LIST, parts as noticeParts, serveNotices } from './fake/notices'
import { confirm, fillPass, form, passNew, servePasses } from './fake/passes'
import { parts, passPath, serveRevoke } from './fake/pass-detail'
import { drawn } from './fake/press'
import { openAsAppAdminInCenter, openAsHead } from './fake/session'
import { expect, look, test } from './fake/test'

// 창의 내용이 넘칠 때 키보드만으로 끝까지 읽는지 본다. 창마다 같은 틀(DialogFrame)이라 모양이 다른 것만 본다.
test.use({ workScreens: true })

/** 창 안에서 세로로 스크롤하는 자리 */
const scroller = (dialog: Locator) => dialog.locator('.overflow-y-auto')
const place = (dialog: Locator) =>
  scroller(dialog).evaluate((box) => ({ top: box.scrollTop, left: Math.max(0, Math.round(box.scrollHeight - box.clientHeight - box.scrollTop)) }))
/** 지금 초점을 받은 것. 스크롤 자리면 "내용"이다. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const own = document.activeElement!
    return own.matches('.overflow-y-auto') ? '내용' : own.matches('textarea') ? '사유' : own.matches('[role=dialog]') ? '창' : own.textContent
  })
/** Tab을 한 바퀴 돌며 초점을 받은 차례 */
async function tabRound(page: Page) {
  const seen = [await focused(page)]
  for (let count = 0; count < 8; count += 1) {
    await page.keyboard.press('Tab')
    const now = await focused(page)
    if (now === seen[0]) return seen
    seen.push(now)
  }
  throw new Error(`한 바퀴를 돌지 못했다: ${seen.join(', ')}`)
}

/** Tab으로 내용에 가서 맨 아래와 맨 위를 본다. */
async function readThrough(page: Page, dialog: Locator) {
  while ((await focused(page)) !== '내용') await page.keyboard.press('Tab')
  await expect(scroller(dialog)).toHaveAccessibleName((await dialog.getByRole('heading', { level: 2 }).textContent())!)
  await page.keyboard.press('End')
  await expect.poll(async () => (await place(dialog)).left).toBeLessThanOrEqual(1)
  await page.keyboard.press('Home')
  await expect.poll(async () => (await place(dialog)).top).toBe(0)
  await page.keyboard.press('PageDown')
  await expect.poll(async () => (await place(dialog)).top).toBeGreaterThan(0)
}

/** 오늘 수업이 많아 회수의 확인창이 길다. */
const busy = { ...personOf('m6'), bookings: Array.from({ length: 12 }, (_, at) => booking(`c${at}`, TODAY, '21:00', `저녁 매트 ${at}`)) }

test('회수의 확인창: 첫 초점은 닫기 그대로이고, 넘칠 때만 내용이 Tab의 차례에 더해진다', async ({ page, server }) => {
  serveRevoke(server, { people: [busy] })
  await page.setViewportSize({ width: 768, height: 600 })
  await openAsHead(page, server, { path: passPath('m6', 'p1') })
  const { opener, dialog } = parts(page)
  for (const how of ['누르기', 'Enter']) {
    if (how === 'Enter') await opener.press('Enter')
    else await opener.click()
    await drawn(dialog)
    await expect(scroller(dialog)).toHaveAttribute('tabindex', '0')
    expect(await focused(page), how).toBe('닫기')
    expect(await tabRound(page), how).toEqual(['닫기', '회수', '내용'])
    await readThrough(page, dialog)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
  await opener.click()
  await drawn(dialog)
  // 창이 커져 넘치지 않으면 멈출 까닭이 없다.
  await page.setViewportSize({ width: 768, height: 1200 })
  await expect(scroller(dialog)).not.toHaveAttribute('tabindex')
  await expect(scroller(dialog)).not.toHaveAttribute('role')
  await dialog.getByRole('button', { name: '닫기' }).focus()
  expect(await tabRound(page)).toEqual(['닫기', '회수'])
})

test('휴대폰: 위쪽 닫기가 첫 초점이고 내용에서 끝까지 읽는다', async ({ page, server }) => {
  serveRevoke(server, { people: [busy] })
  await page.setViewportSize({ width: 360, height: 640 })
  await openAsHead(page, server, { path: passPath('m6', 'p1') })
  const { opener, dialog } = parts(page)
  await opener.click()
  await drawn(dialog)
  await expect(scroller(dialog)).toHaveAttribute('tabindex', '0')
  await expect(dialog.getByRole('button', { name: '닫기' })).toBeFocused()
  await readThrough(page, dialog)
})

test('사유 칸이 있는 대리 취소의 창: 첫 초점은 사유 그대로이고, 칸 위의 글도 키보드로 읽는다', async ({ page, server }) => {
  serveCancel(server)
  await page.setViewportSize({ width: 1440, height: 420 })
  await openAsHead(page, server, { path: '/centers/c1/classes/k7?date=2027-01-12&view=day' })
  await button(page, '알렉산드라 마리아 가상로바 대리 취소').click()
  const dialog = page.getByRole('dialog', { name: '예약 대리 취소' })
  await expect(dialog.getByRole('button', { name: '예약 취소', exact: true })).toBeVisible()
  await drawn(dialog)
  await expect(scroller(dialog)).toHaveAttribute('tabindex', '0')
  const first = await focused(page)
  const order = await tabRound(page)
  expect(order.filter((name) => name !== '내용')).toEqual(['사유', '닫기', '예약 취소'].map((_, at, all) => all[(all.indexOf(first!) + at) % 3]))
  await readThrough(page, dialog)
})

test('폐강의 창: 읽는 동안에는 멈추지 않고, 인원이 나와 넘치면 사유 칸까지 차례로 간다', async ({ page, server }) => {
  const fake = serveClose(server, { byAppAdmin: true })
  await page.setViewportSize({ width: 1440, height: 420 })
  await openAsAppAdminInCenter(page, server, { path: '/centers/c1/classes/k9?date=2027-01-12&view=day' })
  const slow = held(fake.usual.info)
  await expect(button(page, '폐강')).not.toHaveAttribute('aria-disabled')
  fake.answers.info = slow.answer
  await button(page, '폐강').click()
  const dialog = page.getByRole('dialog', { name: '수업을 폐강할까요?' })
  const run = dialog.getByRole('button', { name: '폐강', exact: true })
  await drawn(dialog)
  await expect(run).toHaveCount(0)
  await expect(scroller(dialog)).not.toHaveAttribute('tabindex')
  const first = await focused(page)
  slow.release()
  await expect(run).toBeVisible()
  await expect(scroller(dialog)).toHaveAttribute('tabindex', '0')
  // 폼이 나와 내용이 넘쳐도 있던 초점을 옮기지 않는다.
  expect(await focused(page)).toBe(first)
  const order = await tabRound(page)
  expect([...order].sort()).toEqual(['내용', '닫기', '사유', '폐강'])
  expect(order[(order.indexOf('내용') + 1) % order.length]).toBe('사유')
  await readThrough(page, dialog)
  await look(page, [360, 1440])
})

test('작은 창(출석의 바꾸기, 공지 삭제): 낮은 화면에서 넘쳐도 첫 초점은 그대로고 끝까지 읽는다', async ({ page, server }) => {
  serveCancel(server, { byAppAdmin: true })
  serveNotices(server)
  await openAsAppAdminInCenter(page, server, { path: '/centers/c1/classes/k7?date=2027-01-12&view=day' })
  const change = button(page, '이샘플 결석')
  await expect(change).toBeVisible()
  await page.setViewportSize({ width: 640, height: 260 })
  // 명단이 드러난 바로 뒤에는 출석을 받지 않는 0.5초를 넘긴다.
  await page.waitForTimeout(600)
  await change.click()
  const dialog = page.getByRole('dialog')
  await drawn(dialog)
  await expect(scroller(dialog)).toHaveAttribute('tabindex', '0')
  expect(await focused(page)).toBe('사유')
  expect(await tabRound(page)).toContain('내용')
  await readThrough(page, dialog)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await page.setViewportSize({ width: 360, height: 200 })
  await move(page, `${LIST}/n3`)
  await noticeParts(page).remove.click()
  await drawn(dialog)
  await expect(scroller(dialog)).toHaveAttribute('tabindex', '0')
  expect(await focused(page)).not.toBe('내용')
  await readThrough(page, dialog)
})

test('수업 수정의 확인창: 낮은 화면에서 넘치면 내용이 Tab의 차례에 들어가고 끝까지 읽는다', async ({ page, server }) => {
  serveEdit(server)
  await openAsHead(page, server, { path: '/centers/c1/classes/k13/edit?date=2027-01-14&view=day' })
  await fillClass(page, { startDate: '2027-01-15', startTime: '11:00' })
  for (const [width, height] of [[1440, 420], [360, 420]] as const) {
    await page.setViewportSize({ width, height })
    await saveButton(page).click()
    const dialog = confirmEdit(page)
    await drawn(dialog)
    await expect(scroller(dialog)).toHaveAttribute('tabindex', '0')
    // 휴대폰의 닫기는 글자가 없는 아이콘 버튼이다.
    const close = width === 360 ? '' : '닫기'
    expect(await focused(page)).toBe(close)
    expect((await tabRound(page)).toSorted()).toEqual([close, '내용', '저장'].toSorted())
    await readThrough(page, dialog)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
})

test('수강권 등록의 확인창: 창이 낮아 넘쳐도 axe 위반이 없다', async ({ page, server }) => {
  servePasses(server)
  await openAsHead(page, server, { path: passNew('m12') })
  await fillPass(page)
  await page.setViewportSize({ width: 360, height: 420 })
  await form(page).submit.click()
  await drawn(confirm(page))
  await readThrough(page, confirm(page))
  await look(page, [360, 1440])
})
