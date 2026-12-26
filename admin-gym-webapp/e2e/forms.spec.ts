import type { Page } from '@playwright/test'
import { HEAD_NEW, serveAccounts } from './fake/accounts'
import { reject, type FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { openSwitch, staffCenter } from './fake/centers'
import { CLASS_NEW, serveClassNew } from './fake/class-new'
import { serveClassTypes, TYPES_PATH } from './fake/class-types'
import { CLASS_SAVED } from './fake/commands'
import { accountButton, logOut, menus } from './fake/frame'
import { button } from './fake/login'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'
import { ASK, dialog, fillIssue, issueForm, submit, TRY, tryTitle } from './fake/try'

// 입력 칸, 오류 요약, 고정 실행 줄, 나가기 확인(작업 3-1). 화면은 개발 서버에만 있는 시험용 화면이다.

const LEAVE = '입력한 내용이 사라져요'
const members = (page: Page) => page.getByRole('heading', { name: '회원 목록' })
const schedule = (page: Page) => page.getByRole('heading', { name: '수업 일정' })
const nameField = (page: Page) => page.getByLabel('수강권 이름')

async function openTry(page: Page, server: FakeAuth, width = 1440) {
  await page.setViewportSize({ width, height: width === 360 ? 760 : 900 })
  await openAsHead(page, server)
  await expect(schedule(page)).toBeVisible()
  // 뒤로 가기로 돌아갈 화면이 있게 메뉴처럼 옮겨 온다.
  await page.evaluate(
    async ([routes, path]) => ((await import(routes!)) as typeof import('../src/app/routes')).router.navigate(path!),
    ['/src/app/routes.tsx', TRY],
  )
  await expect(tryTitle(page)).toBeFocused()
}

test('AW-30 new-invalid: 틀린 채 내면 요약이 초점을 받고, 한 줄을 누르면 그 칸으로 간다', async ({ page, server }) => {
  for (const width of [360, 1440]) {
    await openTry(page, server, width)
    await submit(page).click()
    const summary = page.getByRole('alert')
    await expect(summary).toBeFocused()
    await expect(summary).toHaveText(
      '고칠 곳이 있어요수강권 이름을 입력해 주세요.횟수제와 기간제 중에 골라 주세요.시작일을 골라 주세요.종료일을 골라 주세요.시작 시각을 골라 주세요.전체 횟수를 입력해 주세요.횟수를 입력하거나 제한 없음을 골라 주세요.수업 종류를 골라 주세요.수업 종류를 하나 이상 골라 주세요.',
    )
    const form = issueForm(page)
    for (const [message, field] of [
      ['수강권 이름을 입력해 주세요.', nameField(page)],
      ['횟수제와 기간제 중에 골라 주세요.', form.getByRole('radio', { name: '횟수제' })],
      ['종료일을 골라 주세요.', form.getByLabel('종료일')],
      ['시작 시각을 골라 주세요.', form.getByLabel('시작 시각')],
      ['전체 횟수를 입력해 주세요.', form.getByLabel('전체 횟수')],
      ['수업 종류를 골라 주세요.', form.getByRole('combobox', { name: '수업 종류' })],
      [
        '수업 종류를 하나 이상 골라 주세요.',
        width === 360
          ? form.getByRole('button', { name: '골라 주세요', exact: true })
          : form.getByRole('checkbox', { name: '기구 필라테스' }),
      ],
    ] as const) {
      await summary.getByRole('button', { name: message }).click()
      await expect(field).toBeFocused()
      await expect(field).toBeInViewport({ ratio: 1 })
    }
    await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(nameField(page)).toHaveAccessibleDescription('수강권 이름을 입력해 주세요.')
    // 고치면 그 줄만 바로 사라진다.
    await nameField(page).fill('그룹 20회권')
    await expect(summary).not.toContainText('수강권 이름을')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await look(page, ALL_WIDTHS)
  }
})

test('칸끼리 이어진 검사: 기간제나 제한 없음을 고르면 숫자 칸이 막히고 그 오류가 사라지며, 되돌리면 적던 값이 있다', async ({
  page,
  server,
}) => {
  await openTry(page, server)
  const form = issueForm(page)
  const [total, limit] = [form.getByLabel('전체 횟수'), form.getByLabel('취소 가능 횟수')]
  await total.fill('2.5')
  await limit.fill('3')
  await form.getByLabel('시작일').fill('2027-06-11')
  await form.getByLabel('종료일').fill('2027-01-12')
  await submit(page).click()
  const summary = page.getByRole('alert')
  await expect(summary).toContainText('전체 횟수는 0 이상의 숫자로 입력해 주세요.')
  await expect(summary).toContainText('종료일은 시작일과 같거나 뒤여야 해요.')
  await form.getByLabel('시작일').fill('2027-01-12')
  await expect(summary).not.toContainText('종료일은')
  await form.getByRole('radio', { name: '기간제' }).check()
  await expect(total).toBeDisabled()
  await expect(total).toHaveValue('')
  await expect(summary).not.toContainText('전체 횟수')
  await form.getByRole('radio', { name: '횟수제' }).check()
  await expect(total).toHaveValue('2.5')
  await expect(summary).toContainText('전체 횟수는')

  await limit.fill('')
  await expect(summary).toContainText('횟수를 입력하거나 제한 없음을 골라 주세요.')
  await form.getByRole('checkbox', { name: '제한 없음' }).check()
  await expect(limit).toBeDisabled()
  await expect(summary).not.toContainText('제한 없음을')
})

test('글자 수: 이모지와 한글을 섞은 100자는 받고, 101자는 내기 전에 알리고 확인창을 열지 않는다', async ({ page, server }) => {
  await openTry(page, server)
  await fillIssue(page)
  const hundred = '가😀'.repeat(50)
  await nameField(page).fill(`${hundred}나`)
  await expect(issueForm(page).getByText('글자 수 101 / 100자')).toBeVisible()
  await expect(nameField(page)).toHaveAccessibleDescription('수강권 이름은 100자까지 적을 수 있어요.')
  await submit(page).click()
  await expect(page.getByRole('alert')).toHaveText('고칠 곳이 있어요수강권 이름은 100자까지 적을 수 있어요.')
  await nameField(page).fill(hundred)
  await expect(issueForm(page).getByText('글자 수 100 / 100자')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await submit(page).click()
  await expect(dialog(page, ASK)).toBeVisible()
})

test('칸의 모양: 시안과 같은 크기이고, 휴대폰은 한 줄에 한 칸, 여러 개 고르기는 눌러서 편다', async ({ page, server }) => {
  await openTry(page, server, 360)
  const form = issueForm(page)
  const box = async (label: string) => (await form.getByLabel(label).boundingBox())!
  expect(await box('수강권 이름')).toMatchObject({ x: 32, width: 296, height: 52 })
  expect((await box('종료일')).y).toBeGreaterThan((await box('시작일')).y + 52)
  expect((await box('전체 횟수')).width).toBe(168)
  const picker = form.getByRole('button', { name: '골라 주세요', exact: true })
  await expect(form.getByRole('checkbox', { name: '요가' })).toHaveCount(0)
  await picker.click()
  await form.getByRole('checkbox', { name: '요가' }).check()
  await form.getByRole('checkbox', { name: '기구 필라테스' }).check()
  await expect(form.getByRole('button', { name: '기구 필라테스, 요가' })).toHaveAttribute('aria-expanded', 'true')
  await look(page, ALL_WIDTHS)
  await page.setViewportSize({ width: 1440, height: 900 })
  expect((await box('종료일')).y).toBe((await box('시작일')).y)
  await expect(form.getByRole('checkbox', { name: '요가' })).toBeChecked()
  // 넓은 화면에서도 960px을 넘지 않는다.
  expect((await form.boundingBox())!.width).toBe(960)
})

test('고정 실행 줄: 휴대폰에서 하단 탭 바로 위에 붙고, 600px부터는 폼의 끝에 있다', async ({ page, server }) => {
  await openTry(page, server, 360)
  await expect(tryTitle(page)).toBeInViewport()
  const bar = async () => {
    const [cancel, run, tabs] = await Promise.all([
      issueForm(page).getByRole('link', { name: '취소' }).boundingBox(),
      submit(page).boundingBox(),
      menus(page).tabBar.boundingBox(),
    ])
    return { cancel: cancel!, run: run!, tabs: tabs! }
  }
  const phone = await bar()
  // 시안 new의 좌표
  expect(phone.run).toMatchObject({ y: 619, height: 52 })
  expect(phone.run.x).toBeCloseTo(92, 0)
  expect(phone.run.x + phone.run.width).toBe(344)
  expect(phone.cancel).toMatchObject({ x: 16, y: 619, height: 52 })
  expect(phone.tabs.y).toBe(619 + 52 + 12)
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const [form, run] = await Promise.all([issueForm(page).boundingBox(), submit(page).boundingBox()])
    expect(run!.height, `${width}px`).toBe(44)
    expect(run!.y + run!.height, `${width}px`).toBeCloseTo(form!.y + form!.height, 0)
    expect(run!.x + run!.width, `${width}px`).toBeCloseTo(form!.x + form!.width, 0)
  }
})

for (const height of [760, 400]) {
  test(`고정 실행 줄: 휴대폰(높이 ${height})에서 Tab으로 앞뒤로 옮긴 칸이 상단 바와 실행 줄에 가리지 않는다`, async ({
    page,
    server,
  }) => {
    await openTry(page, server, 360)
    await page.setViewportSize({ width: 360, height })
    const inputs = issueForm(page).locator('input, select, textarea, button:not([data-form-bar] *)')
    /** 초점을 받은 칸이 가려졌으면 그 이름. 폼을 벗어났으면 null */
    const covered = () =>
      page.evaluate(() => {
        const field = document.activeElement!
        if (!field.matches('form[aria-label="수강권 등록"] :is(input, select, textarea, button):not([data-form-bar] *)')) return null
        const { x, y, width, height } = field.getBoundingClientRect()
        const shown = [y + 2, y + height / 2, y + height - 2].every((at) => {
          const top = document.elementFromPoint(x + width / 2, at)
          return top !== null && (field.contains(top) || top.closest('label')?.contains(field) === true)
        })
        return shown ? '' : `${field.tagName} ${field.id} ${(field as HTMLInputElement).labels?.[0]?.textContent ?? ''}`
      })
    await nameField(page).focus()
    const hidden: string[] = []
    let seen = 0
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let found = await covered(); found !== null; found = await covered()) {
        seen += 1
        if (found) hidden.push(`${key}: ${found}`)
        await page.keyboard.press(key)
      }
      // 폼 끝의 실행 줄을 지나쳤으므로 되돌아온다.
      if (key === 'Tab') await page.keyboard.press('Shift+Tab')
    }
    expect(hidden).toEqual([])
    expect(seen).toBeGreaterThan(await inputs.count())
  })
}

test('AW-30 new-leave: 메뉴와 취소로 나갈 때 묻고, 계속 입력하기면 누른 곳에 초점과 입력이 남고, 나가기면 옮긴다', async ({
  page,
  server,
}) => {
  await openTry(page, server)
  // 적은 것이 없거나 지웠으면 묻지 않는다.
  await nameField(page).fill('그룹')
  await nameField(page).fill('')
  await menus(page).rail.getByRole('link', { name: '회원' }).click()
  await expect(members(page)).toBeFocused()
  await page.goBack()

  await nameField(page).fill('그룹 20회권')
  const link = menus(page).rail.getByRole('link', { name: '회원' })
  await link.click()
  const leaving = dialog(page, LEAVE)
  await expect(leaving).toHaveText(
    `${LEAVE}저장하지 않고 나가면 입력한 내용을 다시 불러올 수 없어요.계속 입력하기나가기`,
  )
  await expect(button(page, '계속 입력하기')).toBeFocused()
  await button(page, '계속 입력하기').click()
  await expect(leaving).toHaveCount(0)
  await expect(link).toBeFocused()
  await expect(page).toHaveURL(TRY)
  await expect(nameField(page)).toHaveValue('그룹 20회권')

  await issueForm(page).getByRole('link', { name: '취소' }).click()
  await expect(leaving).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(leaving).toHaveCount(0)
  await issueForm(page).getByRole('link', { name: '취소' }).click()
  await button(page, '나가기').click()
  await expect(members(page)).toBeFocused()
  await expect(leaving).toHaveCount(0)
})

test('뒤로 가기: 묻는 동안 주소와 입력이 그대로이고, 나가기면 앞 화면으로 간다', async ({ page, server }) => {
  await openTry(page, server)
  await nameField(page).fill('그룹 20회권')
  await page.evaluate(() => history.back())
  await expect(dialog(page, LEAVE)).toBeVisible()
  await expect(page).toHaveURL(TRY)
  await button(page, '계속 입력하기').click()
  await expect(nameField(page)).toHaveValue('그룹 20회권')
  await page.evaluate(() => history.back())
  await button(page, '나가기').click()
  await expect(schedule(page)).toBeFocused()
  await expect(page).toHaveURL('/centers/c1/classes')
})

test('센터 전환과 센터 목록으로 돌아가기: 센터를 고르기 전에 묻는다', async ({ page, server }) => {
  const [A, B] = [staffCenter('c1'), staffCenter('c2')]
  await openAsAppAdminInCenter(page, server, { path: TRY })
  await nameField(page).fill('그룹 20회권')
  const saved = () => page.evaluate(() => sessionStorage.getItem('gym-admin-center'))
  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await expect(dialog(page, LEAVE)).toBeVisible()
  expect(await saved()).toBe('c1')
  await button(page, '계속 입력하기').click()
  await expect(button(page, `${A.name}, 센터 전환`)).toBeFocused()
  await expect(nameField(page)).toHaveValue('그룹 20회권')

  await (await openSwitch(page, A)).getByRole('link', { name: '센터 목록으로 돌아가기' }).click()
  await button(page, '계속 입력하기').click()
  await expect(page).toHaveURL(TRY)
  expect(await saved()).toBe('c1')

  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await button(page, '나가기').click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(schedule(page)).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await saved()).toBe('c2')
})

test('태블릿의 옆 메뉴에서 나갈 때도 묻는다', async ({ page, server }) => {
  await openTry(page, server, 768)
  await nameField(page).fill('그룹 20회권')
  await menus(page).drawerButton.click()
  await menus(page).drawer.getByRole('link', { name: '회원 목록' }).click()
  await expect(dialog(page, LEAVE)).toBeVisible()
  await look(page, ALL_WIDTHS)
  await page.setViewportSize({ width: 768, height: 900 })
  await button(page, '계속 입력하기').click()
  await expect(menus(page).drawerButton).toBeFocused()
})

test('로그아웃: 적던 내용이 있으면 묻고, 계속 입력하기면 로그아웃하지 않는다', async ({ page, server }) => {
  await openTry(page, server)
  await nameField(page).fill('그룹 20회권')
  await logOut(page)
  await expect(dialog(page, LEAVE)).toBeVisible()
  await button(page, '계속 입력하기').click()
  await expect(accountButton(page)).toBeFocused()
  expect(server.calls()).not.toContain('logout')
  await logOut(page)
  await button(page, '나가기').click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('새로고침: 적던 내용이나 처리 중인 일이 있을 때만 브라우저가 묻는다', async ({ page, server }) => {
  await openTry(page, server)
  const asked: string[] = []
  page.on('dialog', (it) => {
    asked.push(it.type())
    void it.accept()
  })
  await page.reload()
  await expect(tryTitle(page)).toBeVisible()
  expect(asked).toEqual([])
  await nameField(page).fill('그룹 20회권')
  await page.reload()
  await expect(nameField(page)).toHaveValue('')
  expect(asked).toEqual(['beforeunload'])

  const held = server.hold('k9')
  await button(page, '저장').click()
  await held.arrived
  await page.reload()
  await expect(tryTitle(page)).toBeVisible()
  expect(asked).toEqual(['beforeunload', 'beforeunload'])
})

test('새로고침: 처리 중에 떠난 화면의 것이 남아 있으면 다른 화면에서도 브라우저가 묻는다', async ({ page, server }) => {
  await openTry(page, server)
  const asked: string[] = []
  page.on('dialog', (it) => {
    asked.push(it.type())
    void it.accept()
  })
  const held = server.hold('k9')
  await button(page, '저장').click()
  await held.arrived
  await menus(page).rail.getByRole('link', { name: '회원' }).click()
  await button(page, '나가기').click()
  await expect(members(page)).toBeFocused()
  await page.reload()
  await expect(members(page)).toBeVisible()
  expect(asked).toEqual(['beforeunload'])
})

test('권한을 다시 확인하러 떠날 때는 적던 내용이 있어도 묻지 않는다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server, { path: TRY })
  await nameField(page).fill('그룹 20회권')
  server.next('platformCenters', reject(403, 'ACCESS_DENIED'))
  await openSwitch(page, staffCenter('c1'))
  await expect(page).toHaveURL('/platform/centers')
  await expect(page.getByRole('heading', { name: '센터 목록' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('세션이 끝나면 적던 내용이 있어도 묻지 않고 로그인 화면으로 간다', async ({ page, server }) => {
  await openTry(page, server)
  await nameField(page).fill('그룹 20회권')
  server.endSession()
  await page.getByLabel('강사 이름').fill('박샘플')
  await button(page, '저장').click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toContainText('로그인이 끝났어요')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('AW-23 edit-busy-leave: 처리 중에 나가면 묻고, 기다리는 사이 끝나면 물음을 거두고 결과를 보인다', async ({
  page,
  server,
}) => {
  server.always('k9', CLASS_SAVED)
  await openTry(page, server)
  await page.getByLabel('강사 이름').fill('박샘플')
  const held = server.hold('k9')
  await button(page, '저장').click()
  await held.arrived
  await menus(page).rail.getByRole('link', { name: '회원' }).click()
  const leaving = dialog(page, '처리 중인 일이 있어요')
  await expect(leaving).toHaveText(
    '처리 중인 일이 있어요지금 나가도 처리는 계속돼요. 결과는 이 화면에서 바로 확인할 수 없어요.기다리기나가기',
  )
  await look(page, ALL_WIDTHS)
  await button(page, '기다리기').click()
  await menus(page).rail.getByRole('link', { name: '회원' }).click()
  await expect(leaving).toBeVisible()
  held.release()
  await expect(leaving).toHaveCount(0)
  await expect(page).toHaveURL(TRY)
  await expect(page.getByRole('status').filter({ hasText: '수업을 수정했어요' })).toBeVisible()
  // 저장한 값은 더 지킬 입력이 아니다.
  await menus(page).rail.getByRole('link', { name: '회원' }).click()
  await expect(members(page)).toBeVisible()
})

test.describe('폼의 폭', () => {
  test.use({ workScreens: true })
  for (const [name, path, most, open, serve] of [
    ['수업 종류', TYPES_PATH, 520, openAsHead, (server) => serveClassTypes(server)],
    ['최고 관리자 계정 생성', HEAD_NEW, 520, openAsAppAdmin, (server) => serveAccounts(server)],
    ['센터 기본 정보 수정', '/platform/centers/c2/edit', 520, openAsAppAdmin, (server) => serveCenters(server)],
    ['수업 개설', CLASS_NEW, 960, openAsHead, (server) => serveClassNew(server)],
    ['센터 생성', '/platform/centers/new', 960, openAsAppAdmin, (server) => serveCenters(server)],
  ] satisfies [string, string, number, typeof openAsHead, (server: FakeAuth) => unknown][]) {
    test(`${name}: PC에서 ${most}px보다 넓어지지 않고 휴대폰에서는 본문을 채운다`, async ({ page, server }) => {
      serve(server)
      await open(page, server, { path })
      const form = page.getByRole('main').getByRole('form')
      await expect(form).toBeVisible()
      const width = () => form.evaluate((element) => element.getBoundingClientRect().width)
      // 360은 양옆의 여백 16px을 뺀 폭이다.
      for (const [screen, expected] of [[1440, most], [1920, most], [360, 328]] as const) {
        await page.setViewportSize({ width: screen, height: 900 })
        await expect.poll(width, { message: `${screen}px의 폼` }).toBe(expected)
      }
    })
  }
})
