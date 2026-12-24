import { expect, test } from 'vitest'
import { APP_ADMIN, HEAD } from '@/session/fake-server'
import { openSignedInTab, setupFakeServer } from '@/session/test-tab'
import { EMPTY } from './pass-form'

const server = setupFakeServer()
const FORM = { ...EMPTY, name: '적던 이름' }

/** 로그인한 탭과 그 탭의 맡아 두는 자리. 같은 모듈의 세션과 센터를 쓴다. */
async function openKept(account: typeof HEAD) {
  const tab = await openSignedInTab(server.current, account)
  const draft = await import('./pass-draft')
  return { tab, draft, keep: () => draft.keepPassForm('c1', 'm1', FORM), kept: () => draft.readPassForm('c1', 'm1') }
}

test('맡긴 값은 같은 센터의 같은 회원에게만 채운다', async () => {
  const { draft, keep, kept } = await openKept(HEAD)
  keep()
  expect(draft.readPassForm('c1', 'm2')).toBeUndefined()
  expect(draft.readPassForm('c2', 'm1')).toBeUndefined()
  expect(kept()).toEqual(FORM)
  draft.dropPassForm()
  expect(kept()).toBeUndefined()
})

test('수강권 관리 권한을 잃으면 비우고, 다시 얻어도 나오지 않는다', async () => {
  const { tab, keep, kept } = await openKept(HEAD)
  const view = tab.view()
  if (view.phase !== 'ready') throw new Error('로그인하지 않았다')
  const [center] = view.centers
  keep()
  // 권한을 다시 확인하는 동안에는 두었다가, 그대로면 이어 쓴다.
  tab.setView({ phase: 'checking', origin: 'reload', target: 'account' })
  tab.setView(view)
  expect(kept()).toEqual(FORM)
  tab.setView({ ...view, centers: [{ ...center!, role: 'coach', permissions: ['member_read', 'pass_read'] }] })
  tab.setView(view)
  expect(kept()).toBeUndefined()
})

test('로그아웃하거나 다시 로그인하면 비운다', async () => {
  const { tab, keep, kept } = await openKept(HEAD)
  keep()
  tab.endSession('none')
  await tab.enterSession(server.current.signIn(HEAD))
  expect(kept()).toBeUndefined()
})

test('센터를 바꾸면 비우고, 그 센터로 돌아와도 나오지 않는다', async () => {
  const { tab, keep, kept } = await openKept(APP_ADMIN)
  const center = (centerId: string) => ({ centerId, name: '가상 센터', centerStatus: 'active' as const })
  tab.chooseCenter(center('c1'))
  keep()
  expect(kept()).toEqual(FORM)
  tab.chooseCenter(center('c2'))
  tab.chooseCenter(center('c1'))
  expect(kept()).toBeUndefined()
})
