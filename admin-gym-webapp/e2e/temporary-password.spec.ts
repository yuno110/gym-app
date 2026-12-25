import type { Page } from '@playwright/test'
import type { CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { disconnect, reject, succeed } from './fake/auth'
import { leaveTo, move, watchFor } from './fake/frame'
import { inHeap } from './fake/heap'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { comeBack } from './fake/restored'
import { openAsAppAdminInCenter, openAsHead } from './fake/session'
import {
  ack,
  askCoach,
  closeSecret,
  coachOf,
  COACHES_PATH,
  confirm,
  createButton,
  detailParts,
  detailPath,
  detailTitle,
  listTitle,
  loginField,
  makeCoach,
  NEW_PATH,
  passwordOf,
  rows,
  run,
  secret,
  serveCoaches,
} from './fake/staff'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// 임시 비밀번호 창(ST 3절, U41, U83, U96). 코치 생성으로 연다. 비밀번호는 모두 지어낸 값이다.
test.use({ workScreens: true })

const WIDTHS = [...ALL_WIDTHS, 599, 600]
const PASSWORD = passwordOf(1)
const UNSEEN =
  '임시 비밀번호를 보여 드리지 못했어요“example-coach-5” 계정은 만들었어요. 임시 비밀번호는 다시 볼 수 없으니, 방금 만든 계정이 맞는지 확인한 뒤 비밀번호를 초기화해서 전달해 주세요.확인했어요'
const DONE = succeed<CommandResultSuccess>({ state: 'DONE', result: { accountId: 'account-example-coach-5' } })
const MADE = detailPath('example-coach-5')
const madeTitle = (page: Page) => detailTitle(page, 'example-coach-5')
const members = (page: Page) => page.getByRole('heading', { name: '회원 목록', level: 1 })
const close = (page: Page) => secret(page).getByRole('button', { name: '닫기' })
const copy = (page: Page) => secret(page).getByRole('button', { name: '임시 비밀번호 복사' })
const unseen = (page: Page) => page.getByRole('alert').filter({ hasText: '임시 비밀번호를 보여 드리지 못했어요' })
const leaving = (page: Page) => page.getByRole('dialog', { name: '임시 비밀번호가 사라져요' })

/** 임시 비밀번호를 찾을 수 있는 곳을 모두 글자로 모은다. 화면의 창은 뺀다. */
const everythingKept = (page: Page) =>
  page.evaluate(async () => {
    const load = <T,>(path: string) => import(path) as Promise<T>
    const { queryClient } = await load<typeof import('../src/lib/query')>('/src/lib/query.ts')
    const { useCommands } = await load<typeof import('../src/command/command-store')>('/src/command/command-store.ts')
    const { useToast } = await load<typeof import('../src/ui/show-toast')>('/src/ui/show-toast.ts')
    const { useUnseen } = await load<typeof import('../src/features/staff/unseen-password')>('/src/features/staff/unseen-password.ts')
    const { useLeaving } = await load<typeof import('../src/forms/leave-state')>('/src/forms/leave-state.ts')
    const { useSession } = await load<typeof import('../src/session/session')>('/src/session/session.ts')
    return JSON.stringify([
      queryClient.getQueryCache().getAll().map(({ queryKey, state }) => [queryKey, state]),
      queryClient.getMutationCache().getAll().map(({ state }) => state),
      useCommands.getState(),
      useToast.getState(),
      useUnseen.getState(),
      useLeaving.getState(),
      useSession.getState(),
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      history.state,
      location.href,
      document.title,
      document.cookie,
      // 나타나면 읽히는 자리. 창이 읽는 것 말고 한 번 더 읽히면 안 된다.
      [...document.querySelectorAll('[aria-live], [role=status], [role=alert], [role=log]')].map((it) => it.textContent),
      [...document.querySelectorAll('input, textarea')].map((it) => (it as HTMLInputElement).value),
    ])
  })

async function openSecret(page: Page) {
  await makeCoach(page, 'example-coach-5')
  await drawn(secret(page))
  // 결과 알림은 4초 뒤 사라진다. 기다려 주는 expect로 보면 그사이 지나가므로 창이 뜨자마자 한 번에 본다.
  expect(await everythingKept(page)).not.toContain(PASSWORD)
  expect(await page.getByText(PASSWORD).count()).toBe(1)
}

test('AW-52 created: 임시 비밀번호는 창에만 있고, 체크해야 닫히며, 닫으면 어디에도 없다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: '/centers/c1/members' })
  await move(page, NEW_PATH)
  await openSecret(page)
  await expect(page).toHaveURL(MADE)
  await expect(secret(page)).toHaveText(
    '임시 비밀번호를 전달해 주세요이 창을 닫으면 다시 볼 수 없어요잃어버리면 비밀번호를 초기화해서 새로 만들어야 해요.' +
      `아이디example-coach-5임시 비밀번호${PASSWORD}복사본인이 맞는지 확인한 뒤 직접 전달해 주세요. 자동으로 보내지 않아요.` +
      '만든 때부터 24시간 동안 한 번만 로그인할 수 있어요.로그인하면 바로 새 비밀번호를 정해야 해요.' +
      '본인에게 전달할 수 있게 옮겨 적었어요닫기옮겨 적은 뒤 위 칸을 체크하면 닫을 수 있어요.',
  )
  await expect(page.getByText(PASSWORD)).toHaveCount(1)
  await expect(page.getByText(PASSWORD)).toHaveAttribute('translate', 'no')
  // 초점은 창 안에 있고 새 목록은 뒤에 있다.
  await expect(copy(page)).toBeFocused()
  await expect(page.locator('li').filter({ hasText: 'example-coach-5' })).toHaveCount(1)
  expect(await everythingKept(page)).not.toContain(PASSWORD)
  await look(page, WIDTHS)

  // 체크하기 전에는 무엇으로도 닫히지 않는다.
  await expect(close(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(close(page)).toHaveAccessibleDescription('옮겨 적은 뒤 위 칸을 체크하면 닫을 수 있어요.')
  await close(page).click({ force: true })
  await page.keyboard.press('Escape')
  await expect(ack(page)).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.mouse.click(20, 880)
  await expect(secret(page)).toContainText(PASSWORD)
  // 체크해도 Esc로는 닫히지 않고, 풀면 다시 막힌다.
  await ack(page).check()
  await page.keyboard.press('Escape')
  await expect(secret(page)).toBeVisible()
  await expect(close(page)).not.toHaveAttribute('aria-disabled')
  await look(page)
  await ack(page).uncheck()
  await expect(close(page)).toHaveAttribute('aria-disabled', 'true')
  await ack(page).check()
  await close(page).click()

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(madeTitle(page)).toBeFocused()
  await expect(rows(page)).toHaveCount(5)
  expect(await everythingKept(page)).not.toContain(PASSWORD)
  expect(await page.content()).not.toContain(PASSWORD)
  await expect(unseen(page)).toHaveCount(0)
  // 뒤로 가도 이미 만든 입력이나 비밀번호가 나오지 않는다.
  await page.goBack()
  await expect(members(page)).toBeVisible()
  await expect(page.getByText(PASSWORD)).toHaveCount(0)
  expect(fake.sent()).toHaveLength(1)
})

test('이어서 하나 더 만들면 체크와 복사 결과가 처음부터다', async ({ page, server }) => {
  serveCoaches(server)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await openAsHead(page, server, { path: NEW_PATH })
  await openSecret(page)
  await copy(page).click()
  await expect(secret(page).getByText('복사했어요')).toBeVisible()
  await closeSecret(page)
  await page.getByRole('link', { name: '코치 생성' }).click()
  await expect(loginField(page)).toHaveValue('')
  await makeCoach(page, 'example-coach-6')
  await expect(secret(page)).toContainText(passwordOf(2))
  await expect(secret(page)).not.toContainText(PASSWORD)
  await expect(ack(page)).not.toBeChecked()
  await expect(secret(page).getByText('복사했어요')).toHaveCount(0)
  await closeSecret(page)
})

test('복사하면 비밀번호만 들어가고 체크는 저절로 되지 않는다', async ({ page, server }) => {
  serveCoaches(server)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await openAsHead(page, server, { path: NEW_PATH })
  await openSecret(page)
  await copy(page).click()
  await expect(secret(page).getByRole('status')).toHaveText('복사했어요')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PASSWORD)
  await expect(ack(page)).not.toBeChecked()
  await expect(close(page)).toHaveAttribute('aria-disabled', 'true')
  expect(await everythingKept(page)).not.toContain(PASSWORD)
  await look(page, WIDTHS)
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await closeSecret(page)
})

test('새 방식의 복사가 막혀 있으면 보이는 글을 골라 복사한다', async ({ page, server }) => {
  serveCoaches(server)
  // https가 아닌 주소에는 navigator.clipboard가 없다.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
    addEventListener('copy', () => Object.assign(window, { copied: String(getSelection()) }))
  })
  await openAsHead(page, server, { path: NEW_PATH })
  await openSecret(page)
  await copy(page).click()
  await expect(secret(page).getByRole('status')).toHaveText('복사했어요')
  expect(await page.evaluate(() => (window as { copied?: string }).copied)).toBe(PASSWORD)
  expect(await page.evaluate(() => String(getSelection()))).toBe('')
  await closeSecret(page)
})

test('복사하지 못하면 직접 옮겨 적으라고 알리고, 창과 비밀번호는 그대로다', async ({ page, server }) => {
  serveCoaches(server)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('막힘')) } })
    Document.prototype.execCommand = () => false
  })
  await openAsHead(page, server, { path: NEW_PATH })
  await openSecret(page)
  await copy(page).click()
  await expect(secret(page).getByText('복사하지 못했어요. 직접 옮겨 적어 주세요.')).toHaveAttribute('role', 'alert')
  await expect(secret(page)).toContainText(PASSWORD)
  await expect(ack(page)).not.toBeChecked()
  await look(page, WIDTHS)
  await closeSecret(page)
})

for (const [width, height] of [[360, 760], [1440, 900]] as const) {
  test(`${width}px: 확인창의 생성을 같은 자리에서 이어 눌러도 체크되거나 닫히지 않는다`, async ({ page, server }) => {
    serveCoaches(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: NEW_PATH })
    await askCoach(page, 'example-coach-5')
    const at = (await run(page).boundingBox())!
    for (let press = 0; press < 12; press += 1) {
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
      await page.waitForTimeout(80)
    }
    await expect(secret(page)).toBeVisible()
    await expect(ack(page)).not.toBeChecked()
    await handStops(page)
    await closeSecret(page)
  })
}

test('응답이 끊겨 서버에 물어 안 성공이면 창을 띄우지 않고, 다시 볼 수 없으니 초기화하라고 알린다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  // 서버는 만들었지만 응답이 오지 않았다.
  fake.answers.create = async (route) => {
    fake.add(coachOf('example-coach-5'))
    await disconnect(route)
  }
  server.always('commandResult', DONE)
  await openAsHead(page, server, { path: NEW_PATH })
  await makeCoach(page, 'example-coach-5')
  await expect(page).toHaveURL(MADE)
  await expect(page.getByRole('status').filter({ hasText: '코치 계정을 만들었어요' })).toBeVisible()
  await expect(unseen(page)).toHaveText(UNSEEN)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(rows(page)).toHaveCount(5)
  expect(fake.sent()).toHaveLength(1)
  await look(page, WIDTHS)
  // 목록이 보이지 않는 폭에서는 상세와 생성 화면에서도 보인다.
  await page.setViewportSize({ width: 360, height: 760 })
  await expect(listTitle(page)).toBeHidden()
  await expect(unseen(page)).toHaveCount(1)
  await page.getByRole('banner').getByRole('link', { name: '코치 목록으로' }).click()
  await page.getByRole('link', { name: '코치 생성' }).click()
  await expect(unseen(page)).toHaveCount(1)
  await look(page)
  await page.setViewportSize({ width: 360, height: 760 })
  await unseen(page).getByRole('button', { name: '확인했어요' }).click()
  await expect(unseen(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '코치 생성', level: 2 })).toBeFocused()
})

test('만드는 중에 화면을 떠나면 비밀번호는 버리고, 목록에서 만들어졌고 초기화해야 한다고 알린다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await askCoach(page, 'example-coach-5')
  const shown = await watchFor(page, PASSWORD)
  const held = server.hold('coaches')
  await run(page).click()
  await held.arrived
  await move(page, '/centers/c1/members')
  await handStops(page)
  await leaveTo(page, members(page), '처리 중인 일이 있어요')
  const answered = page.waitForResponse((it) => it.url().endsWith('/coaches') && it.request().method() === 'POST')
  held.release()
  await (await answered).finished()
  await expect.poll(() => everythingKept(page)).toContain('"loginId":"example-coach-5"')
  expect(await everythingKept(page)).not.toContain(PASSWORD)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await move(page, COACHES_PATH)
  await expect(unseen(page)).toHaveText(UNSEEN)
  await unseen(page).getByRole('button', { name: '확인했어요' }).click()
  await expect(unseen(page)).toHaveCount(0)
  await expect(listTitle(page)).toBeFocused()
  expect(await shown()).toBe(0)
})

test('떠났다가 같은 아이디를 적은 생성 화면으로 돌아와 있으면, 끝난 때 알리고 버튼을 푼다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await askCoach(page, 'example-coach-5')
  const held = server.hold('coaches')
  await run(page).click()
  await held.arrived
  await move(page, '/centers/c1/members')
  await handStops(page)
  await leaveTo(page, members(page), '처리 중인 일이 있어요')
  await move(page, NEW_PATH)
  await loginField(page).fill('Example-Coach-5')
  await expect(createButton(page)).toHaveText('생성하는 중')
  held.release()
  await expect(createButton(page)).toHaveText('생성')
  await expect(page.getByText('example-coach-5 · 코치 계정을 만들었어요')).toBeVisible()
  await expect(unseen(page)).toHaveText(UNSEEN)
  await expect(loginField(page)).toHaveValue('Example-Coach-5')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.content()).not.toContain(PASSWORD)
})

test('만드는 중에 센터를 바꾸면 새 센터에는 아무것도 나오지 않고, 돌아온 센터의 목록에서 알린다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsAppAdminInCenter(page, server, { path: NEW_PATH })
  await askCoach(page, 'example-coach-5')
  const shown = await watchFor(page, PASSWORD)
  const held = server.hold('coaches')
  await run(page).click()
  await held.arrived
  await move(page, '/platform/centers')
  await handStops(page)
  await leaveTo(page, page.getByRole('heading', { name: '센터 목록' }), '처리 중인 일이 있어요')
  await page.getByRole('button', { name: /^가상 센터 c2,/ }).click()
  await move(page, '/centers/c2/coaches')
  await expect(rows(page)).toHaveCount(4)
  held.release()
  await expect.poll(() => everythingKept(page)).toContain('"loginId":"example-coach-5"')
  await expect(unseen(page)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await move(page, '/platform/centers')
  await page.getByRole('button', { name: /^가상 센터 c1,/ }).click()
  await move(page, COACHES_PATH)
  await expect(unseen(page)).toHaveText(UNSEEN)
  expect(await shown()).toBe(0)
})

test('창이 열린 채 뒤로 가거나 새로고침하면 비밀번호가 사라진다고 먼저 묻는다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: '/centers/c1/members' })
  await move(page, NEW_PATH)
  await openSecret(page)
  await page.goBack()
  await drawn(leaving(page))
  await expect(leaving(page)).toHaveText(
    '임시 비밀번호가 사라져요나가면 이 임시 비밀번호를 다시 볼 수 없어요. 옮겨 적지 않았으면 비밀번호를 초기화해서 새로 만들어야 해요.계속 보기나가기',
  )
  await look(page, WIDTHS)
  await button(page, '계속 보기').click()
  await expect(leaving(page)).toHaveCount(0)
  await expect(page).toHaveURL(MADE)
  await expect(secret(page)).toContainText(PASSWORD)

  // 새로고침은 브라우저가 묻는다.
  const asked = page.waitForEvent('dialog')
  // page.reload는 새로 열릴 때까지 기다려 머무르면 끝나지 않는다.
  await page.evaluate(() => void setTimeout(() => location.reload()))
  const dialog = await asked
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  await expect(secret(page)).toContainText(PASSWORD)

  await page.goBack()
  await leaveTo(page, members(page))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.content()).not.toContain(PASSWORD)
  await page.goForward()
  await expect(madeTitle(page)).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(PASSWORD)).toHaveCount(0)
})

test('옮겨 적었다고 체크했으면 뒤로 갈 때 묻지 않고, 비밀번호는 남지 않는다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: '/centers/c1/members' })
  await move(page, NEW_PATH)
  await openSecret(page)
  await ack(page).check()
  await page.goBack()
  await expect(members(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.content()).not.toContain(PASSWORD)
  expect(await everythingKept(page)).not.toContain(PASSWORD)
})

for (const [width, height] of [[360, 760], [1440, 900]] as const) {
  test(`${width}px: 만든 뒤 뒤로 가 목록으로 돌아가면 창과 비밀번호가 함께 사라지고 제목이 초점을 받는다`, async ({ page, server }) => {
    serveCoaches(server)
    await page.setViewportSize({ width, height })
    // 앱을 열고 처음 보이는 화면의 제목은 초점을 받지 않으므로 다른 화면에서 들어온다.
    await openAsHead(page, server, { path: '/centers/c1/members' })
    await move(page, COACHES_PATH)
    for (const [serial, acked] of [false, true].entries()) {
      const password = passwordOf(serial + 1)
      await page.getByRole('link', { name: '코치 생성' }).click()
      await makeCoach(page, `example-coach-${serial + 5}`)
      await drawn(secret(page))
      if (acked) await ack(page).check()
      // 목록과 상세는 한 화면이 그린다. 주소만 바뀌고 화면은 남는다.
      await page.goBack()
      if (!acked) await leaveTo(page, listTitle(page))
      await expect(page).toHaveURL(COACHES_PATH)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(listTitle(page)).toBeFocused()
      expect(await page.content()).not.toContain(password)
      expect(await everythingKept(page)).not.toContain(password)
      await page.goForward()
      await expect(detailTitle(page, `example-coach-${serial + 5}`)).toBeFocused()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(unseen(page)).toHaveCount(0)
      await page.goBack()
      await expect(listTitle(page)).toBeVisible()
    }
  })
}

test('다른 사이트로 가며 화면이 숨으면 그 자리에서 비우고, 돌아오면 그 자리에서 알린다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await openSecret(page)
  // 멈춘 화면이 그대로 되살아나므로, 숨는 일이 끝난 바로 그때 화면에 없어야 한다.
  const hide = () =>
    page.evaluate(() => {
      dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
      return document.documentElement.outerHTML
    })
  expect(await hide()).not.toContain(PASSWORD)
  await comeBack(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(unseen(page)).toHaveText(UNSEEN)
  await expect(madeTitle(page)).toBeFocused()
  expect(await everythingKept(page)).not.toContain(PASSWORD)
  await button(page, '확인했어요').click()

  // 옮겨 적었다고 체크했으면 알리지 않는다.
  await page.getByRole('link', { name: '코치 생성' }).click()
  await makeCoach(page, 'example-coach-6')
  await ack(page).check()
  expect(await hide()).not.toContain(passwordOf(2))
  await comeBack(page)
  await expect(detailTitle(page, 'example-coach-6')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(unseen(page)).toHaveCount(0)
})

test('창 뒤의 목록이 권한으로 거절돼 화면이 내려가면, 다시 열린 목록에서 알린다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await askCoach(page, 'example-coach-5')
  fake.answers.create = async (route) => {
    await fake.usual.create(route)
    fake.answers.list = async (route) => {
      await expect(secret(page)).toBeVisible()
      fake.answers.list = fake.usual.list
      await reject(403, 'ACCESS_DENIED')(route)
    }
  }
  await run(page).click()
  await expect(secret(page)).toBeVisible()
  await expect(secret(page)).toHaveCount(0)
  // 확인이 끝나면 첫 화면으로 옮긴다. 그 전에 목록으로 가면 늦게 온 첫 화면이 덮는다.
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await move(page, COACHES_PATH)
  await expect(unseen(page)).toHaveText(UNSEEN)
  expect(await everythingKept(page)).not.toContain(PASSWORD)
})

for (const [how, from] of [['생성', NEW_PATH], ['초기화', detailPath('example-coach')], ['재활성화', detailPath('example-coach-3')]] as const) {
  test(`${how}: 창을 닫으면 앞서 그린 화면이 붙들고 있는 메모리에도 비밀번호가 남지 않는다`, async ({ page, server }) => {
    test.setTimeout(60_000)
    serveCoaches(server)
    await openAsHead(page, server, { path: from })
    if (how === '생성') await makeCoach(page, 'example-coach-5')
    else {
      const { reset, resetting, submit, onning } = detailParts(page)
      const [opener, dialog] = how === '초기화' ? [reset, resetting] : [submit, onning]
      await opener.click()
      await drawn(dialog)
      await dialog.getByRole('button', { name: how, exact: true }).click()
    }
    await expect(secret(page)).toContainText(PASSWORD)
    // 창이 열려 있을 때는 찾아야, 닫은 뒤 없다는 것을 믿을 수 있다.
    expect(await inHeap(page, PASSWORD)).toBe(true)
    await closeSecret(page)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await inHeap(page, PASSWORD)).toBe(false)
  })
}

test('비밀번호의 글꼴은 I, l, 1과 O, 0을 가르고 글자마다 폭이 같다', async ({ page, server }) => {
  serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await openSecret(page)
  const seen = await page.getByText(PASSWORD).evaluate((value) => {
    const { fontFamily, fontWeight } = getComputedStyle(value)
    const [size, grid] = [240, 24]
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
    const pen = canvas.getContext('2d', { willReadFrequently: true })!
    /** 글자를 크게 그려 칠해진 곳만 같은 크기로 늘인 모양. 길이만 다른 두 막대는 같은 모양이 된다. */
    const shapeOf = (letter: string) => {
      pen.clearRect(0, 0, size, size)
      pen.fillText(letter, 40, 180)
      const { data } = pen.getImageData(0, 0, size, size)
      const inked = (x: number, y: number) => data[(y * size + x) * 4 + 3]! > 127
      const dots = Array.from({ length: size * size }, (_, at) => [at % size, Math.floor(at / size)] as const).filter(([x, y]) => inked(x, y))
      const [xs, ys] = [dots.map(([x]) => x), dots.map(([, y]) => y)]
      const [left, top] = [Math.min(...xs), Math.min(...ys)]
      const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top]
      return Array.from({ length: grid * grid }, (_, at) =>
        inked(left + Math.round(((at % grid) / (grid - 1)) * width), top + Math.round((Math.floor(at / grid) / (grid - 1)) * height)),
      )
    }
    pen.font = `${fontWeight} 160px ${fontFamily}`
    const [I, l, one, O, zero] = [...'Il1O0'].map(shapeOf) as [boolean[], boolean[], boolean[], boolean[], boolean[]]
    const apart = (a: boolean[], b: boolean[]) => a.filter((dot, at) => dot !== b[at]).length / a.length
    return {
      widths: new Set([...'Il1O0'].map((letter) => pen.measureText(letter).width)).size,
      apart: { Il: apart(I, l), I1: apart(I, one), l1: apart(l, one), O0: apart(O, zero) },
    }
  })
  expect(seen.widths).toBe(1)
  for (const [pair, share] of Object.entries(seen.apart)) expect(share, pair).toBeGreaterThan(0.08)
  await closeSecret(page)
})

test('창이 열린 채 로그인이 끝나면 창과 비밀번호가 함께 사라진다', async ({ page, server }) => {
  const fake = serveCoaches(server)
  await openAsHead(page, server, { path: NEW_PATH })
  await askCoach(page, 'example-coach-5')
  // 만든 뒤 목록을 다시 읽는 답이 로그인 만료다.
  fake.answers.create = async (route) => {
    await fake.usual.create(route)
    fake.answers.list = async (route) => {
      await expect(secret(page)).toBeVisible()
      server.endSession()
      await reject(401, 'SESSION_INVALID')(route)
    }
  }
  await run(page).click()
  await expect(page).toHaveURL('/login')
  await expect(confirm(page)).toHaveCount(0)
  await expect(secret(page)).toHaveCount(0)
  expect(await page.content()).not.toContain(PASSWORD)
  expect(await everythingKept(page)).not.toContain(PASSWORD)
})
