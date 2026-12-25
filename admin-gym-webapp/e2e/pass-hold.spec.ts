import type { Page } from '@playwright/test'
import { COACH, center, disconnect, HEAD, reject } from './fake/auth'
import { held, serveClasses } from './fake/classes'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { leaveTo } from './fake/frame'
import { button } from './fake/login'
import { monthPass, pass, personOf, TODAY } from './fake/members'
import { holdParts, parts, passPath, serveRevoke } from './fake/pass-detail'
import { drawn, handStops } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// AW-31 회원 대신 홀딩 신청(5-2). m6의 p1은 2027-04-03에 끝나고 14일, 2회 남았다. 오늘은 2027-01-12다.
test.use({ workScreens: true })

const DETAIL = passPath('m6', 'p1')
const MEMBER = '/centers/c1/members/m6'
const NAME = '알렉산드라 마리아 가상로바'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const [FROM, TO] = ['2027-02-01', '2027-02-07']
const LEAVING = '입력한 내용이 사라져요'
const LOST_TITLE = '신청됐는지 확인하지 못했어요. 다시 신청하지 마세요.'
const SAME_PERIOD = '같은 기간의 홀딩이 보여도 이 신청의 결과가 아닐 수 있어요.'
const SEE_HISTORY = '처리 이력에서 누가 신청했는지 확인해 주세요.'
const PERIOD = '신청한 기간은 2027-02-01 ~ 2027-02-07 (7일)이에요.'
const LIVE = '예정이거나 진행 중인 홀딩이 있어 새로 신청할 수 없어요.'

const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 900 })
/** 입력을 열고 기간을 적는다. */
async function fill(page: Page, from = FROM, to = TO) {
  const hold = holdParts(page)
  await hold.opener.click()
  await hold.from.fill(from)
  await hold.to.fill(to)
}
/** 기간을 적고 확인창까지 연다. */
async function ask(page: Page, from = FROM, to = TO) {
  const { submit, dialog } = holdParts(page)
  await fill(page, from, to)
  // 여는 버튼을 이어 누른 것으로 보는 때를 넘긴다.
  await handStops(page)
  await submit.click()
  await drawn(dialog)
}

test.describe('입력', () => {
  test('AW-31 hold: 버튼을 누르면 내역 옆에 기간 입력이 열리고, 고른 기간이 쓰는 날수와 늘어날 종료일을 보인다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { opener, form, from, to, sum } = holdParts(page)
    await opener.click()
    await expect(from).toBeFocused()
    await expect(opener).toHaveCount(0)
    await expect(sum).toHaveText('신청한 일수만큼 수강권 종료일이 늘어나요.')
    await look(page, ALL_WIDTHS)
    await from.fill(FROM)
    await to.fill(FROM)
    await expect(sum).toHaveText('1일을 써요. 수강권 종료일이 2027-04-04까지 늘어나요.')
    await to.fill(TO)
    await expect(sum).toHaveText('7일을 써요. 수강권 종료일이 2027-04-10까지 늘어나요.')
    await look(page, ALL_WIDTHS)
    // PC는 내역 옆, 휴대폰은 내역 아래다.
    const list = parts(page).holds.getByText('홀딩한 기록이 없어요.')
    await resize(page, 1440)
    expect((await form.boundingBox())!.x).toBeGreaterThan((await list.boundingBox())!.x + 200)
    await resize(page, 360)
    expect((await form.boundingBox())!.y).toBeGreaterThan((await list.boundingBox())!.y)
  })

  test('AW-31 hold-invalid: 남은 일수를 넘거나 비우면 확인창을 열지 않고 고칠 곳을 말한다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { opener, submit, errors, from, to, dialog } = holdParts(page)
    await opener.click()
    await handStops(page)
    await submit.click()
    await expect(errors).toHaveText('고칠 곳이 있어요시작일을 골라 주세요.종료일을 골라 주세요.')
    await expect(errors).toBeFocused()
    await from.fill(FROM)
    await to.fill('2027-02-20')
    await expect(errors).toHaveText('고칠 곳이 있어요홀딩은 14일 남았어요. 기간을 줄여 주세요.')
    await submit.click()
    await look(page, ALL_WIDTHS)
    await from.fill('2027-02-21')
    await expect(errors).toHaveText('고칠 곳이 있어요종료일은 시작일과 같거나 뒤여야 해요.')
    await from.fill('2027-01-11')
    await expect(errors).toContainText('2027-01-12부터 고를 수 있어요.')
    // 연도를 27로만 치면 0027년이 된다. 보내지 않고 그 칸에서 막는다.
    const year = '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.'
    await from.fill('0027-02-01')
    await to.fill('0027-02-07')
    await expect(errors).toHaveText(`고칠 곳이 있어요${year}${year}`)
    await handStops(page)
    await submit.click()
    await expect(errors).toBeFocused()
    await expect(dialog).toHaveCount(0)
    expect(fake.holdsSent).toEqual([])
  })

  test('시작 전인 수강권은 수강권의 첫날부터 고르고, 마지막 날 하루도 신청된다', async ({ page, server }) => {
    const people = [{ ...personOf('m6'), passes: [pass({ startsOn: '2027-02-01' })] }]
    const fake = serveRevoke(server, { people })
    await openAsHead(page, server, { path: DETAIL })
    const { submit, errors, run, toast, dialog } = holdParts(page)
    await fill(page, '2027-01-31', '2027-02-01')
    await handStops(page)
    await submit.click()
    await expect(errors).toHaveText('고칠 곳이 있어요2027-02-01부터 고를 수 있어요.')
    await holdParts(page).from.fill('2027-04-03')
    await holdParts(page).to.fill('2027-04-03')
    await submit.click()
    await expect(dialog.locator('dl')).toContainText('2027-04-03 ~ 2027-04-03 (1일)')
    await expect(dialog.locator('dl')).toContainText('2027-04-03 → 2027-04-04')
    await drawn(dialog)
    await handStops(page)
    await run.click()
    await expect(toast).toBeVisible()
    expect(fake.holdsSent.map(({ body }) => [body.startsOn, body.requestedEnd])).toEqual([['2027-04-03', '2027-04-03']])
  })

  for (const [name, more, why] of [
    ['회수됨', { revokedAt: '2027-01-10T00:00:00Z' }, '회수된 수강권은 홀딩할 수 없어요.'],
    ['기간이 끝남', { endsOn: '2027-01-11' }, '기간이 끝난 수강권은 홀딩할 수 없어요.'],
    ['예정', { holds: [{ holdId: 'h1', startsOn: FROM, requestedEnd: TO, effectiveEnd: TO, status: 'scheduled' }] }, LIVE],
    ['진행 중', { holds: [{ holdId: 'h1', startsOn: TODAY, requestedEnd: TO, effectiveEnd: TO, status: 'ongoing' }] }, LIVE],
    [
      '오늘 끝냄',
      { holds: [{ holdId: 'h1', startsOn: '2027-01-10', requestedEnd: TO, effectiveEnd: TODAY, status: 'ended_early' }] },
      '오늘 끝낸 홀딩이 있어 내일부터 신청할 수 있어요.',
    ],
    ['남은 것이 없음', { holdsLeft: 0 }, '남은 홀딩이 없어요.'],
  ] as const) {
    test(`신청할 수 없는 수강권은 버튼을 막고 까닭을 보인다: ${name}`, async ({ page, server }) => {
      serveRevoke(server, { people: [{ ...personOf('m6'), passes: [pass(more as Parameters<typeof pass>[0])] }] })
      await openAsHead(page, server, { path: DETAIL })
      const { opener, form } = holdParts(page)
      await expect(opener).toHaveAttribute('aria-disabled', 'true')
      await expect(opener).toHaveAccessibleDescription(why)
      await expect(parts(page).holds.getByText(why)).toBeVisible()
      await opener.click({ force: true })
      await expect(form).toHaveCount(0)
      await look(page, name === '예정' ? ALL_WIDTHS : [360, 1440])
    })
  }

  test('적던 것이 있으면 취소, 다른 탭, 왼쪽의 다른 수강권, 회원 상세로 갈 때 먼저 묻는다', async ({ page, server }) => {
    serveRevoke(server)
    server.always('query', unavailable)
    await openAsHead(page, server, { path: DETAIL })
    const { opener, form, from, cancel } = holdParts(page)
    const { tab, rows, title, history } = parts(page)
    const leaving = page.getByRole('dialog', { name: LEAVING })
    // 적은 것이 없으면 묻지 않고, 초점은 다시 나온 여는 버튼으로 간다.
    await opener.click()
    await handStops(page)
    await cancel.click()
    await expect(form).toHaveCount(0)
    await expect(opener).toBeFocused()
    await fill(page)
    for (const go of [() => cancel.click(), () => tab('사용 이력').click(), () => rows.nth(1).click()]) {
      await handStops(page)
      await go()
      await drawn(leaving)
      await button(page, '계속 입력하기').click()
      await expect(leaving).toHaveCount(0)
      await expect(from).toHaveValue(FROM)
    }
    await cancel.click()
    await leaveTo(page, opener, LEAVING)
    await expect(form).toHaveCount(0)
    await expect(opener).toBeFocused()
    // 다시 열면 앞서 적던 것은 없다.
    await opener.click()
    await expect(from).toHaveValue('')
    await from.fill(FROM)
    await tab('사용 이력').click()
    await leaveTo(page, history, LEAVING)
    await tab('홀딩').click()
    await expect(form).toHaveCount(0)
    await fill(page)
    await rows.nth(1).click()
    await leaveTo(page, title.filter({ hasText: '요가 1개월권' }), LEAVING)
    await rows.nth(0).click()
    await expect(title).toHaveText('그룹 10회권')
    await expect(form).toHaveCount(0)
    await fill(page)
    await page.getByRole('link', { name: '회원 상세로' }).click()
    await drawn(leaving)
    await button(page, '나가기').click()
    await expect(page).toHaveURL(MEMBER)
  })

  test('360: 신청을 연 동안에만 신청 버튼이 아래에 붙고, 회수 버튼과 겹치지 않는다', async ({ page, server }) => {
    serveRevoke(server)
    await page.setViewportSize({ width: 360, height: 640 })
    await openAsHead(page, server, { path: DETAIL })
    const { opener, submit, from, to } = holdParts(page)
    await expect(page.locator('[data-form-bar]')).toHaveCount(0)
    await opener.click()
    await expect(from).toBeFocused()
    await expect(submit).toBeInViewport({ ratio: 1 })
    // 붙은 줄이 적는 칸을 가리지 않는다.
    for (const field of [from, to]) {
      await field.focus()
      const box = (await field.boundingBox())!
      const bar = (await page.locator('[data-form-bar]').boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 0.5)
    }
    await parts(page).opener.scrollIntoViewIfNeeded()
    const [revoke, own] = [(await parts(page).opener.boundingBox())!, (await submit.boundingBox())!]
    expect(own.y + own.height < revoke.y || revoke.y + revoke.height < own.y).toBe(true)
  })
})

test.describe('신청', () => {
  test('AW-31 hold-ask: 누구의 어느 수강권이 어떻게 바뀌는지 보이고, 끝나면 새 종료일과 홀딩이 나온다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { dialog, effects, run, toast, form, opener } = holdParts(page)
    const { holds, facts, title } = parts(page)
    await expect(dialog.locator('dl')).toHaveText(
      `회원${NAME}010-0000-0106수강권그룹 10회권홀딩 기간2027-02-01 ~ 2027-02-07 (7일)수강권 종료일2027-04-03 → 2027-04-10신청 뒤 남은 홀딩7일 · 1회`,
    )
    await expect(effects).toHaveText([
      '바로 확정돼요. 홀딩하는 동안 이 수강권으로 예약할 수 없어요.',
      '관리자 웹에서는 취소할 수 없어요. 시작하기 전에는 회원이 앱에서 취소할 수 있어요.',
      '회원에게 수강권 변경 알림이 가요.',
    ])
    await expect(dialog.getByRole('textbox')).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await run.click()
    await expect(toast).toBeVisible()
    await expect(form).toHaveCount(0)
    await expect(title).toBeFocused()
    await expect(holds).toHaveText(`홀딩대신 홀딩 신청${LIVE}남은 일수 7일남은 횟수 1회2027-02-01 ~ 2027-02-07예정`)
    await expect(facts).toContainText('2027-01-04 ~ 2027-04-10')
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    expect(fake.holdsSent).toStrictEqual([{ passId: 'p1', body: { startsOn: FROM, requestedEnd: TO, requestId: expect.any(String) } }])
    expect(fake.sent).toEqual([])
  })

  test('앱 관리자도 사유 없이 신청하고, 정지 센터에서도 된다. 회원이 되돌릴 수 없다고 알린다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsAppAdminInCenter(page, server, { path: DETAIL, suspended: true })
    await ask(page)
    const { effects, run, toast, dialog } = holdParts(page)
    await expect(effects.nth(1)).toHaveText(
      '관리자 웹에서는 취소할 수 없어요. 센터 정지 중에는 회원도 앱에서 취소하거나 끝낼 수 없어요.',
    )
    await expect(dialog.getByRole('textbox')).toHaveCount(0)
    await run.click()
    await expect(toast).toBeVisible()
    expect(Object.keys(fake.holdsSent[0]!.body).sort()).toEqual(['requestId', 'requestedEnd', 'startsOn'])
  })

  for (const width of [360, 1440]) {
    test(`${width}: 실행을 두 번 눌러도 한 번만 가고, 누르는 동안 회수도 신청도 다시 열리지 않는다`, async ({ page, server }) => {
      const fake = serveRevoke(server)
      const slow = held(fake.makeHold)
      fake.answers.hold = slow.answer
      await resize(page, width)
      await openAsHead(page, server, { path: DETAIL })
      await ask(page)
      const { run, toast, dialog } = holdParts(page)
      const { x, y, width: wide, height } = (await run.boundingBox())!
      await handStops(page)
      await page.mouse.dblclick(x + wide / 2, y + height / 2)
      await expect.poll(() => fake.holdsSent.length).toBe(1)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeVisible()
      slow.release()
      await expect(toast).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(fake.holdsSent).toHaveLength(1)
    })
  }

  test('여는 버튼을 이어 누르거나 Enter를 누르고 있어도 고칠 곳을 말하지 않는다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { opener, form, errors, cancel } = holdParts(page)
    await opener.dblclick()
    await expect(form).toBeVisible()
    await expect(errors).toHaveCount(0)
    await handStops(page)
    await cancel.click()
    await expect(opener).toBeFocused()
    for (let count = 0; count < 10; count += 1) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await expect(form).toBeVisible()
    await expect(errors).toHaveCount(0)
  })
})

test.describe('거절', () => {
  test('AW-31 hold-conflict: 예약을 취소하지 않는다고 말하고, 닫으면 적던 기간에서 시작일로 간다. 고쳐서 다시 보내면 새 요청이다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page, '2027-01-13', '2027-01-19')
    const { run, alert, back, from, to, submit, dialog, toast } = holdParts(page)
    await run.click()
    await expect(alert).toHaveText(
      '이 기간에는 홀딩할 수 없어요홀딩 기간에 예약이나 대기가 있거나 다른 홀딩이 있어요. 예약을 자동으로 취소하지 않아요. 먼저 취소하거나 기간을 바꿔 주세요.',
    )
    await expect(run).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await back.click()
    await expect(from).toBeFocused()
    await expect(from).toHaveValue('2027-01-13')
    await expect(to).toHaveValue('2027-01-19')
    await expect.poll(() => fake.reads('m6')).toBe(2)
    await to.fill(TO)
    await from.fill(FROM)
    await submit.click()
    await drawn(dialog)
    await expect(alert).toHaveCount(0)
    await expect(dialog.locator('dl')).toContainText('2027-02-01 ~ 2027-02-07 (7일)')
    await run.click()
    await expect(toast).toBeVisible()
    expect(new Set(fake.holdsSent.map(({ body }) => body.requestId)).size).toBe(2)
  })

  test('고친 뒤 다른 까닭으로 다시 거절되면 그 까닭을 말한다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page, '2027-01-13', '2027-01-19')
    const { run, alert, back, from, to, submit, dialog } = holdParts(page)
    await run.click()
    await expect(alert).toContainText('이 기간에는 홀딩할 수 없어요')
    await back.click()
    await expect(from).toBeFocused()
    await to.fill(TO)
    await from.fill(FROM)
    fake.change('p1', () => ({ holdDaysLeft: 3 }))
    await submit.click()
    await drawn(dialog)
    await run.click()
    await expect(alert).toHaveText(
      '남은 홀딩이 부족해요신청하지 않았어요. 그사이 남은 일수나 횟수가 줄었어요. 돌아가면 수강권을 다시 읽어요.',
    )
    await back.click()
    // 아직 신청할 수 있으면 적던 것을 두고, 새로 읽은 남은 일수로 다시 본다.
    await expect(from).toBeFocused()
    await expect(parts(page).holds).toContainText('남은 일수 3일')
    await submit.click()
    await expect(holdParts(page).errors).toHaveText('고칠 곳이 있어요홀딩은 3일 남았어요. 기간을 줄여 주세요.')
  })

  test('AW-31 hold-limit: 회원이 앱에서 먼저 신청했으면 닫은 뒤 입력이 사라지고 까닭이 보인다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    fake.holdNow('p1', '2027-03-01', '2027-03-10')
    const { run, alert, back, form, opener } = holdParts(page)
    await run.click()
    await expect(alert).toContainText('남은 홀딩이 부족해요')
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await back.click()
    await expect(form).toHaveCount(0)
    await expect(parts(page).title).toBeFocused()
    await expect(opener).toHaveAccessibleDescription(LIVE)
    await expect(parts(page).holds).toContainText('2027-03-01 ~ 2027-03-10예정')
    expect(fake.holdsSent).toHaveLength(1)
  })

  test('AW-31 hold-revoked: 그사이 회수됐으면 그렇게 말하고, 닫으면 회수된 수강권이다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    fake.revokeNow('p1')
    const { run, alert, back, form, opener } = holdParts(page)
    await run.click()
    await expect(alert).toHaveText(
      '이미 회수된 수강권이에요신청하지 않았어요. 회수된 수강권은 홀딩할 수 없어요. 돌아가면 수강권을 다시 읽어요.',
    )
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await back.click()
    await expect(parts(page).detail.locator('header')).toContainText('회수됨')
    await expect(form).toHaveCount(0)
    await expect(parts(page).title).toBeFocused()
    await expect(opener).toHaveAccessibleDescription('회수된 수강권은 홀딩할 수 없어요.')
  })

  test('서버가 기간을 받지 않으면 적던 것을 두고 다시 확인하게 한다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.hold = reject(400, 'INVALID_INPUT')
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, alert, back, from } = holdParts(page)
    await run.click()
    await expect(alert).toHaveText('신청하지 못했어요기간을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.')
    await back.click()
    await expect(from).toBeFocused()
    await expect(from).toHaveValue(FROM)
  })

  test('회원의 연결이 끝났으면 정지가 아닌 것을 확인한 뒤 알리고, 닫으면 신청할 수 없다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    fake.changeMember('m6', { status: 'disconnected' })
    const { run, alert, back, form, opener } = holdParts(page)
    await run.click()
    await expect(alert).toHaveText(
      '그사이 수강권이나 회원 상태가 바뀌었어요신청하지 않았어요. 돌아가서 다시 확인해 주세요.',
    )
    await back.click()
    await expect(form).toHaveCount(0)
    await expect(opener).toHaveCount(0)
    await expect(parts(page).title).toBeFocused()
  })

  test('그사이 센터가 정지되면 정지라고 말하고, 적던 것을 두고 신청과 회수를 함께 막는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.hold = changed
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    server.signIn({ ...HEAD, centers: [{ ...center('head'), centerStatus: 'suspended' }] })
    const { run, alert, back, from, submit, dialog } = holdParts(page)
    await run.click()
    await expect(alert).toHaveText(
      '그사이 센터가 정지됐어요신청하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 신청해 주세요.',
    )
    await back.click()
    await expect(from).toHaveValue(FROM)
    await expect(submit).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    await submit.click({ force: true })
    await expect(dialog).toHaveCount(0)
    await expect(parts(page).opener).toHaveAttribute('aria-disabled', 'true')
    expect(fake.holdsSent).toHaveLength(1)
  })

  test('정지됐는지 확인하지 못했으면 상세에서 다시 확인하고, 그동안 신청과 회수를 함께 막는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.hold = changed
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    server.next('centers', unavailable)
    const { run, back, submit, from } = holdParts(page)
    const { detail, opener: revoke, title } = parts(page)
    await run.click()
    await expect(holdParts(page).alert).toContainText('센터 상태를 확인하지 못했어요')
    await back.click()
    const notice = detail.getByRole('alert').filter({ hasText: '센터 상태를 확인하지 못했어요' })
    await expect(notice).toHaveText(
      '센터 상태를 확인하지 못했어요신청하지 않았어요. 센터 상태를 다시 확인해 주세요.다시 확인',
    )
    await expect(title).toBeFocused()
    await expect(from).toHaveValue(FROM)
    await expect(submit).toHaveAccessibleDescription('센터 상태를 확인하지 못했어요')
    await expect(revoke).toHaveAccessibleDescription(/센터 상태를 확인하지 못했어요/)
    await look(page, ALL_WIDTHS)
    await notice.getByRole('button', { name: '다시 확인' }).click()
    await expect(notice).toHaveCount(0)
    await expect(submit).not.toHaveAttribute('aria-disabled')
    await expect(revoke).not.toHaveAttribute('aria-disabled')
  })

  test('권한을 잃었으면 다시 확인하고, 수강권 조회가 남았으면 버튼 없이 같은 상세를 연다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.hold = reject(403, 'ACCESS_DENIED')
    await openAsCoach(page, server, ['schedule_read', 'member_read', 'pass_read', 'pass_manage'], { path: DETAIL })
    await ask(page)
    server.signIn({ ...COACH, centers: [center('coach', ['schedule_read', 'member_read', 'pass_read'])] })
    const { run, form, opener } = holdParts(page)
    await run.click()
    await expect(page.getByRole('status').filter({ hasText: '홀딩을 신청하지 못해 권한을 다시 확인했어요' })).toBeVisible()
    await expect(page).toHaveURL(DETAIL)
    await expect(parts(page).facts).toContainText('횟수제')
    await expect(form).toHaveCount(0)
    await expect(opener).toHaveCount(0)
  })

  for (const [left, path] of [
    [['schedule_read', 'member_read'], MEMBER],
    [['schedule_read'], '/centers/c1/classes'],
  ] as const) {
    test(`권한이 ${left.join(', ')}만 남았으면 볼 수 있는 화면을 열고, 적던 기간도 회원도 남지 않는다`, async ({ page, server }) => {
      const fake = serveRevoke(server)
      server.always('query', unavailable)
      serveClasses(server)
      fake.answers.hold = reject(403, 'ACCESS_DENIED')
      await openAsCoach(page, server, ['schedule_read', 'member_read', 'pass_read', 'pass_manage'], { path: DETAIL })
      await ask(page)
      server.signIn({ ...COACH, centers: [center('coach', [...left])] })
      const reads = fake.reads('m6')
      await holdParts(page).run.click()
      await expect(page).toHaveURL(path)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(holdParts(page).form).toHaveCount(0)
      if (path === MEMBER) await expect(page.getByRole('heading', { name: NAME, level: 2 })).toBeVisible()
      else await expect(page.getByRole('heading', { name: '수업 일정', level: 1 })).toBeVisible()
      expect(fake.reads('m6') - reads).toBe(path === MEMBER ? 1 : 0)
      expect(fake.holdsSent).toHaveLength(1)
    })
  }

  test('다른 탭에서 계정이 바뀌었으면 새 계정으로 신청하지 않고 그 계정의 첫 화면으로 간다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, dialog, toast } = holdParts(page)
    server.expireTokens()
    server.signIn({ ...HEAD, accountId: 'account-other', loginId: 'example-other', centers: [center('head', [], 'c2')] })
    fake.answers.hold = reject(401, 'SESSION_INVALID')
    await run.click()
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(dialog).toHaveCount(0)
    await expect(toast).toHaveCount(0)
    expect(fake.holdsSent.length).toBeLessThanOrEqual(1)
  })

  test('일시 장애면 같은 요청으로 다시 보내고, 고치면 새 요청이다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.hold = unavailable
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, alert, dialog, toast } = holdParts(page)
    await holdClock(page)
    await run.click()
    await passUntil(page, () => fake.holdsSent, 3)
    await expect(alert).toHaveText('잠시 문제가 생겼어요신청하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await page.clock.resume()
    fake.answers.hold = fake.makeHold
    await dialog.getByRole('button', { name: '다시 시도' }).click()
    await expect(toast).toBeVisible()
    expect(new Set(fake.holdsSent.map(({ body }) => body.requestId)).size).toBe(1)
  })
})

test.describe('결과 모름', () => {
  test('AW-31 hold-unknown: 같은 기간의 홀딩이 보여도 성공이라 하지 않고, 그 수강권의 신청만 막는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    // 회원이 앱에서 같은 기간을 신청한 것일 수도 있다.
    fake.answers.hold = (route) => {
      fake.holdNow('p1', FROM, TO)
      return disconnect(route)
    }
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    const { run, alert, back, opener, form, toast } = holdParts(page)
    const { detail, title, rows, opener: revoke, holds } = parts(page)
    await run.click()
    await expect(alert).toHaveText(
      `신청됐는지 확인하지 못했어요다시 신청하지 마세요. ${SAME_PERIOD} ${SEE_HISTORY} 계속 확인되지 않으면 운영자에게 문의해 주세요.`,
    )
    await expect(run).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await back.click()
    await expect(detail.getByRole('alert')).toHaveText(`${LOST_TITLE}${PERIOD}${SAME_PERIOD} ${SEE_HISTORY}`)
    await expect(title).toBeFocused()
    await expect(form).toHaveCount(0)
    await expect(holds).toContainText('2027-02-01 ~ 2027-02-07예정')
    await expect(toast).toHaveCount(0)
    await expect(opener).toHaveAccessibleDescription(new RegExp(LOST_TITLE))
    await expect(revoke).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await rows.nth(1).click()
    await expect(title).toHaveText('요가 1개월권')
    await expect(detail.getByRole('alert')).toHaveCount(0)
    // 다른 수강권을 다녀와도 처리 이력과 견줄 기간이 남아 있다.
    await rows.nth(0).click()
    await expect(detail.getByRole('alert')).toContainText(`${LOST_TITLE}${PERIOD}`)
    expect(fake.holdsSent).toHaveLength(1)
    expect(server.bodies('commandResult')).toStrictEqual([
      {
        operation: 'admin_create_hold',
        centerId: 'c1',
        input: { passId: 'p1', startsOn: FROM, requestedEnd: TO },
        requestId: fake.holdsSent[0]!.body.requestId,
      },
    ])
  })

  test('처리 이력을 볼 수 없는 코치에게는 최고 관리자에게 부탁하게 한다', async ({ page, server }) => {
    const permissions = ['schedule_read', 'member_read', 'pass_read', 'pass_manage'] as const
    const fake = serveRevoke(server, { permissions: [...permissions] })
    fake.answers.hold = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsCoach(page, server, [...permissions], { path: DETAIL })
    await ask(page)
    const { run, alert, back } = holdParts(page)
    await run.click()
    await expect(alert).toContainText('최고 관리자에게 처리 이력 확인을 요청해 주세요.')
    await back.click()
    await expect(parts(page).detail.getByRole('alert')).toHaveText(
      `${LOST_TITLE}${PERIOD}${SAME_PERIOD} 최고 관리자에게 처리 이력 확인을 요청해 주세요.`,
    )
  })

  test('응답이 끊겨도 물어본 결과가 완료면 끝난 것이다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    fake.answers.hold = (route) => {
      fake.holdNow('p1', FROM, TO)
      return disconnect(route)
    }
    server.always('commandResult', DONE)
    await openAsHead(page, server, { path: DETAIL })
    await ask(page)
    await holdParts(page).run.click()
    await expect(holdParts(page).toast).toBeVisible()
    await expect(parts(page).facts).toContainText('2027-04-10')
  })
})

test.describe('회수와 함께', () => {
  test('신청을 보내는 중에 떠났다 돌아오면 끝날 때까지 신청도 회수도 누를 수 없고, 끝나면 알린다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    const slow = held(fake.makeHold)
    fake.answers.hold = slow.answer
    await openAsHead(page, server, { path: passPath('m6', 'p2') })
    const { rows, title, opener: revoke, dialog: revokeDialog } = parts(page)
    const { run, opener } = holdParts(page)
    await rows.nth(0).click()
    await expect(title).toHaveText('그룹 10회권')
    await ask(page)
    await run.click()
    await expect.poll(() => fake.holdsSent.length).toBe(1)
    await page.goBack()
    await leaveTo(page, title.filter({ hasText: '요가 1개월권' }), '처리 중인 일이 있어요')
    await expect(revoke).not.toHaveAttribute('aria-disabled')
    await rows.nth(0).click()
    await expect(opener).toHaveText('신청하는 중')
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    await expect(revoke).toHaveAttribute('aria-disabled', 'true')
    await expect(revoke).toHaveAccessibleDescription('신청하는 중')
    await revoke.click({ force: true })
    await expect(revokeDialog).toHaveCount(0)
    slow.release()
    await expect(page.getByRole('status').filter({ hasText: '앞서 보낸 것이 처리됐어요' })).toContainText(
      `${NAME} 그룹 10회권 · 홀딩을 신청했어요`,
    )
    await expect(revoke).not.toHaveAttribute('aria-disabled')
    await expect(opener).toHaveAccessibleDescription(LIVE)
    expect(fake.sent).toEqual([])
  })

  test('회수를 보내는 중에 떠났다 돌아오면 신청을 누를 수 없고, 회수되면 까닭이 바뀐다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    const slow = held(fake.make)
    fake.answers.revoke = slow.answer
    await openAsHead(page, server, { path: passPath('m6', 'p2') })
    const { rows, title, opener: revoke, run } = parts(page)
    const { opener } = holdParts(page)
    await rows.nth(0).click()
    await expect(title).toHaveText('그룹 10회권')
    await revoke.click()
    await drawn(parts(page).dialog)
    await run.click()
    await expect.poll(() => fake.sent.length).toBe(1)
    await page.goBack()
    await leaveTo(page, title.filter({ hasText: '요가 1개월권' }), '처리 중인 일이 있어요')
    await rows.nth(0).click()
    await expect(opener).toHaveAccessibleDescription('회수하는 중')
    await expect(opener).toHaveAttribute('aria-disabled', 'true')
    slow.release()
    await expect(opener).toHaveAccessibleDescription('회수된 수강권은 홀딩할 수 없어요.')
  })

  test('기간을 적다가 회수하면 입력이 닫히고, 회수를 그만두면 적던 것이 남는다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { form, from } = holdParts(page)
    const { opener: revoke, dialog, run, toast } = parts(page)
    await fill(page)
    await revoke.click()
    await drawn(dialog)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(from).toHaveValue(FROM)
    await handStops(page)
    await revoke.click()
    await drawn(dialog)
    await run.click()
    await expect(toast).toBeVisible()
    await expect(form).toHaveCount(0)
    // 남은 입력이 없으니 나갈 때 묻지 않는다.
    await parts(page).rows.nth(1).click()
    await expect(parts(page).title).toHaveText('요가 1개월권')
  })
})

test.describe('다시 읽기와 권한', () => {
  test('적는 사이 다시 읽으면 적던 것이 남고, 읽지 못하면 까닭과 함께 신청을 막는다', async ({ page, server }) => {
    const fake = serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL })
    const { from, submit, dialog, opener, form } = holdParts(page)
    const { reload, detail } = parts(page)
    await fill(page)
    fake.answers.member = unavailable
    await reload.click()
    await expect(detail.getByRole('alert')).toContainText('새로 읽지 못했어요')
    await expect(from).toHaveValue(FROM)
    await expect(submit).toHaveAccessibleDescription('수강권을 불러오지 못했어요')
    await submit.click({ force: true })
    await expect(dialog).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    fake.answers.member = fake.member
    await resize(page, 1440)
    await reload.click()
    await expect(submit).not.toHaveAttribute('aria-disabled')
    await expect(from).toHaveValue(FROM)
    // 다시 읽어 보니 회원이 먼저 신청했다. 입력을 닫고 까닭을 보인다. 그 홀딩이 사라져도 저절로 다시 열리지 않는다.
    fake.holdNow('p1', '2027-03-01', '2027-03-02')
    await reload.click()
    await expect(form).toHaveCount(0)
    await expect(opener).toHaveAccessibleDescription(LIVE)
    fake.change('p1', () => ({ holds: [] }))
    await reload.click()
    await expect(opener).not.toHaveAttribute('aria-disabled')
    await expect(form).toHaveCount(0)
  })

  test('정지 센터의 직원은 신청이 막힌다', async ({ page, server }) => {
    serveRevoke(server)
    await openAsHead(page, server, { path: DETAIL, suspended: true })
    const { opener, form } = holdParts(page)
    await expect(opener).toHaveAccessibleDescription(/센터 정지 중에는 조회만 할 수 있어요/)
    await opener.click({ force: true })
    await expect(form).toHaveCount(0)
  })

  test('수강권 조회만 있는 코치에게는 신청 버튼이 없다', async ({ page, server }) => {
    const permissions = ['member_read', 'pass_read'] as const
    serveRevoke(server, { permissions: [...permissions] })
    await openAsCoach(page, server, [...permissions], { path: DETAIL })
    await expect(parts(page).facts).toContainText('횟수제')
    await expect(holdParts(page).opener).toHaveCount(0)
  })

  test('연결이 끊긴 회원의 수강권에는 신청 버튼이 없다', async ({ page, server }) => {
    serveRevoke(server, { people: [{ ...personOf('m4'), passes: [pass({ passId: 'p3' }), monthPass()] }] })
    await openAsHead(page, server, { path: passPath('m4', 'p3') })
    await expect(parts(page).opener).not.toHaveAttribute('aria-disabled')
    await expect(holdParts(page).opener).toHaveCount(0)
  })
})
