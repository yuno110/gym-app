import { expect, type Page } from '@playwright/test'
import type { Account, FakeAuth } from './auth'
import { button, CODE, code, loginId, password, PASSWORD } from './login'

/**
 * 같은 브라우저의 다른 탭에 로그인 화면을 연다. 로그인된 뒤에는 로그인 화면이 열리지 않으므로 page에서 로그인하기 전에 부른다.
 * 돌려주는 함수는 page의 로그인을 끝내지 않은 채 이 탭에서 그 계정으로 로그인하고, 그때까지의 요청 기록을 지운다.
 */
export async function openLoginTab(page: Page, server: FakeAuth) {
  const tab = await page.context().newPage()
  await tab.goto('/login')
  await expect(loginId(tab)).toBeVisible()

  async function sendPassword(account: Account) {
    server.use(account)
    await loginId(tab).fill(account.loginId)
    await password(tab).fill(PASSWORD)
    await button(tab, '로그인').click()
  }
  /** 첫 화면의 조회가 뒤늦게 섞이지 않게, 요청이 더 오지 않을 때까지 기다린다. */
  const settles = async () => {
    for (let before = -1; before !== server.requests.length; ) {
      before = server.requests.length
      await tab.waitForTimeout(400)
    }
    server.forget()
  }
  return {
    tab,
    async logIn(account: Account) {
      await sendPassword(account)
      await expect(tab).not.toHaveURL('/login')
      await settles()
    },
    /** 앱 관리자의 첫 단계까지만 한다. */
    async logInHalf(account: Account) {
      await sendPassword(account)
      await expect(code(tab)).toBeVisible()
      await settles()
    },
    async sendCode() {
      await code(tab).fill(CODE)
      await button(tab, '확인').click()
      await expect(tab).not.toHaveURL('/login')
      await settles()
    },
  }
}
