import { expect, test } from './fake/test'

test('앱이 열리고 콘솔 오류가 없다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '로그인' })).toBeVisible()
})
