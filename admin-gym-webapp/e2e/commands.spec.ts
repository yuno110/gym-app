import type { Page } from '@playwright/test'
import type { AdminCentersSuccess, PlatformCenterSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed, type FakeAuth } from './fake/auth'
import { enterFromList, openSwitch, staffCenter } from './fake/centers'
import { CLASS_SAVED, DONE, holdClock, PASS_MADE, passUntil, TYPE_MADE, UNKNOWN } from './fake/commands'
import { accountButton, logOut, move, watchFor } from './fake/frame'
import { button, PASSWORD } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, expectReasonInView, expectReasonStays, look, scrollTo, SIZES, test } from './fake/test'
import { ASK, askIssue, askType, dialog, fillIssue, issueForm, run, submit, TRY, tryTitle } from './fake/try'

// 변경 처리, 결과 확인, 확인창(작업 3-1). 화면은 개발 서버에만 있는 시험용 화면이다.

const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const serverError = reject(500, 'INTERNAL_ERROR')
const members = (page: Page) => page.getByRole('heading', { name: '회원 목록' })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const LOST = '등록됐는지 확인하지 못했어요. 다시 등록하지 마세요.'
const ids = (server: FakeAuth, name: string) =>
  new Set(server.bodies(name).map((body) => (body as { requestId: string }).requestId))

async function openTry(page: Page, server: FakeAuth, width = 1440) {
  await page.setViewportSize({ width, height: width === 360 ? 760 : 900 })
  await openAsHead(page, server, { path: TRY })
  await expect(tryTitle(page)).toBeVisible()
  server.forget()
}

/** 로그아웃한 화면에서 새로고침하지 않고 다시 로그인해 시험용 화면으로 온다. */
async function signInAgain(page: Page) {
  await page.getByLabel('아이디').fill('example-head')
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD)
  await button(page, '로그인').click()
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await move(page, TRY)
  await expect(tryTitle(page)).toBeVisible()
}

test('AW-30 new-ask: 요약과 생기는 일을 보이고, 실행을 연달아 눌러도 요청은 한 번이고 R은 하나다', async ({ page, server }) => {
  server.always('passes', PASS_MADE)
  await openTry(page, server)
  await askIssue(page)
  await expect(dialog(page, ASK)).toHaveText(
    '수강권을 등록할까요?회원황보샘플010-0000-0112수강권그룹 20회권횟수제 · 전체 20회기간2027-01-12 ~ 2027-06-11등록하기 전에등록한 뒤에는 수업 종류, 홀딩 한도, 취소 가능 횟수를 고칠 수 없어요. 틀리면 회수하고 다시 등록해야 해요.회원에게 새 수강권 등록 알림이 가요.닫기등록',
  )
  expect(server.calls()).toEqual([])

  const held = server.hold('passes')
  // 화면을 다시 그리기 전에 두 번 누른 것까지 본다.
  await run(page).evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  const running = run(page, '등록하는 중')
  await expect(running).toHaveAttribute('aria-busy', 'true')
  await running.click({ force: true })
  await running.press('Enter')
  held.release()

  await expect(members(page)).toBeFocused()
  await expect(toast(page, '수강권을 등록했어요. 회원에게 알림이 가요.')).toBeVisible()
  expect(server.bodies('passes')).toEqual([
    {
      centerMemberId: 'm1',
      name: '그룹 20회권',
      kind: 'count',
      startsOn: '2027-01-12',
      endsOn: '2027-06-11',
      totalUses: 20,
      cancelLimit: 10,
      holdDaysLimit: 0,
      holdCountLimit: 0,
      classTypeIds: ['t2', 't3'],
      requestId: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/),
    },
  ])
  expect(server.calls()).toEqual(['passes'])
})

test('일시 장애: 같은 R로 두 번까지만 다시 보내고, 다시 시도를 누르면 같은 R로, 닫고 다시 하면 새 R로 보낸다', async ({
  page,
  server,
}) => {
  await openTry(page, server)
  await askIssue(page)
  await holdClock(page)
  server.always('passes', unavailable)
  await run(page).click()
  await passUntil(page, () => server.bodies('passes'), 2)
  await expect(run(page, '등록하는 중')).toBeVisible()
  await passUntil(page, () => server.bodies('passes'), 3)

  await expect(page.getByRole('alert')).toHaveText('잠시 문제가 생겼어요등록하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await page.clock.runFor(60_000)
  expect(server.calls()).toEqual(['passes', 'passes', 'passes'])
  await page.clock.resume()
  await look(page, ALL_WIDTHS)

  server.always('passes', disconnect)
  server.next('passes', unavailable, reject(409, 'STATE_CHANGED'))
  await run(page, '다시 시도').click()
  await expect(page.getByRole('alert')).toHaveText('그사이 회원 상태가 바뀌었어요등록하지 않았어요. 회원 상세를 확인해 주세요.')
  expect(server.bodies('passes')).toHaveLength(5)
  expect(new Set(server.bodies('passes').map((body) => JSON.stringify(body))).size).toBe(1)
  await expect(run(page, '등록')).toHaveCount(0)

  // 거절된 뒤 새로 누르는 것은 새 동작이다. 똑같은 내용이면 손을 1초 멈췄다 누른 것부터다.
  await run(page, '돌아가기').click()
  server.always('passes', PASS_MADE)
  await submit(page).click()
  await page.waitForTimeout(1_100)
  await run(page).click()
  await expect(members(page)).toBeVisible()
  expect(ids(server, 'passes').size).toBe(2)
})

for (const [name, answer] of [
  ['응답 없음', disconnect],
  ['500', serverError],
] as const) {
  test(`${name}: 변경을 다시 보내지 않고 X8로 물어 DONE이면 완료로 알린다`, async ({ page, server }) => {
    server.always('passes', answer)
    server.always('commandResult', DONE)
    await openTry(page, server)
    await askIssue(page)
    await run(page).click()
    await expect(members(page)).toBeVisible()
    await expect(toast(page, '수강권을 등록했어요')).toBeVisible()
    expect(server.calls()).toEqual(['passes', 'commandResult'])
    const { requestId, ...input } = server.bodies('passes')[0] as Record<string, unknown>
    expect(server.bodies('commandResult')).toEqual([{ operation: 'issue_pass', centerId: 'c1', input, requestId }])
  })
}

test('AW-30 new-unknown: 결과 모름이면 돌아가기만 남고, 창을 닫거나 다른 화면에 다녀와도 그 등록만 막힌다', async ({
  page,
  server,
}) => {
  server.always('passes', disconnect)
  server.always('commandResult', UNKNOWN)
  await openTry(page, server)
  await askIssue(page)
  await run(page).click()
  await expect(dialog(page, ASK)).toHaveText(
    '수강권을 등록할까요?등록됐는지 확인하지 못했어요다시 등록하지 마세요. 회원 상세에서 새 수강권이 보이는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.회원황보샘플010-0000-0112수강권그룹 20회권횟수제 · 전체 20회기간2027-01-12 ~ 2027-06-11닫기돌아가기',
  )
  await look(page, ALL_WIDTHS)
  await run(page, '돌아가기').click()

  await expect(page.getByRole('alert')).toHaveText(`${LOST}회원 상세에서 새 수강권이 보이는지 확인해 주세요.`)
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(submit(page)).toHaveAccessibleDescription(new RegExp(LOST))
  await submit(page).click({ force: true })
  await page.getByLabel('수강권 이름').press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 다른 대상과 다른 동작은 막히지 않는다.
  server.always('revoke', PASS_MADE)
  await button(page, 'p1 회수').click()
  await run(page, '회수').click()
  await expect(toast(page, '수강권을 회수했어요')).toBeVisible()

  await move(page, '/centers/c1/members')
  // 바로 앞의 회수와 같은 자리다. 창이 나온 때부터 쉰다.
  await drawn(dialog(page, '입력한 내용이 사라져요'))
  await handStops(page)
  await dialog(page, '입력한 내용이 사라져요').getByRole('button', { name: '나가기' }).click()
  await expect(members(page)).toBeVisible()
  await move(page, TRY)
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  expect(server.bodies('passes')).toHaveLength(1)

  // 메모리에만 있으므로 새로고침하면 사라진다.
  await page.reload()
  await expect(submit(page)).not.toHaveAttribute('aria-disabled')
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: 결과를 모르거나 정지됐는지 모르는 채 창을 닫아도 막힌 이유가 화면 안에 있다`, async ({ page, server }) => {
    await page.setViewportSize({ width, height })
    server.always('passes', changed)
    server.always('commandResult', UNKNOWN)
    await openTry(page, server)
    await askIssue(page)
    server.next('centers', unavailable)
    await run(page).click()
    await expect(dialog(page, ASK)).toContainText('센터 상태를 확인하지 못했어요')
    await run(page, '돌아가기').click()
    await expectReasonInView(page, '센터 상태를 확인하지 못했어요. 등록하지 않았어요. 센터 상태를 다시 확인해 주세요.')
    await button(page, '다시 확인').click()
    await expect(page.locator('[data-form-bar] p')).toHaveCount(0)

    server.always('passes', disconnect)
    // 방금 거절된 것과 똑같으면 이어 누른 것으로 보고 받지 않는다.
    await page.getByLabel('수강권 이름').fill('그룹 10회권')
    // 입력 칸에서 Enter로 내도 같다.
    await scrollTo(page, 200)
    await page.keyboard.press('Enter')
    await run(page).click()
    await expect(dialog(page, ASK)).toContainText('등록됐는지 확인하지 못했어요')
    await run(page, '돌아가기').click()
    await expectReasonInView(page, LOST)
    // 이 화면은 폼 아래에 다른 판이 이어지므로 끝까지는 내리지 않는다.
    await expectReasonStays(page, LOST, submit(page), [0, 100, 200])
  })
}

for (const [status, code] of [
  [403, 'ACCESS_DENIED'],
  [400, 'INVALID_INPUT'],
] as const) {
  test(`X8이 ${status}이면 거기서 멈추고 결과 모름으로 둔다`, async ({ page, server }) => {
    server.always('passes', disconnect)
    server.always('commandResult', reject(status, code))
    await openTry(page, server)
    await askIssue(page)
    await run(page).click()
    await expect(page.getByRole('alert')).toContainText('등록됐는지 확인하지 못했어요')
    await expect(page).toHaveURL(TRY)
    expect(server.calls()).toEqual(['passes', 'commandResult'])
  })
}

/** 실행을 누르고, 응답도 X8의 답도 받지 못해 결과 모름이 될 때까지 간다. */
async function runUnanswered(page: Page, server: FakeAuth, press: () => Promise<void>) {
  server.always('commandResult', disconnect)
  await holdClock(page)
  await press()
  await passUntil(page, () => server.bodies('commandResult'), 6)
  await expect(page.getByRole('alert')).toBeVisible()
  await page.clock.resume()
}

/** 네트워크가 돌아와, 앞서 보낸 것이 끝나 있었다는 답을 받는다. */
async function comeBackOnline(page: Page, server: FakeAuth) {
  server.always('commandResult', DONE)
  await page.evaluate(() => dispatchEvent(new Event('online')))
  await expect.poll(() => server.bodies('commandResult').length).toBe(7)
}

const LATE = '앞서 보낸 것이 처리됐어요'

test('결과 모름인 채 창이 열려 있을 때 끝난 것을 알면 완료로 바뀐다', async ({ page, server }) => {
  server.always('passes', disconnect)
  await openTry(page, server)
  await askIssue(page)
  await runUnanswered(page, server, () => run(page).click())
  await comeBackOnline(page, server)
  await expect(members(page)).toBeVisible()
  await expect(toast(page, '수강권을 등록했어요')).toBeVisible()
  await expect(page.getByText(LATE)).toHaveCount(0)
  expect(server.bodies('passes')).toHaveLength(1)
})

test('창을 닫은 뒤 끝난 것을 알면 화면을 옮기지 않고 막힘만 풀어 짧게 알린다', async ({ page, server }) => {
  server.always('passes', disconnect)
  await openTry(page, server)
  await askIssue(page)
  await runUnanswered(page, server, () => run(page).click())
  await run(page, '돌아가기').click()
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  await comeBackOnline(page, server)
  await expect(page.getByRole('status')).toHaveText(`${LATE}그룹 20회권 · 수강권을 등록했어요. 회원에게 알림이 가요.`)
  await expect(page).toHaveURL(TRY)
  await expect(page.getByLabel('수강권 이름')).toHaveValue('그룹 20회권')
  await expect(submit(page)).not.toHaveAttribute('aria-disabled')
  await look(page, ALL_WIDTHS)
  expect(server.bodies('passes')).toHaveLength(1)
})

for (const width of [360, 1440]) {
  test(`앞 건이 끝난 것을 늦게 알아도 다른 이름의 확인창과 적던 이름은 그대로다(${width}px)`, async ({ page, server }) => {
    server.always('class-types', disconnect)
    await openTry(page, server, width)
    await askType(page, '요가')
    await runUnanswered(page, server, () => run(page, '만들기').click())
    await run(page, '돌아가기').click()
    await askType(page, '새벽 요가')
    await comeBackOnline(page, server)
    // 창이 떠 있어도 그 위에 보이고 읽힌다.
    const told = page.getByRole('status')
    await expect(told).toHaveText(`${LATE}요가 · 수업 종류를 만들었어요`)
    const onTop = await told.evaluate((element) => {
      const text = element.firstElementChild!
      const { x, y, width, height } = text.getBoundingClientRect()
      // 알림은 누르기를 통과시키므로 잠깐 받게 해 맨 위에 있는지 본다.
      ;(element as HTMLElement).style.pointerEvents = 'auto'
      const top = document.elementFromPoint(x + width / 2, y + height / 2)
      ;(element as HTMLElement).style.pointerEvents = ''
      return text.contains(top)
    })
    expect(onTop).toBe(true)
    await expect(dialog(page, '이 이름으로 수업 종류를 만들까요?')).toContainText('새벽 요가')
    server.always('class-types', TYPE_MADE)
    await run(page, '만들기').click()
    await expect(told).toHaveText('수업 종류를 만들었어요')
    await expect(page.getByLabel('종류 이름')).toHaveValue('')
    expect(server.bodies('class-types').map((body) => (body as { name: string }).name)).toEqual(['요가', '새벽 요가'])
  })
}

test('다른 이름을 이미 보낸 뒤에도 앞 건이 끝난 것을 알린다', async ({ page, server }) => {
  server.next('class-types', disconnect)
  server.always('class-types', TYPE_MADE)
  await openTry(page, server)
  await askType(page, '요가')
  await runUnanswered(page, server, () => run(page, '만들기').click())
  await run(page, '돌아가기').click()
  await askType(page, '새벽 요가')
  await run(page, '만들기').click()
  await expect(page.getByRole('status')).toHaveText('수업 종류를 만들었어요')
  await comeBackOnline(page, server)
  await expect(page.getByRole('status')).toHaveText(`${LATE}요가 · 수업 종류를 만들었어요`)
})

test('늦게 안 완료가 여럿이면 창이 열려 있어도 하나씩 차례로 4초씩 알린다', async ({ page, server }) => {
  server.always('class-types', disconnect)
  server.always('commandResult', disconnect)
  await openTry(page, server)
  await holdClock(page)
  for (const [index, name] of ['요가', '필라테스', '발레'].entries()) {
    await askType(page, name)
    // 시계를 붙들면 창이 화면에 나온 때도 오지 않는다.
    await page.clock.runFor(100)
    await run(page, '만들기').click()
    await passUntil(page, () => server.bodies('commandResult'), 6 * (index + 1))
    await expect(run(page, '돌아가기')).toBeVisible()
    await run(page, '돌아가기').click()
    await page.clock.runFor(500)
  }
  await askType(page, '새벽 요가')
  server.always('commandResult', DONE)
  await page.evaluate(() => dispatchEvent(new Event('online')))
  const told = page.getByRole('status')
  await expect(told).toContainText(LATE)
  await expect.poll(() => server.bodies('commandResult')).toHaveLength(21)
  // 물은 답이 온 차례는 정해져 있지 않다.
  const seen: string[] = []
  for (let count = 0; count < 3; count += 1) {
    seen.push((await told.textContent())!)
    await page.clock.runFor(3_800)
    await expect(told).toHaveText(seen[count]!)
    await page.clock.runFor(200)
  }
  await expect(told).toHaveText('')
  expect(seen.sort()).toEqual(['발레', '요가', '필라테스'].map((name) => `${LATE}${name} · 수업 종류를 만들었어요`))
  await expect(dialog(page, '이 이름으로 수업 종류를 만들까요?')).toContainText('새벽 요가')
  await page.clock.resume()
})

// 확인창이 있으면 창이 풀어 주므로, 확인창 없이 저장하고 옮기는 화면으로 본다.
test('저장하고 떠난 화면에 돌아오면 같은 대상의 저장이 처리 중으로 막혀 있지 않다', async ({ page, server }) => {
  server.always('k8', CLASS_SAVED)
  await openTry(page, server)
  const save = button(page, '저장하고 옮기기')
  for (const [index, name] of ['박샘플', '최샘플'].entries()) {
    await page.getByLabel('옮길 강사').fill(name)
    await save.click()
    await expect(members(page)).toBeVisible()
    expect(server.bodies('k8')).toHaveLength(index + 1)
    await move(page, TRY)
    await expect(save).toBeVisible()
    await expect(save).not.toHaveAttribute('aria-busy')
  }
})

test('확인창 없는 저장: 결과를 모르는 사이 고쳤으면 고친 값을 저장된 것으로 보지 않는다', async ({ page, server }) => {
  server.always('k9', disconnect)
  await openTry(page, server)
  const coach = page.getByLabel('강사 이름')
  await coach.fill('박샘플')
  await runUnanswered(page, server, () => button(page, '저장').click())
  await expect(button(page, '저장')).toHaveAttribute('aria-disabled', 'true')
  await coach.fill('최샘플')
  await comeBackOnline(page, server)
  await expect(page.getByRole('status')).toHaveText(`${LATE}k9 · 수업을 수정했어요`)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(button(page, '저장')).not.toHaveAttribute('aria-disabled')
  await expect(coach).toHaveValue('최샘플')
  // 고친 값은 아직 저장하지 않았으므로 나갈 때 묻는다.
  await move(page, '/centers/c1/members')
  await dialog(page, '입력한 내용이 사라져요').getByRole('button', { name: '나가기' }).click()
  await expect(members(page)).toBeVisible()
})

test('확인창 없는 저장: 고치지 않았으면 늦게 알아도 평소의 완료다', async ({ page, server }) => {
  server.always('k9', disconnect)
  await openTry(page, server)
  await page.getByLabel('강사 이름').fill('박샘플')
  await runUnanswered(page, server, () => button(page, '저장').click())
  await comeBackOnline(page, server)
  await expect(page.getByRole('status')).toHaveText('수업을 수정했어요')
  await move(page, '/centers/c1/members')
  await expect(members(page)).toBeVisible()
})

test('처리 중에 떠난 화면은 끝난 뒤 같은 센터의 다른 화면을 끌고 가거나 알리지 않는다', async ({ page, server }) => {
  server.always('k8', CLASS_SAVED)
  await openTry(page, server)
  await page.getByLabel('옮길 강사').fill('박샘플')
  const held = server.hold('k8')
  await button(page, '저장하고 옮기기').click()
  await held.arrived
  await move(page, '/centers/c1/dashboard')
  await dialog(page, '처리 중인 일이 있어요').getByRole('button', { name: '나가기' }).click()
  await expect(page).toHaveURL('/centers/c1/dashboard')
  const answered = page.waitForResponse('**/classes/k8')
  held.release()
  await (await answered).finished()
  // 막힘이 풀렸으면 답을 받은 것이다.
  await move(page, TRY)
  await expect(button(page, '저장하고 옮기기')).not.toHaveAttribute('aria-disabled')
  await expect(page).toHaveURL(TRY)
  await expect(page.getByText('수업을 수정했어요')).toHaveCount(0)
})

test('AW-04 logout: 떠난 화면의 처리가 남은 채 다른 내용을 적고 있으면 그 내용이 사라진다고 알린다', async ({ page, server }) => {
  server.always('k8', CLASS_SAVED)
  await openTry(page, server)
  await page.getByLabel('옮길 강사').fill('박샘플')
  const held = server.hold('k8')
  await button(page, '저장하고 옮기기').click()
  await held.arrived
  await move(page, '/centers/c1/members')
  await dialog(page, '처리 중인 일이 있어요').getByRole('button', { name: '나가기' }).click()
  await move(page, TRY)
  await page.getByLabel('수강권 이름').fill('그룹 20회권')
  await logOut(page)
  await expect(dialog(page, '로그아웃할까요?')).toHaveText(
    '로그아웃할까요?처리 중인 일이 있어요.로그아웃하면 결과를 이 화면에서 바로 확인할 수 없어요.다시 로그인하면 확인할 수 있는 결과를 자동으로 확인해요.따로 입력하던 내용은 사라져요.닫기로그아웃',
  )
  await look(page, ALL_WIDTHS)
  held.release()
})

test('AW-04 logout: 보내고 있는 내용은 사라진다고 말하지 않는다', async ({ page, server }) => {
  server.always('k8', CLASS_SAVED)
  await openTry(page, server)
  await page.getByLabel('옮길 강사').fill('박샘플')
  const held = server.hold('k8')
  await button(page, '저장하고 옮기기').click()
  await held.arrived
  await logOut(page)
  await expect(dialog(page, '로그아웃할까요?')).toContainText('처리 중인 일이 있어요.')
  await expect(page.getByText('따로 입력하던 내용은 사라져요.')).toHaveCount(0)
  held.release()
  await expect(members(page)).toBeVisible()
})

test('401이면 갱신한 뒤 같은 R로 한 번 다시 보낸다', async ({ page, server }) => {
  server.always('passes', PASS_MADE)
  await openTry(page, server)
  await askIssue(page)
  server.expireTokens()
  await run(page).click()
  await expect(members(page)).toBeVisible()
  expect(server.calls()).toEqual(['passes', 'refresh', 'passes'])
  expect(ids(server, 'passes').size).toBe(1)
})

test('AW-24 types-unknown: 다듬은 이름이 같은 만들기만 막고, 이름을 바꾸거나 다른 센터면 만든다', async ({ page, server }) => {
  const [A, B] = [staffCenter('c1'), staffCenter('c2')]
  await openAsAppAdminInCenter(page, server, { path: TRY })
  server.always('class-types', disconnect)
  server.always('commandResult', UNKNOWN)
  const make = button(page, '만들기')
  const name = page.getByLabel('종류 이름')
  await askType(page, ' 요가 ')
  await expect(dialog(page, '이 이름으로 수업 종류를 만들까요?')).toHaveText(
    '이 이름으로 수업 종류를 만들까요?같은 이름의 종류가 있어요.종류 이름요가만든 뒤에는 이름을 바꾸거나 지울 수 없어요.취소만들기',
  )
  await expect(run(page, '만들기')).toHaveAccessibleDescription('같은 이름의 종류가 있어요.')
  await run(page, '만들기').click()
  await expect(page.getByRole('alert')).toHaveText(
    '만들어졌는지 확인하지 못했어요.같은 이름으로 다시 만들지 마세요. 목록을 다시 읽어 같은 이름의 종류가 늘었는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.',
  )
  // 닫히는 동안에도 실행 버튼이 스치지 않는다.
  const flashed = await watchFor(page, '취소만들기')
  await run(page, '돌아가기').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await flashed()).toBe(0)
  await expect(make).toHaveAttribute('aria-disabled', 'true')
  await name.fill('요가  ')
  await expect(make).toHaveAttribute('aria-disabled', 'true')
  await name.fill('기구 필라테스')
  await expect(make).not.toHaveAttribute('aria-disabled')
  server.always('class-types', TYPE_MADE)
  await askType(page, '기구 필라테스')
  await run(page, '만들기').click()
  await expect(toast(page, '수업 종류를 만들었어요')).toBeVisible()

  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await move(page, '/centers/c2/try')
  await askType(page, '요가')
  await run(page, '만들기').click()
  await expect(toast(page, '수업 종류를 만들었어요')).toBeVisible()
  expect(server.bodies('class-types').map((body) => (body as { name: string }).name)).toEqual(['요가', '기구 필라테스', '요가'])
})

test('센터 전환: 옮긴 뒤에도 X8은 원래 센터로 묻고, 결과를 새 센터 화면에 보이지 않는다', async ({ page, server }) => {
  const [A, B] = [staffCenter('c1'), staffCenter('c2')]
  await openAsAppAdminInCenter(page, server, { path: TRY })
  server.always('k9', disconnect)
  server.always('commandResult', DONE)
  const held = server.hold('k9')
  await page.getByLabel('강사 이름').fill('박샘플')
  await button(page, '저장').click()
  await held.arrived
  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  const asked = dialog(page, '처리 중인 일이 있어요')
  await expect(asked).toBeVisible()
  // 묻는 동안에는 아직 센터를 바꾸지 않았다.
  await expect(page).toHaveURL(TRY)
  expect(await page.evaluate(() => sessionStorage.getItem('gym-admin-center'))).toBe('c1')
  await asked.getByRole('button', { name: '나가기' }).click()
  await expect(page).toHaveURL('/centers/c2/classes')

  held.release()
  await expect.poll(() => server.bodies('commandResult')).toMatchObject([{ operation: 'update_class', centerId: 'c1' }])
  await move(page, '/centers/c2/try')
  await expect(tryTitle(page)).toBeVisible()
  await expect(page.getByText('수업을 수정했어요')).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(server.bodies('k9')).toHaveLength(1)
})

test('센터 전환: 떠 있던 늦은 알림과 기다리던 알림이 새 센터에 나오지 않는다', async ({ page, server }) => {
  const [A, B] = [staffCenter('c1'), staffCenter('c2')]
  server.always('class-types', disconnect)
  server.always('commandResult', disconnect)
  await openAsAppAdminInCenter(page, server, { path: TRY })
  await holdClock(page)
  for (const [index, name] of ['요가', '필라테스'].entries()) {
    await askType(page, name)
    // 시계를 붙들면 창이 화면에 나온 때도 오지 않는다.
    await page.clock.runFor(100)
    await run(page, '만들기').click()
    await passUntil(page, () => server.bodies('commandResult'), 6 * (index + 1))
    await run(page, '돌아가기').click()
    await page.clock.runFor(500)
  }
  await page.getByLabel('종류 이름').fill('')
  server.always('commandResult', DONE)
  await page.evaluate(() => dispatchEvent(new Event('online')))
  const told = page.getByRole('status')
  await expect(told.filter({ hasText: LATE })).toBeVisible()
  await expect.poll(() => server.bodies('commandResult')).toHaveLength(14)
  // 전환하는 창이 열리려면 시계가 가야 한다.
  await page.clock.resume()

  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await expect(page).toHaveURL('/centers/c2/classes')
  // 저절로 사라지는 4초를 기다리지 않는다.
  await expect(told.filter({ hasText: LATE })).toHaveCount(0, { timeout: 500 })
  // 앞의 것이 물러날 때가 지나도 다음 것이 나오지 않는다.
  const flashed = await watchFor(page, LATE)
  await page.waitForTimeout(4_200)
  expect(await flashed()).toBe(0)
})

test('센터 전환: 방금 저장한 결과 알림도 새 센터에 남지 않는다', async ({ page, server }) => {
  server.always('k9', CLASS_SAVED)
  await openAsAppAdminInCenter(page, server, { path: TRY })
  await page.getByLabel('강사 이름').fill('박샘플')
  await button(page, '저장').click()
  await expect(toast(page, '수업을 수정했어요')).toBeVisible()
  await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: staffCenter('c2').name }).click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(toast(page, '수업을 수정했어요')).toHaveCount(0, { timeout: 500 })
})

test('센터 목록에서 뜬 알림은 센터에 들어가도 남는다', async ({ page, server }) => {
  const A = staffCenter('c1')
  server.useCenters([A])
  await openAsAppAdmin(page, server)
  await page.evaluate(async (path) => {
    const { showToast } = (await import(path)) as typeof import('../src/ui/show-toast')
    showToast('센터를 만들었어요')
  }, '/src/ui/show-toast.ts')
  await enterFromList(page, A)
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(toast(page, '센터를 만들었어요')).toBeVisible()
})

test('AW-04 logout: 처리 중에 로그아웃하면 먼저 묻고, 같은 계정으로 다시 로그인하면 남은 건을 X8로 한 번 확인한다', async ({
  page,
  server,
}) => {
  server.always('commandResult', UNKNOWN)
  await openTry(page, server)
  await fillIssue(page)
  await button(page, 'p1 회수').click()
  const held = server.hold('revoke')
  await run(page, '회수').click()
  await held.arrived
  // 확인창이 떠 있어 메뉴를 누를 수 없으므로, 뒤로 가기로 나온 뒤 로그아웃한다.
  await move(page, '/centers/c1/members')
  const leaving = dialog(page, '처리 중인 일이 있어요')
  await expect(leaving).toHaveText(
    '처리 중인 일이 있어요지금 나가도 처리는 계속돼요. 결과는 이 화면에서 바로 확인할 수 없어요.따로 입력하던 내용은 사라져요.기다리기나가기',
  )
  await look(page)
  await leaving.getByRole('button', { name: '나가기' }).click()
  await expect(members(page)).toBeFocused()

  await logOut(page)
  const asked = dialog(page, '로그아웃할까요?')
  await expect(asked).toHaveText(
    '로그아웃할까요?처리 중인 일이 있어요.로그아웃하면 결과를 이 화면에서 바로 확인할 수 없어요.다시 로그인하면 확인할 수 있는 결과를 자동으로 확인해요.닫기로그아웃',
  )
  await look(page, ALL_WIDTHS)
  await button(page, '닫기').click()
  await expect(asked).toHaveCount(0)
  await expect(accountButton(page)).toBeFocused()
  expect(server.calls()).not.toContain('logout')

  await logOut(page)
  await asked.getByRole('button', { name: '로그아웃' }).click()
  await expect(page).toHaveURL('/login')
  expect(server.calls()).not.toContain('commandResult')

  // 서버는 처리했지만 응답은 로그아웃한 뒤에 온다. 다시 로그인한 뒤에 물어 확인한다.
  server.next('revoke', PASS_MADE)
  const late = page.waitForResponse('**/passes/p1/revoke')
  held.release()
  await (await late).finished()
  server.always('commandResult', DONE)
  await signInAgain(page)
  await expect.poll(() => server.bodies('commandResult')).toMatchObject([{ operation: 'revoke_pass', input: { passId: 'p1' } }])
  await expect(button(page, 'p1 회수')).not.toHaveAttribute('aria-disabled')
  expect(server.bodies('revoke')).toHaveLength(1)
})

test('다시 로그인: 같은 계정이면 X8로 확인해 그 대상을 계속 막고, 다른 계정이면 버린다', async ({ page, server }) => {
  server.always('passes', disconnect)
  server.always('commandResult', UNKNOWN)
  await openTry(page, server)
  await askIssue(page)
  await run(page).click()
  await run(page, '돌아가기').click()

  await logOut(page)
  await dialog(page, '입력한 내용이 사라져요').getByRole('button', { name: '나가기' }).click()
  await expect(page).toHaveURL('/login')
  server.forget()
  await signInAgain(page)
  await expect.poll(() => server.bodies('commandResult')).toMatchObject([{ operation: 'issue_pass', centerId: 'c1' }])
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')

  await logOut(page)
  await expect(page).toHaveURL('/login')
  server.forget()
  server.use({ ...HEAD, accountId: 'account-other' })
  await signInAgain(page)
  await expect(submit(page)).not.toHaveAttribute('aria-disabled')
  expect(server.bodies('commandResult')).toEqual([])
})

test('다시 로그인: 같은 계정이 막힌 버튼을 보고 있을 때 끝난 것을 알면 알리고 푼다', async ({ page, server }) => {
  server.always('passes', disconnect)
  server.always('commandResult', UNKNOWN)
  await openTry(page, server)
  await askIssue(page)
  await run(page).click()
  await run(page, '돌아가기').click()
  await logOut(page)
  await dialog(page, '입력한 내용이 사라져요').getByRole('button', { name: '나가기' }).click()
  await expect(page).toHaveURL('/login')
  server.always('commandResult', DONE)
  const held = server.hold('commandResult')
  await signInAgain(page)
  await held.arrived
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  held.release()
  await expect(page.getByRole('status')).toHaveText(`${LATE}그룹 20회권 · 수강권을 등록했어요. 회원에게 알림이 가요.`)
  await expect(submit(page)).not.toHaveAttribute('aria-disabled')
})

test('확인창의 모양: 360px에서 화면 전체이고, small과 나가기 확인은 가운데 작은 창이다', async ({ page, server }) => {
  await openTry(page, server, 360)
  await askIssue(page)
  expect(await dialog(page, ASK).boundingBox()).toEqual({ x: 0, y: 0, width: 360, height: 760 })
  await expect(button(page, '닫기')).toHaveCount(1)
  // 실행은 아래에 고정된 큰 버튼 하나다. 시안의 좌표와 같다.
  expect(await run(page).boundingBox()).toEqual({ x: 16, y: 692, width: 328, height: 52 })
  await page.setViewportSize({ width: 599, height: 760 })
  expect((await dialog(page, ASK).boundingBox())!.width).toBe(599)
  for (const width of [600, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect((await dialog(page, ASK).boundingBox())!.width, `${width}px`).toBe(520)
  }
  await page.setViewportSize({ width: 360, height: 760 })
  await page.keyboard.press('Escape')
  await expect(submit(page)).toBeFocused()

  const centered = async (name: string) => {
    const box = (await dialog(page, name).boundingBox())!
    expect([box.x, box.width]).toEqual([16, 328])
    expect(Math.abs(box.y * 2 + box.height - 760)).toBeLessThanOrEqual(1)
  }
  await askType(page, '기구 필라테스')
  await centered('이 이름으로 수업 종류를 만들까요?')
  await look(page, ALL_WIDTHS)
  await page.setViewportSize({ width: 360, height: 760 })
  await run(page, '취소').click()
  await expect(page.getByLabel('종류 이름')).toHaveValue('기구 필라테스')
  await expect(button(page, '만들기')).toBeFocused()

  await page.getByRole('link', { name: '회원', exact: true }).click()
  await centered('입력한 내용이 사라져요')
  await look(page, ALL_WIDTHS)
})

test('확인창: 처리 중에는 Esc, 닫기, 바깥 누르기로 닫히지 않는다', async ({ page, server }) => {
  server.always('passes', PASS_MADE)
  await openTry(page, server)
  await askIssue(page)
  // 처리 전에도 바깥을 눌러 닫히지 않는다.
  await page.mouse.click(5, 400)
  await expect(dialog(page, ASK)).toBeVisible()
  const held = server.hold('passes')
  await run(page).click()
  await held.arrived
  for (let count = 0; count < 3; count += 1) await page.keyboard.press('Escape')
  await button(page, '닫기').click({ force: true })
  await page.mouse.click(5, 400)
  await expect(dialog(page, ASK)).toBeVisible()
  await page.setViewportSize({ width: 360, height: 760 })
  await button(page, '닫기').click({ force: true })
  await expect(dialog(page, ASK)).toBeVisible()
  await look(page, ALL_WIDTHS)
  held.release()
  await expect(members(page)).toBeVisible()
})

test('사유: 앱 관리자에게만 받고, 비면 보내지 않고 칸으로 가며, 다듬어 보낸다', async ({ page, server }) => {
  server.always('revoke', PASS_MADE)
  await openAsAppAdminInCenter(page, server, { path: TRY })
  await button(page, 'p2 회수').click()
  const reason = page.getByLabel('사유')
  await expect(reason).toHaveAccessibleDescription(
    '이 센터의 최고 관리자와 앱 관리자가 볼 수 있어요. 개인정보와 비밀번호는 적지 마세요.',
  )
  await reason.fill('  \n ')
  await run(page, '회수').click()
  await expect(page.getByRole('alert')).toHaveText('사유를 적어 주세요.')
  await expect(reason).toBeFocused()
  // 비었다는 말에 가려 도움말이 빠지지 않는다.
  await expect(reason).toHaveAccessibleDescription(
    '사유를 적어 주세요. 이 센터의 최고 관리자와 앱 관리자가 볼 수 있어요. 개인정보와 비밀번호는 적지 마세요.',
  )
  await look(page, ALL_WIDTHS)
  expect(server.bodies('revoke')).toEqual([])
  await reason.fill('  잘못 등록함 ')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await run(page, '회수').click()
  await expect(toast(page, '수강권을 회수했어요')).toBeVisible()
  expect(server.bodies('revoke')).toEqual([{ reason: '잘못 등록함', requestId: expect.any(String) }])

  // 닫았다 다시 열면 앞서 적던 사유가 없다.
  await button(page, 'p1 회수').click()
  await reason.fill('적다 만 사유')
  await button(page, '닫기').click()
  await button(page, 'p1 회수').click()
  await expect(reason).toHaveValue('')
})

test('일시 장애 뒤 사유를 고쳐 다시 보내면 새 R이고, 고치지 않으면 같은 R이다', async ({ page, server }) => {
  server.always('revoke', unavailable)
  await openAsAppAdminInCenter(page, server, { path: TRY })
  await button(page, 'p1 회수').click()
  await page.getByLabel('사유').fill('잘못 등록함')
  await holdClock(page)
  const press = async (name: string, sent: number) => {
    await run(page, name).click()
    await passUntil(page, () => server.bodies('revoke'), sent)
    await expect(run(page, '다시 시도')).toBeVisible()
  }
  await press('회수', 3)
  await press('다시 시도', 6)
  expect(ids(server, 'revoke').size).toBe(1)
  await page.getByLabel('사유').fill('회원 요청')
  await press('다시 시도', 9)
  expect(ids(server, 'revoke').size).toBe(2)
  await page.clock.resume()
})

test('AW-23 edit-error: 확인창 없는 저장은 위쪽 안내로 알리고 입력을 남긴다. 처리 중에는 같은 화면의 변경을 막는다', async ({
  page,
  server,
}) => {
  await openTry(page, server)
  const coach = page.getByLabel('강사 이름')
  await coach.fill('박샘플')
  await holdClock(page)
  server.always('k9', unavailable)
  await button(page, '저장').click()
  await expect(button(page, '저장하는 중')).toHaveAttribute('aria-busy', 'true')
  await expect(coach).toHaveAttribute('readonly')
  await button(page, '폐강').click({ force: true })
  await passUntil(page, () => server.bodies('k9'), 3)
  await expect(page.getByRole('alert')).toHaveText('잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  await expect(coach).toHaveValue('박샘플')
  await page.clock.resume()

  server.always('k9', CLASS_SAVED)
  await button(page, '저장').click()
  await expect(toast(page, '수업을 수정했어요')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(ids(server, 'k9').size).toBe(1)
  expect(server.calls()).toEqual(Array(4).fill('k9'))
  await expect(issueForm(page)).toBeVisible()
})

const changed = reject(409, 'STATE_CHANGED')
const suspendedCenters = succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended', statusVersion: 2 }])
const BAR = '센터 정지 중에는 조회만 할 수 있어요'

test('AW-23 edit-now-suspended: 409 뒤 정지부터 확인해, 정지됐으면 입력을 남기고 알리며 다시 보내지 않는다', async ({ page, server }) => {
  server.always('k9', changed)
  await openTry(page, server)
  const coach = page.getByLabel('강사 이름')
  await page.getByLabel('수강권 이름').fill('그룹 20회권')
  await coach.fill('박샘플')
  const held = server.hold('centers')
  server.always('centers', suspendedCenters)
  await button(page, '저장').click()
  await held.arrived
  await expect(page.getByRole('alert')).toHaveText('센터 상태를 확인하고 있어요저장하지 않았어요.')
  await expect(button(page, '저장')).toHaveAttribute('aria-disabled', 'true')
  held.release()
  await expect(page.getByRole('alert')).toHaveText(
    '그사이 센터가 정지됐어요저장하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 저장해 주세요.',
  )
  // 상단 안내와 다른 변경 버튼도 함께 바뀐다. 적던 것은 다른 폼의 것까지 그대로다.
  await expect(page.getByText(BAR)).toBeVisible()
  await expect(button(page, '폐강')).toHaveAttribute('aria-disabled', 'true')
  await expect(coach).toHaveValue('박샘플')
  await expect(page.getByLabel('수강권 이름')).toHaveValue('그룹 20회권')
  await look(page, ALL_WIDTHS)
  expect(server.calls()).toEqual(['k9', 'centers'])
})

test('409 뒤 확인하지 못하면 정지라고도 아니라고도 하지 않고 다시 확인하게 하며, 정지가 아니면 그 화면의 까닭을 보인다', async ({
  page,
  server,
}) => {
  server.always('k9', changed)
  await openTry(page, server)
  await page.getByLabel('강사 이름').fill('박샘플')
  server.next('centers', unavailable)
  await button(page, '저장').click()
  await expect(page.getByRole('alert')).toHaveText(
    '센터 상태를 확인하지 못했어요저장하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인',
  )
  await expect(button(page, '저장')).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, '폐강')).toHaveAttribute('aria-disabled', 'true')
  await button(page, '다시 확인').click()
  await expect(page.getByRole('alert')).toHaveText('그사이 수업이 바뀌었어요저장하지 않았어요. 바뀐 내용을 확인해 주세요.')
  await expect(button(page, '저장')).not.toHaveAttribute('aria-disabled')
  await expect(page.getByLabel('강사 이름')).toHaveValue('박샘플')
  expect(server.calls()).toEqual(['k9', 'centers', 'centers'])

  // 다시 거절되면 새로 묻는다. 그동안 앞의 답을 보이지 않는다.
  await page.getByLabel('강사 이름').fill('최샘플')
  const held = server.hold('centers')
  const stale = await watchFor(page, '그사이 수업이 바뀌었어요')
  await button(page, '저장').click()
  await held.arrived
  await expect(page.getByRole('alert')).toHaveText('센터 상태를 확인하고 있어요저장하지 않았어요.')
  await expect(button(page, '저장')).toHaveAttribute('aria-disabled', 'true')
  expect(await stale()).toBe(0)
  held.release()
  await expect(page.getByRole('alert')).toContainText('그사이 수업이 바뀌었어요')
})

test('확인창에서도 409 뒤 정지를 확인한다. 창과 적던 폼이 그대로이고 돌아가면 이어서 고칠 수 있다', async ({ page, server }) => {
  server.always('passes', changed)
  await openTry(page, server)
  await askIssue(page)
  server.always('centers', suspendedCenters)
  await run(page).click()
  await expect(dialog(page, ASK).getByRole('alert')).toContainText('그사이 센터가 정지됐어요등록하지 않았어요.')
  await run(page, '돌아가기').click()
  await expect(page.getByText(BAR)).toBeVisible()
  await expect(page.getByLabel('수강권 이름')).toHaveValue('그룹 20회권')
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  expect(server.calls()).toEqual(['passes', 'centers'])
})

const UNSURE = '센터 상태를 확인하지 못했어요등록하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인'

test('확인창에서 정지를 확인하지 못하면 창 안에서 다시 확인한다', async ({ page, server }) => {
  server.always('passes', changed)
  await openTry(page, server)
  await askIssue(page)
  server.next('centers', unavailable)
  await run(page).click()
  const alert = dialog(page, ASK).getByRole('alert')
  await expect(alert).toHaveText(UNSURE)
  await expect(run(page, '등록')).toHaveCount(0)
  await look(page, ALL_WIDTHS)

  const held = server.hold('centers')
  await run(page, '다시 확인').press('Enter')
  await held.arrived
  await expect(alert).toHaveText('센터 상태를 확인하고 있어요등록하지 않았어요.다시 확인')
  await expect(run(page, '다시 확인')).toHaveAttribute('aria-busy', 'true')
  await expect(run(page, '다시 확인')).toBeFocused()
  held.release()
  await expect(alert).toHaveText('그사이 회원 상태가 바뀌었어요등록하지 않았어요. 회원 상세를 확인해 주세요.')
  await expect(alert).toBeFocused()

  // 닫히는 동안 다른 안내가 스치지 않고, 까닭을 보았으므로 돌아간 화면에는 남지 않는다.
  const flashed = await watchFor(page, '잠시 문제가 생겼어요')
  await run(page, '돌아가기').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await flashed()).toBe(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(submit(page)).not.toHaveAttribute('aria-disabled')
  expect(server.calls()).toEqual(['passes', 'centers', 'centers'])
})

test('정지를 확인하지 못한 채 창을 닫으면 등록이 다시 열리지 않고, 화면에서 다시 확인한다', async ({ page, server }) => {
  server.always('passes', changed)
  await openTry(page, server)
  await askIssue(page)
  const held = server.hold('centers')
  server.next('centers', unavailable)
  await run(page).click()
  await held.arrived
  // 확인하는 중에 닫아도 막혀 있다.
  await run(page, '돌아가기').click()
  await expect(page.getByRole('alert')).toHaveText('센터 상태를 확인하고 있어요등록하지 않았어요.')
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  held.release()
  await expect(page.getByRole('alert')).toHaveText(UNSURE)
  await submit(page).click({ force: true })
  await page.getByLabel('수강권 이름').press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(submit(page)).toHaveAccessibleDescription(/센터 상태를 확인하지 못했어요/)
  await look(page, ALL_WIDTHS)

  await button(page, '다시 확인').click()
  await expect(page.getByRole('alert')).toHaveText('그사이 회원 상태가 바뀌었어요등록하지 않았어요. 회원 상세를 확인해 주세요.')
  await expect(submit(page)).not.toHaveAttribute('aria-disabled')
  // 다시 등록하려고 열면 앞의 안내는 없다.
  await submit(page).click()
  await expect(run(page)).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(server.bodies('passes')).toHaveLength(1)
})

test('앱 관리자: 409 뒤 그 센터를 읽어 정지 표시만 맞추고, 정지를 까닭으로 말하지 않는다', async ({ page, server }) => {
  server.always('k9', changed)
  server.always(
    'c1',
    succeed<PlatformCenterSuccess>({
      ...staffCenter('c1', { centerStatus: 'suspended' }),
      phone: '',
      openingHours: '',
      description: '',
    }),
  )
  await openAsAppAdminInCenter(page, server, { path: TRY })
  await page.getByLabel('강사 이름').fill('박샘플')
  await button(page, '저장').click()
  await expect(page.getByRole('alert')).toHaveText('그사이 수업이 바뀌었어요저장하지 않았어요. 바뀐 내용을 확인해 주세요.')
  await expect(page.getByRole('banner').getByText('정지', { exact: true })).toBeVisible()
  await expect(page.getByLabel('강사 이름')).toHaveValue('박샘플')
  await expect(button(page, '저장')).not.toHaveAttribute('aria-disabled')
  expect(server.bodies('k9')).toHaveLength(1)
})

test('409 뒤 소속이 사라졌으면 갈래부터 다시 한다', async ({ page, server }) => {
  server.always('k9', changed)
  await openTry(page, server)
  await page.getByLabel('강사 이름').fill('박샘플')
  server.always('centers', succeed<AdminCentersSuccess>([]))
  await button(page, '저장').click()
  await expect(page).toHaveURL('/no-center')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
