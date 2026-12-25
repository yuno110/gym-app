import type { Page } from '@playwright/test'
import type { AdminCentersSuccess, ClassTypes, ClassTypesSuccess, CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed } from './fake/auth'
import {
  ASK_TYPE,
  askType,
  confirm,
  makeButton,
  makeType,
  nameField,
  rows,
  serveClassTypes,
  TYPES,
  TYPES_PATH,
} from './fake/class-types'
import { held, serveClasses } from './fake/classes'
import { UNKNOWN } from './fake/commands'
import { leaveTo, menus, move, watchFor } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, expectReasonInView, expectReasonStays, look, scrollTo, SIZES, test } from './fake/test'

// AW-24 수업 종류(작업 3-3)
test.use({ workScreens: true })

const WIDTHS = [...ALL_WIDTHS, 599, 600]
const ONCE = '만든 뒤에는 이름을 바꾸거나 지울 수 없어요.'
const SAME = '같은 이름의 종류가 있어요. 그대로 만들 수도 있어요.'
const LOST = '만들어졌는지 확인하지 못했어요. 같은 이름으로 다시 만들지 마세요.'
const HOW =
  '목록을 다시 읽어 같은 이름의 종류가 늘었는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.'
const FROM = `${TYPES_PATH}?from=class-new&date=2027-01-14&copy=k3&template=g2`
const CLASS_NEW = '/centers/c1/classes/new'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const title = (page: Page) => page.getByRole('heading', { name: '수업 종류', level: 1 })
const list = (page: Page) => page.getByRole('region', { name: '만든 종류' })
const members = (page: Page) => page.getByRole('heading', { name: '회원 목록', level: 1 })
const made = (page: Page) => page.getByRole('status').filter({ hasText: '수업 종류를 만들었어요' })
const run = (page: Page, name = '만들기') => confirm(page).getByRole('button', { name, exact: true })
const toClassNew = (page: Page) => page.getByRole('main').getByRole('link', { name: '수업 개설로' })
const names = (bodies: unknown[]) => bodies.map((body) => (body as { name: string }).name)

test('AW-24 types: 메뉴에서 열면 새 종류 만들기와 만든 종류가 이름과 한국 시각으로 나온다', async ({ page, server }) => {
  serveClassTypes(server)
  await openAsHead(page, server)
  await menus(page).subNav.getByRole('link', { name: '수업 종류' }).click()
  await expect(page).toHaveURL(TYPES_PATH)
  await expect(title(page)).toBeFocused()
  await expect(list(page)).toHaveText(
    '만든 종류3개개인 레슨2025-02-24 13:05에 만들었어요그룹 필라테스2025-02-24 13:06에 만들었어요요가2025-09-01 10:20에 만들었어요',
  )
  await expect(nameField(page)).toHaveValue('')
  await expect(makeButton(page)).toHaveAccessibleDescription(ONCE)
  // 개설에서 온 것이 아니면 돌아갈 곳을 보이지 않는다.
  await expect(page.getByRole('link', { name: '수업 개설로' })).toHaveCount(0)
  await look(page, WIDTHS)
})

test('실행 줄은 휴대폰에서 하단 탭 바로 위에 붙고 만들기가 폭을 채우며, 600px부터는 이름 칸 바로 아래다', async ({ page, server }) => {
  const many: ClassTypes = Array.from({ length: 30 }, (_, index) => ({ ...TYPES[0]!, classTypeId: `m${index}`, name: `종류 ${index}` }))
  serveClassTypes(server, many)
  await page.setViewportSize({ width: 360, height: 760 })
  await openAsHead(page, server, { path: TYPES_PATH })
  await expect(rows(page)).toHaveCount(30)
  const top = async (box: Promise<{ y: number } | null>) => (await box)!.y
  const bar = page.locator('[data-form-bar]')
  const phone = (await bar.boundingBox())!
  expect(Math.round(phone.y + phone.height)).toBe(Math.round(await top(menus(page).tabBar.boundingBox())))
  expect((await makeButton(page).boundingBox())!.width).toBeGreaterThan(300)
  // 끝까지 내려도 마지막 종류가 실행 줄에 가리지 않는다.
  await rows(page).last().scrollIntoViewIfNeeded()
  await page.mouse.move(180, 400)
  await page.mouse.wheel(0, 9999)
  await expect(async () => {
    const last = (await rows(page).last().boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual(await top(bar.boundingBox()))
  }).toPass()

  await page.setViewportSize({ width: 768, height: 1024 })
  await page.mouse.wheel(0, -9999)
  await expect(async () => {
    const y = await top(makeButton(page).boundingBox())
    expect(y).toBeGreaterThan(await top(nameField(page).boundingBox()))
    expect(y).toBeLessThan(await top(list(page).boundingBox()))
  }).toPass()
})

test('AW-24 types-empty: 만든 종류가 없으면 개설에 필요하다고 알린다', async ({ page, server }) => {
  const fake = serveClassTypes(server, [])
  await openAsHead(page, server, { path: TYPES_PATH })
  await expect(list(page)).toHaveText('만든 종류아직 만든 종류가 없어요수업을 개설하려면 종류가 하나 이상 있어야 해요.')
  await look(page, WIDTHS)
  // 600px에서는 두 만들기가 겹쳐 곧바로 누르면 두 번 누른 것이 된다.
  await page.setViewportSize({ width: 1440, height: 900 })
  await makeType(page, '요가')
  await expect(rows(page)).toHaveText(['요가2027-01-12 19:20에 만들었어요'])
  expect(names(fake.sent())).toEqual(['요가'])
})

test('AW-24 types-error: 목록을 읽지 못해도 만들 수 있고, 다시 시도하면 목록이 나온다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.list = unavailable
  await openAsHead(page, server, { path: TYPES_PATH })
  await expect(list(page)).toHaveText('만든 종류수업 종류를 불러오지 못했어요새 종류는 지금도 만들 수 있어요.다시 시도')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  // 목록을 모르면 같은 이름이 있는지 말하지 않는다.
  await makeType(page, '요가')
  await expect(made(page)).toBeVisible()
  expect(names(fake.sent())).toEqual(['요가'])

  fake.answers.list = fake.usual.list
  await list(page).getByRole('button', { name: '다시 시도' }).click()
  await expect(rows(page)).toHaveCount(4)
  await expect(title(page)).toBeFocused()
})

test('불러오는 동안에도 적을 수 있고, 다시 읽다 실패하면 앞서 읽은 목록이 남는다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  const held = server.hold('class-types')
  await openAsHead(page, server, { path: TYPES_PATH })
  await held.arrived
  await expect(list(page)).toContainText('수업 종류를 불러오고 있어요')
  await nameField(page).fill('발레')
  await look(page)
  held.release()
  await expect(rows(page)).toHaveCount(3)
  await expect(nameField(page)).toHaveValue('발레')

  fake.answers.list = unavailable
  await button(page, '수업 종류 다시 읽기').click()
  await expect(list(page).getByRole('button', { name: '다시 시도' })).toBeVisible()
  await expect(rows(page)).toHaveCount(3)
  await look(page)
})

test('AW-24 types-same: 같은 이름은 칸 아래에서 알리기만 한다', async ({ page, server }) => {
  serveClassTypes(server)
  await openAsHead(page, server, { path: TYPES_PATH })
  await nameField(page).fill(' 요가  ')
  await expect(nameField(page)).toHaveAccessibleDescription(new RegExp(SAME))
  await expect(makeButton(page)).not.toHaveAttribute('aria-disabled')
  await look(page, WIDTHS)
  await nameField(page).fill('요 가')
  await expect(page.getByText(SAME)).toHaveCount(0)
})

test('AW-24 types-invalid: 비었거나 50자를 넘으면 확인창을 열지 않고 요약과 칸에 알린다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  await openAsHead(page, server, { path: TYPES_PATH })
  await nameField(page).fill('   ')
  await makeButton(page).click()
  const summary = page.getByText('고칠 곳이 있어요').locator('xpath=ancestor::*[@tabindex="-1"][1]')
  await expect(summary).toBeFocused()
  await expect(summary).toHaveText('고칠 곳이 있어요종류 이름을 입력해 주세요.')
  await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true')
  await look(page, WIDTHS)
  await summary.getByRole('button').click()
  await expect(nameField(page)).toBeFocused()

  await nameField(page).fill('가'.repeat(51))
  await expect(summary).toHaveText('고칠 곳이 있어요종류 이름은 50자까지 적을 수 있어요.')
  await makeButton(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // 앞뒤 공백은 세지 않는다. 가장 긴 이름도 확인창에서 넘치지 않는다.
  const longest = '가'.repeat(50)
  await askType(page, `  ${longest}  `)
  await look(page)
  await run(page).click()
  await expect(made(page)).toBeVisible()
  expect(names(fake.sent())).toEqual([longest])
  await expect(rows(page).last()).toContainText(longest)
  await look(page)
})

test('AW-24 types-ask: 취소하면 입력이 남고 누른 곳으로 초점이 돌아오며, 만들면 다듬은 이름이 한 번 간다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  await openAsHead(page, server, { path: TYPES_PATH })
  await askType(page, '  그룹  수업 ')
  await expect(confirm(page)).toHaveText(`${ASK_TYPE}종류 이름그룹 수업${ONCE}취소만들기`)
  // 가운데 공백은 확인창에서도 그대로다.
  expect(await confirm(page).locator('dd').innerText()).toBe('그룹  수업')
  await look(page, WIDTHS)
  await run(page, '취소').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(nameField(page)).toHaveValue('  그룹  수업 ')
  await expect(makeButton(page)).toBeFocused()
  // 칸에서 Enter로 열었으면 칸으로 돌아온다.
  await nameField(page).press('Enter')
  await expect(confirm(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(nameField(page)).toBeFocused()
  expect(fake.sent()).toEqual([])

  await makeButton(page).click()
  const reads = fake.reads()
  const held = server.hold('class-types')
  await drawn(confirm(page))
  // 화면을 다시 그리기 전에 두 번 누른 것까지 본다.
  await run(page).evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await run(page, '만드는 중').click({ force: true })
  await page.keyboard.press('Escape')
  await expect(confirm(page)).toBeVisible()
  await look(page)
  held.release()
  await expect(made(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(nameField(page)).toHaveValue('')
  await expect(nameField(page)).toBeFocused()
  await expect(rows(page)).toHaveCount(4)
  expect(await rows(page).last().locator('p').first().innerText()).toBe('그룹  수업')
  expect(fake.sent()).toEqual([{ name: '그룹  수업', requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) }])
  expect(fake.reads()).toBe(reads + 1)
})

test('AW-24 types-ask-same: 확인창에서도 같은 이름이 있다고 알리고 그대로 만들 수 있다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  await openAsHead(page, server, { path: TYPES_PATH })
  await askType(page, ' 요가')
  await expect(confirm(page)).toHaveText(`${ASK_TYPE}같은 이름의 종류가 있어요.종류 이름요가${ONCE}취소만들기`)
  await expect(run(page)).toHaveAccessibleDescription('같은 이름의 종류가 있어요.')
  // 오류가 아니므로 경고 색이 아니고, 나타나는 즉시 읽히지도 않는다.
  await expect(confirm(page).getByRole('alert')).toHaveCount(0)
  const head = confirm(page).getByRole('status')
  await expect(head).toHaveText('같은 이름의 종류가 있어요.')
  await expect(head).toHaveCSS('background-color', 'rgb(237, 239, 242)')
  await look(page, WIDTHS)
  // 만들고 나서 창이 닫힐 때까지 보낸 이름과 안내가 그대로다.
  const shown = await confirm(page).evaluateHandle((dialog) => {
    const texts: string[] = []
    new MutationObserver(() => texts.push(dialog.textContent)).observe(dialog, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    return texts
  })
  await run(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const texts = await shown.jsonValue()
  expect(texts.length).toBeGreaterThan(0)
  for (const text of texts) expect(text).toContain('같은 이름의 종류가 있어요.종류 이름요가')
  // 이름이 같은 둘은 만든 때로 구별한다.
  await expect(rows(page).filter({ hasText: '요가' })).toHaveText([
    '요가2025-09-01 10:20에 만들었어요',
    '요가2027-01-12 19:20에 만들었어요',
  ])
  expect(names(fake.sent())).toEqual(['요가'])
})

test('AW-24 types-unknown: 다듬은 이름이 같은 만들기만 막고, 목록을 다시 읽어 볼 수 있으며 다른 이름은 만든다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = disconnect
  server.always('commandResult', UNKNOWN)
  await openAsHead(page, server, { path: TYPES_PATH })
  await makeType(page, ' 발레 ')
  await expect(confirm(page)).toHaveText(`${ASK_TYPE}${LOST} ${HOW}종류 이름발레돌아가기`)
  expect(server.bodies('commandResult').at(-1)).toMatchObject({ operation: 'create_class_type', input: { name: '발레' } })
  await look(page, WIDTHS)
  await run(page, '돌아가기').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const notice = page.getByRole('alert')
  await expect(notice).toHaveText(`${LOST}${HOW}다시 읽기`)
  await expect(makeButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(makeButton(page)).toHaveAccessibleDescription(new RegExp(LOST))
  await look(page, WIDTHS)
  // 막힌 채로는 Enter로도 열리지 않는다.
  await nameField(page).press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const reads = fake.reads()
  await notice.getByRole('button', { name: '다시 읽기' }).click()
  await expect.poll(fake.reads).toBe(reads + 1)
  // 늘었는지는 사람이 본다. 다시 읽어도 화면이 풀어 주지 않는다.
  await expect(notice).toBeVisible()

  await nameField(page).fill('발레 ')
  await expect(makeButton(page)).toHaveAttribute('aria-disabled', 'true')
  fake.answers.make = fake.usual.make
  await page.setViewportSize({ width: 1440, height: 900 })
  await makeType(page, '발레핏')
  await expect(made(page)).toBeVisible()
  await expect(notice).toHaveCount(0)
  // 다른 화면에 다녀와도 막혀 있다.
  await move(page, '/centers/c1/members')
  await move(page, TYPES_PATH)
  await nameField(page).fill('발레')
  await expect(notice).toBeVisible()
  await expect(makeButton(page)).toHaveAttribute('aria-disabled', 'true')
  expect(names(fake.sent())).toEqual(['발레', '발레핏'])
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: 결과를 모르거나 정지됐는지 모르는 채 창을 닫아도 막힌 이유가 화면 안에 있다`, async ({ page, server }) => {
    const many: ClassTypes = Array.from({ length: 30 }, (_, index) => ({ ...TYPES[0]!, classTypeId: `m${index}`, name: `종류 ${index}` }))
    const fake = serveClassTypes(server, many)
    fake.answers.make = disconnect
    server.always('commandResult', UNKNOWN)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: TYPES_PATH })
    await expect(rows(page)).toHaveCount(30)
    await nameField(page).fill('발레')
    // 목록을 내려 보다가 누른다. 휴대폰의 만들기는 늘 아래에 붙어 있고, 넓은 화면에서는 버튼이 보이는 데까지만 내린다.
    const scroll = async () => {
      await page.mouse.move(width / 2, height / 2)
      await page.mouse.wheel(0, width < 600 ? 9999 : (await makeButton(page).boundingBox())!.y - 140)
      await expect(page.getByRole('heading', { name: '수업 종류', level: 1 })).not.toBeInViewport({ ratio: 1 })
    }
    await scroll()
    await makeButton(page).click()
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toBeVisible()
    await run(page, '돌아가기').click()
    await expectReasonInView(page, LOST)
    // 화면을 나갔다 와서 같은 이름을 적은 때도 같다.
    await move(page, '/centers/c1/members')
    await leaveTo(page, members(page))
    await move(page, TYPES_PATH)
    await expect(rows(page)).toHaveCount(30)
    await nameField(page).fill('발레')
    await expectReasonInView(page, LOST)

    await expectReasonStays(page, LOST, makeButton(page))

    // 이름 칸에서 Enter로 내면 목록을 끝까지 내려 만들기가 화면 밖이어도 창이 열린다.
    await nameField(page).fill('발레핏')
    await scrollTo(page, 99_999)
    await page.keyboard.press('Enter')
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toBeVisible()
    await page.keyboard.press('Escape')
    await expectReasonInView(page, LOST)

    await nameField(page).fill('발레 입문')
    fake.answers.make = changed
    server.always('centers', unavailable)
    await scroll()
    await makeButton(page).click()
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
    await run(page, '돌아가기').click()
    await expectReasonInView(page, '센터 상태를 확인하지 못했어요. 만들지 않았어요. 센터 상태를 다시 확인해 주세요.')
  })
}

test('결과를 모르는 이름이 다시 읽은 목록에 있어도 그대로 만들 수 있다고 하지 않는다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = disconnect
  server.always('commandResult', UNKNOWN)
  await openAsHead(page, server, { path: TYPES_PATH })
  await makeType(page, '발레')
  await run(page, '돌아가기').click()
  // 응답만 끊겼고 서버는 만들었다.
  fake.answers.list = succeed<ClassTypesSuccess>([...TYPES, { ...TYPES[0]!, classTypeId: 't4', name: '발레' }])
  const notice = page.getByRole('alert')
  await notice.getByRole('button', { name: '다시 읽기' }).click()
  await expect(rows(page)).toHaveCount(4)
  await expect(notice).toHaveText(`${LOST}${HOW}다시 읽기`)
  await expect(page.getByText(SAME)).toHaveCount(0)
  await expect(makeButton(page)).toHaveAttribute('aria-disabled', 'true')
  await look(page, WIDTHS)

  // 막히지 않은 이름은 평소처럼 알린다.
  await nameField(page).fill('요가')
  await expect(notice).toHaveCount(0)
  await expect(page.getByText(SAME)).toBeVisible()
  await expect(makeButton(page)).not.toHaveAttribute('aria-disabled')
  await nameField(page).fill(' 발레')
  await expect(notice).toBeVisible()
  await expect(page.getByText(SAME)).toHaveCount(0)
})

test('만드는 중인 이름이 다시 읽은 목록에 있어도 그대로 만들 수 있다고 하지 않는다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  await openAsHead(page, server, { path: TYPES_PATH })
  await askType(page, '발레')
  const held = server.hold('class-types')
  await run(page).click()
  await held.arrived
  await move(page, '/centers/c1/members')
  await drawn(page.getByRole('dialog', { name: '처리 중인 일이 있어요' }))
  await handStops(page)
  await leaveTo(page, members(page), '처리 중인 일이 있어요')
  // 서버는 만들었고 응답이 아직 오지 않았다.
  fake.answers.list = succeed<ClassTypesSuccess>([...TYPES, { ...TYPES[0]!, classTypeId: 't4', name: '발레' }])
  await move(page, TYPES_PATH)
  await expect(rows(page)).toHaveCount(4)
  await nameField(page).fill('발레')
  await expect(makeButton(page)).toHaveText('만드는 중')
  await expect(page.getByText(SAME)).toHaveCount(0)
  await look(page)
  // 끝난 것을 알았으면 같은 이름으로 하나 더 만들 수 있다.
  held.release()
  await expect(makeButton(page)).toHaveText('만들기')
  await expect(page.getByText(SAME)).toBeVisible()
})

test('응답을 잃어도 서버에 물어 끝난 것을 알면 만든 것이다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = disconnect
  server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { classTypeId: 'type-found' } }))
  await openAsHead(page, server, { path: FROM })
  await makeType(page, '발레')
  await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-14&copy=k3&template=g2&type=type-found`)
  expect(names(fake.sent())).toEqual(['발레'])
})

test('AW-24 types-suspended: 정지 센터의 직원은 목록만 보고 만들지 못한다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  await openAsHead(page, server, { path: TYPES_PATH, suspended: true })
  await expect(rows(page)).toHaveCount(3)
  await nameField(page).fill('발레')
  await expect(makeButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(makeButton(page)).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  await makeButton(page).click({ force: true })
  await nameField(page).press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nameField(page).fill('')
  await look(page, WIDTHS)
  // 만들 수 없는 사람에게 만들 수 있다고 하지 않는다.
  fake.answers.list = unavailable
  await page.reload()
  await expect(list(page)).toHaveText('만든 종류수업 종류를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  expect(fake.sent()).toEqual([])
})

test('앱 관리자는 정지 센터에서도 만들고, 사유 없이 같은 값을 보낸다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  await openAsAppAdminInCenter(page, server, { path: TYPES_PATH, suspended: true })
  await makeType(page, '발레')
  await expect(made(page)).toBeVisible()
  expect(fake.sent()).toEqual([{ name: '발레', requestId: expect.any(String) }])
})

test('수업 관리 권한이 없는 코치에게는 메뉴도 만들기도 없고, 있으면 만든다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  await openAsCoach(page, server, ['schedule_read', 'pass_read', 'pass_manage'], { path: TYPES_PATH })
  await expect(page.getByText('볼 수 없는 화면이에요')).toBeVisible()
  await expect(page.getByRole('link', { name: '수업 종류' })).toHaveCount(0)
  await expect(button(page, '만들기')).toHaveCount(0)
  await expect(nameField(page)).toHaveCount(0)
  expect(server.calls()).not.toContain('class-types')

  await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: TYPES_PATH })
  await makeType(page, '발레')
  await expect(made(page)).toBeVisible()
  expect(names(fake.sent())).toEqual(['발레'])
})

test('AW-24 types-from: 수업 개설에서 왔으면 만든 종류의 ID를 주소에 담아 개설로 돌아간다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  serveClasses(server)
  await openAsHead(page, server, { path: FROM })
  await expect(rows(page)).toHaveCount(3)
  await expect(toClassNew(page)).toHaveAttribute('href', `${CLASS_NEW}?date=2027-01-14&copy=k3&template=g2`)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 360, height: 760 })
  await expect(page.getByRole('banner').getByRole('link', { name: '수업 개설로' })).toBeVisible()
  await makeType(page, '발레')
  // 저장이 끝났으므로 나갈지 묻지 않는다.
  await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-14&copy=k3&template=g2&type=made-1`)
  await expect(made(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(names(fake.sent())).toEqual(['발레'])
})

test('적던 이름이 있으면 수업 개설로 돌아가기 전에 묻는다', async ({ page, server }) => {
  serveClassTypes(server)
  serveClasses(server)
  await openAsHead(page, server, { path: FROM })
  await nameField(page).fill('   ')
  await toClassNew(page).click()
  await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-14&copy=k3&template=g2`)
  await page.goBack()
  await nameField(page).fill('발레')
  await toClassNew(page).click()
  await button(page, '계속 입력하기').click()
  await expect(nameField(page)).toHaveValue('발레')
  await toClassNew(page).click()
  await button(page, '나가기').click()
  await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-14&copy=k3&template=g2`)
})

for (const from of ['https://example.com', '//example.com', '/centers/c2/classes/new']) {
  test(`돌아갈 곳으로 ${from}을 주면 무시하고 이 화면에 머문다`, async ({ page, server }) => {
    serveClassTypes(server)
    await openAsHead(page, server, { path: `${TYPES_PATH}?from=${encodeURIComponent(from)}` })
    await expect(rows(page)).toHaveCount(3)
    await expect(page.getByRole('link', { name: '수업 개설로' })).toHaveCount(0)
    await makeType(page, '발레')
    await expect(made(page)).toBeVisible()
    await expect(rows(page)).toHaveCount(4)
    expect(new URL(page.url()).pathname).toBe(TYPES_PATH)
    await move(page, TYPES_PATH)
  })
}

test('서버가 이름을 받지 않으면 창을 닫고 칸에 알리며, 고쳐서 다시 만든다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = reject(400, 'INVALID_INPUT')
  await openAsHead(page, server, { path: TYPES_PATH })
  await makeType(page, '발레')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(nameField(page)).toHaveAccessibleDescription(/만들 수 없는 이름이에요\. 다른 이름을 입력해 주세요\./)
  await expect(nameField(page)).toHaveValue('발레')
  await expect(nameField(page)).toBeFocused()
  await look(page)
  fake.answers.make = fake.usual.make
  await makeType(page, '발레핏')
  await expect(made(page)).toBeVisible()
  expect(names(fake.sent())).toEqual(['발레', '발레핏'])
})

test('일시 장애면 창에 남아 같은 요청으로 다시 시도한다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = unavailable
  await openAsHead(page, server, { path: TYPES_PATH })
  await makeType(page, '발레')
  await expect(confirm(page).getByRole('alert')).toHaveText('잠시 문제가 생겼어요만들지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await look(page)
  fake.answers.make = fake.usual.make
  await run(page, '다시 시도').click()
  await expect(made(page)).toBeVisible()
  const sent = fake.sent()
  expect(names(sent).every((name) => name === '발레')).toBe(true)
  expect(new Set(sent.map((body) => (body as { requestId: string }).requestId)).size).toBe(1)
})

test('그사이 센터가 정지됐으면 입력을 남기고 알리며 만들기를 막는다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = changed
  await openAsHead(page, server, { path: TYPES_PATH })
  await askType(page, '발레')
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended', statusVersion: 2 }]))
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toHaveText(
    '그사이 센터가 정지됐어요만들지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 만들어 주세요.',
  )
  await look(page)
  await run(page, '돌아가기').click()
  await expect(nameField(page)).toHaveValue('발레')
  await expect(makeButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(makeButton(page)).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  expect(fake.sent()).toHaveLength(1)
})

test('정지됐는지 확인하지 못하면 창을 닫아도 다시 확인할 수 있고, 정지가 아니면 다시 만들 수 있다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = changed
  await openAsHead(page, server, { path: TYPES_PATH })
  await askType(page, '발레')
  server.always('centers', unavailable)
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
  await run(page, '돌아가기').click()
  const notice = page.getByRole('alert')
  await expect(notice).toHaveText('센터 상태를 확인하지 못했어요만들지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인')
  await expect(makeButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(makeButton(page)).toHaveAccessibleDescription(/센터 상태를 다시 확인해 주세요/)
  await look(page)
  server.always('centers', succeed<AdminCentersSuccess>(HEAD.centers))
  await notice.getByRole('button', { name: '다시 확인' }).click()
  await expect(notice).toHaveText('잠시 문제가 생겼어요만들지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  fake.answers.make = fake.usual.make
  // 똑같은 것은 손을 1초 멈췄다 눌러야 새로 만드는 것이다.
  await page.waitForTimeout(1_100)
  await makeButton(page).click()
  await run(page).click()
  await expect(made(page)).toBeVisible()
  expect(names(fake.sent())).toEqual(['발레', '발레'])
})

test('목록을 처음 읽는 중에 만들면 새로 읽어 만든 종류를 보이고, 만들기 전의 목록이 늦게 와도 덮지 않는다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  // 서버는 만들기 전에 목록을 읽었지만 답이 늦다.
  const before = held(succeed<ClassTypesSuccess>(TYPES))
  server.next('class-types', before.answer)
  await openAsHead(page, server, { path: TYPES_PATH })
  await expect(list(page)).toContainText('수업 종류를 불러오고 있어요')
  const failures = await watchFor(page, '수업 종류를 불러오지 못했어요')
  await makeType(page, '발레')
  await expect(made(page)).toBeVisible()
  await expect(rows(page).filter({ hasText: '발레' })).toHaveCount(1)
  before.release()
  await page.waitForTimeout(300)
  await expect(rows(page)).toHaveCount(4)
  await expect(rows(page).filter({ hasText: '발레' })).toHaveCount(1)
  expect(await failures()).toBe(0)
  expect(fake.reads()).toBe(2)
})

test('그사이 권한이 없어졌으면 소속부터 다시 확인하고 첫 화면으로 간다', async ({ page, server }) => {
  const fake = serveClassTypes(server)
  fake.answers.make = reject(403, 'ACCESS_DENIED')
  await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: TYPES_PATH })
  await askType(page, '발레')
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('coach', ['schedule_read']), version: 2 }]))
  await run(page).click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(menus(page).subNav.getByRole('link')).toHaveText(['수업 일정'])
  expect(fake.sent()).toHaveLength(1)
})
