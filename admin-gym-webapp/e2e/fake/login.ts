import type { Page } from '@playwright/test'

export const PASSWORD = 'Example!11'
export const CODE = '000123'

export const loginId = (page: Page) => page.getByLabel('아이디')
export const password = (page: Page) => page.getByLabel('비밀번호', { exact: true })
export const code = (page: Page) => page.getByLabel('인증 앱 번호')
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })

/** 로그인 화면을 열고 아이디와 비밀번호를 내기까지 */
export async function submitLogin(page: Page, id = 'example-head') {
  await page.goto('/login')
  await loginId(page).fill(id)
  await password(page).fill(PASSWORD)
  await button(page, '로그인').click()
}
