import type { Page } from '@playwright/test'
import type { AdminCentersSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed } from './fake/auth'
import { enterFromList, openSwitch, staffCenter } from './fake/centers'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { checkBeforeAddress, leaveTo, move, STILL_CHECKING } from './fake/frame'
import { button } from './fake/login'
import { parts, PEOPLE, personOf } from './fake/members'
import { ASK, askPass, confirm, FILLED_BODY, fillPass, form, passNew, run, servePasses } from './fake/passes'
import { drawn } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import {
  expect,
  expectOnPlate,
  expectReasonInView,
  expectReasonStays,
  expectTabUncovered,
  look,
  SCROLLS,
  scrolledTo,
  scrollTo,
  SIZES,
  test,
  watchBarSticking,
} from './fake/test'

test.use({ workScreens: true })

const WIDTHS = [360, 768, 1440]
const DETAIL = '/centers/c1/members/m12'
const TOAST = '수강권을 등록했어요. 회원에게 알림이 가요.'
const LATE = '앞서 보낸 것이 처리됐어요'
const LOST = '등록됐는지 확인하지 못했어요. 다시 등록하지 마세요.'
const HOW = '회원 상세에서 새 수강권이 보이는지 확인해 주세요.'
const ACTIVE_ONLY = '등록된 회원에게만 수강권을 등록할 수 있어요.'
const ONCE =
  '등록한 뒤에는 수업 종류, 홀딩 한도, 취소 가능 횟수를 고칠 수 없어요. 틀리면 회수하고 다시 등록해야 해요.'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')

const title = (page: Page) => page.getByRole('heading', { name: '수강권 등록', level: 1 })
const who = (page: Page) => page.getByRole('main').locator('header')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const entry = (page: Page) => parts(page).passes.getByRole('link', { name: '수강권 등록' })
const blockedEntry = (page: Page) => parts(page).passes.getByRole('button', { name: '수강권 등록' })
const cards = (page: Page) => parts(page).passes.getByRole('listitem')
const leave = (page: Page) => button(page, '나가기').click()

/** 네 크기와 여러 스크롤 자리에서, 등록이 막힌 까닭이 실행 줄에 보이고 막힌 버튼을 눌러도 화면이 움직이지 않는다. */
async function expectBlocked(page: Page, reason: string) {
  const { submit } = form(page)
  await expect(submit).toHaveAccessibleDescription(reason)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await expectReasonStays(page, reason, submit)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

/** 회원 상세의 진입 버튼. 크기마다 막힌 버튼과 그 까닭이 함께 화면 안에 있고 다른 것에 가리지 않는다. */
async function expectEntryReason(page: Page, target: ReturnType<Page['getByRole']>, reason: string) {
  await expect(target).toHaveAttribute('aria-disabled', 'true')
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    // 사람이 버튼을 찾아 내려온 자리에서 본다.
    await target.scrollIntoViewIfNeeded()
    const found = await target.evaluate((button) =>
      (button.getAttribute('aria-describedby') ?? '').split(' ').map((id) => {
        const element = document.getElementById(id)
        const box = element?.getBoundingClientRect()
        if (!element || !box) return null
        const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        const inside = box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth
        return { text: element.textContent, inside, seen: at !== null && element.contains(at) }
      }),
    )
    expect(found, `${width}x${height}`).toEqual([{ text: expect.stringContaining(reason), inside: true, seen: true }])
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

test('AW-30 new: 회원 상세의 버튼으로 들어오고, 누구에게 등록하는지와 빈 칸이 보인다', async ({ page, server }) => {
  servePasses(server)
  await openAsHead(page, server, { path: DETAIL })
  await expect(parts(page).name).toHaveText('황보샘플')
  await entry(page).click()
  await expect(page).toHaveURL(passNew('m12'))
  await expect(title(page)).toBeFocused()
  await expect(who(page)).toHaveText('수강권 등록황보샘플 · 010-0000-0112')
  const it = form(page)
  await expect(it.kind('횟수제')).not.toBeChecked()
  await expect(it.kind('기간제')).not.toBeChecked()
  await expect(it.type('요가')).toBeVisible()
  await expect(it.form).toContainText(ONCE)
  await expect(it.submit).not.toHaveAttribute('aria-disabled')
  await expect(it.cancelLink).toHaveAttribute('href', DETAIL)
  await look(page, WIDTHS)
  // 휴대폰에서는 종류를 눌러서 편다.
  await page.setViewportSize({ width: 360, height: 760 })
  await expect(page.getByRole('banner').getByRole('link', { name: '회원 상세로' })).toHaveAttribute('href', DETAIL)
  await expect(it.type('요가')).toBeHidden()
  await it.form.getByRole('button', { name: '골라 주세요' }).click()
  await it.type('요가').check()
  await expect(it.form.getByRole('button', { name: '요가' })).toBeVisible()
  await look(page, [360])
})

test('AW-30 new-filled, new-ask: 횟수제의 요약을 확인하고 한 번 보내면 회원 상세에 새 수강권이 보인다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: DETAIL })
  await entry(page).click()
  await fillPass(page)
  await look(page, WIDTHS)
  await form(page).submit.click()
  await expect(confirm(page)).toHaveText(
    `${ASK}회원황보샘플010-0000-0112수강권그룹 20회권횟수제 · 전체 20회기간2027-01-12 ~ 2027-06-11취소 가능10회` +
      `홀딩 가능14일 · 2회수업 종류그룹 필라테스, 요가등록하기 전에${ONCE}회원에게 새 수강권 등록 알림이 가요.닫기등록`,
  )
  await look(page, WIDTHS)
  // 닫으면 아무것도 보내지 않고 입력이 남는다.
  await page.setViewportSize({ width: 1440, height: 900 })
  await run(page, '닫기').click()
  await expect(form(page).submit).toBeFocused()
  await expect(form(page).name).toHaveValue('그룹 20회권')
  expect(fake.sent()).toEqual([])

  await form(page).submit.click()
  const held = server.hold('passes')
  await drawn(confirm(page))
  // 화면을 다시 그리기 전에 두 번 누른 것까지 본다.
  await run(page).evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await run(page, '등록하는 중').click({ force: true })
  await page.keyboard.press('Escape')
  await expect(confirm(page)).toBeVisible()
  held.release()
  await expect(page).toHaveURL(DETAIL)
  await expect(toast(page, TOAST)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(cards(page)).toHaveText(['그룹 20회권횟수제2027-01-12 ~ 2027-06-1120 / 20회 남음'])
  expect(fake.sent()).toEqual([{ ...FILLED_BODY, centerMemberId: 'm12' }])

  // 뒤로 가도 이미 보낸 입력으로 돌아가지 않는다.
  await page.goBack()
  await expect(title(page)).toHaveCount(0)
  await page.goForward()
  // 다시 등록하려고 열면 빈 칸이다. 같은 수강권을 한 장 더 주는 것은 막지 않는다.
  await entry(page).click()
  await expect(form(page).name).toHaveValue('')
  expect(fake.sent()).toHaveLength(1)
})

test('AW-30 new-unlimited: 횟수를 적다가 기간제로 바꾸면 전체 횟수는 null이고, 제한 없음도 null이다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: passNew('m12') })
  await fillPass(page, '요가 1개월권')
  const it = form(page)
  await it.kind('기간제').check()
  await expect(it.total).toBeDisabled()
  await expect(it.total).toHaveValue('')
  await it.noCancel.check()
  await expect(it.cancel).toBeDisabled()
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await it.submit.click()
  await expect(confirm(page)).toContainText('수강권요가 1개월권기간제기간')
  await expect(confirm(page)).toContainText('취소 가능제한 없음홀딩')
  await run(page).click()
  await expect(cards(page)).toHaveText(['요가 1개월권기간제2027-01-12 ~ 2027-06-11무제한'])
  expect(fake.sent()).toEqual([
    { ...FILLED_BODY, centerMemberId: 'm12', name: '요가 1개월권', kind: 'unlimited', totalUses: null, cancelLimit: null },
  ])
})

test('0은 제한 없음과 다르고, 지난 날짜도 막지 않는다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: passNew('m12') })
  await fillPass(page)
  const it = form(page)
  await it.from.fill('2020-01-01')
  await it.to.fill('2020-01-01')
  for (const field of [it.total, it.cancel, it.days, it.count]) await field.fill('0')
  await it.submit.click()
  await expect(confirm(page)).toContainText('취소 가능0회홀딩 가능0일 · 0회')
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.sent()[0]).toMatchObject({
    startsOn: '2020-01-01',
    endsOn: '2020-01-01',
    totalUses: 0,
    cancelLimit: 0,
    holdDaysLimit: 0,
    holdCountLimit: 0,
  })
})

test('AW-30 new-invalid: 고칠 곳을 요약과 칸에 알리고 확인창을 열지 않는다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: passNew('m12') })
  const it = form(page)
  await it.kind('횟수제').check()
  await it.from.fill('2027-01-12')
  await it.to.fill('2027-01-01')
  await it.total.fill('20')
  await it.cancel.fill('10')
  await it.days.fill('-1')
  await it.count.fill('2')
  await it.submit.click()
  const summary = page.getByText('고칠 곳이 있어요').locator('xpath=ancestor::*[@tabindex="-1"][1]')
  await expect(summary).toBeFocused()
  await expect(summary).toHaveText(
    '고칠 곳이 있어요수강권 이름을 입력해 주세요.종료일은 시작일과 같거나 뒤여야 해요.' +
      '홀딩 가능 일수는 0 이상의 숫자로 입력해 주세요.수업 종류를 하나 이상 골라 주세요.',
  )
  await look(page, WIDTHS)
  await summary.getByRole('button', { name: /^종료일은/ }).click()
  await expect(it.to).toBeFocused()

  // 연도를 27로만 치면 0027년이 된다. 보내지 않고 그 칸에서 막는다.
  const year = '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.'
  await it.from.fill('0027-01-12')
  await it.to.fill('0027-06-11')
  await expect(it.from).toHaveAccessibleDescription(year)
  await expect(it.to).toHaveAccessibleDescription(year)
  await it.to.fill('2027-01-01')

  // 시작일을 고치면 종료일도 다시 본다.
  await it.from.fill('2026-12-01')
  await expect(summary).not.toContainText('종료일은')
  await it.name.fill('가'.repeat(101))
  await it.days.fill('2147483648')
  await it.count.fill('두 번')
  await expect(summary).toHaveText(
    '고칠 곳이 있어요수강권 이름은 100자까지 적을 수 있어요.홀딩 가능 일수는 2,147,483,647 이하의 숫자로 입력해 주세요.' +
      '홀딩 가능 횟수는 0 이상의 숫자로 입력해 주세요.수업 종류를 하나 이상 골라 주세요.',
  )
  await it.submit.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 가장 긴 이름과 가장 큰 수는 보내고, 확인창에서도 넘치지 않는다.
  await it.name.fill('가'.repeat(100))
  for (const field of [it.total, it.cancel, it.days, it.count]) await field.fill('2147483647')
  await it.type('요가').check()
  await it.submit.click()
  await expect(confirm(page)).toContainText('전체 2,147,483,647회')
  await look(page, WIDTHS)
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.sent()).toHaveLength(1)
  expect(fake.sent()[0]).toMatchObject({ name: '가'.repeat(100), totalUses: 2_147_483_647, classTypeIds: ['t3'] })
})

test('AW-30 new-types: 종류를 읽는 중이거나 읽지 못했거나 없으면 이유를 보이고 막는다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.types.answers.list = unavailable
  const held = server.hold('class-types')
  await openAsHead(page, server, { path: passNew('m12') })
  await held.arrived
  const it = form(page)
  await expect(it.form).toContainText('수업 종류를 불러오고 있어요')
  await it.name.fill('그룹 20회권')
  await expect(it.submit).toHaveAccessibleDescription('수업 종류를 읽고 있어요.')
  await look(page)
  held.release()

  await expect(it.form.getByRole('alert')).toHaveText('수업 종류를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expectBlocked(page, '수업 종류를 읽어야 등록할 수 있어요.')
  await look(page, WIDTHS)
  await it.submit.click({ force: true })
  await it.name.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  fake.types.answers.list = succeed([])
  await button(page, '다시 시도').click()
  await expect(it.form).toContainText('아직 만든 종류가 없어요수강권을 등록하려면 종류가 하나 이상 있어야 해요.')
  await expect(title(page)).toBeFocused()
  await expectBlocked(page, '수업 종류가 하나 이상 있어야 등록할 수 있어요.')
  await look(page, WIDTHS)

  fake.types.answers.list = fake.types.usual.list
  await page.reload()
  await expect(it.type('요가')).toBeVisible()
  await expect(it.submit).not.toHaveAttribute('aria-disabled')
  expect(fake.sent()).toEqual([])
})

test('읽어 둔 종류가 있어도 새로 읽지 못했으면 이유를 보이고 막고, 다시 읽으면 푼다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: passNew('m12') })
  await expect(form(page).type('요가')).toBeVisible()
  await move(page, DETAIL)
  await expect(entry(page)).toBeVisible()
  fake.types.answers.list = unavailable
  await entry(page).click()
  const it = form(page)
  await expect(it.form.getByRole('alert')).toContainText('다시 시도')
  await expect(it.type('요가')).toBeVisible()
  await fillPass(page)
  await expectBlocked(page, '수업 종류를 읽어야 등록할 수 있어요.')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await it.submit.click({ force: true })
  await it.name.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 다시 읽는 동안에도 풀리지 않는다.
  fake.types.answers.list = fake.types.usual.list
  const held = server.hold('class-types')
  await button(page, '다시 시도').click()
  await held.arrived
  await expect(it.submit).toHaveAccessibleDescription('수업 종류를 읽고 있어요.')
  held.release()
  await expect(it.submit).not.toHaveAttribute('aria-disabled')
  await expect(it.type('요가')).toBeChecked()
  expect(fake.sent()).toEqual([])
})

test('AW-30 new-inactive: 연결이 끊겼거나 탈퇴한 회원은 상세의 버튼도 이 화면도 막고 이유를 보인다', async ({ page, server }) => {
  const fake = servePasses(server)
  for (const id of ['m4', 'm8']) {
    await openAsHead(page, server, { path: `/centers/c1/members/${id}` })
    await expect(parts(page).name).toHaveText(personOf(id).name)
    await expect(entry(page)).toHaveCount(0)
    await expectEntryReason(page, blockedEntry(page), ACTIVE_ONLY)
  }
  await look(page, WIDTHS)
  await blockedEntry(page).click({ force: true })
  await expect(page).toHaveURL('/centers/c1/members/m8')

  await move(page, passNew('m4'))
  await expect(page.getByRole('alert')).toHaveText(ACTIVE_ONLY)
  await expect(form(page).type('요가')).toBeVisible()
  await expectBlocked(page, ACTIVE_ONLY)
  await look(page, WIDTHS)
  await form(page).name.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(fake.sent()).toEqual([])
})

test('AW-30 new-unknown: 그 회원의 등록만 막고, 창을 닫거나 나갔다 와도 버튼 곁과 회원 상세에서 이유가 보인다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = disconnect
  server.always('commandResult', UNKNOWN)
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toHaveText(
    `등록됐는지 확인하지 못했어요다시 등록하지 마세요. ${HOW} 계속 확인되지 않으면 운영자에게 문의해 주세요.`,
  )
  await expect(run(page)).toHaveCount(0)
  expect(server.bodies('commandResult').at(-1)).toMatchObject({
    operation: 'issue_pass',
    input: { centerMemberId: 'm12', totalUses: 20, cancelLimit: 10 },
  })
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await run(page, '돌아가기').click()

  const it = form(page)
  await expect(page.getByRole('alert')).toHaveText(`${LOST}${HOW}`)
  await expectBlocked(page, LOST)
  await look(page, WIDTHS)
  // 값을 바꿔도 같은 회원이면 막혀 있고, Enter로도 열리지 않는다.
  await it.name.fill('다른 이름')
  await it.name.press('Enter')
  await it.submit.click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 회원 상세의 진입 버튼
  await page.setViewportSize({ width: 1440, height: 900 })
  await it.cancelLink.click()
  await leave(page)
  await expect(page).toHaveURL(DETAIL)
  await expect(parts(page).passes.getByRole('alert')).toHaveText(
    `${LOST}아래에 새 수강권이 보이는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.`,
  )
  await expect(entry(page)).toHaveCount(0)
  await expectEntryReason(page, blockedEntry(page), LOST)
  await look(page, WIDTHS)

  // 주소로 다시 들어와도 막혀 있다.
  await move(page, passNew('m12'))
  await expect(it.name).toHaveValue('')
  await expectBlocked(page, LOST)

  // 다른 회원에게는 등록한다.
  fake.answers.make = fake.make
  await move(page, passNew('m7'))
  await expect(who(page)).toContainText('이샘플')
  await expect(page.getByText(LOST)).toHaveCount(0)
  await askPass(page)
  await run(page).click()
  await expect(page).toHaveURL('/centers/c1/members/m7')
  await expect(entry(page)).toBeVisible()
  expect(fake.sent().map(({ centerMemberId }) => centerMemberId)).toEqual(['m12', 'm7'])
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: 입력 칸에서 Enter로 등록해도 어디까지 내렸든 막힌 이유가 보인다`, async ({ page, server }) => {
    const fake = servePasses(server)
    fake.answers.make = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: passNew('m12') })
    // 결과를 모르면 그 회원의 등록이 모두 막히므로 자리마다 다른 회원에게 낸다. 채우기는 PC 폭에서 한다.
    const send = async (id: string, top: number) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await move(page, passNew(id))
      const { name, from, submit } = form(page)
      await fillPass(page)
      await expect(submit).not.toHaveAttribute('aria-disabled')
      await page.setViewportSize({ width, height })
      // 막히지 않은 넓은 화면의 실행 줄은 폼의 끝에 있다.
      await expect(page.locator('[data-form-bar]')).toHaveCSS('position', width >= 600 ? 'static' : 'sticky')
      await (top % 200 ? from : name).focus()
      await scrollTo(page, top)
      await page.keyboard.press('Enter')
      await run(page).click()
      await expect(confirm(page).getByRole('alert')).toBeVisible()
      if (top % 200) await page.keyboard.press('Escape')
      else await run(page, '돌아가기').click()
    }
    /** 막힌 채 다시 Enter로 내도 창이 열리지 않고 이유가 그 자리에 있다. */
    const stays = async (reason: string) => {
      await expectReasonInView(page, reason)
      const at = await scrolledTo(page)
      await page.keyboard.press('Enter')
      await expectReasonInView(page, reason)
      expect(await scrolledTo(page)).toBe(at)
    }
    const people = ['m12', 'm7', 'm9', 'm10']
    for (const [index, top] of SCROLLS.entries()) {
      await send(people[index]!, top)
      await stays(LOST)
      await move(page, DETAIL)
      await leaveTo(page, parts(page).name)
      await expect(page).toHaveURL(DETAIL)
    }
    expect(fake.sent().map(({ centerMemberId }) => centerMemberId)).toEqual(people)

    fake.answers.make = reject(409, 'STATE_CHANGED')
    server.always('centers', unavailable)
    await send('m11', 200)
    await stays('센터 상태를 확인하지 못했어요')
  })

  test(`${width}x${height}: 막힌 동안 Tab으로 옮긴 칸이 붙어 있는 실행 줄과 상단 바에 가리지 않는다`, async ({ page, server }) => {
    servePasses(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: passNew('m4') })
    await expectReasonInView(page, ACTIVE_ONLY)
    await expectTabUncovered(page, form(page).name, 20)
  })
}

test('종류를 읽는 동안에는 실행 줄이 화면에 붙었다 사라지지 않는다', async ({ page, server }) => {
  servePasses(server)
  const stuck = await watchBarSticking(page)
  const held = server.hold('class-types')
  await openAsHead(page, server, { path: passNew('m12') })
  await held.arrived
  await expect(form(page).submit).toHaveAccessibleDescription('수업 종류를 읽고 있어요.')
  held.release()
  await expect(form(page).submit).not.toHaveAttribute('aria-disabled')
  expect(await stuck()).toBe(false)
})

test('기간제의 결과를 물을 때도 totalUses와 cancelLimit을 null로 적는다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = disconnect
  server.always('commandResult', DONE)
  await openAsHead(page, server, { path: passNew('m12') })
  await fillPass(page)
  await form(page).kind('기간제').check()
  await form(page).noCancel.check()
  await form(page).submit.click()
  await run(page).click()
  // 응답을 잃어도 서버에 물어 끝난 것을 알면 등록한 것이다.
  await expect(page).toHaveURL(DETAIL)
  await expect(toast(page, TOAST)).toBeVisible()
  const { requestId, ...input } = fake.sent()[0]!
  expect(server.bodies('commandResult')).toEqual([{ operation: 'issue_pass', centerId: 'c1', requestId, input }])
  expect(input).toMatchObject({ totalUses: null, cancelLimit: null })
})

test('AW-30 new-leave: 적던 것이 있으면 나갈지 묻고, 없으면 묻지 않는다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: DETAIL })
  await entry(page).click()
  await form(page).cancelLink.click()
  await expect(page).toHaveURL(DETAIL)

  await entry(page).click()
  await form(page).name.fill('그룹 20회권')
  await form(page).cancelLink.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await button(page, '계속 입력하기').click()
  await expect(form(page).name).toHaveValue('그룹 20회권')
  await page.goBack()
  await leave(page)
  await expect(page).toHaveURL(DETAIL)
  await entry(page).click()
  await expect(form(page).name).toHaveValue('')
  expect(fake.sent()).toEqual([])
})

test('주소만 다른 회원으로 바뀌면 앞 회원의 입력이 남지 않고, 확인창과 보낼 값이 새 회원이다', async ({ page, server }) => {
  const fake = servePasses(server)
  // 새 회원을 이미 읽어 두었으면 읽는 중의 모습을 거치지 않고 바로 바뀐다.
  await openAsHead(page, server, { path: '/centers/c1/members/m7' })
  await expect(parts(page).name).toHaveText('이샘플')
  await move(page, passNew('m12'))
  await fillPass(page)
  await move(page, passNew('m7'))
  await leave(page)
  await expect(who(page)).toHaveText('수강권 등록이샘플 · 010-0000-0107')
  const it = form(page)
  await expect(it.name).toHaveValue('')
  await expect(it.kind('횟수제')).not.toBeChecked()
  await expect(it.type('요가')).not.toBeChecked()
  await expect(page.getByText('황보샘플')).toHaveCount(0)
  await askPass(page)
  await expect(confirm(page)).toContainText('회원이샘플010-0000-0107')
  await run(page).click()
  await expect(page).toHaveURL('/centers/c1/members/m7')
  expect(fake.sent()).toEqual([{ ...FILLED_BODY, centerMemberId: 'm7' }])
})

for (const [width, height] of [[1440, 900], [360, 760]] as const) {
  test(`${width}px: 화면의 등록이나 확인창의 등록을 잇달아 눌러도 한 번만 등록된다`, async ({ page, server }) => {
    const fake = servePasses(server)
    await openAsHead(page, server, { path: passNew('m12') })
    await fillPass(page)
    await page.setViewportSize({ width, height })
    // 화면의 등록을 두 번 누른 것이 확인창을 지나쳐 보내지 않는다.
    await form(page).submit.dblclick()
    await drawn(confirm(page))
    await page.waitForTimeout(500)
    expect(fake.sent()).toEqual([])
    const box = (await run(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const press = async (times: number) => {
      for (let count = 0; count < times; count += 1) {
        await page.mouse.down()
        await page.mouse.up()
        await page.waitForTimeout(80)
      }
    }
    // 답이 곧바로 오면 두 번째 누름 전에 화면이 넘어가 막는지 알 수 없다. 답을 붙들고 누르고, 답이 오는 동안에도 누른다.
    const held = server.hold('passes')
    await press(6)
    await held.arrived
    expect(fake.sent()).toHaveLength(1)
    held.release()
    await press(4)
    await expect(toast(page, TOAST)).toBeVisible()
    await page.waitForTimeout(500)
    expect(fake.sent()).toHaveLength(1)
  })
}

test('화면이 멈춘 사이에 거듭 눌러도 한 번만 등록된다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  const box = (await run(page).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.evaluate(() => {
    let frozen = false
    addEventListener('click', () => {
      if (frozen) return
      frozen = true
      const until = performance.now() + 1_600
      while (performance.now() < until);
    })
  })
  const presses = [page.mouse.click(x, y)]
  for (const gap of [150, 500, 700]) {
    await new Promise((resolve) => setTimeout(resolve, gap))
    presses.push(page.mouse.click(x, y))
  }
  await Promise.all(presses)
  await expect(page).toHaveURL(DETAIL)
  await expect(cards(page)).toHaveCount(1)
  await page.waitForTimeout(500)
  expect(fake.sent()).toHaveLength(1)
})

test('처리 중에 뒤로 갔다가 다시 들어와도 끝날 때까지 막혀 있고, 끝난 것은 한 번이다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: DETAIL })
  await entry(page).click()
  await askPass(page)
  const held = server.hold('passes')
  await run(page).click()
  await held.arrived
  await page.goBack()
  await leaveTo(page, parts(page).name, '처리 중인 일이 있어요')
  await expect(page).toHaveURL(DETAIL)
  await expect(parts(page).passes.getByRole('button', { name: '등록하는 중' })).toHaveAttribute('aria-disabled', 'true')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await move(page, passNew('m12'))
  await fillPass(page)
  await expect(form(page).submit).toHaveText('등록하는 중')
  await form(page).name.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await form(page).cancelLink.click()
  await leave(page)
  held.release()
  await expect(cards(page)).toHaveCount(1)
  await expect(entry(page)).toBeVisible()
  await expect(toast(page, LATE)).toHaveText(`${LATE}그룹 20회권 · ${TOAST}`)
  await look(page, WIDTHS)
  expect(fake.sent()).toHaveLength(1)
})

/** 등록을 보내고 답이 오기 전에 회원 상세로 나간다. */
async function leaveWhileRunning(page: Page, server: Parameters<typeof servePasses>[0], open = openAsHead) {
  await open(page, server, { path: DETAIL })
  await entry(page).click()
  await askPass(page)
  const held = server.hold('passes')
  await run(page).click()
  await held.arrived
  await page.goBack()
  await leaveTo(page, parts(page).name, '처리 중인 일이 있어요')
  await expect(page).toHaveURL(DETAIL)
  return held
}

test('같은 회원의 등록 화면에 다시 와 있을 때 앞의 등록이 끝나면, 적던 것은 두고 알리고 회원을 다시 읽는다', async ({ page, server }) => {
  const fake = servePasses(server)
  const held = await leaveWhileRunning(page, server)
  await move(page, passNew('m12'))
  await fillPass(page, '새로 적는 이름')
  await expect(form(page).submit).toHaveText('등록하는 중')
  const reads = server.calls().filter((call) => call === 'm12').length
  held.release()
  await expect(toast(page, LATE)).toHaveText(`${LATE}그룹 20회권 · ${TOAST}`)
  await expect(form(page).submit).toHaveText('등록')
  await expect(form(page).submit).not.toHaveAttribute('aria-disabled')
  await expect(form(page).name).toHaveValue('새로 적는 이름')
  await expect(page).toHaveURL(passNew('m12'))
  await expect.poll(() => server.calls().filter((call) => call === 'm12').length).toBe(reads + 1)
  await look(page, WIDTHS)
  expect(fake.sent()).toHaveLength(1)
})

for (const [where, path] of [
  ['다른 회원의 등록 화면', passNew('m7')],
  ['다른 회원의 상세', '/centers/c1/members/m7'],
  ['회원 목록', '/centers/c1/members'],
] as const) {
  test(`${where}에 가 있으면 앞의 등록이 끝나도 알리지 않는다`, async ({ page, server }) => {
    const fake = servePasses(server)
    const held = await leaveWhileRunning(page, server)
    await move(page, path)
    await expect(page.getByText('이샘플').first()).toBeVisible()
    // PC에서는 목록이 상세 옆에 이미 보인다. 앞 화면이 사라진 뒤에 답이 오게 한다.
    await expect(page.getByRole('button', { name: '등록하는 중' })).toHaveCount(0)
    held.release()
    await expect.poll(() => fake.sent().length).toBe(1)
    await page.waitForTimeout(800)
    // 기다리는 단언은 떴다가 사라진 알림도 없는 것으로 본다. 지금 바로 센다.
    expect(await page.getByText(LATE).count()).toBe(0)
    // 처리는 이어졌다.
    await move(page, DETAIL)
    await expect(cards(page)).toHaveCount(1)
    expect(await page.getByText(LATE).count()).toBe(0)
  })
}

for (const [name, told] of [['c1', true], ['c2', false]] as const) {
  test(`앱 관리자가 처리 중에 센터를 나갔다 ${told ? '같은' : '다른'} 센터의 같은 회원에게 돌아오면 ${told ? '알린다' : '알리지 않는다'}`, async ({ page, server }) => {
    const fake = servePasses(server)
    const held = await leaveWhileRunning(page, server, openAsAppAdminInCenter)
    const menu = await openSwitch(page, staffCenter('c1'))
    await menu.getByRole('link', { name: '센터 목록으로 돌아가기' }).click()
    await enterFromList(page, staffCenter(name))
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await move(page, `/centers/${name}/members/m12/passes/new`)
    await fillPass(page, '새로 적는 이름')
    const { submit } = form(page)
    await expect(submit).toHaveText(told ? '등록하는 중' : '등록')
    held.release()
    if (told) {
      await expect(toast(page, LATE)).toHaveText(`${LATE}그룹 20회권 · ${TOAST}`)
      await look(page, WIDTHS)
    } else {
      await expect.poll(() => fake.sent().length).toBe(1)
      await page.waitForTimeout(800)
      expect(await page.getByText(LATE).count()).toBe(0)
    }
    await expect(submit).toHaveText('등록')
    await expect(submit).not.toHaveAttribute('aria-disabled')
    await expect(form(page).name).toHaveValue('새로 적는 이름')
    expect(fake.sent()).toHaveLength(1)
  })
}

test('일시 장애면 같은 요청으로 다시 시도해 한 번만 등록된다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = unavailable
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  await holdClock(page)
  await run(page).click()
  await passUntil(page, fake.sent, 3)
  await expect(confirm(page).getByRole('alert')).toHaveText('잠시 문제가 생겼어요등록하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await page.clock.resume()
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  fake.answers.make = fake.make
  await run(page, '다시 시도').dblclick()
  await expect(page).toHaveURL(DETAIL)
  await expect(cards(page)).toHaveCount(1)
  const sent = fake.sent()
  expect(sent).toHaveLength(4)
  expect(new Set(sent.map((body) => JSON.stringify(body))).size).toBe(1)
})

test('회원을 읽는 중이거나 읽지 못하면 칸을 보이지 않고, 다시 읽지 못하면 막는다', async ({ page, server }) => {
  const fake = servePasses(server)
  server.next('m12', unavailable)
  const held = server.hold('m12')
  await openAsHead(page, server, { path: passNew('m12') })
  await held.arrived
  await expect(page.getByRole('main')).toContainText('회원 정보를 불러오고 있어요')
  await expectOnPlate(page, '회원 정보를 불러오고 있어요')
  await expect(form(page).form).toHaveCount(0)
  held.release()
  await expect(page.getByRole('alert')).toHaveText('회원 정보를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
  await expectOnPlate(page, '회원 정보를 불러오지 못했어요')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await button(page, '다시 시도').click()
  await expect(who(page)).toContainText('황보샘플')
  await expect(title(page)).toBeFocused()

  // 상세에서 읽어 둔 것이 있어도 새로 읽지 못하면 등록할 수 있는 회원인지 모른다.
  await move(page, DETAIL)
  await expect(entry(page)).toBeVisible()
  await expect(page.getByText('회원 정보를 불러오고 있어요')).toHaveCount(0)
  server.next('m12', unavailable)
  await entry(page).click()
  await expect(page.getByRole('alert')).toContainText('새로 읽지 못했어요')
  await expectBlocked(page, '회원 정보를 불러오지 못했어요')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await form(page).name.fill('그룹 20회권')
  await button(page, '다시 시도').click()
  await expect(form(page).submit).not.toHaveAttribute('aria-disabled')
  await expect(form(page).name).toHaveValue('그룹 20회권')
  expect(fake.sent()).toEqual([])
})

test('볼 수 없는 회원이면 회원 목록으로 가서 알린다', async ({ page, server }) => {
  servePasses(server)
  server.always('m99', reject(403, 'ACCESS_DENIED'))
  await openAsHead(page, server, { path: passNew('m99') })
  await expect(page).toHaveURL('/centers/c1/members')
  await expect(toast(page, '회원 정보를 볼 수 없어 목록으로 돌아왔어요')).toBeVisible()
})

test('그사이 등록된 회원이 아니게 됐으면 이 화면으로 돌아와 새로 읽고 막는다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(403, 'ACCESS_DENIED')
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  fake.change('m12', 'disconnected')
  server.forget()
  await run(page).click()
  await expect(toast(page, '수강권을 등록하지 않았어요. 회원 상태와 수업 종류를 확인해 주세요.')).toBeVisible()
  await expect(page).toHaveURL(passNew('m12'))
  await expect(page.getByRole('alert')).toHaveText(ACTIVE_ONLY)
  await expect(form(page).submit).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(server.calls()).toEqual(expect.arrayContaining(['passes', 'me', 'centers', 'm12', 'class-types']))
  expect(fake.sent()).toHaveLength(1)
  await expect(form(page).name).toHaveValue('그룹 20회권')
})

test('거절돼 권한을 확인하고 돌아오면 적던 값이 있고, 없어진 종류만 빠지고, 다른 회원에게는 나오지 않는다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(403, 'ACCESS_DENIED')
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  // 그사이 요가가 없어졌다.
  const { list } = fake.types.usual
  fake.types.answers.list = succeed([{ classTypeId: 't2', name: '그룹 필라테스', createdAt: '2025-02-24T13:05:00+09:00' }])
  await run(page).click()
  await expect(toast(page, '수강권을 등록하지 않았어요. 회원 상태와 수업 종류를 확인해 주세요.')).toBeVisible()
  const it = form(page)
  await expect(it.name).toHaveValue('그룹 20회권')
  await expect(it.kind('횟수제')).toBeChecked()
  await expect(it.from).toHaveValue('2027-01-12')
  await expect(it.to).toHaveValue('2027-06-11')
  for (const [field, value] of [[it.total, '20'], [it.cancel, '10'], [it.days, '14'], [it.count, '2']] as const) await expect(field).toHaveValue(value)
  await expect(it.type('그룹 필라테스')).toBeChecked()
  await expect(it.type('요가')).toHaveCount(0)
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })

  // 고치지 않았어도 적던 것이라 나갈 때 묻는다. 나가면 다시 나오지 않는다.
  await move(page, passNew('m7'))
  await leave(page)
  await expect(who(page)).toContainText('이샘플')
  await expect(it.name).toHaveValue('')
  fake.types.answers.list = list
  await move(page, passNew('m12'))
  await expect(who(page)).toContainText('황보샘플')
  await expect(it.name).toHaveValue('')
})

test('거절된 뒤 확인이 새 주소를 그리기 전에 끝나도 적던 값은 돌아온 화면이 받고, 나가면 남지 않는다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(403, 'ACCESS_DENIED')
  const holdAddress = await checkBeforeAddress(page)
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  const seen = await holdAddress()
  server.forget()
  await run(page).click()
  await expect(toast(page, '수강권을 등록하지 않았어요. 회원 상태와 수업 종류를 확인해 주세요.')).toBeVisible()
  await expect(page).toHaveURL(passNew('m12'))
  await expect(form(page).name).toHaveValue('그룹 20회권')
  await expect(form(page).type('그룹 필라테스')).toBeChecked()
  expect(await seen()).toEqual(STILL_CHECKING)
  // 떠난 화면을 다시 열지 않으므로 회원은 돌아온 화면만 읽는다.
  expect(server.calls().filter((name) => name === 'm12')).toHaveLength(1)

  await move(page, DETAIL)
  await leaveTo(page, parts(page).name)
  await page.goBack()
  await expect(who(page)).toContainText('황보샘플')
  await expect(form(page).name).toHaveValue('')
})

test('거절된 뒤 되살린 값으로 다시 등록하면 그 값과 고른 종류가 간다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(403, 'ACCESS_DENIED')
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  fake.types.answers.list = succeed([{ classTypeId: 't2', name: '그룹 필라테스', createdAt: '2025-02-24T13:05:00+09:00' }])
  await run(page).click()
  await expect(form(page).name).toHaveValue('그룹 20회권')
  await expect(form(page).type('그룹 필라테스')).toBeVisible()
  fake.answers.make = fake.make
  await form(page).submit.click()
  await run(page).click()
  await expect(page).toHaveURL(DETAIL)
  expect(fake.sent().at(-1)).toMatchObject({ name: '그룹 20회권', totalUses: 20, classTypeIds: ['t2'] })
})

test('그사이 수강권 관리 권한이 없어졌으면 첫 화면으로 간다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(403, 'ACCESS_DENIED')
  await openAsCoach(page, server, ['schedule_read', 'member_read', 'pass_read', 'pass_manage'], { path: passNew('m12') })
  await askPass(page)
  const less = center('coach', ['schedule_read', 'member_read', 'pass_read'])
  server.always('centers', succeed<AdminCentersSuccess>([{ ...less, version: 2 }]))
  await run(page).click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(toast(page, '수강권을 등록하지 않았어요')).toHaveCount(0)
  await move(page, DETAIL)
  await expect(parts(page).passes).toBeVisible()
  await expect(page.getByText('수강권 등록')).toHaveCount(0)
})

test('그사이 회원 상태가 바뀌었다고 하면 알리고 회원을 다시 읽는다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(409, 'STATE_CHANGED')
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  fake.change('m12', 'withdrawn')
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toHaveText(
    '그사이 회원 상태가 바뀌었어요등록하지 않았어요. 회원 상세를 확인해 주세요.',
  )
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await run(page, '돌아가기').click()
  await expect(page.getByRole('alert')).toHaveText(ACTIVE_ONLY)
  await expect(form(page).name).toHaveValue('그룹 20회권')
  expect(fake.sent()).toHaveLength(1)
})

test('그사이 센터가 정지됐는지 모르면 버튼 곁에도 알리고, 정지됐으면 입력을 남기고 막는다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(409, 'STATE_CHANGED')
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  server.always('centers', unavailable)
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
  await run(page, '돌아가기').click()
  await expectBlocked(page, '센터 상태를 확인하지 못했어요')
  await look(page)
  server.always('centers', succeed<AdminCentersSuccess>([{ ...HEAD.centers[0]!, centerStatus: 'suspended', statusVersion: 2 }]))
  await button(page, '다시 확인').click()
  await expect(page.getByRole('alert')).toHaveText(
    '그사이 센터가 정지됐어요등록하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 등록해 주세요.',
  )
  await expect(form(page).submit).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  await expect(form(page).name).toHaveValue('그룹 20회권')
  expect(fake.sent()).toHaveLength(1)
})

test('서버가 값을 받지 않으면 입력을 남기고 확인할 것을 알린다', async ({ page, server }) => {
  const fake = servePasses(server)
  fake.answers.make = reject(400, 'INVALID_INPUT')
  await openAsHead(page, server, { path: passNew('m12') })
  await askPass(page)
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toHaveText(
    '등록하지 못했어요이름, 기간, 횟수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
  )
  await look(page)
  await run(page, '돌아가기').click()
  await expect(form(page).name).toHaveValue('그룹 20회권')
  await expect(form(page).submit).not.toHaveAttribute('aria-disabled')
})

test('수강권 관리가 없으면 진입 버튼도 화면도 없고, 있으면 코치도 등록한다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsCoach(page, server, ['schedule_read', 'member_read', 'pass_read'], { path: DETAIL })
  await expect(parts(page).passes).toBeVisible()
  await expect(page.getByText('수강권 등록')).toHaveCount(0)
  await look(page)
  server.forget()
  await move(page, passNew('m12'))
  await expect(page.getByText('볼 수 없는 화면이에요')).toBeVisible()
  await expect(form(page).form).toHaveCount(0)
  expect(server.calls()).toEqual([])

  await openAsCoach(page, server, ['schedule_read', 'member_read', 'pass_read', 'pass_manage'], { path: DETAIL })
  await entry(page).click()
  await askPass(page)
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.sent()).toHaveLength(1)
})

test('정지 센터의 직원은 상세와 이 화면에서 막히고 이유가 읽힌다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsHead(page, server, { path: DETAIL, suspended: true })
  await expect(blockedEntry(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(blockedEntry(page)).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await move(page, passNew('m12'))
  await expect(form(page).submit).toHaveAttribute('aria-disabled', 'true')
  await expect(form(page).submit).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  await look(page, WIDTHS)
  await form(page).name.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(fake.sent()).toEqual([])
})

test('앱 관리자는 정지 센터에서도 사유 없이 같은 값으로 등록한다', async ({ page, server }) => {
  const fake = servePasses(server)
  await openAsAppAdminInCenter(page, server, { path: DETAIL, suspended: true })
  await entry(page).click()
  await askPass(page)
  await expect(confirm(page).getByRole('textbox')).toHaveCount(0)
  await run(page).click()
  await expect(toast(page, TOAST)).toBeVisible()
  expect(fake.sent()).toEqual([{ ...FILLED_BODY, centerMemberId: 'm12' }])
})

test('긴 이름의 회원도 머리와 확인창에서 넘치지 않는다', async ({ page, server }) => {
  const people = PEOPLE.map((it) => (it.centerMemberId === 'm12' ? { ...it, name: '가나다라마'.repeat(20) } : it))
  servePasses(server, people)
  await openAsHead(page, server, { path: passNew('m12') })
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await askPass(page)
  await look(page, WIDTHS)
})
