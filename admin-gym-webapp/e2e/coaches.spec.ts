import type { Page } from '@playwright/test'
import type { AdminCentersSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed } from './fake/auth'
import { UNKNOWN } from './fake/commands'
import { leaveTo, menus, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, pressSettles } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import {
  askCoach,
  box,
  closeSecret,
  COACHES,
  COACHES_PATH,
  confirm,
  createButton,
  detailTitle,
  form,
  listTitle,
  loginField,
  makeCoach,
  NEW_PATH,
  newTitle,
  rows,
  run,
  secret,
  serveCoaches,
} from './fake/staff'
import { ALL_WIDTHS, expect, expectReasonInView, expectReasonStays, look, SIZES, test } from './fake/test'

// AW-51 코치 목록, AW-52 코치 생성(작업 6-1). 임시 비밀번호 창은 temporary-password.spec.ts에 있다.
test.use({ workScreens: true })

const WIDTHS = [...ALL_WIDTHS, 599, 600, 1023]
const START = ['schedule_read', 'roster_read', 'attendance_write', 'notice_read']
const HELP = '영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자예요. 대문자는 소문자로 바꿔 저장해요.'
const WRONG = '아이디는 영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자까지 적을 수 있어요.'
const TAKEN = '이미 쓰는 아이디예요. 다른 아이디를 입력해 주세요.'
const LOST = '생성됐는지 확인하지 못했어요. 다시 생성하지 마세요.'
const HOW = '코치 목록에서 이 아이디와 맡길 업무가 맞는지 확인해 주세요.'
const ASK_OPERATOR = '계속 확인되지 않으면 운영자에게 문의해 주세요.'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const summary = (page: Page) => page.getByText('고칠 곳이 있어요').locator('xpath=ancestor::*[@tabindex="-1"][1]')
const picker = (page: Page) => page.getByRole('region', { name: '맡길 업무' })
const cut = (page: Page) => page.getByRole('dialog', { name: '함께 해제되는 업무가 있어요' })
const checked = (page: Page) => picker(page).getByRole('checkbox', { checked: true })
const names = async (page: Page) =>
  checked(page).evaluateAll((boxes) => boxes.map((it) => (it as HTMLInputElement).labels![0]!.textContent))
const suspendedNow = succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended', statusVersion: 2 }])

test('AW-51 list: 메뉴에서 열면 비활성까지 모두 보이고, 고르기 전에는 옆이 비어 있다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server)
  await menus(page).rail.getByRole('link', { name: '직원 관리' }).click()
  await expect(page).toHaveURL(COACHES_PATH)
  await expect(listTitle(page)).toBeFocused()
  await expect(page.getByRole('region', { name: '코치 목록' })).toContainText('코치 목록4명')
  await expect(rows(page)).toHaveText([
    'example-coach수업 일정 조회, 수업 참석자 명단 조회 외 3개활성',
    'example-coach-2수업 일정 조회, 수업 참석자 명단 조회 외 3개활성',
    'example-coach-3수업 일정 조회, 수업 참석자 명단 조회 외 2개비활성',
    'example-coach-4수업 일정 조회, 수업 참석자 명단 조회 외 8개활성',
  ])
  await expect(rows(page).getByRole('link')).toHaveText(COACHES.map(({ loginId }) => loginId))
  await expect(page.getByText('코치를 골라 주세요')).toBeVisible()
  await expect(page.getByText('목록에서 고르면 여기에 상세가 보여요.')).toBeVisible()
  await look(page, WIDTHS)
})

test('AW-51 list-empty: 코치가 없으면 만들면 보인다고 알린다', async ({ page, server }) => {
  serveCoaches(server, [])
  await openAsHead(page, server, { path: COACHES_PATH })
  await expect(page.getByText('등록된 코치가 없어요')).toBeVisible()
  await expect(page.getByText('코치 계정을 만들면 여기에 보여요.')).toBeVisible()
  await expect(page.getByText('0명')).toHaveCount(0)
  await look(page, WIDTHS)
})

test('AW-51 list-loading, list-error: 읽지 못하면 비었다고 하지 않고, 다시 읽다 실패하면 앞의 목록이 남는다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  fake.answers.list = unavailable
  const held = server.hold('coaches')
  await openAsHead(page, server, { path: COACHES_PATH })
  await expect(page.getByText('코치 목록을 불러오고 있어요')).toBeVisible()
  await look(page)
  held.release()
  await expect(page.getByText('코치 목록을 불러오지 못했어요')).toBeVisible()
  await expect(page.getByText('등록된 코치가 없어요')).toHaveCount(0)
  await look(page, WIDTHS)
  fake.answers.list = fake.usual.list
  await button(page, '다시 시도').click()
  await expect(rows(page)).toHaveCount(4)
  await expect(listTitle(page)).toBeFocused()

  fake.answers.list = unavailable
  await button(page, '코치 목록 다시 읽기').click()
  await expect(button(page, '다시 시도')).toBeVisible()
  await expect(rows(page)).toHaveCount(4)
  await look(page)
})

test('AW-52 new: PC는 목록 옆에, 1024px보다 좁으면 새 화면으로 열리고 처음 권한은 넷이다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: COACHES_PATH })
  await page.getByRole('link', { name: '코치 생성' }).click()
  await expect(page).toHaveURL(NEW_PATH)
  await expect(newTitle(page)).toBeFocused()
  await expect(rows(page)).toHaveCount(4)
  await expect(loginField(page)).toHaveValue('')
  await expect(loginField(page)).toHaveAccessibleDescription(HELP)
  expect(await names(page)).toEqual(['수업 일정 조회', '수업 참석자 명단 조회', '출석 체크', '공지 조회'])
  await expect(picker(page)).toContainText('4개 고름')
  await expect(picker(page).getByRole('group')).toHaveCount(4)
  await look(page, WIDTHS)

  // 고치지 않았으면 묻지 않고 돌아간다.
  await page.setViewportSize({ width: 360, height: 760 })
  await expect(listTitle(page)).toBeHidden()
  await page.getByRole('banner').getByRole('link', { name: '코치 목록으로' }).click()
  await expect(page).toHaveURL(COACHES_PATH)
  await expect(rows(page)).toHaveCount(4)
  await page.getByRole('link', { name: '코치 생성' }).click()
  await loginField(page).fill('example')
  await form(page).getByRole('link', { name: '취소' }).click()
  await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
})

// 단계 6 문서의 표다. 하나만 남긴 데서 고르면 함께 골라지는 것과, 그 까닭이 보이는 곳
const NEEDS: [string, string[]][] = [
  ['수업 참석자 명단 조회', ['수업 일정 조회']],
  ['출석 체크', ['수업 일정 조회', '수업 참석자 명단 조회']],
  ['수업 관리', ['수업 일정 조회']],
  ['회원 등록 신청 관리', ['회원 조회']],
  ['예약 관리', ['회원 조회']],
  ['수강권 조회', ['회원 조회']],
  ['수강권 관리', ['회원 조회', '수강권 조회']],
  ['관리자 활동 이력 조회', ['회원 조회', '수강권 조회']],
  ['공지 관리', ['공지 조회']],
]

test('AW-52 new-auto: 규칙 아홉이 모두 선행 권한을 함께 고르고 까닭을 알린다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  /** 모두 푼다. 간접 영향까지 한 번에 풀린다. */
  const clear = async () => {
    for (const name of ['수업 일정 조회', '회원 조회', '공지 조회']) {
      if (!(await box(page, name).isChecked())) continue
      const asks = (await box(page, name).getAttribute('aria-describedby')) !== null
      await box(page, name).click()
      if (asks) await button(page, '모두 해제').click()
      await expect(box(page, name)).not.toBeChecked()
    }
    await expect(checked(page)).toHaveCount(0)
    await expect(picker(page)).toContainText('0개 고름')
  }
  for (const [name, needs] of NEEDS) {
    await clear()
    await box(page, name).check()
    expect((await names(page)).toSorted()).toEqual([...needs, name].toSorted())
    await expect(picker(page).getByRole('status')).toHaveText(`${needs.join(', ')} 권한도 함께 골랐어요.`)
    for (const need of needs) await expect(box(page, need)).toHaveAccessibleDescription(new RegExp(`${name}에 필요해요$`))
    await expect(box(page, name)).toHaveAccessibleDescription('')
  }
  await clear()
  // 이미 다 골라 둔 것은 함께 골랐다고 하지 않는다.
  await box(page, '회원 조회').check()
  await box(page, '예약 관리').check()
  await expect(picker(page).getByRole('status')).toHaveText('')
  await box(page, '수강권 관리').check()
  await expect(picker(page).getByRole('status')).toHaveText('수강권 조회 권한도 함께 골랐어요.')
  await look(page, WIDTHS)
})

test('cut: 풀 때 간접 영향까지 물어, 그대로 두면 그대로이고 모두 해제하면 함께 풀린다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await box(page, '관리자 활동 이력 조회').check()
  await box(page, '수강권 관리').check()
  const before = await names(page)
  await box(page, '회원 조회').click()
  await drawn(cut(page))
  await expect(cut(page)).toHaveText(
    '함께 해제되는 업무가 있어요회원 조회 권한이 있어야 할 수 있는 업무예요. 함께 해제할까요?수강권 조회수강권 관리관리자 활동 이력 조회그대로 두기모두 해제',
  )
  await look(page, WIDTHS)
  // 휴대폰에서도 가운데 작은 창이다.
  await page.setViewportSize({ width: 360, height: 760 })
  expect((await cut(page).boundingBox())!.width).toBeLessThan(360)
  await button(page, '그대로 두기').click()
  await expect(cut(page)).toHaveCount(0)
  expect(await names(page)).toEqual(before)
  await expect(box(page, '회원 조회')).toBeFocused()

  await box(page, '회원 조회').press('Space')
  await drawn(cut(page))
  await page.keyboard.press('Escape')
  await expect(cut(page)).toHaveCount(0)
  expect(await names(page)).toEqual(before)

  await box(page, '회원 조회').click()
  await button(page, '모두 해제').click()
  await expect(cut(page)).toHaveCount(0)
  await expect(box(page, '회원 조회')).toBeFocused()
  expect(await names(page)).toEqual(['수업 일정 조회', '수업 참석자 명단 조회', '출석 체크', '공지 조회'])
  // 기대는 업무가 없으면 묻지 않는다.
  await box(page, '출석 체크').uncheck()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('권한을 모두 풀어도 만들 수 있고, 확인창에 대시보드만 볼 수 있다고 나온다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await box(page, '수업 일정 조회').click()
  await button(page, '모두 해제').click()
  await box(page, '공지 조회').uncheck()
  await askCoach(page, 'example-coach-5')
  await expect(confirm(page)).toContainText('맡길 업무없음(대시보드만 볼 수 있어요)')
  await run(page).click()
  await expect(secret(page)).toBeVisible()
  expect(fake.sent()[0]!.permissions).toEqual([])
  await closeSecret(page)
  await expect(rows(page).filter({ hasText: 'example-coach-5' })).toContainText('맡은 업무 없음')
})

test('AW-52 new-invalid: 비었거나 규칙에 맞지 않으면 확인창을 열지 않고 요약과 칸에 알린다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await loginField(page).fill('   ')
  await createButton(page).click()
  await expect(summary(page)).toBeFocused()
  await expect(summary(page)).toHaveText('고칠 곳이 있어요아이디를 입력해 주세요.')
  for (const wrong of ['코치5', 'abc', 'a'.repeat(31), 'ab cd', 'coach@5']) {
    await loginField(page).fill(wrong)
    await expect(summary(page)).toHaveText(`고칠 곳이 있어요${WRONG}`)
    await loginField(page).press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await expect(loginField(page)).toHaveAttribute('aria-invalid', 'true')
  await look(page, WIDTHS)
  await summary(page).getByRole('button').click()
  await expect(loginField(page)).toBeFocused()
  expect(fake.sent()).toEqual([])
})

test('한글 입력기로 치는 동안 글자가 깨지지 않고, 조합을 끝내는 Enter는 내지 않는다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await loginField(page).focus()
  const keyboard = await page.context().newCDPSession(page)
  const compose = (text: string) =>
    keyboard.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
  await page.keyboard.type('Coach')
  for (const text of ['ㅋ', '코', '콬']) {
    await compose(text)
    await expect(loginField(page)).toHaveValue(`Coach${text}`)
  }
  // 입력기가 받은 Enter는 화면에 229로 온다.
  await keyboard.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', code: 'Enter', windowsVirtualKeyCode: 229 })
  await keyboard.send('Input.insertText', { text: '콬' })
  await expect(loginField(page)).toHaveValue('Coach콬')
  await expect(summary(page)).toHaveCount(0)
  await loginField(page).press('Enter')
  await expect(summary(page)).toContainText(WRONG)
  // 적은 대문자는 칸에서 바꾸지 않는다.
  await loginField(page).focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await expect(loginField(page)).toHaveValue('Coach')
  await expect(summary(page)).toHaveCount(0)
})

test('AW-52 new-ask: 붙여 넣은 아이디를 다듬어 보이고, 취소하면 입력이 남으며, 두 번 눌러도 한 번 간다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await loginField(page).focus()
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', '\t Example.Coach_5-A\u00a0\n')
    if (document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))) {
      document.execCommand('insertText', false, data.getData('text/plain'))
    }
  })
  await box(page, '공지 관리').check()
  await createButton(page).click()
  await expect(confirm(page)).toHaveText(
    '코치 계정을 만들까요?아이디example.coach_5-a맡길 업무수업 일정 조회수업 참석자 명단 조회출석 체크공지 조회공지 관리생성하면' +
      '임시 비밀번호는 바로 다음 창에서 한 번만 보여요. 본인이 맞는지 확인한 뒤 직접 전달해 주세요.코치는 처음 로그인할 때 새 비밀번호를 정해야 해요.닫기생성',
  )
  await look(page, WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(createButton(page)).toBeFocused()
  await expect(checked(page)).toHaveCount(5)
  expect(fake.sent()).toEqual([])

  await createButton(page).click()
  const held = server.hold('coaches')
  await drawn(confirm(page))
  // 화면을 다시 그리기 전에 두 번 누른 것까지 본다.
  await run(page).evaluate((element: HTMLElement) => {
    element.click()
    element.click()
  })
  await held.arrived
  await run(page, '생성하는 중').click({ force: true })
  await page.keyboard.press('Escape')
  await expect(confirm(page)).toBeVisible()
  await look(page)
  held.release()
  await expect(secret(page)).toBeVisible()
  expect(fake.sent()).toEqual([
    { loginId: 'example.coach_5-a', permissions: [...START, 'notice_manage'], requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) },
  ])
  await closeSecret(page)
})

test('AW-52 new-taken: 창을 닫고 칸에 알리며, 다듬은 값이 같으면 다시 보내지 않고 고치면 만든다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  fake.answers.create = changed
  await openAsHead(page, server, { path: NEW_PATH })
  await makeCoach(page, 'example-coach')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(loginField(page)).toBeFocused()
  await expect(loginField(page)).toHaveValue('example-coach')
  await expect(loginField(page)).toHaveAccessibleDescription(`${TAKEN} ${HELP}`)
  await expect(summary(page)).toHaveText(`고칠 곳이 있어요${TAKEN}`)
  await look(page, WIDTHS)
  await pressSettles(page)
  await loginField(page).fill(' Example-Coach')
  await createButton(page).click()
  await expect(loginField(page)).toHaveAccessibleDescription(`${TAKEN} ${HELP}`)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(fake.sent()).toHaveLength(1)

  fake.answers.create = fake.usual.create
  await loginField(page).fill('example-coach-9')
  await expect(page.getByText(TAKEN)).toHaveCount(0)
  await makeCoach(page, 'example-coach-9')
  await expect(secret(page)).toBeVisible()
  await closeSecret(page)
  await expect(detailTitle(page, 'example-coach-9')).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(rows(page)).toHaveCount(5)
})

test('AW-52 new-unknown: 다듬은 아이디가 같은 생성만 막고, 다른 아이디는 만든다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  fake.answers.create = disconnect
  server.always('commandResult', UNKNOWN)
  await openAsHead(page, server, { path: NEW_PATH })
  await makeCoach(page, ' Example-Coach-5')
  await expect(confirm(page).getByRole('alert')).toHaveText(
    `생성됐는지 확인하지 못했어요다시 생성하지 마세요. ${HOW} ${ASK_OPERATOR}`,
  )
  expect(server.bodies('commandResult').at(-1)).toMatchObject({
    operation: 'issue_coach',
    centerId: 'c1',
    input: { loginId: 'example-coach-5', permissions: START },
  })
  await look(page, WIDTHS)
  await run(page, '돌아가기').click()
  const notice = page.getByRole('alert')
  await expect(notice).toHaveText(
    `${LOST}${HOW} 방금 만든 계정이 맞는지 확인한 뒤에만 비밀번호를 초기화해서 전달해 주세요. ${ASK_OPERATOR}목록에서 확인`,
  )
  await expect(createButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(createButton(page)).toHaveAccessibleDescription(new RegExp(LOST))
  await look(page, WIDTHS)
  await loginField(page).press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 다른 화면에 다녀와도 막혀 있다.
  await notice.getByRole('link', { name: '목록에서 확인' }).click()
  await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
  await expect(page).toHaveURL(COACHES_PATH)
  await page.getByRole('link', { name: '코치 생성' }).click()
  await expect(notice).toHaveCount(0)
  await loginField(page).fill('EXAMPLE-coach-5 ')
  await expect(notice).toBeVisible()
  await expect(createButton(page)).toHaveAttribute('aria-disabled', 'true')
  fake.answers.create = fake.usual.create
  await makeCoach(page, 'example-coach-6')
  await expect(secret(page)).toBeVisible()
  expect(fake.sent().map(({ loginId }) => loginId)).toEqual(['example-coach-5', 'example-coach-6'])
  await closeSecret(page)
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: 결과를 모르거나 정지됐는지 모르는 채 창을 닫아도 막힌 이유가 화면 안에 있다`, async ({ page, server }) => {
    const fake = serveCoaches(server)
    fake.answers.create = disconnect
    server.always('commandResult', UNKNOWN)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: NEW_PATH })
    await makeCoach(page, 'example-coach-5')
    await expect(confirm(page).getByRole('alert')).toBeVisible()
    await run(page, '돌아가기').click()
    await expectReasonInView(page, LOST)
    await expectReasonStays(page, LOST, createButton(page))

    fake.answers.create = changed
    server.always('centers', unavailable)
    await makeCoach(page, 'example-coach-6')
    await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
    await run(page, '돌아가기').click()
    await expectReasonInView(page, '센터 상태를 확인하지 못했어요. 생성하지 않았어요. 센터 상태를 다시 확인해 주세요.')
  })
}

test('정지됐는지 다시 확인해 정지가 아니면 이미 쓰는 아이디라고 칸에 알린다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  fake.answers.create = changed
  server.always('centers', succeed<AdminCentersSuccess>(HEAD.centers))
  await openAsHead(page, server, { path: NEW_PATH })
  await askCoach(page, 'example-coach')
  server.always('centers', unavailable)
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
  await run(page, '돌아가기').click()
  await expect(createButton(page)).toHaveAttribute('aria-disabled', 'true')
  server.always('centers', succeed<AdminCentersSuccess>(HEAD.centers))
  await page.getByRole('alert').getByRole('button', { name: '다시 확인' }).click()
  await expect(loginField(page)).toHaveAccessibleDescription(`${TAKEN} ${HELP}`)
  await expect(loginField(page)).toBeFocused()
  await expect(createButton(page)).not.toHaveAttribute('aria-disabled')
  await expect(page.getByText('센터 상태를')).toHaveCount(0)
})

test('그사이 센터가 정지됐으면 이미 쓰는 아이디라고 하지 않고 입력을 남긴다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  fake.answers.create = changed
  await openAsHead(page, server, { path: NEW_PATH })
  await askCoach(page, 'example-coach-5')
  server.always('centers', suspendedNow)
  await run(page).click()
  await expect(confirm(page).getByRole('alert')).toHaveText(
    '그사이 센터가 정지됐어요생성하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 생성해 주세요.',
  )
  await run(page, '돌아가기').click()
  await expect(loginField(page)).toHaveValue('example-coach-5')
  await expect(page.getByText(TAKEN)).toHaveCount(0)
  await expect(createButton(page)).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  expect(fake.sent()).toHaveLength(1)
})

test('suspended: 정지 센터의 최고 관리자는 목록만 보고, 주소로 열어도 만들지 못한다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: COACHES_PATH, suspended: true })
  await expect(rows(page)).toHaveCount(4)
  await expect(page.getByRole('link', { name: '코치 생성' })).toHaveCount(0)
  await expect(button(page, '코치 생성')).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, '코치 생성')).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  await look(page, WIDTHS)
  await move(page, NEW_PATH)
  await loginField(page).fill('example-coach-5')
  await loginField(page).press('Enter')
  await createButton(page).click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await loginField(page).fill('')
  await look(page)
  expect(fake.sent()).toEqual([])
})

test('앱 관리자는 정지 센터에서도 만들고, 사유 없이 같은 값을 보낸다', async ({ page, server }) => {
  const fake = serveCoaches(server, [])
  await openAsAppAdminInCenter(page, server, { path: NEW_PATH, suspended: true })
  await makeCoach(page, 'example-coach-5')
  await expect(secret(page)).toBeVisible()
  expect(fake.sent()).toEqual([{ loginId: 'example-coach-5', permissions: START, requestId: expect.any(String) }])
  await closeSecret(page)
})

test('list-coach: 권한을 다 가진 코치에게도 메뉴가 없고, 주소로 들어와도 직원을 조회하지 않는다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsCoach(page, server, [
    'schedule_read', 'roster_read', 'attendance_write', 'class_manage', 'member_read', 'application_manage',
    'booking_manage', 'pass_read', 'pass_manage', 'history_read', 'notice_read', 'notice_manage',
  ])
  await expect(menus(page).rail.getByRole('link', { name: '공지' })).toBeVisible()
  await expect(page.getByRole('link', { name: '직원 관리' })).toHaveCount(0)
  for (const path of [COACHES_PATH, NEW_PATH, `${COACHES_PATH}/account-example-coach`]) {
    await move(page, path)
    await expect(page.getByText('볼 수 없는 화면이에요')).toBeVisible()
    await expect(form(page)).toHaveCount(0)
  }
  await page.goto(NEW_PATH)
  await expect(page.getByText('볼 수 없는 화면이에요')).toBeVisible()
  await look(page)
  expect(server.calls()).not.toContain('coaches')
  expect(server.calls()).not.toContain('account-example-coach')
})

test('서버가 값을 받지 않으면 창에서 알리고 입력은 남으며, 일시 장애면 같은 요청으로 다시 시도한다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  fake.answers.create = reject(400, 'INVALID_INPUT')
  await openAsHead(page, server, { path: NEW_PATH })
  await makeCoach(page, 'example-coach-5')
  await expect(confirm(page).getByRole('alert')).toHaveText(
    '생성하지 못했어요아이디와 맡길 업무를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
  )
  await look(page)
  await run(page, '돌아가기').click()
  await expect(loginField(page)).toHaveValue('example-coach-5')

  fake.answers.create = unavailable
  await makeCoach(page, 'example-coach-6')
  await expect(confirm(page).getByRole('alert')).toHaveText('잠시 문제가 생겼어요생성하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
  fake.answers.create = fake.usual.create
  await run(page, '다시 시도').click()
  await expect(secret(page)).toBeVisible()
  const again = fake.sent().filter(({ loginId }) => loginId === 'example-coach-6')
  expect(again.length).toBeGreaterThan(1)
  expect(new Set(again.map(({ requestId }) => requestId)).size).toBe(1)
  await closeSecret(page)
})

test('권한으로 거절되면 소속부터 다시 확인해, 그대로면 목록에서 알리고 잃었으면 첫 화면으로 간다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  fake.answers.create = reject(403, 'ACCESS_DENIED')
  await openAsHead(page, server, { path: NEW_PATH })
  await makeCoach(page, 'example-coach-5')
  await expect(page).toHaveURL(COACHES_PATH)
  await expect(page.getByRole('status').filter({ hasText: '코치 계정을 만들지 않았어요. 잠시 뒤 다시 시도해 주세요.' })).toBeVisible()
  await expect(rows(page)).toHaveCount(4)

  await page.getByRole('link', { name: '코치 생성' }).click()
  await askCoach(page, 'example-coach-6')
  server.always('centers', succeed<AdminCentersSuccess>([{ ...center('coach', ['schedule_read']), version: 2 }]))
  await run(page).click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('link', { name: '직원 관리' })).toHaveCount(0)
})
