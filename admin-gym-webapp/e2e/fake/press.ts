import { expect, type Locator, type Page } from '@playwright/test'

// 창이 나오기를 기다리기와, 여는 버튼과 확인창의 실행 버튼이 같은 자리에 오는 창 크기에서 이어 누르기

type Point = { x: number; y: number }

/** 이어 누른 것으로 보는 0.5초를 넘긴다. 창이 나온 지 1초가 지나면 쉬지 않아도 받는다. */
export const handStops = (page: Page) => page.waitForTimeout(700)

/** 방금 결과가 나온 것과 똑같은 것을 다시 보낼 때, 이어 누른 것으로 보는 1초(repeat-press.ts)를 넘긴다. 다시 누르기 바로 전에 부른다. */
export const pressSettles = (page: Page) => page.waitForTimeout(1_100)

/**
 * 창이 화면에 나온 때를 창의 틀(DialogFrame)이 적을 때까지 기다린다. 틀은 그 전의 누름을 버리므로 창이 보이는지만 봐서는 모자란다.
 * 스크립트, page.mouse, page.keyboard처럼 스스로 기다리지 않는 누르기 앞에 부른다.
 * 눌러서 알아보면 이어 누르기를 세는 것이 달라지므로 틀이 적은 값(shownAt)을 읽기만 한다.
 */
export async function drawn(dialog: Locator) {
  await expect(dialog).toBeVisible()
  await expect.poll(() => dialog.evaluate(isDrawn), { message: '창이 화면에 나온 때가 적혔는지', intervals: [20] }).toBe(true)
}

function isDrawn(dialog: Element) {
  type Fiber = { type: unknown; return: Fiber | null; memoizedState: { memoizedState: { current: number | null } } }
  const key = Object.keys(dialog).find((name) => name.startsWith('__reactFiber$'))
  let fiber = key ? (dialog as unknown as Record<string, Fiber>)[key]! : null
  while (fiber && (fiber.type as { name?: string } | null)?.name !== 'DialogFrame') fiber = fiber.return
  const shownAt = fiber?.memoizedState.memoizedState.current
  // 틀의 첫 훅이 shownAt이다. 나오기 전에는 Infinity, 한 번 받은 뒤에는 null이다.
  if (shownAt === undefined || (shownAt !== null && typeof shownAt !== 'number')) throw new Error('DialogFrame의 shownAt을 찾지 못했다')
  return shownAt !== Infinity
}

/**
 * 창을 한 번 열어 실행 버튼의 자리를 재고 닫은 뒤, 여는 버튼이 그 자리에 오게 화면을 내린다.
 * 두 버튼이 겹친 곳의 가운데를 준다. 겹치지 않으면 null이다.
 */
export async function findOverlap(page: Page, opener: Locator, run: Locator): Promise<Point | null> {
  await opener.click()
  const target = (await run.boundingBox())!
  await page.keyboard.press('Escape')
  await run.waitFor({ state: 'detached' })
  const own = await opener.evaluate((button, middle) => {
    for (let box = button.parentElement; box; box = box.parentElement) {
      const { top, height } = button.getBoundingClientRect()
      box.scrollTop += top + height / 2 - middle
    }
    const { x, y, width, height } = button.getBoundingClientRect()
    return { x, y, width, height }
  }, target.y + target.height / 2)
  const [left, right] = [Math.max(own.x, target.x), Math.min(own.x + own.width, target.x + target.width)]
  const [top, bottom] = [Math.max(own.y, target.y), Math.min(own.y + own.height, target.y + target.height)]
  return right - left > 2 && bottom - top > 2 ? { x: (left + right) / 2, y: (top + bottom) / 2 } : null
}

/** 첫 누름을 처리한 바로 뒤에 화면을 멈춘다. */
export const freezeAfterClick = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    addEventListener(
      'click',
      () => {
        const until = performance.now() + ms
        while (performance.now() < until);
      },
      { once: true },
    )
  }, ms)

/** 같은 자리를 gap만큼 사이를 두고 두 번 누른다. 멈춘 화면은 답하지 않으므로 기다리지 않고 누른다. */
export async function pressTwice(page: Page, { x, y }: Point, gap: number) {
  const first = page.mouse.click(x, y)
  await new Promise((resolve) => setTimeout(resolve, gap))
  await Promise.all([first, page.mouse.click(x, y)])
}
