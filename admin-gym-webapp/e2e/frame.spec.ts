import type { Locator, Page } from '@playwright/test'
import { accountButton, menus } from './fake/frame'
import { button } from './fake/login'
import { closeAllMenus, openAllMenus, openAsAppAdmin, openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

const links = (nav: Locator) => nav.getByRole('link').allTextContents()
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 1 })
const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })

const HEAD_MENUS = ['대시보드', '회원', '수업', '공지', '센터 설정', '직원 관리', '처리 이력']
const HEAD_ITEMS = [
  '대시보드', '등록 신청', '회원 목록', '수업 일정', '수업 개설', '수업 템플릿', '수업 종류',
  '공지 목록', '공지 작성', '예약 규칙 설정', '직원 관리', '처리 이력',
]
const HEAD_REST = HEAD_ITEMS.filter((name) => !['등록 신청', '회원 목록', '수업 일정'].includes(name))

type Menus = { rail: string[]; drawer: string[]; tabs: string[]; rest: string[] }

/** 세 배치의 메뉴를 차례로 읽는다. */
async function expectMenus(page: Page, { rail, drawer, tabs, rest }: Menus) {
  const menu = menus(page)
  await resize(page, 1440)
  await expect(menu.rail).toBeVisible()
  expect(await links(menu.rail)).toEqual(rail)

  await resize(page, 768)
  await menu.drawerButton.click()
  expect(await links(menu.drawer)).toEqual(drawer)
  await look(page, [768])
  await page.keyboard.press('Escape')

  await resize(page, 360)
  expect(await links(menu.tabBar)).toEqual(tabs)
  await menu.tabBar.getByRole('link', { name: '전체' }).click()
  await expect(heading(page, '전체')).toBeFocused()
  expect(await links(page.getByRole('main'))).toEqual(rest)
  await look(page, ALL_WIDTHS)
}

test('AW-02 틀: 메뉴를 모두 켠 최고 관리자', async ({ page, server }) => {
  await openAllMenus(page)
  await openAsHead(page, server)
  await expect(page.getByRole('banner')).toHaveText('가상 센터 c1계정')
  expect(await links(menus(page).subNav)).toEqual(['수업 일정', '수업 개설', '수업 템플릿', '수업 종류'])
  await look(page, ALL_WIDTHS)
  await expectMenus(page, {
    rail: HEAD_MENUS,
    drawer: HEAD_ITEMS,
    tabs: ['수업', '회원', '등록 신청', '전체'],
    rest: HEAD_REST,
  })
})

test('AW-02 틀: 메뉴를 모두 켠 앱 관리자는 센터를 고른 뒤 최고 관리자와 같다', async ({ page, server }) => {
  await openAllMenus(page)
  await openAsAppAdminInCenter(page, server)
  await expect(page.getByRole('banner')).toHaveText('앱 관리자 모드가상 센터 c1계정')
  await look(page, ALL_WIDTHS)
  await expectMenus(page, {
    rail: HEAD_MENUS,
    drawer: HEAD_ITEMS,
    tabs: ['수업', '회원', '등록 신청', '전체'],
    rest: HEAD_REST,
  })
})

test('AW-02 틀: 메뉴를 모두 켠 앱 관리자, 센터를 고르기 전', async ({ page, server }) => {
  await openAllMenus(page)
  await openAsAppAdmin(page, server)
  await expect(page.getByRole('banner')).toHaveText('앱 관리자 모드들어간 센터가 없어요계정')
  await look(page, ALL_WIDTHS)
  await expectMenus(page, {
    rail: ['센터 관리', '계정 관리', '약관 게시', '앱 버전'],
    drawer: ['센터 목록', '센터 생성', '관리자 계정 목록', '최고 관리자 계정 생성', '약관 게시', '앱 버전'],
    tabs: ['센터 관리', '계정 관리', '전체'],
    rest: ['센터 생성', '최고 관리자 계정 생성', '약관 게시', '앱 버전'],
  })
})

test('AW-02 틀: 권한이 하나도 없는 코치', async ({ page, server }) => {
  await openAllMenus(page)
  await openAsCoach(page, server, [])
  await expect(page).toHaveURL('/centers/c1/dashboard')
  await expect(menus(page).subNav).toHaveCount(0)
  await expectMenus(page, { rail: ['대시보드'], drawer: ['대시보드'], tabs: ['전체'], rest: ['대시보드'] })
})

test('AW-02 틀: 만들지 않은 화면은 첫 화면 둘만 메뉴에 보인다', async ({ page, server }) => {
  await closeAllMenus(page)
  await openAsHead(page, server, { path: '/centers/c1/dashboard' })
  await expect(page.getByRole('main')).toHaveText('대시보드아직 열지 않은 메뉴예요')
  await expectMenus(page, {
    rail: ['대시보드', '수업'],
    drawer: ['대시보드', '수업 일정'],
    tabs: ['수업', '전체'],
    rest: ['대시보드'],
  })
  expect(server.calls()).toEqual(['refresh', 'me', 'centers'])
})

test('AW-02 틀: 600, 1024px에서 메뉴가 정확히 바뀌고 두 벌이 보이지 않는다', async ({ page, server }) => {
  await openAllMenus(page)
  await openAsHead(page, server)
  await expect(heading(page, '수업 일정')).toBeVisible()
  const { rail, subNav, tabBar, drawerButton } = menus(page)
  for (const [width, shown] of [
    [360, { rail: 0, subNav: 0, tabBar: 1, drawerButton: 0 }],
    [599, { rail: 0, subNav: 0, tabBar: 1, drawerButton: 0 }],
    [600, { rail: 0, subNav: 1, tabBar: 0, drawerButton: 1 }],
    [1023, { rail: 0, subNav: 1, tabBar: 0, drawerButton: 1 }],
    [1024, { rail: 1, subNav: 1, tabBar: 0, drawerButton: 0 }],
    [1280, { rail: 1, subNav: 1, tabBar: 0, drawerButton: 0 }],
  ] as const) {
    await resize(page, width)
    const counts = {
      rail: await rail.count(),
      subNav: await subNav.count(),
      tabBar: await tabBar.count(),
      drawerButton: await drawerButton.count(),
    }
    expect(counts, `${width}px`).toEqual(shown)
  }
})

test('AW-02 옆 메뉴: Esc와 바깥 누르기로 닫히고 초점이 메뉴 버튼으로 돌아간다', async ({ page, server }) => {
  await resize(page, 768)
  await openAsHead(page, server)
  const { drawer, drawerButton } = menus(page)
  await drawerButton.click()
  await expect(button(page, '메뉴 닫기')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(drawerButton).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(drawer).toBeVisible()
  await page.mouse.click(700, 500)
  await expect(drawer).toHaveCount(0)
  await expect(drawerButton).toBeFocused()

  await drawerButton.click()
  await drawer.getByRole('link', { name: '수업 일정' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(drawerButton).toBeFocused()
})

test('AW-02 옆 메뉴: 항목을 누르면 닫히고 새 화면의 제목으로 초점이 간다', async ({ page, server }) => {
  await resize(page, 768)
  await openAsHead(page, server)
  const { drawer, drawerButton } = menus(page)
  await drawerButton.click()
  await drawer.getByRole('link', { name: '대시보드' }).click()
  await expect(page).toHaveURL('/centers/c1/dashboard')
  await expect(drawer).toHaveCount(0)
  await expect(heading(page, '대시보드')).toBeFocused()
})

test('AW-02 옆 메뉴: 연 채로 폭이 바뀌면 닫혀 그 폭의 메뉴만 남는다', async ({ page, server }) => {
  await openAsHead(page, server)
  const { drawer, drawerButton, rail, tabBar } = menus(page)
  for (const [width, menu] of [
    [1024, rail],
    [599, tabBar],
  ] as const) {
    await resize(page, 768)
    await drawerButton.click()
    await expect(drawer).toBeVisible()
    await resize(page, width)
    await expect(drawer).toHaveCount(0)
    await expect(menu).toBeVisible()
  }
})

for (const width of [360, 1440]) {
  test(`AW-04 계정 메뉴: ${width}px에서 열고 Esc와 바깥 누르기로 닫는다`, async ({ page, server }) => {
    await resize(page, width)
    await openAsHead(page, server)
    const menu = page.getByRole('dialog', { name: '계정' })
    await accountButton(page).click()
    await expect(menu).toHaveText('example-head비밀번호를 잊었을 때로그아웃조작이 없으면 자동으로 로그아웃돼요.')
    await look(page, [width])
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(accountButton(page)).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(menu).toBeVisible()
    await page.mouse.click(20, 300)
    await expect(menu).toHaveCount(0)
  })
}

const FORGOT = [
  '코치는 센터 최고 관리자에게 초기화를 요청해 주세요.',
  '최고 관리자는 앱 관리자에게 초기화를 요청해 주세요.',
]

for (const [name, open, lines] of [
  ['직원', openAsHead, FORGOT],
  ['앱 관리자', openAsAppAdmin, [...FORGOT, '앱 관리자는 서버에서 비밀번호를 초기화해야 해요.']],
] as const) {
  test(`AW-04 forgot: ${name}에게 비밀번호를 잊었을 때의 안내를 보인다`, async ({ page, server }) => {
    await open(page, server)
    const dialog = page.getByRole('dialog', { name: '비밀번호를 잊었을 때' })
    const closings = [() => page.keyboard.press('Escape'), () => button(page, '닫기').last().click()]
    for (const [index, close] of closings.entries()) {
      await accountButton(page).click()
      await button(page, '비밀번호를 잊었을 때').click()
      await expect(dialog.getByRole('listitem')).toHaveText([...lines])
      if (index === 0) await look(page, ALL_WIDTHS)
      await close()
      await expect(dialog).toHaveCount(0)
      await expect(accountButton(page)).toBeFocused()
    }
  })
}

test('AW-02 정지 센터: 직원에게는 조회만 된다고 알리고 메뉴는 그대로다', async ({ page, server }) => {
  await openAllMenus(page)
  await openAsHead(page, server, { suspended: true })
  await expect(page.getByText('센터 정지 중에는 조회만 할 수 있어요')).toBeVisible()
  await expect(page.getByText('정지', { exact: true })).toHaveCount(0)
  expect(await links(menus(page).rail)).toEqual(HEAD_MENUS)
  await look(page, ALL_WIDTHS)
})

test('AW-02 정지 센터: 앱 관리자에게는 센터 이름 옆에 정지만 붙는다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server, { suspended: true })
  await expect(page.getByRole('banner')).toHaveText('앱 관리자 모드가상 센터 c1정지계정')
  await expect(page.getByText('센터 정지 중에는 조회만 할 수 있어요')).toHaveCount(0)
  await look(page, ALL_WIDTHS)
})

test('AW-02 센터 전환: Esc로 닫히고 초점이 돌아가며, 센터 목록으로 갈 수 있다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server)
  const opener = button(page, '가상 센터 c1, 센터 전환')
  await opener.click()
  await look(page, [360, 1440])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: '센터 전환' })).toHaveCount(0)
  await expect(opener).toBeFocused()
  await opener.click()
  await page.getByRole('link', { name: '센터 목록으로 돌아가기' }).click()
  await expect(page).toHaveURL('/platform/centers')
  await expect(page.getByRole('banner')).toContainText('들어간 센터가 없어요')
})

test('본문으로 건너뛰기: 첫 Tab에 보이고, 누르면 메뉴를 지나 본문으로 간다', async ({ page, server }) => {
  await openAsHead(page, server)
  await expect(heading(page, '수업 일정')).toBeVisible()
  const skip = page.getByRole('link', { name: '본문으로 건너뛰기' })
  await expect(skip).not.toBeInViewport()
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page).toHaveURL('/centers/c1/classes')
})

for (const kind of ['loading', 'empty', 'error']) {
  test(`StateBlock ${kind}: 휴대폰에서만 흰 판이고, 이미 흰 판 안이면 바탕이 없다`, async ({ page, server }) => {
    // 흰 판 안에 두는 화면이 아직 없어 빈 화면의 자리를 잠시 바꿔 본다.
    let inPanel = false
    await page.route('**/src/app/NotOpenPage.tsx*', async (route) => {
      const response = await route.fetch()
      const code = await response.text()
      const props = `kind: "${kind}", inPanel: ${inPanel}, onRetry: () => {}`
      await route.fulfill({ response, body: code.replace(/panel: true,\s*kind: "empty"/, props) })
    })
    const block = page.getByText('아직 열지 않은 메뉴예요').locator('..')
    const [white, none] = [
      { background: 'rgb(255, 255, 255)', radius: '16px' },
      { background: 'rgba(0, 0, 0, 0)', radius: '0px' },
    ]
    for (inPanel of [false, true]) {
      await openAsHead(page, server, { path: '/centers/c1/dashboard' })
      for (const width of [360, 599, 600, 1440]) {
        await resize(page, width)
        const shown = await block.evaluate((element) => {
          const { backgroundColor, borderRadius } = getComputedStyle(element)
          return { background: backgroundColor, radius: borderRadius }
        })
        expect(shown, `${width}px, inPanel ${inPanel}`).toEqual(width < 600 && !inPanel ? white : none)
      }
    }
  })
}

test('StateBlock stale: 다시 읽지 못했으면 최신이 아닐 수 있다고 알리고 다시 시도를 둔다', async ({ page, server }) => {
  // 아직 쓰는 화면이 없어 빈 화면의 자리를 잠시 바꿔 본다.
  await page.route('**/src/app/NotOpenPage.tsx*', async (route) => {
    const response = await route.fetch()
    const code = await response.text()
    await route.fulfill({ response, body: code.replace('kind: "empty"', 'kind: "stale", onRetry: () => {}') })
  })
  await openAsHead(page, server, { path: '/centers/c1/dashboard' })
  await expect(page.getByRole('alert')).toHaveText('새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도')
  await look(page, ALL_WIDTHS)
})
