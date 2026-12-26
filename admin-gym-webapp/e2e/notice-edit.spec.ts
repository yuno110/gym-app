import type { Page } from '@playwright/test'
import type { AdminCentersSuccess, AnnouncementDetailSuccess, AnnouncementsSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed, type FakeAuth } from './fake/auth'
import { enterFromList, staffCenter } from './fake/centers'
import { held as heldAnswer } from './fake/classes'
import { holdClock, passUntil } from './fake/commands'
import { leaveTo, move } from './fake/frame'
import { button } from './fake/login'
import { form, LIST, NOTICES, parts, serveNotices, WRITE } from './fake/notices'
import { drawn, handStops, pressSettles } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { expect, expectOnPlate, expectReasonStays, look, SIZES, test } from './fake/test'

test.use({ workScreens: true })

const WIDTHS = [360, 768, 1440]
const PC = { width: 1440, height: 900 }
const PHONE = { width: 360, height: 760 }
const N2 = NOTICES[1]!
const DETAIL = `${LIST}/n2`
const EDIT = `${DETAIL}/edit`
const EDITED = {
  title: '설 연휴 휴무 안내',
  body: '2027-02-06 (토)부터 2027-02-10 (수)까지 쉬어요.\n2027-02-11 (목)부터 평소처럼 운영해요.\n\n즐거운 명절 보내세요.',
}
const TOAST = '공지를 저장했어요'
const DENIED = '공지를 저장하지 않았어요. 내용을 확인하고 다시 저장해 주세요.'
const LOST = '저장됐는지 확인하지 못했어요. 지금 내용을 확인해 주세요.'
const LOST_TEXT = `${LOST}바뀌지 않았으면 수정을 눌러 다시 저장해 주세요. 고치던 내용은 남아 있어요.`
const AGAIN = '고치던 내용을 다시 채웠어요지금 저장된 내용과 다른 곳이 있어요. 확인하고 저장해 주세요.'
const WAITING = '앞서 누른 저장을 처리하고 있어요'
const TRY_LATER = '잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.'
const NO_CHANGE = '바꾼 내용이 없어요.'
const SUSPENDED = '센터 정지 중에는 조회만 할 수 있어요'
const REQUEST_ID = expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const accessDenied = reject(403, 'ACCESS_DENIED')
const stateChanged = reject(409, 'STATE_CHANGED')

const edit = (page: Page) => form(page, '공지 수정')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const problem = (page: Page) => page.getByRole('main').getByRole('alert')
const expectNeverAsked = (server: FakeAuth) => expect(server.calls()).not.toContain('commandResult')
const suspend = (server: FakeAuth) =>
  server.always('centers', succeed<AdminCentersSuccess>([{ ...HEAD.centers[0]!, centerStatus: 'suspended', statusVersion: 2 }]))

async function expectValues(page: Page, { title, body }: { title: string; body: string }) {
  await expect(edit(page).title).toHaveValue(title)
  await expect(edit(page).body).toHaveValue(body)
}

/** 수정을 열어 고친다. 고정도 켠다. */
async function change(page: Page) {
  await expect(edit(page).title).toHaveValue(N2.title)
  await edit(page).body.fill(EDITED.body)
  await edit(page).pin('고정').check()
}

/** 수정의 응답을 받지 못해 상세로 온 때까지 */
async function loseEdit(page: Page, server: FakeAuth, answer: 'out' | 'in' = 'out') {
  const fake = serveNotices(server)
  fake.answers.save = answer === 'in' ? fake.saveAndCut : disconnect
  await openAsHead(page, server, { path: EDIT })
  await change(page)
  await edit(page).submit.click()
  await expect(parts(page).lostSave(parts(page).detail)).toHaveText(LOST_TEXT)
  await expect(page).toHaveURL(DETAIL)
  fake.answers.save = fake.save
  return fake
}

test('AW-41 edit: 상세의 수정을 누르면 새로 읽은 값이 채워지고, 바꾼 것이 없으면 까닭과 함께 막는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: DETAIL })
  await expect(parts(page).name).toHaveText(N2.title)
  // 상세를 보는 사이 다른 사람이 고쳤다. 앞서 읽은 값을 채우면 저장할 때 그것을 되돌린다.
  fake.change('n2', { title: '설 연휴 안내(바뀜)', body: '다른 사람이 고친 본문' })
  const held = server.hold('n2')
  await parts(page).edit.click()
  await held.arrived
  await expect(edit(page).heading).toBeFocused()
  await expect(page.getByRole('main')).toHaveText('공지 수정공지를 불러오고 있어요')
  await look(page, WIDTHS)
  held.release()
  await expectValues(page, { title: '설 연휴 안내(바뀜)', body: '다른 사람이 고친 본문' })
  await expect(edit(page).pin('고정 안 함')).toBeChecked()
  await expect(edit(page).form).toContainText('고정하면 회원 앱 공지 목록 맨 위에 계속 보여요.')
  await expect(edit(page).form).not.toContainText('나중에 수정에서')
  await expect(page.getByText('수정해도 회원에게 알림이 다시 가지 않아요.')).toBeVisible()
  await page.setViewportSize(PC)
  await expect(edit(page).preview).toContainText('2027-01-11')
  await expect(edit(page).submit).toHaveAttribute('aria-disabled', 'true')
  await expect(edit(page).submit).toHaveAccessibleDescription(NO_CHANGE)
  await look(page, WIDTHS)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await expectReasonStays(page, NO_CHANGE, edit(page).submit)
  }
  await edit(page).title.press('Enter')
  // 고쳤다가 되돌려도 바꾼 것이 없다.
  await edit(page).title.fill('다른 제목')
  await expect(edit(page).submit).not.toHaveAttribute('aria-disabled', 'true')
  await edit(page).title.fill('설 연휴 안내(바뀜)')
  await expect(edit(page).submit).toHaveAccessibleDescription(NO_CHANGE)
  expect(fake.saved('n2')).toEqual([])
  await page.setViewportSize(PHONE)
  await page.getByRole('banner').getByRole('link', { name: '공지 상세로' }).click()
  await expect(page).toHaveURL(DETAIL)
  await expect(parts(page).name).toHaveText('설 연휴 안내(바뀜)')
})

test('AW-41 edit-changed, edit-busy: 고정만 바꿔도 셋을 모두 보내고, 상세와 새 차례의 목록을 보인다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: DETAIL })
  await parts(page).edit.click()
  await expectValues(page, N2)
  await edit(page).pin('고정').check()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  const held = server.hold('n2')
  await edit(page).submit.click()
  await held.arrived
  await expect(edit(page).submit).toHaveText('저장하는 중')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  // 그사이 다른 사람이 올린 고정 공지도 새로 읽은 차례에 있다.
  const lists = fake.lists()
  fake.change('n4', { isPinned: true })
  held.release()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(page).toHaveURL(DETAIL)
  await expect(parts(page).name).toBeFocused()
  await expect(parts(page).detail.getByText('고정', { exact: true })).toBeVisible()
  await expect(parts(page).lostSave(page.getByRole('main'))).toHaveCount(0)
  expect(fake.lists()).toBe(lists + 1)
  await expect(parts(page).rows).toHaveText([/^센터 이용/, /^설 연휴.*고정$/, /^새해를.*고정$/, /^토요일/])
  expect(fake.saved('n2')).toEqual([{ title: N2.title, body: N2.body, isPinned: true, requestId: REQUEST_ID }])
  // 뒤로 가도 저장한 입력으로 돌아가지 않는다.
  await page.goBack()
  await expect(page).toHaveURL(DETAIL)
  await expect(edit(page).form).toHaveCount(0)
  expectNeverAsked(server)
})

test('AW-41 edit-loading, edit-load-error, edit-missing: 읽지 못하면 입력을 열지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: DETAIL })
  await expect(parts(page).name).toHaveText(N2.title)
  // 앞서 읽은 것이 있어도 새로 읽지 못하면 그것으로 고치게 하지 않는다.
  server.next('n2', unavailable)
  await parts(page).edit.click()
  await expect(problem(page)).toHaveText('공지를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expect(edit(page).form).toHaveCount(0)
  await expectOnPlate(page, '공지를 불러오지 못했어요')
  await look(page, WIDTHS)
  await button(page, '다시 시도').click()
  await expect(edit(page).heading).toBeFocused()
  await expectValues(page, N2)
  server.always('n9', accessDenied)
  await move(page, `${LIST}/n9/edit`)
  await expect(page.getByRole('main')).toHaveText('공지 수정이 공지를 볼 수 없어요공지 목록에서 다시 확인해 주세요.공지 목록으로')
  await expect(page).toHaveURL(`${LIST}/n9/edit`)
  await expectOnPlate(page, '이 공지를 볼 수 없어요')
  await look(page, WIDTHS)
  await page.getByRole('main').getByRole('link', { name: '공지 목록으로' }).click()
  await expect(parts(page).rows).toHaveCount(4)
  expect(fake.saved('n2')).toEqual([])
})

test('AW-41 edit-open-gone, edit-gone: 열거나 저장할 때 이미 지워졌으면 고치던 것을 버리고 목록에서 알린다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: LIST })
  await expect(parts(page).rows).toHaveCount(4)
  fake.remove('n3')
  await move(page, `${LIST}/n3/edit`)
  await expect(parts(page).gone).toHaveText('이미 삭제된 공지예요.공지 목록을 새로 불러왔어요.')
  await expect(page).toHaveURL(LIST)
  await expect(parts(page).rows).toHaveCount(3)

  await parts(page).row(N2.title).click()
  await expect(parts(page).gone).toHaveCount(0)
  await parts(page).edit.click()
  await change(page)
  fake.remove('n2')
  await edit(page).submit.click()
  await expect(parts(page).gone).toBeVisible()
  await expect(page).toHaveURL(LIST)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(parts(page).rows).toHaveCount(2)
  expect(fake.saved('n2')).toHaveLength(1)
  await look(page, WIDTHS)
  // 뒤로 가거나 주소로 다시 열어도 앞의 내용이 나오지 않고 목록에서 알린다.
  for (const path of [EDIT, DETAIL]) {
    await parts(page).reload.click()
    await expect(parts(page).gone).toHaveCount(0)
    await move(page, path)
    await expect(parts(page).gone).toBeVisible()
    await expect(page).toHaveURL(LIST)
  }
})

test('AW-41 edit-leave: 고친 것이 있을 때만 나갈지 묻고, 나가면 남지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: EDIT })
  await expectValues(page, N2)
  await edit(page).cancelLink.click()
  await expect(parts(page).name).toHaveText(N2.title)
  await parts(page).edit.click()
  await change(page)
  await edit(page).cancelLink.click()
  await leaveTo(page, parts(page).name, '입력한 내용이 사라져요')
  await expect(page).toHaveURL(DETAIL)
  await expect(parts(page).lostSave(page.getByRole('main'))).toHaveCount(0)
  await parts(page).edit.click()
  await expectValues(page, N2)
  await expect(edit(page).again).toHaveCount(0)
  expect(fake.saved('n2')).toEqual([])
})

test('AW-41 edit-invalid, edit-error: 빈 칸은 보내지 않고, 400과 503이면 고친 것을 남기며 503은 같은 요청으로 잇는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: EDIT })
  await change(page)
  await edit(page).title.fill(' ')
  await edit(page).submit.click()
  await expect(edit(page).form).toContainText('제목을 입력해 주세요.')
  expect(fake.saved('n2')).toEqual([])
  await edit(page).title.fill(EDITED.title)

  fake.answers.save = reject(400, 'INVALID_INPUT')
  await edit(page).submit.click()
  await expect(problem(page)).toHaveText('저장하지 못했어요제목과 본문을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.')
  await expect(edit(page).submit).toHaveAccessibleDescription(
    '저장하지 못했어요. 제목과 본문을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
  )
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  // 막지 않고 알리기만 하는 까닭이라 PC에서는 줄이 화면에 붙지 않는다.
  await expect(page.locator('[data-form-bar]')).toHaveCSS('position', 'static')

  await pressSettles(page)
  await holdClock(page)
  fake.answers.save = unavailable
  await edit(page).submit.click()
  await passUntil(page, () => fake.saved('n2'), 4)
  await expect(problem(page)).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await expectValues(page, EDITED)
  await page.clock.resume()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  fake.answers.save = fake.save
  await edit(page).submit.click()
  await expect(page).toHaveURL(DETAIL)
  const ids = fake.saved('n2').map(({ requestId }) => requestId)
  expect(new Set(ids.slice(1)).size).toBe(1)
  expect(ids[0]).not.toBe(ids[1])
  expect(ids).toHaveLength(5)
})

/** 틀린 칸이 있는 채 저장을 누르면 앞의 거절 안내를 거두고 고칠 곳만 보인다. 고쳐도 돌아오지 않는다. */
async function expectOnlySummary(page: Page) {
  await edit(page).title.fill(' ')
  await edit(page).submit.click()
  await expect(problem(page)).toHaveText('고칠 곳이 있어요제목을 입력해 주세요.')
  await expect(problem(page)).toBeFocused()
  await expect(edit(page).submit).not.toHaveAccessibleDescription(/저장하지|문제가/)
  await edit(page).title.fill(EDITED.title)
  await expect(problem(page)).toHaveCount(0)
}

test('거절된 뒤 틀린 칸이 있는 채 저장을 누르면 앞의 안내를 거두고 고칠 곳만 보인다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: EDIT })
  await change(page)
  fake.answers.save = reject(400, 'INVALID_INPUT')
  await edit(page).submit.click()
  await expect(problem(page)).toContainText('저장하지 못했어요')
  await expectOnlySummary(page)
  await pressSettles(page)
  fake.answers.save = fake.save
  await edit(page).submit.click()
  await expect(page).toHaveURL(DETAIL)
})

test('기다린 앞의 저장이 거절됐다는 안내도 틀린 칸이 있는 채 저장을 누르면 거둔다', async ({ page, server }) => {
  const { held } = await waitForSave(page, server, () => reject(400, 'INVALID_INPUT'))
  held.release()
  await expect(problem(page)).toContainText('저장하지 못했어요')
  await expectOnlySummary(page)
})

test('AW-41 edit-lost, AW-42 detail-unknown-out: 결과를 모르면 상세에서 지금 내용을 보이고, 수정을 누르면 고치던 것을 채워 다시 저장한다', async ({
  page,
  server,
}) => {
  const fake = await loseEdit(page, server)
  await expect(parts(page).detail).toContainText('2027-02-09 (화)까지')
  await expect(parts(page).name).toBeFocused()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  // 저절로 다시 보내지 않는다.
  expect(fake.saved('n2')).toHaveLength(1)
  // 다른 곳을 보고 와도 남고, 목록에서도 어느 공지인지 알린다. 게시용 화면에는 섞이지 않는다.
  await move(page, WRITE)
  await expect(form(page).title).toHaveValue('')
  await expect(form(page).again).toHaveCount(0)
  await move(page, LIST)
  const { lostSave, list, detail } = parts(page)
  await expect(lostSave(list)).toHaveText(`${LOST}“${EDITED.title}” 공지예요.공지 보기`)
  await expect(parts(page).lost).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await parts(page).row('센터 이용 안내').click()
  await expect(parts(page).name).toHaveText('센터 이용 안내')
  await expect(lostSave(detail)).toHaveCount(0)
  await lostSave(list).getByRole('link', { name: '공지 보기' }).click()
  await expect(lostSave(detail)).toHaveText(LOST_TEXT)
  await expect(lostSave(list)).toHaveCount(0)
  await parts(page).edit.click()
  await expect(edit(page).again).toHaveText(AGAIN)
  await expectValues(page, EDITED)
  await expect(edit(page).pin('고정')).toBeChecked()
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await pressSettles(page)
  await edit(page).submit.click()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(lostSave(page.getByRole('main'))).toHaveCount(0)
  await expect(detail).toContainText('2027-02-10 (수)까지')
  const [first, second] = fake.saved('n2')
  expect(second).toEqual({ ...EDITED, isPinned: true, requestId: REQUEST_ID })
  expect(second!.requestId).not.toBe(first!.requestId)
  expectNeverAsked(server)
})

for (const answer of ['out', 'in'] as const) {
  test(`제목을 바꾼 수정의 결과를 모르면 ${answer === 'in' ? '저장됐을 때는 고친' : '저장되지 않았을 때는 고치기 전의'} 제목으로 불러 목록의 줄에서 찾을 수 있다`, async ({
    page,
    server,
  }) => {
    const fake = serveNotices(server)
    fake.answers.save = answer === 'in' ? fake.saveAndCut : disconnect
    await openAsHead(page, server, { path: EDIT })
    await change(page)
    await edit(page).title.fill('고친 제목')
    // 상세에서 저장된 것을 보면 안내가 끝나므로, 상세를 거치지 않고 목록에서 결과를 모르게 된다.
    const held = server.hold('n2')
    await edit(page).submit.click()
    await held.arrived
    await move(page, LIST)
    const { lostSave, list, row } = parts(page)
    await leaveTo(page, parts(page).title, '처리 중인 일이 있어요')
    await expect(row(N2.title)).toBeVisible()
    held.release()
    const title = answer === 'in' ? '고친 제목' : N2.title
    await expect(row(title)).toBeVisible()
    await expect(lostSave(list)).toHaveText(`${LOST}“${title}” 공지예요.공지 보기`)
    await look(page, WIDTHS)
  })
}

test('AW-42 detail-unknown-in: 저장돼 있으면 상세에 바뀐 값이 있고, 보고 나가거나 수정을 열면 안내가 끝난다', async ({ page, server }) => {
  const fake = await loseEdit(page, server, 'in')
  const { lostSave, detail } = parts(page)
  await expect(detail).toContainText('2027-02-10 (수)까지')
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  await parts(page).edit.click()
  await expectValues(page, EDITED)
  await expect(edit(page).again).toHaveCount(0)
  await expect(edit(page).submit).toHaveAccessibleDescription(NO_CHANGE)
  await edit(page).cancelLink.click()
  await expect(parts(page).name).toBeVisible()
  await expect(lostSave(page.getByRole('main'))).toHaveCount(0)
  expect(fake.saved('n2')).toHaveLength(1)

  await page.reload()
  await loseEdit(page, server, 'in')
  await expect(detail).toContainText('2027-02-10 (수)까지')
  await parts(page).row('센터 이용 안내').click()
  await expect(parts(page).name).toHaveText('센터 이용 안내')
  await expect(lostSave(page.getByRole('main'))).toHaveCount(0)
})

test('다시 채운 수정을 저장하지 않고 나가면 한 번 묻고 버리며, 안내도 끝난다', async ({ page, server }) => {
  const fake = await loseEdit(page, server)
  // 그사이 다른 사람이 고쳤으면 다른 곳이 있다고 알리고, 고르는 것은 사용자다.
  fake.change('n2', { body: '다른 사람이 고친 본문' })
  await parts(page).edit.click()
  await expect(edit(page).again).toHaveText(AGAIN)
  await expectValues(page, EDITED)
  await edit(page).cancelLink.click()
  await leaveTo(page, parts(page).name, '입력한 내용이 사라져요')
  await expect(parts(page).detail).toContainText('다른 사람이 고친 본문')
  await expect(parts(page).lostSave(page.getByRole('main'))).toHaveCount(0)
  await parts(page).edit.click()
  await expectValues(page, { title: N2.title, body: '다른 사람이 고친 본문' })
  expect(fake.saved('n2')).toHaveLength(1)
})

type Fake = ReturnType<typeof serveNotices>

/** 고쳐서 저장하고 처리 중에 나와 상세에 있다. answer는 저장의 답이다. */
async function leaveWhileSaving(
  page: Page,
  server: FakeAuth,
  answer: (fake: Fake) => Fake['save'],
  open = () => openAsHead(page, server, { path: DETAIL }),
) {
  const fake = serveNotices(server)
  fake.answers.save = answer(fake)
  await open()
  await parts(page).edit.click()
  await change(page)
  const held = server.hold('n2')
  await edit(page).submit.click()
  await held.arrived
  await edit(page).cancelLink.click()
  await leaveTo(page, parts(page).name, '처리 중인 일이 있어요')
  return { fake, held }
}

/** 저장 중에 나갔다가 그 공지의 수정을 다시 열어 앞의 저장을 기다린다. */
async function waitForSave(...args: Parameters<typeof leaveWhileSaving>) {
  const left = await leaveWhileSaving(...args)
  const [page] = args
  // 기다리는 동안 뒤에서 공지를 읽는다. 그 답까지 받아야 뒤이어 정하는 답을 저장만 받는다. 상세가 앞서 보낸 읽기의 답은 보지 않는다.
  const reading = page.waitForRequest((it) => it.method() === 'GET' && it.url().endsWith('/announcements/n2'))
  await parts(page).edit.click()
  await expect(page.getByRole('main')).toHaveText(`공지 수정${WAITING}`)
  await (await reading).response()
  return left
}

test('저장 중에 나갔다가 수정을 다시 열면 끝날 때까지 기다렸다가 저장된 값으로 채운다', async ({ page, server }) => {
  const { fake, held } = await waitForSave(page, server, ({ save }) => save)
  await look(page, WIDTHS)
  await expect(edit(page).form).toHaveCount(0)
  held.release()
  await expectValues(page, EDITED)
  await expect(edit(page).pin('고정')).toBeChecked()
  await expect(toast(page, '앞서 보낸 것이 처리됐어요')).toContainText(`${EDITED.title} · ${TOAST}`)
  await expect(edit(page).submit).toHaveAccessibleDescription(NO_CHANGE)
  expect(fake.saved('n2')).toHaveLength(1)
})

test('저장 중에 나갔다가 결과를 모르게 되면 다시 연 수정에는 고치던 것을 채우고, 다른 화면이면 상세와 목록에서 알린다', async ({ page, server }) => {
  const { held } = await waitForSave(page, server, () => disconnect)
  held.release()
  await expect(edit(page).again).toHaveText(AGAIN)
  await expectValues(page, EDITED)
  await pressSettles(page)
  const again = server.hold('n2')
  await edit(page).submit.click()
  await again.arrived
  await page.setViewportSize(PHONE)
  await move(page, LIST)
  await leaveTo(page, parts(page).title, '처리 중인 일이 있어요')
  const { lostSave, list, detail } = parts(page)
  await expect(lostSave(list)).toHaveCount(0)
  again.release()
  await expect(lostSave(list)).toBeVisible()
  await parts(page).row(N2.title).click()
  await expect(lostSave(detail)).toHaveText(LOST_TEXT)
})

test('저장 중에 나갔다가 다시 연 수정에는, 저장됐지만 결과를 모르면 저장된 값을 채우고 다른 곳이 있다고 하지 않는다', async ({ page, server }) => {
  const { fake, held } = await waitForSave(page, server, ({ saveAndCut }) => saveAndCut)
  held.release()
  await expectValues(page, EDITED)
  await expect(edit(page).submit).toHaveAccessibleDescription(NO_CHANGE)
  await expect(edit(page).again).toHaveCount(0)
  await expect(problem(page)).toHaveCount(0)
  expect(fake.saved('n2')).toHaveLength(1)
})

for (const [name, answer, text] of [
  ['400', reject(400, 'INVALID_INPUT'), '저장하지 못했어요제목과 본문을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.'],
  ['503', unavailable, TRY_LATER],
  ['409', stateChanged, TRY_LATER],
] as const) {
  test(`저장 중에 나갔다가 다시 연 수정에서 앞의 저장이 거절되면(${name}) 알리고, 저장하려던 것을 채워 다시 저장하게 한다`, async ({
    page,
    server,
  }) => {
    const { fake, held } = await waitForSave(page, server, () => answer)
    held.release()
    // 503은 1초와 2초를 기다려 두 번 더 보낸 뒤에 안다.
    await expect(problem(page)).toHaveText(text, { timeout: 10_000 })
    await expectValues(page, EDITED)
    await expect(edit(page).pin('고정')).toBeChecked()
    await expect(edit(page).again).toHaveCount(0)
    await look(page, WIDTHS)
    await page.setViewportSize(PC)
    const before = fake.saved('n2').length
    fake.answers.save = fake.save
    await pressSettles(page)
    await edit(page).submit.click()
    await expect(toast(page, TOAST)).toBeVisible()
    await expect(page).toHaveURL(DETAIL)
    expect(fake.saved('n2')).toHaveLength(before + 1)
    // 알린 거절은 끝났다.
    await parts(page).edit.click()
    await expectValues(page, EDITED)
    await expect(problem(page)).toHaveCount(0)
  })
}

test('저장 중에 나갔다가 다시 연 수정에서 로그인 갱신이 되지 않아 저장하지 못했으면 일시 장애로 알리고, 저장하려던 것을 채운다', async ({
  page,
  server,
}) => {
  const { fake, held } = await waitForSave(page, server, ({ save }) => save)
  server.expireTokens()
  // 처음과, 1초와 2초 뒤에 다시 보낸 저장이 모두 갱신에서 막힌다.
  server.next('refresh', disconnect, disconnect, disconnect)
  held.release()
  await expect(problem(page)).toHaveText(TRY_LATER, { timeout: 10_000 })
  await expectValues(page, EDITED)
  await expect(edit(page).submit).toHaveAccessibleDescription(/저장하지 않았어요/)
  await pressSettles(page)
  await edit(page).submit.click()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(page).toHaveURL(DETAIL)
  await expect(parts(page).detail).toContainText('2027-02-11 (목)부터 평소처럼 운영해요.')
  await expectNeverAsked(server)
  expect(fake.saved('n2').length).toBeGreaterThan(0)
})

test('저장 중에 나갔다가 다시 연 수정에서, 503 뒤에 저절로 다시 보낸 저장의 결과를 모르면 저장하지 않았다고 하지 않는다', async ({
  page,
  server,
}) => {
  const { fake, held } = await waitForSave(page, server, () => disconnect)
  // 붙든 저장만 503이고 1초 뒤에 다시 보낸 것은 끊긴다.
  server.next('n2', unavailable)
  held.release()
  await expect(edit(page).again).toHaveText(AGAIN, { timeout: 10_000 })
  await expectValues(page, EDITED)
  await expect(problem(page)).toHaveCount(0)
  await expect(page.getByRole('main')).not.toContainText('저장하지 않았어요')
  expect(fake.saved('n2')).toHaveLength(2)
  await expectNeverAsked(server)
})

test('저장 중에 나가 목록을 처음 읽는 사이 저장이 끝나면 새로 읽어 고친 제목을 보이고, 앞의 목록이 늦게 와도 덮지 않는다', async ({
  page,
  server,
}) => {
  const title = '설 연휴 휴무 기간이 바뀌었어요'
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: EDIT })
  await change(page)
  await edit(page).title.fill(title)
  const saving = server.hold('n2')
  await edit(page).submit.click()
  await saving.arrived
  // 서버는 저장하기 전에 목록을 읽었지만 답이 늦다.
  const before = heldAnswer(succeed<AnnouncementsSuccess>(
      NOTICES.map(({ announcementId, title, publishedAt, isPinned }) => ({ announcementId, title, publishedAt, isPinned })),
    ))
  server.next('announcements', before.answer)
  await move(page, LIST)
  await leaveTo(page, parts(page).title, '처리 중인 일이 있어요')
  await expect(parts(page).list).toContainText('공지를 불러오고 있어요')
  saving.release()
  await expect(parts(page).row(title)).toBeVisible()
  before.release()
  await page.waitForTimeout(300)
  await expect(parts(page).row(title)).toBeVisible()
  await expect(parts(page).row(N2.title)).toHaveCount(0)
  expect(fake.lists()).toBe(2)
})

test('센터에 다시 들어와 수정을 처음 읽는 사이 앞의 저장이 끝나면, 저장하기 전의 값이 아니라 저장된 값을 채운다', async ({ page, server }) => {
  serveNotices(server)
  await openAsAppAdminInCenter(page, server, { path: EDIT })
  await change(page)
  const saving = server.hold('n2')
  await edit(page).submit.click()
  await saving.arrived
  await move(page, '/platform/centers')
  await leaveTo(page, page.getByRole('heading', { name: '센터 목록', level: 1 }), '처리 중인 일이 있어요')
  await enterFromList(page, staffCenter('c1'))
  await expect(page.getByRole('heading', { name: '수업 일정', level: 1 })).toBeVisible()
  // 서버는 저장하기 전에 공지를 읽었지만 답이 늦다. 저장과 요청 이름이 같아 조회가 온 것을 보고 저장을 푼다.
  const before = heldAnswer(succeed<AnnouncementDetailSuccess>(N2))
  const reads = () => server.bodies('n2').filter((body) => !body).length
  const readBefore = reads()
  server.next('n2', before.answer)
  await move(page, EDIT)
  await expect(page.getByRole('main')).toHaveText(`공지 수정${WAITING}`)
  await expect.poll(reads).toBe(readBefore + 1)
  saving.release()
  await expectValues(page, EDITED)
  before.release()
  await page.waitForTimeout(300)
  await expectValues(page, EDITED)
  await expect(edit(page).submit).toHaveAccessibleDescription(NO_CHANGE)
})

test('저장 중에 나갔다가 다시 연 수정에서 앞의 저장이 거절된 까닭이 삭제면 목록에서, 정지면 정지로 알린다', async ({ page, server }) => {
  const first = await waitForSave(page, server, ({ save }) => save)
  first.fake.remove('n2')
  first.held.release()
  await expect(parts(page).gone).toHaveText('이미 삭제된 공지예요.공지 목록을 새로 불러왔어요.')
  await expect(page).toHaveURL(LIST)

  await page.reload()
  const second = await waitForSave(page, server, () => stateChanged)
  suspend(server)
  second.held.release()
  await expect(problem(page)).toHaveText(
    '그사이 센터가 정지됐어요저장하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 저장해 주세요.',
  )
  await expectValues(page, EDITED)
  await expect(edit(page).submit).toHaveAccessibleDescription(SUSPENDED)
  await look(page, WIDTHS)
})

test('저장 중에 나갔다가 다시 연 수정에서 앞의 저장이 403이면 권한을 확인하고 돌아와 알리고, 공지 관리가 없어졌으면 첫 화면으로 간다', async ({
  page,
  server,
}) => {
  const open = () => openAsCoach(page, server, ['schedule_read', 'notice_read', 'notice_manage'], { path: DETAIL })
  const first = await waitForSave(page, server, () => accessDenied, open)
  first.held.release()
  await expect(toast(page, DENIED)).toBeVisible()
  await expect(page).toHaveURL(EDIT)
  await expectValues(page, EDITED)
  await expect(problem(page)).toHaveCount(0)

  await page.reload()
  const second = await waitForSave(page, server, () => accessDenied, open)
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('coach', ['schedule_read', 'notice_read']), version: 2 }]))
  second.held.release()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(toast(page, DENIED)).toHaveCount(0)
})

test('기다리지 않은 거절은 나중에 연 수정에 나오지 않고, 다시 보낸 저장이 끝나도 앞의 거절을 알리지 않는다', async ({ page, server }) => {
  // 다른 화면에 있는 동안 거절됐다.
  const { fake, held } = await leaveWhileSaving(page, server, () => reject(400, 'INVALID_INPUT'))
  held.release()
  await expect(parts(page).name).toHaveText(N2.title)
  await page.waitForTimeout(300)
  await parts(page).edit.click()
  await expectValues(page, N2)
  await expect(problem(page)).toHaveCount(0)
  // 이 화면에서 거절된 뒤 다시 저장하고, 끝나기를 기다린다.
  await change(page)
  await edit(page).submit.click()
  await expect(problem(page)).toBeVisible()
  fake.answers.save = fake.save
  await pressSettles(page)
  const again = server.hold('n2')
  await edit(page).submit.click()
  await again.arrived
  await edit(page).cancelLink.click()
  await leaveTo(page, parts(page).name, '처리 중인 일이 있어요')
  await parts(page).edit.click()
  await expect(page.getByRole('main')).toHaveText(`공지 수정${WAITING}`)
  again.release()
  await expectValues(page, EDITED)
  await expect(edit(page).submit).toHaveAccessibleDescription(NO_CHANGE)
  await expect(problem(page)).toHaveCount(0)
})

test('결과를 모르는 수정이 있는 공지가 지워지면 목록 위의 안내도 끝난다', async ({ page, server }) => {
  const fake = await loseEdit(page, server)
  const { lostSave, list } = parts(page)
  await parts(page).remove.click()
  const ask = page.getByRole('dialog', { name: '이 공지를 삭제할까요?' })
  await drawn(ask)
  await ask.getByRole('button', { name: '삭제', exact: true }).click()
  await expect(page).toHaveURL(LIST)
  await expect(parts(page).rows).toHaveCount(3)
  await expect(lostSave(page.getByRole('main'))).toHaveCount(0)

  // 다른 사람이 지운 것을 열어 보고 알았을 때도 같다.
  await page.reload()
  const other = await loseEdit(page, server)
  await move(page, LIST)
  await expect(lostSave(list)).toBeVisible()
  other.remove('n2')
  await lostSave(list).getByRole('link', { name: '공지 보기' }).click()
  await expect(parts(page).gone).toBeVisible()
  await expect(lostSave(page.getByRole('main'))).toHaveCount(0)
  expect(fake.erased()).toHaveLength(1)
})

test('거절되면 권한을 확인하고 고치던 것과 함께 돌아오고, 공지 관리가 없어졌으면 첫 화면으로 간다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.save = accessDenied
  await openAsCoach(page, server, ['schedule_read', 'notice_read', 'notice_manage'], { path: EDIT })
  await change(page)
  await edit(page).submit.click()
  await expect(toast(page, DENIED)).toBeVisible()
  await expect(page).toHaveURL(EDIT)
  await expectValues(page, EDITED)
  // 저장되지 않은 것이 확실하므로 확인하라고 하지 않는다.
  await expect(edit(page).again).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize(PC)
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('coach', ['schedule_read', 'notice_read']), version: 2 }]))
  await pressSettles(page)
  await edit(page).submit.click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(toast(page, '맡은 업무가 바뀌어 첫 화면으로 왔어요')).toBeVisible()
  await move(page, EDIT)
  await expect(page.getByRole('main')).toContainText('볼 수 없는 화면이에요')
  await expect(page.locator('body')).not.toContainText('2027-02-10')
  await move(page, DETAIL)
  await expect(parts(page).name).toHaveText(N2.title)
  await expect(parts(page).lostSave(page.getByRole('main'))).toHaveCount(0)
  await expect(parts(page).edit).toHaveCount(0)
})

test('거절돼 돌아온 화면을 떠나면 고치던 것은 남지 않는다. 공지를 읽지 못해 채우지 못했어도 같다', async ({ page, server }) => {
  const fake = serveNotices(server)
  const { detail, name } = parts(page)
  const NOT_READ = '공지를 불러오지 못했어요'

  /** 고쳐 저장하고, 권한으로 거절돼 돌아온다. 돌아온 화면이 공지를 읽지 못하면 칸이 없다. */
  async function saveDenied(readsAgain: boolean) {
    await expectValues(page, N2)
    await change(page)
    fake.answers.save = accessDenied
    if (!readsAgain) fake.answers.detail = unavailable
    await pressSettles(page)
    await edit(page).submit.click()
    await expect(toast(page, DENIED)).toBeVisible()
    if (readsAgain) await expectValues(page, EDITED)
    else await expect(page.getByRole('main')).toContainText(NOT_READ)
    fake.answers.detail = null
  }

  await openAsHead(page, server, { path: DETAIL })
  for (const readsAgain of [true, false]) {
    await parts(page).edit.click()
    await saveDenied(readsAgain)
    void move(page, DETAIL)
    if (readsAgain) await leaveTo(page, name, '입력한 내용이 사라져요')
    await expect(page).toHaveURL(DETAIL)
    await expect(name).toHaveText(N2.title)
    await expect(parts(page).lostSave(detail)).toHaveCount(0)
  }
  await parts(page).edit.click()

  // 떠나지 않고 다시 읽으면 고치던 것을 채운다.
  await saveDenied(false)
  await page.getByRole('main').getByRole('button', { name: '다시 시도' }).click()
  await expectValues(page, EDITED)
  await expect(edit(page).again).toHaveCount(0)
  await expect(edit(page).submit).not.toHaveAttribute('aria-disabled')
})

test('결과를 모르는 수정은 다시 연 화면이 공지를 읽지 못한 채 떠나도 남는다', async ({ page, server }) => {
  const fake = await loseEdit(page, server)
  fake.answers.detail = unavailable
  await parts(page).edit.click()
  await expect(page.getByRole('main')).toContainText('공지를 불러오지 못했어요')
  fake.answers.detail = null
  await move(page, LIST)
  await expect(parts(page).lostSave(parts(page).list)).toBeVisible()
  await parts(page).row(N2.title).click()
  await expect(parts(page).lostSave(parts(page).detail)).toHaveText(LOST_TEXT)
  await parts(page).edit.click()
  await expect(edit(page).again).toHaveText(AGAIN)
  await expectValues(page, EDITED)
})

test('AW-41 edit-now-suspended: 저장하는 사이 정지됐으면 고친 것을 남기고 막으며, 모르면 다시 확인하게 한다', async ({ page, server }) => {
  const fake = serveNotices(server)
  fake.answers.save = stateChanged
  await openAsHead(page, server, { path: EDIT })
  await change(page)
  // 정지도 삭제도 아니면 그대로 다시 저장할 수 있다.
  await edit(page).submit.click()
  await expect(problem(page)).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await expect(edit(page).submit).not.toHaveAttribute('aria-disabled', 'true')
  await pressSettles(page)
  server.always('centers', unavailable)
  await edit(page).submit.click()
  await expect(problem(page)).toHaveText('센터 상태를 확인하지 못했어요저장하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인')
  await expect(edit(page).submit).toHaveAccessibleDescription('센터 상태를 확인하지 못했어요')
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await expectReasonStays(page, '센터 상태를 확인하지 못했어요', edit(page).submit)
  }
  suspend(server)
  await button(page, '다시 확인').click()
  await expect(problem(page)).toHaveText(
    '그사이 센터가 정지됐어요저장하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 저장해 주세요.',
  )
  await expect(edit(page).submit).toHaveAccessibleDescription(SUSPENDED)
  await expectValues(page, EDITED)
  await look(page, WIDTHS)
  expect(fake.saved('n2')).toHaveLength(2)
})

test('지워졌는지 다 읽기 전에는 정지됐다고 하지 않는다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsHead(page, server, { path: EDIT })
  await change(page)
  fake.remove('n2')
  suspend(server)
  fake.answers.save = (route) => {
    held = server.hold('n2')
    return stateChanged(route)
  }
  let held: ReturnType<FakeAuth['hold']> | undefined
  await edit(page).submit.click()
  await expect(page.getByText(SUSPENDED)).toBeVisible()
  await held!.arrived
  await expect(problem(page)).toHaveText('센터 상태를 확인하고 있어요저장하지 않았어요.')
  held!.release()
  await expect(parts(page).gone).toBeVisible()
  await expect(page).toHaveURL(LIST)
})

test('AW-41 edit-suspended, edit-denied: 정지 센터의 직원은 보기만 하고, 결과를 모르던 수정을 다시 저장하라고 하지 않는다', async ({ page, server }) => {
  const fake = await loseEdit(page, server)
  suspend(server)
  server.next('n1', accessDenied)
  await parts(page).row('센터 이용 안내').click()
  await expect(page.getByText(SUSPENDED)).toBeVisible()
  await move(page, DETAIL)
  await expect(parts(page).lostSave(parts(page).detail)).toHaveText(`${LOST}고치던 내용은 남아 있어요.`)
  await look(page, WIDTHS)
  await move(page, EDIT)
  await expect(edit(page).again).toHaveText('고치던 내용을 다시 채웠어요지금 저장된 내용과 다른 곳이 있어요.')
  await expectValues(page, EDITED)
  await expect(edit(page).submit).toHaveAccessibleDescription(SUSPENDED)
  await edit(page).submit.click({ force: true })
  await look(page, WIDTHS)
  expect(fake.saved('n2')).toHaveLength(1)
})

test('공지 관리가 없는 코치는 수정 주소를 열 수 없고, 앱 관리자는 정지 센터에서도 사유 없이 고친다', async ({ page, server }) => {
  const fake = serveNotices(server)
  await openAsCoach(page, server, ['schedule_read', 'notice_read'], { path: EDIT })
  await expect(page.getByRole('main')).toContainText('볼 수 없는 화면이에요')
  expect(server.calls()).not.toContain('n2')
  await openAsAppAdminInCenter(page, server, { path: EDIT, suspended: true })
  await change(page)
  await edit(page).submit.click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.saved('n2')).toEqual([{ ...EDITED, isPinned: true, requestId: REQUEST_ID }])
})

test('상세의 수정을 이어 눌러도 다시 채운 수정이 저장되지 않고, 저장을 이어 눌러도 한 번만 저장되고 지워지지 않는다', async ({ page, server }) => {
  const fake = await loseEdit(page, server)
  // 수정, 저장, 삭제를 같은 자리에 둔다.
  await page.addStyleTag({
    content:
      'a[href$="/edit"], main button[type=submit], main [aria-label="공지 상세"] button { position: fixed !important; left: 700px; top: 320px; width: 150px; height: 44px; z-index: 60 }',
  })
  await page.addStyleTag({ content: 'main [aria-label="공지 상세"] button { z-index: 30 !important }' })
  const press = async (times: number) => {
    for (let time = 0; time < times; time += 1) {
      await page.mouse.click(775, 342)
      await page.waitForTimeout(100)
    }
  }
  // 똑같은 것을 다시 보내지 않는 1초가 지나, 이어 누른 것을 받지 않는 규칙만 남는다.
  await pressSettles(page)
  await press(4)
  await expect(edit(page).again).toBeVisible()
  await page.waitForTimeout(300)
  expect(fake.saved('n2')).toHaveLength(1)
  await handStops(page)
  await press(6)
  await expect(toast(page, TOAST)).toBeVisible()
  await page.waitForTimeout(500)
  expect(fake.saved('n2')).toHaveLength(2)
  expect(fake.erased()).toEqual([])
})
