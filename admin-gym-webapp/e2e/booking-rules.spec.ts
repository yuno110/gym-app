import type { Locator, Page } from '@playwright/test'
import type { AdminCentersSuccess, CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed } from './fake/auth'
import { UNKNOWN } from './fake/commands'
import { accountButton, leaveTo, menus, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { RULES, RULES_PATH, rulesParts, rulesTitle, serveSettings } from './fake/settings'
import {
  ALL_WIDTHS,
  expect,
  expectOnPlate,
  expectReasonInView,
  expectReasonStays,
  expectTabUncovered,
  look,
  SIZES,
  test,
  watchBarSticking,
} from './fake/test'

// AW-50 예약 규칙 설정(작업 6-3). 이어 누르기는 dialog-press.spec.ts에도 있다.
test.use({ workScreens: true })

const WIDTHS = [...ALL_WIDTHS, 599, 600, 1023]
const TOAST = '예약 규칙을 저장했어요. 앞으로 개설하는 수업부터 적용돼요.'
const LOST = '저장됐는지 확인하지 못했어요. 다시 저장하지 마세요.'
const HOW =
  '다시 읽어서 현재값이 바뀌었는지 비교해 주세요. 확인한 뒤 더 바꾸려면 브라우저를 새로고침해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.'
const HOW_IN_DIALOG = '다시 읽어서 현재값이 바뀌었는지 비교해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.'
const REREAD =
  '입력한 내용이 사라져요저장하지 않고 다시 읽으면 입력한 내용을 다시 불러올 수 없어요.계속 입력하기다시 읽기'
const DRIFT = '그사이 예약 규칙이 바뀌었어요'
const DRIFT_LINE = `${DRIFT}. 저장하지 않았어요. 새 현재값을 확인하고 다시 저장해 주세요. 입력한 값은 그대로 있어요.`
const SUSPENDED = '센터 정지 중에는 조회만 할 수 있어요'
const R = expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const suspendedNow = succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended', statusVersion: 2 }])
const DONE = succeed<CommandResultSuccess>({ state: 'DONE', result: { centerId: 'c1' } })

const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text })
const members = (page: Page) => page.getByRole('heading', { name: '회원 목록', level: 1 })
const run = (ask: Locator, name = '저장') => ask.getByRole('button', { name, exact: true })
const isBlocked = (it: Locator) => expect(it).toHaveAttribute('aria-disabled', 'true')
const isOpen = (it: Locator) => expect(it).not.toHaveAttribute('aria-disabled')
/** 칸이 든 줄 */
const rowOf = (field: Locator) => field.locator('xpath=ancestor::div[2]')

/** 두 칸을 고친다. 시안 edited와 같다. */
async function edit(page: Page) {
  const { cancel, remind } = rulesParts(page)
  await cancel.fill('180')
  await remind.fill('120')
}
/** 저장을 눌러 확인창이 나올 때까지 */
async function openAsk(page: Page) {
  const { submit, ask } = rulesParts(page)
  await submit.click()
  await drawn(ask)
  return ask
}

test.describe('예약 규칙', () => {
  test('AW-50 rules: 메뉴에서 열면 다섯 값과 풀이가 보이고, 바꾼 것이 없으면 저장할 수 없다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server)
    await menus(page).rail.getByRole('link', { name: '센터 설정' }).click()
    await expect(page).toHaveURL(RULES_PATH)
    await expect(rulesTitle(page)).toBeFocused()
    const { form, open, book, cancel, remind, wait, submit, undo } = rulesParts(page)
    for (const [field, value, now] of [
      [open, '10080', '현재값 10,080분 수업 시작 7일 전'],
      [book, '30', '현재값 30분 수업 시작 30분 전'],
      [cancel, '60', '현재값 60분 수업 시작 1시간 전'],
      [remind, '60', '현재값 60분 수업 시작 1시간 전'],
      [wait, '3', '현재값 3명 수업마다 3명'],
    ] as const) {
      await expect(field).toHaveValue(value)
      await expect(field).toHaveAccessibleDescription(new RegExp(`${now}$`))
    }
    await expect(wait).toHaveAccessibleDescription(/^수업을 개설할 때나 템플릿에 대기 정원을 적으면 그 수를 써요\./)
    await expect(page.getByRole('main')).toContainText(
      '바꾼 규칙은 앞으로 개설하는 수업부터 적용돼요이미 개설한 수업의 예약 시각과 대기 정원은 바뀌지 않아요.',
    )
    await expect(form.getByText('바꿈')).toHaveCount(0)
    await isBlocked(undo)
    await isBlocked(submit)
    await expect(submit).toHaveAccessibleDescription('바꾼 값이 없어요.')
    // 같은 수를 다르게 적은 것은 바꾼 것이 아니다. Enter로도 내지 못한다.
    await cancel.fill(' 060')
    await cancel.press('Enter')
    await expect(submit).toHaveAccessibleDescription('바꾼 값이 없어요.')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(fake.reads).toBe(1)
    await look(page, WIDTHS)
  })

  test('AW-50 edited: 바꾼 칸에만 표시와 새 풀이가 나오고, 되돌리면 현재값으로 돌아간다', async ({ page, server }) => {
    serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { form, cancel, remind, wait, submit, undo } = rulesParts(page)
    await edit(page)
    await expect(rowOf(cancel)).toContainText('바꿈수업 시작 3시간 전')
    await expect(rowOf(remind)).toContainText('바꿈수업 시작 2시간 전')
    await expect(form.getByText('바꿈')).toHaveCount(2)
    await isOpen(submit)
    await look(page, WIDTHS)
    await wait.fill('0')
    await expect(rowOf(wait)).toContainText('바꿈대기를 받지 않음')
    // 숫자가 아니면 풀지 않는다.
    await wait.fill('')
    await expect(rowOf(wait)).toContainText('바꿈')
    await expect(rowOf(wait)).not.toContainText('받지 않음')
    await undo.click()
    await expect(cancel).toHaveValue('60')
    await expect(remind).toHaveValue('60')
    await expect(wait).toHaveValue('3')
    await expect(form.getByText('바꿈')).toHaveCount(0)
    await expect(undo).toBeFocused()
    // 되돌렸으므로 묻지 않고 나간다.
    await move(page, '/centers/c1/members')
    await expect(members(page)).toBeVisible()
  })

  test('AW-50 invalid: 틀린 칸마다 알리고, 1년을 넘긴 칸은 위쪽 요약에만 이름을 붙이며, 읽지도 보내지도 않는다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { form, open, book, cancel, remind, wait, submit, ask } = rulesParts(page)
    await open.fill('30')
    await book.fill('60')
    await cancel.fill('525601')
    await remind.fill('0')
    await wait.fill('')
    await submit.click()
    const summary = page.getByRole('alert').filter({ hasText: '고칠 곳이 있어요' })
    await expect(summary).toBeFocused()
    await expect(summary.getByRole('button')).toHaveText([
      '예약 오픈은 예약 마감보다 커야 해요.',
      '예약 마감은 예약 오픈보다 작아야 해요.',
      '취소 마감: 최대 1년까지 정할 수 있어요.',
      '수업 시작 전 알림은 1 이상의 숫자로 입력해 주세요.',
      '대기 정원을 입력해 주세요. 받지 않으면 0을 적어 주세요.',
    ])
    await expect(cancel).toHaveAccessibleDescription(/^최대 1년까지 정할 수 있어요\./)
    await expect(cancel).toHaveAttribute('aria-invalid', 'true')
    await expect(ask).toHaveCount(0)
    expect([fake.reads, fake.saved]).toEqual([1, []])
    await look(page, WIDTHS)
    // 한 줄을 누르면 그 칸으로 간다.
    await summary.getByRole('button', { name: '취소 마감' }).click()
    await expect(cancel).toBeFocused()
    // 한쪽을 고치면 짝의 오류도 함께 사라진다.
    await open.fill('10080')
    await expect(form.getByText('예약 마감은 예약 오픈보다 작아야 해요.')).toHaveCount(0)
    await expect(book).not.toHaveAttribute('aria-invalid')
  })

  test('AW-50 loading, error: 읽기 전이나 읽지 못하면 칸을 열지 않는다', async ({ page, server }) => {
    const fake = serveSettings(server)
    // 설정이 없는 센터도 이 코드다.
    fake.read = reject(500, 'INTERNAL_ERROR')
    const held = server.hold('settings')
    const stuck = await watchBarSticking(page)
    await openAsHead(page, server, { path: RULES_PATH })
    await expect(page.getByText('예약 규칙을 불러오고 있어요')).toBeVisible()
    await expect(rulesParts(page).form).toHaveCount(0)
    await expectOnPlate(page, '예약 규칙을 불러오고 있어요')
    await look(page)
    held.release()
    await expect(page.getByText('예약 규칙을 불러오지 못했어요')).toBeVisible()
    await expect(rulesParts(page).form).toHaveCount(0)
    await expectOnPlate(page, '예약 규칙을 불러오지 못했어요')
    await look(page, WIDTHS)
    expect(await stuck()).toBe(false)
    fake.read = null
    await button(page, '다시 시도').click()
    await expect(rulesTitle(page)).toBeFocused()
    await expect(rulesParts(page).open).toHaveValue('10080')
  })

  test('떠났다 돌아오면 앞서 읽은 값으로 칸을 열지 않고 새로 읽는다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    await expect(rulesParts(page).open).toHaveValue('10080')
    await move(page, '/centers/c1/members')
    await expect(members(page)).toBeVisible()
    fake.now = { ...RULES, openBeforeMin: 20_160 }
    const held = server.hold('settings')
    await move(page, RULES_PATH)
    await expect(page.getByText('예약 규칙을 불러오고 있어요')).toBeVisible()
    await expect(rulesParts(page).form).toHaveCount(0)
    held.release()
    await expect(rulesParts(page).open).toHaveValue('20160')
  })

  test('다시 읽기는 고친 값이 있으면 묻고, 그래도 다시 읽으면 새 현재값으로 처음부터 연다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, reread } = rulesParts(page)
    await cancel.fill('180')
    fake.now = { ...RULES, cancelBeforeMin: 90 }
    await reread.click()
    const asked = page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
    await drawn(asked)
    await expect(asked).toHaveText(REREAD)
    await look(page, WIDTHS)
    await page.setViewportSize({ width: 1440, height: 900 })
    await button(page, '계속 입력하기').click()
    await expect(cancel).toHaveValue('180')
    await expect(reread).toBeFocused()
    expect(fake.reads).toBe(1)
    await reread.click()
    await leaveTo(page, rulesTitle(page), '입력한 내용이 사라져요', '다시 읽기')
    await expect(cancel).toHaveValue('90')
    await expect(rulesTitle(page)).toBeFocused()
    expect(fake.reads).toBe(2)
  })

  test('다시 읽다 권한으로 거절되면 확인한 뒤, 최고 관리자는 이 화면으로 돌아오고 코치가 됐으면 첫 화면으로 간다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, reread } = rulesParts(page)
    await expect(cancel).toHaveValue('60')
    server.next('settings', reject(403, 'ACCESS_DENIED'))
    fake.now = { ...RULES, cancelBeforeMin: 90 }
    await reread.click()
    await expect(cancel).toHaveValue('90')
    await expect(page).toHaveURL(RULES_PATH)
    // 예약 규칙을 볼 수 없는 코치가 됐다. 막힌 화면에 두지 않는다.
    server.next('settings', reject(403, 'ACCESS_DENIED'))
    server.always('centers', succeed<AdminCentersSuccess>([center('coach', ['schedule_read'])]))
    await reread.click()
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await expect(page).toHaveURL(/^[^?]*\/centers\/c1\/classes(\?|$)/)
  })

  test('AW-50 leave: 고친 채 다른 메뉴로 가면 묻는다', async ({ page, server }) => {
    serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    await edit(page)
    await menus(page).rail.getByRole('link', { name: '회원' }).click()
    await leaveTo(page, members(page), '입력한 내용이 사라져요')
  })
})

test.describe('저장', () => {
  test('AW-50 ask: 바뀌는 칸만 보이고, 다섯 값을 한 번 보낸 뒤 저장한 값이 현재값이 된다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { form, cancel, submit } = rulesParts(page)
    await edit(page)
    const ask = await openAsk(page)
    expect(fake.reads).toBe(2)
    await expect(ask).toContainText('취소 마감지금 60분, 수업 시작 1시간 전저장하면 180분, 수업 시작 3시간 전')
    await expect(ask).toContainText('수업 시작 전 알림지금 60분, 수업 시작 1시간 전저장하면 120분, 수업 시작 2시간 전')
    await expect(ask).not.toContainText('예약 오픈')
    await expect(ask.getByRole('listitem')).toHaveText([
      '앞으로 개설하는 수업부터 적용돼요.',
      '이미 개설한 수업은 바뀌지 않아요. 예약과 대기가 없는 수업의 예약 시각만 수업마다 고칠 수 있어요.',
      '회원에게는 알림이 가지 않아요.',
      '이 창을 연 뒤에 다른 관리자가 바꾼 값이 있어도, 지금 저장하는 다섯 값이 남아요.',
    ])
    // 최고 관리자에게도 앱 관리자에게도 사유를 묻지 않는다.
    await expect(ask.getByRole('textbox')).toHaveCount(0)
    await look(page, WIDTHS)
    await handStops(page)
    await run(ask).dblclick()
    await expect(ask).toHaveCount(0)
    await expect(toast(page, TOAST)).toBeVisible()
    expect(fake.saved).toEqual([{ ...RULES, cancelBeforeMin: 180, remindBeforeMin: 120, requestId: R }])
    await expect(cancel).toHaveValue('180')
    await expect(cancel).toHaveAccessibleDescription('현재값 180분 수업 시작 3시간 전')
    await expect(form.getByText('바꿈')).toHaveCount(0)
    await expect(submit).toHaveAccessibleDescription('바꾼 값이 없어요.')
    // 끝난 뒤 다시 읽고, 이어서 또 고쳐 저장할 수 있다.
    await expect.poll(() => fake.reads).toBe(3)
    await cancel.fill('60')
    await run(await openAsk(page)).click()
    await expect.poll(() => fake.saved.length).toBe(2)
    await expect(cancel).toHaveAccessibleDescription('현재값 60분 수업 시작 1시간 전')
  })

  test('저장한 뒤 다시 읽지 못해도 저장하기 전의 값을 현재값이라고 하지 않는다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel } = rulesParts(page)
    await cancel.fill('180')
    const ask = await openAsk(page)
    fake.read = unavailable
    await run(ask).click()
    await expect(toast(page, TOAST)).toBeVisible()
    await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
    await expect(cancel).toHaveAccessibleDescription('현재값 180분 수업 시작 3시간 전')
    await look(page)
  })

  test('1년을 넘는 옛 값은 그대로 두고 다른 칸을 저장할 수 있고, 그 값도 그대로 보낸다', async ({ page, server }) => {
    const old = { ...RULES, openBeforeMin: 600_000 }
    const fake = serveSettings(server, old)
    await openAsHead(page, server, { path: RULES_PATH })
    const { open, cancel, submit } = rulesParts(page)
    await expect(open).toHaveAccessibleDescription('현재값 600,000분 수업 시작 416일 16시간 전')
    await open.fill('599999')
    await submit.click()
    await expect(alert(page, '고칠 곳이 있어요').getByRole('button')).toHaveText(['예약 오픈: 최대 1년까지 정할 수 있어요.'])
    await open.fill('600000')
    await cancel.fill('525600')
    await run(await openAsk(page)).click()
    await expect(toast(page, TOAST)).toBeVisible()
    expect(fake.saved).toEqual([{ ...old, cancelBeforeMin: 525_600, requestId: R }])
  })

  test('AW-50 drift: 그사이 바뀌었으면 확인창 대신 알리고, 고친 칸은 남기고 고치지 않은 칸은 새 값을 따른다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { form, open, cancel, remind, submit, ask } = rulesParts(page)
    await edit(page)
    fake.now = { ...RULES, openBeforeMin: 20_160, cancelBeforeMin: 90 }
    await submit.click()
    await expect(alert(page, DRIFT)).toBeVisible()
    await expect(ask).toHaveCount(0)
    await expect(cancel).toHaveValue('180')
    await expect(cancel).toHaveAccessibleDescription('현재값 90분 수업 시작 1시간 30분 전')
    await expect(remind).toHaveValue('120')
    await expect(open).toHaveValue('20160')
    await expect(form.getByText('바꿈')).toHaveCount(2)
    await isOpen(submit)
    await expect(submit).toHaveAccessibleDescription(DRIFT_LINE)
    await look(page, WIDTHS)
    // 새 현재값으로 다시 저장하면 다른 관리자가 바꾼 예약 오픈을 되돌리지 않는다.
    await run(await openAsk(page)).click()
    await expect(toast(page, TOAST)).toBeVisible()
    expect(fake.saved).toEqual([{ ...fake.now, cancelBeforeMin: 180, remindBeforeMin: 120, openBeforeMin: 20_160, requestId: R }])
    await expect(alert(page, DRIFT)).toHaveCount(0)
  })

  test('다른 관리자가 내가 적은 값과 같게 바꿨으면 저장할 것이 없다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit } = rulesParts(page)
    await cancel.fill('180')
    fake.now = { ...RULES, cancelBeforeMin: 180 }
    await submit.click()
    await expect(alert(page, DRIFT)).toBeVisible()
    // 저장할 것이 없으므로 다시 저장하라고 하지 않는다.
    await expect(alert(page, DRIFT)).toHaveText(`${DRIFT}저장하지 않았어요. 바꾼 값이 없어요.`)
    await isBlocked(submit)
    await expect(submit).toHaveAccessibleDescription('바꾼 값이 없어요.')
    await look(page, WIDTHS)
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      await expectReasonInView(page, '바꾼 값이 없어요.')
    }
    // 다시 고치면 저장할 수 있다.
    await cancel.fill('240')
    await expect(alert(page, DRIFT)).toContainText('새 현재값을 확인하고 다시 저장해 주세요.')
    await isOpen(submit)
    expect(fake.saved).toEqual([])
  })

  test('바뀜 알림이 나온 뒤 틀린 값으로 저장을 누르면 앞의 알림을 거두고 고칠 곳만 보인다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit } = rulesParts(page)
    await cancel.fill('180')
    fake.now = { ...RULES, cancelBeforeMin: 90 }
    await submit.click()
    await expect(alert(page, DRIFT)).toBeVisible()
    await cancel.fill('525601')
    await submit.click()
    const summary = alert(page, '고칠 곳이 있어요')
    await expect(summary).toBeFocused()
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(1)
    await expect(submit).not.toHaveAccessibleDescription(/바뀌었어요/)
    await look(page, WIDTHS)
    // 읽지 못했다는 안내도 같다.
    await cancel.fill('180')
    fake.read = unavailable
    await submit.click()
    await expect(alert(page, '잠시 문제가 생겼어요')).toBeVisible()
    await cancel.fill('')
    await submit.click()
    await expect(summary).toBeVisible()
    await expect(alert(page, '잠시 문제가 생겼어요')).toHaveCount(0)
    expect(fake.saved).toEqual([])
  })

  for (const how of ['뒤로 가기', '다시 읽기'] as const) {
    test(`저장을 누르고 읽는 사이 나가기를 물으면(${how}) 확인창을 열지 않고, 계속 입력하기면 다시 저장할 수 있다`, async ({ page, server }) => {
      const fake = serveSettings(server)
      await openAsHead(page, server, { path: '/centers/c1/members' })
      await expect(members(page)).toBeVisible()
      await move(page, RULES_PATH)
      const { cancel, submit, reread, ask } = rulesParts(page)
      const leaving = page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
      const askToLeave = () => (how === '뒤로 가기' ? page.goBack() : reread.click())
      await cancel.fill('180')
      const first = server.hold('settings')
      await submit.click()
      await first.arrived
      await askToLeave()
      await drawn(leaving)
      first.release()
      // 다시 읽기가 끝났다. 창 뒤의 버튼이 풀린다.
      await expect(submit).toHaveText('저장')
      await expect(ask).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(1)
      await look(page)
      await button(page, '계속 입력하기').click()
      await expect(leaving).toHaveCount(0)
      await expect(cancel).toHaveValue('180')
      await expect(ask).toHaveCount(0)
      await handStops(page)
      await run(await openAsk(page)).click()
      await expect(toast(page, TOAST)).toBeVisible()
      expect(fake.saved).toEqual([{ ...RULES, cancelBeforeMin: 180, requestId: R }])

      // 읽기가 끝나기 전에 나갔으면 어디에도 확인창이 뜨지 않는다.
      await cancel.fill('240')
      const second = server.hold('settings')
      await submit.click()
      await second.arrived
      const reads = fake.reads
      await askToLeave()
      await drawn(leaving)
      await button(page, how === '뒤로 가기' ? '나가기' : '다시 읽기').click()
      await expect(leaving).toHaveCount(0)
      second.release()
      if (how === '뒤로 가기') await expect(members(page)).toBeVisible()
      else await expect(cancel).toHaveValue('180')
      await expect.poll(() => fake.reads).toBeGreaterThanOrEqual(reads)
      await page.waitForTimeout(300)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(fake.saved).toHaveLength(1)
    })
  }

  for (const [name, width, openIt] of [
    ['계정 메뉴', 1440, async (page) => {
      await accountButton(page).click()
      return button(page, '로그아웃')
    }],
    ['비밀번호를 잊었을 때', 1440, async (page) => {
      await accountButton(page).click()
      await button(page, '비밀번호를 잊었을 때').click()
      const dialog = page.getByRole('dialog', { name: '비밀번호를 잊었을 때' })
      await drawn(dialog)
      return dialog
    }],
    ['메뉴 서랍', 768, async (page) => {
      await menus(page).drawerButton.click()
      return menus(page).drawer
    }],
  ] as [string, number, (page: Page) => Promise<Locator>][]) {
    test(`저장을 누르고 읽는 사이 다른 창(${name})이 열렸으면 확인창을 겹치지 않고, 닫고 다시 저장할 수 있다`, async ({ page, server }) => {
      await page.setViewportSize({ width, height: 900 })
      const fake = serveSettings(server)
      await openAsHead(page, server, { path: RULES_PATH })
      const { cancel, submit, ask } = rulesParts(page)
      await cancel.fill('180')
      const reading = server.hold('settings')
      await submit.click()
      await reading.arrived
      const opened = await openIt(page)
      await expect(opened).toBeVisible()
      reading.release()
      await expect(page.locator('form button[type=submit]')).toHaveText('저장')
      await page.waitForTimeout(300)
      await expect(opened).toBeVisible()
      await expect(ask).toHaveCount(0)
      await look(page, [width])
      await page.keyboard.press('Escape')
      await expect(opened).toHaveCount(0)
      await expect(cancel).toHaveValue('180')
      await expect(ask).toHaveCount(0)
      expect(fake.saved).toEqual([])
      await handStops(page)
      await run(await openAsk(page)).click()
      await expect(toast(page, TOAST)).toBeVisible()
      expect(fake.saved).toEqual([{ ...RULES, cancelBeforeMin: 180, requestId: R }])
    })
  }

  test('확인창을 열기 전에 읽지 못하면 열지도 보내지도 않고, 읽는 동안은 고치거나 다시 누를 수 없다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit, undo, ask } = rulesParts(page)
    await cancel.fill('180')
    fake.read = unavailable
    const held = server.hold('settings')
    await submit.click()
    await held.arrived
    await expect(submit).toHaveText('확인하는 중')
    await isBlocked(submit)
    await isBlocked(undo)
    await expect(cancel).toHaveAttribute('readonly')
    await submit.click({ force: true })
    held.release()
    const notice = alert(page, '잠시 문제가 생겼어요')
    await expect(notice).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await expect(ask).toHaveCount(0)
    await expect(cancel).toHaveValue('180')
    expect([fake.reads, fake.saved]).toEqual([2, []])
    fake.read = null
    await openAsk(page)
    await expect(notice).toHaveCount(0)
  })

  test('AW-50 fail: 일시 장애면 창 안에서 같은 요청으로 다시 시도한다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    await edit(page)
    const ask = await openAsk(page)
    fake.save = unavailable
    await run(ask).click()
    await expect(ask.getByRole('alert')).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await look(page)
    fake.save = null
    await run(ask, '다시 시도').click()
    await expect(toast(page, TOAST)).toBeVisible()
    // 일시 장애는 저절로 세 번까지 보내고, 다시 누른 것도 같은 R이다.
    expect(fake.saved).toHaveLength(4)
    for (const body of fake.saved) expect(body).toEqual(fake.saved[0])
  })

  test('AW-50 unknown: 결과를 모르면 저장을 막고, 다시 읽어 보낸 값과 현재값을 견줄 수 있다', async ({ page, server }) => {
    const fake = serveSettings(server)
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit, reread } = rulesParts(page)
    await edit(page)
    const ask = await openAsk(page)
    fake.save = disconnect
    await run(ask).click()
    await expect(ask.getByRole('alert')).toHaveText(`저장됐는지 확인하지 못했어요다시 저장하지 마세요. ${HOW_IN_DIALOG}`, { timeout: 10_000 })
    await look(page)
    expect(server.bodies('commandResult')[0]).toEqual({
      requestId: R,
      operation: 'update_center_settings',
      centerId: 'c1',
      input: { ...RULES, cancelBeforeMin: 180, remindBeforeMin: 120 },
    })
    await button(page, '돌아가기').click()
    await expect(alert(page, LOST)).toHaveText(LOST + HOW)
    await isBlocked(submit)
    await expect(submit).toHaveAccessibleDescription(LOST + ' ' + HOW)
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      await expectReasonStays(page, LOST, submit)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await look(page)
    // 사실은 저장됐다. 묻지 않고 다시 읽으며 보낸 값은 그대로다.
    fake.now = { ...RULES, cancelBeforeMin: 180, remindBeforeMin: 120 }
    await reread.click()
    await expect(cancel).toHaveAccessibleDescription('현재값 180분 수업 시작 3시간 전')
    await expect(cancel).toHaveValue('180')
    await isBlocked(submit)
    // 다른 화면에 다녀와도 막혀 있다.
    await move(page, '/centers/c1/members')
    await expect(members(page)).toBeVisible()
    await move(page, RULES_PATH)
    await expect(alert(page, LOST)).toBeVisible()
    await cancel.fill('60')
    await isBlocked(submit)
    expect(fake.saved).toHaveLength(1)
    await rulesParts(page).undo.click()
  })

  test('저장하는 중에 나갔다 돌아오면 끝난 뒤에 읽은 값으로 연다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { form, cancel } = rulesParts(page)
    await cancel.fill('180')
    const ask = await openAsk(page)
    const held = server.hold('settings')
    await run(ask).click()
    await held.arrived
    await expect(run(ask, '저장하는 중')).toBeVisible()
    await move(page, '/centers/c1/members')
    // 보내고 있는 값은 사라지지 않으므로 따로 입력하던 내용이 있다고 하지 않는다.
    await expect(page.getByRole('dialog', { name: '처리 중인 일이 있어요' })).toHaveText(
      '처리 중인 일이 있어요지금 나가도 처리는 계속돼요. 결과는 이 화면에서 바로 확인할 수 없어요.기다리기나가기',
    )
    await leaveTo(page, members(page), '처리 중인 일이 있어요')
    await move(page, RULES_PATH)
    // 저장하기 전의 값을 다 읽었어도 열지 않는다.
    await expect.poll(() => fake.reads).toBe(3)
    await page.waitForTimeout(300)
    await expect(page.getByText('앞서 누른 저장을 처리하고 있어요')).toBeVisible()
    await expect(form).toHaveCount(0)
    held.release()
    await expect(cancel).toHaveValue('180')
    await expect(toast(page, '앞서 보낸 것이 처리됐어요')).toContainText(`예약 규칙 · ${TOAST}`)
    expect(fake.saved).toHaveLength(1)
  })

  test('응답을 받지 못했어도 서버가 끝냈다고 하면 저장한 것이다', async ({ page, server }) => {
    const fake = serveSettings(server)
    server.always('commandResult', DONE)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel } = rulesParts(page)
    await cancel.fill('180')
    const ask = await openAsk(page)
    fake.save = disconnect
    fake.now = { ...RULES, cancelBeforeMin: 180 }
    await run(ask).click()
    await expect(toast(page, TOAST)).toBeVisible()
    await expect(cancel).toHaveAccessibleDescription('현재값 180분 수업 시작 3시간 전')
  })
})

test.describe('거절', () => {
  test('확인창이 뜬 뒤 다른 관리자가 같은 값으로 바꿔 서버가 거절하면 까닭을 알리고 다시 읽는다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit } = rulesParts(page)
    await cancel.fill('180')
    const ask = await openAsk(page)
    fake.save = reject(400, 'INVALID_INPUT')
    fake.now = { ...RULES, cancelBeforeMin: 180 }
    await run(ask).click()
    await expect(ask.getByRole('alert')).toHaveText(
      '저장하지 못했어요다른 관리자가 먼저 같은 값으로 바꿨을 수 있어요. 현재값을 확인해 주세요. 입력한 값은 그대로 있어요.',
    )
    await look(page)
    await button(page, '돌아가기').click()
    await expect(cancel).toHaveAccessibleDescription('현재값 180분 수업 시작 3시간 전')
    await expect(cancel).toHaveValue('180')
    await expect(submit).toHaveAccessibleDescription('바꾼 값이 없어요.')
  })

  test('저장하는 순간 정지됐으면 그렇다고 알리고 적던 값을 둔 채 막는다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit, undo } = rulesParts(page)
    await cancel.fill('180')
    const ask = await openAsk(page)
    fake.save = reject(409, 'STATE_CHANGED')
    server.always('centers', suspendedNow)
    await run(ask).click()
    await expect(ask.getByRole('alert')).toContainText('그사이 센터가 정지됐어요저장하지 않았어요.')
    await button(page, '돌아가기').click()
    await expect(cancel).toHaveValue('180')
    await expect(cancel).toHaveAttribute('readonly')
    for (const it of [submit, undo]) {
      await isBlocked(it)
      await expect(it).toHaveAccessibleDescription(new RegExp(SUSPENDED))
    }
    await move(page, '/centers/c1/members')
    await leaveTo(page, members(page))
  })

  test('권한은 그대로인데 거절되면 처음부터 다시 열고 저장하지 않았다고 알린다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel } = rulesParts(page)
    await cancel.fill('180')
    const ask = await openAsk(page)
    fake.save = reject(403, 'ACCESS_DENIED')
    await run(ask).click()
    await expect(page).toHaveURL(RULES_PATH)
    await expect(page.getByText('예약 규칙을 저장하지 않았어요. 현재값을 확인해 주세요.')).toBeVisible()
    await expect(cancel).toHaveValue('60')
    expect(fake.saved).toHaveLength(1)
  })
})

test.describe('역할', () => {
  test('AW-50 suspended: 정지 센터의 최고 관리자는 값만 본다', async ({ page, server }) => {
    serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH, suspended: true })
    const { form, submit, undo } = rulesParts(page)
    await expect(form.getByRole('textbox')).toHaveCount(5)
    for (const field of await form.getByRole('textbox').all()) await expect(field).toHaveAttribute('readonly')
    for (const it of [submit, undo]) {
      await isBlocked(it)
      await expect(it).toHaveAccessibleDescription(new RegExp(SUSPENDED))
    }
    await submit.click({ force: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await look(page, WIDTHS)
  })

  test('앱 관리자는 정지 센터에서도 저장하고, 사유 없이 같은 값을 보낸다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsAppAdminInCenter(page, server, { path: RULES_PATH, suspended: true })
    await rulesParts(page).wait.fill('0')
    const ask = await openAsk(page)
    await expect(ask.getByRole('textbox')).toHaveCount(0)
    await run(ask).click()
    await expect(toast(page, TOAST)).toBeVisible()
    expect(fake.saved).toEqual([{ ...RULES, waitCapacity: 0, requestId: R }])
  })

  test('AW-50 coach: 코치가 주소로 열면 막고 묻지 않는다', async ({ page, server }) => {
    const fake = serveSettings(server)
    await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: RULES_PATH })
    await expect(page.getByRole('main')).toContainText('볼 수 없는 화면이에요')
    expect(fake.reads).toBe(0)
  })

  test('다른 탭에서 계정이 바뀌면 앞 사람이 고치던 값이 남지 않는다', async ({ page, server }) => {
    serveSettings(server)
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit } = rulesParts(page)
    await cancel.fill('180')
    server.expireTokens()
    server.use({ ...HEAD, accountId: 'account-other', loginId: 'example-other' })
    await submit.click()
    await expect(cancel).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  })
})

test('탭으로 칸을 오갈 때 붙은 실행 줄이나 상단 바에 가리지 않는다', async ({ page, server }) => {
  serveSettings(server)
  await openAsHead(page, server, { path: RULES_PATH })
  for (const [width, height] of [[1280, 500], [360, 560]] as const) {
    await page.setViewportSize({ width, height })
    await expectReasonInView(page, '바꾼 값이 없어요.')
    await expectTabUncovered(page, rulesParts(page).open, 5)
  }
})
