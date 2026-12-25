import type { Page } from '@playwright/test'
import type { CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import {
  accountParts,
  accountRows,
  ACCOUNTS_PATH,
  accountTitle,
  askHead,
  HEAD_NEW,
  headId,
  headPath,
  listTitle,
  makeHead,
  resetHead,
  serveAccounts,
} from './fake/accounts'
import { disconnect, reject, succeed } from './fake/auth'
import { held } from './fake/classes'
import { leaveTo, move, watchFor } from './fake/frame'
import { inHeap } from './fake/heap'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { comeBack } from './fake/restored'
import { everythingKept, hidePage, leaving, unseen } from './fake/secret'
import { openAsAppAdmin } from './fake/session'
import { ack, closeSecret, passwordOf, secret } from './fake/staff'
import { ALL_WIDTHS, expect, look, SIZES, test } from './fake/test'

// 최고 관리자의 생성과 초기화가 받은 임시 비밀번호가 창 밖 어디에도 남지 않는지(U41, U83, U96). 창 자체는 temporary-password.spec.ts에서 본다.

const PASSWORD = passwordOf(1)
const ISSUED_UNSEEN =
  '임시 비밀번호를 보여 드리지 못했어요“example-head-c6” 계정은 만들었어요. 임시 비밀번호는 다시 볼 수 없으니, 방금 만든 계정이 맞는지 확인한 뒤 비밀번호를 초기화해서 전달해 주세요.확인했어요'
const RESET_UNSEEN =
  '임시 비밀번호를 보여 드리지 못했어요“example-head-c3” 비밀번호는 초기화했어요. 임시 비밀번호는 다시 볼 수 없으니, 한 번 더 초기화해서 전달해 주세요.확인했어요'
const centersTitle = (page: Page) => page.getByRole('heading', { name: '센터 목록' })

/** 생성과 초기화가 같은 것을 지키는지 함께 본다. */
const DEEDS = {
  생성: {
    from: HEAD_NEW,
    at: headPath('c6'),
    loginId: headId('c6'),
    text: ISSUED_UNSEEN,
    send: (page: Page) => makeHead(page),
    route: 'head',
  },
  초기화: {
    from: headPath('c3'),
    at: headPath('c3'),
    loginId: headId('c3'),
    text: RESET_UNSEEN,
    send: (page: Page) => resetHead(page),
    route: 'reset',
  },
} as const

for (const [deed, { from, at, loginId, text, send, route }] of Object.entries(DEEDS)) {
  test.describe(deed, () => {
    test('임시 비밀번호는 창에만 있고, 닫으면 화면과 저장소, 캐시, 알림 어디에도 없다', async ({ page, server }) => {
      serveAccounts(server)
      await openAsAppAdmin(page, server)
      await expect(centersTitle(page)).toBeVisible()
      await move(page, from)
      await send(page)
      await drawn(secret(page))
      // 결과 알림이 사라지기 전에 한 번에 본다.
      expect(await everythingKept(page)).not.toContain(PASSWORD)
      expect(await page.getByText(PASSWORD).count()).toBe(1)
      await expect(page).toHaveURL(at)
      await expect(secret(page)).toContainText(`아이디${loginId}임시 비밀번호${PASSWORD}`)
      // 체크하기 전에는 닫히지 않는다.
      await page.keyboard.press('Escape')
      await expect(secret(page)).toBeVisible()
      await closeSecret(page)
      await expect(accountTitle(page, loginId)).toBeFocused()
      expect(await everythingKept(page)).not.toContain(PASSWORD)
      expect(await page.content()).not.toContain(PASSWORD)
      await expect(unseen(page)).toHaveCount(0)
      await page.goBack()
      await expect(centersTitle(page)).toBeVisible()
      await page.goForward()
      await expect(accountTitle(page, loginId)).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page.getByText(PASSWORD)).toHaveCount(0)
    })

    test('창을 닫으면 앞서 그린 화면이 붙들고 있는 메모리에도 비밀번호가 남지 않는다', async ({ page, server }) => {
      test.setTimeout(60_000)
      serveAccounts(server)
      await openAsAppAdmin(page, server, { path: from })
      await send(page)
      await expect(secret(page)).toContainText(PASSWORD)
      // 창이 열려 있을 때는 찾아야, 닫은 뒤 없다는 것을 믿을 수 있다.
      expect(await inHeap(page, PASSWORD)).toBe(true)
      await closeSecret(page)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(await inHeap(page, PASSWORD)).toBe(false)
    })

    test('창이 열린 채 뒤로 가면 먼저 묻고, 나가면 메모리에도 남지 않는다', async ({ page, server }) => {
      test.setTimeout(60_000)
      serveAccounts(server)
      await openAsAppAdmin(page, server)
      await expect(centersTitle(page)).toBeVisible()
      await move(page, from)
      await send(page)
      await drawn(secret(page))
      await page.goBack()
      await drawn(leaving(page))
      await button(page, '계속 보기').click()
      await expect(page).toHaveURL(at)
      await expect(secret(page)).toContainText(PASSWORD)
      await page.goBack()
      await leaveTo(page, centersTitle(page))
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(await everythingKept(page)).not.toContain(PASSWORD)
      expect(await inHeap(page, PASSWORD)).toBe(false)
      // 묻고 나갔으므로 보여 주지 못한 것이 아니다.
      await move(page, ACCOUNTS_PATH)
      await expect(accountRows(page).first()).toBeVisible()
      await expect(unseen(page)).toHaveCount(0)
    })

    test('다른 사이트로 가며 화면이 숨으면 그 자리에서 비우고, 되살아난 화면에서 알린다', async ({ page, server }) => {
      test.setTimeout(60_000)
      serveAccounts(server)
      await openAsAppAdmin(page, server, { path: from })
      await send(page)
      await expect(secret(page)).toContainText(PASSWORD)
      expect(await hidePage(page)).not.toContain(PASSWORD)
      await comeBack(page)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(unseen(page)).toHaveText(text)
      await expect(accountTitle(page, loginId)).toBeFocused()
      expect(await everythingKept(page)).not.toContain(PASSWORD)
      expect(await inHeap(page, PASSWORD)).toBe(false)
    })

    test('끝나기 전에 떠나면 비밀번호는 버리고, 계정 화면에서만 초기화하라고 알린다', async ({ page, server }) => {
      serveAccounts(server)
      await openAsAppAdmin(page, server, { path: from })
      const shown = await watchFor(page, PASSWORD)
      const held = server.hold(route)
      await send(page)
      await held.arrived
      await move(page, '/platform/centers')
      await handStops(page)
      await leaveTo(page, centersTitle(page), '처리 중인 일이 있어요')
      held.release()
      await expect.poll(() => everythingKept(page)).toContain(`"loginId":"${loginId}"`)
      expect(await everythingKept(page)).not.toContain(PASSWORD)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      // 들어간 센터의 코치 화면에는 나오지 않는다.
      await expect(unseen(page)).toHaveCount(0)
      await move(page, ACCOUNTS_PATH)
      await expect(unseen(page)).toHaveText(text)
      await look(page, ALL_WIDTHS)
      await page.setViewportSize({ width: 1440, height: 900 })
      await unseen(page).getByRole('button', { name: '확인했어요' }).click()
      await expect(unseen(page)).toHaveCount(0)
      await expect(listTitle(page)).toBeFocused()
      expect(await shown()).toBe(0)
    })

    test('창이 열린 채 로그인이 끝나면 창과 비밀번호가 함께 사라진다', async ({ page, server }) => {
      const fake = serveAccounts(server)
      await openAsAppAdmin(page, server, { path: from })
      const key = deed === '생성' ? 'create' : 'reset'
      // 끝난 뒤 목록을 다시 읽는 답이 로그인 만료다.
      fake.answers[key] = async (it) => {
        await fake.usual[key](it)
        server.always('accounts', async (route) => {
          await expect(secret(page)).toBeVisible()
          server.endSession()
          await reject(401, 'SESSION_INVALID')(route)
        })
      }
      await send(page)
      await expect(page).toHaveURL('/login')
      await expect(secret(page)).toHaveCount(0)
      expect(await page.content()).not.toContain(PASSWORD)
      expect(await everythingKept(page)).not.toContain(PASSWORD)
    })

    test('창 뒤의 목록이 권한으로 거절돼 화면이 내려가면, 다시 연 계정 화면에서 알린다', async ({ page, server }) => {
      const fake = serveAccounts(server)
      await openAsAppAdmin(page, server, { path: from })
      const key = deed === '생성' ? 'create' : 'reset'
      let refuses = false
      fake.answers[key] = async (it) => {
        await fake.usual[key](it)
        refuses = true
      }
      const denied = held(reject(403, 'ACCESS_DENIED'))
      server.always('accounts', async (route) => {
        if (!refuses) return succeed(fake.accounts)(route)
        refuses = false
        await denied.answer(route)
      })
      await send(page)
      // 거절되면 창이 바로 사라진다. 창을 본 뒤에 거절해야 놓치지 않는다.
      await expect(secret(page)).toContainText(PASSWORD)
      denied.release()
      await expect(secret(page)).toHaveCount(0)
      // 확인이 끝나 첫 화면이 나온 뒤에 옮긴다.
      await expect(centersTitle(page)).toBeVisible()
      await move(page, ACCOUNTS_PATH)
      await expect(unseen(page)).toHaveText(text)
      expect(await everythingKept(page)).not.toContain(PASSWORD)
    })

    for (const [width, height] of SIZES.slice(0, 2)) {
      test(`${width}x${height}: 실행을 같은 자리에서 이어 눌러도 옮겨 적었다고 체크되거나 닫히지 않는다`, async ({ page, server }) => {
        const fake = serveAccounts(server)
        await page.setViewportSize({ width, height })
        await openAsAppAdmin(page, server, { path: from })
        const { reset, resetting } = accountParts(page)
        let dialog = resetting
        if (deed === '생성') dialog = await askHead(page, 'c6', loginId)
        else {
          await reset.click()
          await drawn(dialog)
          await dialog.getByLabel('사유').fill('비밀번호를 잊었어요')
        }
        const run = dialog.getByRole('button', { name: deed, exact: true })
        await run.scrollIntoViewIfNeeded()
        const box = (await run.boundingBox())!
        for (let press = 0; press < 12; press += 1) {
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
          await page.waitForTimeout(80)
        }
        await expect(secret(page)).toBeVisible()
        await expect(ack(page)).not.toBeChecked()
        expect(deed === '생성' ? fake.issues() : fake.resets()).toHaveLength(1)
        await handStops(page)
        await closeSecret(page)
      })
    }
  })
}

test('AW-76 reset-copy-fail: 복사하지 못하면 직접 옮겨 적게 하고, 창과 비밀번호는 그대로다', async ({ page, server }) => {
  serveAccounts(server)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('막힘')) } })
    Document.prototype.execCommand = () => false
  })
  await openAsAppAdmin(page, server, { path: headPath('c3') })
  await resetHead(page)
  await secret(page).getByRole('button', { name: '임시 비밀번호 복사' }).click()
  await expect(secret(page).getByText('복사하지 못했어요. 직접 옮겨 적어 주세요.')).toHaveAttribute('role', 'alert')
  await expect(secret(page)).toContainText(PASSWORD)
  await expect(ack(page)).not.toBeChecked()
  await look(page, [...ALL_WIDTHS, 1023])
  await closeSecret(page)
})

test.describe('진짜 코치 화면', () => {
  test.use({ workScreens: true })
  test('들어간 센터의 코치 화면에는 최고 관리자의 임시 비밀번호 안내가 나오지 않는다', async ({ page, server }) => {
    const fake = serveAccounts(server)
    fake.answers.reset = async (route) => {
      fake.renew('account-head-c3')
      await disconnect(route)
    }
    server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { accountId: 'account-head-c3' } }))
    server.always('coaches', succeed([]))
    await openAsAppAdmin(page, server, { path: headPath('c3') })
    await resetHead(page)
    await expect(unseen(page)).toHaveText(RESET_UNSEEN)
    await move(page, '/platform/centers')
    await page.getByRole('button', { name: /^가상 강변 필라테스,/ }).click()
    await expect(page).toHaveURL(/^http[^?]*\/centers\/c1\//)
    await move(page, '/centers/c1/coaches')
    await expect(page.getByRole('heading', { name: '코치 목록' })).toBeVisible()
    await expect(page.getByText('코치를 골라 주세요')).toBeVisible()
    await expect(unseen(page)).toHaveCount(0)
    // 계정 화면으로 돌아오면 읽을 때까지 남아 있다.
    await move(page, ACCOUNTS_PATH)
    await expect(unseen(page)).toHaveText(RESET_UNSEEN)
    await move(page, '/platform/centers')
    await expect(centersTitle(page)).toBeVisible()
  })
})
