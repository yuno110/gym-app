import type { Locator, Page } from '@playwright/test'
import type { AnnouncementResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { disconnect, reject, succeed, type FakeAuth } from './fake/auth'
import { ATTENDED, CLASS_SAVED, PASS_MADE, TYPE_MADE } from './fake/commands'
import { button } from './fake/login'
import { drawn } from './fake/press'
import { openAsHead } from './fake/session'
import { expect, test } from './fake/test'
import { askIssue, askType, run, TRY, tryTitle } from './fake/try'

// 답이 온 뒤에도 거듭 누르는 사람(작업 3-1). 화면이 넘어가거나 창이 닫히는 사이에도 변경은 한 번만 나가야 한다.
// 무엇을 보내려는지로 가르므로 내용이 다르면 바로 나가야 한다. 가짜 서버가 받은 변경 요청의 수로 본다. 화면은 개발 서버에만 있는 시험용 화면이다.

const members = (page: Page) => page.getByRole('heading', { name: '회원 목록' })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })

async function openTry(page: Page, server: FakeAuth) {
  await openAsHead(page, server, { path: TRY })
  await expect(tryTitle(page)).toBeVisible()
  server.forget()
}

/** CPU를 몇 배 느리게 한다. 완료를 받고 화면이 넘어가기까지의 틈이 길어진다. */
async function slowDown(page: Page, rate: number) {
  const client = await page.context().newCDPSession(page)
  await client.send('Emulation.setCPUThrottlingRate', { rate })
}

/** 거듭 누르는 방법. 시작하면 돌려주는 함수를 부를 때까지 같은 자리를 누른다. */
const WAYS = {
  '마우스로 0.1초마다': async (page: Page, target: Locator) => {
    await target.scrollIntoViewIfNeeded()
    const box = (await target.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    return repeat(100, () => page.mouse.down().then(() => page.mouse.up()))
  },
  'Enter를 누르고 있기': async (page: Page, target: Locator) => {
    await target.focus()
    // 떼지 않고 다시 누르면 브라우저는 누르고 있는 것(event.repeat)으로 본다.
    const stop = repeat(33, () => page.keyboard.down('Enter'))
    return async () => {
      await stop()
      await page.keyboard.up('Enter')
    }
  },
  'Enter를 0.15초마다': async (page: Page, target: Locator) => {
    await target.focus()
    return repeat(150, () => page.keyboard.press('Enter'))
  },
  '스페이스를 0.15초마다': async (page: Page, target: Locator) => {
    await target.focus()
    return repeat(150, () => page.keyboard.press('Space'))
  },
}

function repeat(every: number, press: () => Promise<void>) {
  let going = true
  const done = (async () => {
    while (going) {
      await press()
      await new Promise((resolve) => setTimeout(resolve, every))
    }
  })()
  return () => {
    going = false
    return done
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** target을 거듭 누르며 답을 answerAfter(보통 0.4초) 뒤에 주고, 답이 온 뒤에도 0.8초 더 누른다. 고치기 전에는 그 안에 두세 번이 나갔다. */
async function pressThrough(
  page: Page,
  server: FakeAuth,
  name: string,
  way: keyof typeof WAYS,
  target: Locator,
  answerAfter = 400,
) {
  const held = server.hold(name)
  const stop = await WAYS[way](page, target)
  await held.arrived
  await wait(answerAfter)
  held.release()
  await wait(800)
  await stop()
}

for (const [way, rates] of [
  ['마우스로 0.1초마다', [1, 6]],
  ['Enter를 누르고 있기', [1, 6]],
  ['Enter를 0.15초마다', [4]],
] as const) {
  for (const rate of rates) {
    const speed = rate === 1 ? '보통 속도' : `CPU ${rate}배 느리게`

    test(`확인창 있음, 옮기는 화면: ${way}, ${speed}`, async ({ page, server }) => {
      server.always('passes', PASS_MADE)
      await openTry(page, server)
      await askIssue(page)
      await slowDown(page, rate)
      await pressThrough(page, server, 'passes', way, run(page))
      await expect(members(page)).toBeVisible()
      expect(server.bodies('passes')).toHaveLength(1)
    })

    test(`확인창 없음, 옮기는 화면: ${way}, ${speed}`, async ({ page, server }) => {
      server.always('k8', CLASS_SAVED)
      await openTry(page, server)
      await page.getByLabel('옮길 강사').fill('박샘플')
      await slowDown(page, rate)
      await pressThrough(page, server, 'k8', way, button(page, '저장하고 옮기기'))
      await expect(members(page)).toBeVisible()
      expect(server.bodies('k8')).toHaveLength(1)
    })

    test(`확인창 있음, 머무는 화면: ${way}, ${speed}. 이어서 하나 더 만든다`, async ({ page, server }) => {
      server.always('class-types', TYPE_MADE)
      await openTry(page, server)
      await askType(page, '기구 필라테스')
      await drawn(page.getByRole('dialog'))
      await slowDown(page, rate)
      await pressThrough(page, server, 'class-types', way, run(page, '만들기'))
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(server.bodies('class-types')).toHaveLength(1)
      await askType(page, '요가')
      await run(page, '만들기').click()
      await expect.poll(() => server.bodies('class-types')).toMatchObject([{ name: '기구 필라테스' }, { name: '요가' }])
      await expect(toast(page, '수업 종류를 만들었어요')).toBeVisible()
    })

    test(`확인창 없음, 머무는 화면: ${way}, ${speed}. 이어서 고쳐 저장한다`, async ({ page, server }) => {
      server.always('k9', CLASS_SAVED)
      await openTry(page, server)
      const coach = page.getByLabel('강사 이름')
      await coach.fill('박샘플')
      await slowDown(page, rate)
      await pressThrough(page, server, 'k9', way, button(page, '저장'))
      await expect(toast(page, '수업을 수정했어요')).toBeVisible()
      expect(server.bodies('k9')).toHaveLength(1)
      // 고치고 바로 누른 것은 새 동작이다.
      await coach.fill('최샘플')
      await button(page, '저장').click()
      await expect
        .poll(() => server.bodies('k9'))
        .toMatchObject([{ instructorName: '박샘플' }, { instructorName: '최샘플' }])
    })
  }
}

/** 저장이 끝나도 화면이 넘어가지 않게 붙든다. */
async function stopMoving(page: Page) {
  const routes = await page.evaluateHandle(
    (path) => import(path) as Promise<typeof import('../src/app/routes')>,
    '/src/app/routes.tsx',
  )
  await routes.evaluate(({ router }) => void (router.navigate = async () => {}))
}

for (const [name, request, done, open, press, after] of [
  ['확인창 있음', 'passes', '수강권을 등록했어요', askIssue, '등록', '등록하는 중'],
  [
    '확인창 없음',
    'k8',
    '수업을 수정했어요',
    (page: Page) => page.getByLabel('옮길 강사').fill('박샘플'),
    '저장하고 옮기기',
    '저장하고 옮기기',
  ],
] as const) {
  test(`화면이 늦게 넘어감, ${name}: 손을 멈췄다 다시 눌러도 나가지 않고 버튼은 처리 중으로 남는다`, async ({ page, server }) => {
    server.always('passes', PASS_MADE)
    server.always('k8', CLASS_SAVED)
    await openTry(page, server)
    await stopMoving(page)
    await open(page)
    await button(page, press).click()
    await expect(toast(page, done)).toBeVisible()
    const running = button(page, after)
    for (let count = 0; count < 2; count += 1) {
      // 이어 누른 것으로 보는 1초를 넘긴다.
      await wait(1_100)
      await running.click({ force: true })
      await expect(running).toHaveAttribute('aria-busy', 'true')
    }
    expect(server.calls()).toEqual([request])
  })
}

for (const [way, name, press, answer] of [
  ['스페이스를 0.15초마다', 'k9', '저장', CLASS_SAVED],
  ['마우스로 0.1초마다', 'n1', '공지 저장', reject(400, 'INVALID_INPUT')],
  ['Enter를 누르고 있기', 'k9', '저장', reject(400, 'INVALID_INPUT')],
  ['마우스로 0.1초마다', 'n1', '공지 저장', disconnect],
  ['Enter를 누르고 있기', 'n1', '공지 저장', disconnect],
] as const) {
  const ending = answer === CLASS_SAVED ? '완료' : answer === disconnect ? '막지 않는 결과 모름' : '거절'
  test(`${ending} 뒤 거듭 누르기: ${way}. 손을 1초 멈췄다 누르면 새로 나간다`, async ({ page, server }) => {
    server.always(name, answer)
    await openTry(page, server)
    await page.getByLabel('강사 이름').fill('박샘플')
    await pressThrough(page, server, name, way, button(page, press))
    expect(server.bodies(name)).toHaveLength(1)
    await wait(1_100)
    await button(page, press).click()
    await expect.poll(() => server.bodies(name)).toHaveLength(2)
  })
}

test('답이 1.5초 넘게 걸리는 동안 계속 누르고 답이 온 뒤에도 이어 눌러도 한 번만 나간다', async ({ page, server }) => {
  server.always('k9', CLASS_SAVED)
  await openTry(page, server)
  await page.getByLabel('강사 이름').fill('박샘플')
  await pressThrough(page, server, 'k9', '마우스로 0.1초마다', button(page, '저장'), 1_800)
  await expect(toast(page, '수업을 수정했어요')).toBeVisible()
  expect(server.bodies('k9')).toHaveLength(1)
})

test('끝난 뒤 1.5초 지나 버튼을 푸는 화면에서 계속 눌러도 한 번만 나간다', async ({ page, server }) => {
  server.always('n2', succeed<AnnouncementResultSuccess>({ announcementId: 'n2' }))
  await openTry(page, server)
  const save = button(page, '늦게 푸는 저장')
  const held = server.hold('n2')
  const stop = await WAYS['마우스로 0.1초마다'](page, save)
  await held.arrived
  held.release()
  await expect(save).not.toHaveAttribute('aria-busy')
  await wait(800)
  await stop()
  expect(server.bodies('n2')).toHaveLength(1)
})

test('한 번 누르고 오래 기다리다 답이 온 직후 다시 눌러도 한 번이고, 고친 것은 바로 나간다', async ({ page, server }) => {
  server.always('k9', CLASS_SAVED)
  await openTry(page, server)
  const coach = page.getByLabel('강사 이름')
  await coach.fill('박샘플')
  const held = server.hold('k9')
  await button(page, '저장').click()
  await held.arrived
  await wait(1_500)
  // 버튼이 풀리자마자 화면 안에서 누른다.
  const pressed = await button(page, '저장하는 중').evaluateHandle((save: HTMLElement) => {
    const pressed = { count: 0 }
    new MutationObserver(() => {
      if (pressed.count > 0 || save.hasAttribute('aria-busy')) return
      pressed.count += 1
      save.click()
    }).observe(save, { attributes: true })
    return pressed
  })
  held.release()
  await expect(toast(page, '수업을 수정했어요')).toBeVisible()
  await expect.poll(() => pressed.evaluate(({ count }) => count)).toBe(1)
  await coach.fill('최샘플')
  await button(page, '저장').click()
  await expect
    .poll(() => server.bodies('k9'))
    .toMatchObject([{ instructorName: '박샘플' }, { instructorName: '최샘플' }])
})

test('일시 장애 뒤 "다시 시도"는 이어 눌러도 같은 R로 나간다', async ({ page, server }) => {
  const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
  server.always('passes', PASS_MADE)
  server.next('passes', unavailable, unavailable, unavailable)
  await openTry(page, server)
  await askIssue(page)
  const stop = await WAYS['Enter를 0.15초마다'](page, run(page))
  await expect(members(page)).toBeVisible({ timeout: 8_000 })
  await stop()
  const sent = server.bodies('passes').map((body) => (body as { requestId: string }).requestId)
  expect(sent).toHaveLength(4)
  expect(new Set(sent).size).toBe(1)
})

test('출석: 다른 줄, 다른 값, 되돌리기는 이어 눌러도 모두 나간다', async ({ page, server }) => {
  server.always('attendance', ATTENDED)
  await openTry(page, server)
  const sent = () => server.bodies('attendance').map((body) => (body as { attendance: string }).attendance)
  const rows = ['b1', 'b2', 'b3', 'b4']
  for (const row of rows) await button(page, `${row} 출석`).click()
  await expect.poll(sent).toEqual(Array(4).fill('present'))

  // 화면 읽기 프로그램처럼 자리도 키도 없이 누른다.
  for (const row of rows) await button(page, `${row} 결석`).evaluate((element: HTMLElement) => element.click())
  await expect.poll(sent).toHaveLength(8)

  server.forget()
  for (const [name, count] of [['b1 출석', 1], ['b1 결석', 2], ['b1 출석', 3]] as const) {
    await button(page, name).click()
    await expect.poll(sent).toHaveLength(count)
    await expect(button(page, name)).not.toHaveAttribute('aria-busy')
  }
  expect(sent()).toEqual(['present', 'absent', 'present'])
})

test('출석: 다른 줄의 답이 막 왔어도 3초 전에 거절된 줄은 다시 누르면 나간다', async ({ page, server }) => {
  server.always('attendance', ATTENDED)
  await openTry(page, server)
  const sent = () => server.bodies('attendance')
  const slow = server.hold('attendance')
  await button(page, 'b2 출석').click()
  await slow.arrived
  server.next('attendance', reject(400, 'INVALID_INPUT'))
  await button(page, 'b1 출석').click()
  await expect.poll(sent).toHaveLength(2)
  await expect(button(page, 'b1 출석')).not.toHaveAttribute('aria-busy')
  await wait(3_000)
  slow.release()
  await expect(button(page, 'b2 출석')).not.toHaveAttribute('aria-busy')
  await wait(300)
  await button(page, 'b1 출석').click()
  await expect.poll(sent).toHaveLength(3)
})

test('스페이스를 길게 눌렀다 떼는 사람도 고칠 때마다 저장된다', async ({ page, server }) => {
  server.always('k9', CLASS_SAVED)
  await openTry(page, server)
  const names = ['하나', '둘', '셋']
  for (const [index, name] of names.entries()) {
    await page.getByLabel('강사 이름').fill(name)
    await page.keyboard.press('Tab')
    await expect(button(page, '저장')).toBeFocused()
    for (let count = 0; count < 8; count += 1) await page.keyboard.down('Space')
    await page.keyboard.up('Space')
    await expect.poll(() => server.bodies('k9')).toHaveLength(index + 1)
    await expect(button(page, '저장')).toBeVisible()
  }
  expect(server.bodies('k9')).toMatchObject(names.map((instructorName) => ({ instructorName })))
})
