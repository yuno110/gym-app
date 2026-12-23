import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test as base, type Page } from '@playwright/test'
import { APP_ADMIN, fakeAuth, HEAD, type FakeAuth } from './fake/auth'
import { enterFromList, openSwitch, staffCenter } from './fake/centers'
import { logOut } from './fake/frame'
import { button, CODE, code, loginId, submitLogin } from './fake/login'
import { hideWorkScreens, watchConsole } from './fake/test'

// 저장소를 쓸 수 없는 실제 Chrome에서 본다. 저장소에 남은 것을 보는 fake/test.ts의 test는 쓰지 않는다.
const test = base.extend<{ server: FakeAuth }>({
  server: async ({ context }, provide) => provide(await fakeAuth(context)),
  page: async ({ page, server: _server }, provide) => {
    await hideWorkScreens(page.context())
    const problems = watchConsole(page)
    await provide(page)
    expect(problems).toEqual([])
  },
})

/** 쿠키와 사이트 데이터를 모두 막도록 설정한 Chrome. 설정은 새 프로필의 파일로만 줄 수 있다. */
const testBlocked = test.extend({
  context: async ({ playwright, baseURL }, provide, info) => {
    const profile = info.outputPath('profile')
    await mkdir(join(profile, 'Default'), { recursive: true })
    await writeFile(
      join(profile, 'Default', 'Preferences'),
      JSON.stringify({ profile: { default_content_setting_values: { cookies: 2 } } }),
    )
    const context = await playwright.chromium.launchPersistentContext(profile, { channel: 'chrome', baseURL })
    await provide(context)
    await context.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  },
})

/** 두 저장소에 한 글자도 더 들어가지 않을 때까지 채운다. */
async function fill(page: Page) {
  // 앱이 뜨지 않는 같은 출처의 파일에서 채운다.
  await page.goto('/licenses/GothicA1-OFL.txt')
  const refused = await page.evaluate(() =>
    [localStorage, sessionStorage].map((storage) => {
      let count = 0
      for (let size = 2 ** 22; size >= 1; size /= 2) {
        try {
          for (;;) storage.setItem(`fill-${(count += 1)}`, 'x'.repeat(size))
        } catch {
          // 이 크기는 더 들어가지 않는다. 반으로 줄인다.
        }
      }
      try {
        storage.setItem('gym', '1')
        return 'stored'
      } catch (error) {
        return (error as Error).name
      }
    }),
  )
  expect(refused).toEqual(['QuotaExceededError', 'QuotaExceededError'])
}

async function expectBlocked(page: Page) {
  await page.goto('/licenses/GothicA1-OFL.txt')
  const refused = await page.evaluate(async () => {
    const nameOf = async (attempt: () => unknown) => {
      try {
        await attempt()
        return 'allowed'
      } catch (error) {
        return (error as Error).name
      }
    }
    return [
      await nameOf(() => localStorage),
      await nameOf(() => sessionStorage),
      await nameOf(() => navigator.locks.request('gym', () => {})),
    ]
  })
  expect(refused).toEqual(['SecurityError', 'SecurityError', 'SecurityError'])
}

const classes = (page: Page) => page.getByRole('heading', { name: '수업 일정' })

async function staffSignsInAndOut(page: Page, server: FakeAuth) {
  await page.goto('/')
  await expect(loginId(page)).toBeVisible()
  await submitLogin(page, HEAD.loginId)
  await expect(classes(page)).toBeVisible()
  await page.reload()
  await expect(classes(page)).toBeVisible()
  await logOut(page)
  await expect(page).toHaveURL('/login')
  await expect(loginId(page)).toBeVisible()
  // 화면을 연 것이 셋(첫 화면, 로그인 화면, 새로고침)이라 갱신도 셋이다.
  const changing = server.calls().filter((name) => ['refresh', 'login', 'logout'].includes(name))
  expect(changing).toEqual(['refresh', 'refresh', 'login', 'refresh', 'logout'])
}

async function appAdminChoosesCenters(page: Page, server: FakeAuth) {
  const [A, B] = [staffCenter('c1'), staffCenter('c2')]
  server.use(APP_ADMIN)
  await submitLogin(page, APP_ADMIN.loginId)
  await code(page).fill(CODE)
  await button(page, '확인').click()
  await enterFromList(page, A)
  await expect(page).toHaveURL('/centers/c1/classes')
  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(classes(page)).toBeVisible()

  // 고른 센터를 저장하지 못했으므로 새로고침하면 이어 가지 못한다. 센터 목록에서 다시 고르면 된다.
  await page.reload()
  await expect(page.getByRole('heading', { name: '볼 수 없는 화면이에요' })).toBeVisible()
  await page.getByRole('link', { name: '첫 화면으로 가기' }).click()
  await expect(page).toHaveURL('/platform/centers')
  await enterFromList(page, A)
  await expect(classes(page)).toBeVisible()
}

test('저장소가 가득 차도 직원이 시작, 로그인, 새로고침, 로그아웃을 한다', async ({ page, server }) => {
  await fill(page)
  await staffSignsInAndOut(page, server)
})

test('저장소가 가득 차도 앱 관리자가 로그인해 센터를 고르고 바꾼다', async ({ page, server }) => {
  await fill(page)
  await appAdminChoosesCenters(page, server)
})

testBlocked('저장소가 막혀 있어도 직원이 시작, 로그인, 새로고침, 로그아웃을 한다', async ({ page, server }) => {
  await expectBlocked(page)
  await staffSignsInAndOut(page, server)
})

testBlocked('저장소가 막혀 있어도 앱 관리자가 로그인해 센터를 고르고 바꾼다', async ({ page, server }) => {
  await expectBlocked(page)
  await appAdminChoosesCenters(page, server)
})
