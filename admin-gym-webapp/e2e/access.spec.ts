import type { Page } from '@playwright/test'
import type { StaffPermissions } from '../../contracts/generated/admin/types.gen.js'
import { serveAccounts } from './fake/accounts'
import { MOCKUP_CENTERS } from './fake/centers'
import { menus, move } from './fake/frame'
import { button } from './fake/login'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

const DENIED = '볼 수 없는 화면이에요지금 계정으로 쓸 수 있는 첫 화면으로 가 주세요.첫 화면으로 가기'
const NOT_OPEN = '아직 열지 않은 메뉴예요'

const main = (page: Page) => page.getByRole('main')
/** 지금 화면이라고 강조한 메뉴. 폭마다 보이는 메뉴가 달라도 한 번에 본다. */
const currents = async (page: Page) => {
  const { rail, subNav, tabBar } = menus(page)
  const names = (menu: typeof rail) => menu.locator('[aria-current]').allTextContents()
  await page.setViewportSize({ width: 360, height: 760 })
  const tab = await names(tabBar)
  await page.setViewportSize({ width: 1440, height: 900 })
  return { rail: await names(rail), subNav: await names(subNav), subNavs: await subNav.count(), tab }
}
const NOWHERE = { rail: [], subNav: [], subNavs: 0, tab: ['전체'] }
const goHome = (page: Page) => page.getByRole('link', { name: '첫 화면으로 가기' }).click()

for (const path of ['/platform/centers', '/platform/more', '/account/records', '/centers/c9/classes', '/centers/c9/more']) {
  test(`denied: 직원이 ${path}를 열면 안내만 보이고 조회하지 않는다`, async ({ page, server }) => {
    await openAsHead(page, server, { path })
    await expect(main(page)).toHaveText(DENIED)
    await expect(page).toHaveURL(path)
    await expect(page.getByRole('banner')).toContainText('가상 센터 c1')
    expect(server.calls()).toEqual(['refresh', 'me', 'centers'])
  })
}

test('denied: 안내가 네 폭에서 넘치지 않는다', async ({ page, server }) => {
  await openAsHead(page, server, { path: '/centers/c9/more' })
  await expect(main(page)).toHaveText(DENIED)
  await look(page, ALL_WIDTHS)
})

test('denied: 첫 화면으로 가기를 누르면 그 직원의 첫 화면이 열리고 제목에 초점이 간다', async ({ page, server }) => {
  await openAsHead(page, server, { path: '/centers/c9/more' })
  await expect(main(page)).toHaveText(DENIED)
  await goHome(page)
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(page.getByRole('heading', { name: '수업 일정' })).toBeFocused()
})

test('denied: 앱 관리자가 고르지 않은 센터의 주소를 열면 센터 목록으로 가게 한다', async ({ page, server }) => {
  await openAsAppAdmin(page, server, { path: '/centers/c1/classes' })
  await expect(main(page)).toHaveText(DENIED)
  await expect(page.getByRole('banner')).toContainText('앱 관리자 모드들어간 센터가 없어요')
  await expect(page).toHaveURL('/centers/c1/classes')
  expect(server.calls()).toEqual(['refresh', 'me'])
  await goHome(page)
  await expect(page).toHaveURL('/platform/centers')
})

test('denied: 센터 하나를 고른 앱 관리자도 다른 센터의 주소는 열지 못한다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server, { path: '/centers/c9/classes' })
  await expect(main(page)).toHaveText(DENIED)
  await expect(page.getByRole('banner')).not.toContainText('가상 센터 c1')
})

test('denied: 없는 주소와 끝까지 적지 않은 주소도 빈 화면이 아니라 안내다', async ({ page, server }) => {
  await openAsHead(page, server)
  for (const path of ['/nowhere', '/centers', '/centers/c1', '/centers/c1/nowhere', '/platform', '/account']) {
    await move(page, path)
    await expect(main(page), path).toHaveText(DENIED)
  }
})

const NEEDS: [permissions: StaffPermissions, paths: string[]][] = [
  [['application_manage'], ['requests', 'requests/j1']],
  [['member_read'], ['members', 'members/m1']],
  [['pass_manage'], ['members/m1/passes/new']],
  [['member_read', 'pass_read'], ['members/m1/passes/p1']],
  [['schedule_read'], ['classes', 'classes/k1']],
  [
    ['class_manage'],
    ['classes/new', 'classes/k1/edit', 'class-types', 'class-templates', 'class-templates/new', 'class-templates/t1/edit'],
  ],
  [['notice_read'], ['notices', 'notices/a1']],
  [['notice_manage'], ['notices/new', 'notices/a1/edit']],
  [['history_read'], ['history']],
]
const ALL_PERMISSIONS: StaffPermissions = [
  'schedule_read', 'roster_read', 'attendance_write', 'notice_read', 'member_read', 'application_manage',
  'pass_read', 'pass_manage', 'class_manage', 'booking_manage', 'notice_manage', 'history_read',
]
const HEAD_ONLY = ['settings', 'coaches', 'coaches/new', 'coaches/a1']

for (const [permissions, paths] of NEEDS) {
  test(`접근: ${paths[0]} 등은 ${permissions.join(', ')} 권한이 있는 코치만 연다`, async ({ page, server }) => {
    await openAsCoach(page, server, permissions)
    for (const path of paths) {
      await move(page, `/centers/c1/${path}`)
      await expect(main(page), path).toContainText(NOT_OPEN)
      // 회원 목록이 보이지 않는 코치에게는 수강권 등록이 든 메뉴도 없다.
      expect((await currents(page)).rail, path).toHaveLength(permissions[0] === 'pass_manage' ? 0 : 1)
    }
    // 필요한 권한이 하나라도 빠지면 막는다.
    await openAsCoach(page, server, ALL_PERMISSIONS.filter((permission) => permission !== permissions.at(-1)))
    server.forget()
    for (const path of paths) {
      await move(page, `/centers/c1/${path}`)
      await expect(main(page), path).toHaveText(DENIED)
      expect(await currents(page), path).toEqual(NOWHERE)
    }
    expect(server.calls()).toEqual([])
  })
}

test('접근: 업무 아래의 없는 주소와 볼 수 없는 화면은 그 업무의 메뉴를 강조하지 않고, 볼 수 있는 화면으로 가면 강조한다', async ({ page, server }) => {
  await openAsCoach(page, server, ['member_read', 'schedule_read'])
  for (const path of ['members/m1/nowhere', 'members/m1/passes/new', 'members/m1/passes/p1', 'classes/new', 'classes/k1/edit']) {
    await move(page, `/centers/c1/${path}`)
    await expect(main(page), path).toHaveText(DENIED)
    expect(await currents(page), path).toEqual(NOWHERE)
  }
  await move(page, '/centers/c1/members/m1')
  await expect(main(page)).toContainText(NOT_OPEN)
  expect(await currents(page)).toEqual({ rail: ['회원'], subNav: ['회원 목록'], subNavs: 1, tab: ['회원'] })
})

for (const [name, path, permissions, expected] of [
  ['볼 수 없는', 'members/m1/passes/new', ['member_read'], []],
  ['볼 수 있는', 'members/m1', ['member_read'], ['회원']],
] as const) {
  test(`접근: ${name} 화면을 주소로 열 때 메뉴의 강조가 바뀌며 깜박이지 않는다`, async ({ page, server }) => {
    // 메뉴가 그려질 때마다 강조한 것을 적는다.
    await page.addInitScript(() => {
      const seen: string[] = []
      Object.assign(window, { seen })
      new MutationObserver(() => {
        const rail = document.querySelector('nav[aria-label="메뉴"]')
        if (!rail) return
        const now = [...rail.querySelectorAll('[aria-current]')].map((link) => link.textContent).join()
        if (seen.at(-1) !== now) seen.push(now)
      }).observe(document, { childList: true, subtree: true, attributes: true })
    })
    const held = server.hold('centers')
    const opening = openAsCoach(page, server, [...permissions], { path: `/centers/c1/${path}` })
    await held.arrived
    held.release()
    await opening
    await expect(main(page)).toContainText(expected.length ? NOT_OPEN : DENIED)
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([expected.join()])
  })
}

test('접근: 예약 규칙과 직원 관리는 권한을 다 가진 코치도 열지 못한다', async ({ page, server }) => {
  await openAsCoach(page, server, ALL_PERMISSIONS)
  for (const path of HEAD_ONLY) {
    await move(page, `/centers/c1/${path}`)
    await expect(main(page), path).toHaveText(DENIED)
    expect(await currents(page), path).toEqual(NOWHERE)
  }
})

for (const [name, open] of [
  ['최고 관리자', openAsHead],
  ['센터를 고른 앱 관리자', openAsAppAdminInCenter],
] as const) {
  test(`접근: ${name}는 센터 화면을 모두 연다`, async ({ page, server }) => {
    await open(page, server)
    await expect(page.getByRole('heading', { name: '수업 일정' })).toBeVisible()
    for (const path of ['dashboard', ...NEEDS.flatMap(([, paths]) => paths), ...HEAD_ONLY]) {
      await move(page, `/centers/c1/${path}`)
      await expect(main(page), path).toContainText(NOT_OPEN)
    }
  })
}

test('접근: 앱 관리자는 앱 관리자 화면을 모두 연다', async ({ page, server }) => {
  serveAccounts(server)
  await openAsAppAdmin(page, server)
  await expect(page.getByRole('heading', { name: '센터 목록' })).toBeVisible()
  for (const [path, title] of [
    ['platform/centers/new', '센터 생성'],
    ['platform/centers/c1', MOCKUP_CENTERS[0]!.name],
    ['platform/centers/c1/edit', '센터 기본 정보 수정'],
    ['platform/accounts', '관리자 계정 목록'],
    ['platform/accounts/new', '최고 관리자 계정 생성'],
    ['platform/accounts/account-head-c1', 'example-head-c1'],
  ] as const) {
    await move(page, `/${path}`)
    await expect(page.getByRole('heading', { name: title, exact: true }), path).toBeVisible()
  }
  for (const path of ['platform/terms', 'platform/app-version', 'account/records']) {
    await move(page, `/${path}`)
    await expect(main(page), path).toContainText(NOT_OPEN)
  }
})

test('later: 약관 게시와 앱 버전은 메뉴에 보이고 안내만 있다', async ({ page, server }) => {
  await openAsAppAdmin(page, server)
  for (const name of ['약관 게시', '앱 버전']) {
    await page.getByRole('link', { name }).click()
    await expect(main(page)).toHaveText(`${name}${NOT_OPEN}`)
    await expect(page.getByRole('heading', { name })).toBeFocused()
  }
  await look(page, ALL_WIDTHS)
  await expect.poll(server.calls).toEqual(['refresh', 'me', 'platformCenters'])
  await expect(button(page, '계정')).toBeVisible()
})
