import type { Locator, Page } from '@playwright/test'
import type { CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { disconnect, reject, succeed } from './fake/auth'
import { basicsOf, detailParts, formParts, serveCenters } from './fake/center-detail'
import { MOCKUP_CENTERS } from './fake/centers'
import { UNKNOWN } from './fake/commands'
import { accountButton, leaveTo, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdmin } from './fake/session'
import { ALL_WIDTHS, expect, expectOnPlate, expectReasonInView, expectReasonStays, expectTabUncovered, look, SIZES, test } from './fake/test'

// AW-73 센터 기본 정보 수정(작업 7-2)

const WIDTHS = [...ALL_WIDTHS, 1023]
const BODY = MOCKUP_CENTERS[1]!
const SUSPENDED = MOCKUP_CENTERS[4]!
const UNISSUED = MOCKUP_CENTERS[5]!
const detailPath = ({ centerId }: { centerId: string }) => `/platform/centers/${centerId}`
const editPath = (center: { centerId: string }) => `${detailPath(center)}/edit`
const PATH = editPath(BODY)
const PHONE = '010-0000-0099'
const R = expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string
const TOAST = '센터 기본 정보를 저장했어요'
const LOST = '저장됐는지 확인하지 못했어요. 다시 저장하지 마세요.'
const DRIFT = '그사이 센터 정보가 바뀌었어요'
const NOTHING = '바꾼 내용이 없어요.'
const DONE = succeed<CommandResultSuccess>({ state: 'DONE', result: { centerId: 'c2' } })
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')

const title = (page: Page) => page.getByRole('heading', { name: '센터 기본 정보 수정', level: 1 })
const listTitle = (page: Page) => page.getByRole('heading', { name: '센터 목록', level: 1 })
const banner = (page: Page) => page.getByRole('banner')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text })
const run = (ask: Locator, name = '저장') => ask.getByRole('button', { name, exact: true })
const parts = (page: Page) => formParts(page, '센터 기본 정보')
const isBlocked = (it: Locator) => expect(it).toHaveAttribute('aria-disabled', 'true')
const isOpen = (it: Locator) => expect(it).not.toHaveAttribute('aria-disabled')

async function openAsk(page: Page) {
  const { submit, asksSave } = parts(page)
  await submit.click()
  await drawn(asksSave)
  return asksSave
}

test('AW-73 edit: 상세에서 열면 새로 읽은 다섯 값이 있고, 바꾼 것이 없으면 저장할 수 없다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: detailPath(BODY) })
  await detailParts(page).panel('기본 정보').getByRole('link', { name: '기본 정보 수정' }).click()
  await expect(page).toHaveURL(PATH)
  await expect(title(page)).toBeFocused()
  const { form, name, address, phone, hours, intro, submit, undo } = parts(page)
  const now = fake.now('c2')
  await expect(name).toHaveValue(now.name)
  await expect(address).toHaveValue(now.address)
  await expect(phone).toHaveValue(now.phone)
  await expect(hours).toHaveValue(now.openingHours)
  await expect(intro).toHaveValue(now.description)
  await expect(page.getByRole('main')).toContainText('저장하면 회원 앱에 바로 보여요')
  await expect(form.getByText('바꿈')).toHaveCount(0)
  for (const it of [submit, undo]) {
    await isBlocked(it)
    await expect(it).toHaveAccessibleDescription(NOTHING)
  }
  // Enter로도 내지 못한다.
  await name.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(fake.reads.detail).toBe(2)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 360, height: 760 })
  await expectTabUncovered(page, name, 5)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await expectReasonInView(page, NOTHING)
  }
})

test('AW-73 edit-changed: 바꾼 칸에만 현재값을 보이고, 되돌리면 현재값이 되며 첫 칸으로 간다', async ({ page, server }) => {
  const fake = serveCenters(server)
  fake.change('c2', { description: '' })
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, name, phone, hours, intro, submit, undo } = parts(page)
  await phone.fill(PHONE)
  await expect(form).toContainText('바꿈현재값: 010-0000-0002')
  await expect(form.getByText('바꿈')).toHaveCount(1)
  await isOpen(submit)
  await look(page, WIDTHS)
  await hours.fill('쉼')
  await expect(form.getByText('현재값: 평일 07:00~22:00')).toHaveText('현재값: 평일 07:00~22:00\n토요일 09:00~17:00\n일요일 쉼')
  await intro.fill('새 소개')
  await expect(form).toContainText('현재값: 비어 있어요')
  await expect(form.getByText('바꿈')).toHaveCount(3)
  await undo.click()
  await expect(name).toBeFocused()
  await expect(phone).toHaveValue('010-0000-0002')
  await expect(intro).toHaveValue('')
  await expect(form.getByText('바꿈')).toHaveCount(0)
  await isBlocked(submit)
  // 되돌렸으므로 묻지 않고 나간다.
  await move(page, '/platform/centers')
  await expect(listTitle(page)).toBeVisible()
})

test('AW-73 edit-ask: 바꾸는 칸만 보이고, 다섯 값을 한 번 보낸 뒤 바뀐 값의 상세로 돌아간다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: detailPath(BODY) })
  await expect(detailParts(page).suspend).toBeVisible()
  await move(page, PATH)
  const { name, hours } = parts(page)
  await name.fill('가상 새 이름 ')
  await hours.fill('평일\n\n  주말')
  const now = basicsOf(fake.now('c2'))
  const ask = await openAsk(page)
  expect(fake.reads.detail).toBe(3)
  await expect(ask.getByRole('term')).toHaveText(['센터 이름', '운영 시간'])
  await expect(ask.getByRole('definition').first()).toHaveText(`지금:${now.name}저장하면:가상 새 이름`)
  await expect(ask.getByRole('listitem')).toHaveText([
    '회원 앱의 센터 검색과 안내에 바로 보여요.',
    '이 창을 연 뒤에 다른 관리자가 바꾼 값이 있어도, 지금 저장하는 다섯 값이 남아요.',
  ])
  await expect(ask.getByRole('textbox')).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await handStops(page)
  await run(ask).dblclick()
  await expect(page).toHaveURL(detailPath(BODY))
  await expect(toast(page, TOAST)).toBeVisible()
  const { title: named, panel } = detailParts(page)
  await expect(named('가상 새 이름')).toBeFocused()
  await expect(panel('기본 정보').getByRole('definition').nth(2)).toHaveText('평일\n\n  주말')
  await expect(page.getByRole('region', { name: '센터 목록' })).toContainText('가상 새 이름')
  expect(fake.saved).toEqual([{ ...now, name: '가상 새 이름 ', openingHours: '평일\n\n  주말', requestId: R }])
})

test('저장한 뒤 상세를 다시 읽지 못해도 저장하기 전의 값을 보이지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await parts(page).phone.fill(PHONE)
  const ask = await openAsk(page)
  fake.read = unavailable
  await run(ask).click()
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(page.getByText('새로 읽지 못했어요', { exact: true })).toBeVisible()
  await expect(detailParts(page).panel('기본 정보')).toContainText(PHONE)
})

test('발급 전 센터와 정지한 센터도 고칠 수 있고, 발급 전이면 회원 앱에 보인다고 하지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: editPath(UNISSUED) })
  await expect(page.getByRole('main')).toContainText('최고 관리자 계정을 만들기 전이라 회원 앱에 보이지 않아요')
  await parts(page).phone.fill(PHONE)
  const ask = await openAsk(page)
  await expect(ask.getByRole('listitem').first()).toHaveText('최고 관리자 계정을 만든 뒤부터 회원 앱에 보여요.')
  await expect(ask).not.toContainText('바로 보여요')
  await run(ask).click()
  await expect(detailParts(page).title(UNISSUED.name)).toBeVisible()
  await move(page, editPath(SUSPENDED))
  await expect(parts(page).name).toHaveValue(SUSPENDED.name)
  await parts(page).phone.fill(PHONE)
  await run(await openAsk(page)).click()
  await expect(page).toHaveURL(detailPath(SUSPENDED))
  await expect.poll(() => fake.saved.length).toBe(2)
})

test('고른 센터의 이름을 바꾸면 상단 바와 전환 목록에도 바로 보인다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { name } = parts(page)
  await name.fill('가상 새 이름')
  const ask = await openAsk(page)
  const held = server.hold('c2')
  await run(ask).click()
  await held.arrived
  // 저장하는 중에 그 센터로 들어간다.
  await move(page, '/platform/centers')
  await leaveTo(page, listTitle(page), '처리 중인 일이 있어요')
  await page.getByRole('region', { name: '센터 목록' }).getByRole('listitem').filter({ hasText: BODY.name }).getByRole('button').click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(banner(page)).toContainText(BODY.name)
  held.release()
  await expect(banner(page)).toHaveText('앱 관리자 모드가상 새 이름계정')
  await button(page, '가상 새 이름, 센터 전환').click()
  const switching = page.getByRole('dialog', { name: '센터 전환' })
  await expect(switching.getByRole('listitem').nth(1)).toContainText('가상 새 이름')
  await expect(banner(page)).toHaveText(/가상 새 이름/)
})

test('이름을 고친 뒤 전환 목록을 열면 다시 읽는 동안에도 옛 이름이 나오지 않는다', async ({ page, server }) => {
  serveCenters(server)
  // 목록을 먼저 읽어 두고 상세를 거쳐 고친다.
  await openAsAppAdmin(page, server)
  await page.getByRole('link', { name: BODY.name }).click()
  await detailParts(page).panel('기본 정보').getByRole('link', { name: '기본 정보 수정' }).click()
  await parts(page).name.fill('가상 새 이름')
  const ask = await openAsk(page)
  const held = server.hold('c2')
  await run(ask).click()
  await held.arrived
  await move(page, '/platform/centers')
  await leaveTo(page, listTitle(page), '처리 중인 일이 있어요')
  await page.getByRole('region', { name: '센터 목록' }).getByRole('listitem').filter({ hasText: BODY.name }).getByRole('button').click()
  await expect(page).toHaveURL('/centers/c2/classes')
  held.release()
  await expect(banner(page)).toHaveText('앱 관리자 모드가상 새 이름계정')
  const reading = server.hold('platformCenters')
  await button(page, '가상 새 이름, 센터 전환').click()
  await reading.arrived
  await expect(page.getByRole('dialog', { name: '센터 전환' })).toBeVisible()
  await expect(page.getByText(BODY.name)).toHaveCount(0)
  await expect(banner(page)).toContainText('가상 새 이름')
  reading.release()
  await expect(page.getByRole('dialog', { name: '센터 전환' }).getByRole('listitem').nth(1)).toContainText('가상 새 이름')
  await expect(page.getByText(BODY.name)).toHaveCount(0)
})

test('AW-73 edit-drift: 그사이 바뀌었으면 확인창 대신 바뀐 칸을 알리고, 고친 칸은 남기고 고치지 않은 칸은 새 값을 따른다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, phone, hours, address, submit, asksSave } = parts(page)
  await phone.fill(PHONE)
  fake.change('c2', { openingHours: '평일 06:00~23:00', phone: '010-0000-0077' })
  await submit.click()
  await expect(alert(page, DRIFT)).toHaveText(
    `${DRIFT}저장하지 않았어요. 바뀐 칸: 전화번호, 운영 시간. 현재값을 확인해 주세요. 입력한 값은 그대로 있어요.`,
  )
  await expect(asksSave).toHaveCount(0)
  await expect(phone).toHaveValue(PHONE)
  await expect(hours).toHaveValue('평일 06:00~23:00')
  await expect(form).toContainText('바꿈현재값: 010-0000-0077')
  await expect(form.getByText('바꿈')).toHaveCount(1)
  await isOpen(submit)
  await expect(submit).toHaveAccessibleDescription(new RegExp(`^${DRIFT}`))
  await look(page, WIDTHS)
  // 틀린 칸이 있으면 앞의 알림을 거두고 고칠 곳만 보인다.
  await address.fill('')
  await submit.click()
  await expect(alert(page, '고칠 곳이 있어요')).toBeFocused()
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(1)
  await address.fill(BODY.address)
  // 다시 저장해도 다른 관리자가 바꾼 운영 시간을 되돌리지 않는다.
  await run(await openAsk(page)).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.saved).toEqual([{ ...basicsOf(fake.now('c2')), openingHours: '평일 06:00~23:00', phone: PHONE, requestId: R }])
})

test('저장을 누르고 읽는 사이 계정 메뉴를 열었으면 확인창을 겹치지 않고, 닫고 다시 저장할 수 있다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { phone, submit, asksSave } = parts(page)
  await phone.fill(PHONE)
  const reading = server.hold('c2')
  await submit.click()
  await reading.arrived
  await accountButton(page).click()
  await expect(button(page, '로그아웃')).toBeVisible()
  reading.release()
  await expect(page.locator('form button[type=submit]')).toHaveText('저장')
  await page.waitForTimeout(300)
  await expect(asksSave).toHaveCount(0)
  await expect(button(page, '로그아웃')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, '로그아웃')).toHaveCount(0)
  await openAsk(page)
})

test('그사이 바뀐 뒤 되돌리기를 누르면 화면을 열 때의 값이 아니라 새 현재값이 된다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, name, phone, hours, submit, undo } = parts(page)
  await phone.fill(PHONE)
  await hours.fill('쉼')
  fake.change('c2', { openingHours: '평일 06:00~23:00', phone: '010-0000-0077' })
  await submit.click()
  await expect(alert(page, DRIFT)).toBeVisible()
  await undo.click()
  await expect(name).toBeFocused()
  await expect(phone).toHaveValue('010-0000-0077')
  await expect(hours).toHaveValue('평일 06:00~23:00')
  await expect(form.getByText('바꿈')).toHaveCount(0)
  await expect(alert(page, DRIFT)).toHaveCount(0)
  await isBlocked(submit)
  // 되돌렸으므로 묻지 않고 나간다.
  await move(page, '/platform/centers')
  await expect(listTitle(page)).toBeVisible()
  expect(fake.saved).toEqual([])
})

test('다른 관리자가 내가 적은 값과 같게 바꿨으면 저장할 것이 없다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { phone, submit } = parts(page)
  await phone.fill(PHONE)
  fake.change('c2', { phone: PHONE })
  await submit.click()
  await expect(alert(page, DRIFT)).toHaveText(`${DRIFT}저장하지 않았어요. ${NOTHING}`)
  await isBlocked(submit)
  await expect(submit).toHaveAccessibleDescription(NOTHING)
  await look(page)
  await phone.fill('010-0000-0098')
  await expect(alert(page, DRIFT)).toContainText('바뀐 칸: 전화번호.')
  await isOpen(submit)
  expect(fake.saved).toEqual([])
})

test('상한을 넘은 옛 값은 고치지 않은 칸이라도 막고, 줄이면 저장된다', async ({ page, server }) => {
  const fake = serveCenters(server)
  fake.change('c2', { address: '가'.repeat(201) })
  await openAsAppAdmin(page, server, { path: PATH })
  const { phone, address, submit, asksSave } = parts(page)
  await expect(address).toHaveAttribute('aria-invalid', 'true')
  await phone.fill(PHONE)
  await submit.click()
  await expect(alert(page, '고칠 곳이 있어요').getByRole('button')).toHaveText(['주소는 200자까지 적을 수 있어요.'])
  await expect(asksSave).toHaveCount(0)
  await look(page)
  await address.fill('가'.repeat(200))
  await run(await openAsk(page)).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.saved).toHaveLength(1)
})

test('줄바꿈의 꼴만 다른 옛 값은 바꾼 것으로 보지 않고 그대로 보낸다', async ({ page, server }) => {
  const fake = serveCenters(server)
  fake.change('c2', { openingHours: '평일\r\n주말' })
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, hours, phone } = parts(page)
  await hours.press('End')
  await hours.pressSequentially('!')
  await expect(form.getByText('바꿈')).toHaveCount(1)
  await hours.press('Backspace')
  await expect(form.getByText('바꿈')).toHaveCount(0)
  await phone.fill(PHONE)
  await run(await openAsk(page)).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.saved).toMatchObject([{ openingHours: '평일\r\n주말', phone: PHONE }])
})

test('AW-73 edit-loading, edit-error, edit-missing: 현재값 없이는 칸을 열지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  fake.read = unavailable
  const held = server.hold('c2')
  await openAsAppAdmin(page, server, { path: PATH })
  await expect(page.getByText('센터 정보를 불러오고 있어요')).toBeVisible()
  await expect(parts(page).form).toHaveCount(0)
  await expectOnPlate(page, '센터 정보를 불러오고 있어요')
  await look(page, WIDTHS)
  held.release()
  await expect(page.getByText('센터 정보를 읽을 수 없어 수정할 수 없어요')).toBeVisible()
  await expect(parts(page).form).toHaveCount(0)
  await expectOnPlate(page, '센터 정보를 읽을 수 없어 수정할 수 없어요')
  await look(page, WIDTHS)
  fake.read = reject(400, 'INVALID_INPUT')
  await button(page, '다시 시도').click()
  await expect(page.getByText('이 센터를 볼 수 없어요')).toBeVisible()
  await expectOnPlate(page, '이 센터를 볼 수 없어요')
  await look(page, WIDTHS)
  fake.read = null
  await page.getByRole('link', { name: '센터 목록으로', exact: true }).last().click()
  await expect(listTitle(page)).toBeVisible()
})

test('떠났다 돌아오면 앞서 읽은 값으로 칸을 열지 않고 새로 읽는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, phone } = parts(page)
  await expect(phone).toHaveValue('010-0000-0002')
  await move(page, '/platform/centers')
  await expect(listTitle(page)).toBeVisible()
  fake.change('c2', { phone: PHONE })
  const held = server.hold('c2')
  await move(page, PATH)
  await expect(page.getByText('센터 정보를 불러오고 있어요')).toBeVisible()
  await expect(form).toHaveCount(0)
  held.release()
  await expect(phone).toHaveValue(PHONE)
})

test('다시 읽기는 고친 값이 있으면 묻고, 그래도 다시 읽으면 새 현재값으로 처음부터 연다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { phone, reread } = parts(page)
  await phone.fill(PHONE)
  fake.change('c2', { phone: '010-0000-0077' })
  await reread.click()
  const asked = page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
  await drawn(asked)
  await expect(asked).toHaveText(
    '입력한 내용이 사라져요저장하지 않고 다시 읽으면 입력한 내용을 다시 불러올 수 없어요.계속 입력하기다시 읽기',
  )
  await look(page)
  await button(page, '계속 입력하기').click()
  await expect(phone).toHaveValue(PHONE)
  expect(fake.reads.detail).toBe(1)
  await reread.click()
  await leaveTo(page, title(page), '입력한 내용이 사라져요', '다시 읽기')
  await expect(phone).toHaveValue('010-0000-0077')
  expect(fake.reads.detail).toBe(2)
})

test('저장을 누르고 읽는 사이 나가기를 물으면 확인창을 열지 않고, 계속 입력하기면 다시 저장할 수 있다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: detailPath(BODY) })
  await expect(detailParts(page).suspend).toBeVisible()
  await move(page, PATH)
  const { phone, submit, undo, asksSave } = parts(page)
  await phone.fill(PHONE)
  const held = server.hold('c2')
  await submit.click()
  await held.arrived
  await expect(submit).toHaveText('확인하는 중')
  await isBlocked(undo)
  await expect(phone).toHaveAttribute('readonly')
  await page.goBack()
  await drawn(page.getByRole('dialog', { name: '입력한 내용이 사라져요' }))
  held.release()
  await expect(submit).toHaveText('저장')
  await expect(asksSave).toHaveCount(0)
  await button(page, '계속 입력하기').click()
  await expect(phone).toHaveValue(PHONE)
  await handStops(page)
  await run(await openAsk(page)).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.saved).toHaveLength(1)
})

test('확인창을 열기 전에 읽지 못하면 열지도 보내지도 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { phone, submit, asksSave } = parts(page)
  await phone.fill(PHONE)
  fake.read = unavailable
  await submit.click()
  const notice = alert(page, '잠시 문제가 생겼어요')
  await expect(notice).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await expect(asksSave).toHaveCount(0)
  await look(page)
  fake.read = null
  await openAsk(page)
  await expect(notice).toHaveCount(0)
  expect(fake.saved).toEqual([])
})

test('일시 장애면 창 안에서 같은 요청으로 다시 시도한다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await parts(page).phone.fill(PHONE)
  const ask = await openAsk(page)
  fake.save = unavailable
  await run(ask).click()
  await expect(ask.getByRole('alert')).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  fake.save = null
  await run(ask, '다시 시도').click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.saved).toHaveLength(4)
  for (const body of fake.saved) expect(body).toEqual(fake.saved[0])
})

test('AW-73 edit-unknown: 결과를 모르면 저장을 막고, 다시 읽어 보낸 값과 현재값을 견줄 수 있다', async ({ page, server }) => {
  const fake = serveCenters(server)
  server.always('commandResult', UNKNOWN)
  await openAsAppAdmin(page, server, { path: PATH })
  const { phone, submit } = parts(page)
  await phone.fill(PHONE)
  const now = basicsOf(fake.now('c2'))
  const ask = await openAsk(page)
  fake.save = disconnect
  await run(ask).click()
  await expect(ask.getByRole('alert')).toHaveText(
    '저장됐는지 확인하지 못했어요다시 저장하지 마세요. 센터 상세에서 값이 바뀌었는지 확인해 주세요. 계속 확인되지 않으면 운영 기록을 확인해 주세요.',
  )
  await look(page, WIDTHS)
  expect(server.bodies('commandResult')).toEqual([
    { operation: 'edit_center', centerId: 'c2', input: { ...now, phone: PHONE }, requestId: R },
  ])
  await button(page, '돌아가기').click()
  await expect(alert(page, LOST)).toHaveText(`${LOST}다시 읽어서 값이 바뀌었는지 비교해 주세요. 확인한 뒤 더 바꾸려면 브라우저를 새로고침해 주세요.다시 읽기`)
  await isBlocked(submit)
  await expect(submit).toHaveAccessibleDescription(new RegExp(`^${LOST}`))
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await expectReasonStays(page, LOST, submit, [0, 99_999])
  }
  await look(page, WIDTHS)
})

test('결과를 모르는 센터의 저장만 막고, 다시 읽어 같아져도 저장했다고 하지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  server.always('commandResult', UNKNOWN)
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, name, phone, submit } = parts(page)
  await phone.fill(PHONE)
  const ask = await openAsk(page)
  fake.save = disconnect
  await run(ask).click()
  await expect(ask.getByRole('alert')).toContainText('저장됐는지 확인하지 못했어요')
  await button(page, '돌아가기').click()
  await expect(form).toContainText('현재값: 010-0000-0002')
  // 사실은 저장됐다. 묻지 않고 다시 읽으며, 같아져도 화면이 성공이라고 하지 않는다.
  fake.change('c2', { phone: PHONE })
  await alert(page, LOST).getByRole('button', { name: '다시 읽기' }).click()
  await expect(form.getByText('바꿈')).toHaveCount(0)
  await expect(phone).toHaveValue(PHONE)
  await isBlocked(submit)
  await expect(toast(page, TOAST)).toHaveCount(0)
  // 다녀와도 막혀 있고, 다른 센터는 막지 않는다.
  await move(page, editPath(UNISSUED))
  await expect(name).toHaveValue(UNISSUED.name)
  await phone.fill('010-0000-0055')
  await isOpen(submit)
  await parts(page).undo.click()
  await move(page, PATH)
  await expect(alert(page, LOST)).toBeVisible()
  await expect(name).toHaveValue(BODY.name)
  await phone.fill('010-0000-0056')
  await isBlocked(submit)
  expect(fake.saved).toHaveLength(1)
  await parts(page).undo.click()
})

test('응답을 잃어도 서버가 끝냈다고 하면 저장한 것이다', async ({ page, server }) => {
  const fake = serveCenters(server)
  server.always('commandResult', DONE)
  await openAsAppAdmin(page, server, { path: PATH })
  await parts(page).phone.fill(PHONE)
  const ask = await openAsk(page)
  fake.save = (route) => {
    fake.change('c2', { phone: PHONE })
    return disconnect(route)
  }
  await run(ask).click()
  await expect(page).toHaveURL(detailPath(BODY))
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(detailParts(page).panel('기본 정보')).toContainText(PHONE)
})

test('저장하는 중에 나갔다 돌아오면 끝난 뒤에 읽은 값으로 연다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, phone } = parts(page)
  await phone.fill(PHONE)
  const ask = await openAsk(page)
  const held = server.hold('c2')
  await run(ask).click()
  await held.arrived
  await move(page, '/platform/centers')
  await leaveTo(page, listTitle(page), '처리 중인 일이 있어요')
  await move(page, PATH)
  await expect.poll(() => fake.reads.detail).toBe(3)
  await expect(page.getByText('앞서 누른 저장을 처리하고 있어요')).toBeVisible()
  await expect(form).toHaveCount(0)
  await look(page)
  held.release()
  await expect(phone).toHaveValue(PHONE)
  await expect(toast(page, '앞서 보낸 것이 처리됐어요')).toContainText(`${BODY.name} · ${TOAST}`)
  expect(fake.saved).toHaveLength(1)
})

test('서버가 값을 받지 않으면 까닭을 단정하지 않고 다시 읽으며 고친 값을 둔다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { phone, submit } = parts(page)
  await phone.fill(PHONE)
  const ask = await openAsk(page)
  fake.save = reject(400, 'INVALID_INPUT')
  const reads = fake.reads.detail
  await run(ask).click()
  await expect(ask.getByRole('alert')).toHaveText('저장하지 못했어요현재값을 확인해 주세요. 입력한 값은 그대로 있어요.')
  await look(page)
  await button(page, '돌아가기').click()
  await expect.poll(() => fake.reads.detail).toBe(reads + 1)
  await expect(phone).toHaveValue(PHONE)
  await isOpen(submit)
})

test('권한으로 거절되면 본인부터 다시 확인하고 목록에서 알린다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await parts(page).phone.fill(PHONE)
  const ask = await openAsk(page)
  fake.save = reject(403, 'ACCESS_DENIED')
  await run(ask).click()
  await expect(page).toHaveURL('/platform/centers')
  await expect(toast(page, '센터 기본 정보를 저장하지 않았어요. 센터 목록에서 다시 확인해 주세요.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('같은 이름은 자기 말고 다른 센터가 있을 때만 알린다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { name, phone } = parts(page)
  const SAME = '같은 이름의 센터가 있어요. 주소로 구별할 수 있는지 확인해 주세요.'
  await name.focus()
  await phone.focus()
  await expect(name).not.toHaveAccessibleDescription(SAME)
  await name.fill('가상 새벽 요가')
  await phone.focus()
  await expect(name).toHaveAccessibleDescription(SAME)
})
