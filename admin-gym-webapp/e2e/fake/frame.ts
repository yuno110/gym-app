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
 * 나갈지 묻는 창에서 나가기를 누르고 새 화면의 제목이 보일 때까지 기다린다. name은 묻는 창의 제목이다. 화면을 나가는 것이 아니면 run에 버튼의 글을 준다.
 * 주소는 새 화면을 그리기 전에 바뀌고, 앞 화면의 나가기 확인은 새 화면을 그릴 때 내려간다. 주소만 보고 다시 옮기면 한 번 더 묻고 옮기지 않는다.
 */
export async function leaveTo(
  page: Page,
  title: Locator,
  name?: '처리 중인 일이 있어요' | '입력한 내용이 사라져요',
  run: '나가기' | '다시 읽기' | '계속하기' = '나가기',
) {
  const asked = page.getByRole('dialog', { name }).filter({ has: button(page, run) })
  await drawn(asked)
  await asked.getByRole('button', { name: run }).click()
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

/**
 * 확인이 끝난 것을 새 주소보다 먼저 그리게 한다. 갈래부터 다시 할 때 바쁜 PC에서 생기는 차례다. 화면을 열기 전에 부른다.
 * 라우터는 새 주소를 급하지 않은 일로 그리고, React는 그런 일을 MessageChannel로 미룬다. 그것만 붙들었다가 확인이 끝난 것을 그린 뒤에 푼다.
 * 돌려주는 함수를 누르기 바로 전에 부르면 다음 한 번을 붙든다. 그것이 주는 함수는 풀기 바로 전의 주소와 화면의 글이다.
 * now를 주면 확인을 시작할 때가 아니라 부른 때부터 붙든다. 메뉴를 눌렀지만 새 화면을 아직 그리지 않은 때를 만든다.
 */
export async function checkBeforeAddress(page: Page) {
  type Held = { late: (() => void)[] | null }
  await page.addInitScript(() => {
    const held = window as unknown as Held
    held.late = null
    window.MessageChannel = class extends MessageChannel {
      constructor() {
        super()
        const { port1 } = this
        Object.defineProperty(port1, 'onmessage', {
          set(receive: (event: MessageEvent) => void) {
            port1.addEventListener('message', (event) => (held.late ? held.late.push(() => receive(event)) : receive(event)))
            port1.start()
          },
        })
      }
    }
  })
  return async (from: 'check' | 'now' = 'check') => {
    const seen = await page.evaluateHandle(async ([path, from]) => {
      const { useSession } = (await import(path)) as typeof import('../../src/session/session')
      const held = window as unknown as Held
      const seen: { address?: string; text?: string } = {}
      if (from === 'now') held.late = []
      const { port1, port2 } = new MessageChannel()
      const release = () => {
        Object.assign(seen, { address: location.pathname, text: document.getElementById('root')!.textContent })
        const late = held.late ?? []
        held.late = null
        for (const receive of late) receive()
      }
      port1.addEventListener('message', release, { once: true })
      port1.start()
      const stop = useSession.subscribe(({ view }) => {
        if (view.phase === 'checking') held.late ??= []
        if (view.phase !== 'ready') return
        stop()
        // 세션의 상태는 이 일이 끝나자마자 그려진다. 그다음 차례에 푼다.
        port2.postMessage(null)
      })
      return seen
    }, ['/src/session/session.ts', from] as const)
    return () => seen.jsonValue()
  }
}

/** checkBeforeAddress로 연 차례에서 보여야 하는 것. 떠난 화면이 다시 나오지 않는다. */
export const STILL_CHECKING = { address: '/', text: '확인하는 중' }
