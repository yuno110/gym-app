import type { Locator, Page } from '@playwright/test'
import type { ClassTypesSuccess } from '../../contracts/generated/admin/types.gen.js'
import { HEAD_NEW, headParts, serveAccounts } from './fake/accounts'
import { succeed, type FakeAuth } from './fake/auth'
import { serveCancel } from './fake/cancel'
import { ask as askClass, CLASS_NEW, openButton, run as runClass, serveClassNew } from './fake/class-new'
import { confirm as confirmType, makeButton, nameField, serveClassTypes, TYPES_PATH } from './fake/class-types'
import { serveClose } from './fake/close'
import { button } from './fake/login'
import { confirm, fillPass, form, passNew, run, servePasses } from './fake/passes'
import { holdParts, parts as passParts, passPath, serveRevoke } from './fake/pass-detail'
import { formParts, serveCenters } from './fake/center-detail'
import { drawn, findOverlap, freezeAfterClick, handStops, pressTwice } from './fake/press'
import { parts as reviewParts, useRequests } from './fake/requests'
import { openAsAppAdmin, openAsHead } from './fake/session'
import { RULES_PATH, rulesParts, serveSettings } from './fake/settings'
import { box, detailParts, detailPath, serveCoaches } from './fake/staff'
import { deleteButton, editPath, runDelete, serveTemplates } from './fake/templates'
import { expect, test } from './fake/test'

// 여는 버튼을 두 번 누른 것이 보지 못한 확인창의 실행을 누르지 않는지 본다.
// 두 버튼이 겹치는지는 창 크기에 달려 있어, 실제로 겹치는 크기에서 겹친 자리를 누른다.

test.use({ workScreens: true })

type Screen = { opener: Locator; run: Locator; sent: () => number }

/** 창이 떠 있고 아무것도 나가지 않았는지. 누른 것을 모두 처리한 뒤에 나가는 것까지 기다린다. */
async function expectAsked(page: Page, { run, sent }: Screen, why: string) {
  await page.waitForTimeout(300)
  await expect(run, why).toBeVisible()
  expect(sent(), why).toBe(0)
}

async function closeDialog(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

/** 보통 때와 화면이 0.6초, 1초 멈춘 때에 두 번 눌러 보고, 창을 본 뒤 같은 자리를 누르면 한 번 나가는지 본다. */
async function pressThrough(page: Page, screen: Screen, overlaps: boolean) {
  const { opener, run, sent } = screen
  const found = await findOverlap(page, opener, run)
  expect(found !== null, '두 버튼이 겹치는지').toBe(overlaps)
  const box = (await opener.boundingBox())!
  const spot = found ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  for (const [frozen, gap] of [[0, 150], [600, 150], [1_000, 400], [600, 750]] as const) {
    if (frozen) await freezeAfterClick(page, frozen)
    await pressTwice(page, spot, gap)
    await expectAsked(page, screen, `${frozen}ms 멈춤, ${gap}ms 간격`)
    await closeDialog(page)
  }
  await page.mouse.click(spot.x, spot.y)
  await expect(run).toBeVisible()
  await drawn(page.getByRole('dialog'))
  await handStops(page)
  if (found) await page.mouse.click(spot.x, spot.y)
  else await run.click()
  await expect.poll(sent).toBe(1)
}

/** 고를 종류가 열둘이면 확인창이 길어진다. */
const TWELVE = Array.from({ length: 12 }, (_, index) => ({
  classTypeId: `t${index + 1}`,
  name: ['개인 레슨', '그룹 필라테스', '요가'][index] ?? `체형 교정을 위한 소도구 수업 ${index}`,
  createdAt: '2025-02-24T13:05:00+09:00',
}))

async function openPass(page: Page, server: FakeAuth, twelve = false): Promise<Screen> {
  const fake = servePasses(server)
  if (twelve) fake.types.answers.list = succeed<ClassTypesSuccess>(TWELVE)
  await openAsHead(page, server, { path: passNew('m12') })
  await fillPass(page)
  if (twelve) for (const { name } of TWELVE) await form(page).type(name).check()
  return { opener: form(page).submit, run: run(page), sent: () => fake.sent().length }
}

for (const [width, height, twelve, overlaps] of [
  [640, 360, false, true],
  [700, 500, false, true],
  [1600, 600, false, true],
  [1536, 730, true, true],
  [1440, 900, false, false],
  [360, 760, false, false],
] as const) {
  test(`AW-30 new-ask ${width}x${height}${twelve ? ', 종류 열둘' : ''}: 등록을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const screen = await openPass(page, server, twelve)
    await page.setViewportSize({ width, height })
    await pressThrough(page, screen, overlaps)
  })
}

for (const [width, height, overlaps] of [
  [1536, 600, true],
  [1600, 600, true],
  [640, 360, true],
  [1440, 900, false],
  [360, 760, false],
] as const) {
  test(`AW-21 ask ${width}x${height}: 개설을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    // 지난 시각이면 확인창이 길어지므로 PC의 날짜에 매이지 않게 먼 날로 적는다.
    await askClass(page, { startDate: '2099-01-19' })
    await closeDialog(page)
    await page.setViewportSize({ width, height })
    await pressThrough(page, { opener: openButton(page), run: runClass(page), sent: () => fake.sent().length }, overlaps)
  })
}

for (const [width, height] of [[640, 360], [700, 500]] as const) {
  test(`AW-24 types-ask ${width}x${height}: 만들기를 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveClassTypes(server)
    await openAsHead(page, server, { path: TYPES_PATH })
    await nameField(page).fill('새벽 요가')
    await page.setViewportSize({ width, height })
    const run = confirmType(page).getByRole('button', { name: '만들기' })
    await pressThrough(page, { opener: makeButton(page), run, sent: () => fake.sent().length }, true)
  })
}

for (const [name, path] of [['승인', 'approve'], ['거절', 'reject']] as const) {
  test(`AW-11 ${path}-ask 640x360: ${name}을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    useRequests(server)
    await openAsHead(page, server, { path: '/centers/c1/requests/j2' })
    const opener = reviewParts(page)[path]
    await expect(opener).not.toHaveAttribute('aria-disabled')
    await page.setViewportSize({ width: 640, height: 360 })
    // 거절은 어느 폭에서도 겹치지 않는다. 배치가 바뀌어 겹친 때를 흉내 낸다.
    if (path === 'reject') await page.addStyleTag({ content: '[data-form-bar] { flex-direction: row-reverse }' })
    const run = page.getByRole('dialog').getByRole('button', { name, exact: true })
    await pressThrough(page, { opener, run, sent: () => server.bodies(path).length }, true)
  })
}

// 1024px보다 좁으면 회수 버튼이 맨 아래에 있어 창의 실행 버튼과 겹치는 때가 있다. 360px에서는 하단 탭이 그 자리를 덮는다.
for (const [width, height, overlaps] of [
  [640, 360, true],
  [700, 500, true],
  [1440, 900, false],
] as const) {
  test(`AW-31 revoke ${width}x${height}: 수강권 회수를 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveRevoke(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: passPath('m6', 'p1') })
    const { opener, run } = passParts(page)
    await pressThrough(page, { opener, run, sent: () => fake.sent.length }, overlaps)
  })
}

for (const [width, height, overlaps] of [
  [700, 500, true],
  [1440, 900, false],
  [360, 760, false],
] as const) {
  test(`AW-31 hold-ask ${width}x${height}: 홀딩 신청을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveRevoke(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: passPath('m6', 'p1') })
    const { opener, from, to, submit, run } = holdParts(page)
    await opener.click()
    await from.fill('2027-02-01')
    await to.fill('2027-02-07')
    await handStops(page)
    await pressThrough(page, { opener: submit, run, sent: () => fake.holdsSent.length }, overlaps)
  })
}

const CLASS = '/centers/c1/classes/k9?date=2027-01-12&view=day'

// 창을 연 뒤에 읽어 폼이 늦게 나오는 창이다. 여는 버튼은 명단의 줄 끝에 있다.
for (const [width, height, overlaps] of [
  [640, 360, true],
  [640, 500, true],
  [1280, 720, true],
  [1440, 900, false],
] as const) {
  test(`AW-27 cancel ${width}x${height}: 대리 취소를 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveCancel(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: CLASS })
    const run = page.getByRole('dialog', { name: '예약 대리 취소' }).getByRole('button', { name: '예약 취소', exact: true })
    const opener = button(page, '알렉산드라 마리아 가상로바 대리 취소')
    await pressThrough(page, { opener, run, sent: () => fake.cancels.length }, overlaps)
  })
}

// 삭제 버튼은 폼의 맨 끝에 있다. 360px에서는 하단 탭이 창의 실행 버튼 자리를 덮는다.
for (const [width, height, overlaps] of [
  [640, 360, true],
  [700, 500, false],
  [1440, 900, false],
] as const) {
  test(`AW-29 delete ${width}x${height}: 템플릿 삭제를 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveTemplates(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: editPath('g4') })
    await pressThrough(page, { opener: deleteButton(page), run: runDelete(page), sent: () => fake.sent.length }, overlaps)
  })
}

/** 코치 상세의 네 동작. 640px보다 좁으면 하단 탭이 초기화와 비활성화가 창의 실행과 겹치는 자리를 덮는다. */
const COACH_DEEDS = {
  reset: { loginId: 'example-coach-2', opener: 'reset', dialog: 'resetting', run: '초기화' },
  deactivate: { loginId: 'example-coach-2', opener: 'off', dialog: 'offing', run: '비활성화' },
  permissions: { loginId: 'example-coach-2', opener: 'submit', dialog: 'saving', run: '저장' },
  reactivate: { loginId: 'example-coach-3', opener: 'submit', dialog: 'onning', run: '재활성화' },
} as const

for (const [deed, width, height, overlaps] of [
  ['reset', 640, 360, true],
  ['reset', 700, 500, true],
  // 겹치지 않는 크기에서는 여는 자리가 창의 바깥이다. 이어 누른 것이 창을 닫지도 않는다.
  ['reset', 1440, 900, false],
  ['deactivate', 640, 360, true],
  ['deactivate', 1440, 900, false],
  ['permissions', 640, 360, true],
  ['permissions', 700, 500, true],
  ['permissions', 1440, 900, false],
  ['reactivate', 640, 360, true],
  ['reactivate', 700, 500, true],
  ['reactivate', 1440, 900, false],
] as const) {
  test(`AW-53 ${deed} ${width}x${height}: 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const { loginId, opener, dialog, run } = COACH_DEEDS[deed]
    const fake = serveCoaches(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: detailPath(loginId) })
    if (deed === 'permissions') await box(page, '회원 조회').check()
    const parts = detailParts(page)
    const runButton = parts[dialog].getByRole('button', { name: run, exact: true })
    await pressThrough(page, { opener: parts[opener], run: runButton, sent: () => fake.did(deed).length }, overlaps)
  })
}

// 저장을 누르면 먼저 다시 읽고, 그대로일 때 확인창이 나온다. 둘째 누름이 읽는 사이에 올 수도 창이 나온 뒤에 올 수도 있다.
for (const [width, height, overlaps] of [
  [640, 360, true],
  [700, 600, false],
  [1440, 900, false],
  [360, 760, false],
] as const) {
  test(`AW-50 ask ${width}x${height}: 저장을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveSettings(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: RULES_PATH })
    const { cancel, submit, ask } = rulesParts(page)
    await cancel.fill('180')
    const run = ask.getByRole('button', { name: '저장', exact: true })
    await pressThrough(page, { opener: submit, run, sent: () => fake.saved.length }, overlaps)
  })
}

// 만든 센터는 지울 수 없다. 정지와 복구는 사유를 적어야 나가므로 여기에 넣지 않는다.
for (const [deed, width, height, overlaps] of [
  ['생성', 640, 360, true],
  ['생성', 700, 500, true],
  ['생성', 360, 760, false],
  ['생성', 1440, 900, false],
  ['저장', 640, 360, true],
  ['저장', 360, 760, false],
  ['저장', 1440, 900, false],
] as const) {
  test(`${deed === '생성' ? 'AW-71 new-ask' : 'AW-73 edit-ask'} ${width}x${height}: ${deed}을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveCenters(server)
    const isNew = deed === '생성'
    await page.setViewportSize({ width, height })
    await openAsAppAdmin(page, server, { path: `/platform/centers/${isNew ? 'new' : 'c2/edit'}` })
    const { name, address, phone, hours, intro, open, book, cancel, remind, wait, submit, asksCreate, asksSave } = formParts(
      page,
      isNew ? '센터 생성' : '센터 기본 정보',
    )
    await phone.fill('010-0000-0099')
    if (isNew) {
      for (const field of [name, address, hours, intro]) await field.fill('가상')
      for (const field of [open, cancel, remind, wait]) await field.fill('60')
      await book.fill('30')
    }
    const run = (isNew ? asksCreate : asksSave).getByRole('button', { name: deed, exact: true })
    const sent = () => (isNew ? fake.created : fake.saved).length
    await pressThrough(page, { opener: submit, run, sent }, overlaps)
  })
}

// 최고 관리자 계정도 지울 수 없다. 초기화는 사유를 적어야 나가므로 여기에 넣지 않는다.
for (const [width, height, overlaps] of [[640, 360, true], [700, 500, false], [360, 760, false], [1440, 900, false]] as const) {
  test(`AW-75 new-ask ${width}x${height}: 생성을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveAccounts(server)
    await page.setViewportSize({ width, height })
    await openAsAppAdmin(page, server, { path: `${HEAD_NEW}?centerId=c6` })
    const { loginId, submit, asks } = headParts(page)
    await loginId.fill('example-head-c6')
    const run = asks.getByRole('button', { name: '생성', exact: true })
    await pressThrough(page, { opener: submit, run, sent: () => fake.issues().length }, overlaps)
  })
}

// 끝나면 창이 사라지고 화면이 바뀐다. 이어 누른 것이 그 자리에 새로 온 버튼으로 다른 일을 하지 않는다.
for (const deed of ['reset', 'deactivate'] as const) {
  test(`AW-53 ${deed} 640x360: 여는 버튼도 실행도 세 번씩 눌러도 한 번만 보낸다`, async ({ page, server }) => {
    const { loginId, opener, dialog, run } = COACH_DEEDS[deed]
    const fake = serveCoaches(server)
    await page.setViewportSize({ width: 640, height: 360 })
    await openAsHead(page, server, { path: detailPath(loginId) })
    const parts = detailParts(page)
    const runButton = parts[dialog].getByRole('button', { name: run, exact: true })
    const spot = (await findOverlap(page, parts[opener], runButton))!
    const pressThrice = async () => {
      for (let count = 0; count < 3; count += 1) {
        await page.mouse.click(spot.x, spot.y)
        await page.waitForTimeout(120)
      }
    }
    const sent = () => (['permissions', 'reset', 'deactivate', 'reactivate'] as const).map((it) => fake.did(it).length)
    await pressThrice()
    await expectAsked(page, { opener: parts[opener], run: runButton, sent: () => fake.did(deed).length }, '세 번 누름')
    await handStops(page)
    await pressThrice()
    await expect.poll(sent).toEqual(deed === 'reset' ? [0, 1, 0, 0] : [0, 0, 1, 0])
    await page.waitForTimeout(500)
    expect(sent()).toEqual(deed === 'reset' ? [0, 1, 0, 0] : [0, 0, 1, 0])
    if (deed === 'reset') await expect(page.getByRole('dialog', { name: '임시 비밀번호를 전달해 주세요' })).toBeVisible()
  })
}

// 1280px보다 좁으면 폐강은 더보기 안에 있다. 메뉴는 위쪽에 열려 실행과 겹치지 않으므로 배치가 바뀌어 겹친 때를 흉내 낸다.
for (const [width, height] of [[360, 760], [700, 500]] as const) {
  test(`AW-22 close ${width}x${height}: 더보기의 폐강을 두 번 눌러도 확인창에서 멈춘다`, async ({ page, server }) => {
    const fake = serveClose(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: CLASS })
    const run = page.getByRole('dialog', { name: '수업을 폐강할까요?' }).getByRole('button', { name: '폐강', exact: true })
    const opener = page.getByRole('dialog', { name: '수업 더보기' }).getByRole('button', { name: '폐강', exact: true })
    await button(page, '더보기').click()
    await opener.click()
    const target = (await run.boundingBox())!
    const spot = { x: target.x + target.width / 2, y: target.y + target.height / 2 }
    await closeDialog(page)
    for (const [frozen, gap] of [[0, 150], [600, 150], [1_000, 400]] as const) {
      await button(page, '더보기').click()
      await drawnAt(opener, target)
      await handStops(page)
      if (frozen) await freezeAfterClick(page, frozen)
      await pressTwice(page, spot, gap)
      await expectAsked(page, { opener, run, sent: () => fake.closes.length }, `${frozen}ms 멈춤, ${gap}ms 간격`)
      await closeDialog(page)
    }
  })
}

/** 버튼을 화면의 그 자리로 옮긴다. */
const drawnAt = (button: Locator, { x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
  button.evaluate((element: HTMLElement, place) => {
    // 움직임이 있는 메뉴 안에서는 fixed의 기준이 메뉴라 밖으로 뺀 만큼 되돌린다.
    Object.assign(element.style, { position: 'fixed', left: '0', top: '0', width: `${place.width}px`, height: `${place.height}px` })
    const { x, y } = element.getBoundingClientRect()
    Object.assign(element.style, { left: `${place.x - x}px`, top: `${place.y - y}px` })
  }, { x, y, width, height })

test('겹친 자리를 0.3초마다 되풀이해 눌러도 창이 나온 지 1초가 지나면 받고, 한 번만 보낸다', async ({ page, server }) => {
  const { opener, run, sent } = await openPass(page, server)
  await page.setViewportSize({ width: 640, height: 360 })
  const { x, y } = (await findOverlap(page, opener, run))!
  await handStops(page)
  await page.evaluate(() => {
    const pressed: number[] = []
    addEventListener('pointerdown', ({ timeStamp }) => pressed.push(timeStamp), true)
    Object.assign(window, { pressed })
  })
  const pressedAt = () => page.evaluate(() => (window as unknown as { pressed: number[] }).pressed)
  for (let count = 0; count < 12 && sent() === 0; count += 1) {
    await page.mouse.click(x, y)
    await page.waitForTimeout(280)
  }
  expect(sent()).toBe(1)
  const at = await pressedAt()
  const gaps = at.slice(1).map((time, index) => time - at[index]!)
  // 0.5초를 쉬었다면 쉰 것을 받은 것이라 이 시험의 뜻이 없다.
  expect(Math.max(...gaps)).toBeLessThan(500)
  // 여는 누름부터 재므로 창이 나온 때부터의 1초보다 길다.
  expect(at.at(-1)! - at[0]!).toBeGreaterThan(1_000)
  await page.waitForTimeout(500)
  expect(sent()).toBe(1)
})

test('창을 보고 다른 자리의 실행을 바로 누르면 기다리게 하지 않고 한 번 보낸다', async ({ page, server }) => {
  const { opener, run, sent } = await openPass(page, server)
  await opener.click()
  const { x, y, width, height } = (await run.boundingBox())!
  await page.keyboard.press('Escape')
  await handStops(page)
  // 창이 나오고 0.1초 뒤에 누른다. 막는 시간을 두었다면 받지 않는다.
  await opener.click()
  await expect(run).toBeVisible()
  await drawn(confirm(page))
  await page.waitForTimeout(100)
  await page.mouse.click(x + width / 2, y + height / 2)
  await expect.poll(sent).toBe(1)
})

test.describe('손가락', () => {
  test.use({ hasTouch: true })
  test('두 번 두드려도 확인창에서 멈추고, 쉬었다 두드리면 보낸다', async ({ page, server }) => {
    const screen = await openPass(page, server)
    await page.setViewportSize({ width: 640, height: 360 })
    const { x, y } = (await findOverlap(page, screen.opener, screen.run))!
    for (const frozen of [0, 1_000]) {
      if (frozen) await freezeAfterClick(page, frozen)
      const first = page.touchscreen.tap(x, y)
      await new Promise((resolve) => setTimeout(resolve, 150))
      await Promise.all([first, page.touchscreen.tap(x + 12, y - 5)])
      await expectAsked(page, screen, `${frozen}ms 멈춤`)
      if (!frozen) await closeDialog(page)
    }
    await handStops(page)
    await page.touchscreen.tap(x, y)
    await expect.poll(screen.sent).toBe(1)
  })
})

for (const key of ['Enter', 'Space'] as const) {
  test(`${key}를 두 번 누르거나 누르고 있어도 창이 열린 채 멈추고, Tab으로 옮겨 가 누르면 바로 보낸다`, async ({ page, server }) => {
    const screen = await openPass(page, server)
    const { opener, run } = screen
    await opener.focus()
    await page.keyboard.press(key)
    await page.keyboard.press(key)
    await expectAsked(page, screen, '두 번')
    await closeDialog(page)
    await opener.focus()
    for (let count = 0; count < 30; count += 1) {
      await page.keyboard.down(key)
      await page.waitForTimeout(33)
      // 초점이 실행 버튼에 있어도 누르고 있던 것은 받지 않는다.
      if (count === 10 && key === 'Enter') await run.focus()
    }
    await page.keyboard.up(key)
    if (key === 'Enter') {
      await expectAsked(page, screen, '누르고 있기')
      await closeDialog(page)
    } else await expect(confirm(page)).toBeVisible()
    if (key === 'Enter') await opener.press(key)
    await expect(confirm(page)).toBeVisible()
    await confirm(page).getByRole('button', { name: '닫기' }).focus()
    await page.keyboard.press('Tab')
    await expect(run).toBeFocused()
    await drawn(confirm(page))
    await page.keyboard.press(key)
    await expect.poll(screen.sent).toBe(1)
  })
}

test('화면 읽기 프로그램처럼 자리도 키도 없이 눌러도 창이 나오기 전의 것은 받지 않고, 나온 뒤의 것은 받는다', async ({ page, server }) => {
  const screen = await openPass(page, server)
  await screen.opener.evaluate(async (opener: HTMLElement) => {
    const drawn = new Promise<HTMLElement>((resolve) => {
      new MutationObserver((_, watching) => {
        const found = [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find((it) => it.textContent === '등록')
        if (!found) return
        watching.disconnect()
        resolve(found)
      }).observe(document.body, { childList: true, subtree: true })
    })
    opener.click()
    // 창을 만들었지만 아직 화면에 그리지 않았다.
    const run = await drawn
    const until = performance.now() + 1_000
    while (performance.now() < until);
    run.click()
  })
  await expectAsked(page, screen, '나오기 전')
  await handStops(page)
  await screen.run.evaluate((run: HTMLElement) => run.click())
  await expect.poll(screen.sent).toBe(1)
})

test('취소를 두 번 눌러도 나가기를 묻는 창이 스치고 닫히거나 입력을 버리지 않는다', async ({ page, server }) => {
  await openPass(page, server)
  await form(page).cancelLink.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await handStops(page)
  await expect(button(page, '계속 입력하기')).toBeVisible()
  await button(page, '계속 입력하기').click()
  await expect(form(page).name).toHaveValue('그룹 20회권')
})
