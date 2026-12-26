import type { Locator, Page } from '@playwright/test'
import type { AdminCentersSuccess, BookingResultSuccess, CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, COACH, disconnect, HEAD, reject, succeed } from './fake/auth'
import {
  CLOCK_NAMES, confirm, expectLocked, expectValues, field, fill, form, radio, run, saveButton, serveEdit, TIMES,
} from './fake/class-edit'
import { openSwitch, staffCenter } from './fake/centers'
import { AS_OF, classList, held } from './fake/classes'
import { passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, logOut, move } from './fake/frame'
import { button, loginId, password, PASSWORD } from './fake/login'
import { drawn, handStops, pressSettles } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, expectReasonInView, expectReasonStays, expectTabUncovered, look, SIZES, test } from './fake/test'

// AW-23 수업 수정(5-3). k13은 예약이 없는 미노출 수업(1/14 10:00), k9는 예약 8·대기 2, k10은 예약 4, k7은 진행 중, k3은 끝남, k5는 폐강이다.
test.use({ workScreens: true })
// 화면의 시계도 서버의 지금에서 흐른다. 멈춰 두면 새로 읽은 때가 앞의 것과 같아 기다림이 풀리지 않는다.
test.beforeEach(({ page }) => page.clock.install({ time: new Date(AS_OF) }))

const LIST = '/centers/c1/classes'
const DAYS: Record<string, string> = { k13: '2027-01-14', k10: '2027-01-13' }
const dayOf = (id: string) => `?date=${DAYS[id] ?? '2027-01-12'}&view=day`
const detailPath = (id: string) => `${LIST}/${id}${dayOf(id)}`
const editPath = (id: string) => `${LIST}/${id}/edit${dayOf(id)}`
const WIDTHS = [...ALL_WIDTHS, 1280]
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const denied = reject(403, 'ACCESS_DENIED')

const NOTHING = '바꾼 내용이 없어요.'
const STILL = '시작을 옮기면 종료를 같은 길이로 다시 채우고, 아래 네 시각도 같은 간격으로 옮겨요.'
const MOVED =
  '종료를 같은 길이로 다시 채웠어요. 아래 네 시각은 시작과 같은 간격으로 옮겨져요. 따로 고치려면 저장한 뒤 다시 수정해 주세요.'
const KEPT = '아래 네 시각은 시작과 같은 간격으로 옮겨져요. 따로 고치려면 저장한 뒤 다시 수정해 주세요.'
const YEAR = '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.'
const LOCKED = '예약이나 대기가 있어 종류와 시각은 바꿀 수 없어요'
const LOST = '저장됐는지 확인하지 못했어요. 다시 저장하지 마세요.'
const UPDATING = '수업 수정을 저장하는 동안에는 출석, 대리 취소, 폐강을 할 수 없어요.'

const pane = (page: Page) => page.getByRole('region', { name: '수업 수정', exact: true })
const title = (page: Page) => pane(page).getByRole('heading', { name: '수업 수정' })
const detail = (page: Page) => page.getByRole('region', { name: '수업 상세' })
const detailTitle = (page: Page) => detail(page).getByRole('heading').first()
const schedule = (page: Page) => page.getByRole('region', { name: '수업 일정' })
const row = (page: Page, name: string) => schedule(page).getByRole('listitem').filter({ hasText: name })
const editLink = (page: Page) => detail(page).getByRole('link', { name: '수정', exact: true })
const toast = (page: Page) => page.getByRole('status').filter({ hasText: '수업을 수정했어요' })
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text })
const leaving = (page: Page) => page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
const facts = (page: Page) => confirm(page).locator('dl')
const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })
const requestIds = (fake: ReturnType<typeof serveEdit>) => fake.edits.map(({ body }) => body.requestId)

/** 시작을 1/15 11:00으로 옮기고 확인창까지 연다. */
async function askMove(page: Page) {
  await fill(page, { startDate: '2027-01-15', startTime: '11:00' })
  await saveButton(page).click()
  await drawn(confirm(page))
}

/** 칸에 들어가 키보드로 친다. 숫자는 글자로, 나머지는 글쇠로 누른다. */
async function type(page: Page, name: (typeof TIMES)[number], ...keys: string[]) {
  await field(page, name).focus()
  for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key))
}

test.describe('열기와 채우기', () => {
  test('AW-23 edit: 상세에서 열면 지금 값이 들어 있고, 왼쪽 일정과 거르기가 그대로다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: detailPath('k13') })
    fake.now.set('k13', { instructorName: '이예시' })
    const filter = page.getByLabel('미노출·폐강 숨기기')
    await filter.check()
    await editLink(page).click()
    await expect(page).toHaveURL(editPath('k13'))
    await expect(title(page)).toBeFocused()
    // 상세에서 읽어 둔 값이 아니라 새로 읽은 값이다.
    await expectValues(page, {
      type: '요가', title: '강사 연습 수업', instructor: '이예시', startDate: '2027-01-14', startTime: '10:00', endDate: '2027-01-14',
      endTime: '10:50', opens: '2027-01-07T10:00', bookBy: '2027-01-14T09:30', cancelBy: '2027-01-14T09:00', remind: '2027-01-14T09:00',
    })
    await expect(radio(page, '미노출')).toBeChecked()
    await expect(pane(page)).toContainText('강사 연습 수업 · 2027-01-14(목) 10:00~10:50')
    await expect(form(page)).toContainText(STILL)
    await expect(form(page).getByLabel(/정원/)).toHaveCount(0)
    await expect(filter).toBeChecked()
    await expectReasonInView(page, NOTHING)
    await expect(saveButton(page)).toHaveAccessibleDescription(NOTHING)
    await look(page, WIDTHS)
    await resize(page, 1440)
    await form(page).getByRole('link', { name: '취소' }).click()
    await expect(page).toHaveURL(detailPath('k13'))
    await expect(filter).toBeChecked()
    expect(fake.edits).toEqual([])
  })

  test('수정 버튼은 수업 관리가 있고 끝나지도 폐강하지도 않은 수업에만 있다. 좁으면 더보기 안이다', async ({ page, server }) => {
    serveEdit(server)
    await openAsHead(page, server, { path: detailPath('k7') })
    await expect(editLink(page)).toHaveAttribute('href', editPath('k7'))
    for (const width of [1279, 360]) {
      await resize(page, width)
      await expect(editLink(page)).toHaveCount(0)
      await button(page, '더보기').click()
      const menu = page.getByRole('dialog', { name: '수업 더보기' })
      await expect(menu).toHaveText('수정이 수업으로 새로 개설폐강')
      await look(page, [width])
      await menu.getByRole('link', { name: '수정' }).click()
      await expect(title(page)).toBeFocused()
      await expect(title(page)).toBeInViewport()
      // 좁으면 상단 바의 뒤로 가기, 넓으면 실행 줄의 취소로 돌아간다.
      await page.getByRole('link', { name: width === 360 ? '수업 상세로' : '취소' }).click()
      await expect(detailTitle(page)).toBeVisible()
    }
    await resize(page, 1440)
    for (const id of ['k3', 'k5']) {
      await move(page, detailPath(id))
      await expect(detail(page).getByRole('link', { name: '이 수업으로 새로 개설' })).toBeVisible()
      await expect(editLink(page)).toHaveCount(0)
    }
    await openAsCoach(page, server, ['schedule_read', 'roster_read'], { path: detailPath('k13') })
    await expect(detailTitle(page)).toHaveText('강사 연습 수업')
    await expect(editLink(page)).toHaveCount(0)
  })

  test('AW-23 edit-ended, 폐강: 직접 열면 입력 대신 까닭과 상세로 가는 길이 있다', async ({ page, server }) => {
    serveEdit(server)
    await openAsHead(page, server, { path: editPath('k3') })
    await expect(pane(page)).toContainText('끝난 수업은 수정할 수 없어요')
    await expect(form(page)).toHaveCount(0)
    await look(page, WIDTHS)
    await move(page, editPath('k5'))
    await expect(pane(page)).toContainText('폐강한 수업은 수정할 수 없어요')
    await pane(page).getByRole('link', { name: '수업 상세로' }).last().click()
    await expect(page).toHaveURL(detailPath('k5'))
  })

  test('AW-23 edit-load-error: 읽지 못하면 열지 않고, 다시 읽으면 열린다. 읽는 중과 없는 수업도 알린다', async ({ page, server }) => {
    const fake = serveEdit(server)
    const slow = held(unavailable)
    fake.answers.info = slow.answer
    await openAsHead(page, server, { path: editPath('k13') })
    await expect(pane(page)).toContainText('수업 정보를 불러오고 있어요')
    slow.release()
    await expect(alert(page, '수업 정보를 읽을 수 없어 수정할 수 없어요')).toBeVisible()
    await expect(form(page)).toHaveCount(0)
    await look(page, WIDTHS)
    fake.answers.info = fake.usual.info
    await pane(page).getByRole('button', { name: '다시 시도' }).click()
    await expect(form(page)).toBeVisible()
    fake.answers.info = succeed({ ...classList([]) })
    await move(page, editPath('k10'))
    await expect(pane(page)).toContainText('이 수업을 찾을 수 없어요')
    await pane(page).getByRole('link', { name: '수업 일정으로' }).last().click()
    await expect(page).toHaveURL(`${LIST}${dayOf('k10')}`)
  })

  test('볼 수 없는 수업이면 보던 날짜의 일정으로 돌아간다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.answers.info = denied
    await openAsHead(page, server, { path: editPath('k13') })
    await expect(page).toHaveURL(`${LIST}${dayOf('k13')}`)
    await expect(page.getByRole('status').filter({ hasText: '수업 정보를 볼 수 없어 일정으로 돌아왔어요' })).toBeVisible()
  })

  test('AW-23 edit-types: 종류를 읽지 못하면 종류만 막고 나머지는 저장한다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.types.answers.list = unavailable
    await openAsHead(page, server, { path: editPath('k13') })
    await expect(field(page, 'type')).toBeDisabled()
    await expectValues(page, { type: '요가' })
    await expect(field(page, 'type')).toHaveAccessibleDescription('수업 종류 목록을 불러오지 못해 지금은 바꿀 수 없어요.')
    await look(page, WIDTHS)
    await fill(page, { title: '새 제목' })
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies()).toEqual([{ title: '새 제목' }])
  })
})

test.describe('저장', () => {
  test('AW-23 edit-locked: 예약이 있으면 제목, 설명, 강사만 고치고 확인창 없이 저장한다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k9') })
    await expect(form(page)).toBeVisible()
    await expectLocked(page, ['type', ...TIMES, ...CLOCK_NAMES])
    for (const name of ['type', 'startTime', 'opens'] as const) await expect(field(page, name)).toHaveAccessibleDescription(new RegExp(`^${LOCKED}`))
    await expect(radio(page, '미노출')).toBeDisabled()
    await expect(form(page)).toContainText('예약이나 대기가 있어 바꿀 수 없어요')
    await expect(form(page)).toContainText('종류와 시각은 잠겨 있어요.')
    await look(page, WIDTHS)
    await resize(page, 1440)
    await fill(page, { instructor: '박샘플', description: '새 설명\n둘째 줄' })
    const slow = held(fake.save)
    fake.editReply = slow.answer
    await saveButton(page).dblclick()
    await expect(saveButton(page)).toHaveText('저장하는 중')
    await expect(field(page, 'instructor')).toHaveAttribute('readonly')
    await expect(confirm(page)).toHaveCount(0)
    slow.release()
    await expect(toast(page)).toBeVisible()
    await expect(page).toHaveURL(detailPath('k9'))
    await expect(detailTitle(page)).toBeFocused()
    await expect(detail(page).locator('header')).toContainText('박샘플')
    await expect(row(page, '리커버리 요가')).toContainText('박샘플')
    expect(fake.edits).toStrictEqual([
      { classId: 'k9', body: { requestId: expect.any(String), instructorName: '박샘플', description: '새 설명\n둘째 줄' } },
    ])
    // 새 값을 읽었으므로 다른 변경도 다시 할 수 있다.
    await expect(button(page, '폐강')).not.toHaveAttribute('aria-disabled', 'true')
  })

  test('예약이 있는 미노출 수업은 노출을 골랐다가 되돌릴 수 있고, 노출로 저장된다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.now.set('k13', { confirmedCount: 1 })
    await openAsHead(page, server, { path: editPath('k13') })
    await expect(pane(page)).toContainText(LOCKED)
    await expect(form(page)).not.toContainText('예약이나 대기가 있어 바꿀 수 없어요')
    await radio(page, '노출').check()
    await radio(page, '미노출').check()
    await expect(form(page)).toContainText(NOTHING)
    await radio(page, '노출').check()
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies()).toEqual([{ isVisible: true }])
  })

  test('AW-23 edit-moved, edit-ask: 시작을 옮기면 보인 값이 서버가 옮긴 값과 같고, 옮긴 날의 일정으로 간다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: '새 연습 수업', startDate: '2027-01-15', startTime: '11:00' })
    const after = {
      endDate: '2027-01-15', endTime: '11:50', opens: '2027-01-08T11:00', bookBy: '2027-01-15T10:30', cancelBy: '2027-01-15T10:00',
      remind: '2027-01-15T10:00',
    }
    await expectValues(page, after)
    await expectLocked(page, CLOCK_NAMES)
    await expect(field(page, 'opens')).toHaveAccessibleDescription(MOVED)
    await look(page, WIDTHS)
    await resize(page, 1440)
    await saveButton(page).click()
    await expect(facts(page)).toHaveText(
      '수업강사 연습 수업' +
        '일시2027-01-14(목) 10:00 ~ 10:50→ 2027-01-15(금) 11:00 ~ 11:50' +
        '예약 오픈2027-01-07(목) 10:00→ 2027-01-08(금) 11:00' +
        '예약 마감2027-01-14(목) 09:30→ 2027-01-15(금) 10:30' +
        '취소 마감2027-01-14(목) 09:00→ 2027-01-15(금) 10:00' +
        '시작 전 알림2027-01-14(목) 09:00→ 2027-01-15(금) 10:00' +
        '함께 저장제목',
    )
    await expect(confirm(page).getByRole('listitem')).toHaveText(['회원에게 수정 알림은 가지 않아요.'])
    await look(page, WIDTHS)
    await resize(page, 1440)
    expect(fake.edits).toEqual([])
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await expect(page).toHaveURL(`${LIST}/k13?date=2027-01-15&view=day`)
    await expect(row(page, '새 연습 수업')).toContainText('11:00')
    await expect(detail(page)).toContainText('2027-01-08(금) 11:00')
    expect(fake.bodies()).toEqual([
      { title: '새 연습 수업', startsAt: '2027-01-15T11:00:00+09:00', endsAt: '2027-01-15T11:50:00+09:00' },
    ])
    // 서버에 저장된 값으로 다시 열어도 화면이 미리 보인 값 그대로다.
    await editLink(page).click()
    await expectValues(page, { startDate: '2027-01-15', startTime: '11:00', ...after })
  })

  test('자정을 넘는 수업, 종료를 되돌린 본문, 바꿨다 되돌린 칸, 네 시각만 고치기', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.now.set('k13', { startsAt: '2027-01-14T23:30:00+09:00', endsAt: '2027-01-15T00:20:00+09:00' })
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { startTime: '22:00' })
    await expectValues(page, { endDate: '2027-01-14', endTime: '22:50' })
    await fill(page, { startTime: '23:30' })
    await expectValues(page, { endDate: '2027-01-15', endTime: '00:20', opens: '2027-01-07T10:00' })
    await expect(form(page)).toContainText(NOTHING)
    await expectLocked(page, [])
    await fill(page, { startTime: '23:00', endDate: '2027-01-15', endTime: '00:20' })
    await saveButton(page).click()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    await editLink(page).click()
    await fill(page, { remind: '2027-01-14T07:00' })
    await saveButton(page).click()
    await expect(facts(page).locator('dt')).toHaveText(['수업', '시작 전 알림'])
    await run(page).click()
    await expect(page).toHaveURL(detailPath('k13'))
    expect(fake.bodies()).toEqual([{ startsAt: '2027-01-14T23:00:00+09:00' }, { remindAt: '2027-01-14T07:00:00+09:00' }])
  })

  test('AW-23 edit-invalid: 고칠 곳을 묶어 보이고 보내지 않는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: '', bookBy: '2027-01-14T10:30', remind: '2027-01-14T10:00' })
    await saveButton(page).click()
    const summary = alert(page, '고칠 곳이 있어요')
    await expect(summary).toBeFocused()
    await expect(summary.getByRole('button')).toHaveText([
      '제목을 입력해 주세요.', '예약 마감은 시작과 같거나 앞서야 해요.', '시작 전 알림은 시작 1분 전까지 정할 수 있어요.',
    ])
    await look(page, WIDTHS)
    await resize(page, 1440)
    await summary.getByRole('button').nth(1).click()
    await expect(field(page, 'bookBy')).toBeFocused()
    // 시작을 옮기면 네 시각은 옮겨질 값이라 오류도 사라진다.
    await fill(page, { title: 'ㄱ', startTime: '11:00' })
    await expect(summary).toHaveCount(0)
    expect(fake.edits).toEqual([])
  })

  test('연도를 네 자리로 치지 않은 날짜는 그 칸에서 막고 적던 것이 남는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ' })
    const summary = alert(page, '고칠 곳이 있어요')
    // 키보드로 친 27은 0027년이 된다.
    await field(page, 'startDate').focus()
    await page.keyboard.type('27')
    await expectValues(page, { startDate: '0027-01-14' })
    await field(page, 'title').press('Enter')
    await expect(summary.getByRole('button')).toHaveText([YEAR])
    await look(page, [360, 1440])
    await resize(page, 1440)
    await fill(page, { startDate: '2027-01-14' })
    await expect(summary).toHaveCount(0)
    for (const [name, wrong, right] of [
      ['endDate', '0027-01-14', '2027-01-14'],
      ['opens', '0027-01-07T10:00', '2027-01-07T10:00'],
      ['bookBy', '0027-01-14T09:30', '2027-01-14T09:30'],
      ['cancelBy', '0027-01-14T09:00', '2027-01-14T09:00'],
      ['remind', '0027-01-14T09:00', '2027-01-14T09:00'],
    ] as const) {
      await fill(page, { [name]: wrong })
      await saveButton(page).click()
      await expect(summary.getByRole('button'), name).toHaveText([YEAR])
      await expect(field(page, name)).toHaveAccessibleDescription(new RegExp(YEAR))
      await fill(page, { [name]: right })
      await expect(summary).toHaveCount(0)
    }
    await expect(confirm(page)).toHaveCount(0)
    await expectValues(page, { title: 'ㄱ' })
    expect(fake.edits).toEqual([])
  })

  test('시작 날짜를 치는 중간과 지운 동안에는 종료와 네 시각이 그대로다', async ({ page, server }) => {
    serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    const rest = { endDate: '2027-01-14', endTime: '10:50', opens: '2027-01-07T10:00', remind: '2027-01-14T09:00' }
    for (const startDate of ['0002-01-15', '0020-01-15', '0202-01-15', '']) {
      await fill(page, { startDate })
      await expectValues(page, { startDate, ...rest })
      await expect(form(page), startDate).toContainText(STILL)
    }
    await fill(page, { startDate: '2027-01-15' })
    await expectValues(page, { endDate: '2027-01-15', opens: '2027-01-08T10:00' })
    await expect(form(page)).toContainText(MOVED)
  })

  test('종료를 직접 고치면 다시 채웠다고 하지 않고, 시작을 또 옮겨 다시 채우면 그렇게 말한다', async ({ page, server }) => {
    serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    const note = form(page).getByText(/간격으로 옮/)
    await fill(page, { startDate: '2027-01-15' })
    await expect(note).toHaveText(MOVED)
    await fill(page, { endTime: '12:00' })
    await expect(note).toHaveText(KEPT)
    await look(page, WIDTHS)
    await fill(page, { title: '새 제목' })
    await expect(note).toHaveText(KEPT)
    await fill(page, { startTime: '11:00' })
    await expectValues(page, { endDate: '2027-01-15', endTime: '13:00' })
    await expect(note).toHaveText(MOVED)
  })

  test('시작 연도를 27로 친 채 적은 종료는 연도를 바로잡아도 그대로 저장된다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await type(page, 'startDate', '27', 'ArrowRight', '0115')
    await type(page, 'startTime', 'ArrowRight', '1100')
    await type(page, 'endDate', '20270115')
    await type(page, 'endTime', 'ArrowUp', 'ArrowRight', '1230')
    await expectValues(page, { startDate: '0027-01-15', startTime: '11:00', endDate: '2027-01-15', endTime: '12:30' })
    const note = form(page).getByText(/간격으로 옮/)
    await expect(note).toHaveText(KEPT)
    await saveButton(page).click()
    const summary = alert(page, '고칠 곳이 있어요')
    await expect(summary.getByRole('button')).toHaveText([YEAR])
    await type(page, 'startDate', '2027')
    await expect(summary).toHaveCount(0)
    await expectValues(page, { startDate: '2027-01-15', endDate: '2027-01-15', endTime: '12:30', opens: '2027-01-08T11:00' })
    await expect(note).toHaveText(KEPT)
    await saveButton(page).click()
    await expect(facts(page)).toContainText('→ 2027-01-15(금) 11:00 ~ 12:30')
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies()).toEqual([{ startsAt: '2027-01-15T11:00:00+09:00', endsAt: '2027-01-15T12:30:00+09:00' }])
  })

  test('시작 연도를 2026으로 친 채 적은 종료가 한 해 뒤로 밀리면 확인창에서 알리고 막지는 않는다', async ({ page, server }) => {
    const long = '수업이 24시간을 넘어요. 시작과 종료 날짜를 확인해 주세요.'
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { startDate: '2026-01-15', startTime: '11:00', endDate: '2027-01-15', endTime: '12:30' })
    await fill(page, { startDate: '2027-01-15' })
    await expectValues(page, { endDate: '2028-01-15', endTime: '12:30' })
    await saveButton(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText([long])
    await look(page, [360, 1440])
    await resize(page, 1440)
    await confirm(page).getByRole('button', { name: '닫기' }).click()
    await fill(page, { endDate: '2027-01-15' })
    await saveButton(page).click()
    await drawn(confirm(page))
    await expect(confirm(page).getByRole('alert')).toHaveCount(0)
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies()).toEqual([{ startsAt: '2027-01-15T11:00:00+09:00', endsAt: '2027-01-15T12:30:00+09:00' }])
  })

  test('시작 연도를 27로 친 채 종료 시각만 고치고 연도를 되돌리면 종료만 저장된다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await type(page, 'startDate', '27')
    await expectValues(page, { startDate: '0027-01-14' })
    await type(page, 'endTime', 'ArrowRight', '1130')
    await type(page, 'startDate', '2027')
    await expectValues(page, { startDate: '2027-01-14', endDate: '2027-01-14', endTime: '11:30', opens: '2027-01-07T10:00' })
    // 시작이 원래대로라 네 시각이 열린다. 종료를 다시 채운다고는 하지 않는다.
    await expectLocked(page, [])
    await expect(form(page).getByText(/간격으로 옮/)).toHaveText('시작을 옮기면 아래 네 시각도 같은 간격으로 옮겨요.')
    await saveButton(page).click()
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies()).toEqual([{ endsAt: '2027-01-14T11:30:00+09:00' }])
  })

  test('노출은 바로, 미노출은 확인하고 저장한다. 닫으면 적던 것이 남는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await radio(page, '노출').check()
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    await editLink(page).click()
    await radio(page, '미노출').check()
    await saveButton(page).click()
    await expect(facts(page)).toHaveText('수업강사 연습 수업노출노출→ 미노출')
    await expect(confirm(page).getByRole('listitem').first()).toHaveText('회원 앱의 수업 목록에서 사라져요.')
    await page.keyboard.press('Escape')
    await expect(confirm(page)).toHaveCount(0)
    await expect(radio(page, '미노출')).toBeChecked()
    await expect(saveButton(page)).toBeFocused()
    await saveButton(page).click()
    await run(page).click()
    await expect(page).toHaveURL(detailPath('k13'))
    expect(fake.bodies()).toEqual([{ isVisible: true }, { isVisible: false }])
  })

  test('지난 시각으로 옮기면 막지 않고 확인창에서 알린다', async ({ page, server }) => {
    serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { startDate: '2027-01-12', startTime: '19:00' })
    await saveButton(page).click()
    await expect(run(page)).toHaveAccessibleDescription('이미 지난 시각이에요. 날짜와 시각을 확인해 주세요.')
    await page.keyboard.press('Escape')
    await fill(page, { startTime: '10:00' })
    await saveButton(page).click()
    await expect(run(page)).toHaveAccessibleDescription(
      '저장하면 바로 끝난 수업이 돼요 종료가 이미 지난 시각이에요. 저장한 뒤에는 다시 수정할 수 없어요.',
    )
    await look(page, [360, 1440])
    await run(page).click()
    // 끝난 수업이 됐으므로 상세에 수정 버튼이 없다.
    await expect(page).toHaveURL(`${LIST}/k13?date=2027-01-12&view=day`)
    await expect(detail(page).getByRole('link', { name: '이 수업으로 새로 개설' })).toBeVisible()
    await expect(editLink(page)).toHaveCount(0)
  })

  test('앱 관리자도 사유를 보내지 않는다. 정지 센터에서도 저장한다', async ({ page, server }) => {
    const fake = serveEdit(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: editPath('k13'), suspended: true })
    await fill(page, { title: 'ㄱ' })
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    expect(Object.keys(fake.edits[0]!.body).sort()).toEqual(['requestId', 'title'])
  })

  test('정지 센터의 직원에게는 수정 버튼과 저장이 막혀 있다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: detailPath('k13'), suspended: true })
    await expect(detail(page).getByRole('button', { name: '수정', exact: true })).toHaveAttribute('aria-disabled', 'true')
    await move(page, editPath('k13'))
    await fill(page, { title: 'ㄱ' })
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(saveButton(page)).toHaveAccessibleDescription(/정지/)
    await field(page, 'title').press('Enter')
    await look(page, [360, 1440])
    expect(fake.edits).toEqual([])
  })

  test('수정 버튼을 이어 눌러도 저장되지 않는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: detailPath('k13') })
    // 저장 버튼을 수정 버튼의 자리에 겹쳐 둔다.
    await page.addStyleTag({
      content:
        '[aria-label="수업 수정"] button[type=submit], aside[aria-label="수업 정보"] a[href*="/edit"] { position: fixed !important; left: 700px; top: 320px; width: 150px; height: 44px; z-index: 99 }',
    })
    await page.mouse.dblclick(775, 342)
    await expect(form(page)).toBeVisible()
    await page.mouse.click(775, 342)
    await expect(form(page)).toContainText(NOTHING)
    expect(fake.edits).toEqual([])
  })
})

test.describe('거절과 결과 모름', () => {
  test('AW-23 edit-error: 일시 장애면 알리고, 다시 누르면 같은 요청이다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.editReply = unavailable
    await openAsHead(page, server, { path: editPath('k9') })
    await fill(page, { instructor: '박샘플' })
    await saveButton(page).click()
    await expect(alert(page, '잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')).toBeVisible()
    // 위쪽 안내가 화면 밖이어도 버튼 곁에서 안다.
    await expect(saveButton(page)).toHaveAccessibleDescription('잠시 문제가 생겼어요. 저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await expect(form(page).locator('[data-form-bar] p')).toBeInViewport({ ratio: 1 })
    await look(page, WIDTHS)
    await resize(page, 1440)
    fake.editReply = null
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    const [first, second] = requestIds(fake)
    expect(second).toBe(first)
  })

  test('AW-23 edit-changed: 그사이 예약이 생기면 잠그고 제목, 설명, 강사만 남긴다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ', type: '그룹 필라테스', startTime: '11:00' })
    fake.now.set('k13', { confirmedCount: 1, isVisible: true })
    await saveButton(page).click()
    await run(page).click()
    const why = '그사이 예약이나 대기가 생겼어요저장하지 않았어요. 제목, 설명, 강사는 입력한 그대로 있어요. 확인하고 다시 저장해 주세요.'
    await expect(confirm(page).getByRole('alert')).toHaveText(why)
    await look(page, [360, 1440])
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    await expect(pane(page)).toContainText(LOCKED)
    await expectValues(page, { title: 'ㄱ', type: '요가', startTime: '10:00', endTime: '10:50', opens: '2027-01-07T10:00' })
    await expectLocked(page, ['type', ...TIMES, ...CLOCK_NAMES])
    await handStops(page)
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies().at(-1)).toEqual({ title: 'ㄱ' })
  })

  test('확인창 없이 바꾼 종류도 예약이 생겨 거절되면 화면 위에서 알린다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ', type: '그룹 필라테스' })
    fake.now.set('k13', { waitingCount: 1 })
    await saveButton(page).click()
    await expect(alert(page, '그사이 예약이나 대기가 생겼어요')).toBeVisible()
    await expectValues(page, { title: 'ㄱ', type: '요가' })
    await look(page, WIDTHS)
  })

  test('예약이 생겨 거절된 바로 뒤에 저장을 이어 누른 것은 받지 않고, 보고 다시 누르면 저장한다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ', type: '그룹 필라테스' })
    fake.now.set('k13', { waitingCount: 1 })
    // 이 창 크기에서는 안내가 나와도 저장 버튼이 같은 자리에 있다.
    await saveButton(page).scrollIntoViewIfNeeded()
    const place = (await saveButton(page).boundingBox())!
    const refused = alert(page, '그사이 예약이나 대기가 생겼어요')
    // 안내가 나온 뒤에도 세 번 더 누른다. 두 번째 저장이 나가면 그만둔다.
    for (let after = 0; after < 3 && fake.edits.length < 2; after += (await refused.isVisible()) ? 1 : 0) {
      await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2)
      await page.waitForTimeout(100)
    }
    expect(fake.bodies()).toEqual([{ classTypeId: expect.any(String), title: 'ㄱ' }])
    await expect(refused).toBeVisible()
    expect(await saveButton(page).boundingBox()).toEqual(place)
    await expectValues(page, { title: 'ㄱ', type: '요가' })
    await handStops(page)
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies().at(-1)).toEqual({ title: 'ㄱ' })
  })

  for (const [state, change, asOf, why, block, chip] of [
    ['edit-now-closed', { cancelledAt: '2027-01-12T19:10:00+09:00', confirmedCount: 0 }, null, '그사이 수업이 폐강됐어요', '폐강한 수업은 수정할 수 없어요', '폐강'],
    ['edit-now-ended', {}, '2027-01-13T10:50:00+09:00', '그사이 수업이 끝났어요', '끝난 수업은 수정할 수 없어요', '끝남'],
  ] as const) {
    test(`AW-23 ${state}: 입력을 거두고 까닭을 알린다. 나갈 때 묻지 않는다`, async ({ page, server }) => {
      const fake = serveEdit(server)
      await openAsHead(page, server, { path: editPath('k10') })
      await fill(page, { instructor: '이예시' })
      fake.now.set('k10', change)
      if (asOf) fake.clock.asOf = asOf
      await saveButton(page).click()
      await expect(alert(page, `${why}저장하지 않았어요.`)).toBeVisible()
      await expect(pane(page)).toContainText(block)
      // 왼쪽 일정의 줄도 새로 읽는다.
      await expect(row(page, '매트 베이직')).toContainText(chip)
      await expect(form(page)).toHaveCount(0)
      await expect(title(page)).toBeFocused()
      await look(page, WIDTHS)
      await pane(page).getByRole('link', { name: '수업 상세로' }).last().click()
      await expect(page).toHaveURL(detailPath('k10'))
      await expect(leaving(page)).toHaveCount(0)
    })
  }

  test('확인창에서 폐강을 알게 되면 창에서 알리고, 닫으면 초점이 제목에 있다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await askMove(page)
    fake.now.set('k13', { cancelledAt: '2027-01-12T19:10:00+09:00' })
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText('그사이 수업이 폐강됐어요저장하지 않았어요.')
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    await expect(pane(page)).toContainText('폐강한 수업은 수정할 수 없어요')
    await expect(title(page)).toBeFocused()
    await expect(pane(page).getByRole('alert')).toHaveText('그사이 수업이 폐강됐어요저장하지 않았어요.')
  })

  test('AW-23 edit-now-suspended: 정지됐으면 입력을 남기고 막는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k9') })
    await fill(page, { instructor: '박샘플' })
    fake.editReply = changed
    server.always('centers', succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended' }]))
    await saveButton(page).click()
    await expect(
      alert(page, '그사이 센터가 정지됐어요저장하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 저장해 주세요.'),
    ).toBeVisible()
    await expectValues(page, { instructor: '박샘플' })
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    await look(page, WIDTHS)
  })

  test('거절된 까닭을 다 알기 전에는 저장을 막고, 수업을 읽지 못하면 다시 확인하게 한다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k9') })
    await fill(page, { instructor: '박샘플' })
    fake.editReply = changed
    fake.answers.info = unavailable
    await saveButton(page).click()
    const failed = alert(page, '수업 정보를 불러오지 못했어요')
    await expect(failed).toContainText('저장하지 않았어요. 수업이 바뀌었는지 다시 확인해 주세요.')
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(form(page).locator('[data-form-bar] p')).toContainText('수업 정보를 불러오지 못했어요')
    await look(page, WIDTHS)
    await resize(page, 1440)
    fake.answers.info = fake.usual.info
    await failed.getByRole('button', { name: '다시 확인' }).click()
    // 정지도 폐강도 아니고 예약도 처음부터 있었다.
    await expect(alert(page, '잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')).toBeVisible()
    fake.editReply = null
    await handStops(page)
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
  })

  test('AW-23 edit-unknown: 결과를 모르면 저장을 막고 상세로 보낸다. 다시 열어도 막혀 있다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.editReply = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: editPath('k9') })
    await fill(page, { instructor: '박샘플' })
    await saveButton(page).click()
    const lost = alert(page, '저장됐는지 확인하지 못했어요')
    await expect(lost).toHaveText(
      '저장됐는지 확인하지 못했어요다시 저장하지 마세요. 수업 상세를 다시 읽어 바뀌었는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.수업 상세 보기',
      { timeout: 15_000 },
    )
    await expectReasonInView(page, LOST)
    await look(page, WIDTHS)
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      await expectReasonStays(page, LOST, saveButton(page))
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await lost.getByRole('link', { name: '수업 상세 보기' }).click()
    await leaveTo(page, detailTitle(page), '입력한 내용이 사라져요')
    await editLink(page).click()
    await expect(lost).toBeVisible()
    await fill(page, { instructor: '박샘플' })
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    expect(fake.edits).toHaveLength(1)
  })

  test('응답이 끊겨도 물어서 저장된 것을 알면 끝난 것이다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.editReply = disconnect
    server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { classId: 'k13' } }))
    await openAsHead(page, server, { path: editPath('k13') })
    await askMove(page)
    await run(page).click()
    await expect(toast(page)).toBeVisible({ timeout: 15_000 })
    const asked = server.bodies('commandResult').at(0) as { operation: string; input: object }
    expect(asked).toMatchObject({
      operation: 'update_class',
      input: { classId: 'k13', startsAt: '2027-01-15T11:00:00+09:00', endsAt: '2027-01-15T11:50:00+09:00' },
    })
    expect(fake.edits).toHaveLength(1)
  })

  test('없어진 종류로 거절되면 고치던 것과 함께 돌아와 종류를 다시 고르게 한다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ', type: '그룹 필라테스' })
    fake.types.list.splice(1, 1)
    await saveButton(page).click()
    await expect(page.getByRole('status').filter({ hasText: '수업을 저장하지 않았어요. 수업 종류를 확인해 주세요.' })).toBeVisible()
    await expect(page).toHaveURL(editPath('k13'))
    await expectValues(page, { title: 'ㄱ', type: '골라 주세요' })
    await handStops(page)
    await saveButton(page).click()
    await expect(alert(page, '고칠 곳이 있어요')).toContainText('수업 종류를 골라 주세요.')
    await fill(page, { type: '요가' })
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies().at(-1)).toEqual({ title: 'ㄱ' })
  })

  test('권한 거절 뒤 고치던 것과 함께 돌아온 화면에서 저장을 이어 눌러도 다시 보내지 않는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.editReply = denied
    await openAsHead(page, server, { path: editPath('k13') })
    // 돌아온 화면의 저장 버튼이 같은 자리에 오게 폼이 다 보이는 창으로 본다.
    await page.setViewportSize({ width: 1440, height: 1800 })
    await fill(page, { title: 'ㄱ' })
    const { x, y, width, height } = (await saveButton(page).boundingBox())!
    const back = page.getByRole('status').filter({ hasText: '수업을 저장하지 않았어요. 내용을 확인하고 다시 저장해 주세요.' })
    // 돌아온 화면이 나온 뒤에도 1초 넘게 같은 자리를 쉬지 않고 누른다.
    for (let after = 0; after < 12; after += (await back.isVisible()) ? 1 : 0) {
      await page.mouse.click(x + width / 2, y + height / 2)
      await page.waitForTimeout(100)
    }
    await expectValues(page, { title: 'ㄱ' })
    expect(fake.edits).toHaveLength(1)
    await pressSettles(page)
    fake.editReply = null
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
  })

  const DENIED = '수업을 저장하지 않았어요. 내용을 확인하고 다시 저장해 주세요.'
  const NOT_READ = '수업 정보를 읽을 수 없어 수정할 수 없어요'

  /** 제목과 강사를 고쳐 저장하고, 권한으로 거절돼 돌아온다. 돌아온 화면이 수업을 읽지 못하면 칸이 없다. */
  async function saveDenied(page: Page, fake: ReturnType<typeof serveEdit>, readsAgain: boolean) {
    await expectValues(page, { title: '강사 연습 수업', instructor: '최보기' })
    await fill(page, { title: 'ㄱ', instructor: '박샘플' })
    fake.editReply = denied
    if (!readsAgain) fake.answers.info = unavailable
    await pressSettles(page)
    const before = fake.edits.length
    await saveButton(page).click()
    await expect.poll(() => fake.edits.length).toBe(before + 1)
    await expect(page.getByRole('status').filter({ hasText: DENIED })).toBeVisible()
    if (readsAgain) await expectValues(page, { title: 'ㄱ', instructor: '박샘플' })
    else await expect(alert(page, NOT_READ)).toBeVisible()
    fake.answers.info = fake.usual.info
  }

  test('거절돼 돌아온 화면을 떠나면 고치던 것은 남지 않는다. 수업을 읽지 못해 채우지 못했어도 같다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: detailPath('k13') })
    for (const readsAgain of [true, false]) {
      await editLink(page).click()
      await saveDenied(page, fake, readsAgain)
      void move(page, detailPath('k13'))
      if (readsAgain) await leaveTo(page, detailTitle(page), '입력한 내용이 사라져요')
      await expect(page).toHaveURL(detailPath('k13'))
      await expect(detailTitle(page)).toBeVisible()
    }
    await editLink(page).click()

    // 떠나지 않고 다시 읽으면 고치던 것을 채운다.
    await saveDenied(page, fake, false)
    await pane(page).getByRole('button', { name: '다시 시도' }).click()
    await expectValues(page, { title: 'ㄱ', instructor: '박샘플' })
    await expect(saveButton(page)).not.toHaveAttribute('aria-disabled')
  })

  test('거절돼 돌아온 화면에서 센터나 계정을 바꾸면 고치던 것은 남지 않는다', async ({ page, server }) => {
    const fake = serveEdit(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: editPath('k13') })
    await saveDenied(page, fake, false)
    for (const [from, to] of [['c1', 'c2'], ['c2', 'c1']] as const) {
      await (await openSwitch(page, staffCenter(from))).getByRole('button', { name: new RegExp(`가상 센터 ${to}`) }).click()
      await expect(page).toHaveURL(`/centers/${to}/classes`)
      await expect(schedule(page)).toBeVisible()
    }
    await move(page, editPath('k13'))
    await saveDenied(page, fake, false)

    await logOut(page)
    await expect(page).toHaveURL('/login')
    server.use(HEAD)
    await loginId(page).fill('example-head')
    await password(page).fill(PASSWORD)
    await button(page, '로그인').click()
    await expect(schedule(page)).toBeVisible()
    await move(page, editPath('k13'))
    await expectValues(page, { title: '강사 연습 수업', instructor: '최보기' })
  })

  test('수업 관리 권한을 잃었으면 고치던 것을 버리고 첫 화면으로 간다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: editPath('k13') })
    await fill(page, { title: 'ㄱ' })
    fake.editReply = denied
    server.use({ ...COACH, centers: [center('coach', ['schedule_read'])] })
    await saveButton(page).click()
    await expect(form(page)).toHaveCount(0)
    await expect(schedule(page)).toBeVisible()
    expect(new URL(page.url()).pathname).not.toContain('/edit')
  })

  test('값이 거절되면 지금 값을 다시 읽어 견준다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { bookBy: '2027-01-14T09:50' })
    // 그사이 다른 사람이 시작을 앞으로 옮겼다.
    fake.now.set('k13', {
      startsAt: '2027-01-14T09:00:00+09:00', opensAt: '2027-01-07T09:00:00+09:00', bookingClosesAt: '2027-01-14T08:30:00+09:00',
      cancelClosesAt: '2027-01-14T08:00:00+09:00', remindAt: '2027-01-14T08:00:00+09:00',
    })
    await saveButton(page).click()
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(
      '저장하지 못했어요시각과 글자 수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
    )
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    await expectValues(page, { startTime: '09:00', bookBy: '2027-01-14T09:50', cancelBy: '2027-01-14T08:00' })
    await saveButton(page).click()
    await expect(alert(page, '고칠 곳이 있어요')).toContainText('예약 마감은 시작과 같거나 앞서야 해요.')
  })

  const INVALID = '시각과 글자 수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.'
  const RESERVED = '저장하지 않았어요. 제목, 설명, 강사는 입력한 그대로 있어요. 확인하고 다시 저장해 주세요.'
  const LATER = '저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.'
  const back = (page: Page) => confirm(page).getByRole('button', { name: '돌아가기' })

  /** 위쪽과 저장 버튼 곁에서 같은 말을 한다. */
  async function expectTold(page: Page, name: string, text: string) {
    await expect(pane(page).getByRole('alert').filter({ hasText: name })).toHaveText(`${name}${text}`)
    await expect(form(page).locator('[data-form-bar] p')).toHaveText(`${name}. ${text}`)
    await expect(saveButton(page)).toHaveAccessibleDescription(`${name}. ${text}`)
  }

  for (const [name, reply, close, title, text] of [
    ['400', reject(400, 'INVALID_INPUT'), '돌아가기', '저장하지 못했어요', INVALID],
    ['409', changed, '돌아가기', '잠시 문제가 생겼어요', LATER],
    ['503', unavailable, '닫기', '잠시 문제가 생겼어요', LATER],
  ] as const) {
    test(`확인창에서 저장하지 못한 까닭(${name})은 창을 닫아도 위쪽과 저장 버튼 곁에 남고, 다시 저장할 때 끝난다`, async ({ page, server }) => {
      const fake = serveEdit(server)
      await openAsHead(page, server, { path: editPath('k13') })
      fake.editReply = reply
      await askMove(page)
      await run(page).click()
      await expect(confirm(page).getByRole('alert')).toHaveText(`${title}${text}`, { timeout: 10_000 })
      await confirm(page).getByRole('button', { name: close, exact: true }).last().click()
      await expect(confirm(page)).toHaveCount(0)
      await expectTold(page, title, text)
      await expect(saveButton(page)).not.toHaveAttribute('aria-disabled')
      await look(page, WIDTHS)
      await resize(page, 1440)

      // 고쳐도 남는다. 다시 연 창은 처음부터이고, 보내지 않고 닫으면 그대로다.
      await fill(page, { startTime: '12:00' })
      await expectTold(page, title, text)
      await pressSettles(page)
      await saveButton(page).click()
      await drawn(confirm(page))
      await expect(confirm(page).getByRole('alert')).toHaveCount(0)
      await confirm(page).getByRole('button', { name: '닫기', exact: true }).last().click()
      await expectTold(page, title, text)

      await handStops(page)
      await saveButton(page).click()
      await drawn(confirm(page))
      fake.editReply = null
      const saving = server.hold('k13')
      await run(page).click()
      await saving.arrived
      await expect(pane(page).getByRole('alert')).toHaveCount(0)
      saving.release()
      await expect(toast(page)).toBeVisible()
    })
  }

  test('거절된 뒤 틀린 칸이 있는 채 저장을 누르면 앞의 안내를 거두고 고칠 곳만 보인다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    const summary = alert(page, '고칠 곳이 있어요')
    async function expectOnlySummary() {
      await fill(page, { title: '' })
      await saveButton(page).click()
      await expect(summary).toBeFocused()
      await expect(pane(page).getByRole('alert')).toHaveCount(1)
      await expect(saveButton(page)).not.toHaveAccessibleDescription(/저장하지|문제가/)
    }
    // 확인창 없이 저장한 때
    fake.editReply = reject(400, 'INVALID_INPUT')
    await fill(page, { title: '바꾼 제목' })
    await saveButton(page).click()
    await expectTold(page, '저장하지 못했어요', INVALID)
    await expectOnlySummary()
    await look(page, WIDTHS)
    await resize(page, 1440)

    // 확인창을 닫아 남은 안내도 같다. 고친 뒤에도 돌아오지 않는다.
    await fill(page, { title: '바꾼 제목' })
    fake.editReply = unavailable
    await askMove(page)
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(`잠시 문제가 생겼어요${LATER}`, { timeout: 10_000 })
    await confirm(page).getByRole('button', { name: '닫기', exact: true }).last().click()
    await expectTold(page, '잠시 문제가 생겼어요', LATER)
    await expectOnlySummary()
    await fill(page, { title: '바꾼 제목' })
    await expect(pane(page).getByRole('alert')).toHaveCount(0)
    fake.editReply = null
    await handStops(page)
    await saveButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(toast(page)).toBeVisible()
  })

  // 앞의 까닭은 다시 보내는 순간 버린다. 남겨 두면 결과를 모르던 것이 저장된 것으로 풀렸을 때 다시 나온다.
  test('거절된 뒤 다시 보낸 것의 결과를 몰랐다가 저장된 것을 알면 앞의 "저장하지 못했어요"가 다시 나오지 않는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    fake.editReply = reject(400, 'INVALID_INPUT')
    await askMove(page)
    await run(page).click()
    await back(page).click()
    await expectTold(page, '저장하지 못했어요', INVALID)

    fake.editReply = disconnect
    server.always('commandResult', disconnect)
    await saveButton(page).click()
    await drawn(confirm(page))
    await pressSettles(page)
    // 답을 받지 못하면 2초 간격으로 다섯 번 더 묻는다. 시계를 붙들어 기다리는 시간을 건너뛴다.
    await page.clock.pauseAt(new Date(Date.parse(AS_OF) + 120_000))
    await run(page).click()
    await passUntil(page, () => server.bodies('commandResult'), 6)
    await expect(confirm(page).getByRole('alert')).toContainText('저장됐는지 확인하지 못했어요')
    await page.clock.resume()
    await confirm(page).getByRole('button', { name: '닫기', exact: true }).last().click()
    await expect(alert(page, '저장됐는지 확인하지 못했어요')).toBeVisible()

    server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { classId: 'k13' } }))
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await expect(toast(page)).toBeVisible()
    await expect(pane(page).getByRole('alert')).toHaveCount(0)
    await expect(form(page)).not.toContainText('저장하지 못했어요')
  })

  test('확인창에서 안 예약 생김과 정지도 창을 닫으면 위쪽에 남는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ' })
    await askMove(page)
    fake.now.set('k13', { confirmedCount: 1 })
    await run(page).click()
    await back(page).click()
    await expectTold(page, '그사이 예약이나 대기가 생겼어요', RESERVED)

    // 이제 제목만 남아 확인창 없이 보낸다. 앞의 안내는 새 답으로 바뀐다.
    fake.editReply = changed
    server.always('centers', succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended' }]))
    await handStops(page)
    await saveButton(page).click()
    await expect(alert(page, '그사이 센터가 정지됐어요')).toBeVisible()
    await expect(alert(page, '그사이 예약이나 대기가 생겼어요')).toHaveCount(0)
  })

  test('확인창 없이 거절된 뒤 시각을 고쳐 저장하면 앞의 거절이 아니라 새로 확인을 받는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    fake.editReply = reject(400, 'INVALID_INPUT')
    await fill(page, { title: 'ㄱ' })
    await saveButton(page).click()
    await expectTold(page, '저장하지 못했어요', INVALID)
    fake.editReply = null
    await handStops(page)
    await askMove(page)
    await expect(confirm(page).getByRole('alert')).toHaveCount(0)
    // 보내지 않고 닫으면 앞의 안내가 그대로 있다.
    await confirm(page).getByRole('button', { name: '닫기', exact: true }).last().click()
    await expectTold(page, '저장하지 못했어요', INVALID)
    await handStops(page)
    await saveButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(toast(page)).toBeVisible()
    expect(fake.bodies().at(-1)).toMatchObject({ title: 'ㄱ', startsAt: expect.any(String) })
  })
})

test.describe('나가기와 다른 변경', () => {
  test('왼쪽에서 다른 수업을 고르면 묻는다. 날짜만 바꾸면 적던 것이 남는다', async ({ page, server }) => {
    serveEdit(server)
    await openAsHead(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ' })
    await row(page, '저녁 리포머 밸런스').getByRole('link').click()
    await expect(leaving(page)).toBeVisible()
    await leaving(page).getByRole('button', { name: '계속 입력하기' }).click()
    await expectValues(page, { title: 'ㄱ' })
    await button(page, '주').click()
    await expect(page).toHaveURL(`${LIST}/k13/edit?date=2027-01-14&view=week`)
    await expect(leaving(page)).toHaveCount(0)
    await expectValues(page, { title: 'ㄱ' })
    await logOut(page)
    await expect(leaving(page)).toBeVisible()
    await leaving(page).getByRole('button', { name: '계속 입력하기' }).click()
    await row(page, '주말 매트 베이직').getByRole('link').click()
    await leaveTo(page, detailTitle(page), '입력한 내용이 사라져요')
    await expect(page).toHaveURL(`${LIST}/k12?date=2027-01-14&view=week`)
    await editLink(page).click()
    await expectValues(page, { title: '주말 매트 베이직' })
  })

  test('AW-23 edit-busy, edit-busy-leave: 저장 중에 나가면 묻고, 상세는 새 값을 읽을 때까지 다른 변경을 막는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k7') })
    await fill(page, { instructor: '박샘플' })
    const slow = held(fake.save)
    fake.editReply = slow.answer
    await saveButton(page).click()
    await expect(saveButton(page)).toHaveAttribute('aria-busy', 'true')
    await look(page, WIDTHS)
    await resize(page, 1440)
    await form(page).getByRole('link', { name: '취소' }).click()
    const asked = page.getByRole('dialog', { name: '처리 중인 일이 있어요' })
    await expect(asked).toHaveText(/지금 나가도 처리는 계속돼요\. 결과는 이 화면에서 바로 확인할 수 없어요\./)
    await expect(asked).not.toContainText('따로 입력하던 내용')
    await look(page, [360, 1440])
    await resize(page, 1440)
    await leaveTo(page, detailTitle(page), '처리 중인 일이 있어요')
    await expect(button(page, '폐강')).toHaveAccessibleDescription(UPDATING)
    await expect(button(page, '폐강')).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByRole('region', { name: '명단' }).getByRole('button', { name: /대리 취소$/ }).first()).toHaveAttribute('aria-disabled', 'true')
    // 다시 열면 앞의 저장이 끝나고 새로 읽을 때까지 채우지 않는다.
    await editLink(page).click()
    await expect(pane(page)).toContainText('앞서 누른 저장을 처리하고 있어요')
    await look(page, [360, 1440])
    slow.release()
    await expectValues(page, { instructor: '박샘플' })
    await expect(page.getByRole('status').filter({ hasText: '앞서 보낸 것이 처리됐어요' })).toBeVisible()
    await page.goBack()
    await expect(button(page, '폐강')).not.toHaveAttribute('aria-disabled', 'true')
    await expect(detail(page).locator('header')).toContainText('박샘플')
    expect(fake.edits).toHaveLength(1)
  })

  test('저장이 끝나도 상세가 새 수업 정보를 읽을 때까지 출석, 대리 취소, 폐강을 막는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    await openAsHead(page, server, { path: editPath('k7') })
    await fill(page, { instructor: '박샘플' })
    const saving = held(fake.save)
    fake.editReply = saving.answer
    await saveButton(page).click()
    await form(page).getByRole('link', { name: '취소' }).click()
    await leaveTo(page, detailTitle(page), '처리 중인 일이 있어요')
    await expect(button(page, '폐강')).toHaveAccessibleDescription(UPDATING)
    const reading = held(fake.usual.info)
    fake.answers.info = reading.answer
    saving.release()
    await expect(page.getByRole('status').filter({ hasText: '앞서 보낸 것이 처리됐어요' })).toBeVisible()
    await expect(button(page, '폐강')).toHaveAttribute('aria-disabled', 'true')
    await expect(button(page, '폐강')).toHaveAccessibleDescription(UPDATING)
    await expect(detail(page).locator('header')).not.toContainText('박샘플')
    reading.release()
    await expect(detail(page).locator('header')).toContainText('박샘플')
    await expect(button(page, '폐강')).not.toHaveAttribute('aria-disabled', 'true')
  })

  test('저장 중에 나갔다 다시 연 화면은 앞의 저장의 결과를 몰라도 새로 읽은 값으로 채운다', async ({ page, server }) => {
    const fake = serveEdit(server)
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: editPath('k7') })
    await fill(page, { instructor: '박샘플' })
    const slow = held(disconnect)
    fake.editReply = slow.answer
    await saveButton(page).click()
    await form(page).getByRole('link', { name: '취소' }).click()
    await leaveTo(page, detailTitle(page), '처리 중인 일이 있어요')
    await editLink(page).click()
    await expect(pane(page)).toContainText('앞서 누른 저장을 처리하고 있어요')
    // 저장은 됐는데 답이 끊긴다.
    fake.now.set('k7', { ...fake.now.get('k7'), instructorName: '박샘플' })
    slow.release()
    await expectValues(page, { instructor: '박샘플' })
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(alert(page, '저장됐는지 확인하지 못했어요')).toBeVisible()
  })

  /** 확인창이 다 나온 뒤 실행하고, 보내기 시작한 것을 본다. */
  async function pressRun(dialog: Locator, name: string) {
    await drawn(dialog)
    await dialog.getByRole('button', { name, exact: true }).click()
    await expect(dialog.locator('button[aria-busy=true]')).toBeVisible()
  }

  /** 상세에서 처리 중인 것을 두고 수정으로 옮겨 강사를 고친다. */
  async function editWhileRunning(page: Page, why: string) {
    void move(page, editPath('k7'))
    await leaveTo(page, title(page), '처리 중인 일이 있어요')
    await fill(page, { instructor: '박샘플' })
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(saveButton(page)).toHaveAccessibleDescription(why)
  }

  test('저장 중에 센터를 바꾸면 늦은 거절로 아무것도 하지 않는다', async ({ page, server }) => {
    const fake = serveEdit(server, { byAppAdmin: true })
    await openAsAppAdminInCenter(page, server, { path: editPath('k13') })
    await fill(page, { title: 'ㄱ' })
    const slow = held(denied)
    fake.editReply = slow.answer
    await saveButton(page).click()
    await expect(saveButton(page)).toHaveAttribute('aria-busy', 'true')
    const picker = await openSwitch(page, staffCenter('c1'))
    await picker.getByRole('button', { name: /가상 센터 c2/ }).click()
    await leaveTo(page, schedule(page), '처리 중인 일이 있어요')
    await expect(page).toHaveURL('/centers/c2/classes')
    slow.release()
    await page.waitForTimeout(500)
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(page.getByText(/수업을 저장하지 않았어요/)).toHaveCount(0)
  })

  test('로그아웃하면 묻고, 앞 계정이 고치던 것과 모르는 결과를 남기지 않는다', async ({ page, server }) => {
    const fake = serveEdit(server)
    fake.editReply = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: editPath('k9') })
    await fill(page, { title: 'ㄱ' })
    await saveButton(page).click()
    await expect(alert(page, '저장됐는지 확인하지 못했어요')).toBeVisible()
    await logOut(page)
    await leaveTo(page, button(page, '로그인'), '입력한 내용이 사라져요')
    await expect(page.getByText(/저장됐는지 확인하지 못했어요/)).toHaveCount(0)
    expect(fake.edits).toHaveLength(1)
  })

  test('출석을 저장하는 중이면 저장을 막고, 끝나면 푼다', async ({ page, server }) => {
    const fake = serveEdit(server)
    const marking = held(async (route) => {
      fake.marks.set('k7-b7', 'present')
      await succeed<BookingResultSuccess>({ bookingId: 'k7-b7' })(route)
    })
    let sent = false
    fake.replies.set('k7-b7', (route) => {
      sent = true
      return marking.answer(route)
    })
    await openAsHead(page, server, { path: detailPath('k7') })
    // 명단은 드러난 뒤 0.5초 동안의 누름을 받지 않는다. 느린 PC에서는 드러나는 데도 오래 걸려 받을 때까지 쉬었다 누른다.
    await expect(async () => {
      await handStops(page)
      if (!sent) await button(page, '한예제 출석').click()
      await expect.poll(() => sent, { timeout: 1_000 }).toBe(true)
    }).toPass()
    await editWhileRunning(page, '출석을 저장하는 동안에는 수업을 수정할 수 없어요.')
    await look(page, [360, 1440])
    marking.release()
    await expect(saveButton(page)).not.toHaveAttribute('aria-disabled', 'true')
    await expectValues(page, { instructor: '박샘플' })
  })

  test('대리 취소를 하는 중이면 저장을 막고, 끝나면 수업을 새로 읽어 푼다', async ({ page, server }) => {
    const fake = serveEdit(server)
    const cancelling = held(fake.cancel)
    fake.cancelReplies.set('k7-b7', cancelling.answer)
    await openAsHead(page, server, { path: detailPath('k7') })
    await button(page, '한예제 대리 취소').click()
    const dialog = page.getByRole('dialog', { name: '예약 대리 취소' })
    await pressRun(dialog, '예약 취소')
    await editWhileRunning(page, '대리 취소를 하는 동안에는 수업을 수정할 수 없어요.')
    const reads = fake.count('info')
    cancelling.release()
    await expect(saveButton(page)).not.toHaveAttribute('aria-disabled', 'true')
    await expectValues(page, { instructor: '박샘플' })
    expect(fake.count('info')).toBeGreaterThan(reads)
    await saveButton(page).click()
    await expect(toast(page)).toBeVisible()
  })

  test('폐강하는 중이면 저장을 막고, 끝나면 입력을 거둔다', async ({ page, server }) => {
    const fake = serveEdit(server)
    const closing = held(fake.close)
    fake.closeReply = closing.answer
    await openAsHead(page, server, { path: detailPath('k7') })
    await button(page, '폐강').click()
    const dialog = page.getByRole('dialog', { name: '수업을 폐강할까요?' })
    await pressRun(dialog, '폐강')
    await editWhileRunning(page, '폐강하는 동안에는 수업을 수정할 수 없어요.')
    closing.release()
    await expect(pane(page)).toContainText('폐강한 수업은 수정할 수 없어요')
    expect(fake.edits).toEqual([])
  })
})

for (const [width, height] of SIZES) {
  test(`실행 줄은 칸을 가리지 않고 막힌 까닭이 늘 보인다: ${width}×${height}`, async ({ page, server }) => {
    serveEdit(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: editPath('k13') })
    await expectReasonStays(page, NOTHING, saveButton(page))
    // 여러 줄 칸은 브라우저가 칸 전체가 아니라 글의 끝만 드러내므로(notice-new.spec.ts) 그다음 칸부터 내려간다.
    await expectTabUncovered(page, field(page, 'instructor'), 20)
  })
}
