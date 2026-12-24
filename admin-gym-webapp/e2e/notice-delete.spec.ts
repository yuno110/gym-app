import type { Page } from '@playwright/test'
import type { AdminCentersSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed, type FakeAuth } from './fake/auth'
import { holdClock, passUntil } from './fake/commands'
import { leaveTo, move } from './fake/frame'
import { button } from './fake/login'
import { askNotice, confirm as confirmPublish, form, LIST, NOTICES, parts, run as runPublish, serveNotices, WRITE } from './fake/notices'
import { drawn, handStops, pressSettles } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { expect, look, test } from './fake/test'

test.use({ workScreens: true })

const WIDTHS = [360, 768, 1440]
const PC = { width: 1440, height: 900 }
const PHONE = { width: 360, height: 760 }
const N3 = NOTICES[2]!
const DETAIL = `${LIST}/n3`
const ASK = '이 공지를 삭제할까요?'
const TOAST = '공지를 삭제했어요'
const LOST = '삭제됐는지 확인하지 못했어요. 목록에서 확인해 주세요.'
const LOST_TEXT = `${LOST}“${N3.title}” 공지가 남아 있으면 다시 삭제할 수 있어요.`
const GONE = '이미 삭제된 공지예요.공지 목록을 새로 불러왔어요.'
const SUSPENDED = '센터 정지 중에는 조회만 할 수 있어요'
const REQUEST_ID = expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const stateChanged = reject(409, 'STATE_CHANGED')

const dialog = (page: Page) => page.getByRole('dialog', { name: ASK })
const run = (page: Page, name = '삭제') => dialog(page).getByRole('button', { name, exact: true })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const expectNeverAsked = (server: FakeAuth) => expect(server.calls()).not.toContain('commandResult')
const suspend = (server: FakeAuth) =>
  server.always('centers', succeed<AdminCentersSuccess>([{ ...HEAD.centers[0]!, centerStatus: 'suspended', statusVersion: 2 }]))

/** 상세에서 삭제를 눌러 확인창까지 연다. */
async function ask(page: Page) {
  await expect(parts(page).name).toHaveText(N3.title)
  await parts(page).remove.click()
  await drawn(dialog(page))
}

/** 삭제의 응답을 받지 못해 목록으로 온 때까지 */
async function loseRemove(page: Page, server: FakeAuth, answer: 'in' | 'out') {
  const fake = serveNotices(server)
  fake.answers.erase = answer === 'out' ? fake.eraseAndCut : disconnect
  await openAsHead(page, server, { path: DETAIL })
  await ask(page)
  await run(page).click()
  await expect(parts(page).lostRemove(parts(page).list)).toHaveText(LOST_TEXT)
  await expect(page).toHaveURL(LIST)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(parts(page).rows).toHaveCount(answer === 'out' ? 3 : 4)
  fake.answers.erase = fake.erase
  return fake
}

test('AW-42 delete: 작은 확인창을 거쳐 한 번 보내면 목록에서 사라지고, 다시 열어도 앞의 내용이 나오지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: LIST })
  await parts(page).row(N3.title).click()
  await ask(page)
  await expect(dialog(page)).toHaveText(`${ASK}제목${N3.title}회원 앱에서도 바로 사라지고 되돌릴 수 없어요.닫기삭제`)
  await look(page, WIDTHS)
  await page.setViewportSize(PHONE)
  const box = (await dialog(page).boundingBox())!
  expect(box.width).toBeLessThan(PHONE.width)
  expect(box.height).toBeLessThan(PHONE.height / 2)
  await run(page, '닫기').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(parts(page).remove).toBeFocused()
  expect(fake.erased()).toEqual([])
  await page.setViewportSize(PC)
  await parts(page).remove.click()
  await drawn(dialog(page))
  const held = server.hold('delete')
  const lists = fake.lists()
  await run(page).click()
  await held.arrived
  await expect(dialog(page).getByRole('button', { name: '삭제하는 중' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  held.release()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(page).toHaveURL(LIST)
  await expect(parts(page).title).toBeFocused()
  await expect(parts(page).rows).toHaveCount(3)
  // 여기서 지운 것을 남이 지웠다고 하지 않는다.
  await expect(parts(page).gone).toHaveCount(0)
  await expect(parts(page).lostRemove(page.getByRole('main'))).toHaveCount(0)
  expect(fake.erased()).toEqual([{ requestId: REQUEST_ID }])
  expect(fake.lists()).toBe(lists + 1)
  await move(page, DETAIL)
  await expect(parts(page).gone).toHaveText(GONE)
  await expect(page).toHaveURL(LIST)
  expectNeverAsked(server)
})

test('지운 뒤 목록을 다시 읽지 못해도 지운 공지는 목록에 없다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: DETAIL })
  await expect(parts(page).rows).toHaveCount(4)
  await ask(page)
  fake.answers.list = unavailable
  await run(page).click()
  await expect(page).toHaveURL(LIST)
  await expect(parts(page).list).toContainText('새로 읽지 못했어요')
  await expect(parts(page).rows).toHaveCount(3)
  await expect(parts(page).row(N3.title)).toHaveCount(0)
})

test('AW-42 delete-error, delete-gone: 503이면 같은 요청으로 잇고, 이미 지워졌으면 목록에서 알린다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: DETAIL })
  await ask(page)
  await holdClock(page)
  fake.answers.erase = unavailable
  await run(page).click()
  await passUntil(page, () => fake.erased(), 3)
  await expect(dialog(page).getByRole('alert')).toHaveText('잠시 문제가 생겼어요삭제하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await page.clock.resume()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  fake.answers.erase = fake.erase
  fake.remove('n3')
  await run(page, '다시 시도').click()
  await expect(parts(page).gone).toHaveText(GONE)
  await expect(page).toHaveURL(LIST)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(parts(page).rows).toHaveCount(3)
  expect(new Set(fake.erased().map(({ requestId }) => requestId)).size).toBe(1)
  expect(fake.erased()).toHaveLength(4)
})

test('AW-40 list-delete-in: 결과를 모르면 목록을 새로 읽어 알리고, 남아 있는 공지를 열어 다시 지울 수 있다', async ({ page, server }) => {
  const fake = await loseRemove(page, server, 'in')
  const { lostRemove, list, detail } = parts(page)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  // 다른 화면을 보고 와도 남는다. 공지 작성에는 섞이지 않는다.
  await move(page, WRITE)
  await expect(form(page).title).toHaveValue('')
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
  await move(page, LIST)
  await expect(lostRemove(list)).toHaveText(LOST_TEXT)
  await handStops(page)
  await parts(page).row(N3.title).click()
  await expect(lostRemove(list)).toHaveCount(0)
  await expect(lostRemove(detail)).toHaveCount(0)
  await ask(page)
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(parts(page).rows).toHaveCount(3)
  const [first, second] = fake.erased()
  expect(second!.requestId).not.toBe(first!.requestId)
  expect(fake.erased()).toHaveLength(2)
  expectNeverAsked(server)
})

test('AW-40 list-delete-out: 지워졌으면 목록에 없고, 목록을 읽은 뒤 다시 읽으면 안내를 거둔다', async ({ page, server }) => {
  const fake = await loseRemove(page, server, 'out')
  const { lostRemove, list } = parts(page)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  // 목록을 읽지 못했으면 아직 확인하지 못했다.
  fake.answers.list = unavailable
  await move(page, WRITE)
  await move(page, LIST)
  await expect(list).toContainText('새로 읽지 못했어요')
  await parts(page).reload.click()
  await expect(lostRemove(list)).toBeVisible()
  fake.answers.list = fake.list
  await button(page, '다시 시도').click()
  await expect(list.getByText('새로 읽지 못했어요')).toHaveCount(0)
  await expect(lostRemove(list)).toBeVisible()
  await handStops(page)
  await parts(page).reload.click()
  await expect(lostRemove(list)).toHaveCount(0)
  expect(fake.erased()).toHaveLength(1)
})

test('게시와 삭제의 결과를 모두 모르면 둘 다 알린다', async ({ page, server }) => {
  const fake = await loseRemove(page, server, 'in')
  fake.answers.make = disconnect
  await move(page, WRITE)
  await askNotice(page)
  await expect(confirmPublish(page).getByRole('alert')).toHaveCount(0)
  await runPublish(page).click()
  await expect(parts(page).lost).toBeVisible()
  await expect(parts(page).lostRemove(parts(page).list)).toHaveText(LOST_TEXT)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await pressSettles(page)
  await button(page, '목록에 있어요').click()
  await expect(parts(page).lost).toHaveCount(0)
  await expect(parts(page).lostRemove(parts(page).list)).toHaveText(LOST_TEXT)
})

test('AW-42 delete-now-suspended: 삭제하는 사이 정지됐으면 창을 닫고 상세 위에 알리며, 모르면 다시 확인하게 한다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.erase = stateChanged
  await openAsHead(page, server, { path: DETAIL })
  const alert = parts(page).detail.getByRole('alert')
  const stopped = '그사이 센터가 정지됐어요삭제하지 않았어요. 정지가 풀리면 다시 삭제해 주세요.'
  await ask(page)
  // 정지도 삭제도 아니면 다시 지울 수 있다.
  await run(page).click()
  await expect(dialog(page).getByRole('alert')).toHaveText('잠시 문제가 생겼어요삭제하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await run(page, '돌아가기').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(alert).toHaveCount(0)
  server.always('centers', unavailable)
  await pressSettles(page)
  await ask(page)
  await run(page).click()
  const unsure = '센터 상태를 확인하지 못했어요삭제하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인'
  await expect(dialog(page).getByRole('alert')).toHaveText(unsure)
  await run(page, '돌아가기').click()
  await expect(alert).toHaveText(unsure)
  await expect(parts(page).remove).toHaveAttribute('aria-disabled', 'true')
  await expect(parts(page).remove).toHaveAccessibleDescription(/^센터 상태를 확인하지 못했어요/)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  suspend(server)
  await button(page, '다시 확인').click()
  await expect(alert).toHaveText(stopped)
  await expect(parts(page).remove).toHaveAccessibleDescription(SUSPENDED)
  await expect(parts(page).edit).toHaveCount(0)

  // 바로 정지로 확인되면 창이 저절로 닫힌다.
  server.always('centers', succeed<AdminCentersSuccess>(HEAD.centers))
  await page.reload()
  await ask(page)
  suspend(server)
  await run(page).click()
  await expect(alert).toHaveText(stopped)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(parts(page).name).toHaveText(N3.title)
  await look(page, WIDTHS)
  expect(fake.erased()).toHaveLength(3)
})

test('거절되면 권한을 확인하고 상세로 돌아와 알리고, 공지 관리가 없어졌으면 버튼도 없다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.erase = reject(403, 'ACCESS_DENIED')
  await openAsCoach(page, server, ['schedule_read', 'notice_read', 'notice_manage'], { path: DETAIL })
  await ask(page)
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('coach', ['schedule_read', 'notice_read']), version: 2 }]))
  await run(page).click()
  await expect(toast(page, '공지를 삭제하지 않았어요. 지금 내용을 확인해 주세요.')).toBeVisible()
  await expect(page).toHaveURL(DETAIL)
  await expect(parts(page).name).toHaveText(N3.title)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(parts(page).remove).toHaveCount(0)
  await look(page, WIDTHS)
  expect(fake.erased()).toHaveLength(1)
})

const REOPENED = {
  done: '끝나면 목록으로 가서',
  lost: '결과를 모르게 되면 그 화면에서',
  gone: '결과를 모르지만 지워져 있으면 목록으로 가서',
}
for (const answer of ['done', 'lost', 'gone'] as const) {
  test(`삭제 중에 나갔다가 그 공지를 다시 연 화면에서 ${REOPENED[answer]} 알린다`, async ({
    page,
    server,
  }) => {
    const fake = serveNotices(server)
    if (answer === 'lost') fake.answers.erase = disconnect
    if (answer === 'gone') fake.answers.erase = fake.eraseAndCut
    await openAsHead(page, server, { path: DETAIL })
    await page.setViewportSize(PHONE)
    await ask(page)
    const held = server.hold('delete')
    await run(page).click()
    await held.arrived
    await move(page, LIST)
    // 두 창의 버튼이 같은 자리라 바로 누르면 이어 누른 것이다.
    await drawn(page.getByRole('dialog', { name: '처리 중인 일이 있어요' }))
    await handStops(page)
    await leaveTo(page, parts(page).title, '처리 중인 일이 있어요')
    await parts(page).row(N3.title).click()
    await expect(parts(page).remove).toHaveText('삭제하는 중')
    await expect(parts(page).remove).toHaveAttribute('aria-disabled', 'true')
    held.release()
    if (answer === 'gone') {
      await expect(parts(page).gone).toHaveText(GONE)
      await expect(page).toHaveURL(LIST)
      await expect(parts(page).lostRemove(page.getByRole('main'))).toHaveCount(0)
      await expect(parts(page).rows).toHaveCount(3)
    } else if (answer === 'done') {
      await expect(parts(page).gone).toHaveText(GONE)
      await expect(page).toHaveURL(LIST)
      await expect(toast(page, '앞서 보낸 것이 처리됐어요')).toContainText(`${N3.title} · ${TOAST}`)
      await expect(parts(page).rows).toHaveCount(3)
    } else {
      const { lostRemove, detail } = parts(page)
      await expect(lostRemove(detail)).toHaveText(LOST_TEXT)
      await expect(parts(page).remove).toHaveText('삭제')
      await look(page, [360, 768])
      await page.setViewportSize(PC)
      // 옆의 목록 위에 있으므로 상세에는 두 번 보이지 않는다.
      await expect(lostRemove(page.getByRole('main')).filter({ visible: true })).toHaveCount(1)
    }
    expect(fake.erased()).toHaveLength(1)
    expectNeverAsked(server)
  })
}

test('정지 센터의 직원에게는 다시 삭제할 수 있다고 하지 않고, 앱 관리자는 정지 센터에서도 사유 없이 지운다', async ({ page, server }) => {
  const fake = await loseRemove(page, server, 'in')
  suspend(server)
  server.next('n1', reject(403, 'ACCESS_DENIED'))
  // 거절된 조회가 소속을 다시 읽어 정지를 안다.
  await move(page, `${LIST}/n1`)
  await expect(page.getByText(SUSPENDED)).toBeVisible()
  await move(page, LIST)
  await expect(parts(page).lostRemove(parts(page).list)).toHaveText(LOST)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await openAsAppAdminInCenter(page, server, { path: DETAIL, suspended: true })
  await ask(page)
  await expect(dialog(page).getByRole('textbox')).toHaveCount(0)
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.erased().at(-1)).toEqual({ requestId: REQUEST_ID })
})

for (const width of [360, 1440]) {
  test(`${width}px: 여는 삭제와 확인창의 삭제, 목록의 줄이 같은 자리에 와도 이어 누른 것이 지우거나 안내를 거두지 않는다`, async ({ page, server }) => {
    const fake = serveNotices(server)
    fake.answers.erase = disconnect
    await openAsHead(page, server, { path: DETAIL })
    await page.setViewportSize({ width, height: 760 })
    await expect(parts(page).name).toHaveText(N3.title)
    const place = 'position: fixed !important; left: 90px; top: 320px; width: 150px; height: 44px;'
    await page.addStyleTag({
      content: `main [aria-label="공지 상세"] button { ${place} z-index: 30 } [role=dialog] { transform: none !important; translate: none !important } [role=dialog] [data-bottom-bar] button:last-child { ${place} z-index: 60 } main li:nth-child(3) a { ${place} z-index: 30 }`,
    })
    const press = async (times: number) => {
      for (let time = 0; time < times; time += 1) {
        await page.mouse.click(165, 342)
        await page.waitForTimeout(100)
      }
    }
    await press(3)
    await drawn(dialog(page))
    await page.waitForTimeout(300)
    expect(fake.erased()).toEqual([])
    await handStops(page)
    const held = server.hold('delete')
    await press(3)
    await held.arrived
    held.release()
    await press(5)
    await page.waitForTimeout(300)
    expect(fake.erased()).toHaveLength(1)
    // 이어 누른 것이 줄을 눌러 다른 공지가 열렸어도 확인하지 못했다는 안내는 목록에 남아 있다.
    await move(page, LIST)
    await expect(parts(page).lostRemove(parts(page).list)).toHaveText(LOST_TEXT)
  })
}
