import { expect, type Locator, type Page } from '@playwright/test'
import { button } from './login'
import { drawn } from './press'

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

/** 새로고침 없이 옮긴다. 나가기를 누른 뒤에 부르려면 나가기를 leaveTo로 누른다. */
export const move = (page: Page, path: string) =>
  page.evaluate(
    async ([routes, path]) => ((await import(routes)) as typeof import('../../src/app/routes')).router.navigate(path),
    ['/src/app/routes.tsx', path] as const,
  )

/**
 * 나갈지 묻는 창에서 나가기를 누르고 새 화면의 제목이 보일 때까지 기다린다. name은 묻는 창의 제목이다.
 * 주소는 새 화면을 그리기 전에 바뀌고, 앞 화면의 나가기 확인은 새 화면을 그릴 때 내려간다. 주소만 보고 다시 옮기면 한 번 더 묻고 옮기지 않는다.
 */
export async function leaveTo(page: Page, title: Locator, name?: '처리 중인 일이 있어요' | '입력한 내용이 사라져요') {
  const asked = page.getByRole('dialog', { name }).filter({ has: button(page, '나가기') })
  await drawn(asked)
  await asked.getByRole('button', { name: '나가기' }).click()
  await expect(title).toBeVisible()
}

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
