import type { Page } from '@playwright/test'
import { button } from './login'

export const accountButton = (page: Page) => button(page, '계정')

/** 계정 메뉴의 로그아웃을 누른다. */
export async function logOut(page: Page) {
  await accountButton(page).click()
  await button(page, '로그아웃').click()
}

/** 폭마다 하나씩만 보여야 하는 메뉴. 안 보이는 것은 읽히지도 않는다. */
export const menus = (page: Page) => ({
  rail: page.getByRole('navigation', { name: '메뉴', exact: true }),
  subNav: page.getByRole('navigation', { name: /하위 메뉴$/ }),
  tabBar: page.getByRole('navigation', { name: '하단 메뉴' }),
  drawerButton: button(page, '메뉴'),
  drawer: page.getByRole('dialog', { name: '메뉴' }),
})

/** 새로고침 없이 옮긴다. */
export const move = (page: Page, path: string) =>
  page.evaluate(
    async ([routes, path]) => ((await import(routes)) as typeof import('../../src/app/routes')).router.navigate(path),
    ['/src/app/routes.tsx', path] as const,
  )

/** 이 글자가 한 번이라도 화면에 나왔는지 지켜본다. 돌려주는 함수로 묻는다. */
export async function watchFor(page: Page, text: string) {
  const seen = await page.evaluateHandle((text) => {
    const seen = { count: 0 }
    new MutationObserver(() => {
      if (document.body.textContent.includes(text)) seen.count += 1
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
    return seen
  }, text)
  return () => seen.evaluate(({ count }) => count)
}
