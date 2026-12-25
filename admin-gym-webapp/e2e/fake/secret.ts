import type { Page } from '@playwright/test'

// 임시 비밀번호가 남는지 보는 시험이 함께 쓴다. 창 자체의 자리는 staff.ts의 secret, ack, closeSecret이다.

/** 임시 비밀번호를 찾을 수 있는 곳을 모두 글자로 모은다. 화면의 창은 뺀다. */
export const everythingKept = (page: Page) =>
  page.evaluate(async () => {
    const load = <T,>(path: string) => import(path) as Promise<T>
    const { queryClient } = await load<typeof import('../../src/lib/query')>('/src/lib/query.ts')
    const { useCommands } = await load<typeof import('../../src/command/command-store')>('/src/command/command-store.ts')
    const { useToast } = await load<typeof import('../../src/ui/show-toast')>('/src/ui/show-toast.ts')
    const { useUnseen } = await load<typeof import('../../src/ui/unseen-password')>('/src/ui/unseen-password.ts')
    const { useLeaving } = await load<typeof import('../../src/forms/leave-state')>('/src/forms/leave-state.ts')
    const { useSession } = await load<typeof import('../../src/session/session')>('/src/session/session.ts')
    return JSON.stringify([
      queryClient.getQueryCache().getAll().map(({ queryKey, state }) => [queryKey, state]),
      queryClient.getMutationCache().getAll().map(({ state }) => state),
      useCommands.getState(),
      useToast.getState(),
      useUnseen.getState(),
      useLeaving.getState(),
      useSession.getState(),
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      history.state,
      location.href,
      document.title,
      document.cookie,
      // 나타나면 읽히는 자리. 창이 읽는 것 말고 한 번 더 읽히면 안 된다.
      [...document.querySelectorAll('[aria-live], [role=status], [role=alert], [role=log]')].map((it) => it.textContent),
      [...document.querySelectorAll('input, textarea')].map((it) => (it as HTMLInputElement).value),
    ])
  })

/** 임시 비밀번호를 보이지 못했다는 안내 */
export const unseen = (page: Page) => page.getByRole('alert').filter({ hasText: '임시 비밀번호를 보여 드리지 못했어요' })
/** 체크하지 않고 나가려 할 때 묻는 창 */
export const leaving = (page: Page) => page.getByRole('dialog', { name: '임시 비밀번호가 사라져요' })

/** 다른 사이트로 가며 화면이 숨은 척하고, 숨는 일이 끝난 바로 그때의 화면을 준다. */
export const hidePage = (page: Page) =>
  page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    return document.documentElement.outerHTML
  })
