import type { Page } from '@playwright/test'
import { COACH, center, disconnect, HEAD, TEMPORARY, type FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { PASS_MADE, UNKNOWN } from './fake/commands'
import { accountButton, logOut, menus, move } from './fake/frame'
import { button, loginId, PASSWORD, submitLogin } from './fake/login'
import { useMembers as serveMembers } from './fake/members'
import { inDialog, openFromMenu, servePassword } from './fake/my-account'
import { LIST as NOTICES_PATH, NOTICES, parts as noticeParts, serveNotices } from './fake/notices'
import { drawn } from './fake/press'
import { comeBack, leaveSite } from './fake/restored'
import { everythingKept, unseen } from './fake/secret'
import { openAsAppAdmin, openAsHead } from './fake/session'
import { closeSecret, COACHES_PATH, listTitle, makeCoach, NEW_PATH, passwordOf, secret, serveCoaches } from './fake/staff'
import { canStop, stop, stopWhenFinished } from './fake/stop'
import { ALL_WIDTHS, expect, look, test } from './fake/test'
import { ASK, askIssue, dialog, fillIssue, run, submit, TRY, tryTitle } from './fake/try'
import { SECRET } from './fake/use-stops'

// 화면을 그리다 오류가 난 때(StoppedPage). 멈추는 것은 fake/stop.ts가 시험에서만 끼워 넣는다.
test.use({ workScreens: true, expectedLogs: /^(화면을 그리다 오류가 났어요 |Error: 시험용 오류|TypeError: )/ })

const LIST = '/centers/c1/members'
const TEXT =
  '화면이 멈췄어요앱에 문제가 생겨 화면을 보여 드릴 수 없어요.이 화면을 다시 열어 주세요. 계속 안 되면 첫 화면으로 가거나 새로고침해 주세요.이 화면 다시 열기첫 화면으로 가기새로고침'
const TYPED = '입력하던 내용은 사라졌어요.'
const SENT = '보내던 것은 이미 처리됐을 수도 있어요다시 하기 전에 처리됐는지 먼저 확인해 주세요.'
const PASSWORD_LOST = '임시 비밀번호를 다시 볼 수 없어요옮겨 적지 않았으면 비밀번호를 초기화해서 새로 만들어야 해요.'
const title = (page: Page) => page.getByRole('heading', { name: '화면이 멈췄어요', level: 1 })
const reopen = (page: Page) => button(page, '이 화면 다시 열기')
const home = (page: Page) => page.getByRole('link', { name: '첫 화면으로 가기' })
const members = (page: Page) => page.getByRole('heading', { name: '회원 목록', level: 1 })
const schedule = (page: Page) => page.getByRole('heading', { name: '수업 일정', level: 1 })
const sentNote = (page: Page) => page.getByRole('alert').filter({ hasText: '보내던 것은 이미 처리됐을 수도 있어요' })
const passwordNote = (page: Page) => page.getByRole('alert').filter({ hasText: '임시 비밀번호를 다시 볼 수 없어요' })

/** 멈춘 창의 덮개, 스크롤 잠금, 뒤를 막던 것이 남지 않았다. */
async function expectNothingLeftOver(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(
    await page.evaluate(() => ({
      locked: [document.documentElement, document.body].map((it) => getComputedStyle(it).overflowY).filter((it) => it === 'hidden'),
      blocked: document.querySelectorAll('[inert], [data-base-ui-inert], #root[aria-hidden=true]').length,
      outsideRoot: [...document.body.children].filter((it) => it.id !== 'root' && it.checkVisibility() && it.getBoundingClientRect().height > 1).length,
    })),
  ).toEqual({ locked: [], blocked: 0, outsideRoot: 0 })
}

/** 회원 목록을 열어 멈춘다. */
async function stopMembers(page: Page, server: FakeAuth) {
  await canStop(page, 'features/members/MembersPage.tsx', 'MembersPage')
  const fake = serveMembers(server)
  await openAsHead(page, server, { path: LIST })
  await expect(members(page)).toBeVisible()
  await stop(page, 'MembersPage')
  await expect(title(page)).toBeFocused()
  return fake
}

test('틀 안의 화면이 멈추면 메뉴는 남고 본문만 바뀌며, 오류의 내용은 보이지 않는다', async ({ page, server }) => {
  await stopMembers(page, server)
  await expect(page.getByRole('main')).toHaveText(TEXT)
  expect(await page.content()).not.toContain(SECRET)
  await expect(menus(page).rail).toBeVisible()
  await expect(accountButton(page)).toBeVisible()
  await look(page, ALL_WIDTHS)
})

test('다시 열어도 또 멈추면 제목이 다시 초점을 받고, 고쳐졌으면 새로 읽은 자료로 열린다', async ({ page, server }) => {
  await stopMembers(page, server)
  const reads = () => server.calls().filter((name) => name === 'query').length
  const before = reads()
  await reopen(page).click()
  await expect(title(page)).toBeFocused()
  await reopen(page).click()
  await expect(title(page)).toBeFocused()
  expect(reads()).toBe(before)
  await stop(page)
  await reopen(page).click()
  await expect(members(page)).toBeFocused()
  await expect(page).toHaveURL(LIST)
  await expect.poll(reads).toBe(before + 1)
  await expectNothingLeftOver(page)
})

test('여러 번 다시 열어도 주소 기록이 늘지 않아, 뒤로 가기 한 번에 앞 화면으로 간다', async ({ page, server }) => {
  await canStop(page, 'features/members/MembersPage.tsx', 'MembersPage')
  serveMembers(server)
  await openAsHead(page, server, { path: '/centers/c1/classes' })
  await expect(schedule(page)).toBeVisible()
  await stop(page, 'MembersPage')
  await move(page, LIST)
  await expect(title(page)).toBeFocused()
  const length = () => page.evaluate(() => history.length)
  const before = await length()
  for (let again = 0; again < 2; again += 1) {
    await reopen(page).click()
    await expect(title(page)).toBeFocused()
  }
  expect(await length()).toBe(before)
  await page.goBack()
  await expect(schedule(page)).toBeFocused()
})

test('앱 관리자의 화면이 멈춰도 메뉴는 남고 본문만 바뀐다', async ({ page, server }) => {
  await canStop(page, 'features/platform/centers/CentersPage.tsx', 'CentersPage')
  serveCenters(server)
  await openAsAppAdmin(page, server)
  await expect(page.getByRole('heading', { name: '센터 목록', level: 1 })).toBeVisible()
  await stop(page, 'CentersPage')
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('main')).toHaveText(TEXT)
  await expect(menus(page).rail).toBeVisible()
  await expect(page.getByRole('banner')).toContainText('앱 관리자 모드')
  await look(page, ALL_WIDTHS)
})

test('다른 메뉴로 가면 풀리고, 첫 화면으로 갈 수 있다', async ({ page, server }) => {
  await stopMembers(page, server)
  await menus(page).rail.getByRole('link', { name: '수업', exact: true }).click()
  await expect(schedule(page)).toBeFocused()
  await page.goBack()
  await expect(title(page)).toBeFocused()
  await home(page).click()
  await expect(schedule(page)).toBeFocused()
  await expect(title(page)).toHaveCount(0)
})

test('새로고침하면 처음부터 다시 연다', async ({ page, server }) => {
  await stopMembers(page, server)
  await button(page, '새로고침').click()
  await expect(members(page)).toBeVisible()
})

test('서버가 약속과 다른 자료를 주어 멈춰도, 다시 열면 새로 읽는다', async ({ page, server }) => {
  serveMembers(server)
  await openAsHead(page, server, { path: '/centers/c1/more' })
  server.next('query', (route) => route.fulfill({ json: { ok: true, data: [null], error: null } }))
  await move(page, LIST)
  await expect(title(page)).toBeFocused()
  await reopen(page).click()
  await expect(members(page)).toBeFocused()
  await expect(page.getByRole('region', { name: '회원 목록' }).getByRole('listitem').first()).toBeVisible()
})

test('멈춘 채로 로그아웃하거나 로그인이 끝나면 로그인 화면으로 간다', async ({ page, server }) => {
  await stopMembers(page, server)
  await logOut(page)
  await expect(page).toHaveURL('/login')
  await expect(loginId(page)).toBeVisible()
  await submitLogin(page)
  await expect(schedule(page)).toBeVisible()
  await move(page, LIST)
  await expect(members(page)).toBeFocused()
  await stop(page, 'MembersPage')
  await expect(title(page)).toBeFocused()
  server.endSession()
  server.expireTokens()
  await stop(page)
  await reopen(page).click()
  await expect(page).toHaveURL('/login')
  await expect(title(page)).toHaveCount(0)
})

test('멈춘 화면이 되살아나도 그대로이고, 계정이 바뀌었으면 새 계정의 첫 화면으로 간다', async ({ page, server }) => {
  await stopMembers(page, server)
  await leaveSite(page)
  await comeBack(page)
  await expect(title(page)).toBeFocused()
  await leaveSite(page)
  server.signIn({ ...COACH, centers: [center('coach', ['schedule_read'], 'c2')] })
  await comeBack(page)
  await expect(schedule(page)).toBeVisible()
  await expect(page.getByRole('banner')).toContainText('가상 센터 c2')
  await expect(title(page)).toHaveCount(0)
})

test('틀이 멈추면 전체 화면으로 알리고, 계정 메뉴와 다시 열기가 된다', async ({ page, server }) => {
  await canStop(page, 'frame/AppFrame.tsx', 'AppFrame')
  serveMembers(server)
  await openAsHead(page, server, { path: LIST })
  await expect(members(page)).toBeVisible()
  await stop(page, 'AppFrame')
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('main')).toHaveText(TEXT)
  await expect(menus(page).rail).toHaveCount(0)
  await look(page, ALL_WIDTHS)
  await stop(page)
  await reopen(page).click()
  await expect(members(page)).toBeFocused()
  await stop(page, 'AppFrame')
  await expect(title(page)).toBeFocused()
  await logOut(page)
  await expect(loginId(page)).toBeVisible()
})

test('계정 메뉴가 멈추면 계정 메뉴 없이 알린다', async ({ page, server }) => {
  await canStop(page, 'frame/AccountMenu.tsx', 'AccountMenu')
  serveMembers(server)
  await openAsHead(page, server, { path: LIST })
  await stop(page, 'AccountMenu')
  await expect(title(page)).toBeFocused()
  await expect(accountButton(page)).toHaveCount(0)
  await expect(page.getByRole('main')).toHaveText(TEXT)
  await stop(page)
  await reopen(page).click()
  await expect(members(page)).toBeFocused()
})

test('로그인 화면이 멈추면 계정 메뉴 없이 알리고, 다시 열어 로그인한다', async ({ page }) => {
  await canStop(page, 'features/auth/LoginPage.tsx', 'LoginPage')
  await page.goto('/login')
  await expect(loginId(page)).toBeVisible()
  await stop(page, 'LoginPage')
  await expect(title(page)).toBeFocused()
  await expect(accountButton(page)).toHaveCount(0)
  await stop(page)
  await reopen(page).click()
  await submitLogin(page)
  await expect(schedule(page)).toBeVisible()
})

test('비밀번호를 꼭 바꿔야 하는 화면이 멈춰도 로그아웃할 수 있다', async ({ page, server }) => {
  await canStop(page, 'features/auth/InitialPasswordPage.tsx', 'InitialPasswordPage')
  server.use(TEMPORARY)
  await page.goto('/login')
  await submitLogin(page)
  await expect(page).toHaveURL('/initial-password')
  await stop(page, 'InitialPasswordPage')
  await expect(title(page)).toBeFocused()
  await logOut(page)
  await expect(loginId(page)).toBeVisible()
})

test('라우터 밖이 멈춰도 빈 화면이 되지 않는다', async ({ page, server }) => {
  await canStop(page, 'app/RestoredCheck.tsx', 'RestoredCheck')
  serveMembers(server)
  await openAsHead(page, server, { path: LIST })
  await stop(page, 'RestoredCheck')
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('main')).toHaveText(
    '화면이 멈췄어요앱에 문제가 생겨 화면을 보여 드릴 수 없어요.새로고침해 주세요. 계속 안 되면 첫 화면으로 가 주세요.새로고침첫 화면으로 가기',
  )
  await look(page, ALL_WIDTHS)
  await button(page, '첫 화면으로 가기').click()
  await expect(schedule(page)).toBeVisible()
})

test('보내던 중에 창이 열린 채 멈추면 처리됐는지 단정하지 않고, 덮개를 남기지 않으며, 끝나면 결과를 알린다', async ({ page, server }) => {
  await canStop(page, 'dev/TryPage.tsx', 'TryPage')
  server.always('passes', PASS_MADE)
  await openAsHead(page, server, { path: TRY })
  await askIssue(page)
  const held = server.hold('passes')
  await run(page).click()
  await held.arrived
  await stop(page, 'TryPage')
  await expect(title(page)).toBeFocused()
  await expect(sentNote(page)).toHaveText(SENT)
  // 보내고 있는 입력은 사라졌다고 하지 않는다.
  await expect(page.getByRole('main')).toHaveText(SENT + TEXT)
  await expectNothingLeftOver(page)
  await look(page, ALL_WIDTHS)

  // 다시 열어도 같은 것을 또 보내지 못한다.
  await stop(page)
  await reopen(page).click()
  await expect(tryTitle(page)).toBeFocused()
  await fillIssue(page)
  expect(server.bodies('passes')).toHaveLength(1)
  held.release()
  await expect(page.getByRole('status').filter({ hasText: '수강권' })).toBeVisible()
  expect(server.bodies('passes')).toHaveLength(1)
})

test('처리가 끝나 넘어가던 다음 화면이 멈추면 다시 하기 전에 확인하라고 하고, 돌아가면 다시 등록할 수 있다', async ({ page, server }) => {
  await canStop(page, 'features/members/MembersPage.tsx', 'MembersPage')
  serveMembers(server)
  server.always('passes', PASS_MADE)
  await openAsHead(page, server, { path: TRY })
  await askIssue(page)
  await stop(page, 'MembersPage')
  await run(page).click()
  await expect(title(page)).toBeFocused()
  await expect(page).toHaveURL(LIST)
  // 보낸 입력은 사라졌다고 하지 않는다.
  await expect(page.getByRole('main')).toHaveText(SENT + TEXT)
  await expect(page.getByRole('status').filter({ hasText: '수강권을 등록했어요' })).toBeVisible()
  await expectNothingLeftOver(page)

  // 넘어가는 동안 막던 것이 남지 않는다.
  await move(page, TRY)
  await expect(tryTitle(page)).toBeFocused()
  await expect(submit(page)).toHaveText('등록')
  await expect(submit(page)).not.toHaveAttribute('aria-disabled', 'true')
  expect(server.bodies('passes')).toHaveLength(1)
})

test('삭제가 끝나 넘어가던 순간에 멈춰도 다시 하기 전에 확인하라고 하고, 다시 열면 지워져 있다', async ({ page, server }) => {
  await canStop(page, 'features/notices/NoticesPage.tsx', 'NoticesPage')
  const fake = serveNotices(server)
  const { title: name } = NOTICES[2]!
  await openAsHead(page, server, { path: `${NOTICES_PATH}/n3` })
  await expect(noticeParts(page).name).toHaveText(name)
  await noticeParts(page).remove.click()
  const asking = dialog(page, '이 공지를 삭제할까요?')
  await drawn(asking)
  await stopWhenFinished(page, 'NoticesPage')
  await inDialog(page, '삭제').click()
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('main')).toHaveText(SENT + TEXT)
  await expect(page.getByRole('status').filter({ hasText: '공지를 삭제했어요' })).toBeVisible()
  await expectNothingLeftOver(page)

  await stop(page)
  await reopen(page).click()
  await expect(noticeParts(page).title).toBeFocused()
  await expect(noticeParts(page).rows).toHaveCount(3)
  await expect(noticeParts(page).row(name)).toHaveCount(0)
  expect(fake.erased()).toHaveLength(1)
})

test('결과를 모르는 것이 남은 채 멈춰도 처리됐는지 먼저 확인하라고 한다', async ({ page, server }) => {
  await canStop(page, 'dev/TryPage.tsx', 'TryPage')
  server.always('passes', disconnect)
  server.always('commandResult', UNKNOWN)
  await openAsHead(page, server, { path: TRY })
  await askIssue(page)
  await run(page).click()
  await expect(dialog(page, ASK)).toContainText('등록됐는지 확인하지 못했어요')
  await stop(page, 'TryPage')
  await expect(title(page)).toBeFocused()
  await expect(sentNote(page)).toHaveText(SENT)
  await expectNothingLeftOver(page)
})

test('비밀번호 변경을 보내던 중에 틀이 멈춰도 처리됐는지 단정하지 않고, 끝나면 결과를 알린다', async ({ page, server }) => {
  await canStop(page, 'frame/AppFrame.tsx', 'AppFrame')
  serveMembers(server)
  servePassword(server)
  await openAsHead(page, server, { path: LIST })
  await openFromMenu(page, '비밀번호 변경')
  await page.getByLabel('지금 비밀번호 (필수)').fill(PASSWORD)
  await page.getByLabel('새 비밀번호 (필수)').fill('Example!22')
  await page.getByLabel('새 비밀번호 확인 (필수)').fill('Example!22')
  const held = server.hold('password')
  await inDialog(page, '바꾸기').click()
  await held.arrived
  await stop(page, 'AppFrame')
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('main')).toHaveText(SENT + TEXT)
  await expectNothingLeftOver(page)
  held.release()
  await expect(page.getByRole('status').filter({ hasText: '비밀번호를 바꿨어요' })).toBeVisible()
  expect(server.bodies('password')).toHaveLength(1)
})

for (const [where, file, name] of [
  ['틀', 'frame/AppFrame.tsx', 'AppFrame'],
  ['라우터 밖', 'app/RestoredCheck.tsx', 'RestoredCheck'],
] as const) {
  test(`보내던 중에 ${where}까지 멈추면 새로고침 전에 브라우저가 묻는다`, async ({ page, server }) => {
    await canStop(page, file, name)
    await openAsHead(page, server, { path: TRY })
    await askIssue(page)
    const held = server.hold('passes')
    await run(page).click()
    await held.arrived
    await stop(page, name)
    await expect(sentNote(page)).toBeVisible()
    const asked: string[] = []
    page.on('dialog', (it) => {
      asked.push(it.type())
      void it.accept()
    })
    await button(page, '새로고침').click()
    await expect(tryTitle(page)).toBeVisible()
    expect(asked).toEqual(['beforeunload'])
  })
}

test('입력하던 중이면 사라졌다고 말하고, 확인창만 열려 있었으면 보냈다고 하지 않는다', async ({ page, server }) => {
  await canStop(page, 'dev/TryPage.tsx', 'TryPage')
  await openAsHead(page, server, { path: TRY })
  await askIssue(page)
  await expect(dialog(page, ASK)).toBeVisible()
  await stop(page, 'TryPage')
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('main')).toHaveText(TEXT.replace('없어요.', `없어요. ${TYPED}`))
  await expect(sentNote(page)).toHaveCount(0)
  await expectNothingLeftOver(page)
  // 사라진 입력 때문에 나갈지 묻지 않는다.
  await home(page).click()
  await expect(schedule(page)).toBeFocused()
})

for (const [when, file, name] of [
  ['보이던 중에', 'features/staff/CoachesPage.tsx', 'Coaches'],
  ['뜨기 전에', 'features/staff/CoachDetail.tsx', 'CoachDetail'],
] as const) {
  test(`임시 비밀번호가 ${when} 멈추면 다시 볼 수 없다고 말하고, 목록에 안내가 남는다`, async ({ page, server }) => {
    await canStop(page, file, name)
    serveCoaches(server)
    await openAsHead(page, server, { path: NEW_PATH })
    if (when === '뜨기 전에') {
      await stop(page, name)
      await makeCoach(page, 'example-coach-5')
    } else {
      await makeCoach(page, 'example-coach-5')
      await drawn(secret(page))
      await stop(page, name)
    }
    await expect(title(page)).toBeFocused()
    // 임시 비밀번호는 입력하던 내용이 아니다. 뜨기 전이면 만들기를 보낸 화면이 아직 넘어가는 중이다.
    await expect(page.getByRole('main')).toHaveText((when === '뜨기 전에' ? SENT : '') + PASSWORD_LOST + TEXT)
    expect(await everythingKept(page)).not.toContain(passwordOf(1))
    expect(await page.content()).not.toContain(passwordOf(1))
    await expectNothingLeftOver(page)
    await look(page, ALL_WIDTHS)

    await stop(page)
    await move(page, COACHES_PATH)
    await expect(listTitle(page)).toBeFocused()
    await expect(unseen(page)).toContainText('example-coach-5')
  })
}

test('임시 비밀번호를 옮겨 적고 닫은 뒤에 멈추면 비밀번호를 말하지 않는다', async ({ page, server }) => {
  await canStop(page, 'features/staff/CoachesPage.tsx', 'Coaches')
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await makeCoach(page, 'example-coach-5')
  await drawn(secret(page))
  await closeSecret(page)
  await expect(secret(page)).toHaveCount(0)
  await stop(page, 'Coaches')
  await expect(title(page)).toBeFocused()
  await expect(passwordNote(page)).toHaveCount(0)
  await stop(page)
  await reopen(page).click()
  await expect(unseen(page)).toHaveCount(0)
})

test('앱의 파일을 읽지 못하면 10초 뒤 새로고침하라고 알리고, 읽으면 보이지 않는다', async ({ page, server }) => {
  const notStarted = page.locator('#not-started')
  await page.route('**/src/main.tsx*', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto('/')
  await expect(notStarted).toBeHidden()
  // 10초를 기다리지 않고 지나간 것으로 한다.
  await page.evaluate(() => document.getAnimations().forEach((it) => it.finish()))
  await expect(notStarted).toBeVisible()
  await expect(notStarted).toHaveText(
    /^\s*화면을 열지 못했어요\s*인터넷 연결을 확인하고 새로고침해 주세요\. 계속 안 되면 운영자에게 문의해 주세요\.\s*새로고침\s*$/,
  )
  await look(page, ALL_WIDTHS)
  await page.unroute('**/src/main.tsx*')
  server.signIn(HEAD)
  await page.getByRole('link', { name: '새로고침' }).click()
  await expect(schedule(page)).toBeVisible()
  await expect(notStarted).toHaveCount(0)
})
