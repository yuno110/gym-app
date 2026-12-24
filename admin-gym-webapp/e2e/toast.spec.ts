import type { Locator, Page } from '@playwright/test'
import { disconnect } from './fake/auth'
import { makeButton, makeType, nameField, serveClassTypes, TYPES_PATH } from './fake/class-types'
import { DONE, holdClock, passUntil, UNKNOWN } from './fake/commands'
import { menus } from './fake/frame'
import { openAsHead } from './fake/session'
import { expect, test } from './fake/test'
import { ASK, askIssue, askType, dialog, run, TRY } from './fake/try'

// 결과 알림의 자리(U111). 휴대폰에서 아래 고정 버튼 줄이 있으면 그 줄 바로 위에 뜬다.

const LATE = '앞서 보낸 것이 처리됐어요'
const MADE = '수업 종류를 만들었어요'
/** 마지막은 화면 키보드가 올라와 낮은 때다. */
const PHONES = [[360, 760], [599, 900], [360, 400]] as const

/** 재는 동안 알림이 사라지지 않게 4초를 늘린다. 화면을 연 뒤, 시계를 바꿨으면 되돌린 뒤에 부른다. */
const keepToast = (page: Page) =>
  page.evaluate(() => {
    const wait = window.setTimeout.bind(window)
    window.setTimeout = ((run: () => void, ms?: number) => wait(run, ms === 4_000 ? 60_000 : ms)) as typeof setTimeout
  })

/** 떠 있는 알림. 자리는 늘 있으므로 글이 든 상자를 본다. 읽는 중의 안내도 status라 글로 가른다. */
const shown = (page: Page) => page.getByRole('status').locator('p').filter({ hasText: new RegExp(`${MADE}|${LATE}`) })
const tabBar = (page: Page) => menus(page).tabBar
const formBar = (page: Page) => page.locator('[data-form-bar]')

/** 두 상자를 같은 때에 잰다. 하나씩 재면 그 사이에 화면이 움직일 수 있다. */
const gapAbove = async (page: Page, bar: Locator) => {
  const [toast, below] = [await shown(page).elementHandle(), await bar.elementHandle()]
  return page.evaluate(([toast, bar]) => {
    const box = toast!.getBoundingClientRect()
    return { gap: Math.round(bar!.getBoundingClientRect().top - box.bottom), inside: box.top >= 0 }
  }, [toast, below] as const)
}

/** 알림이 줄 바로 위에 있고 화면 안에 있다. 그래서 줄의 버튼과 까닭을 가리지 않는다. */
const expectRightAbove = (page: Page, bar: Locator) => expect.poll(() => gapAbove(page, bar)).toEqual({ gap: 16, inside: true })

/** 화면 아래에서 알림까지 */
const fromBottom = async (page: Page) => {
  const { y, height } = (await shown(page).boundingBox())!
  return Math.round(page.viewportSize()!.height - y - height)
}

test.describe('업무 화면', () => {
  test.use({ workScreens: true })

  for (const [width, height] of PHONES) {
    test(`${width}x${height}: 실행 줄 바로 위에 뜨고, 그 아래를 누를 수 있다`, async ({ page, server }) => {
      serveClassTypes(server)
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: TYPES_PATH })
      await keepToast(page)
      await makeType(page, '발레')
      await expect(shown(page)).toHaveText(MADE)
      await expectRightAbove(page, formBar(page))
      await expect(makeButton(page)).toBeInViewport({ ratio: 1 })
      // 알림의 가운데를 누르면 알림이 아니라 그 아래 화면이 받는다.
      const { x, y, width: wide, height: tall } = (await shown(page).boundingBox())!
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=status]') ?? null, [x + wide / 2, y + tall / 2] as const)
      expect(hit).toBeNull()
    })
  }

  test('막힌 까닭으로 줄이 높아지고 낮아져도, 줄이 없는 화면으로 옮겨도 따라간다', async ({ page, server }) => {
    const fake = serveClassTypes(server)
    fake.answers.make = disconnect
    server.always('commandResult', UNKNOWN)
    await page.setViewportSize({ width: 360, height: 760 })
    await openAsHead(page, server, { path: TYPES_PATH })
    await keepToast(page)
    await makeType(page, '발레')
    await run(page, '돌아가기').click()
    fake.answers.make = fake.usual.make
    await makeType(page, '발레핏')
    await expect(shown(page)).toHaveText(MADE)
    await expectRightAbove(page, formBar(page))
    const low = await fromBottom(page)
    await nameField(page).fill('발레')
    await expect(formBar(page)).toHaveAttribute('data-form-bar', 'blocked')
    await expectRightAbove(page, formBar(page))
    expect(await fromBottom(page)).toBeGreaterThan(low)
    await nameField(page).fill('')
    await expect.poll(() => fromBottom(page)).toBe(low)
    // 하단 탭만 있는 화면에서는 전과 같은 자리다.
    await tabBar(page).getByRole('link', { name: '회원', exact: true }).click()
    await expect(formBar(page)).toHaveCount(0)
    await expect.poll(() => fromBottom(page)).toBe(96)
    await expect(shown(page)).toHaveText(MADE)
  })

  for (const [width, bottom] of [[600, 32], [768, 32], [1440, 32]] as const) {
    test(`${width}px: 자리가 전과 같다`, async ({ page, server }) => {
      serveClassTypes(server)
      await page.setViewportSize({ width, height: 900 })
      await openAsHead(page, server, { path: TYPES_PATH })
      await keepToast(page)
      await makeType(page, '발레')
      await expect(shown(page)).toHaveText(MADE)
      expect(await fromBottom(page)).toBe(bottom)
    })
  }
})

for (const [width, height] of PHONES) {
  test.describe(`${width}x${height}: 앞의 만들기가 끝난 것을 창이 열린 채 알아도 창의 버튼을 가리지 않는다`, () => {
    /** 만들기의 결과를 모르는 채 창을 닫는다. */
    test.beforeEach(async ({ page, server }) => {
      server.always('class-types', disconnect)
      server.always('commandResult', disconnect)
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: TRY })
      await askType(page, '요가')
      await holdClock(page)
      await run(page, '만들기').click()
      await passUntil(page, () => server.bodies('commandResult'), 6)
      await expect(page.getByRole('alert')).toBeVisible()
      await page.clock.resume()
      await run(page, '돌아가기').click()
      await keepToast(page)
      server.always('commandResult', DONE)
    })
    const learn = (page: Page) => page.evaluate(() => dispatchEvent(new Event('online')))

    test('화면 전체를 쓰는 창', async ({ page }) => {
      await askIssue(page)
      await learn(page)
      await expect(shown(page)).toContainText(LATE)
      await expectRightAbove(page, dialog(page, ASK).locator('[data-bottom-bar]'))
    })

    test('가운데 작은 창', async ({ page }) => {
      await askType(page, '새벽 요가')
      await learn(page)
      await expect(shown(page)).toContainText(LATE)
      const footer = dialog(page, '이 이름으로 수업 종류를 만들까요?').locator('[data-bottom-bar]')
      // 낮은 화면에서는 창의 버튼 줄 바로 위이고, 자리가 있으면 창 아래의 제자리다.
      if (height === 400) await expectRightAbove(page, footer)
      else {
        expect(await fromBottom(page)).toBe(96)
        const bar = (await footer.boundingBox())!
        expect((await shown(page).boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height)
      }
    })
  })
}
