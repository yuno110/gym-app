import type { Locator, Page } from '@playwright/test'
import type { CenterRefSuccess, CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { disconnect, HEAD, reject, succeed } from './fake/auth'
import { detailParts, formParts, serveCenters } from './fake/center-detail'
import { MOCKUP_CENTERS } from './fake/centers'
import { holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo, menus, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdmin } from './fake/session'
import { ALL_WIDTHS, expect, expectReasonStays, expectTabUncovered, look, SIZES, test } from './fake/test'

// AW-71 센터 생성(작업 7-2). 만든 센터는 지울 수 없으므로 두 번 만들지 않는 것을 여러 길로 본다. 이어 누르기는 dialog-press.spec.ts에도 있다.

const PATH = '/platform/centers/new'
const WIDTHS = [...ALL_WIDTHS, 1023]
const NAME = '가상 늘봄 필라테스'
const BASICS = {
  name: NAME,
  address: '가상시 서구 예시로 12, 2층',
  phone: '010-0000-0012',
  openingHours: '평일 06:30~22:30\n토요일 09:00~15:00',
  description: '소도구와 기구를 함께 쓰는 가상 센터예요.',
}
const RULES = { openBeforeMin: 10_080, bookBeforeMin: 30, cancelBeforeMin: 180, remindBeforeMin: 60, waitCapacity: 3 }
const R = expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string
const TOAST = '센터를 만들었어요. 이제 최고 관리자 계정을 만들어 주세요.'
const LOST = '생성됐는지 확인하지 못했어요. 다시 생성하지 마세요.'
const SAME = '같은 이름의 센터가 있어요. 주소로 구별할 수 있는지 확인해 주세요.'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')

const title = (page: Page) => page.getByRole('heading', { name: '센터 생성', level: 1 })
const listTitle = (page: Page) => page.getByRole('heading', { name: '센터 목록', level: 1 })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text })
const run = (ask: Locator, name = '생성') => ask.getByRole('button', { name, exact: true })
const parts = (page: Page) => formParts(page, '센터 생성')
const isBlocked = (it: Locator) => expect(it).toHaveAttribute('aria-disabled', 'true')
const isOpen = (it: Locator) => expect(it).not.toHaveAttribute('aria-disabled')

async function fill(page: Page, more: Partial<typeof BASICS> = {}) {
  const { name, address, phone, hours, intro, open, book, cancel, remind, wait } = parts(page)
  const basics = { ...BASICS, ...more }
  await name.fill(basics.name)
  await address.fill(basics.address)
  await phone.fill(basics.phone)
  await hours.fill(basics.openingHours)
  await intro.fill(basics.description)
  await open.fill('10080')
  await book.fill('30')
  await cancel.fill('180')
  await remind.fill('60')
  await wait.fill('3')
}
async function openAsk(page: Page) {
  const { submit, asksCreate } = parts(page)
  await submit.click()
  await drawn(asksCreate)
  return asksCreate
}

test('AW-71 new: 목록에서 열면 열 칸이 모두 비어 있고, 메뉴에서도 열 수 있다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server)
  await page.getByRole('region', { name: '센터 목록' }).getByRole('link', { name: '센터 생성' }).click()
  await expect(page).toHaveURL(PATH)
  await expect(title(page)).toBeFocused()
  const { form, submit, open } = parts(page)
  await expect(form.getByRole('textbox')).toHaveCount(10)
  for (const field of await form.getByRole('textbox').all()) await expect(field).toHaveValue('')
  await expect(open).toHaveAccessibleDescription('수업 시작 몇 분 전부터 예약을 받을지')
  await expect(page.getByRole('main')).toContainText(
    '센터를 만든 뒤 최고 관리자 계정도 만들어야 회원 앱에서 검색돼요만든 센터를 지우는 화면은 없어요. 이름과 주소를 확인하고 만들어 주세요.',
  )
  await isOpen(submit)
  await look(page, WIDTHS)
  // 적은 것이 없으면 묻지 않고 돌아간다.
  await form.getByRole('link', { name: '취소' }).click()
  await expect(listTitle(page)).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await menus(page).subNav.getByRole('link', { name: '센터 생성' }).click()
  await expect(title(page)).toBeVisible()
})

test('AW-71 new-filled: 숫자를 적으면 풀이가 보이고, 넓으면 두 열이며 초점이 실행 줄에 가리지 않는다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const { form, name, open, cancel, wait } = parts(page)
  await expect(open).toHaveAccessibleDescription('수업 시작 7일 전')
  await expect(cancel).toHaveAccessibleDescription('수업 시작 3시간 전')
  await expect(wait).toHaveAccessibleDescription('수업마다 3명')
  await wait.fill('0')
  await expect(wait).toHaveAccessibleDescription('대기를 받지 않음')
  const [basics, rules] = [form.getByRole('region', { name: '기본 정보' }), form.getByRole('region', { name: '예약 규칙' })]
  await page.setViewportSize({ width: 1440, height: 900 })
  expect((await basics.boundingBox())!.y).toBe((await rules.boundingBox())!.y)
  await page.setViewportSize({ width: 360, height: 760 })
  expect((await basics.boundingBox())!.x).toBe((await rules.boundingBox())!.x)
  await expectTabUncovered(page, name, 10)
  await look(page, WIDTHS)
})

test('AW-71 new-same: 같은 이름은 칸을 벗어날 때 알리기만 하고 만들 수 있다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, name, address } = parts(page)
  await name.pressSequentially(' 가상 새벽 요가 ')
  await expect(form).not.toContainText(SAME)
  await address.focus()
  await expect(name).toHaveAccessibleDescription(SAME)
  await expect(name).not.toHaveAttribute('aria-invalid')
  await look(page, WIDTHS)
  await name.fill('가상 새벽 요가 2')
  await expect(form).not.toContainText(SAME)
  await fill(page, { name: '가상 새벽 요가' })
  await expect(form).toContainText(SAME)
  await run(await openAsk(page)).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.created).toHaveLength(1)
})

test('센터 목록을 읽지 못하면 같은 이름을 알리지 못할 뿐 만들 수 있다', async ({ page, server }) => {
  const fake = serveCenters(server)
  server.next('platformCenters', unavailable)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page, { name: '가상 새벽 요가' })
  await expect(parts(page).form).not.toContainText(SAME)
  await run(await openAsk(page)).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.created).toHaveLength(1)
})

test('AW-71 new-invalid: 틀린 칸마다 알리고, 1년을 넘긴 칸은 위쪽 요약에만 이름을 붙이며 보내지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page, { name: ' ', address: '가'.repeat(201) })
  const { open, book, cancel, remind, submit, address, asksCreate } = parts(page)
  await open.fill('30')
  await book.fill('60')
  await cancel.fill('525601')
  await remind.fill('0')
  await submit.click()
  const summary = alert(page, '고칠 곳이 있어요')
  await expect(summary).toBeFocused()
  await expect(summary.getByRole('button')).toHaveText([
    '센터 이름을 입력해 주세요.',
    '주소는 200자까지 적을 수 있어요.',
    '예약 오픈은 예약 마감보다 커야 해요.',
    '예약 마감은 예약 오픈보다 작아야 해요.',
    '취소 마감: 최대 1년까지 정할 수 있어요.',
    '수업 시작 전 알림은 1 이상의 숫자로 입력해 주세요.',
  ])
  await expect(cancel).toHaveAccessibleDescription(/^최대 1년까지 정할 수 있어요\./)
  await expect(asksCreate).toHaveCount(0)
  await look(page, WIDTHS)
  await summary.getByRole('button', { name: '주소는' }).click()
  await expect(address).toBeFocused()
  // 한쪽을 고치면 짝의 오류도 함께 사라진다.
  await open.fill('10080')
  await expect(book).not.toHaveAttribute('aria-invalid')
  expect(fake.created).toEqual([])
})

test('다섯 칸을 하나씩 비운 다섯 경우가 모두 막힌다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const { name, address, phone, hours, intro, submit, asksCreate } = parts(page)
  for (const [field, message] of [
    [name, '센터 이름을 입력해 주세요.'],
    [address, '주소를 입력해 주세요.'],
    [phone, '전화번호를 입력해 주세요.'],
    [hours, '운영 시간을 입력해 주세요.'],
    [intro, '소개를 입력해 주세요.'],
  ] as const) {
    const before = await field.inputValue()
    await field.fill('')
    await submit.click()
    await expect(alert(page, '고칠 곳이 있어요').getByRole('button')).toHaveText([message])
    await expect(asksCreate).toHaveCount(0)
    await field.fill(before)
  }
  await openAsk(page)
  expect(fake.created).toEqual([])
})

test('AW-71 new-ask: 열 값을 보이고, 이어 눌러도 한 번만 보낸 뒤 만든 센터의 상세로 간다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server)
  await move(page, PATH)
  await fill(page, { name: ` ${NAME} ` })
  const ask = await openAsk(page)
  await expect(ask.getByRole('definition')).toHaveText([
    NAME,
    BASICS.address,
    BASICS.phone,
    BASICS.openingHours,
    BASICS.description,
    '10,080분, 수업 시작 7일 전',
    '30분, 수업 시작 30분 전',
    '180분, 수업 시작 3시간 전',
    '60분, 수업 시작 1시간 전',
    '3명, 수업마다 3명',
  ])
  await expect(ask.getByRole('listitem')).toHaveText([
    '만든 직후에는 회원 앱에서 검색되지 않아요. 최고 관리자 계정을 만들면 검색돼요.',
    '만든 센터는 지울 수 없어요.',
    '예약 규칙은 나중에 바꿀 수 있어요. 바꾼 규칙은 그 뒤에 개설하는 수업부터 적용돼요.',
  ])
  await expect(ask.getByRole('textbox')).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await handStops(page)
  const held = server.hold('platformCenters')
  await run(ask).dblclick()
  await held.arrived
  await isBlocked(run(ask, '생성하는 중'))
  await page.keyboard.press('Enter')
  held.release()
  await expect(page).toHaveURL('/platform/centers/new1')
  await expect(toast(page, TOAST)).toBeVisible()
  const { title: name, panel, detail } = detailParts(page)
  await expect(name(NAME)).toBeFocused()
  await expect(detail.locator('header')).toContainText('최고 관리자 미발급')
  await expect(panel('최고 관리자')).toContainText('최고 관리자 계정을 만들어야 회원 앱에서 검색되고')
  // 옆의 목록에도 바로 나온다.
  await expect(page.getByRole('region', { name: '센터 목록' }).getByRole('listitem')).toHaveCount(9)
  // 앞뒤 공백도 적은 그대로 보낸다.
  expect(fake.created).toEqual([{ ...BASICS, name: ` ${NAME} `, ...RULES, requestId: R }])
  // 뒤로 가도 이미 보낸 입력으로 돌아오지 않는다.
  await page.goBack()
  await expect(page).toHaveURL('/platform/centers')
  expect(fake.created).toHaveLength(1)
})

test('AW-71 new-error: 일시 장애면 창 안에서 같은 요청으로 다시 시도한다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const ask = await openAsk(page)
  fake.create = unavailable
  await run(ask).click()
  await expect(ask.getByRole('alert')).toHaveText('잠시 문제가 생겼어요생성하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await look(page, WIDTHS)
  fake.create = null
  await run(ask, '다시 시도').click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.created).toHaveLength(4)
  for (const body of fake.created) expect(body).toEqual(fake.created[0])
})

test('AW-71 new-unknown: 결과를 모르면 다시 만들지 못하게 막고 목록에서 확인하게 한다', async ({ page, server }) => {
  const fake = serveCenters(server)
  server.always('commandResult', UNKNOWN)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const { name, submit, asksCreate } = parts(page)
  const ask = await openAsk(page)
  // 사실은 만들어졌다.
  fake.create = (route) => {
    fake.add(BASICS)
    return disconnect(route)
  }
  await run(ask).click()
  await expect(ask.getByRole('alert')).toHaveText(
    '생성됐는지 확인하지 못했어요다시 생성하지 마세요. 센터 목록에 같은 이름의 센터가 생겼는지 확인해 주세요. 계속 확인되지 않으면 운영 기록을 확인해 주세요.',
  )
  await look(page, WIDTHS)
  expect(server.bodies('commandResult')).toEqual([
    { operation: 'create_center', centerId: null, input: { ...BASICS, ...RULES }, requestId: (fake.created[0] as { requestId: string }).requestId },
  ])
  await button(page, '돌아가기').click()
  await expect(asksCreate).toHaveCount(0)
  await expect(alert(page, LOST)).toHaveText(
    `${LOST}센터 목록에 같은 이름의 센터가 생겼는지 확인해 주세요. 다시 만들면 센터가 둘이 되고 지울 수 없어요.목록에서 확인`,
  )
  await isBlocked(submit)
  await expect(submit).toHaveAccessibleDescription(new RegExp(`^${LOST}`))
  // 목록을 다시 읽어 같은 이름이 보여도 성공했다고 하지 않는다.
  await expect(name).toHaveAccessibleDescription(SAME)
  await expect(page.getByText('센터를 만들었어요')).toHaveCount(0)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await expectReasonStays(page, LOST, submit, [0, 99_999])
  }
  await look(page, WIDTHS)
})

test('결과를 모르면 이름이 같은 생성만 막고, 이름을 바꾸면 풀린다', async ({ page, server }) => {
  const fake = serveCenters(server)
  server.always('commandResult', UNKNOWN)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const { name, address, submit, asksCreate } = parts(page)
  const ask = await openAsk(page)
  fake.create = (route) => {
    fake.add(BASICS)
    return disconnect(route)
  }
  await run(ask).click()
  await expect(ask.getByRole('alert')).toContainText('생성됐는지 확인하지 못했어요')
  await button(page, '돌아가기').click()
  await expect(alert(page, LOST)).toBeVisible()

  // 주소를 바꾸거나 이름 앞뒤에 공백을 붙여도, Enter로 내도, 나갔다 와도 막혀 있다.
  await address.fill('가상시 다른 주소')
  await name.fill(`  ${NAME} `)
  await isBlocked(submit)
  await name.press('Enter')
  await expect(asksCreate).toHaveCount(0)
  await page.getByRole('link', { name: '목록에서 확인' }).click()
  await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
  await expect(page.getByRole('region', { name: '센터 목록' }).getByRole('listitem').filter({ hasText: NAME })).toHaveCount(1)
  await move(page, PATH)
  await fill(page)
  await isBlocked(submit)
  expect(fake.created).toHaveLength(1)

  // 다른 이름은 만들 수 있고, 앞의 이름은 그 뒤에도 막혀 있다.
  await name.fill('가상 다른 센터')
  await isOpen(submit)
  await expect(alert(page, LOST)).toHaveCount(0)
  fake.create = null
  await run(await openAsk(page)).click()
  await expect(detailParts(page).title('가상 다른 센터')).toBeVisible()
  await move(page, PATH)
  await expect(title(page)).toBeVisible()
  await name.fill(NAME)
  await isBlocked(submit)
  expect(fake.created).toHaveLength(2)
})

test('응답을 잃어도 서버가 만들었다고 하면 받은 ID의 센터를 열고, 다시 만들지 않는다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const ask = await openAsk(page)
  let made = ''
  fake.create = (route) => {
    // 같은 이름의 센터가 또 있어도 이름으로 찾지 않는다.
    fake.add(BASICS)
    made = 'made-by-x8'
    server.always(made, (it) => succeed({ ...fake.now('new1'), centerId: made, address: '가상시 받은 주소' })(it))
    server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { centerId: made } }))
    return disconnect(route)
  }
  await run(ask).click()
  await expect(page).toHaveURL('/platform/centers/made-by-x8')
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(detailParts(page).panel('기본 정보')).toContainText('가상시 받은 주소')
  expect(fake.created).toHaveLength(1)
})

test('만드는 중에 나갔다 돌아와 같은 이름을 적으면 막혀 있고, 끝나면 만든 것을 알린다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const ask = await openAsk(page)
  const held = server.hold('platformCenters')
  await run(ask).click()
  await held.arrived
  await move(page, '/platform/centers')
  await leaveTo(page, listTitle(page), '처리 중인 일이 있어요')
  await move(page, PATH)
  await fill(page)
  const { name, submit } = parts(page)
  await expect(submit).toHaveText('생성하는 중')
  await isBlocked(submit)
  held.release()
  await expect(toast(page, '앞서 보낸 것이 처리됐어요')).toContainText(`${NAME} · 센터를 만들었어요`)
  // 적던 것은 그대로 두고, 이미 같은 이름의 센터가 있다고 알린다.
  await expect(name).toHaveValue(NAME)
  await expect(name).toHaveAccessibleDescription(SAME)
  expect(fake.created).toHaveLength(1)
})

test('네트워크가 끊겨 묻지도 못했으면 막아 두고, 돌아와서 만들어진 것을 알면 알린다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const ask = await openAsk(page)
  await holdClock(page)
  fake.create = (route) => {
    fake.add(BASICS)
    return disconnect(route)
  }
  server.always('commandResult', disconnect)
  await run(ask).click()
  await passUntil(page, () => server.bodies('commandResult'), 6)
  await page.clock.resume()
  await expect(ask.getByRole('alert')).toContainText('생성됐는지 확인하지 못했어요')
  await button(page, '돌아가기').click()
  await isBlocked(parts(page).submit)
  server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { centerId: 'new1' } }))
  await page.evaluate(() => dispatchEvent(new Event('online')))
  await expect(toast(page, '앞서 보낸 것이 처리됐어요')).toContainText(`${NAME} · 센터를 만들었어요`)
  await expect(parts(page).name).toHaveAccessibleDescription(SAME)
  await expect(alert(page, LOST)).toHaveCount(0)
  expect(fake.created).toHaveLength(1)
})

test('서버가 값을 받지 않으면 까닭을 단정하지 않고 적은 것을 둔다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  const ask = await openAsk(page)
  fake.create = reject(400, 'INVALID_INPUT')
  const lists = fake.reads.list
  await run(ask).click()
  await expect(ask.getByRole('alert')).toHaveText(
    '생성하지 못했어요기본 정보와 예약 규칙을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
  )
  await look(page)
  await button(page, '돌아가기').click()
  await expect(parts(page).name).toHaveValue(NAME)
  await isOpen(parts(page).submit)
  await expect.poll(() => fake.reads.list).toBe(lists + 1)
})

test('권한으로 거절되면 본인부터 다시 확인해, 그대로면 목록에서 알리고 잃었으면 그 계정의 첫 화면으로 간다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  await fill(page)
  fake.create = reject(403, 'ACCESS_DENIED')
  await run(await openAsk(page)).click()
  await expect(page).toHaveURL('/platform/centers')
  await expect(toast(page, '센터를 만들지 않았어요. 센터 목록에서 다시 확인해 주세요.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await move(page, PATH)
  await fill(page, { name: '가상 다른 센터' })
  server.signIn(HEAD)
  await run(await openAsk(page)).click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('AW-71 new-leave: 적다가 나가면 묻고, 계속하면 그대로다', async ({ page, server }) => {
  serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const { form, name } = parts(page)
  await name.fill(NAME)
  await form.getByRole('link', { name: '취소' }).click()
  const leaving = page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
  await drawn(leaving)
  await look(page, WIDTHS)
  await button(page, '계속 입력하기').click()
  await expect(name).toHaveValue(NAME)
  await page.setViewportSize({ width: 1440, height: 900 })
  await menus(page).subNav.getByRole('link', { name: '센터 목록' }).click()
  await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
})

test('센터 관리자는 주소로 들어와도 볼 수 없고 조회도 보내지 않는다', async ({ page, server }) => {
  serveCenters(server)
  server.signIn(HEAD)
  await page.goto(PATH)
  await expect(page.getByText('볼 수 없는 화면이에요')).toBeVisible()
  await page.goto(`/platform/centers/${MOCKUP_CENTERS[0]!.centerId}/edit`)
  await expect(page.getByText('볼 수 없는 화면이에요')).toBeVisible()
  expect(server.calls()).not.toContain('platformCenters')
  expect(server.calls()).not.toContain('c1')
})

test('상한까지 긴 값도 넘치지 않고 보내며 받은 ID로 연다', async ({ page, server }) => {
  const fake = serveCenters(server)
  await openAsAppAdmin(page, server, { path: PATH })
  const long = { name: '😀'.repeat(100), address: 'a'.repeat(200), phone: '0'.repeat(50), openingHours: '가'.repeat(500), description: '소개'.repeat(1_000) }
  await fill(page, long)
  fake.create = succeed<CenterRefSuccess>({ centerId: 'c1' })
  const ask = await openAsk(page)
  await look(page)
  await run(ask).click()
  await expect(page).toHaveURL('/platform/centers/c1')
  expect(fake.created).toEqual([{ ...long, ...RULES, requestId: R }])
})
