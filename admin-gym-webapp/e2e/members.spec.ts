import type { Page } from '@playwright/test'
import type { StaffPermissions } from '../../contracts/generated/admin/types.gen.js'
import { disconnect, HEAD, notOurs, reject, type FakeAuth } from './fake/auth'
import { openSwitch, staffCenter } from './fake/centers'
import { checkBeforeAddress, menus, move, STILL_CHECKING, watchFor } from './fake/frame'
import { button } from './fake/login'
import { booking, crowd, LONG_NAMES, monthPass, parts, pass, PEOPLE, personOf, TODAY, useMembers } from './fake/members'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

test.use({ workScreens: true })

const LIST = '/centers/c1/members'
const DETAIL = `${LIST}/m6`
const PICK = '회원을 골라 주세요목록에서 고르면 여기에 상세가 보여요.'
const NONE = '조건에 맞는 회원이 없어요이름, 번호, 상태를 다시 확인해 주세요.'
const NOBODY = '아직 등록된 회원이 없어요등록 신청을 승인하면 여기에 보여요.'
const LOADING = '회원 목록을 불러오고 있어요'
const FAILED = '회원 목록을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도'
const DETAIL_LOADING = '회원 정보를 불러오고 있어요'
const DETAIL_FAILED = '회원 정보를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도'
const STALE = '새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도'
const DENIED = '볼 수 없는 화면이에요지금 계정으로 쓸 수 있는 첫 화면으로 가 주세요.첫 화면으로 가기'

const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const accessDenied = reject(403, 'ACCESS_DENIED')

const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })
const row = (page: Page, name: string) => parts(page).list.getByRole('link', { name })
/** 상세가 거절돼 목록으로 돌아온 까닭. 결과 알림으로 나온다. */
const RETURNED = '회원 정보를 볼 수 없어 목록으로 돌아왔어요'
const WORK_CHANGED = '맡은 업무가 바뀌어 첫 화면으로 왔어요'
const toast = (page: Page) => page.getByRole('status').filter({ hasText: RETURNED })
/** 보낸 조회의 답이 모두 화면에 닿을 때까지 기다린다. */
const settled = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        async (query) => ((await import(query)) as typeof import('../src/lib/query')).queryClient.isFetching(),
        '/src/lib/query.ts',
      ),
    )
    .toBe(0)

/** 한글 입력기. compose는 조합하는 글자를 바꾸고, finish는 그 글자로 조합을 끝낸다. */
async function openIme(page: Page) {
  const keyboard = await page.context().newCDPSession(page)
  return {
    compose: (text: string) =>
      keyboard.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
    finish: (text: string) => keyboard.send('Input.insertText', { text }),
  }
}

/** 수업 상세로 가는 것까지만 보는 시험이 쓴다. 수업의 내용은 classes.spec.ts가 본다. */
function leaveClassUnread(server: FakeAuth) {
  server.always('classes', unavailable)
  server.always('roster', unavailable)
}

const back = (page: Page) => page.getByRole('link', { name: '회원 목록으로' })

test.describe('AW-12 회원 목록', () => {
  test('AW-12 none: 등록된 회원을 서버 순서로 보이고 상세 자리에는 안내를 둔다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { rows, count, detail, status } = parts(page)
    await expect(rows).toHaveText([
      '강예시010-0000-0101 · 1990-01-15등록됨',
      '김가상010-0000-0102 · 1988-03-12등록됨',
      '김가상010-0000-0103 · 1995-07-02등록됨',
      '서보기010-0000-0105 · 1985-05-21등록됨',
      '알렉산드라 마리아 가상로바010-0000-0106 · 1993-09-08등록됨',
      '이샘플010-0000-0107 · 1997-02-14등록됨',
      '최가상010-0000-0109 · 2000-06-25등록됨',
      '한예제010-0000-0110 · 1991-08-17등록됨',
      '허보기010-0000-0111 · 1986-04-09등록됨',
      '황보샘플010-0000-0112 · 1998-10-28등록됨',
    ])
    await expect(count).toHaveText('10명')
    await expect(detail).toHaveText(PICK)
    await expect(status('등록됨')).toBeChecked()
    await expect(status('연결 끊김')).not.toBeChecked()
    await expect(status('탈퇴')).not.toBeChecked()
    await look(page, ALL_WIDTHS)
    expect(server.bodies('query')).toEqual([{ statuses: ['active'] }])
  })

  test('AW-12 home: 줄을 누르면 PC에서는 옆에 상세가 열리고 고른 줄이 표시된다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    await row(page, '서보기').click()
    await expect(page).toHaveURL(`${LIST}/m5`)
    const { rows, name } = parts(page)
    await expect(name).toHaveText('서보기')
    await expect(name).toBeFocused()
    await expect(rows).toHaveCount(10)
    await expect(row(page, '서보기')).toHaveAttribute('aria-current', 'true')
    await expect(page.locator('main [aria-current]')).toHaveCount(1)
    const chip = rows.nth(3).getByText('등록됨')
    await expect(chip).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await resize(page, 1023)
    await expect(rows).toHaveCount(0)
    await page.setViewportSize({ width: 1440, height: 900 })
    await look(page, ALL_WIDTHS)
    expect(server.calls().slice(-2)).toEqual(['query', 'm5'])
  })

  test('AW-12 loading: 읽는 동안에는 빈 목록이라고 하지 않고 상세 자리를 비운다', async ({ page, server }) => {
    useMembers(server)
    const held = server.hold('query')
    await openAsHead(page, server, { path: LIST })
    await held.arrived
    const { list, detail, rows, count } = parts(page)
    await expect(list.getByRole('status')).toHaveText(LOADING)
    await expect(count).toHaveCount(0)
    await expect(detail).toHaveText('')
    await look(page, ALL_WIDTHS)
    held.release()
    await expect(rows).toHaveCount(10)
  })

  test('AW-12 noresult: 없는 이름이면 조건에 맞는 회원이 없다고 하고, 검색 지우기로 되돌린다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, nameField, phoneField, rows, detail, count, status } = parts(page)
    await status('탈퇴').check()
    await expect(rows).toHaveCount(12)
    await phoneField.fill('010')
    await nameField.fill('없는이름')
    await expect(list).toContainText(`${NONE}검색 지우기`)
    await expect(count).toHaveCount(0)
    await expect(detail).toHaveText(PICK)
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)

    await button(page, '검색 지우기').click()
    await expect(nameField).toBeFocused()
    await expect(nameField).toHaveValue('')
    await expect(phoneField).toHaveValue('')
    await expect(rows).toHaveCount(12)
    await expect(status('탈퇴')).toBeChecked()
  })

  test('AW-12 noresult: 휴대폰에서 검색을 지우면 한 칸이 초점을 받는다', async ({ page, server }) => {
    useMembers(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: LIST })
    const { oneField, rows } = parts(page)
    await oneField.fill('없는이름')
    await button(page, '검색 지우기').click()
    await expect(oneField).toBeFocused()
    await expect(oneField).toHaveValue('')
    await expect(rows).toHaveCount(10)
  })

  test('AW-12 noresult: 찾는 말 없이 고른 상태에만 회원이 없으면 지울 검색이 없다', async ({ page, server }) => {
    useMembers(server, PEOPLE.filter(({ status }) => status !== 'withdrawn'))
    await openAsHead(page, server, { path: LIST })
    const { list, status } = parts(page)
    await status('탈퇴').check()
    await status('등록됨').uncheck()
    await expect(list).toContainText(NONE)
    await expect(button(page, '검색 지우기')).toHaveCount(0)
  })

  test('AW-12 empty: 등록된 회원이 하나도 없으면 아직 없다고 하고 상세 자리를 비운다', async ({ page, server }) => {
    useMembers(server, [])
    await openAsHead(page, server, { path: LIST })
    const { list, detail, nameField } = parts(page)
    await expect(list).toContainText(NOBODY)
    await expect(detail).toHaveText('')
    await look(page, ALL_WIDTHS)
    // 같은 센터라도 찾는 말이 있으면 조건에 없는 것이다.
    await resize(page, 1440)
    await nameField.fill('김')
    await expect(list).toContainText(NONE)
  })

  test('AW-12 nostatus: 상태를 모두 풀면 보내지 않고 안내하며, 다시 고르면 읽는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, rows, status, detail } = parts(page)
    await expect(rows).toHaveCount(10)
    server.forget()
    await status('등록됨').uncheck()
    await expect(list).toContainText('상태를 하나 이상 골라 주세요')
    await expect(rows).toHaveCount(0)
    await expect(detail).toHaveText(PICK)
    const reload = button(page, '회원 목록 다시 읽기')
    await expect(reload).toHaveAttribute('aria-disabled', 'true')
    await expect(reload).toHaveAccessibleDescription('상태를 하나 이상 골라 주세요')
    await reload.click({ force: true })
    await look(page, [768, 1024, 1440])
    expect(server.calls()).toEqual([])

    await status('연결 끊김').check()
    await expect(rows).toHaveText(['노샘플010-0000-0104 · 1994-11-30연결 끊김'])
    expect(server.bodies('query')).toEqual([{ statuses: ['disconnected'] }])
  })

  test('AW-12 nostatus: 휴대폰에서는 상태를 버튼으로 펼쳐 고른다', async ({ page, server }) => {
    useMembers(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: LIST })
    const { list, rows, status } = parts(page)
    const toggle = button(page, /^상태 /)
    await expect(toggle).toHaveText('상태 등록됨')
    await expect(toggle).toHaveAccessibleDescription('상태 고르기, 지금은 등록됨')
    await expect(status('등록됨')).toHaveCount(0)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await status('탈퇴').check()
    await expect(toggle).toHaveText('상태 2개')
    await expect(toggle).toHaveAccessibleDescription('상태 고르기, 지금은 등록됨, 탈퇴')
    await expect(rows).toHaveCount(12)
    await status('탈퇴').uncheck()
    await status('등록됨').uncheck()
    await expect(toggle).toHaveText('상태 0개')
    await expect(toggle).toHaveAccessibleDescription('상태 고르기, 지금은 없음')
    await expect(list).toContainText('상태를 하나 이상 골라 주세요')
    await look(page, [360])
  })

  test('AW-12 digits: 번호가 잘못되면 보내지 않고 고치게 하며, 고치면 다시 찾는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, rows, phoneField, detail } = parts(page)
    await expect(rows).toHaveCount(10)
    server.forget()
    await phoneField.fill('010-가나다')
    await expect(list.getByRole('alert')).toHaveText('숫자만 12자리까지 입력해 주세요.')
    await expect(list).toContainText('검색 조건을 고쳐 주세요')
    await expect(rows).toHaveCount(0)
    await expect(detail).toHaveText(PICK)
    await look(page, [768, 1024, 1440])
    await phoneField.fill('0100-0000-0000-0')
    await expect(list.getByRole('alert')).toBeVisible()
    expect(server.calls()).toEqual([])

    await phoneField.fill('010-0000-0106')
    await expect(rows).toHaveCount(1)
    await expect(list.getByRole('alert')).toHaveCount(0)
    expect(server.bodies('query')).toEqual([{ phoneDigits: '01000000106', statuses: ['active'] }])
  })

  test('AW-12 digits: 휴대폰의 한 칸에서는 13자리 숫자만 번호 오류다', async ({ page, server }) => {
    useMembers(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: LIST })
    const { list, oneField } = parts(page)
    await oneField.fill('1234567890123')
    await expect(list.getByRole('alert')).toHaveText('숫자만 12자리까지 입력해 주세요.')
    await look(page, [360])
    await oneField.fill('1234567890123가')
    await expect(list).toContainText(NONE)
    await expect(list.getByRole('alert')).toHaveCount(0)
  })

  test('AW-12 INVALID_INPUT: 서버가 조건을 거절하면 적은 것을 두고 고치게 한다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    server.next('query', reject(400, 'INVALID_INPUT'))
    await nameField.fill('김')
    await expect(list.getByRole('alert')).toHaveText('검색 조건을 고쳐 주세요')
    await expect(nameField).toHaveValue('김')
    await expect(button(page, '다시 시도')).toHaveCount(0)
    await look(page, [360, 1440])
    await nameField.fill('김가')
    await expect(rows).toHaveCount(2)
  })

  for (const [name, answer] of [
    ['503', unavailable],
    ['응답 없음', disconnect],
    ['모르는 응답', notOurs],
  ] as const) {
    test(`AW-12 error: ${name}이면 빈 목록이라고 하지 않고 다시 시도하게 한다`, async ({ page, server }) => {
      useMembers(server)
      server.next('query', answer)
      await openAsHead(page, server, { path: LIST })
      const { list, detail, rows, title } = parts(page)
      await expect(list.getByRole('alert')).toHaveText(FAILED)
      await expect(detail).toHaveText('')
      if (name === '503') await look(page, ALL_WIDTHS)
      const held = server.hold('query')
      await button(page, '다시 시도').click()
      await held.arrived
      await expect(title).toBeFocused()
      await expect(list.getByRole('status')).toHaveText(LOADING)
      held.release()
      await expect(rows).toHaveCount(10)
      expect(server.bodies('query')).toHaveLength(2)
    })
  }

  test('AW-12 stale: 다시 읽지 못하면 앞의 목록을 두고 최신이 아닐 수 있다고 한다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, rows, count, detail } = parts(page)
    await expect(rows).toHaveCount(10)
    server.next('query', unavailable)
    const held = server.hold('query')
    const reload = button(page, '회원 목록 다시 읽기')
    await reload.click()
    await held.arrived
    await reload.click()
    await expect(list.locator('[inert]')).toHaveCSS('opacity', '0.5')
    await expect(list.getByRole('status')).toHaveText(LOADING)
    held.release()
    await expect(list.getByRole('alert')).toHaveText(STALE)
    await expect(rows).toHaveCount(10)
    await expect(count).toHaveText('10명')
    await expect(detail).toHaveText(PICK)
    await look(page, ALL_WIDTHS)
    await button(page, '다시 시도').click()
    await expect(list.getByRole('alert')).toHaveCount(0)
    await expect(rows).toHaveCount(10)
    expect(server.bodies('query')).toHaveLength(3)
  })

  test('AW-12 nomember: 회원 조회가 없는 코치에게는 메뉴가 없고 주소를 열어도 조회하지 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsCoach(page, server, ['schedule_read', 'roster_read', 'attendance_write', 'notice_read'], { path: LIST })
    await expect(parts(page).main).toHaveText(DENIED)
    await expect(menus(page).rail.getByRole('link', { name: '회원' })).toHaveCount(0)
    await look(page, ALL_WIDTHS)
    await move(page, DETAIL)
    await expect(parts(page).main).toHaveText(DENIED)
    expect(server.calls()).toEqual(['refresh', 'me', 'centers'])
  })

  test('AW-12 suspended: 정지 센터의 직원도 찾고 상세를 연다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST, suspended: true })
    await expect(page.getByText('센터 정지 중에는 조회만 할 수 있어요')).toBeVisible()
    await expect(parts(page).rows).toHaveCount(10)
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await row(page, '알렉산드라').click()
    await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
  })
})

test.describe('AW-12 검색 보내기', () => {
  test('이름과 번호 두 칸을 함께 보내고, 앞뒤 공백과 하이픈을 뺀다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { nameField, phoneField, rows, status } = parts(page)
    await expect(rows).toHaveCount(10)
    await nameField.fill('\u3000 김가상 ')
    await phoneField.fill('0103')
    await expect(rows).toHaveText(['김가상010-0000-0103 · 1995-07-02등록됨'])
    await nameField.fill('  ')
    await phoneField.fill('010-0000 0108')
    await status('연결 끊김').check()
    await status('탈퇴').check()
    await expect(rows).toHaveText([
      '문예제010-0000-0108 · 1979-05-19탈퇴 회원',
      '정보기010-0000-0108 · 1989-12-03탈퇴 회원',
    ])
    expect(server.bodies('query').at(-1)).toStrictEqual({ phoneDigits: '01000000108' })
    await expect(page).toHaveURL(LIST)
  })

  test('휴대폰의 한 칸은 숫자, 하이픈, 공백뿐이면 번호로, 아니면 이름으로 보낸다', async ({ page, server }) => {
    useMembers(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: LIST })
    const { oneField, nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    await expect(nameField).toHaveCount(0)
    for (const [value, sent, count] of [
      ['010-0000 0106', { phoneDigits: '01000000106' }, 1],
      ['010가', { name: '010가' }, 0],
      ['김가상', { name: '김가상' }, 2],
      ['0112', { phoneDigits: '0112' }, 1],
      ['821000000106', { phoneDigits: '821000000106' }, 0],
    ] as const) {
      await oneField.fill(value)
      await expect.poll(() => server.bodies('query').at(-1)).toStrictEqual({ ...sent, statuses: ['active'] })
      await expect(oneField).toHaveValue(value)
      await expect(rows).toHaveCount(count)
    }
  })

  test('폭을 바꿔도 적은 조건이 모두 보인다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { oneField, nameField, phoneField } = parts(page)
    await nameField.fill('김가상')
    await phoneField.fill('0103')
    await resize(page, 360)
    await expect(oneField).toHaveValue('김가상 0103')
    await oneField.fill('0106')
    await resize(page, 768)
    await expect(nameField).toHaveValue('')
    await expect(phoneField).toHaveValue('0106')
  })

  test('두 칸을 모두 적고 폭을 줄인 뒤 이어 적어도 이름과 번호를 따로 보낸다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { oneField, nameField, phoneField, rows } = parts(page)
    await nameField.fill('김가상')
    await phoneField.fill('010')
    await expect(rows).toHaveCount(2)
    await resize(page, 360)
    await oneField.press('End')
    await oneField.pressSequentially('00000103')
    await expect(oneField).toHaveValue('김가상 01000000103')
    await expect(rows).toHaveText(['김가상010-0000-0103 · 1995-07-02등록됨'])
    expect(server.bodies('query').at(-1)).toStrictEqual({
      name: '김가상',
      phoneDigits: '01000000103',
      statuses: ['active'],
    })
    await resize(page, 1440)
    await expect(nameField).toHaveValue('김가상')
    await expect(phoneField).toHaveValue('01000000103')
  })

  test('입력을 멈춘 뒤 0.3초에 마지막 값만 한 번 보낸다', async ({ page, server }) => {
    useMembers(server)
    await page.clock.install()
    await openAsHead(page, server, { path: LIST })
    const { nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    await page.clock.pauseAt(new Date(Date.now() + 60_000))
    server.forget()
    for (const value of ['이', '이샘', '이샘플']) {
      await nameField.fill(value)
      await page.clock.runFor(250)
    }
    expect(server.calls()).toEqual([])
    await page.clock.runFor(60)
    await expect.poll(() => server.bodies('query')).toEqual([{ name: '이샘플', statuses: ['active'] }])
    await page.clock.resume()
    await expect(rows).toHaveCount(1)
  })

  test('한글을 조합하는 중이어도 0.3초 멈추면 마지막 글자만 보내고, 그 글자로 조합이 끝나면 다시 보내지 않는다', async ({
    page,
    server,
  }) => {
    useMembers(server)
    await page.clock.install()
    await openAsHead(page, server, { path: LIST })
    const { nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    await page.clock.pauseAt(new Date(Date.now() + 60_000))
    server.forget()
    await nameField.focus()
    const { compose, finish } = await openIme(page)
    for (const text of ['ㄱ', '기', '김']) {
      await compose(text)
      await expect(nameField).toHaveValue(text)
      await page.clock.runFor(250)
    }
    expect(server.calls()).toEqual([])
    await page.clock.runFor(60)
    await expect.poll(() => server.bodies('query')).toEqual([{ name: '김', statuses: ['active'] }])
    await page.clock.resume()
    await expect(rows).toHaveCount(2)
    await finish('김')
    await page.clock.runFor(2_000)
    await expect(rows).toHaveCount(2)
    expect(server.bodies('query')).toEqual([{ name: '김', statuses: ['active'] }])
  })

  test('조합 중 0명: 읽는 동안에도 앞의 목록, 인원, 펼친 만큼을 두고, 같은 글자로 조합이 끝나면 없다고 한다', async ({
    page,
    server,
  }) => {
    useMembers(server, crowd(120))
    await openAsHead(page, server, { path: LIST })
    const { list, nameField, rows, count } = parts(page)
    await button(page, '50명 더 보기').click()
    await expect(rows).toHaveCount(100)
    server.forget()
    const [loading, none] = [await watchFor(page, LOADING), await watchFor(page, NONE.slice(0, 15))]
    const { compose, finish } = await openIme(page)
    const expectSame = async () => {
      await expect(rows).toHaveCount(100)
      await expect(count).toHaveText('120명')
      await expect(button(page, /더 보기$/)).toHaveText('20명 더 보기')
      await expect(list.locator('[inert]')).toHaveCount(0)
    }

    await nameField.focus()
    const held = server.hold('query')
    await compose('ㅋ')
    await held.arrived
    await expectSame()
    held.release()
    await settled(page)
    await expectSame()
    expect([await loading(), await none()]).toEqual([0, 0])

    await finish('ㅋ')
    await expect(list).toContainText(`${NONE}검색 지우기`)
    await expect(rows).toHaveCount(0)
    await expect(count).toHaveCount(0)
    expect(server.bodies('query')).toEqual([{ name: 'ㅋ', statuses: ['active'] }])
  })

  test('조합 중 0명: 끝 글자가 낱자음이면 앞의 결과를 두고, 완성된 글자면 없다고 하고, 결과가 있으면 바로 보인다', async ({
    page,
    server,
  }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    const none = await watchFor(page, NONE.slice(0, 15))
    const { compose, finish } = await openIme(page)
    const pause = async (typed: string, shown: number) => {
      await expect(nameField).toHaveValue(typed)
      await expect.poll(() => server.bodies('query').at(-1)).toStrictEqual({ name: typed, statuses: ['active'] })
      await settled(page)
      await expect(rows).toHaveCount(shown)
    }
    await nameField.focus()
    await compose('ㄱ')
    await pause('ㄱ', 10)
    await compose('김')
    await pause('김', 2)
    await finish('김')
    await compose('ㄱ')
    await pause('김ㄱ', 2)
    expect(await none()).toBe(0)
    // 완성된 글자에서 멈추면 아직 조합 중이어도 없다고 한다. 이어 적는 동안에는 그대로 두었다가 결과가 있으면 보인다.
    await compose('각')
    await pause('김각', 0)
    await expect(list).toContainText(NONE)
    await finish('가')
    await compose('ㅅ')
    await pause('김가ㅅ', 0)
    await expect(list).toContainText(NONE)
    await compose('상')
    await pause('김가상', 2)
  })

  test('조합 중 0명: 없는 이름의 마지막 글자를 조합하는 채로 멈춰도 앞의 회원을 남기지 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, nameField, rows, count } = parts(page)
    await expect(rows).toHaveCount(10)
    await nameField.focus()
    const { compose, finish } = await openIme(page)
    await finish('없')
    await compose('다')
    await expect(list).toContainText(`${NONE}검색 지우기`)
    await expect(rows).toHaveCount(0)
    await expect(count).toHaveCount(0)
    expect(server.bodies('query').at(-1)).toEqual({ name: '없다', statuses: ['active'] })
  })

  test('조합 중 0명: 멈춘 글자의 답이 늦게 와도 그사이 더 적고 있으면 없다고 하지 않는다', async ({ page, server }) => {
    useMembers(server)
    await page.clock.install()
    await openAsHead(page, server, { path: LIST })
    const { nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    await page.clock.pauseAt(new Date(Date.now() + 60_000))
    const none = await watchFor(page, NONE.slice(0, 15))
    const { compose, finish } = await openIme(page)
    await nameField.focus()
    const held = server.hold('query')
    await finish('김')
    await compose('각')
    await page.clock.runFor(310)
    await held.arrived
    await finish('가')
    await compose('상')
    await expect(nameField).toHaveValue('김가상')
    const late = page.waitForResponse('**/members/query')
    held.release()
    await (await late).finished()
    await page.clock.runFor(100)
    await expect(rows).toHaveCount(10)
    await page.clock.runFor(210)
    await page.clock.resume()
    await expect(rows).toHaveCount(2)
    expect(await none()).toBe(0)
  })

  test('조합 중 읽기: 응답이 오기 전에 다음 글자로 넘어가도 앞의 목록이 깜빡이지 않는다', async ({ page, server }) => {
    useMembers(server)
    await page.clock.install()
    await openAsHead(page, server, { path: LIST })
    const { nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    await page.clock.pauseAt(new Date(Date.now() + 60_000))
    const loading = await watchFor(page, LOADING)
    const { compose, finish } = await openIme(page)
    const held = server.hold('query')
    await nameField.focus()
    await compose('김')
    await page.clock.runFor(310)
    await held.arrived
    await finish('김')
    await compose('가')
    await expect(nameField).toHaveValue('김가')
    await expect(rows).toHaveCount(10)
    await page.clock.resume()
    await expect(rows).toHaveCount(2)
    held.release()
    await settled(page)
    await expect(rows).toHaveCount(2)
    expect(await loading()).toBe(0)
  })

  test('조합 중 0명: 새로 고른 상태로 아직 찾지 않았으면 고르지 않은 상태의 회원을 남기지 않는다', async ({ page, server }) => {
    useMembers(server)
    await page.clock.install()
    await openAsHead(page, server, { path: LIST })
    const { list, nameField, rows, status } = parts(page)
    await expect(rows).toHaveCount(10)
    await page.clock.pauseAt(new Date(Date.now() + 60_000))
    await status('탈퇴').check()
    await status('등록됨').uncheck()
    await nameField.focus()
    const { compose } = await openIme(page)
    await compose('강')
    await page.clock.runFor(310)
    await expect.poll(() => server.bodies('query').at(-1)).toStrictEqual({ name: '강', statuses: ['withdrawn'] })
    await page.clock.resume()
    await expect(list).toContainText(NONE)
    await expect(rows).toHaveCount(0)
  })

  test('조합 중 오류: 읽지 못했거나 서버가 조건을 거절하면 앞의 목록으로 가리지 않고 알린다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { list, nameField, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    const { compose } = await openIme(page)
    await nameField.focus()
    server.next('query', unavailable, reject(400, 'INVALID_INPUT'))
    await compose('ㄱ')
    await expect(list.getByRole('alert')).toHaveText(FAILED)
    await expect(rows).toHaveCount(0)
    await compose('기')
    await expect(list.getByRole('alert')).toHaveText('검색 조건을 고쳐 주세요')
    await expect(rows).toHaveCount(0)
    await compose('김')
    await expect(rows).toHaveCount(2)
    await expect(list.getByRole('alert')).toHaveCount(0)
  })

  test('번호 칸에서 조합하는 동안에는 기다려도 보내지 않고 오류도 알리지 않으며, 조합이 끝나면 알린다', async ({
    page,
    server,
  }) => {
    useMembers(server)
    await page.clock.install()
    await openAsHead(page, server, { path: LIST })
    const { phoneField, list, rows } = parts(page)
    await expect(rows).toHaveCount(10)
    server.forget()
    await phoneField.focus()
    const { compose, finish } = await openIme(page)
    await compose('가')
    await expect(phoneField).toHaveValue('가')
    await page.clock.runFor(2_000)
    await expect(list.getByRole('alert')).toHaveCount(0)
    await expect(rows).toHaveCount(10)
    await finish('가')
    await expect(list.getByRole('alert')).toHaveText('숫자만 12자리까지 입력해 주세요.')
    expect(server.calls()).toEqual([])
  })

  test('조합 중 0명: 센터를 바꾸면 앞 센터의 목록을 남기지 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsAppAdminInCenter(page, server, { path: LIST })
    const { nameField, rows, list } = parts(page)
    await expect(rows).toHaveCount(10)
    const { compose } = await openIme(page)
    await nameField.focus()
    await compose('ㅋ')
    await expect.poll(() => server.bodies('query').length).toBe(2)
    await settled(page)
    await expect(rows).toHaveCount(10)

    await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: '가상 센터 c2' }).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    useMembers(server, [personOf('m9')])
    const old = await watchFor(page, '강예시')
    const held = server.hold('query')
    await move(page, '/centers/c2/members')
    await held.arrived
    await nameField.focus()
    await compose('ㅋ')
    await expect(list.getByRole('status')).toHaveText(LOADING)
    await expect.poll(() => server.bodies('query').length).toBe(4)
    held.release()
    await expect(list).toContainText(NONE)
    expect(await old()).toBe(0)
  })

  test('조합 중 403: 앞의 목록을 버리고 첫 화면으로 가며, 다시 열어도 남아 있지 않다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { nameField, rows, list } = parts(page)
    await expect(rows).toHaveCount(10)
    const { compose } = await openIme(page)
    await nameField.focus()
    server.next('query', accessDenied)
    await compose('ㅋ')
    await expect(page).toHaveURL('/centers/c1/classes')
    const held = server.hold('query')
    await move(page, LIST)
    await held.arrived
    await expect(list.getByRole('status')).toHaveText(LOADING)
    await expect(rows).toHaveCount(0)
    await expect(nameField).toHaveValue('')
    held.release()
    await expect(rows).toHaveCount(10)
  })

  test('늦은 응답: 앞 조건의 응답이 나중에 와도 지금 조건의 결과가 남는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { nameField, rows, list, detail } = parts(page)
    await expect(rows).toHaveCount(10)
    const held = server.hold('query')
    await nameField.fill('강')
    await held.arrived
    // 새 조건을 읽는 동안 앞 조건의 목록을 새 조건의 것처럼 두지 않는다. 상세 자리의 안내는 그대로다.
    await expect(list.getByRole('status')).toHaveText(LOADING)
    await expect(rows).toHaveCount(0)
    await expect(detail).toHaveText(PICK)
    await nameField.fill('이샘플')
    await expect(rows).toHaveText([/^이샘플/])
    const late = page.waitForResponse('**/members/query')
    held.release()
    await (await late).finished()
    await expect(rows).toHaveText([/^이샘플/])
    await expect(list).toContainText('1명')
  })

  test('늦은 응답: 센터를 바꾸면 앞 센터의 회원과 검색어가 남지 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsAppAdminInCenter(page, server, { path: LIST })
    const { nameField, rows, list } = parts(page)
    await expect(rows).toHaveCount(10)
    const held = server.hold('query')
    await nameField.fill('김')
    await held.arrived
    await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: '가상 센터 c2' }).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    useMembers(server, [personOf('m9')])
    await move(page, '/centers/c2/members')
    await expect(rows).toHaveText([/^최가상/])
    await expect(nameField).toHaveValue('')
    const late = page.waitForResponse('**/centers/c1/members/query')
    held.release()
    await (await late).finished()
    await expect(rows).toHaveText([/^최가상/])
    await expect(list).toContainText('1명')
  })
})

test.describe('AW-12 나눠 보기', () => {
  for (const [count, labels] of [
    [50, []],
    [51, ['1명 더 보기']],
    [120, ['50명 더 보기', '20명 더 보기']],
  ] as const) {
    test(`Paged: ${count}명이면 50명씩 보이고 버튼은 ${labels.length}번 나온다`, async ({ page, server }) => {
      useMembers(server, crowd(count))
      await openAsHead(page, server, { path: LIST })
      const { rows, count: total } = parts(page)
      await expect(rows).toHaveCount(50)
      await expect(total).toHaveText(`${count}명`)
      if (count === 51) await look(page, ALL_WIDTHS)
      let shown = 50
      for (const label of labels) {
        await expect(button(page, /더 보기$/)).toHaveText(label)
        await button(page, label).click()
        await expect(row(page, `이가상 ${shown + 1} `)).toBeFocused()
        shown = Math.min(shown + 50, count)
        await expect(rows).toHaveCount(shown)
      }
      await expect(button(page, /더 보기$/)).toHaveCount(0)
      expect(server.bodies('query')).toHaveLength(1)
    })
  }

  test('Paged: 조건을 바꾸면 처음 50명으로 돌아가고, 다시 읽기만 하면 펼친 만큼 남는다', async ({ page, server }) => {
    useMembers(server, crowd(120))
    await openAsHead(page, server, { path: LIST })
    const { rows, nameField, list } = parts(page)
    await button(page, '50명 더 보기').click()
    await expect(rows).toHaveCount(100)
    await button(page, '회원 목록 다시 읽기').click()
    await expect.poll(() => server.bodies('query').length).toBe(2)
    await expect(list.locator('[inert]')).toHaveCount(0)
    await expect(rows).toHaveCount(100)
    await nameField.fill('이가상')
    await expect.poll(() => server.bodies('query').length).toBe(3)
    await expect(rows).toHaveCount(50)
  })
})

test.describe('AW-13 회원 상세', () => {
  const PASSES = [
    '그룹 10회권 횟수제 2027-01-04 ~ 2027-04-03 2 / 10회 남음',
    '요가 1개월권 만료 기간제 2026-12-01 ~ 2026-12-31 무제한',
  ]

  test('AW-13 detail: 회원 정보, 수강권, 오늘 이후의 예약을 보이고 확정 예약에만 대리 취소가 있다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: DETAIL })
    const { detail, name } = parts(page)
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    await expect(detail.getByRole('banner').or(detail.locator('header'))).toHaveText(
      '알렉산드라 마리아 가상로바등록됨휴대폰 번호 010-0000-0106생년월일 1993-09-08성별 여',
    )
    await expect(detail.getByRole('listitem')).toHaveText([
      ...PASSES,
      '모닝 리포머 2027-01-12(화) 07:00~07:50 · 그룹 10회권 예약 출석 수업 보기 대리 취소',
      '매트 베이직 2027-01-12(화) 10:00~10:50 · 그룹 10회권 예약 결석 수업 보기 대리 취소',
      '저녁 리포머 밸런스 2027-01-12(화) 19:00~19:50 · 그룹 10회권 예약 확인 전 수업 보기 대리 취소',
      '체형 교정을 위한 소도구 필라테스 집중 클래스 2027-01-12(화) 20:00~20:50 · 그룹 10회권 예약 확인 전 수업 보기 대리 취소',
      '리커버리 요가 2027-01-12(화) 21:00~21:50 · 그룹 10회권 예약 확인 전 수업 보기 대리 취소',
      '저녁 리포머 밸런스 2027-01-14(목) 19:00~19:50 · 그룹 10회권 예약 확인 전 수업 보기 대리 취소',
      '주말 매트 베이직 2027-01-16(토) 10:00~10:50 · 그룹 10회권 대기 수업 보기',
    ], { useInnerText: true })
    await expect(page.getByText('준비 중')).toHaveCount(0)
    await expect(detail.getByRole('button', { name: /대리 취소$/ })).toHaveCount(6)
    // 수업 보기 일곱, 수강권 등록 하나, 수강권 상세로 가는 둘
    await expect(detail.getByRole('link', { name: /수업 보기$/ })).toHaveCount(7)
    await expect(detail.getByRole('link', { name: '수강권 등록' })).toHaveAttribute('href', `${DETAIL}/passes/new`)
    await expect(detail.getByRole('link', { name: '그룹 10회권' })).toHaveAttribute('href', `${DETAIL}/passes/p1`)
    await expect(detail.getByRole('link', { name: '요가 1개월권' })).toHaveAttribute('href', `${DETAIL}/passes/p2`)
    await expect(detail.getByRole('link')).toHaveCount(10)
    await look(page, ALL_WIDTHS)
  })

  test('AW-13 수업 보기: 그 수업의 상세로 간다', async ({ page, server }) => {
    useMembers(server)
    leaveClassUnread(server)
    await openAsHead(page, server, { path: DETAIL })
    await page.getByRole('link', { name: '2027-01-12(화) 07:00~07:50 모닝 리포머 수업 보기' }).click()
    await expect(page).toHaveURL('/centers/c1/classes/k3?date=2027-01-12')
  })

  test('AW-13 open: 휴대폰에서 예약 카드를 누르면 수업 보기가 펼쳐지고 한 장만 열린다', async ({ page, server }) => {
    useMembers(server)
    leaveClassUnread(server)
    await resize(page, 360)
    await openAsHead(page, server, { path: DETAIL })
    const link = page.getByRole('link', { name: /수업 보기$/ })
    await expect(button(page, '모닝 리포머, 할 일 펼치기')).toBeVisible()
    await expect(link).toHaveCount(0)
    // 이름이 아니라 카드의 오른쪽을 눌러도 펼쳐진다.
    const card = parts(page).bookings.filter({ hasText: '모닝 리포머' })
    await card.click({ position: { x: 300, y: 40 } })
    await expect(link).toHaveCount(1)
    await expect(button(page, '모닝 리포머, 할 일 접기')).toHaveAttribute('aria-expanded', 'true')
    await look(page, [360])
    await button(page, '주말 매트 베이직, 할 일 펼치기').click()
    await expect(link).toHaveAccessibleName('2027-01-16(토) 10:00~10:50 주말 매트 베이직 수업 보기')
    await button(page, '주말 매트 베이직, 할 일 접기').click()
    await expect(link).toHaveCount(0)
    await card.click({ position: { x: 300, y: 40 } })
    await link.click()
    await expect(page).toHaveURL('/centers/c1/classes/k3?date=2027-01-12')
  })

  test('AW-13 open: 다시 읽은 뒤 다른 예약이 펼쳐지지 않고, 달라진 것이 없으면 그대로 펼쳐져 있다', async ({ page, server }) => {
    const later = ['저녁 리포머', '주말 요가'].map((title, index) => booking(`k${index + 5}`, '2027-01-14', `1${index}:00`, title))
    const member = { ...personOf('m6'), bookings: later }
    useMembers(server, [member])
    await resize(page, 360)
    await openAsHead(page, server, { path: DETAIL })
    const reload = async () => {
      const response = page.waitForResponse('**/members/m6')
      await button(page, '회원 상세 다시 읽기').click()
      await (await response).finished()
      await settled(page)
    }
    const opened = button(page, /할 일 접기$/)
    await button(page, '저녁 리포머, 할 일 펼치기').click()
    await reload()
    await expect(opened).toHaveAccessibleName('저녁 리포머, 할 일 접기')

    useMembers(server, [{ ...member, bookings: [booking('k4', '2027-01-13', '10:00', '매트 베이직'), ...later] }])
    await reload()
    await expect(button(page, '매트 베이직, 할 일 펼치기')).toBeVisible()
    await expect(opened).toHaveCount(0)
    await expect(page.getByRole('link', { name: /수업 보기$/ })).toHaveCount(0)
  })

  for (const [kind, long] of [
    ['띄어 쓴', LONG_NAMES.spaced],
    ['붙여 쓴', LONG_NAMES.joined],
  ] as const) {
    test(`긴 글: ${kind} 100자의 회원, 수강권, 수업 이름이 목록과 상세에서 넘치지 않는다`, async ({ page, server }) => {
      expect(long).toHaveLength(100)
      const member = {
        ...personOf('m6'),
        name: long,
        passes: [pass({ name: long }), monthPass({ name: long })],
        bookings: [booking('k3', TODAY, '07:00', long), booking('k4', TODAY, '10:00', '매트 베이직', { status: 'waiting' })],
      }
      useMembers(server, [member, personOf('m9')])
      await openAsHead(page, server, { path: LIST })
      await expect(parts(page).rows).toHaveCount(2)
      await look(page, ALL_WIDTHS)
      await move(page, DETAIL)
      const { name, bookings } = parts(page)
      await expect(name).toHaveText(long)
      await expect(bookings.filter({ hasText: '매트 베이직' })).toContainText(`10:00~10:50 · ${long}`)
      await look(page, ALL_WIDTHS)
      await resize(page, 360)
      await button(page, '매트 베이직, 할 일 펼치기').click()
      await look(page, [360])
    })
  }

  test('AW-13 past: 지난 예약 보기로 전체를 열고 다시 오늘 이후만 본다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: `${LIST}/m1` })
    const { detail } = parts(page)
    const classes = detail.getByRole('link', { name: /수업 보기$/ })
    await expect(classes).toHaveCount(8)
    const past = button(page, '지난 예약 보기')
    await expect(past).toHaveAttribute('aria-pressed', 'false')
    await past.click()
    await expect(classes).toHaveCount(10)
    await expect(classes.first()).toHaveAccessibleName('2027-01-11(월) 10:00~10:50 매트 베이직 수업 보기')
    await expect(button(page, '오늘 이후만 보기')).toHaveAttribute('aria-pressed', 'true')
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await button(page, '오늘 이후만 보기').click()
    await expect(classes).toHaveCount(8)
    // 다른 회원을 열면 다시 오늘 이후만 보인다.
    await past.click()
    await row(page, '알렉산드라').click()
    await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
    await expect(classes).toHaveCount(7)
  })

  test('AW-13 past: 오늘은 서버의 today이고, 한국 날짜의 자정에서 갈린다', async ({ page, server }) => {
    const late = { ...personOf('m6'), passes: [], bookings: [
      booking('k1', '2027-01-11', '23:59', '어제의 마지막'),
      booking('k2', TODAY, '00:00', '오늘의 처음'),
      booking('k3', '2027-01-20', '10:00', '취소한 수업', { status: 'cancelled' }),
      booking('k4', '2027-01-21', '10:00', '대기가 끝난 수업', { status: 'expired' }),
    ] }
    useMembers(server, [late])
    // PC의 날짜는 판정에 쓰이지 않는다.
    await page.clock.setFixedTime(new Date('2030-06-01T00:00:00Z'))
    await openAsHead(page, server, { path: DETAIL })
    await expect(parts(page).bookings).toHaveText([
      '오늘의 처음 2027-01-12(화) 00:00~00:50 예약 확인 전 수업 보기 대리 취소',
      '취소한 수업 2027-01-20(수) 10:00~10:50 취소됨 수업 보기',
      '대기가 끝난 수업 2027-01-21(목) 10:00~10:50 대기 종료 수업 보기',
    ], { useInnerText: true })
    // 한국 자정의 수업은 UTC로는 전날이다. 주소에도 한국 날짜가 들어간다.
    await expect(page.getByRole('link', { name: /오늘의 처음 수업 보기$/ })).toHaveAttribute(
      'href',
      `/centers/c1/classes/k2?date=${TODAY}`,
    )
  })

  test('AW-13 nothing: 수강권과 예약이 없으면 각각 없다고 한다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: `${LIST}/m12` })
    const { detail } = parts(page)
    await expect(detail).toContainText('수강권수강권 등록등록된 수강권이 없어요.예약지난 예약 보기오늘 이후 예약이 없어요.')
    await look(page, ALL_WIDTHS)
    await button(page, '지난 예약 보기').click()
    await expect(detail).toContainText('오늘 이후만 보기예약한 기록이 없어요.')
  })

  test('AW-13 holding: 홀딩 중과 시작 전, 만료를 서버의 오늘로 가리고 소진은 말하지 않는다', async ({ page, server }) => {
    const { passes } = personOf('m5')
    useMembers(server, [
      {
        ...personOf('m5'),
        passes: [
          ...passes!,
          pass({ passId: 'p3', name: '오늘까지', endsOn: TODAY, remainingUses: 0 }),
          pass({ passId: 'p4', name: '어제까지', endsOn: '2027-01-11' }),
          pass({ passId: 'p5', name: '오늘부터', startsOn: TODAY }),
          pass({ passId: 'p6', name: '내일부터', startsOn: '2027-01-13' }),
          monthPass({ passId: 'p7', name: '기간제', startsOn: '2027-01-01', endsOn: '2027-01-31' }),
        ],
      },
    ])
    await openAsHead(page, server, { path: `${LIST}/m5` })
    await expect(parts(page).detail.getByRole('listitem')).toHaveText([
      '그룹 10회권홀딩 중횟수제2027-01-04 ~ 2027-04-109 / 10회 남음',
      '오늘까지횟수제2027-01-04 ~ 2027-01-120 / 10회 남음',
      '어제까지만료횟수제2027-01-04 ~ 2027-01-112 / 10회 남음',
      '오늘부터횟수제2027-01-12 ~ 2027-04-032 / 10회 남음',
      '내일부터시작 전횟수제2027-01-13 ~ 2027-04-032 / 10회 남음',
      '기간제기간제2027-01-01 ~ 2027-01-31무제한',
    ])
    await look(page, ALL_WIDTHS)
  })

  for (const [state, id, name, title, chip, mark] of [
    ['disconnected', 'm4', '노샘플', '연결이 끊긴 시점의 정보예요', '연결 끊김', '회수됨'],
    ['withdrawn', 'm8', '정보기', '탈퇴한 시점의 정보예요', '탈퇴 회원', '만료'],
  ] as const) {
    test(`AW-13 ${state}: 그 시점의 정보라고 알린다`, async ({ page, server }) => {
      useMembers(server)
      await openAsHead(page, server, { path: `${LIST}/${id}` })
      const { detail } = parts(page)
      await expect(detail).toContainText(`${name}${chip}`)
      await expect(detail.getByRole('status')).toHaveText(`${title}그 뒤에 바뀐 이름이나 번호는 보이지 않아요.`)
      await expect(detail.getByRole('listitem').first()).toContainText(mark)
      await expect(detail.getByRole('button', { name: '수강권 등록' })).toHaveAccessibleDescription(
        '등록된 회원에게만 수강권을 등록할 수 있어요.',
      )
      await look(page, ALL_WIDTHS)
    })
  }

  test('AW-13 detail-loading: 고르면 바로 초점을 옮기고, 이름이 와도 다시 옮기지 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const { detail, name, nameField } = parts(page)
    const held = server.hold('m6')
    await row(page, '알렉산드라').click()
    await held.arrived
    await expect(detail).toHaveText(`회원 상세${DETAIL_LOADING}`)
    await expect(name).toBeFocused()
    await look(page, ALL_WIDTHS)
    await resize(page, 1440)
    await nameField.focus()
    held.release()
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    await expect(nameField).toBeFocused()
  })

  test('AW-13 detail-error: 읽지 못하면 다시 시도하게 하고 목록은 그대로다', async ({ page, server }) => {
    useMembers(server)
    server.next('m6', unavailable, reject(500, 'INTERNAL_ERROR'))
    await openAsHead(page, server, { path: DETAIL })
    const { detail, name, rows } = parts(page)
    await expect(detail.getByRole('alert')).toHaveText(DETAIL_FAILED)
    await expect(rows).toHaveCount(10)
    await look(page, ALL_WIDTHS)
    await button(page, '다시 시도').click()
    await expect(name).toBeFocused()
    await expect(detail.getByRole('alert')).toHaveText(DETAIL_FAILED)
    await button(page, '다시 시도').click()
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
  })

  test('AW-13 다시 읽기: 읽는 동안 흐리게 막고, 실패하면 내용을 두고 알린다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: DETAIL })
    const { detail, name } = parts(page)
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    server.next('m6', disconnect)
    const held = server.hold('m6')
    const reload = button(page, '회원 상세 다시 읽기')
    await reload.click()
    await held.arrived
    await reload.click()
    await expect(detail.locator('[inert]')).toHaveCSS('opacity', '0.5')
    await expect(detail.getByRole('status')).toHaveText(DETAIL_LOADING)
    held.release()
    await expect(detail.getByRole('alert')).toHaveText(STALE)
    await expect(detail.getByRole('link')).toHaveCount(10)
    await look(page, ALL_WIDTHS)
    await button(page, '다시 시도').click()
    await expect(name).toBeFocused()
    await expect(detail.getByRole('alert')).toHaveCount(0)
    expect(server.calls().filter((call) => call === 'm6')).toHaveLength(3)
  })

  test('AW-13 suspended-detail: 정지 센터에서도 모두 보이고, 앱 관리자도 같다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: DETAIL, suspended: true })
    const { detail } = parts(page)
    await expect(detail.getByRole('listitem')).toHaveCount(9)
    await look(page, ALL_WIDTHS)
  })

  test('AW-13 앱 관리자: 정지 센터를 골라도 최고 관리자와 같은 것을 본다', async ({ page, server }) => {
    useMembers(server)
    await openAsAppAdminInCenter(page, server, { path: DETAIL, suspended: true })
    const { detail, rows } = parts(page)
    await expect(detail.getByRole('listitem')).toHaveCount(9)
    await expect(rows).toHaveCount(10)
    await look(page, ALL_WIDTHS)
  })

  const row1 = '모닝 리포머 2027-01-12(화) 07:00~07:50'
  for (const [name, permissions, passes, first] of [
    ['회원만', ['member_read'], false, `${row1} 예약 출석`],
    ['회원과 수강권', ['member_read', 'pass_read'], true, `${row1} · 그룹 10회권 예약 출석`],
    ['회원과 일정', ['member_read', 'schedule_read'], false, `${row1} 예약 출석 수업 보기`],
    ['전부', ['member_read', 'pass_read', 'schedule_read', 'booking_manage'], true, `${row1} · 그룹 10회권 예약 출석 수업 보기 대리 취소`],
  ] as [string, StaffPermissions, boolean, string][]) {
    test(`AW-13 권한: ${name}이면 받은 것만 보이고 없는 것을 "없음"이라고 하지 않는다`, async ({ page, server }) => {
      useMembers(server, PEOPLE, permissions)
      await openAsCoach(page, server, permissions, { path: DETAIL })
      const { detail } = parts(page)
      const bookings = detail.getByRole('listitem').filter({ hasText: /\(.\) \d\d:/ })
      await expect(bookings).toHaveCount(7)
      await expect(bookings.first()).toHaveText(first, { useInnerText: true })
      await expect(detail.getByRole('heading')).toHaveText([personOf('m6').name, ...(passes ? ['수강권', '예약'] : ['예약'])])
      await expect(page.getByText('등록된 수강권이 없어요.')).toHaveCount(0)
      await look(page, ALL_WIDTHS)
      // 일정 조회가 없으면 할 일이 없어 휴대폰의 카드가 펼쳐지지 않는다.
      await resize(page, 360)
      await expect(button(page, /할 일/)).toHaveCount(permissions.includes('schedule_read') ? 7 : 0)
    })
  }
})

test.describe('AW-13 드나들기', () => {
  for (const width of [360, 768]) {
    test(`${width}px: 상세만 보이고, 돌아오면 검색어와 목록이 남는다`, async ({ page, server }) => {
      useMembers(server, crowd(60))
      await resize(page, width)
      await openAsHead(page, server, { path: LIST })
      const { rows, name, title, oneField, phoneField } = parts(page)
      const field = width < 600 ? oneField : phoneField
      await field.fill('010')
      await expect.poll(() => server.bodies('query').length).toBe(2)
      await button(page, '10명 더 보기').click()
      await row(page, '이가상 55 ').click()
      await expect(name).toHaveText('이가상 55')
      await expect(name).toBeFocused()
      await expect(rows).toHaveCount(0)
      await back(page).click()
      await expect(page).toHaveURL(LIST)
      await expect(title).toBeFocused()
      await expect(field).toHaveValue('010')
      await expect(rows).toHaveCount(60)
      expect(server.bodies('query')).toHaveLength(2)
    })
  }

  test('PC에서 다른 회원을 고르면 상세를 맨 위부터 보인다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: `${LIST}/m1` })
    const { detail, name } = parts(page)
    await button(page, '지난 예약 보기').click()
    await page.setViewportSize({ width: 1440, height: 500 })
    // 마지막은 앞에서 읽어 둔 회원이라 내용이 바로 나온다.
    for (const next of ['알렉산드라 마리아 가상로바', '강예시']) {
      await detail.evaluate((pane) => pane.scrollTo(0, 400))
      expect(await detail.evaluate((pane) => pane.scrollTop)).toBeGreaterThan(100)
      await row(page, next).click()
      await expect(name).toHaveText(next)
      expect(await detail.evaluate((pane) => pane.scrollTop)).toBe(0)
    }
  })

  test('새로고침: 보던 회원이 다시 열리고 초점을 옮기지 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: DETAIL })
    await page.reload()
    await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
    await expect(page.locator('body')).toBeFocused()
  })

  test('늦은 응답: 앞에서 고른 회원의 응답이 나중에 와도 지금 회원이 남는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const held = server.hold('m1')
    await row(page, '강예시').click()
    await held.arrived
    await row(page, '서보기').click()
    const { name } = parts(page)
    await expect(name).toHaveText('서보기')
    const late = page.waitForResponse('**/members/m1')
    held.release()
    await (await late).finished()
    await expect(name).toHaveText('서보기')
    await expect(page).toHaveURL(`${LIST}/m5`)
  })
})

test.describe('AW-13 403', () => {
  test('권한을 다시 확인하고 회원 목록으로 가서 까닭을 알린다. 없는 회원이라고 말하지 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server)
    server.forget()
    server.always('m99', accessDenied)
    await move(page, `${LIST}/m99`)
    await expect(page).toHaveURL(LIST)
    const { rows, title, detail } = parts(page)
    await expect(rows).toHaveCount(10)
    await expect(title).toBeFocused()
    await expect(detail).toHaveText(PICK)
    await expect(toast(page)).toHaveText(RETURNED)
    // 첫 화면인 수업 일정의 조회는 언제 나갔는지에 따라 섞일 수 있어 뺀다.
    const calls = () => server.calls().filter((name) => name !== 'classes')
    expect(calls().toSorted()).toEqual(['centers', 'm99', 'me', 'query', 'query'])
    await look(page, [360, 1440])
    await expect(toast(page)).toBeVisible()
    await expect(toast(page)).toHaveCount(0)
    // 확인한 뒤에도 같은 회원이 거절되면 되풀이하지 않고 오류로 보인다.
    server.forget()
    await move(page, `${LIST}/m99`)
    await expect(detail.getByRole('alert')).toHaveText(DETAIL_FAILED)
    await expect(toast(page)).toHaveCount(0)
    expect(server.calls()).toEqual(['m99'])
  })

  test('확인이 새 주소를 그리기 전에 끝나도 거절된 상세를 다시 열지 않는다', async ({ page, server }) => {
    useMembers(server)
    const holdAddress = await checkBeforeAddress(page)
    await openAsHead(page, server, { path: DETAIL })
    await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
    server.always('m6', accessDenied)
    const seen = await holdAddress()
    server.forget()
    await button(page, '회원 상세 다시 읽기').click()
    await expect(page).toHaveURL(LIST)
    await expect(toast(page)).toHaveText(RETURNED)
    expect(await seen()).toEqual(STILL_CHECKING)
    expect(server.calls().filter((name) => name === 'm6')).toHaveLength(1)
  })

  test('메뉴를 누르고 새 화면을 그리기 전에 앞 상세가 거절돼도, 뒤로 가면 그 상세가 열린다', async ({ page, server }) => {
    useMembers(server)
    const holdAddress = await checkBeforeAddress(page)
    await openAsHead(page, server, { path: DETAIL })
    const { name } = parts(page)
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    server.next('m6', accessDenied)
    const held = server.hold('m6')
    await button(page, '회원 상세 다시 읽기').click()
    await held.arrived
    const seen = await holdAddress('now')
    await menus(page).subNav.getByRole('link', { name: '등록 신청' }).click()
    await expect(page).toHaveURL('/centers/c1/requests')
    await expect(name).toBeVisible()
    held.release()
    await expect(page).toHaveURL(LIST)
    await expect(toast(page)).toHaveText(RETURNED)
    expect(await seen()).toEqual(STILL_CHECKING)
    // 옮기던 주소의 자리가 바뀐 것이라 떠난 상세는 방문 기록에 남아 있다.
    await page.goBack()
    await expect(page).toHaveURL(DETAIL)
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    await page.goForward()
    await expect(page).toHaveURL(LIST)
    await expect(parts(page).detail).toHaveText(PICK)
  })

  test('새 주소를 그리기 전에 뒤로 가 떠난 상세로 곧장 돌아와도 확인이 끝나면 열린다', async ({ page, server }) => {
    useMembers(server)
    const holdAddress = await checkBeforeAddress(page)
    await openAsHead(page, server, { path: DETAIL })
    const { name } = parts(page)
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    server.next('m6', accessDenied)
    const held = server.hold('m6')
    const check = server.hold('me')
    await button(page, '회원 상세 다시 읽기').click()
    await held.arrived
    await holdAddress('now')
    await menus(page).subNav.getByRole('link', { name: '등록 신청' }).click()
    await expect(page).toHaveURL('/centers/c1/requests')
    held.release()
    await check.arrived
    await expect(page).toHaveURL('/')
    await page.goBack()
    await expect(page).toHaveURL(DETAIL)
    check.release()
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
  })

  test('확인에 실패했다가 다시 시도해 목록으로 가도 까닭을 알린다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: DETAIL })
    await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
    server.next('m6', accessDenied)
    server.next('me', unavailable)
    await button(page, '회원 상세 다시 읽기').click()
    await expect(page.getByText('로그인한 계정을 확인하지 못했어요.')).toBeVisible()
    await expect(toast(page)).toHaveCount(0)
    await button(page, '다시 시도').click()
    await expect(page).toHaveURL(LIST)
    await expect(toast(page)).toHaveText(RETURNED)
  })

  test('확인에 실패한 화면을 새로고침하는 사이 계정이 바뀌었으면 첫 화면으로 가고 알리지 않는다', async ({ page, server }) => {
    useMembers(server)
    for (const next of [HEAD, { ...HEAD, accountId: 'account-other' }]) {
      await openAsHead(page, server, { path: DETAIL })
      await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
      server.next('m6', accessDenied)
      server.next('me', unavailable)
      await button(page, '회원 상세 다시 읽기').click()
      await expect(page.getByText('로그인한 계정을 확인하지 못했어요.')).toBeVisible()
      server.signIn(next)
      await page.reload()
      if (next === HEAD) {
        await expect(page).toHaveURL(LIST)
        await expect(toast(page)).toHaveText(RETURNED)
      } else {
        await expect(page).toHaveURL('/centers/c1/classes')
        await expect(page.getByRole('heading', { name: '수업 일정', level: 1 })).toBeVisible()
        await expect(toast(page)).toHaveCount(0)
      }
    }
  })

  test('알림이 떠 있는 동안 센터를 바꾸면 거둔다', async ({ page, server }) => {
    useMembers(server)
    await openAsAppAdminInCenter(page, server, { path: DETAIL })
    await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
    server.next('m6', accessDenied)
    await button(page, '회원 상세 다시 읽기').click()
    await expect(toast(page)).toHaveText(RETURNED)
    await (await openSwitch(page, staffCenter('c1'))).getByRole('button', { name: '가상 센터 c2' }).click()
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(toast(page)).toHaveCount(0, { timeout: 500 })
  })

  test('돌아온 목록도 거절돼 첫 화면으로 가면 목록으로 돌아왔다는 알림을 거둔다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: DETAIL })
    await expect(parts(page).name).toHaveText('알렉산드라 마리아 가상로바')
    server.next('m6', accessDenied)
    const held = server.hold('query')
    await button(page, '회원 상세 다시 읽기').click()
    await held.arrived
    await expect(toast(page)).toHaveText(RETURNED)
    server.next('query', accessDenied)
    held.release()
    await expect(page).toHaveURL('/centers/c1/classes')
    await expect(page.getByRole('heading', { name: '수업 일정', level: 1 })).toBeVisible()
    await expect(toast(page)).toHaveCount(0, { timeout: 500 })
  })

  test('떠난 회원의 늦은 403은 지금 화면을 그대로 두고 알리지도 않는다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    const told = await watchFor(page, RETURNED)
    const held = server.hold('m1')
    server.next('m1', accessDenied)
    await row(page, '강예시').click()
    await held.arrived
    await row(page, '서보기').click()
    const { name } = parts(page)
    await expect(name).toHaveText('서보기')
    server.forget()
    const late = page.waitForResponse('**/members/m1')
    held.release()
    await (await late).finished()
    await row(page, '최가상').click()
    await expect(name).toHaveText('최가상')
    expect(server.calls()).toEqual(['m9'])
    expect(await told()).toBe(0)
  })

  test('그사이 회원 조회를 잃었으면 첫 화면으로 간다', async ({ page, server }) => {
    useMembers(server)
    await openAsCoach(page, server, ['schedule_read', 'member_read'], { path: DETAIL })
    const { name, main } = parts(page)
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    const told = await watchFor(page, RETURNED)
    server.next('m6', accessDenied)
    const changed = page.getByRole('status').filter({ hasText: WORK_CHANGED })
    server.use({
      accountId: 'account-coach',
      loginId: 'example-coach',
      isAppAdmin: false,
      login: 'access',
      centers: [{
        adminId: 'admin-c1', centerId: 'c1', centerName: '가상 센터 c1', centerStatus: 'active',
        permissions: ['schedule_read'], role: 'coach', statusVersion: 1, version: 2,
      }],
    })
    await button(page, '회원 상세 다시 읽기').click()
    await expect(page).toHaveURL('/centers/c1/classes')
    await expect(changed).toHaveText(WORK_CHANGED)
    await expect(main).not.toContainText('알렉산드라')
    await expect(page.getByRole('heading', { name: '수업 일정', level: 1 })).toBeVisible()
    expect(await told()).toBe(0)
    await expect(menus(page).rail.getByRole('link', { name: '회원' })).toHaveCount(0)
  })

  test('앱 관리자는 고른 센터의 회원 목록으로 간다', async ({ page, server }) => {
    useMembers(server)
    await openAsAppAdminInCenter(page, server, { path: DETAIL })
    const { name, rows } = parts(page)
    await expect(name).toHaveText('알렉산드라 마리아 가상로바')
    server.next('m6', accessDenied)
    await button(page, '회원 상세 다시 읽기').click()
    await expect(page).toHaveURL(LIST)
    await expect(rows).toHaveCount(10)
    await expect(toast(page)).toHaveText(RETURNED)
    await expect(page.getByRole('banner')).toContainText('가상 센터 c1')
  })

  test('목록이 거절되면 첫 화면으로 간다', async ({ page, server }) => {
    useMembers(server)
    await openAsHead(page, server, { path: LIST })
    await expect(parts(page).rows).toHaveCount(10)
    server.next('query', accessDenied)
    const told = await watchFor(page, RETURNED)
    await button(page, '회원 목록 다시 읽기').click()
    await expect(page).toHaveURL('/centers/c1/classes')
    await expect(page.getByRole('heading', { name: '수업 일정', level: 1 })).toBeVisible()
    expect(await told()).toBe(0)
  })
})

test('AW-12·13: 서버로 읽기만 보내고, 이름과 번호를 주소와 저장소와 콘솔에 남기지 않는다', async ({ page, server }) => {
  useMembers(server)
  const sent: string[] = []
  page.on('request', (request) => {
    const { pathname, search } = new URL(request.url())
    const call = `${request.method()} ${pathname}${search}`
    // 메뉴의 대기 건수는 틀이 읽는다. 화면의 조회와 차례가 정해져 있지 않아 뺀다.
    if (call === 'GET /api/v1/admin/centers/c1/join-requests/pending-count') return
    if (pathname.startsWith('/api/') && !pathname.includes('/auth/')) sent.push(call)
  })
  await openAsHead(page, server, { path: LIST })
  const { nameField, rows, name } = parts(page)
  await nameField.fill('알렉')
  await expect(rows).toHaveCount(1)
  await row(page, '알렉산드라').click()
  await expect(name).toHaveText('알렉산드라 마리아 가상로바')
  await button(page, '지난 예약 보기').click()
  await button(page, '회원 상세 다시 읽기').click()
  await expect.poll(() => sent.length).toBe(5)
  const api = '/api/v1/admin'
  expect(sent).toEqual([
    `GET ${api}/me/centers`,
    `POST ${api}/centers/c1/members/query`,
    `POST ${api}/centers/c1/members/query`,
    `GET ${api}/centers/c1/members/m6`,
    `GET ${api}/centers/c1/members/m6`,
  ])
  await expect(page).toHaveURL(DETAIL)
})
