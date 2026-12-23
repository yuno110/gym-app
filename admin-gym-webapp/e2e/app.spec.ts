import { expect, test } from '@playwright/test'

test('앱이 열리고 콘솔 오류가 없다', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))

  await page.goto('/')

  await expect(page.getByRole('button', { name: '로그인' })).toBeVisible()
  expect(problems).toEqual([])
})
