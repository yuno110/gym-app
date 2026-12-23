import type { Page } from '@playwright/test'
import { center, disconnect, HEAD, NO_CENTER, reject, type FakeAuth } from './fake/auth'
import { logOut } from './fake/frame'
import { button } from './fake/login'
import { expect, look, test } from './fake/test'

async function openFirstPage(page: Page, server: FakeAuth) {
  server.signIn(HEAD)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  server.forget()
}

test('AW-04 로그아웃: 확인창 없이 로그인 화면으로 가고 안내를 보이지 않는다', async ({ page, server }) => {
  await openFirstPage(page, server)
  await logOut(page)
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('heading', { name: '관리자 웹' })).toBeFocused()
  await expect(page.getByRole('status')).toHaveCount(0)
  expect(server.requests).toEqual([{ name: 'logout', body: null, adminHeader: '1', withToken: true }])
})

test('AW-04 로그아웃: 접근 토큰이 만료됐어도 갱신을 거쳐 로그인 화면으로 간다', async ({ page, server }) => {
  await openFirstPage(page, server)
  server.expireTokens()
  await logOut(page)
  await expect(page).toHaveURL('/login')
  expect(server.calls()).toEqual(['logout', 'refresh', 'logout'])
})

test('AW-04 로그아웃: 세션이 이미 끝났으면 실패가 아니라 로그아웃된 것이다', async ({ page, server }) => {
  await openFirstPage(page, server)
  server.endSession()
  await logOut(page)
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toHaveCount(0)
  expect(server.calls()).toEqual(['logout', 'refresh'])
})

for (const [name, answer] of [
  ['503', reject(503, 'TEMPORARILY_UNAVAILABLE')],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['응답 없음', disconnect],
] as const) {
  test(`AW-04 logout-error: ${name}이면 화면 자료를 지우고 다시 시도를 둔다`, async ({ page, server }) => {
    server.next('logout', answer, answer)
    await openFirstPage(page, server)
    await logOut(page)
    await expect(page.getByRole('heading', { name: '로그아웃하지 못했어요' })).toBeFocused()
    await expect(page.getByRole('main')).toHaveText(
      '로그아웃하지 못했어요아직 로그인되어 있어요잠시 뒤 다시 시도해 주세요. 함께 쓰는 기기라면 로그아웃될 때까지 자리를 비우지 마세요.다시 시도',
    )
    if (name === '503') await look(page)

    const held = server.hold('logout')
    await button(page, '다시 시도').click()
    await held.arrived
    await expect(button(page, '다시 시도')).toHaveAttribute('aria-busy', 'true')
    held.release()
    await expect(button(page, '다시 시도')).not.toHaveAttribute('aria-busy')
    await button(page, '다시 시도').click()
    await expect(page).toHaveURL('/login')
    expect(server.calls()).toEqual(['logout', 'logout', 'logout'])
  })
}

test('AW-04 logout-error: 휴대폰에서 버튼 아래를 16px 띄운다', async ({ page, server }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  server.next('logout', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await openFirstPage(page, server)
  await logOut(page)
  const box = (await button(page, '다시 시도').boundingBox())!
  expect(box.y + box.height).toBe(760 - 16)
})

test('다른 탭에서 다른 계정이 로그인했으면 그 계정의 첫 화면으로 간다', async ({ page, server }) => {
  await openFirstPage(page, server)
  server.expireTokens()
  server.signIn(NO_CENTER)
  await logOut(page)
  await expect(page).toHaveURL('/no-center')
  await expect(page.getByRole('heading', { name: '담당하는 센터가 없어요' })).toBeVisible()
  // 새 계정은 로그아웃하지 않는다.
  expect(server.calls()).toEqual(['logout', 'refresh', 'me', 'centers'])
})

test('다른 탭에서 다른 센터의 최고 관리자가 로그인했으면 앞 계정의 주소가 아니라 그 센터의 첫 화면으로 간다', async ({
  page,
  server,
}) => {
  await openFirstPage(page, server)
  server.expireTokens()
  server.signIn({ ...HEAD, accountId: 'account-other', loginId: 'example-other', centers: [center('head', [], 'c2')] })
  await logOut(page)
  await expect(page).toHaveURL('/centers/c2/classes')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
  await expect(page.getByRole('banner')).toContainText('가상 센터 c2')
  expect(server.calls()).toEqual(['logout', 'refresh', 'me', 'centers'])
})
