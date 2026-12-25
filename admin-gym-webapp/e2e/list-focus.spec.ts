import type { Page } from '@playwright/test'
import { ACCOUNTS_PATH, serveAccounts } from './fake/accounts'
import type { FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { serveClasses } from './fake/classes'
import { move } from './fake/frame'
import { crowd, useMembers as serveMembers } from './fake/members'
import { LIST as NOTICES, serveNotices } from './fake/notices'
import { useRequests as serveRequests } from './fake/requests'
import { openAsAppAdmin, openAsHead } from './fake/session'
import { COACHES_PATH, serveCoaches } from './fake/staff'
import { expect, test } from './fake/test'

// 상세에서 목록으로 돌아온 때의 초점(useScreenTitle). 목록이 앱을 열고 처음 보인 화면이었어도 같다.
// 1024px보다 좁으면 보던 줄이 숨어 SplitView가 제목으로 옮긴다. 그것은 lookup-frame.spec.ts가 본다.
test.use({ workScreens: true, viewport: { width: 1440, height: 280 } })

const LISTS: { title: string; path: string; serve: (server: FakeAuth) => unknown; open?: typeof openAsHead }[] = [
  { title: '회원 목록', path: '/centers/c1/members', serve: (server) => serveMembers(server, crowd(60)) },
  { title: '등록 신청', path: '/centers/c1/requests', serve: (server) => serveRequests(server) },
  { title: '수업 일정', path: '/centers/c1/classes', serve: (server) => serveClasses(server) },
  { title: '공지 목록', path: NOTICES, serve: (server) => serveNotices(server) },
  { title: '코치 목록', path: COACHES_PATH, serve: (server) => serveCoaches(server) },
  { title: '센터 목록', path: '/platform/centers', serve: (server) => serveCenters(server), open: openAsAppAdmin },
  { title: '관리자 계정 목록', path: ACCOUNTS_PATH, serve: (server) => serveAccounts(server), open: openAsAppAdmin },
]

for (const { title, path, serve, open = openAsHead } of LISTS) {
  test(`${title}: 처음 열면 초점을 옮기지 않고, 상세에서 돌아오면 보던 자리 그대로 제목이 받는다`, async ({ page, server }) => {
    serve(server)
    await open(page, server, { path })
    await expect(rowLinks(page, title).nth(1)).toBeVisible()
    await expect(page.locator('body')).toBeFocused()
    await openAndComeBack(page, title)
  })
}

test('다른 화면에서 온 목록도 상세에서 돌아오면 보던 자리 그대로다', async ({ page, server }) => {
  serveMembers(server, crowd(60))
  await openAsHead(page, server, { path: '/centers/c1/more' })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await move(page, '/centers/c1/members')
  await expect(page.getByRole('heading', { name: '회원 목록' })).toBeFocused()
  await openAndComeBack(page, '회원 목록')
})

const rowLinks = (page: Page, title: string) =>
  page.getByRole('region', { name: title }).getByRole('listitem').getByRole('link')

async function openAndComeBack(page: Page, title: string) {
  const links = rowLinks(page, title)
  const address = page.url()
  await links.last().click()
  await expect(page).not.toHaveURL(address)
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeFocused()
  // 상세를 연 채 목록으로 초점을 옮겼다. 돌아와도 그 줄이 그대로 보여 브라우저가 초점을 거두지 않는다.
  await links.first().focus()
  await links.last().scrollIntoViewIfNeeded()
  const before = await listTop(page)
  expect(before).toBeGreaterThan(0)
  await page.goBack()
  await expect(page).toHaveURL(address)
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeFocused()
  expect(await listTop(page)).toBe(before)
}

const listTop = (page: Page) =>
  page.getByRole('heading', { level: 1 }).evaluate((heading) => Math.round(heading.closest('section')!.scrollTop))
