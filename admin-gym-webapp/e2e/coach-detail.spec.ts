import type { Locator, Page } from '@playwright/test'
import type { AdminCentersSuccess, Coach, CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed } from './fake/auth'
import { holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, logOut, move, watchFor } from './fake/frame'
import { button, loginId, password, PASSWORD } from './fake/login'
import { drawn, handStops, pressSettles } from './fake/press'
import { openAsAppAdminInCenter, openAsHead } from './fake/session'
import {
  ack,
  box,
  closeSecret,
  COACHES,
  COACHES_PATH,
  coachOf,
  detailParts,
  detailPath,
  detailTitle,
  listTitle,
  makeCoach,
  NEW_PATH,
  passwordOf,
  rows,
  secret,
  serveCoaches,
} from './fake/staff'
import { ALL_WIDTHS, expect, expectDetailState, expectReasonInView, look, SIZES, test } from './fake/test'

// AW-53 코치 상세와 권한, 초기화, 비활성화, 재활성화(작업 6-2). 이어 누르기는 dialog-press.spec.ts에도 있다.
test.use({ workScreens: true })

const WIDTHS = [...ALL_WIDTHS, 599, 600, 1023]
/** 활성이고 수업 관리까지 맡은 코치 */
const ON = 'example-coach-2'
/** 비활성이고 처음의 넷만 맡은 코치 */
const OFF = 'example-coach-3'
const R = expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string
const PICKED = ['schedule_read', 'roster_read', 'attendance_write', 'class_manage', 'notice_read']
const START = PICKED.filter((id) => id !== 'class_manage')
const NEXT = '임시 비밀번호는 바로 다음 창에서 한 번만 보여요. 본인이 맞는지 확인한 뒤 직접 전달해 주세요.'
const REASON = '이 센터의 최고 관리자와 앱 관리자가 볼 수 있어요.개인정보와 비밀번호는 적지 마세요.'
const CHANGED = '그사이 코치 계정이 바뀌었어요바꾸지 않았어요. 돌아가면 코치 정보를 다시 읽어요.'
const REVERTED = '그사이 코치 계정이 바뀌어 고른 업무를 되돌렸어요'
const SAVE_LOST = '저장됐는지 확인하지 못했어요. 다시 저장하지 마세요.'
const RESET_LOST =
  '초기화됐는지 확인하지 못했어요. 다시 초기화하지 마세요. 코치가 지금 비밀번호로 로그인되는지 먼저 확인해 주세요. 로그인되는데도 초기화해야 하면 브라우저를 새로고침한 뒤 다시 해 주세요.'
const RETRY = '바뀌지 않았으면 브라우저를 새로고침한 뒤 다시 해 주세요.'
const OFF_LOST = `비활성화됐는지 확인하지 못했어요. 다시 비활성화하지 마세요. 다시 읽어서 상태를 확인해 주세요. ${RETRY}`
const SUSPENDED = '센터 정지 중에는 조회만 할 수 있어요'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const suspendedNow = succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended', statusVersion: 2 }])
const members = (page: Page) => page.getByRole('heading', { name: '회원 목록', level: 1 })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const runIn = (dialog: Locator, name: string) => dialog.getByRole('button', { name, exact: true })
const isBlocked = (it: Locator) => expect(it).toHaveAttribute('aria-disabled', 'true')
const isOpen = (it: Locator) => expect(it).not.toHaveAttribute('aria-disabled')

const unseen = (page: Page) => page.getByRole('alert').filter({ hasText: '임시 비밀번호를 보여 드리지 못했어요' })
/** 이 코치의 동작이 끝났다고 답하는 X8 */
const doneOf = (loginId: string) =>
  succeed<CommandResultSuccess>({ state: 'DONE', result: { accountId: `account-${loginId}` } })

/** 새로고침하지 않고 로그아웃했다가 같은 계정으로 다시 로그인해 코치 목록을 연다. */
async function logInAgain(page: Page) {
  await logOut(page)
  await loginId(page).fill(HEAD.loginId)
  await password(page).fill(PASSWORD)
  await button(page, '로그인').click()
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await move(page, COACHES_PATH)
  await expect(rows(page).first()).toBeVisible()
}

/** 여는 버튼을 누르고 창이 나온 뒤 실행까지 누른다. */
async function go(opener: Locator, dialog: Locator, name: string) {
  await opener.click()
  await drawn(dialog)
  await runIn(dialog, name).click()
}

test.describe('상세', () => {
  test('AW-53 detail: 목록에서 고르면 열리고, 바꾼 것이 없으면 저장할 수 없다', async ({ page, server }) => {
    serveCoaches(server)
    await openAsHead(page, server, { path: COACHES_PATH })
    await rows(page).filter({ hasText: ON }).click()
    await expect(page).toHaveURL(detailPath(ON))
    const { form, submit, undo, reset, off } = detailParts(page)
    await expect(detailTitle(page, ON)).toBeFocused()
    await expect(rows(page).getByRole('link', { name: ON, exact: true })).toHaveAttribute('aria-current', 'true')
    await expect(page.getByRole('region', { name: '코치 상세' })).toContainText(`${ON}활성`)
    await expect(form).toContainText('맡길 업무5개 고름')
    await expect(form.getByRole('checkbox', { checked: true })).toHaveCount(5)
    await expect(form.getByText('추가')).toHaveCount(0)
    await expect(submit).toHaveText('권한 저장')
    await isBlocked(submit)
    await expect(submit).toHaveAccessibleDescription('바꾼 권한이 없어요.')
    await isBlocked(undo)
    await expect(reset).toHaveAccessibleDescription('코치가 비밀번호를 잊었을 때 임시 비밀번호를 새로 만들어요.')
    await expect(off).toHaveAccessibleDescription('비활성화하면 바로 로그아웃되고 로그인할 수 없어요.')
    // Enter로도 내지 못한다.
    await box(page, '회원 조회').press('Enter')
    await submit.click({ force: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await look(page, WIDTHS)

    await page.setViewportSize({ width: 360, height: 760 })
    await expect(listTitle(page)).toBeHidden()
    await page.getByRole('banner').getByRole('link', { name: '코치 목록으로' }).click()
    await expect(page).toHaveURL(COACHES_PATH)
    await expect(rows(page)).toHaveCount(4)
  })

  test('AW-53 detail-loading, detail-error: 읽지 못하면 다시 시도하고, 다시 읽다 실패하면 내용은 두고 넷을 막는다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.detail = unavailable
    const held = server.hold(`account-${ON}`)
    await openAsHead(page, server, { path: detailPath(ON) })
    await expect(page.getByText('코치 정보를 불러오고 있어요')).toBeVisible()
    await expectDetailState(page, '코치 정보를 불러오고 있어요')
    await look(page)
    held.release()
    await expect(page.getByText('코치 정보를 불러오지 못했어요')).toBeVisible()
    await expectDetailState(page, '코치 정보를 불러오지 못했어요')
    await expect(detailParts(page).form).toHaveCount(0)
    await look(page, WIDTHS)
    fake.answers.detail = fake.usual.detail
    await button(page, '다시 시도').click()
    await expect(detailTitle(page, ON)).toBeFocused()

    const { submit, reset, off, reread } = detailParts(page)
    await box(page, '회원 조회').check()
    fake.answers.detail = unavailable
    await box(page, '회원 조회').uncheck()
    await reread.click()
    await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
    await box(page, '회원 조회').check()
    for (const it of [submit, reset, off]) {
      await isBlocked(it)
      await expect(it).toHaveAccessibleDescription(/새로 읽지 못했어요/)
    }
    await expectReasonInView(page, '새로 읽지 못했어요.')
    await look(page)
    // 그대로면 고른 것이 남고 다시 열린다.
    fake.answers.detail = fake.usual.detail
    await button(page, '다시 시도').click()
    await isOpen(submit)
    await expect(box(page, '회원 조회')).toBeChecked()
  })

  test('AW-53 detail-missing: 없는 계정과 자기 계정은 똑같이 볼 수 없다고 하고 목록으로 보낸다', async ({ page, server }) => {
    serveCoaches(server)
    for (const [id, answer] of [
      ['account-nobody', reject(403, 'ACCESS_DENIED')],
      [HEAD.accountId, reject(403, 'ACCESS_DENIED')],
      ['not-an-id', reject(400, 'INVALID_INPUT')],
    ] as const) {
      server.always(id, answer)
      await openAsHead(page, server, { path: `${COACHES_PATH}/${id}` })
      await expect(page.getByText('이 코치를 볼 수 없어요')).toBeVisible()
      await expect(page.getByText('코치 목록에서 다시 확인해 주세요.')).toBeVisible()
      await expect(page).toHaveURL(`${COACHES_PATH}/${id}`)
      await expect(rows(page)).toHaveCount(4)
      await expect(detailParts(page).form).toHaveCount(0)
      expect(server.bodies(id).length).toBeLessThanOrEqual(2)
      server.forget()
    }
    await expectDetailState(page, '이 코치를 볼 수 없어요')
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('link', { name: '코치 목록으로' }).click()
    await expect(listTitle(page)).toBeFocused()
  })

  test('AW-53 suspended: 정지 센터의 최고 관리자는 보기만 하고 아무것도 보내지 않는다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON), suspended: true })
    const { form, submit, undo, reset, off } = detailParts(page)
    for (const it of [submit, undo, reset, off]) {
      await isBlocked(it)
      await expect(it).toHaveAccessibleDescription(SUSPENDED)
      await it.click({ force: true })
    }
    await expect(box(page, '회원 조회')).toBeDisabled()
    await expect(box(page, '회원 조회')).toHaveAccessibleDescription(SUSPENDED)
    await expect(form.locator('[data-form-bar]')).toHaveText('되돌리기권한 저장')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await look(page, WIDTHS)
    await move(page, detailPath(OFF))
    await isBlocked(submit)
    await expect(submit).toHaveText('재활성화')
    for (const deed of ['permissions', 'reset', 'deactivate', 'reactivate'] as const) expect(fake.did(deed)).toEqual([])
  })
})

test.describe('권한 저장', () => {
  test('AW-53 edited, save: 달라진 줄에 표시하고, 바뀐 것만 확인받아 방금 읽은 버전과 함께 보낸다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { form, submit, undo, saving } = detailParts(page)
    await box(page, '예약 관리').check()
    await box(page, '수업 관리').uncheck()
    await expect(form).toContainText('6개 고름')
    await expect(form.getByText('추가', { exact: true })).toHaveCount(2)
    await expect(form.getByText('해제', { exact: true })).toHaveCount(1)
    await expect(box(page, '예약 관리')).toHaveAccessibleDescription('추가')
    await expect(box(page, '회원 조회')).toHaveAccessibleDescription('추가 예약 관리에 필요해요')
    await expect(box(page, '수업 관리')).toHaveAccessibleDescription('해제')
    await expect(form.locator('[data-form-bar]')).toHaveText('되돌리기권한 저장')
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })

    await undo.click()
    await isBlocked(submit)
    await expect(form).toContainText('5개 고름')
    await expect(form.getByText('추가', { exact: true })).toHaveCount(0)
    // 처음으로 돌아가면 바꾼 것이 없다.
    await box(page, '수업 관리').uncheck()
    await isOpen(submit)
    await box(page, '수업 관리').check()
    await isBlocked(submit)

    await box(page, '예약 관리').check()
    await box(page, '수업 관리').uncheck()
    await submit.click()
    await drawn(saving)
    await expect(saving).toHaveText(
      `코치 권한을 저장할까요?코치${ON}추가회원 조회예약 관리해제수업 관리저장하면로그아웃하지 않고 코치의 다음 조작부터 적용돼요.해제한 업무는 메뉴와 화면에서 보이지 않아요.닫기저장`,
    )
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.keyboard.press('Escape')
    await expect(submit).toBeFocused()
    expect(fake.did('permissions')).toEqual([])

    // 해제한 것이 없으면 해제한 업무를 말하지 않는다.
    await box(page, '수업 관리').check()
    await submit.click()
    await drawn(saving)
    await expect(saving.getByRole('listitem')).toHaveText(['로그아웃하지 않고 코치의 다음 조작부터 적용돼요.'])
    await page.keyboard.press('Escape')
    await box(page, '수업 관리').uncheck()
    await handStops(page)

    await go(submit, saving, '저장')
    await expect(toast(page, '코치 권한을 저장했어요')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(detailTitle(page, ON)).toBeFocused()
    await expect(form.getByText('추가', { exact: true })).toHaveCount(0)
    await expect(page.getByText(REVERTED)).toHaveCount(0)
    await expect(rows(page).filter({ hasText: ON })).toContainText('외 4개')
    const picked = ['schedule_read', 'roster_read', 'attendance_write', 'member_read', 'booking_manage', 'notice_read']
    expect(fake.did('permissions')).toEqual([{ expectedVersion: 1, permissions: picked, requestId: R }])

    // 이어서 한 번 더 고치면 새로 읽은 버전이 간다. 모두 풀 수도 있다.
    await isBlocked(submit)
    for (const name of ['수업 일정 조회', '회원 조회']) {
      await box(page, name).click()
      await button(page, '모두 해제').click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    await box(page, '공지 조회').uncheck()
    await go(submit, saving, '저장')
    await expect(rows(page).filter({ hasText: ON })).toContainText('맡은 업무 없음')
    expect(fake.did('permissions').at(-1)).toEqual({ expectedVersion: 2, permissions: [], requestId: R })
  })

  test('저장한 뒤 다시 읽지 못해도 저장된 것을 저장하지 않은 것으로 보이지 않는다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { form, submit, undo, saving } = detailParts(page)
    await box(page, '회원 조회').check()
    fake.answers.detail = unavailable
    await go(submit, saving, '저장')
    await expect(toast(page, '코치 권한을 저장했어요')).toBeVisible()
    await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
    await expect(box(page, '회원 조회')).toBeChecked()
    await expect(form.getByText('추가', { exact: true })).toHaveCount(0)
    await isBlocked(undo)
    // 지킬 것이 없으므로 나갈 때 묻지 않는다.
    await rows(page).filter({ hasText: 'example-coach-4' }).click()
    await expect(page).toHaveURL(detailPath('example-coach-4'))
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('다시 읽는 동안에는 업무를 고르거나 버튼을 누를 수 없다', async ({ page, server }) => {
    serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { reread, reset } = detailParts(page)
    const held = server.hold(`account-${ON}`)
    // 읽는 동안 보조 기술에서 숨겨지므로 자리로 누른다.
    const spots = await Promise.all([box(page, '회원 조회'), reset].map((it) => it.boundingBox()))
    await reread.click()
    await held.arrived
    for (const spot of spots) await page.mouse.click(spot!.x + spot!.width / 2, spot!.y + spot!.height / 2)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    held.release()
    await isOpen(reset)
    await expect(box(page, '회원 조회')).not.toBeChecked()
  })

  test('고치는 중에 다른 코치로 가거나 다시 읽으려 하면 묻고, 남기로 하면 고른 것이 그대로다', async ({ page, server }) => {
    // 맡은 업무가 같은 코치로 옮겨도 앞 코치에게서 고른 것이 따라가지 않는다.
    serveCoaches(server, [...COACHES, coachOf('example-coach-5', PICKED as Coach['permissions'])])
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, reread } = detailParts(page)
    const leaving = page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
    await box(page, '회원 조회').check()
    await rows(page).filter({ hasText: OFF }).click()
    await drawn(leaving)
    await button(page, '계속 입력하기').click()
    await expect(page).toHaveURL(detailPath(ON))
    await expect(box(page, '회원 조회')).toBeChecked()

    await reread.click()
    await drawn(leaving)
    await expect(leaving).toHaveText(
      '입력한 내용이 사라져요저장하지 않고 다시 읽으면 입력한 내용을 다시 불러올 수 없어요.계속 입력하기다시 읽기',
    )
    await leaving.getByRole('button', { name: '다시 읽기' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(box(page, '회원 조회')).not.toBeChecked()
    await expect(detailTitle(page, ON)).toBeFocused()

    await box(page, '회원 조회').check()
    await rows(page).filter({ hasText: OFF }).click()
    await leaveTo(page, detailTitle(page, OFF), '입력한 내용이 사라져요')
    await expect(submit).toHaveText('재활성화')
    await box(page, '회원 조회').check()
    await rows(page).filter({ hasText: 'example-coach-5' }).click()
    await leaveTo(page, detailTitle(page, 'example-coach-5'), '입력한 내용이 사라져요')
    await box(page, '회원 조회').check()
    await rows(page).filter({ hasText: ON }).click()
    await leaveTo(page, detailTitle(page, ON), '입력한 내용이 사라져요')
    await expect(box(page, '회원 조회')).not.toBeChecked()
    await isBlocked(submit)
    await box(page, '회원 조회').check()
    await page.goBack()
    await leaveTo(page, detailTitle(page, 'example-coach-5'), '입력한 내용이 사라져요')
    await expect(box(page, '회원 조회')).not.toBeChecked()
    await page.goForward()
    await expect(detailTitle(page, ON)).toBeVisible()
    await expect(box(page, '회원 조회')).not.toBeChecked()
  })

  test('AW-53 save-changed: 그사이 권한이 바뀌었으면 고른 것을 얹지 않고 되돌려 알리고, 다시 확인받는다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, saving } = detailParts(page)
    await box(page, '회원 조회').check()
    fake.change(ON, { permissions: ['notice_read'] })
    await go(submit, saving, '저장')
    await expect(saving.getByRole('alert')).toHaveText(CHANGED)
    // 창의 내용은 누른 때의 것이다.
    await expect(saving).toContainText('추가회원 조회')
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await runIn(saving, '돌아가기').click()
    await expect(page.getByRole('alert').filter({ hasText: REVERTED })).toHaveText(
      `${REVERTED}지금 맡은 업무를 확인하고 다시 골라 주세요.`,
    )
    await expect(detailTitle(page, ON)).toBeFocused()
    await expect(detailParts(page).form.getByRole('checkbox', { checked: true })).toHaveCount(1)
    await isBlocked(submit)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await box(page, '회원 조회').check()
    await expect(page.getByText(REVERTED)).toHaveCount(0)
    await go(submit, saving, '저장')
    await expect(toast(page, '코치 권한을 저장했어요')).toBeVisible()
    expect(fake.did('permissions').map(({ expectedVersion, permissions }) => [expectedVersion, permissions])).toEqual([
      [1, [...PICKED.slice(0, 4), 'member_read', 'notice_read']],
      [2, ['member_read', 'notice_read']],
    ])
  })

  test('창이 열린 사이 뒤에서 다시 읽어 코치가 바뀌어도, 확인한 내용과 그때의 버전을 보낸다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(OFF) })
    const { submit, saving, onning } = detailParts(page)
    // 다른 코치의 일이 끝나면 모든 코치를 다시 읽는다.
    const held = server.hold('reactivate')
    await go(submit, onning, '재활성화')
    await held.arrived
    await move(page, detailPath(ON))
    await handStops(page)
    await leaveTo(page, detailTitle(page, ON), '처리 중인 일이 있어요')
    await box(page, '회원 조회').check()
    await submit.click()
    await drawn(saving)
    fake.change(ON, { permissions: ['notice_read'] })
    const reread = page.waitForResponse((it) => it.url().endsWith(`/account-${ON}`))
    held.release()
    await (await reread).finished()
    await expect(saving).toContainText('추가회원 조회')
    await runIn(saving, '저장').click()
    await expect(saving.getByRole('alert')).toHaveText(CHANGED)
    expect(fake.did('permissions')).toEqual([
      { expectedVersion: 1, permissions: [...PICKED.slice(0, 4), 'member_read', 'notice_read'], requestId: R },
    ])
  })

  test('그사이 비밀번호만 초기화됐으면 고른 것이 남고, 비활성이 됐으면 비활성 화면으로 바뀐다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, saving, reset, off } = detailParts(page)
    await box(page, '회원 조회').check()
    fake.change(ON, {})
    await go(submit, saving, '저장')
    await expect(saving.getByRole('alert')).toHaveText(CHANGED)
    await runIn(saving, '돌아가기').click()
    await expect(box(page, '회원 조회')).toBeChecked()
    await expect(page.getByText(REVERTED)).toHaveCount(0)
    fake.change(ON, { active: false })
    await pressSettles(page)
    await go(submit, saving, '저장')
    await expect(saving.getByRole('alert')).toHaveText(CHANGED)
    await runIn(saving, '돌아가기').click()
    await expect(page.getByText(REVERTED)).toBeVisible()
    await expect(page.getByText('비활성 계정이라 로그인할 수 없어요')).toBeVisible()
    await expect(submit).toHaveText('재활성화')
    await expect(reset).toHaveCount(0)
    await expect(off).toHaveCount(0)
    expect(fake.did('permissions').map(({ expectedVersion }) => expectedVersion)).toEqual([1, 2])
  })

  test('409인데 코치가 그대로면 바뀌었다고 하지 않고, 고른 것을 남긴다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.permissions = reject(409, 'STATE_CHANGED')
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, saving } = detailParts(page)
    await box(page, '회원 조회').check()
    await go(submit, saving, '저장')
    await expect(saving.getByRole('alert')).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await runIn(saving, '돌아가기').click()
    await expect(box(page, '회원 조회')).toBeChecked()
    await isOpen(submit)
  })

  test('AW-53 save-unknown: 저장만 막고, 다시 읽어 버전이 오른 것을 알면 고른 것과 관계없이 다시 연다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.permissions = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, saving, reset, off } = detailParts(page)
    await box(page, '회원 조회').check()
    await go(submit, saving, '저장')
    await expect(saving.getByRole('alert')).toHaveText(
      '저장됐는지 확인하지 못했어요다시 저장하지 마세요. 코치 정보를 다시 읽어서 권한이 바뀌었는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    expect(server.bodies('commandResult').at(-1)).toMatchObject({
      operation: 'replace_coach_permissions',
      centerId: 'c1',
      input: { accountId: `account-${ON}`, expectedVersion: 1, permissions: [...PICKED.slice(0, 4), 'member_read', 'notice_read'] },
    })
    await look(page, WIDTHS)
    await runIn(saving, '돌아가기').click()
    const lost = page.getByRole('alert').filter({ hasText: SAVE_LOST })
    await expect(lost).toHaveText(`${SAVE_LOST}다시 읽어서 권한이 바뀌었는지 확인해 주세요. ${RETRY}다시 읽기`)
    await isBlocked(submit)
    await expect(submit).toHaveAccessibleDescription(new RegExp(SAVE_LOST))
    await isOpen(reset)
    await isOpen(off)
    await look(page, WIDTHS)

    // 다시 읽어도 그대로면 아직 모른다. 다른 화면에 다녀와도 막혀 있다.
    await page.setViewportSize({ width: 1440, height: 900 })
    await lost.getByRole('button', { name: '다시 읽기' }).click()
    await expect(detailTitle(page, ON)).toBeFocused()
    await isBlocked(submit)
    await rows(page).filter({ hasText: OFF }).click()
    await leaveTo(page, detailTitle(page, OFF), '입력한 내용이 사라져요')
    await isOpen(submit)
    await rows(page).filter({ hasText: ON }).click()
    await expect(lost).toBeVisible()
    await box(page, '회원 조회').check()
    await isBlocked(submit)

    // 저장돼 있었다. 다시 읽으면 바뀐 권한이 보이고, 이어서 고칠 수 있다.
    fake.change(ON, { permissions: ['member_read', 'notice_read'] })
    fake.answers.permissions = fake.usual.permissions
    await lost.getByRole('button', { name: '다시 읽기' }).click()
    await expect(lost).toHaveCount(0)
    await box(page, '수업 일정 조회').check()
    await go(submit, saving, '저장')
    await expect(toast(page, '코치 권한을 저장했어요')).toBeVisible()
    expect(fake.did('permissions').map(({ expectedVersion }) => expectedVersion)).toEqual([1, 2])
  })
})

test.describe('초기화', () => {
  test('AW-53 reset: 결과를 확인받고 임시 비밀번호를 한 번 보이며, 고르던 업무는 남는다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { reset, resetting } = detailParts(page)
    await box(page, '회원 조회').check()
    await reset.click()
    await drawn(resetting)
    await expect(resetting).toHaveText(
      `비밀번호를 초기화할까요?코치${ON}초기화하면지금 비밀번호와 전에 만든 임시 비밀번호는 바로 못 쓰게 돼요.로그인한 모든 기기에서 로그아웃돼요.${NEXT}닫기초기화`,
    )
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await runIn(resetting, '초기화').click()
    await expect(secret(page)).toContainText(`아이디${ON}임시 비밀번호${passwordOf(1)}`)
    await look(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await closeSecret(page)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(detailTitle(page, ON)).toBeFocused()
    await expect(box(page, '회원 조회')).toBeChecked()
    expect(await page.content()).not.toContain(passwordOf(1))
    expect(fake.did('reset')).toEqual([{ expectedVersion: 1, requestId: R }])

    // 이어서 저장하면 초기화로 오른 버전이 간다.
    const { submit, saving } = detailParts(page)
    await go(submit, saving, '저장')
    await expect(toast(page, '코치 권한을 저장했어요')).toBeVisible()
    expect(fake.did('permissions')[0]!.expectedVersion).toBe(2)
  })

  test('임시 비밀번호 창을 두고 다른 코치로 가면 버리고, 그 코치의 화면에 나오지 않는다', async ({ page, server }) => {
    serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(OFF) })
    await rows(page).filter({ hasText: ON }).click()
    const { reset, resetting } = detailParts(page)
    for (const [serial, acked] of [false, true].entries()) {
      await go(reset, resetting, '초기화')
      await drawn(secret(page))
      if (acked) await ack(page).check()
      await page.goBack()
      if (!acked) await leaveTo(page, detailTitle(page, OFF))
      await expect(detailTitle(page, OFF)).toBeFocused()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(await page.content()).not.toContain(passwordOf(serial + 1))
      await page.goForward()
      await expect(detailTitle(page, ON)).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page.getByText('임시 비밀번호를 보여 드리지 못했어요')).toHaveCount(0)
      await pressSettles(page)
    }
  })

  test('고르던 업무가 있으면 체크하지 않고 나갈 때 그것도 사라진다고 알린다', async ({ page, server }) => {
    serveCoaches(server)
    await openAsHead(page, server, { path: COACHES_PATH })
    await rows(page).filter({ hasText: ON }).click()
    const { reset, resetting } = detailParts(page)
    const leaving = page.getByRole('dialog', { name: '임시 비밀번호가 사라져요' })
    await box(page, '회원 조회').check()
    await go(reset, resetting, '초기화')
    await drawn(secret(page))
    await page.goBack()
    await drawn(leaving)
    await expect(leaving).toContainText('새로 만들어야 해요.따로 입력하던 내용은 사라져요.')
    await look(page, WIDTHS)
    await button(page, '계속 보기').click()
    await expect(secret(page)).toContainText(passwordOf(1))
    // 체크했으면 비밀번호는 묻지 않지만 고르던 업무는 묻는다.
    await ack(page).check()
    await page.goBack()
    await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('AW-53 reset-unknown: 초기화만 막고, 다시 읽어 계정이 바뀐 것을 알면 까닭을 말하고 다시 연다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.reset = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, reset, off, reread, resetting } = detailParts(page)
    await go(reset, resetting, '초기화')
    await expect(resetting.getByRole('alert')).toHaveText(
      '초기화됐는지 확인하지 못했어요다시 초기화하지 마세요. 코치가 지금 비밀번호로 로그인되는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await runIn(resetting, '돌아가기').click()
    await isBlocked(reset)
    await expect(reset).toHaveAccessibleDescription(RESET_LOST)
    await isOpen(off)
    await box(page, '회원 조회').check()
    await isOpen(submit)
    await box(page, '회원 조회').uncheck()
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    // 다시 읽어도 버전이 그대로면 막혀 있고, 다른 코치는 초기화할 수 있다.
    await reread.click()
    await isBlocked(reset)
    await rows(page).filter({ hasText: 'example-coach-4' }).click()
    await expect(detailTitle(page, 'example-coach-4')).toBeVisible()
    await isOpen(reset)
    await rows(page).filter({ hasText: ON }).click()
    await expect(reset).toHaveAccessibleDescription(RESET_LOST)

    fake.change(ON, {})
    fake.answers.reset = fake.usual.reset
    await reread.click()
    await isOpen(reset)
    await expect(reset).toHaveAccessibleDescription(
      '앞서 보낸 초기화가 됐을 수 있어요. 코치가 지금 비밀번호로 로그인하지 못할 때만 다시 초기화해 주세요.',
    )
    await look(page, WIDTHS)
    await go(reset, resetting, '초기화')
    await expect(secret(page)).toContainText(passwordOf(1))
    await closeSecret(page)
    await expect(reset).toHaveAccessibleDescription('코치가 비밀번호를 잊었을 때 임시 비밀번호를 새로 만들어요.')
    expect(fake.did('reset').map(({ expectedVersion }) => expectedVersion)).toEqual([1, 2])
  })

  test('응답이 끊겨 서버에 물어 안 초기화와, 하는 중에 떠난 초기화는 비밀번호 없이 한 번 더 초기화하라고 알린다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.reset = async (route) => {
      fake.change(ON, {})
      await disconnect(route)
    }
    server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { accountId: `account-${ON}` } }))
    await openAsHead(page, server, { path: detailPath(ON) })
    const { reset, resetting } = detailParts(page)
    const text = `임시 비밀번호를 보여 드리지 못했어요“${ON}” 비밀번호는 초기화했어요. 임시 비밀번호는 다시 볼 수 없으니, 한 번 더 초기화해서 전달해 주세요.확인했어요`
    await go(reset, resetting, '초기화')
    await expect(toast(page, '비밀번호를 초기화했어요')).toBeVisible()
    await expect(unseen(page)).toHaveText(text)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 360, height: 760 })
    await unseen(page).getByRole('button', { name: '확인했어요' }).click()
    await expect(unseen(page)).toHaveCount(0)
    await expect(detailTitle(page, ON)).toBeFocused()

    fake.answers.reset = fake.usual.reset
    await pressSettles(page)
    const shown = await watchFor(page, passwordOf(1))
    const held = server.hold('reset')
    await go(reset, resetting, '초기화')
    await held.arrived
    await move(page, '/centers/c1/members')
    await handStops(page)
    await leaveTo(page, members(page), '처리 중인 일이 있어요')
    held.release()
    await move(page, detailPath(ON))
    await expect(unseen(page)).toHaveText(text)
    // 한 번 더 초기화해 보이면 안내를 거둔다.
    await isOpen(reset)
    await pressSettles(page)
    await go(reset, resetting, '초기화')
    await expect(secret(page)).toContainText(passwordOf(2))
    await closeSecret(page)
    await expect(unseen(page)).toHaveCount(0)
    expect(await shown()).toBe(0)
  })
})

test.describe('비활성화와 재활성화', () => {
  test('AW-53 off: 고친 권한이 있으면 먼저 묻고, 비활성화하면 비활성 화면이 되고 목록도 바뀐다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, reset, off, offing } = detailParts(page)
    const leaving = page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
    await box(page, '회원 조회').check()
    await off.click()
    await drawn(leaving)
    await button(page, '계속 입력하기').click()
    await expect(offing).toHaveCount(0)
    await expect(box(page, '회원 조회')).toBeChecked()
    await handStops(page)
    await off.click()
    await drawn(leaving)
    await expect(leaving).toHaveText(
      '입력한 내용이 사라져요계속하면 고르던 업무는 저장되지 않아요. 비활성화할지는 다음 창에서 한 번 더 물어요.계속 입력하기계속하기',
    )
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await button(page, '계속하기').click()
    await drawn(offing)
    await expect(leaving).toHaveCount(0)
    await expect(offing).toHaveText(
      `코치 계정을 비활성화할까요?코치${ON}비활성화하면바로 로그아웃되고 로그인할 수 없어요.이 코치가 처리한 기록은 그대로 남아요.다시 쓰려면 권한을 확인하고 재활성화해야 해요.닫기비활성화`,
    )
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    // 닫으면 초점이 화면 안에 있고, 버리기로 한 것은 돌아오지 않는다.
    await page.keyboard.press('Escape')
    await expect(offing).toHaveCount(0)
    await expect(page.locator(':focus')).toHaveCount(1)
    await expect(box(page, '회원 조회')).not.toBeChecked()

    await handStops(page)
    await go(off, offing, '비활성화')
    await expect(toast(page, '코치 계정을 비활성화했어요')).toBeVisible()
    await expect(page.getByText('비활성 계정이라 로그인할 수 없어요')).toBeVisible()
    await expect(detailTitle(page, ON)).toBeFocused()
    await expect(submit).toHaveText('재활성화')
    await expect(reset).toHaveCount(0)
    await expect(off).toHaveCount(0)
    await expect(rows(page).filter({ hasText: ON })).toContainText('비활성')
    await expect(page.getByText(REVERTED)).toHaveCount(0)
    expect(fake.did('deactivate')).toEqual([{ expectedVersion: 1, requestId: R }])
  })

  test('비활성화의 결과를 모르면 비활성화만 막고, 다시 읽어 비활성이면 비활성 화면이 된다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.deactivate = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { reset, off, offing, reread } = detailParts(page)
    await go(off, offing, '비활성화')
    await expect(offing.getByRole('alert')).toHaveText(
      '비활성화됐는지 확인하지 못했어요다시 비활성화하지 마세요. 코치 정보를 다시 읽어서 상태를 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    await runIn(offing, '돌아가기').click()
    await isBlocked(off)
    await expect(off).toHaveAccessibleDescription(OFF_LOST)
    await isOpen(reset)
    await look(page, WIDTHS)
    fake.change(ON, { active: false })
    await reread.click()
    await expect(page.getByText('비활성 계정이라 로그인할 수 없어요')).toBeVisible()
    await expect(off).toHaveCount(0)
  })

  test('AW-53 inactive, on: 권한을 바꾸지 않아도 재활성화하고, 임시 비밀번호를 보인다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    await openAsHead(page, server, { path: detailPath(OFF) })
    const { form, submit, onning, reset } = detailParts(page)
    await expect(page.getByText('맡길 업무를 다시 확인하고 재활성화해 주세요. 임시 비밀번호를 새로 만들어요.')).toBeVisible()
    await isOpen(submit)
    await expect(submit).toHaveAccessibleDescription('바꾼 권한이 없어요. 그대로 재활성화할 수 있어요.')
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await submit.click()
    await drawn(onning)
    const effects = `재활성화하면예전 비밀번호로는 로그인할 수 없어요.${NEXT}코치는 로그인할 때 새 비밀번호를 정해야 해요.닫기재활성화`
    const names = '수업 일정 조회수업 참석자 명단 조회출석 체크공지 조회'
    await expect(onning).toHaveText(`코치 계정을 재활성화할까요?코치${OFF}맡길 업무${names}${effects}`)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.keyboard.press('Escape')
    await box(page, '회원 조회').check()
    await submit.click()
    await drawn(onning)
    await expect(onning).toContainText('공지 조회추가회원 조회재활성화하면')
    await runIn(onning, '재활성화').click()
    await expect(secret(page)).toContainText(passwordOf(1))
    await closeSecret(page)
    await expect(submit).toHaveText('권한 저장')
    await expect(reset).toBeVisible()
    await expect(form.getByText('추가', { exact: true })).toHaveCount(0)
    await expect(rows(page).filter({ hasText: OFF })).toContainText('외 3개활성')
    await expect(page.getByText(REVERTED)).toHaveCount(0)
    expect(fake.did('reactivate')).toEqual([
      { expectedVersion: 1, permissions: [...START.slice(0, 3), 'member_read', 'notice_read'], requestId: R },
    ])
  })

  test('재활성화의 결과를 모르면 다시 읽으라고 하고, 다시 읽어 활성이면 활성 화면이 된다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.reactivate = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: detailPath(OFF) })
    const { submit, onning, reset, resetting } = detailParts(page)
    await go(submit, onning, '재활성화')
    await expect(onning.getByRole('alert')).toContainText('재활성화됐는지 확인하지 못했어요다시 재활성화하지 마세요.')
    await runIn(onning, '돌아가기').click()
    const lost = page.getByRole('alert').filter({ hasText: `다시 읽어서 활성으로 바뀌었는지 확인해 주세요. ${RETRY}` })
    await expect(lost).toContainText('재활성화됐는지 확인하지 못했어요. 다시 재활성화하지 마세요.')
    await isBlocked(submit)
    await look(page, WIDTHS)
    fake.change(OFF, { active: true })
    await lost.getByRole('button', { name: '다시 읽기' }).click()
    await expect(lost).toHaveCount(0)
    await isOpen(reset)
    await expect(submit).toHaveText('권한 저장')
    // 보인 적 없는 임시 비밀번호가 있을 수 있다고 알린다. 초기화해서 보이면 거둔다.
    const maybeOn = page.getByRole('alert').filter({ hasText: '앞서 보낸 재활성화가 됐을 수 있어요' })
    await expect(maybeOn).toHaveText(
      '앞서 보낸 재활성화가 됐을 수 있어요임시 비밀번호는 보여 드리지 못했어요. 코치가 로그인하지 못하면 비밀번호를 초기화해서 전달해 주세요.',
    )
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await go(reset, resetting, '초기화')
    await expect(secret(page)).toContainText(passwordOf(1))
    await closeSecret(page)
    await expect(maybeOn).toHaveCount(0)
  })
})

test.describe('새 임시 비밀번호를 보인 뒤에 앞의 것이 끝난 것을 알아도 다시 초기화하라고 하지 않는다', () => {
  for (const how of ['다시 로그인', '네트워크 복구'] as const) {
    test(`재활성화의 결과를 모른 뒤 초기화함 (${how})`, async ({ page, server }) => {
      const fake = serveCoaches(server)
      // 서버는 처리했지만 응답이 오지 않았다.
      fake.answers.reactivate = async (route) => {
        fake.change(OFF, { active: true })
        await disconnect(route)
      }
      server.always('commandResult', how === '다시 로그인' ? UNKNOWN : unavailable)
      await openAsHead(page, server, { path: detailPath(OFF) })
      const { submit, onning, reset, resetting } = detailParts(page)
      await submit.click()
      await drawn(onning)
      if (how === '네트워크 복구') await holdClock(page)
      await runIn(onning, '재활성화').click()
      if (how === '네트워크 복구') {
        await passUntil(page, () => server.bodies('commandResult'), 6)
        await page.clock.resume()
      }
      await runIn(onning, '돌아가기').click()
      await handStops(page)
      await go(reset, resetting, '초기화')
      await expect(secret(page)).toContainText(passwordOf(1))
      await drawn(secret(page))
      await closeSecret(page)

      const asked = server.bodies('commandResult').length
      server.always('commandResult', doneOf(OFF))
      if (how === '다시 로그인') await logInAgain(page)
      else await page.evaluate(() => dispatchEvent(new Event('online')))
      await move(page, detailPath(OFF))
      await expect(reset).toHaveAccessibleDescription('코치가 비밀번호를 잊었을 때 임시 비밀번호를 새로 만들어요.')
      await expect(unseen(page)).toHaveCount(0)
      expect(server.bodies('commandResult')).toHaveLength(asked)
    })
  }

  test('초기화의 결과를 모른 뒤 비활성화하고 재활성화함', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.reset = async (route) => {
      fake.change(ON, {})
      await disconnect(route)
    }
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, onning, reset, resetting, off, offing } = detailParts(page)
    await go(reset, resetting, '초기화')
    await runIn(resetting, '돌아가기').click()
    await expect(reset).toHaveAccessibleDescription(/^앞서 보낸 초기화가 됐을 수 있어요/)
    await handStops(page)
    await go(off, offing, '비활성화')
    await expect(submit).toHaveText('재활성화')
    await handStops(page)
    await go(submit, onning, '재활성화')
    await closeSecret(page)
    server.always('commandResult', doneOf(ON))
    await logInAgain(page)
    await expect(unseen(page)).toHaveCount(0)
    expect(server.bodies('commandResult')).toHaveLength(1)
  })

  test('비활성화의 결과를 모른 뒤 재활성화하는 중에 떠났으면, 옛 비활성화가 끝난 것을 알아도 안내가 남는다', async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.deactivate = async (route) => {
      fake.change(ON, { active: false })
      await disconnect(route)
    }
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: detailPath(ON) })
    const { submit, onning, off, offing, reread } = detailParts(page)
    await go(off, offing, '비활성화')
    await runIn(offing, '돌아가기').click()
    await reread.click()
    await expect(submit).toHaveText('재활성화')
    await isOpen(submit)
    await handStops(page)
    const held = server.hold('reactivate')
    await go(submit, onning, '재활성화')
    await held.arrived
    await move(page, '/centers/c1/members')
    await leaveTo(page, members(page), '처리 중인 일이 있어요')
    held.release()
    await move(page, COACHES_PATH)
    await expect(unseen(page)).toContainText(`“${ON}” 계정은 재활성화했어요.`)
    // 이제 서버는 옛 비활성화가 끝났다고 답한다.
    server.always('commandResult', doneOf(ON))
    await logInAgain(page)
    await expect(unseen(page)).toContainText(`“${ON}” 계정은 재활성화했어요.`)
    await page.waitForTimeout(300)
    await expect(unseen(page)).toHaveCount(1)
    expect(server.bodies('commandResult')).toHaveLength(1)
  })

  test('생성의 결과를 모른 뒤 목록에서 찾아 초기화함', async ({ page, server }) => {
    const fake = serveCoaches(server)
    const MADE = 'example-coach-5'
    fake.answers.create = async (route) => {
      fake.add(coachOf(MADE))
      await disconnect(route)
    }
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: NEW_PATH })
    await makeCoach(page, MADE)
    await button(page, '돌아가기').click()
    await move(page, detailPath(MADE))
    await leaveTo(page, detailTitle(page, MADE), '입력한 내용이 사라져요')
    const { reset, resetting } = detailParts(page)
    await go(reset, resetting, '초기화')
    await closeSecret(page)
    server.always('commandResult', doneOf(MADE))
    await logInAgain(page)
    await expect(unseen(page)).toHaveCount(0)
    expect(server.bodies('commandResult')).toHaveLength(1)
  })
})

test.describe('앱 관리자', () => {
  test('저장, 초기화, 비활성화는 사유를 받고, 재활성화는 권한을 바꾼 때만 받는다', async ({ page, server }) => {
    const fake = serveCoaches(server, undefined, { byAppAdmin: true })
    // 정지 센터에서도 할 수 있다.
    await openAsAppAdminInCenter(page, server, { path: detailPath(ON), suspended: true })
    const { submit, saving, reset, resetting, off, offing, onning } = detailParts(page)
    const steps = [
      { opener: submit, dialog: saving, run: '저장', deed: 'permissions', reason: '업무를 더 맡겨요', body: { permissions: [...PICKED.slice(0, 4), 'member_read', 'notice_read'] } },
      { opener: reset, dialog: resetting, run: '초기화', deed: 'reset', reason: '비밀번호를 잊었어요', body: {} },
      { opener: off, dialog: offing, run: '비활성화', deed: 'deactivate', reason: '그만뒀어요', body: {} },
    ] as const
    await box(page, '회원 조회').check()
    for (const [index, { opener, dialog, run, deed, reason, body }] of steps.entries()) {
      await opener.click()
      await drawn(dialog)
      await expect(dialog).toContainText(REASON)
      if (index === 0) await look(page, WIDTHS)
      await dialog.getByLabel('사유').fill('  \n ')
      await runIn(dialog, run).click()
      await expect(dialog.getByText('사유를 적어 주세요.')).toBeVisible()
      expect(fake.did(deed)).toEqual([])
      await dialog.getByLabel('사유').fill(`  ${reason} `)
      await runIn(dialog, run).click()
      if (deed === 'reset') await closeSecret(page)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(fake.did(deed)).toEqual([{ expectedVersion: index + 1, reason, requestId: R, ...body }])
    }

    // 바꿨다가 되돌리면 사유를 묻지 않고 보내지도 않는다.
    await expect(submit).toHaveText('재활성화')
    await box(page, '예약 관리').check()
    await submit.click()
    await drawn(onning)
    await expect(onning.getByLabel('사유')).toBeVisible()
    await page.keyboard.press('Escape')
    await box(page, '예약 관리').uncheck()
    await submit.click()
    await drawn(onning)
    await expect(onning.getByLabel('사유')).toHaveCount(0)
    await runIn(onning, '재활성화').click()
    await closeSecret(page)
    const saved = steps[0].body.permissions
    expect(fake.did('reactivate')).toEqual([{ expectedVersion: 4, permissions: saved, requestId: R }])

    await expect(off).toBeVisible()
    await off.click()
    await offing.getByLabel('사유').fill('잠시 쉬어요')
    await runIn(offing, '비활성화').click()
    await expect(submit).toHaveText('재활성화')
    await box(page, '예약 관리').check()
    await submit.click()
    await onning.getByLabel('사유').fill('다시 나와요')
    await runIn(onning, '재활성화').click()
    await closeSecret(page)
    expect(fake.did('reactivate').at(-1)).toMatchObject({ expectedVersion: 6, reason: '다시 나와요' })
  })

  test('서버가 사유를 받지 않으면 적던 것을 두고 다시 받는다', async ({ page, server }) => {
    const fake = serveCoaches(server, undefined, { byAppAdmin: true })
    fake.answers.reset = reject(400, 'INVALID_INPUT')
    await openAsAppAdminInCenter(page, server, { path: detailPath(ON) })
    const { reset, resetting } = detailParts(page)
    await reset.click()
    await resetting.getByLabel('사유').fill('비밀번호를 잊었어요')
    await runIn(resetting, '초기화').click()
    await expect(resetting.getByRole('alert')).toHaveText('사유를 다시 적어 주세요초기화하지 않았어요.')
    await expect(resetting.getByLabel('사유')).toHaveValue('비밀번호를 잊었어요')
    await look(page)
    fake.answers.reset = fake.usual.reset
    await resetting.getByLabel('사유').fill('비밀번호를 잊어버렸어요')
    await runIn(resetting, '초기화').click()
    await expect(secret(page)).toBeVisible()
    await closeSecret(page)
  })

  test('초기화하는 중에 센터를 바꾸면 새 센터에는 아무것도 나오지 않고, 돌아온 센터에서 알린다', async ({ page, server }) => {
    serveCoaches(server, undefined, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: detailPath(ON) })
    const { reset, resetting } = detailParts(page)
    const shown = await watchFor(page, passwordOf(1))
    const unseen = page.getByText('임시 비밀번호를 보여 드리지 못했어요')
    await reset.click()
    await resetting.getByLabel('사유').fill('비밀번호를 잊었어요')
    const held = server.hold('reset')
    await runIn(resetting, '초기화').click()
    await held.arrived
    await move(page, '/platform/centers')
    await handStops(page)
    await leaveTo(page, page.getByRole('heading', { name: '센터 목록' }), '처리 중인 일이 있어요')
    await page.getByRole('button', { name: /^가상 센터 c2,/ }).click()
    await move(page, '/centers/c2/coaches')
    await expect(rows(page)).toHaveCount(4)
    const answered = page.waitForResponse((it) => it.url().endsWith('/reset'))
    held.release()
    await (await answered).finished()
    await expect(unseen).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await move(page, '/platform/centers')
    await page.getByRole('button', { name: /^가상 센터 c1,/ }).click()
    await move(page, COACHES_PATH)
    await expect(unseen).toBeVisible()
    expect(await shown()).toBe(0)
  })
})

test('하나가 처리 중이면 떠났다 돌아와도 나머지를 누를 수 없고, 끝나면 새로 읽은 뒤에 풀린다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: detailPath(ON) })
  const { submit, saving, reset, off } = detailParts(page)
  await box(page, '회원 조회').check()
  const held = server.hold('permissions')
  await go(submit, saving, '저장')
  await held.arrived
  await expect(runIn(saving, '저장하는 중')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(saving).toBeVisible()
  await move(page, detailPath(OFF))
  await handStops(page)
  await leaveTo(page, detailTitle(page, OFF), '처리 중인 일이 있어요')
  await isOpen(submit)
  await move(page, detailPath(ON))
  await expect(submit).toHaveText('저장하는 중')
  await expect(box(page, '회원 조회')).toBeDisabled()
  for (const it of [submit, reset, off]) {
    await isBlocked(it)
    await it.click({ force: true })
  }
  await expect(reset).toHaveAccessibleDescription('저장하는 중')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await look(page)
  held.release()
  await expect(page.getByText(`${ON} · 코치 권한을 저장했어요`)).toBeVisible()
  await expect(box(page, '회원 조회')).toBeChecked()
  await isOpen(reset)
  await isOpen(off)
  expect(fake.did('permissions')).toHaveLength(1)
  expect(fake.did('reset')).toEqual([])
})

test('그사이 센터가 정지됐으면 정지라고 하고, 고른 것을 남긴 채 모두 막는다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: detailPath(ON) })
  const { submit, saving, reset, off } = detailParts(page)
  await box(page, '회원 조회').check()
  server.always('permissions', reject(409, 'STATE_CHANGED'))
  server.always('centers', suspendedNow)
  await go(submit, saving, '저장')
  await expect(saving.getByRole('alert')).toHaveText(
    '그사이 센터가 정지됐어요저장하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 저장해 주세요.',
  )
  await runIn(saving, '돌아가기').click()
  await expect(box(page, '회원 조회')).toBeChecked()
  await expect(box(page, '회원 조회')).toBeDisabled()
  for (const it of [submit, reset, off]) await expect(it).toHaveAccessibleDescription(SUSPENDED)
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: 결과를 모르거나 정지됐는지 모르는 채 창을 닫아도 막힌 이유가 화면 안에 있다`, async ({ page, server }) => {
    const fake = serveCoaches(server)
    server.always('commandResult', UNKNOWN)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: detailPath(OFF) })
    const { submit, onning, saving, reset, off } = detailParts(page)
    fake.answers.reactivate = disconnect
    await go(submit, onning, '재활성화')
    await runIn(onning, '돌아가기').click()
    await expectReasonInView(page, '재활성화됐는지 확인하지 못했어요. 다시 재활성화하지 마세요.')

    await move(page, detailPath(ON))
    await expect(detailTitle(page, ON)).toBeVisible()
    fake.answers.permissions = reject(409, 'STATE_CHANGED')
    server.always('centers', unavailable)
    await box(page, '회원 조회').check()
    await go(submit, saving, '저장')
    await expect(saving.getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
    await runIn(saving, '돌아가기').click()
    await expectReasonInView(page, '센터 상태를 확인하지 못했어요. 저장하지 않았어요. 센터 상태를 다시 확인해 주세요.')
    // 정지됐는지 모르면 넷 다 막힌다.
    await isBlocked(reset)
    await isBlocked(off)
    server.always('centers', succeed<AdminCentersSuccess>(HEAD.centers))
    await page.getByRole('alert').getByRole('button', { name: '다시 확인' }).click()
    await isOpen(reset)
    await isOpen(submit)
    await expect(box(page, '회원 조회')).toBeChecked()
  })
}

test('권한으로 거절되면 소속부터 다시 확인해, 그대로면 상세에서 알리고 잃었으면 첫 화면으로 간다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: detailPath(ON) })
  const { reset, resetting, off, offing } = detailParts(page)
  fake.answers.reset = reject(403, 'ACCESS_DENIED')
  await go(reset, resetting, '초기화')
  await expect(toast(page, '비밀번호를 초기화하지 않았어요. 지금 코치 정보를 확인해 주세요.')).toBeVisible()
  await expect(page).toHaveURL(detailPath(ON))
  await isOpen(off)
  fake.answers.deactivate = reject(403, 'ACCESS_DENIED')
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('coach', ['schedule_read']), version: 2 }]))
  await go(off, offing, '비활성화')
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('창이 열린 사이 다른 탭에서 계정이 바뀌었으면 새 계정으로 초기화하지 않고, 고른 것과 창을 남기지 않는다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: detailPath(ON) })
  const { reset, resetting } = detailParts(page)
  await box(page, '회원 조회').check()
  await reset.click()
  await drawn(resetting)
  server.expireTokens()
  server.signIn({ ...HEAD, accountId: 'account-other', loginId: 'example-other', centers: [center('head', [], 'c2')] })
  fake.answers.reset = reject(401, 'SESSION_INVALID')
  await runIn(resetting, '초기화').click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(page.getByRole('banner')).toContainText('가상 센터 c2')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(fake.did('reset').length).toBeLessThanOrEqual(1)
})

test('일시 장애면 같은 요청으로 다시 시도하고, 서버가 권한을 받지 않으면 고른 것을 남긴다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: detailPath(ON) })
  const { submit, saving } = detailParts(page)
  await box(page, '회원 조회').check()
  fake.answers.permissions = reject(400, 'INVALID_INPUT')
  await go(submit, saving, '저장')
  await expect(saving.getByRole('alert')).toHaveText(
    '저장하지 못했어요맡길 업무를 다시 확인해 주세요. 고른 업무는 그대로 있어요.',
  )
  await runIn(saving, '돌아가기').click()
  await expect(box(page, '회원 조회')).toBeChecked()
  await box(page, '예약 관리').check()
  fake.answers.permissions = unavailable
  const before = fake.did('permissions').length
  await go(submit, saving, '저장')
  await expect(saving.getByRole('alert')).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  fake.answers.permissions = fake.usual.permissions
  await runIn(saving, '다시 시도').click()
  await expect(toast(page, '코치 권한을 저장했어요')).toBeVisible()
  const again = fake.did('permissions').slice(before)
  expect(again.length).toBeGreaterThan(1)
  expect(new Set(again.map(({ requestId }) => requestId)).size).toBe(1)
})
