import type { Locator, Page } from '@playwright/test'
import { ACCOUNTS_PATH, serveAccounts } from './fake/accounts'
import type { FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { serveClasses } from './fake/classes'
import { accountButton, leaveTo, menus, move } from './fake/frame'
import { button } from './fake/login'
import { crowd, useMembers as serveMembers } from './fake/members'
import { LIST as NOTICES, serveNotices } from './fake/notices'
import { useRequests as serveRequests } from './fake/requests'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsHead } from './fake/session'
import { COACHES_PATH, serveCoaches } from './fake/staff'
import { expect, test } from './fake/test'

// 상세에서 목록으로 돌아온 때의 초점(useScreenTitle). 목록이 앱을 열고 처음 보인 화면이었어도 같다.
// 쓰던 칸이나 줄이 그대로 보이면 거기에 두고, 초점이 상세와 함께 사라졌거나 본문 밖에 있었으면 제목이 받는다.
// 1024px보다 좁으면 보던 줄이 숨어 SplitView가 제목으로 옮긴다. 그것은 lookup-frame.spec.ts가 본다.
test.use({ workScreens: true, viewport: { width: 1440, height: 280 } })

const MEMBERS = '/centers/c1/members'
const DAY = '/centers/c1/classes?date=2027-01-12&view=day'

const LISTS: { title: string; path: string; serve: (server: FakeAuth) => unknown; open?: typeof openAsHead }[] = [
  { title: '회원 목록', path: MEMBERS, serve: (server) => serveMembers(server, crowd(60)) },
  { title: '등록 신청', path: '/centers/c1/requests', serve: (server) => serveRequests(server) },
  { title: '수업 일정', path: '/centers/c1/classes', serve: (server) => serveClasses(server) },
  { title: '공지 목록', path: NOTICES, serve: (server) => serveNotices(server) },
  { title: '코치 목록', path: COACHES_PATH, serve: (server) => serveCoaches(server) },
  { title: '센터 목록', path: '/platform/centers', serve: (server) => serveCenters(server), open: openAsAppAdmin },
  { title: '관리자 계정 목록', path: ACCOUNTS_PATH, serve: (server) => serveAccounts(server), open: openAsAppAdmin },
]

for (const { title, path, serve, open = openAsHead } of LISTS) {
  test(`${title}: 처음 열면 초점을 옮기지 않고, 상세에서 돌아오면 보던 자리 그대로 제목이나 쓰던 줄이 받는다`, async ({ page, server }) => {
    serve(server)
    await open(page, server, { path })
    await expect(rowLinks(page, title).nth(1)).toBeVisible()
    await expect(page.locator('body')).toBeFocused()
    await openAndComeBack(page, title)
  })
}

test('다른 화면에서 온 목록도 상세에서 돌아오면 보던 자리 그대로다', async ({ page, server }) => {
  serveMembers(server, crowd(60))
  await openFromMore(page, server, MEMBERS)
  await expect(title(page, '회원 목록')).toBeFocused()
  await openAndComeBack(page, '회원 목록')
})

for (const [from, open] of [
  ['처음 연', openAsHead],
  ['다른 화면에서 온', (page: Page, server: FakeAuth, { path = '' } = {}) => openFromMore(page, server, path)],
] as const) {
  test(`${from} 회원 목록: 검색 칸을 쓰다 뒤로 가면 칸에 그대로 있어 이어 치고, 앞으로 가면 상세의 제목이 받는다`, async ({ page, server }) => {
    serveMembers(server, crowd(60))
    await open(page, server, { path: MEMBERS })
    await rowLinks(page, '회원 목록').first().click()
    await expect(detailTitle(page)).toBeFocused()
    const address = page.url()
    const search = page.getByLabel('이름으로 찾기')
    await search.focus()
    await page.keyboard.type('가상')
    await page.goBack()
    await expect(page).toHaveURL(MEMBERS)
    await expect(page.getByText('회원을 골라 주세요')).toBeVisible()
    await expect(search).toBeFocused()
    await page.keyboard.type(' 5')
    await expect(search).toHaveValue('가상 5')
    await page.goForward()
    await expect(page).toHaveURL(address)
    await expect(detailTitle(page)).toBeFocused()
    await expect(search).toHaveValue('가상 5')
  })

  test(`${from} 수업 일정: 날짜 칸을 쓰다 뒤로 가면 칸에 그대로 있다`, async ({ page, server }) => {
    serveClasses(server)
    await open(page, server, { path: DAY })
    await rowLinks(page, '수업 일정').first().click()
    await expect(detailTitle(page)).toBeFocused()
    const date = page.getByLabel('날짜 고르기')
    await date.focus()
    await page.keyboard.type('20280315')
    await expect(page).toHaveURL(/date=2028-03-15/)
    await page.goBack()
    await expect(page).toHaveURL(DAY)
    await expect(page.getByText('수업을 골라 주세요')).toBeVisible()
    await expect(date).toBeFocused()
    await expect(date).toHaveValue('2027-01-12')
  })
}

test('메뉴를 눌러 상세에서 목록으로 가면 메뉴가 그대로 보여도 제목이 초점을 받는다', async ({ page, server }) => {
  serveMembers(server, crowd(60))
  await openAsHead(page, server, { path: MEMBERS })
  await rowLinks(page, '회원 목록').last().click()
  await expect(detailTitle(page)).toBeFocused()
  const before = await listTop(page)
  expect(before).toBeGreaterThan(0)
  await menus(page).subNav.getByRole('link', { name: '회원 목록' }).click()
  await expect(page).toHaveURL(MEMBERS)
  await expect(title(page, '회원 목록')).toBeFocused()
  expect(await listTop(page)).toBe(before)
})

test('메뉴 서랍을 눌러 상세에서 목록으로 가면 서랍이 닫히고 제목이 초점을 받는다', async ({ page, server }) => {
  serveMembers(server)
  await page.setViewportSize({ width: 768, height: 800 })
  await openAsHead(page, server, { path: MEMBERS })
  await rowLinks(page, '회원 목록').first().click()
  await expect(detailTitle(page)).toBeFocused()
  await button(page, '메뉴').click()
  await menus(page).drawer.getByRole('link', { name: '회원 목록' }).click()
  await expect(menus(page).drawer).toHaveCount(0)
  await expect(page).toHaveURL(MEMBERS)
  await expect(title(page, '회원 목록')).toBeFocused()
})

for (const [name, path, label, serve] of [
  ['회원 목록', MEMBERS, '이름으로 찾기', (server: FakeAuth) => serveMembers(server)],
  ['수업 일정', DAY, '날짜 고르기', (server: FakeAuth) => serveClasses(server)],
] as const) {
  test(`${name}: 칸을 쓰다 창을 좁혀 칸이 숨었으면 돌아온 목록의 제목이 초점을 받는다`, async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path })
    await rowLinks(page, name).first().click()
    await expect(detailTitle(page)).toBeFocused()
    await page.getByLabel(label).focus()
    await page.setViewportSize({ width: 768, height: 800 })
    await expect(title(page, name)).toBeHidden()
    await page.goBack()
    await expect(page).toHaveURL(path)
    await expect(title(page, name)).toBeFocused()
  })
}

/** 틀의 메뉴마다 여는 버튼, 열린 것, 그것이 있는 폭 */
const FRAME_MENUS: { name: string; width: number; opener: (page: Page) => Locator; opened: (page: Page) => Locator; open?: typeof openAsAppAdminInCenter }[] = [
  { name: '메뉴 서랍', width: 768, opener: (page) => menus(page).drawerButton, opened: (page) => menus(page).drawer },
  ...[360, 768, 1440].map((width) => ({ name: `계정 메뉴(${width}px)`, width, opener: accountButton, opened: accountMenu })),
  { name: '센터 전환', width: 1440, opener: centerButton, opened: centerMenu, open: openAsAppAdminInCenter },
]

for (const { name, width, opener, opened, open = openAsHead } of FRAME_MENUS) {
  test(`${name}: 상세에서 연 채 브라우저의 뒤로 가기를 누르면 닫히고 목록의 제목이 초점을 받는다`, async ({ page, server }) => {
    serveMembers(server)
    await page.setViewportSize({ width, height: 800 })
    await open(page, server, { path: MEMBERS })
    await rowLinks(page, '회원 목록').first().click()
    await expect(detailTitle(page)).toBeFocused()
    const address = page.url()
    await opener(page).click()
    await expect(opened(page)).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(MEMBERS)
    await expect(opened(page)).toHaveCount(0)
    await expect(title(page, '회원 목록')).toBeFocused()
    // 닫힌 메뉴의 뒤가 아니라 돌아온 목록에서 이어진다.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('region', { name: '회원 목록' }).locator(':focus')).toHaveCount(1)

    // 앞으로 가기도 같다. 상세의 제목이 받는다.
    await opener(page).click()
    await expect(opened(page)).toBeVisible()
    await page.goForward()
    await expect(page).toHaveURL(address)
    await expect(opened(page)).toHaveCount(0)
    await expect(detailTitle(page)).toBeFocused()
  })
}

test('같은 화면에서 날짜만 되돌아가면 메뉴가 닫히고 연 버튼이 초점을 받는다', async ({ page, server }) => {
  serveClasses(server)
  await openAsHead(page, server, { path: DAY })
  await move(page, DAY.replace('01-12', '01-13'))
  await expect(page.getByLabel('날짜 고르기')).toHaveValue('2027-01-13')
  await accountButton(page).click()
  await expect(accountMenu(page)).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(DAY)
  await expect(accountMenu(page)).toHaveCount(0)
  await expect(accountButton(page)).toBeFocused()
})

test('적던 것이 있으면 메뉴를 연 채 뒤로 가도 먼저 묻고, 나가면 메뉴도 닫힌다', async ({ page, server }) => {
  serveNotices(server)
  await page.setViewportSize({ width: 768, height: 800 })
  await openAsHead(page, server, { path: NOTICES })
  await move(page, `${NOTICES}/new`)
  await expect(title(page, '공지 작성')).toBeVisible()
  await page.getByLabel(/^제목/).fill('적던 제목')
  await menus(page).drawerButton.click()
  await expect(menus(page).drawer).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog', { name: '입력한 내용이 사라져요' })).toBeVisible()
  await expect(page).toHaveURL(`${NOTICES}/new`)
  await leaveTo(page, title(page, '공지 목록'))
  await expect(page).toHaveURL(NOTICES)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(title(page, '공지 목록')).toBeFocused()
})

async function openFromMore(page: Page, server: FakeAuth, path: string) {
  await openAsHead(page, server, { path: '/centers/c1/more' })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await move(page, path)
}

function accountMenu(page: Page) {
  return page.getByRole('dialog', { name: '계정' })
}
function centerButton(page: Page) {
  return page.getByRole('button', { name: /센터 전환$/ })
}
function centerMenu(page: Page) {
  return page.getByRole('dialog', { name: '센터 전환' })
}

const title = (page: Page, name: string) => page.getByRole('heading', { name, level: 1, includeHidden: true })
const detailTitle = (page: Page) => page.getByRole('region', { name: /상세$|^신청 검토$/ }).getByRole('heading').first()

const rowLinks = (page: Page, title: string) =>
  page.getByRole('region', { name: title }).getByRole('listitem').getByRole('link')

async function openAndComeBack(page: Page, name: string) {
  const links = rowLinks(page, name)
  const address = page.url()
  // 초점이 상세의 제목에 있으면 상세와 함께 사라지고, 목록의 줄에 있으면 그 줄이 그대로 보인다.
  for (const [from, to] of [[detailTitle(page), title(page, name)], [links.first(), links.first()]] as const) {
    await links.last().click()
    await expect(page).not.toHaveURL(address)
    await expect(detailTitle(page)).toBeFocused()
    await from.focus()
    await links.last().scrollIntoViewIfNeeded()
    const before = await listTop(page)
    expect(before).toBeGreaterThan(0)
    await page.goBack()
    await expect(page).toHaveURL(address)
    await expect(page.getByText(/골라 주세요$/)).toBeVisible()
    await expect(to).toBeFocused()
    expect(await listTop(page)).toBe(before)
  }
}

const listTop = (page: Page) =>
  page.getByRole('heading', { level: 1 }).evaluate((heading) => Math.round(heading.closest('section')!.scrollTop))
