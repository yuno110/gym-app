import type { Page } from '@playwright/test'
import { reject } from './fake/auth'
import { fill as fillClass, form as editForm, saveButton } from './fake/class-edit'
import { AS_OF, held } from './fake/classes'
import { leaveTo, move } from './fake/frame'
import { parts as memberParts } from './fake/members'
import { lateFirst, servePassAndClass } from './fake/pass-and-class'
import { holdParts, parts, passPath } from './fake/pass-detail'
import { drawn, handStops, pressSettles } from './fake/press'
import { openAsHead } from './fake/session'
import { expect, test } from './fake/test'

// 수강권(회수, 대신 홀딩)과 수업(일정, 명단, 대리 취소, 수정)이 처리 중에 서로의 화면을 오가는 때. 화면마다의 상태는 각 화면의 시험이 본다.
// m6은 p1로 k8(20시), k9(21시), k11(14일), k12(16일)에 예약했다. 서버의 지금은 2027-01-12 19:20이다.
test.use({ workScreens: true })

const DETAIL = passPath('m6', 'p1')
const MEMBER = '/centers/c1/members/m6'
const CLASS = '/centers/c1/classes/k9?date=2027-01-12&view=day'
const NAME = '알렉산드라 마리아 가상로바'
const BUSY = '처리 중인 일이 있어요'
const LOSING = '입력한 내용이 사라져요'
/** 일정을 읽은 횟수 */
const LIST = '2027-01-12~2027-01-13'

const row = (page: Page) => page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').filter({ hasText: '리커버리 요가' })
const roster = (page: Page) => page.getByRole('region', { name: '명단' })
const classTitle = (page: Page) => page.getByRole('heading', { name: '리커버리 요가', level: 2 })
const leaving = (page: Page, name: string) => page.getByRole('dialog', { name })
/** 회원 상세의 14일 예약 */
const own = (page: Page) => memberParts(page).bookings.filter({ hasText: '2027-01-14' })
const cancelButton = (page: Page) => own(page).getByRole('button', { name: /대리 취소$/ })
const cancelDialog = (page: Page) => page.getByRole('dialog', { name: '예약 대리 취소' })
const cancelRun = (page: Page) => cancelDialog(page).getByRole('button', { name: '예약 취소', exact: true })
/** 늦은 답이 화면에 닿을 틈을 준다. */
const settle = (page: Page) => page.waitForTimeout(400)

type Fake = ReturnType<typeof servePassAndClass>

/** 회수를 보내고 답을 붙든다. */
async function sendRevoke(page: Page, fake: Fake) {
  const slow = held(fake.passReplies.revoke)
  fake.passReplies.revoke = slow.answer
  const { opener, dialog, run } = parts(page)
  await opener.click()
  await drawn(dialog)
  await run.click()
  await expect.poll(() => fake.revokes.length).toBe(1)
  return slow
}

async function fillHold(page: Page, day: string) {
  const { opener, from, to } = holdParts(page)
  await opener.click()
  await from.fill(day)
  await to.fill(day)
  await handStops(page)
}

/** 홀딩 신청을 보내고 답을 붙든다. */
async function sendHold(page: Page, fake: Fake, day: string) {
  const slow = held(fake.passReplies.hold)
  fake.passReplies.hold = slow.answer
  await fillHold(page, day)
  await holdParts(page).submit.click()
  await drawn(holdParts(page).dialog)
  await holdParts(page).run.click()
  await expect.poll(() => fake.holds.length).toBe(1)
  return slow
}

/** 회원 상세에서 14일 예약의 대리 취소를 보내고 답을 붙든다. */
async function sendCancel(page: Page, fake: Fake) {
  const slow = held(fake.cancel)
  fake.cancelReplies.set('k11-b5', slow.answer)
  await cancelButton(page).click()
  await expect(cancelRun(page)).toBeVisible()
  await drawn(cancelDialog(page))
  await cancelRun(page).click()
  await expect.poll(() => fake.cancels.length).toBe(1)
  return slow
}

test.describe('회수가 끝난 때의 수업 화면', () => {
  test('일정, 수업 정보, 명단을 처음 읽는 중이면 회수 전의 답이 늦게 와도 남지 않는다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: DETAIL })
    const slow = await sendRevoke(page, fake)
    const lates = (['list', 'info', 'roster'] as const).map((name) => {
      const late = lateFirst(fake.usual[name])
      fake.answers[name] = late.answer
      return late
    })
    await move(page, CLASS)
    await drawn(leaving(page, BUSY))
    await leaving(page, BUSY).getByRole('button', { name: '나가기' }).click()
    await expect.poll(() => lates.map((late) => late.count())).toEqual([1, 1, 1])
    slow.release()
    await expect(row(page)).toContainText('7/8명')
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    for (const late of lates) late.release()
    await settle(page)
    await expect(row(page)).toContainText('7/8명')
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    await expect(roster(page)).not.toContainText(NAME)
    // 버린 것과 새로 읽은 것뿐이다.
    expect(fake.count(LIST)).toBe(2)
  })

  for (const [when, late] of [
    ['일정이 명단보다 먼저 와도', 'roster'],
    ['명단이 일정보다 먼저 와도', 'list'],
    ['일정을 처음 읽는 중에 명단이 먼저 바뀌어도', 'first list'],
  ] as const) {
    test(`${when} 일정을 한 번만 더 읽고, 일정과 명단의 인원이 같다`, async ({ page, server }) => {
      const fake = servePassAndClass(server)
      await openAsHead(page, server, { path: DETAIL })
      const slow = await sendRevoke(page, fake)
      const name = late === 'roster' ? 'roster' : 'list'
      const waiting = held(fake.usual[name])
      if (late === 'first list') fake.answers.list = waiting.answer
      await move(page, CLASS)
      await leaveTo(page, classTitle(page), BUSY)
      await expect(roster(page).getByText('8/8명')).toBeVisible()
      if (late !== 'first list') await expect(row(page)).toContainText('8/8명')
      fake.answers[name] = waiting.answer
      slow.release()
      if (late === 'roster') await expect(row(page)).toContainText('7/8명')
      else await expect(roster(page).getByText('7/8명')).toBeVisible()
      await settle(page)
      waiting.release()
      await expect(row(page)).toContainText('7/8명')
      await expect(roster(page).getByText('7/8명')).toBeVisible()
      await settle(page)
      expect([fake.count(LIST), fake.count('roster')]).toEqual([2, 2])
    })
  }

  test('수업을 보고 와서 회수한 뒤 돌아가면 일정을 한 번만 더 읽는다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: CLASS })
    await expect(row(page)).toContainText('8/8명')
    await expect(roster(page)).toContainText(NAME)
    await move(page, DETAIL)
    const slow = await sendRevoke(page, fake)
    slow.release()
    await expect(parts(page).toast).toBeVisible()
    await move(page, CLASS)
    await expect(row(page)).toContainText('7/8명')
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    await expect(roster(page)).not.toContainText(NAME)
    await settle(page)
    expect([fake.count(LIST), fake.count('roster')]).toEqual([2, 2])
  })

  test('다 읽어 보고 있으면 누르지 않아도 바뀌고, 읽어 두고 떠난 화면은 돌아왔을 때 새 인원이다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: DETAIL })
    const slow = await sendRevoke(page, fake)
    await move(page, CLASS)
    await leaveTo(page, classTitle(page), BUSY)
    await expect(row(page)).toContainText('8/8명')
    await expect(roster(page)).toContainText(NAME)
    slow.release()
    await expect(row(page)).toContainText('7/8명')
    await expect(roster(page)).not.toContainText(NAME)
    expect(fake.count(LIST)).toBe(2)

    // 다른 사람이 취소했다. 회원 화면을 거쳐 돌아오면 새로 읽는다.
    await move(page, MEMBER)
    await expect(memberParts(page).passes).toContainText('회수됨')
    await expect(own(page)).toContainText('취소됨')
    fake.cancelled.add('k9-b1')
    await move(page, CLASS)
    await expect(row(page)).toContainText('6/8명')
    expect(fake.revokes).toEqual(['p1'])
  })
})

for (const what of ['회수', '홀딩 신청'] as const) {
  test(`회원 상세를 다시 읽는 중에 ${what}이 끝나면 옛 답이 덮지 않는다`, async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: DETAIL })
    await expect(parts(page).facts).toContainText('횟수제')
    const slow = what === '회수' ? await sendRevoke(page, fake) : await sendHold(page, fake, '2027-02-01')
    const late = lateFirst(fake.member)
    fake.memberReplies.set('m6', late.answer)
    await move(page, MEMBER)
    await leaveTo(page, memberParts(page).name.filter({ hasText: NAME }), BUSY)
    await expect.poll(late.count).toBe(1)
    slow.release()
    const changed = what === '회수' ? '회수됨' : '2027-01-04 ~ 2027-04-04'
    await expect(memberParts(page).passes).toContainText(changed)
    late.release()
    await settle(page)
    await expect(memberParts(page).passes).toContainText(changed)
  })
}

test.describe('수업 수정과 수강권의 변경이 함께 처리 중일 때', () => {
  const EDIT = '/centers/c1/classes/k9/edit?date=2027-01-12&view=day'
  const classHead = (page: Page) => page.getByRole('region', { name: '수업 상세' }).locator('header')
  const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
  // 화면의 시계도 서버의 지금에서 흐른다. 멈춰 두면 새로 읽은 때가 앞의 것과 같아 상세의 기다림이 풀리지 않는다.
  test.beforeEach(({ page }) => page.clock.install({ time: new Date(AS_OF) }))

  /** 강사를 고쳐 저장을 보내고 답을 붙든다. */
  async function sendEdit(page: Page, fake: Fake) {
    const slow = held(fake.save)
    fake.editReply = slow.answer
    await fillClass(page, { instructor: '박샘플' })
    await saveButton(page).click()
    await expect.poll(() => fake.edits.length).toBe(1)
    return slow
  }

  for (const what of ['회수', '홀딩 신청'] as const) {
    test(`수정을 저장하는 중에도 그 수업을 예약한 수강권의 ${what}이 되고, 둘 다 한 번씩만 간다`, async ({ page, server }) => {
      const fake = servePassAndClass(server)
      await openAsHead(page, server, { path: EDIT })
      const saving = await sendEdit(page, fake)
      void move(page, DETAIL)
      await leaveTo(page, parts(page).title, BUSY)
      const own = what === '회수' ? await sendRevoke(page, fake) : await sendHold(page, fake, '2027-02-01')
      own.release()
      await expect(what === '회수' ? parts(page).toast : holdParts(page).toast).toBeVisible()
      const people = what === '회수' ? '7/8명' : '8/8명'
      // 저장은 떠날 때 이미 물었으므로 다시 묻지 않는다.
      await move(page, CLASS)
      await expect(classTitle(page)).toBeVisible()
      await expect(roster(page).getByText(people)).toBeVisible()
      await expect(classHead(page)).toContainText('최보기')
      saving.release()
      await expect(classHead(page)).toContainText('박샘플')
      await expect(row(page)).toContainText('박샘플')
      await expect(row(page)).toContainText(people)
      await expect(roster(page).getByText(people)).toBeVisible()
      expect([fake.edits.length, fake.revokes.length + fake.holds.length]).toEqual([1, 1])
    })
  }

  test('회수가 처리 중일 때 연 수정은 회수가 끝나도 적던 것이 남고 저장된다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: DETAIL })
    const slow = await sendRevoke(page, fake)
    void move(page, EDIT)
    await leaveTo(page, page.getByRole('heading', { name: '수업 수정', level: 2 }), BUSY)
    await fillClass(page, { instructor: '박샘플' })
    slow.release()
    await expect(row(page)).toContainText('7/8명')
    await expect(editForm(page).getByLabel('강사 이름')).toHaveValue('박샘플')
    await saveButton(page).click()
    await expect(toast(page, '수업을 수정했어요')).toBeVisible()
    await expect(row(page)).toContainText('박샘플')
    await expect(row(page)).toContainText('7/8명')
    await expect(roster(page).getByText('7/8명')).toBeVisible()
    expect(fake.bodies()).toEqual([{ instructorName: '박샘플' }])
  })

  for (const late of ['roster', 'list'] as const) {
    test(`저장하는 사이 인원도 바뀌었으면 ${late === 'roster' ? '명단' : '일정'}이 늦게 와도 일정을 한 번만 더 읽는다`, async ({ page, server }) => {
      const fake = servePassAndClass(server)
      await openAsHead(page, server, { path: CLASS })
      await expect(row(page)).toContainText('8/8명')
      await expect(roster(page)).toContainText(NAME)
      await move(page, EDIT)
      const saving = await sendEdit(page, fake)
      void move(page, CLASS)
      await leaveTo(page, classTitle(page), BUSY)
      await expect(roster(page).getByText('8/8명')).toBeVisible()
      await settle(page)
      const before = [fake.count(LIST), fake.count('roster')]
      // 다른 사람이 한 명을 취소했다.
      fake.cancelled.add('k9-b1')
      const waiting = held(fake.usual[late])
      fake.answers[late] = waiting.answer
      saving.release()
      if (late === 'roster') await expect(row(page)).toContainText('7/8명')
      else await expect(roster(page).getByText('7/8명')).toBeVisible()
      await settle(page)
      waiting.release()
      await expect(row(page)).toContainText('7/8명')
      await expect(roster(page).getByText('7/8명')).toBeVisible()
      await settle(page)
      expect([fake.count(LIST), fake.count('roster')]).toEqual(before.map((count) => count + 1))
    })
  }
})

test.describe('대리 취소가 처리 중일 때의 수강권 상세', () => {
  test('그 날의 홀딩은 거절되고, 취소가 끝나면 예약이 바뀌어 같은 기간으로 신청된다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: MEMBER })
    const slow = await sendCancel(page, fake)
    await move(page, DETAIL)
    await leaveTo(page, parts(page).title.filter({ hasText: '그룹 10회권' }), BUSY)
    await fillHold(page, '2027-01-14')
    const { submit, dialog, run, alert, back, from, toast } = holdParts(page)
    await submit.click()
    await drawn(dialog)
    await run.click()
    await expect(alert).toContainText('이 기간에는 홀딩할 수 없어요')
    await back.click()
    await expect(from).toHaveValue('2027-01-14')
    const reads = fake.reads('m6')
    slow.release()
    // 떠난 화면의 취소가 끝나도 적던 기간은 그대로고, 회원만 새로 읽는다.
    await expect.poll(() => fake.reads('m6')).toBe(reads + 1)
    await expect(from).toHaveValue('2027-01-14')
    await submit.click()
    await drawn(dialog)
    // 방금 거절된 것과 똑같은 신청이다.
    await pressSettles(page)
    await run.click()
    await expect(toast).toBeVisible()
    await parts(page).tab('예약').click()
    await expect(parts(page).bookings.getByRole('listitem').filter({ hasText: '2027-01-14' })).toContainText('취소됨')
    expect([fake.cancels.length, fake.holds.length, fake.revokes.length]).toEqual([1, 2, 0])
  })

  test('떠날 때는 떠난 화면의 취소가 아니라 지금 적던 기간을 묻는다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: MEMBER })
    const slow = await sendCancel(page, fake)
    await move(page, DETAIL)
    await leaveTo(page, parts(page).title.filter({ hasText: '그룹 10회권' }), BUSY)
    await fillHold(page, '2027-02-01')
    await move(page, MEMBER)
    await drawn(leaving(page, LOSING))
    // 묻는 사이 떠난 화면의 취소가 끝나도 물음을 거두지 않는다.
    slow.release()
    await settle(page)
    await expect(leaving(page, LOSING)).toBeVisible()
    await leaveTo(page, memberParts(page).name.filter({ hasText: NAME }), LOSING)
    await expect(own(page)).toContainText('취소됨')
    expect(fake.holds).toEqual([])
  })
})

test.describe('수강권의 변경이 처리 중일 때의 대리 취소', () => {
  test('회수가 먼저 끝나면 열어 둔 대리 취소는 보내지 않고 예약이 바뀌었다고 한다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: DETAIL })
    const slow = await sendRevoke(page, fake)
    await move(page, MEMBER)
    await leaveTo(page, memberParts(page).name.filter({ hasText: NAME }), BUSY)
    await cancelButton(page).click()
    await expect(cancelRun(page)).toBeVisible()
    await drawn(cancelDialog(page))
    // 창 뒤의 화면은 접근성 이름으로 찾을 수 없어 글자로 본다.
    await expect(page.getByText('회수됨')).toHaveCount(0)
    slow.release()
    await expect(page.getByText('회수됨')).not.toHaveCount(0)
    // 뒤의 화면이 바뀌어도 창은 누른 예약 그대로다.
    await expect(cancelDialog(page)).toContainText('2027-01-14')
    await handStops(page)
    await cancelRun(page).click()
    await expect(cancelDialog(page).getByRole('alert')).toContainText('그사이 예약이 바뀌었어요')
    await cancelDialog(page).getByRole('button', { name: '돌아가기' }).click()
    await expect(own(page)).toContainText('취소됨')
    await expect(cancelButton(page)).toHaveCount(0)
    expect(fake.cancels).toEqual([])
  })

  test('홀딩을 신청하는 중에도 다른 날의 예약을 취소하고, 둘 다 한 번씩만 간다', async ({ page, server }) => {
    const fake = servePassAndClass(server)
    await openAsHead(page, server, { path: DETAIL })
    const slow = await sendHold(page, fake, '2027-02-01')
    await move(page, MEMBER)
    await leaveTo(page, memberParts(page).name.filter({ hasText: NAME }), BUSY)
    const cancelling = await sendCancel(page, fake)
    // 떠난 화면의 홀딩이 끝나도 이 화면의 취소를 끝난 것으로 보지 않는다.
    await move(page, DETAIL)
    await drawn(leaving(page, BUSY))
    slow.release()
    await settle(page)
    await expect(leaving(page, BUSY)).toBeVisible()
    cancelling.release()
    await expect(leaving(page, BUSY)).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: '예약을 취소했어요' })).toBeVisible()
    await expect(page).toHaveURL(MEMBER)
    await expect(own(page)).toContainText('취소됨')
    await expect(memberParts(page).passes).toContainText('2027-01-04 ~ 2027-04-04')
    expect([fake.cancels.length, fake.holds.length]).toEqual([1, 1])
  })
})

for (const [how, answer] of [
  ['끝나면 입력도 닫혀 더 묻지 않는다', null],
  ['거절되면 적던 기간이 남아 다시 묻는다', reject(409, 'STATE_CHANGED')],
] as const) {
  test(`기간을 적다가 회수를 보내고 떠나면 처리 중이라고 묻고 적던 것도 사라진다고 한다. ${how}`, async ({ page, server }) => {
    const fake = servePassAndClass(server)
    if (answer) fake.passReplies.revoke = answer
    await openAsHead(page, server, { path: DETAIL })
    await fillHold(page, '2027-02-01')
    const slow = await sendRevoke(page, fake)
    await move(page, MEMBER)
    await drawn(leaving(page, BUSY))
    await expect(leaving(page, BUSY)).toContainText('따로 입력하던 내용은 사라져요.')
    slow.release()
    await expect(leaving(page, BUSY)).toHaveCount(0)
    await expect(page).toHaveURL(DETAIL)
    if (answer) {
      await parts(page).back.click()
      await expect(holdParts(page).from).toHaveValue('2027-02-01')
      await move(page, MEMBER)
      await drawn(leaving(page, LOSING))
      await leaving(page, LOSING).getByRole('button', { name: '계속 입력하기' }).click()
      await expect(holdParts(page).from).toHaveValue('2027-02-01')
    } else {
      await expect(parts(page).toast).toBeVisible()
      await expect(holdParts(page).form).toHaveCount(0)
      await move(page, MEMBER)
      await expect(memberParts(page).passes).toContainText('회수됨')
    }
  })
}
