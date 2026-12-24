import type { Page } from '@playwright/test'
import type { AdminCentersSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed, type Account, type FakeAuth } from './fake/auth'
import { openSwitch, staffCenter } from './fake/centers'
import { holdClock, passUntil, UNKNOWN } from './fake/commands'
import { logOut, menus, move, watchFor } from './fake/frame'
import { button, loginId, password, PASSWORD } from './fake/login'
import { drawn } from './fake/press'
import { leftInMemory, parts, requestDone, requestOf, REQUESTS, useRequests } from './fake/requests'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, expectReasonInView, expectReasonStays, look, SIZES, test, watchBarSticking } from './fake/test'

test.use({ workScreens: true })

const LIST = '/centers/c1/requests'
const PICK = '신청을 골라 주세요목록에서 고르면 여기에서 승인하거나 거절할 수 있어요.'
const GONE = '이 신청을 더 볼 수 없어요회원이 취소했거나 다른 사람이 먼저 처리했어요.등록 신청 목록으로'
const FINISHED = '처리를 마친 신청이에요등록 신청 목록에서 다른 신청을 확인해 주세요.등록 신청 목록으로'
const DENIED = '볼 수 없는 화면이에요지금 계정으로 쓸 수 있는 첫 화면으로 가 주세요.첫 화면으로 가기'
const APPROVE = '등록 신청을 승인할까요?'
const HISTORY = '예전 기록을 이어 줄까요?'
const REJECT = '등록 신청을 거절할까요?'
const CHANGED =
  '그사이 신청이 바뀌었어요처리하지 않았어요. 돌아가면 신청을 다시 읽어요. 내용을 확인하고 다시 골라 주세요.'
/** 두 번째 확인은 창이 나온 지 1초가 지나고 손도 1초 멈춘 뒤에 누른 것만 받는다. */
const HAND_STOPS = 1_300
const REQUEST_ID = expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)

const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const accessDenied = reject(403, 'ACCESS_DENIED')
const stateChanged = reject(409, 'STATE_CHANGED')

const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })
const row = (page: Page, name: string) => parts(page).list.getByRole('link', { name })
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name })
async function press(page: Page, name: string) {
  const target = page.getByRole('dialog').getByRole('button', { name, exact: true })
  await drawn(page.getByRole('dialog').filter({ has: page.getByRole('button', { name, exact: true }) }))
  await target.click()
}
const radio = (page: Page, name: string) => page.getByRole('radio', { name })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const read = (server: FakeAuth, name: string) => server.calls().filter((it) => it === name).length
const why = (page: Page) => parts(page).approve.evaluate((it) => {
  const id = it.getAttribute('aria-describedby')
  return id && document.getElementById(id)?.textContent
})

/** 목록을 거치지 않고 검토를 열고 승인 방법까지 읽는다. */
async function openReview(page: Page, server: FakeAuth, id: string, open = openAsHead) {
  await open(page, server, { path: `${LIST}/${id}` })
  await expect(parts(page).name).toHaveText(requestOf(id).name)
  await expect(page.getByText('예전 기록이 있는지 확인하고 있어요')).toHaveCount(0)
}

/** 화면과 메모리 어디에도 이 신청자의 이름과 번호가 없다. */
async function expectForgotten(page: Page, id: string) {
  const { name, phone } = requestOf(id)
  await expect(page.locator('body')).not.toContainText(name)
  await expect(page.locator('body')).not.toContainText(phone.slice(-4))
  const memory = await leftInMemory(page)
  expect(memory).not.toContain(name)
  expect(memory).not.toContain(phone)
}

test.describe('AW-10 등록 신청 목록', () => {
  test('AW-10 none: 신청 시각순으로 보이고 검토 자리에는 안내를 둔다', async ({ page, server }) => {
    useRequests(server)
    await openAsHead(page, server, { path: LIST })
    const { rows, count, review } = parts(page)
    await expect(rows).toHaveText([
      '노샘플010-0000-01041994-11-30 · 남01-10(일) 18:02',
      '오예시010-0000-02012001-03-08 · 여01-11(월) 21:14',
      '정보기010-0000-01081989-12-03 · 남01-12(화) 08:37',
    ])
    await expect(count).toHaveText('3건')
    await expect(review).toHaveText(PICK)
    await look(page, ALL_WIDTHS)
    expect(server.calls()).toEqual(['refresh', 'me', 'centers', 'join-requests'])
  })

  test('AW-10 home: 줄을 누르면 PC에서는 옆에 검토가 열리고, 이름과 번호는 주소에 없다', async ({ page, server }) => {
    useRequests(server)
    await openAsHead(page, server, { path: LIST })
    await row(page, '노샘플').click()
    await expect(page).toHaveURL(`${LIST}/j1`)
    const { name, rows } = parts(page)
    await expect(name).toHaveText('노샘플')
    await expect(name).toBeFocused()
    await expect(rows).toHaveCount(3)
    await expect(row(page, '노샘플')).toHaveAttribute('aria-current', 'true')
    await expect(page.locator('main [aria-current]')).toHaveCount(1)
    await look(page, ALL_WIDTHS)
    // 이미 읽은 목록은 다시 읽지 않는다.
    expect(server.calls().slice(3)).toEqual(['join-requests', 'link-candidates'])
    await resize(page, 1023)
    await expect(rows).toHaveCount(0)
    await page.getByRole('link', { name: '등록 신청 목록으로' }).click()
    await expect(page).toHaveURL(LIST)
    await expect(parts(page).title).toBeFocused()
  })

  test('AW-10 loading: 읽는 동안에는 빈 목록이라고 하지 않는다', async ({ page, server }) => {
    useRequests(server)
    const held = server.hold('join-requests')
    await openAsHead(page, server, { path: LIST })
    await held.arrived
    const { list, review, rows, count } = parts(page)
    await expect(list.getByRole('status')).toHaveText('등록 신청을 불러오고 있어요')
    await expect(count).toHaveCount(0)
    await expect(review).toHaveText('')
    await look(page, ALL_WIDTHS)
    held.release()
    await expect(rows).toHaveCount(3)
  })

  test('AW-10 empty: 기다리는 신청이 없으면 그렇게 말하고 메뉴에 숫자가 없다', async ({ page, server }) => {
    useRequests(server, [])
    await openAsHead(page, server, { path: LIST })
    await expect(parts(page).list).toContainText('승인을 기다리는 신청이 없어요')
    await expect(parts(page).count).toHaveCount(0)
    await expect(page.getByRole('img', { name: /처리 대기/ })).toHaveCount(0)
    await look(page, ALL_WIDTHS)
  })

  test('AW-10 noresult: 받은 목록 안에서 이름과 번호로 찾고, 서버에 다시 묻지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openAsHead(page, server, { path: LIST })
    const { list, search, rows, count } = parts(page)
    await expect(rows).toHaveCount(3)
    server.forget()
    for (const [text, name] of [
      ['오예', '오예시'],
      ['0104', '노샘플'],
      ['010-0000-0108', '정보기'],
      ['01000000201', '오예시'],
      [' 010 0000 0104 ', '노샘플'],
    ] as const) {
      await search.fill(text)
      await expect(rows, text).toHaveCount(1)
      await expect(rows).toContainText(name)
      await expect(count).toHaveText('1건')
    }
    await search.fill('없는이름')
    await expect(list).toContainText('조건에 맞는 신청이 없어요이름이나 번호를 다시 확인해 주세요.검색 지우기')
    await expect(count).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await button(page, '검색 지우기').click()
    await expect(search).toBeFocused()
    await expect(rows).toHaveCount(3)
    expect(server.calls()).toEqual([])
  })

  test('AW-10 error: 읽지 못하면 다시 시도하고, 다시 읽지 못하면 앞의 목록을 두고 승인과 거절을 막는다', async ({
    page,
    server,
  }) => {
    useRequests(server)
    server.next('join-requests', unavailable)
    await openAsHead(page, server, { path: LIST })
    const { list, rows, title, review } = parts(page)
    await expect(list.getByRole('alert')).toHaveText(
      '등록 신청을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도',
    )
    await expect(review).toHaveText('')
    await look(page, ALL_WIDTHS)
    await button(page, '다시 시도').click()
    await expect(rows).toHaveCount(3)
    await expect(title).toBeFocused()

    await row(page, '오예시').click()
    await expect(parts(page).approve).not.toHaveAttribute('aria-disabled')
    server.next('join-requests', unavailable)
    await button(page, '등록 신청 다시 읽기').click()
    await expect(list.getByRole('alert')).toContainText('새로 읽지 못했어요')
    await expect(rows).toHaveCount(3)
    await expect(parts(page).approve).toHaveAttribute('aria-disabled', 'true')
    await expect(parts(page).reject).toHaveAttribute('aria-disabled', 'true')
    expect(await why(page)).toContain('새로 읽지 못했어요')
    // 목록이 보이지 않는 폭에서는 검토 위에 알린다.
    await resize(page, 360)
    await expect(review.getByRole('alert')).toContainText('새로 읽지 못했어요')
    await look(page, ALL_WIDTHS)
    await resize(page, 360)
    await review.getByRole('button', { name: '다시 시도' }).click()
    await expect(parts(page).approve).not.toHaveAttribute('aria-disabled')
  })

  test('AW-10 denied-coach: 신청 관리 권한이 없는 코치는 화면도 건수도 부르지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openAsCoach(page, server, ['schedule_read', 'member_read'], { path: LIST })
    await expect(page.getByRole('main')).toHaveText(DENIED)
    await expect(page.getByRole('link', { name: '등록 신청' })).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await move(page, `${LIST}/j1`)
    await expect(page.getByRole('main')).toHaveText(DENIED)
    expect(server.calls()).toEqual(['refresh', 'me', 'centers'])
    expect(server.pendingCounts()).toBe(0)
  })
})

test.describe('AW-11 신청 검토', () => {
  test('AW-11 new: 신청자 정보와 새 회원으로 등록된다는 것을 보인다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    const { applicant, review, approve, reject } = parts(page)
    await expect(applicant).toHaveText(
      '신청자 정보휴대폰 번호010-0000-0201생년월일2001-03-08성별여신청한 때2027-01-11(월) 21:14',
    )
    await expect(review).toContainText('승인하면새 회원으로 등록돼요.')
    await expect(approve).not.toHaveAttribute('aria-disabled')
    await expect(reject).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
    expect(server.calls().slice(3)).toEqual(['join-requests', 'link-candidates'])
  })

  test('AW-11 reconnect: 이어질 회원 기록과 같은지를 보이고 고르게 하지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j1')
    await expect(parts(page).review).toContainText(
      '승인하면이 센터와 연결이 끊긴 같은 회원이에요. 예전 수강권과 예약 기록이 그대로 이어져요.연결이 끊긴 회원 기록이름 같음생년월일 같음',
    )
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(parts(page).approve).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
  })

  test('AW-11 restore: 미리 골라 두지 않고, 고르기 전에는 승인할 수 없다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    const { review, approve, reject } = parts(page)
    await expect(review.getByRole('group', { name: '이어 줄 기록 고르기' })).toHaveText(
      '이어 줄 기록 고르기예전 기록 1에 잇기이름 같음생년월일 같음예전 정보 보기예전 기록 2에 잇기이름 다름생년월일 다름예전 정보 보기새 회원으로 등록예전 기록과 수강권은 이어지지 않아요.',
    )
    await expect(page.getByRole('radio')).toHaveCount(3)
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(approve).toHaveAttribute('aria-disabled', 'true')
    expect(await why(page)).toBe('이어 줄 기록이나 새 회원으로 등록을 골라야 승인할 수 있어요.')
    await expect(reject).not.toHaveAttribute('aria-disabled')
    await approve.click({ force: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await look(page, ALL_WIDTHS)

    await radio(page, '새 회원으로 등록').check()
    await expect(approve).not.toHaveAttribute('aria-disabled')
    // 다시 읽으면 고른 것을 버린다.
    await parts(page).reload.click()
    await expect(page.getByRole('radio')).toHaveCount(3)
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(approve).toHaveAttribute('aria-disabled', 'true')
  })

  test('AW-11 restore-open: 펼칠 때만 예전 정보를 읽고, 펼쳐도 고른 것이 되지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    const { review } = parts(page)
    expect(server.calls()).not.toContain('m8')
    const held = server.hold('m8')
    await button(page, '예전 기록 1의 예전 정보 보기').click()
    await held.arrived
    await expect(review.getByText('예전 정보를 불러오고 있어요')).toBeVisible()
    held.release()
    const close = button(page, '예전 기록 1의 예전 정보 접기')
    await expect(close).toHaveAttribute('aria-expanded', 'true')
    await expect(review).toContainText(
      '이름정보기휴대폰 번호010-0000-0108생년월일1989-12-03성별남수강권요가 1개월권 · 2026-08-01 ~ 2026-08-31 · 만료',
    )
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
    await radio(page, '예전 기록 1').check()
    await look(page, ALL_WIDTHS)
    // 하나를 펼치면 앞의 것은 접힌다.
    await button(page, '예전 기록 2의 예전 정보 보기').click()
    await expect(review).toContainText('이름문예제')
    await expect(button(page, '예전 기록 1의 예전 정보 보기')).toBeVisible()
    await expect(review).toContainText('등록된 수강권이 없어요.')
    await expect(radio(page, '예전 기록 1')).toBeChecked()
    expect([read(server, 'm8'), read(server, 'm13')]).toEqual([1, 1])
  })

  test('AW-11 restore-error: 예전 정보를 읽지 못하면 그 자리에서 다시 시도한다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    server.next('m13', unavailable)
    await button(page, '예전 기록 2의 예전 정보 보기').click()
    await expect(parts(page).review.getByRole('alert')).toContainText('예전 정보를 불러오지 못했어요')
    await look(page, ALL_WIDTHS)
    await button(page, '다시 시도').click()
    await expect(parts(page).review).toContainText('이름문예제')
  })

  test('AW-11 restore: 예전 정보가 거절되면 권한을 다시 확인하고 이 신청을 다시 읽는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    server.next('m8', accessDenied)
    server.forget()
    await button(page, '예전 기록 1의 예전 정보 보기').click()
    await expect(toast(page, '예전 정보를 볼 수 없어 신청을 다시 읽었어요')).toBeVisible()
    await expect(page).toHaveURL(`${LIST}/j3`)
    await expect(page.getByRole('radio')).toHaveCount(3)
    expect(server.calls()).toEqual(['m8', 'me', 'centers', 'join-requests', 'link-candidates'])
  })

  test('AW-11 restore: 회원 조회 권한이 없는 코치에게는 예전 정보 보기가 없다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3', (page, server, options) =>
      openAsCoach(page, server, ['application_manage'], options),
    )
    await expect(page.getByRole('radio')).toHaveCount(3)
    await expect(page.getByRole('button', { name: /예전 기록 .*의 예전 정보/ })).toHaveCount(0)
  })

  test('AW-11 restore: 수강권 조회 권한이 없는 코치에게는 수강권이 보이지 않는다', async ({ page, server }) => {
    useRequests(server, REQUESTS, ['member_read'])
    await openReview(page, server, 'j3', (page, server, options) =>
      openAsCoach(page, server, ['application_manage', 'member_read'], options),
    )
    await button(page, '예전 기록 1의 예전 정보 보기').click()
    await expect(parts(page).review).toContainText('성별남')
    await expect(parts(page).review).not.toContainText('요가 1개월권')
    await expect(parts(page).review.getByText('수강권', { exact: true })).toHaveCount(0)
  })

  test('AW-11 noconsent: 동의를 확인하지 못한 것을 목록과 검토에 보이고 누를 수는 있다', async ({ page, server }) => {
    useRequests(server, REQUESTS.map((it) => ({ ...it, consented: it.joinRequestId !== 'j2' })))
    await openReview(page, server, 'j2')
    const { rows, review, approve, reject } = parts(page)
    await expect(rows.nth(1)).toContainText('동의 확인 안 됨')
    await expect(rows.nth(0)).not.toContainText('동의 확인 안 됨')
    await expect(review).toContainText('오예시동의 확인 안 됨')
    await expect(review).toContainText(
      '회원의 정보 제공 동의를 확인하지 못했어요승인하거나 거절할 때 다시 확인해요.',
    )
    await expect(approve).not.toHaveAttribute('aria-disabled')
    await expect(reject).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
  })

  test('AW-11 review-loading: 승인 방법을 읽는 동안 승인을 막고 까닭을 알린다', async ({ page, server }) => {
    useRequests(server)
    const held = server.hold('link-candidates')
    await openAsHead(page, server, { path: `${LIST}/j3` })
    await held.arrived
    const { review, approve } = parts(page)
    await expect(review.getByRole('status')).toHaveText('예전 기록이 있는지 확인하고 있어요')
    await expect(approve).toHaveAttribute('aria-disabled', 'true')
    expect(await why(page)).toBe('승인 방법을 확인한 뒤 승인할 수 있어요.')
    await look(page, ALL_WIDTHS)
    held.release()
    await expect(page.getByRole('radio')).toHaveCount(3)
  })

  test('AW-11 review-error: 승인 방법을 읽지 못하면 승인을 막고 다시 읽는다', async ({ page, server }) => {
    useRequests(server)
    server.next('link-candidates', unavailable)
    await openReview(page, server, 'j3')
    const { review, approve } = parts(page)
    await expect(review.getByRole('alert')).toContainText('예전 기록을 확인하지 못했어요')
    await expect(approve).toHaveAttribute('aria-disabled', 'true')
    expect(await why(page)).toBe('승인 방법을 다시 읽어야 승인할 수 있어요.')
    await look(page, ALL_WIDTHS)
    await button(page, '다시 시도').click()
    await expect(page.getByRole('radio')).toHaveCount(3)
  })

  test('AW-11 gone: 목록에 없는 신청은 승인 방법을 묻지 않고 볼 수 없다고 알린다', async ({ page, server }) => {
    useRequests(server)
    await openAsHead(page, server, { path: `${LIST}/j9` })
    const { review, name } = parts(page)
    await expect(review).toHaveText(`신청 검토${GONE}`)
    await expect(name).toHaveText('신청 검토')
    await look(page, ALL_WIDTHS)
    expect(server.calls()).not.toContain('link-candidates')
    await review.getByRole('link', { name: '등록 신청 목록으로' }).click()
    await expect(page).toHaveURL(LIST)
  })

  test('AW-11 gone: 보던 신청이 거절되면 권한을 다시 확인하고, 그 신청자의 정보를 지우고 알린다', async ({
    page,
    server,
  }) => {
    const requests = useRequests(server)
    await openAsHead(page, server, { path: LIST })
    await expect(parts(page).rows).toHaveCount(3)
    requests.remove('j2')
    server.forget()
    await row(page, '오예시').click()
    await expect(parts(page).review).toHaveText(`신청 검토${GONE}`)
    await expect(page).toHaveURL(`${LIST}/j2`)
    await expect(parts(page).rows).toHaveCount(2)
    await expectForgotten(page, 'j2')
    expect(server.calls()).toEqual(['link-candidates', 'me', 'centers', 'join-requests'])
  })

  test('AW-11 gone: 목록에 있는데도 계속 거절되면 확인을 되풀이하지 않는다', async ({ page, server }) => {
    useRequests(server)
    server.always('link-candidates', accessDenied)
    await openAsHead(page, server, { path: `${LIST}/j2` })
    await expect(parts(page).review).toHaveText(`신청 검토${GONE}`)
    await page.waitForTimeout(300)
    expect(server.calls().slice(3)).toEqual([
      'join-requests', 'link-candidates', 'me', 'centers', 'join-requests', 'link-candidates',
    ])
  })

  test('권한을 잃은 뒤 검토를 열면 첫 화면으로 간다', async ({ page, server }) => {
    useRequests(server)
    server.always('classes', unavailable)
    await openAsCoach(page, server, ['schedule_read', 'application_manage'], { path: LIST })
    await expect(parts(page).rows).toHaveCount(3)
    server.next('link-candidates', accessDenied)
    server.always('centers', succeed<AdminCentersSuccess>([center('coach', ['schedule_read'])]))
    await row(page, '오예시').click()
    await expect(page).toHaveURL('/centers/c1/classes')
    await expect(page.getByRole('link', { name: '등록 신청' })).toHaveCount(0)
    await expectForgotten(page, 'j2')
  })

  test('신청자가 정보를 바꾸면 고른 것을 버리고 목록부터 다시 읽는다', async ({ page, server }) => {
    const requests = useRequests(server)
    await openAsHead(page, server, { path: LIST })
    await expect(parts(page).rows).toHaveCount(3)
    requests.put({ ...requestOf('j2'), name: '오바뀜', profileVersion: 'profile-j2-2' })
    server.forget()
    await row(page, '오예시').click()
    await expect(parts(page).name).toHaveText('오바뀜')
    await expect(parts(page).review).toContainText('새 회원으로 등록돼요.')
    await expect(row(page, '오바뀜')).toBeVisible()
    expect(server.calls()).toEqual(['link-candidates', 'join-requests', 'link-candidates'])
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(parts(page).name).toHaveText('오바뀜 회원을 승인했어요')
    expect(server.bodies('approve')).toMatchObject([{ review: 'review of profile-j2-2' }])
  })

  test('목록과 승인 방법이 계속 어긋나면 되풀이해 읽지 않고 읽지 못했다고 한다', async ({ page, server }) => {
    useRequests(server)
    server.always('link-candidates', succeed({ mode: 'new', candidates: [], review: 'r', profileVersion: 'other' }))
    await openReview(page, server, 'j2')
    await expect(parts(page).review.getByRole('alert')).toContainText('예전 기록을 확인하지 못했어요')
    await page.waitForTimeout(300)
    expect(server.calls().slice(3)).toEqual(['join-requests', 'link-candidates', 'join-requests', 'link-candidates'])
    await expect(parts(page).approve).toHaveAttribute('aria-disabled', 'true')
  })

  test('AW-11 suspended: 정지 센터의 직원은 보기만 하고 승인과 거절이 막힌다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2', (page, server, options) => openAsHead(page, server, { ...options, suspended: true }))
    const { approve, reject } = parts(page)
    for (const it of [approve, reject]) {
      await expect(it).toHaveAttribute('aria-disabled', 'true')
      await expect(it).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
      await it.click({ force: true })
    }
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await look(page, ALL_WIDTHS)
  })

  test('AW-11 suspended: 앱 관리자는 정지 센터에서도 사유 없이 승인하고 거절한다', async ({ page, server }) => {
    useRequests(server)
    await openAsAppAdminInCenter(page, server, { path: `${LIST}/j2`, suspended: true })
    await parts(page).approve.click()
    await expect(page.getByRole('dialog').getByRole('textbox')).toHaveCount(0)
    await press(page, '승인')
    await expect(parts(page).name).toHaveText('오예시 회원을 승인했어요')
    await row(page, '노샘플').click()
    await parts(page).reject.click()
    await expect(page.getByRole('dialog').getByRole('textbox')).toHaveCount(0)
    await press(page, '거절')
    await expect(page).toHaveURL(LIST)
    expect(Object.keys(server.bodies('approve')[0] as object).sort()).toEqual([
      'centerMemberId', 'confirmed', 'mode', 'previousSnapshotId', 'requestId', 'review',
    ])
    expect(server.bodies('reject')).toEqual([{ requestId: REQUEST_ID }])
  })
})

const NEW = { mode: 'new', centerMemberId: null, previousSnapshotId: null }
for (const [name, id, pick, way, body] of [
  ['new', 'j2', null, '새 회원으로 등록', NEW],
  [
    'reconnect',
    'j1',
    null,
    '연결이 끊긴 회원 다시 잇기',
    { mode: 'reconnect', centerMemberId: 'm4', previousSnapshotId: 'snapshot-m4' },
  ],
  [
    'restore에서 예전 기록',
    'j3',
    '예전 기록 2',
    '예전 기록 2에 잇기',
    { mode: 'restore', centerMemberId: 'm13', previousSnapshotId: 'snapshot-m13' },
  ],
  ['restore에서 새 회원', 'j3', '새 회원으로 등록', '새 회원으로 등록', NEW],
] as const) {
  test(`승인 경로 ${name}: 확인을 마쳐야 한 번 보내고 본문이 표와 같다`, async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, id)
    if (pick) await radio(page, pick).check()
    server.forget()
    await parts(page).approve.click()
    await expect(dialog(page, APPROVE)).toContainText(`승인 방법${way}`)
    if (body.mode === 'restore') {
      await press(page, '다음')
      await expect(dialog(page, HISTORY)).toContainText(`이을 기록${way}`)
      expect(server.calls()).toEqual([])
      await page.waitForTimeout(HAND_STOPS)
      await press(page, '이어서 승인')
    } else await press(page, '승인')
    await expect(parts(page).name).toHaveText(`${requestOf(id).name} 회원을 승인했어요`)
    expect(server.bodies('approve')).toEqual([
      { ...body, review: `review of profile-${id}-1`, confirmed: true, requestId: REQUEST_ID },
    ])
  })
}

test.describe('AW-11 승인과 거절', () => {
  test('AW-11 approve: 누구를 어떻게 승인하는지 보이고, 거듭 눌러도 한 번만 간다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    server.forget()
    await parts(page).approve.click()
    await expect(dialog(page, APPROVE)).toHaveText(
      `${APPROVE}신청자오예시010-0000-0201승인 방법새 회원으로 등록승인하면회원에게 등록 승인 알림이 가요.닫기승인`,
    )
    await look(page, ALL_WIDTHS)
    // 닫으면 아무것도 가지 않고 초점이 버튼으로 돌아온다.
    await press(page, '닫기')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(parts(page).approve).toBeFocused()
    expect(server.calls()).toEqual([])

    await parts(page).approve.click()
    const held = server.hold('approve')
    await drawn(dialog(page, APPROVE))
    await page.getByRole('dialog').getByRole('button', { name: '승인', exact: true }).evaluate((it: HTMLElement) => {
      it.click()
      it.click()
    })
    await held.arrived
    const running = page.getByRole('dialog').getByRole('button', { name: '승인하는 중' })
    await expect(running).toHaveAttribute('aria-busy', 'true')
    await running.click({ force: true })
    await page.keyboard.press('Escape')
    await expect(dialog(page, APPROVE)).toBeVisible()
    held.release()
    await expect(parts(page).name).toHaveText('오예시 회원을 승인했어요')
    expect(read(server, 'approve')).toBe(1)
  })

  test('AW-11 approve-history: 두 번째 확인을 닫으면 아무것도 가지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    await radio(page, '예전 기록 1').check()
    server.forget()
    for (const close of ['닫기 버튼', 'Esc']) {
      await parts(page).approve.click()
      await press(page, '다음')
      await expect(dialog(page, HISTORY)).toHaveText(
        `${HISTORY}신청자정보기010-0000-0108이을 기록예전 기록 1에 잇기한 번 더 확인해 주세요이 회원에게 예전 기록과 수강권이 보이게 돼요승인한 뒤에는 이 화면에서 되돌릴 수 없어요.닫기이어서 승인`,
      )
      await expect(dialog(page, APPROVE)).toHaveCount(0)
      if (close === 'Esc') await page.keyboard.press('Escape')
      else {
        await look(page, ALL_WIDTHS)
        await press(page, '닫기')
      }
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(parts(page).approve).toBeFocused()
      // 고른 것은 그대로다.
      await expect(radio(page, '예전 기록 1')).toBeChecked()
    }
    await page.waitForTimeout(300)
    expect(server.calls()).toEqual([])
  })

  test('AW-11 approve-history: "다음"을 두 번 누르거나 Enter를 누르고 있어도 두 번째 확인을 건너뛰지 않는다', async ({
    page,
    server,
  }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    await radio(page, '예전 기록 1').check()
    server.forget()
    await parts(page).approve.click()
    await drawn(dialog(page, APPROVE))
    await page.getByRole('dialog').getByRole('button', { name: '다음' }).dblclick()
    await expect(dialog(page, HISTORY)).toBeVisible()
    await page.waitForTimeout(700)
    await press(page, '닫기')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await parts(page).approve.click()
    await drawn(dialog(page, APPROVE))
    await page.getByRole('dialog').getByRole('button', { name: '다음' }).focus()
    // 두 번째 down부터는 누르고 있는 것(repeat)이다.
    for (let count = 0; count < 40; count += 1) {
      await page.keyboard.down('Enter')
      await page.waitForTimeout(30)
    }
    await page.keyboard.up('Enter')
    expect(server.calls()).toEqual([])
  })

  // 멈춘 시간, 둘째 누름까지의 간격. 마지막은 창이 바뀐 것을 보지 못한 채 다시 누른 것이다.
  for (const [frozen, gap] of [[600, 120], [1_000, 120], [1_600, 1_250]] as const) {
    test(`AW-11 approve-history: 화면이 ${frozen}ms 멈춘 사이 "다음"을 ${gap}ms 뒤에 또 눌러도 승인을 보내지 않는다`, async ({
      page,
      server,
    }) => {
      useRequests(server)
      await openReview(page, server, 'j3')
      await radio(page, '예전 기록 1').check()
      server.forget()
      await parts(page).approve.click()
      await drawn(dialog(page, APPROVE))
      const box = (await page.getByRole('dialog').getByRole('button', { name: '다음' }).boundingBox())!
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(x, y)
      const clicks = await page.evaluateHandle((frozen) => {
        const clicks: { pressed: number; handled: number }[] = []
        // 창의 틀이 막은 누름은 여기까지 오지 않으므로 먼저 적는다.
        addEventListener('click', ({ timeStamp }) => clicks.push({ pressed: timeStamp, handled: performance.now() }), true)
        // 화면이 처리한 바로 뒤에 멈춘다.
        addEventListener('click', () => {
          const until = performance.now() + frozen
          while (clicks.length === 1 && performance.now() < until);
        })
        return clicks
      }, frozen)
      // 멈춘 동안에는 답이 없으므로 기다리지 않고 이어 누른다.
      const first = page.mouse.click(x, y)
      await new Promise((resolve) => setTimeout(resolve, gap))
      await Promise.all([first, page.mouse.click(x, y)])
      await expect(dialog(page, HISTORY)).toBeVisible()
      const [one, two] = await clicks.jsonValue()
      expect(two!.pressed - one!.pressed).toBeLessThan(frozen)
      expect(two!.handled - one!.handled).toBeGreaterThanOrEqual(frozen)
      await page.waitForTimeout(HAND_STOPS)
      expect(server.calls()).toEqual([])
      // 손을 멈췄다 누르면 보낸다.
      await press(page, '이어서 승인')
      await expect(parts(page).name).toHaveText('정보기 회원을 승인했어요')
      expect(read(server, 'approve')).toBe(1)
    })
  }

  test('AW-11 approve-history: 둘째 창은 나온 지 0.7초 뒤에 눌러도 받지 않고, 1초 넘게 멈췄다 누르면 보낸다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    await radio(page, '예전 기록 1').check()
    server.forget()
    await parts(page).approve.click()
    await press(page, '다음')
    await expect(dialog(page, HISTORY)).toBeVisible()
    // 창의 틀은 0.5초가 지나면 받는다. 이 창만 1초를 센다(holdUntilShown).
    await page.waitForTimeout(700)
    await press(page, '이어서 승인')
    await page.waitForTimeout(HAND_STOPS)
    expect(server.calls()).toEqual([])
    await press(page, '이어서 승인')
    await expect(parts(page).name).toHaveText('정보기 회원을 승인했어요')
    expect(read(server, 'approve')).toBe(1)
  })

  test('AW-11 approve-history: 새 창을 그리는 사이에만 화면이 멈춰도 보지 못한 창의 승인을 보내지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    await radio(page, '예전 기록 1').check()
    server.forget()
    await parts(page).approve.click()
    await drawn(dialog(page, APPROVE))
    const box = (await page.getByRole('dialog').getByRole('button', { name: '다음' }).boundingBox())!
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await page.mouse.move(x, y)
    const clicks = await page.evaluateHandle(() => {
      const clicks: { pressed: number; handled: number }[] = []
      // 창의 틀이 막은 누름은 여기까지 오지 않으므로 먼저 적는다.
      addEventListener('click', ({ timeStamp }) => clicks.push({ pressed: timeStamp, handled: performance.now() }), true)
      addEventListener('click', () => {
        if (clicks.length > 1) return
        // 앱이 누름을 처리하며 부른 것의 뒤에 불린다. 새 창을 그리기 바로 앞이다.
        requestAnimationFrame(() => {
          const until = performance.now() + 1_600
          while (performance.now() < until);
        })
      })
      return clicks
    })
    const first = page.mouse.click(x, y)
    await new Promise((resolve) => setTimeout(resolve, 1_280))
    await Promise.all([first, page.mouse.click(x, y)])
    await expect(dialog(page, HISTORY)).toBeVisible()
    const [one, two] = await clicks.jsonValue()
    // 1초 넘게 쉬었다 눌렀지만 아직 창이 보이지 않았다.
    expect(two!.pressed - one!.pressed).toBeGreaterThan(1_000)
    expect(two!.pressed - one!.pressed).toBeLessThan(1_600)
    expect(two!.handled - one!.handled).toBeGreaterThanOrEqual(1_600)
    await page.waitForTimeout(HAND_STOPS)
    expect(server.calls()).toEqual([])
    await press(page, '이어서 승인')
    await expect(parts(page).name).toHaveText('정보기 회원을 승인했어요')
    expect(read(server, 'approve')).toBe(1)
  })

  test('AW-11 approve-history: 누른 때를 알 수 없는 누르기(화면 읽기 프로그램)도 멈춘 뒤 이어지면 받지 않는다', async ({
    page,
    server,
  }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    await radio(page, '예전 기록 1').check()
    server.forget()
    await parts(page).approve.click()
    await drawn(dialog(page, APPROVE))
    await dialog(page, APPROVE).evaluate(async () => {
      const find = (name: string) =>
        [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find((it) => it.textContent === name)
      find('다음')!.click()
      while (!find('이어서 승인')) await Promise.resolve()
      const until = performance.now() + 1_200
      while (performance.now() < until);
      find('이어서 승인')!.click()
    })
    await expect(dialog(page, HISTORY)).toBeVisible()
    await page.waitForTimeout(300)
    expect(server.calls()).toEqual([])
  })

  test('AW-11 approve-changed: 그사이 바뀌었으면 돌아간 뒤 고른 것을 버리고 목록과 후보를 다시 읽는다', async ({
    page,
    server,
  }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    await radio(page, '예전 기록 1').check()
    await parts(page).approve.click()
    await press(page, '다음')
    await page.waitForTimeout(HAND_STOPS)
    server.next('approve', stateChanged)
    server.forget()
    await press(page, '이어서 승인')
    await expect(page.getByRole('alert')).toHaveText(CHANGED)
    // 정지부터 확인한다. 돌아가기 전에는 다시 읽지 않는다.
    expect(server.calls()).toEqual(['approve', 'centers'])
    await expect(page.getByRole('dialog').getByRole('button', { name: '이어서 승인' })).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await press(page, '돌아가기')
    await expect(page.getByRole('radio')).toHaveCount(3)
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(parts(page).name).toBeFocused()
    expect(server.calls()).toEqual(['approve', 'centers', 'join-requests', 'link-candidates'])
    expect(server.bodies('approve')).toHaveLength(1)
  })

  test('승인이 그사이 사라진 신청이라 거절되면 돌아간 뒤 볼 수 없다고 알린다', async ({ page, server }) => {
    const requests = useRequests(server)
    await openReview(page, server, 'j2')
    await parts(page).approve.click()
    requests.remove('j2')
    await press(page, '승인')
    await expect(page.getByRole('alert')).toHaveText(CHANGED)
    await press(page, '돌아가기')
    await expect(parts(page).review).toHaveText(`신청 검토${GONE}`)
    await expect(parts(page).name).toBeFocused()
    await expect(parts(page).rows).toHaveCount(2)
  })

  test('승인하는 사이 센터가 정지되면 바뀐 신청이라고 하지 않고 두 버튼을 막는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    server.next('approve', stateChanged)
    server.always('centers', succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended' }]))
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(page.getByRole('alert')).toHaveText(
      '그사이 센터가 정지됐어요승인하지 않았어요. 정지가 풀리면 다시 승인해 주세요.',
    )
    await press(page, '돌아가기')
    await expect(parts(page).approve).toHaveAttribute('aria-disabled', 'true')
    await expect(parts(page).reject).toHaveAttribute('aria-disabled', 'true')
    await expect(parts(page).name).toHaveText('오예시')
  })

  test('정지됐는지 모르면 창을 닫아도 두 버튼을 막고, 다시 확인한 뒤 새로 읽는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    server.next('reject', stateChanged)
    server.next('centers', unavailable)
    await parts(page).reject.click()
    await press(page, '거절')
    await expect(page.getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요거절하지 않았어요.')
    await press(page, '돌아가기')
    const { approve, reject: rejectButton, review } = parts(page)
    for (const it of [approve, rejectButton]) await expect(it).toHaveAttribute('aria-disabled', 'true')
    server.forget()
    await review.getByRole('button', { name: '다시 확인' }).click()
    await expect(review.getByRole('alert')).toHaveText(
      '그사이 신청이 바뀌었어요처리하지 않았어요. 내용을 확인하고 다시 골라 주세요.',
    )
    await look(page, ALL_WIDTHS)
    for (const it of [approve, rejectButton]) await expect(it).not.toHaveAttribute('aria-disabled')
    expect(server.calls()).toEqual(['centers', 'join-requests', 'link-candidates'])
  })

  test('승인이 권한으로 거절되면 권한을 다시 확인하고 목록으로 간다', async ({ page, server }) => {
    const requests = useRequests(server)
    await openReview(page, server, 'j3')
    await button(page, '예전 기록 1의 예전 정보 보기').click()
    await expect(parts(page).review).toContainText('성별남')
    await radio(page, '새 회원으로 등록').check()
    requests.remove('j3')
    server.next('approve', accessDenied)
    server.forget()
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(page).toHaveURL(LIST)
    await expect(toast(page, '신청을 처리할 수 없어 목록으로 돌아왔어요')).toBeVisible()
    await expect(parts(page).rows).toHaveCount(2)
    await expectForgotten(page, 'j3')
    expect(server.calls()).toEqual(['approve', 'me', 'centers', 'join-requests'])
  })

  test('AW-11 approve-unknown: 결과를 모르면 다시 보내지 않고, 목록에서 사라져도 승인됐다고 하지 않는다', async ({
    page,
    server,
  }) => {
    const requests = useRequests(server)
    await openReview(page, server, 'j2')
    server.next('approve', disconnect)
    server.always('commandResult', UNKNOWN)
    server.forget()
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(page.getByRole('alert')).toHaveText(
      '승인됐는지 확인하지 못했어요다시 승인하지 마세요. 등록 신청과 회원 목록을 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    await expect(page.getByRole('dialog').getByRole('button', { name: '승인', exact: true })).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    expect(server.bodies('commandResult')).toEqual([
      {
        operation: 'approve_join',
        centerId: 'c1',
        input: { joinRequestId: 'j2', ...NEW, review: 'review of profile-j2-1', confirmed: true },
        requestId: (server.bodies('approve')[0] as { requestId: string }).requestId,
      },
    ])
    await press(page, '돌아가기')
    // 같은 동작만 막힌다.
    const { approve, reject: rejectButton, review } = parts(page)
    await expect(review.getByRole('alert')).toHaveText('승인됐는지 확인하지 못했어요. 다시 승인하지 마세요.')
    await expect(approve).toHaveAttribute('aria-disabled', 'true')
    expect(await why(page)).toBe('승인됐는지 확인하지 못했어요. 다시 승인하지 마세요.')
    await expect(rejectButton).not.toHaveAttribute('aria-disabled')
    await look(page, ALL_WIDTHS)
    // 다른 신청은 막히지 않고, 다녀와도 남는다.
    await row(page, '노샘플').click()
    await expect(approve).not.toHaveAttribute('aria-disabled')
    await row(page, '오예시').click()
    await expect(approve).toHaveAttribute('aria-disabled', 'true')
    // 승인 방법까지 읽은 뒤에 지운다. 읽는 중에 지우면 거절되어 화면이 스스로 다시 읽는다.
    await expect(review).toContainText('새 회원으로 등록돼요.')

    const saidDone = await watchFor(page, '회원을 승인했어요')
    requests.remove('j2')
    await parts(page).reload.click()
    await expect(parts(page).rows).toHaveCount(2)
    await expect(review).toHaveText(
      '신청 검토승인됐는지 확인하지 못했어요다시 승인하지 마세요. 등록 신청과 회원 목록을 확인해 주세요.계속 확인되지 않으면 운영자에게 문의해 주세요.등록 신청 목록으로',
    )
    await expect(parts(page).name).toBeFocused()
    await look(page, ALL_WIDTHS)
    expect(await saidDone()).toBe(0)
    expect(read(server, 'approve')).toBe(1)
  })

  for (const [width, height] of SIZES) {
    test(`${width}x${height}: 결과를 모르거나 정지됐는지 모르는 채 창을 닫아도 막힌 이유가 화면 안에 있다`, async ({ page, server }) => {
      useRequests(server)
      await page.setViewportSize({ width, height })
      const askOld = async (id: string) => {
        await openReview(page, server, id)
        await page.getByRole('radio').first().check()
        await button(page, '예전 기록 1의 예전 정보 보기').click()
        await expect(parts(page).review).toContainText('성별남')
        await parts(page).approve.click()
        await press(page, '다음')
        await expect(dialog(page, HISTORY)).toBeVisible()
        await page.waitForTimeout(HAND_STOPS)
      }
      await askOld('j3')
      server.next('approve', stateChanged)
      server.next('centers', unavailable)
      await press(page, '이어서 승인')
      await expect(page.getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
      await press(page, '돌아가기')
      await expectReasonInView(page, '센터 상태를 확인하지 못했어요. 승인하지 않았어요. 센터 상태를 다시 확인해 주세요.')

      server.always('commandResult', UNKNOWN)
      await askOld('j3')
      server.next('approve', disconnect)
      await press(page, '이어서 승인')
      await expect(page.getByRole('alert')).toContainText('승인됐는지 확인하지 못했어요')
      await press(page, '돌아가기')
      await expectReasonInView(page, '승인됐는지 확인하지 못했어요. 다시 승인하지 마세요.')

      server.next('reject', disconnect)
      await parts(page).reject.click()
      await press(page, '거절')
      await expect(page.getByRole('alert')).toContainText('거절됐는지 확인하지 못했어요')
      await press(page, '돌아가기')
      await expectReasonInView(
        page,
        '승인됐는지 확인하지 못했어요. 다시 승인하지 마세요. 거절됐는지 확인하지 못했어요. 다시 거절하지 마세요.',
      )
    })
  }

  test('승인 방법을 읽는 동안에는 실행 줄이 화면에 붙었다 사라지지 않는다', async ({ page, server }) => {
    useRequests(server)
    const stuck = await watchBarSticking(page)
    const held = server.hold('link-candidates')
    await openAsHead(page, server, { path: `${LIST}/j2` })
    await held.arrived
    await expect(parts(page).approve).toHaveAccessibleDescription('승인 방법을 확인한 뒤 승인할 수 있어요.')
    held.release()
    await expect(parts(page).approve).not.toHaveAttribute('aria-disabled')
    expect(await stuck()).toBe(false)
  })

  for (const [width, height] of SIZES) {
    test(`${width}x${height}: 승인 방법을 고르기 전에 막힌 승인을 눌러도 화면이 움직이지 않고 이유가 보인다`, async ({ page, server }) => {
      useRequests(server)
      await page.setViewportSize({ width, height })
      await openReview(page, server, 'j3')
      await expectReasonStays(page, '이어 줄 기록이나 새 회원으로 등록을 골라야 승인할 수 있어요.', parts(page).approve)
    })
  }

  test('승인의 결과를 모르는 창은 그사이 신청이 목록에서 빠져도 그대로 있다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    // 서버는 처리했지만 답이 끊겼다.
    server.next('approve', disconnect)
    server.next('commandResult', UNKNOWN)
    const requests = useRequests(server, REQUESTS.slice(0, 1))
    await parts(page).approve.click()
    await press(page, '승인')
    // 창이 열려 있어 목록은 역할로 찾지 못한다.
    await expect(page.locator('main li')).toHaveCount(1)
    await expect(dialog(page, APPROVE)).toContainText('신청자오예시010-0000-0201')
    await expect(page.getByRole('alert')).toContainText('승인됐는지 확인하지 못했어요')
    requests.remove('j1')
    await press(page, '돌아가기')
    await expect(parts(page).review).toContainText('신청 검토승인됐는지 확인하지 못했어요')
    await expect(parts(page).name).toBeFocused()
  })

  test('응답은 끊겼지만 물어보니 끝났으면 승인을 마친 것으로 보인다', async ({ page, server }) => {
    const requests = useRequests(server)
    await openReview(page, server, 'j2')
    server.next('approve', disconnect)
    server.next('commandResult', requestDone('j2'))
    await parts(page).approve.click()
    requests.remove('j2')
    await press(page, '승인')
    await expect(parts(page).name).toHaveText('오예시 회원을 승인했어요')
    expect(read(server, 'approve')).toBe(1)
  })

  test('AW-11 approved: 회원 상세로 갈 수 있고 목록과 메뉴의 건수가 줄어든다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    const { rail } = menus(page)
    await expect(rail.getByRole('img', { name: '처리 대기 3건' })).toBeVisible()
    server.forget()
    const held = server.hold('link')
    await parts(page).approve.click()
    await press(page, '승인')
    await held.arrived
    const { name, review, rows } = parts(page)
    await expect(name).toHaveText('오예시 회원을 승인했어요')
    await expect(name).toBeFocused()
    const go = review.getByRole('button', { name: '회원 상세로 가기' })
    await expect(go).toHaveAttribute('aria-busy', 'true')
    held.release()
    await expect(review).toHaveText('오예시 회원을 승인했어요회원에게 등록 승인 알림이 가요.회원 상세로 가기등록 신청 목록으로')
    await expect(rows).toHaveCount(2)
    await expect(rail.getByRole('img', { name: '처리 대기 2건' })).toBeVisible()
    expect(server.calls().toSorted()).toEqual(['approve', 'join-requests', 'link'])
    await look(page, ALL_WIDTHS)
    await review.getByRole('link', { name: '회원 상세로 가기' }).click()
    await expect(page).toHaveURL('/centers/c1/members/m7')
    await expect(page.getByRole('heading', { name: '이샘플' })).toBeVisible()
  })

  test('AW-11 approved: 회원 조회 권한이 없는 코치는 목록으로만 가고 회원을 묻지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2', (page, server, options) =>
      openAsCoach(page, server, ['application_manage'], options),
    )
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(parts(page).review).toHaveText('오예시 회원을 승인했어요회원에게 등록 승인 알림이 가요.등록 신청 목록으로')
    await parts(page).review.getByRole('link', { name: '등록 신청 목록으로' }).click()
    await expect(page).toHaveURL(LIST)
    expect(server.calls()).not.toContain('link')
  })

  test('AW-11 approved: 승인한 회원을 찾지 못해도 승인을 취소로 보지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    server.next('link', unavailable)
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(parts(page).review).toHaveText(
      '오예시 회원을 승인했어요회원에게 등록 승인 알림이 가요.회원은 회원 목록에서 찾아 주세요.등록 신청 목록으로',
    )
    await look(page, ALL_WIDTHS)

    await row(page, '노샘플').click()
    server.next('link', accessDenied)
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(toast(page, '승인은 끝났어요. 회원은 회원 목록에서 찾아 주세요.')).toBeVisible()
    await expect(page).toHaveURL(LIST)
    await expect(parts(page).rows).toHaveCount(1)
  })

  test('AW-11 reject: 목록으로 가고, 뒤로 가거나 주소로 다시 열어도 신청자의 정보가 없다', async ({ page, server }) => {
    useRequests(server)
    await openAsHead(page, server, { path: LIST })
    await row(page, '오예시').click()
    await parts(page).reject.click()
    await expect(dialog(page, REJECT)).toHaveText(
      `${REJECT}신청자오예시010-0000-0201거절하면신청자 정보를 더 볼 수 없어요.회원에게 등록 거절 알림이 가요. 알림에 사유는 없어요.닫기거절`,
    )
    await look(page, ALL_WIDTHS)
    // 새 목록이 늦게 와도 앞의 목록에 남지 않는다.
    const held = server.hold('join-requests')
    server.forget()
    await page.getByRole('dialog').getByRole('button', { name: '거절', exact: true }).dblclick()
    await held.arrived
    await expect(toast(page, '등록 신청을 거절했어요')).toBeVisible()
    await expect(page).toHaveURL(LIST)
    await expect(parts(page).title).toBeFocused()
    await expectForgotten(page, 'j2')
    held.release()
    await expect(parts(page).rows).toHaveCount(2)
    await expect(menus(page).rail.getByRole('img', { name: '처리 대기 2건' })).toBeVisible()
    expect(server.bodies('reject')).toEqual([{ requestId: REQUEST_ID }])

    const seen = await watchFor(page, '오예시')
    await page.goBack()
    await expectForgotten(page, 'j2')
    await move(page, `${LIST}/j2`)
    await expect(parts(page).review).toHaveText(`신청 검토${FINISHED}`)
    await expectForgotten(page, 'j2')
    await look(page, ALL_WIDTHS)
    expect(await seen()).toBe(0)
    expect(server.calls()).not.toContain('link-candidates')
  })

  test('승인한 신청을 다시 열면 남이 처리했다고 하지 않고, 남이 처리한 신청은 그대로 말한다', async ({ page, server }) => {
    const requests = useRequests(server)
    await openReview(page, server, 'j2')
    await parts(page).approve.click()
    await press(page, '승인')
    await parts(page).review.getByRole('link', { name: '회원 상세로 가기' }).click()
    await expect(page.getByRole('heading', { name: '이샘플' })).toBeVisible()
    await page.goBack()
    await expect(parts(page).review).toHaveText(`신청 검토${FINISHED}`)
    await expectForgotten(page, 'j2')

    // 다른 신청에 다녀와도 같다.
    await row(page, '노샘플').click()
    await expect(parts(page).name).toHaveText('노샘플')
    await page.goBack()
    await expect(parts(page).review).toHaveText(`신청 검토${FINISHED}`)

    requests.remove('j1')
    await row(page, '노샘플').click()
    await expect(parts(page).review).toHaveText(`신청 검토${GONE}`)
  })

  test('같은 탭에서 다른 계정으로 로그인하면 앞 계정이 끝낸 신청을 자기가 마쳤다고 하지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(parts(page).name).toHaveText('오예시 회원을 승인했어요')
    const openAgain = async (account: Account) => {
      server.use(account)
      await logOut(page)
      await loginId(page).fill(account.loginId)
      await password(page).fill(PASSWORD)
      await button(page, '로그인').click()
      await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
      await move(page, `${LIST}/j2`)
    }
    await openAgain({ ...HEAD, accountId: 'account-other', loginId: 'example-other' })
    await expect(parts(page).review).toHaveText(`신청 검토${GONE}`)
    // 처리한 계정으로 돌아오면 자기가 마친 것이다.
    await openAgain(HEAD)
    await expect(parts(page).review).toHaveText(`신청 검토${FINISHED}`)
  })

  for (const [verb, name, done] of [
    ['승인', 'approve', '등록 신청을 승인했어요. 회원에게 알림이 가요.'],
    ['거절', 'reject', '등록 신청을 거절했어요'],
  ] as const) {
    test(`${verb}의 결과를 모르는 채 머물다 끝난 것을 알면 알림과 검토 자리의 말이 어긋나지 않는다`, async ({ page, server }) => {
      const requests = useRequests(server)
      await openReview(page, server, 'j2')
      server.next(name, disconnect)
      server.always('commandResult', disconnect)
      await parts(page)[name].click()
      await drawn(page.getByRole('dialog'))
      await holdClock(page)
      await press(page, verb)
      await passUntil(page, () => server.bodies('commandResult'), 6)
      await expect(page.getByRole('alert')).toContainText(`${verb}됐는지 확인하지 못했어요`)
      await page.clock.resume()
      await press(page, '돌아가기')
      requests.remove('j2')
      await button(page, '등록 신청 다시 읽기').click()
      await expect(parts(page).rows).toHaveCount(2)
      // 아직 결과를 모른다.
      await expect(parts(page).review).toContainText(`신청 검토${verb}됐는지 확인하지 못했어요`)
      const [saidGone, saidFinished] = [await watchFor(page, '더 볼 수 없어요'), await watchFor(page, '처리를 마친 신청')]
      expect(await saidFinished()).toBe(0)
      server.always('commandResult', requestDone('j2'))
      await page.evaluate(() => dispatchEvent(new Event('online')))
      await expect(toast(page, `01-11(월) 21:14 신청 · ${done}`)).toBeVisible()
      await expect(parts(page).review).toHaveText(`신청 검토${FINISHED}`)
      await expectForgotten(page, 'j2')
      expect(await saidGone()).toBe(0)
      expect(read(server, name)).toBe(1)
    })
  }

  test('거절하는 동안 화면을 떠나도 끝나면 신청자의 정보를 지운다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    const held = server.hold('reject')
    await parts(page).reject.click()
    await press(page, '거절')
    await held.arrived
    await move(page, '/centers/c1/members')
    // 처리 중에 나가는지 묻는다.
    await page.getByRole('dialog').last().getByRole('button', { name: '나가기' }).click()
    await expect(page.getByRole('heading', { name: '회원 목록' })).toBeVisible()
    held.release()
    await expect.poll(() => leftInMemory(page)).not.toContain('오예시')
    await expect(menus(page).rail.getByRole('img', { name: '처리 대기 2건' })).toBeVisible()
  })

  test('AW-11 reject-error: 일시 장애면 거절하지 않았다고 알리고 같은 요청으로 다시 시도한다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    await parts(page).reject.click()
    await drawn(page.getByRole('dialog'))
    await holdClock(page)
    server.next('reject', unavailable, unavailable, unavailable)
    await press(page, '거절')
    await passUntil(page, () => server.bodies('reject'), 3)
    await expect(page.getByRole('alert')).toHaveText(
      '잠시 문제가 생겼어요거절하지 않았어요. 잠시 뒤 다시 시도해 주세요.',
    )
    await page.clock.resume()
    await look(page, ALL_WIDTHS)
    await press(page, '다시 시도')
    await expect(page).toHaveURL(LIST)
    expect(new Set(server.bodies('reject').map((it) => JSON.stringify(it))).size).toBe(1)
  })

  test('거절의 결과를 모르면 거절만 막고, 남은 신청을 다시 검토할 수 있다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    server.next('reject', disconnect)
    server.always('commandResult', UNKNOWN)
    await parts(page).reject.click()
    await press(page, '거절')
    await expect(page.getByRole('alert')).toHaveText(
      '거절됐는지 확인하지 못했어요다시 거절하지 마세요. 등록 신청 목록에 이 신청이 남아 있는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.',
    )
    await press(page, '돌아가기')
    await expect(parts(page).review.getByRole('alert')).toHaveText('거절됐는지 확인하지 못했어요. 다시 거절하지 마세요.')
    await expect(parts(page).reject).toHaveAttribute('aria-disabled', 'true')
    await expect(parts(page).approve).not.toHaveAttribute('aria-disabled')
    expect(server.bodies('commandResult')).toEqual([
      {
        operation: 'reject_join',
        centerId: 'c1',
        input: { joinRequestId: 'j2' },
        requestId: (server.bodies('reject')[0] as { requestId: string }).requestId,
      },
    ])
  })

  test('거절된 뒤 신청이 남아 있으면 다시 검토한다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    server.next('reject', stateChanged)
    await parts(page).reject.click()
    await press(page, '거절')
    await expect(page.getByRole('alert')).toHaveText(CHANGED)
    server.forget()
    await press(page, '돌아가기')
    await expect(parts(page).approve).not.toHaveAttribute('aria-disabled')
    await expect(parts(page).name).toHaveText('오예시')
    expect(server.calls()).toEqual(['join-requests', 'link-candidates'])
  })
})

test.describe('신청자의 정보가 남지 않는다', () => {
  test('로그아웃하면 화면과 캐시에 없고, 다시 로그인해도 앞의 것이 보이지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j3')
    await button(page, '예전 기록 1의 예전 정보 보기').click()
    await expect(parts(page).review).toContainText('성별남')
    await logOut(page)
    await expect(page.getByLabel('아이디')).toBeVisible()
    await expectForgotten(page, 'j3')
  })

  test('처리 중에 로그아웃해도 신청자의 이름과 번호는 남지 않는다', async ({ page, server }) => {
    useRequests(server)
    await openReview(page, server, 'j2')
    server.next('approve', disconnect)
    server.always('commandResult', UNKNOWN)
    await parts(page).approve.click()
    await press(page, '승인')
    await expect(page.getByRole('alert')).toContainText('승인됐는지 확인하지 못했어요')
    await press(page, '돌아가기')
    await logOut(page)
    await expect(page.getByLabel('아이디')).toBeVisible()
    await expectForgotten(page, 'j2')
    // 다시 로그인해 끝난 것을 알면 이름 대신 신청한 때로 알린다.
    server.always('commandResult', requestDone('j2'))
    server.use(HEAD)
    server.always('classes', unavailable)
    await page.getByLabel('아이디').fill('example-head')
    await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD)
    await button(page, '로그인').click()
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await expect.poll(() => read(server, 'commandResult')).toBeGreaterThan(1)
    await expect(page.locator('body')).not.toContainText('오예시')
  })

  test('센터를 바꾸면 화면과 캐시에 없고, 앞 센터의 건수도 사라진다', async ({ page, server }) => {
    useRequests(server)
    server.always('classes', unavailable)
    await openAsAppAdminInCenter(page, server, { path: `${LIST}/j3` })
    await expect(page.getByRole('radio')).toHaveCount(3)
    await expect(menus(page).rail.getByRole('img', { name: '처리 대기 3건' })).toBeVisible()
    const held = server.hold('pending-count')
    const list = await openSwitch(page, staffCenter('c1'))
    await list.getByRole('button', { name: '가상 센터 c2' }).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    await held.arrived
    await expect(page.getByRole('img', { name: /처리 대기/ })).toHaveCount(0)
    await expectForgotten(page, 'j3')
    held.release()
  })
})

test.describe('메뉴의 대기 건수', () => {
  test('회원 아이콘, 하위 메뉴, 옆 메뉴, 휴대폰 탭에 같은 값이 보이고 센터에 들어올 때 한 번 묻는다', async ({
    page,
    server,
  }) => {
    useRequests(server)
    await openAsHead(page, server, { path: '/centers/c1/members' })
    const { rail, subNav, tabBar, drawer, drawerButton } = menus(page)
    const waiting = { name: '처리 대기 3건' }
    await expect(rail.getByRole('link', { name: '회원' }).getByRole('img', waiting)).toHaveText('3')
    await expect(subNav.getByRole('link', { name: '등록 신청' }).getByRole('img', waiting)).toHaveText('3')
    await expect(page.getByRole('img', { name: /처리 대기/ })).toHaveCount(2)
    await look(page, ALL_WIDTHS)
    await resize(page, 768)
    await drawerButton.click()
    await expect(drawer.getByRole('link', { name: '등록 신청' }).getByRole('img', waiting)).toHaveText('3')
    await look(page, [768])
    await page.keyboard.press('Escape')
    await resize(page, 360)
    await expect(tabBar.getByRole('link', { name: '등록 신청' }).getByRole('img', waiting)).toHaveText('3')
    await expect(page.getByRole('img', { name: /처리 대기/ })).toHaveCount(1)
    // 다른 화면으로 옮기거나 전체를 열어도 다시 묻지 않는다.
    await tabBar.getByRole('link', { name: '전체' }).click()
    await expect(page.getByRole('heading', { name: '전체' })).toBeVisible()
    expect(server.pendingCounts()).toBe(1)
  })

  test('목록을 읽으면 그 건수로 맞추고 따로 묻지 않는다', async ({ page, server }) => {
    const requests = useRequests(server)
    await openAsHead(page, server, { path: LIST })
    const { rail } = menus(page)
    await expect(rail.getByRole('img', { name: '처리 대기 3건' })).toBeVisible()
    requests.put({ ...requestOf('j2'), joinRequestId: 'j4', name: '한더함' })
    await button(page, '등록 신청 다시 읽기').click()
    await expect(parts(page).rows).toHaveCount(4)
    await expect(rail.getByRole('img', { name: '처리 대기 4건' })).toBeVisible()
    // 검색해도 메뉴의 건수는 전체다.
    await parts(page).search.fill('한더함')
    await expect(parts(page).count).toHaveText('1건')
    await expect(rail.getByRole('img', { name: '처리 대기 4건' })).toBeVisible()
    expect(server.pendingCounts()).toBe(1)
  })

  test('읽지 못하면 숫자만 없고 화면과 메뉴는 그대로다', async ({ page, server }) => {
    useRequests(server)
    server.next('pending-count', unavailable)
    await openAsHead(page, server, { path: '/centers/c1/members' })
    await expect(page.getByText('10명', { exact: true })).toBeVisible()
    await expect.poll(server.pendingCounts).toBe(1)
    await expect(page.getByRole('img', { name: /처리 대기/ })).toHaveCount(0)
    await menus(page).subNav.getByRole('link', { name: '등록 신청' }).click()
    await expect(parts(page).rows).toHaveCount(3)
    await expect(menus(page).rail.getByRole('img', { name: '처리 대기 3건' })).toBeVisible()
  })

  test('건수가 권한으로 거절되면 권한을 한 번 다시 확인하고 되풀이하지 않는다', async ({ page, server }) => {
    useRequests(server)
    server.always('classes', unavailable)
    server.always('pending-count', accessDenied)
    await openAsHead(page, server)
    await expect.poll(() => read(server, 'me')).toBe(2)
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    await page.waitForTimeout(300)
    expect(read(server, 'me')).toBe(2)
    expect(server.pendingCounts()).toBe(2)
    await expect(page.getByRole('img', { name: /처리 대기/ })).toHaveCount(0)
  })
})
