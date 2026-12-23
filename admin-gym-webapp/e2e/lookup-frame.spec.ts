import type { Page } from '@playwright/test'
import { menus, move } from './fake/frame'
import { button } from './fake/login'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// 목록과 상세가 있는 조회 화면의 틀. 진짜 화면 대신 흉내(LookupPage)를 공지의 두 주소에 끼워 본다.

const LIST = '/centers/c1/notices'
const back = (page: Page) => page.getByRole('link', { name: '사람 목록으로' })
const row = (page: Page, number: number) => page.getByRole('link', { name: `김가상 ${number}`, exact: true })
const listTitle = (page: Page) => page.getByRole('heading', { name: '사람 목록' })
const detailTitle = (page: Page) => page.getByRole('heading', { level: 2 })
const search = (page: Page) => page.getByLabel('이름으로 찾기')
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))
const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })

test.beforeEach(async ({ page }) => {
  await page.route('**/src/app/NotOpenPage.tsx*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: "export { NotOpenPage } from '/e2e/fake/LookupPage.tsx'" }),
  )
  // 진짜 화면처럼 목록과 상세의 주소가 같은 화면을 그리게 한다.
  await page.route('**/src/app/routes.tsx*', async (route) => {
    const response = await route.fetch()
    const code = await response.text()
    await route.fulfill({ response, body: code.replaceAll(/notOpen\("공지 (목록|상세)"\)/g, 'notOpen("공지")') })
  })
})

const useCount = (page: Page, count: number) => page.addInitScript((value) => void (window.lookupCount = value), count)

test('상세의 뒤로 가기: 1024px보다 좁을 때만 보이고, 하단 탭은 숨기라고 한 상세의 휴대폰에서만 숨는다', async ({
  page,
  server,
}) => {
  await openAsHead(page, server, { path: LIST })
  await expect(listTitle(page)).toBeVisible()
  for (const [path, backs, tabs] of [
    ['', 0, 1],
    ['/p1', 1, 1],
    ['/p3', 1, 0],
  ] as const) {
    await move(page, LIST + path)
    // 앞 상세의 제목을 보고 넘어가지 않게 새 상세의 이름까지 기다린다.
    await expect(detailTitle(page)).toHaveText(path ? [`김가상 ${path.slice(2)}`] : [])
    for (const width of [360, 599, 600, 768, 1023, 1024, 1440]) {
      await resize(page, width)
      const shown = { back: await back(page).count(), tabs: await menus(page).tabBar.count() }
      expect(shown, `${path} ${width}px`).toEqual({ back: width < 1024 ? backs : 0, tabs: width < 600 ? tabs : 0 })
    }
  }
})

test('상세의 뒤로 가기: 메뉴 버튼과 소속 사이에 있고 네 폭에서 넘치지 않는다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server, { path: `${LIST}/p3`, suspended: true })
  await expect(detailTitle(page)).toBeVisible()
  await look(page, [...ALL_WIDTHS, 599, 600, 1023, 1280])
  await resize(page, 768)
  await expect(page.getByRole('banner')).toHaveText('앱 관리자 모드가상 센터 c1정지계정')
  const left = async (name: string) => (await page.getByRole('banner').getByLabel(name).boundingBox())!.x
  expect(await left('메뉴')).toBeLessThan(await left('사람 목록으로'))
  expect(await left('사람 목록으로')).toBeLessThan(await left('가상 센터 c1, 센터 전환'))
})

test('useCenterQuery: enabled가 false면 조회를 보내지 않는다', async ({ page, server }) => {
  await openAsHead(page, server, { path: `${LIST}/p3` })
  await expect(page.locator('output')).toHaveText('읽지 않음')
  await row(page, 1).click()
  await expect(page.locator('output')).toHaveText('읽음')
  expect(server.calls().filter((name) => name === 'class-types')).toHaveLength(1)
})

test('상세의 뒤로 가기: 막힌 화면에는 없고 하단 탭도 그대로다', async ({ page, server }) => {
  await resize(page, 360)
  await openAsCoach(page, server, ['schedule_read'], { path: `${LIST}/p3` })
  await expect(page.getByRole('main')).toContainText('볼 수 없는 화면이에요')
  await expect(back(page)).toHaveCount(0)
  await expect(menus(page).tabBar).toBeVisible()
})

for (const width of [360, 768]) {
  for (const way of ['뒤로 가기 버튼', '브라우저의 뒤로 가기'] as const) {
    test(`목록으로 돌아가기: ${width}px, ${way}. 검색어, 펼친 수, 스크롤 자리가 남고 제목에 초점이 간다`, async ({
      page,
      server,
    }) => {
      await resize(page, width)
      await openAsHead(page, server, { path: LIST })
      await search(page).fill('가상')
      await button(page, '20명 더 보기').click()
      await row(page, 30).scrollIntoViewIfNeeded()
      const before = await scrollY(page)
      expect(before).toBeGreaterThan(500)

      await row(page, 30).click()
      await expect(detailTitle(page)).toBeFocused()
      expect(await scrollY(page)).toBe(0)
      await page.mouse.wheel(0, 200)
      await expect.poll(() => scrollY(page)).toBe(200)

      if (way === '뒤로 가기 버튼') await back(page).click()
      else await page.goBack()
      await expect(page).toHaveURL(LIST)
      await expect(search(page)).toHaveValue('가상')
      await expect(row(page, 40)).toBeVisible()
      await expect.poll(() => scrollY(page)).toBe(before)
      await expect(listTitle(page)).toBeFocused()
      await expect(back(page)).toHaveCount(0)
    })
  }
}

test('목록으로 돌아가기: 상세를 두 번 오가도 그때마다 보던 자리로 돌아온다', async ({ page, server }) => {
  await resize(page, 360)
  await openAsHead(page, server, { path: LIST })
  for (const number of [15, 5]) {
    await row(page, number).scrollIntoViewIfNeeded()
    const before = await scrollY(page)
    await row(page, number).click()
    await expect(detailTitle(page)).toHaveText(`김가상 ${number}`)
    await back(page).click()
    await expect(listTitle(page)).toBeFocused()
    expect(await scrollY(page)).toBe(before)
  }
})

test('나란히 보일 때: 줄을 눌러도 목록의 스크롤이 그대로이고 고른 줄이 표시된다', async ({ page, server }) => {
  await openAsHead(page, server, { path: LIST })
  await row(page, 20).scrollIntoViewIfNeeded()
  const listTop = () => row(page, 20).evaluate((link) => link.closest('section')!.scrollTop)
  const before = await listTop()
  expect(before).toBeGreaterThan(0)
  await row(page, 20).click()
  await expect(detailTitle(page)).toBeFocused()
  expect(await listTop()).toBe(before)
  await expect(row(page, 20)).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('main [aria-current]')).toHaveCount(1)
})

test('Paged: 처음 수만 그리고, 더 보기는 새로 보인 첫 줄로 초점을 옮기며, 조건이 바뀌면 처음 수로 돌아간다', async ({
  page,
  server,
}) => {
  await useCount(page, 45)
  await openAsHead(page, server, { path: LIST })
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(20)
  await button(page, '20명 더 보기').click()
  await expect(rows).toHaveCount(40)
  await expect(row(page, 21)).toBeFocused()
  await button(page, '5명 더 보기').click()
  await expect(rows).toHaveCount(45)
  await expect(row(page, 41)).toBeFocused()
  await expect(button(page, /더 보기$/)).toHaveCount(0)

  await search(page).fill('가상')
  await expect(rows).toHaveCount(20)
  await search(page).fill('')
  await expect(rows).toHaveCount(20)
})

for (const [count, label] of [
  [0, null],
  [20, null],
  [21, '1명 더 보기'],
] as const) {
  test(`Paged: ${count}건이면 버튼이 ${label ? `"${label}"` : '없다'}`, async ({ page, server }) => {
    await useCount(page, count)
    await openAsHead(page, server, { path: LIST })
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(Math.min(count, 20))
    await expect(button(page, /더 보기$/)).toHaveText(label ? [label] : [])
    await look(page, ALL_WIDTHS)
  })
}

test('휴대폰 카드의 이름을 누르면 펼침 상태가 바뀌고, 600px부터는 그 버튼이 없다', async ({ page, server }) => {
  await resize(page, 360)
  await openAsHead(page, server, { path: `${LIST}/p1` })
  await button(page, '이가상 2, 할 일 펼치기').click()
  await expect(button(page, '이가상 2, 할 일 접기')).toHaveAttribute('aria-expanded', 'true')
  await look(page, [360])
  await resize(page, 600)
  await expect(button(page, /할 일/)).toHaveCount(0)
})
