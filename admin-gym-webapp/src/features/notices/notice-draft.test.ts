import { expect, test } from 'vitest'
import { APP_ADMIN, HEAD } from '@/session/fake-server'
import { openSignedInTab, setupFakeServer } from '@/session/test-tab'

const server = setupFakeServer()
const FORM = { title: '쓰던 제목', body: '쓰던 본문', pin: 'on' }

/** 로그인한 탭과 그 탭의 맡아 두는 자리. 같은 모듈의 세션과 센터를 쓴다. */
async function openKept(account: typeof HEAD) {
  const tab = await openSignedInTab(server.current, account)
  const draft = await import('./notice-draft')
  return { tab, draft, keep: () => draft.noticeKeeper('c1', FORM, true)(), kept: () => draft.readNotice('c1')?.form }
}
const center = (centerId: string) => ({ centerId, name: '가상 센터', centerStatus: 'active' as const })

test('맡긴 글은 비울 때까지 몇 번 읽어도 남고, 다른 센터에는 나오지 않는다', async () => {
  const { draft, keep, kept } = await openKept(HEAD)
  expect(kept()).toBeUndefined()
  keep()
  expect(draft.readNotice('c2')).toBeUndefined()
  expect([kept(), kept()]).toEqual([FORM, FORM])
  draft.dropNotice(draft.readNotice('c1')!)
  expect(kept()).toBeUndefined()
})

test('뒤에 맡긴 글부터 나오고, 그것만 비우면 앞의 글이 나온다', async () => {
  const { draft, keep, kept } = await openKept(HEAD)
  keep()
  draft.noticeKeeper('c1', { ...FORM, title: '다음 공지' }, false)()
  const next = draft.readNotice('c1')!
  expect(next).toMatchObject({ form: { title: '다음 공지' }, lost: false })
  draft.dropNotice(next)
  // 두 번 비워도 다른 글은 그대로다.
  draft.dropNotice(next)
  expect(kept()).toEqual(FORM)
})

test('공지 관리 권한을 잃으면 비우고, 다시 얻어도 나오지 않는다', async () => {
  const { tab, keep, kept } = await openKept(HEAD)
  const view = tab.view()
  if (view.phase !== 'ready') throw new Error('로그인하지 않았다')
  const [own] = view.centers
  keep()
  // 권한을 다시 확인하는 동안에는 두었다가, 그대로면 이어 쓴다.
  tab.setView({ phase: 'checking', origin: 'reload', target: 'account' })
  tab.setView(view)
  expect(kept()).toEqual(FORM)
  tab.setView({ ...view, centers: [{ ...own!, role: 'coach', permissions: ['notice_read'] }] })
  tab.setView(view)
  expect(kept()).toBeUndefined()
})

test('로그아웃하거나 다시 로그인하면 비우고, 앞 세션에서 보낸 것은 맡기지 않는다', async () => {
  const { tab, draft, keep, kept } = await openKept(HEAD)
  keep()
  const late = draft.noticeKeeper('c1', FORM, true)
  tab.endSession('none')
  await tab.enterSession(server.current.signIn(HEAD))
  expect(kept()).toBeUndefined()
  late()
  expect(kept()).toBeUndefined()
})

test('센터를 바꾸면 비우고, 돌아와도 나오지 않는다. 늦게 온 앞 센터의 글이 새 센터의 글을 덮지 않는다', async () => {
  const { tab, draft, keep, kept } = await openKept(APP_ADMIN)
  tab.chooseCenter(center('c1'))
  keep()
  expect(kept()).toEqual(FORM)
  const late = draft.noticeKeeper('c1', FORM, true)
  tab.chooseCenter(center('c2'))
  draft.noticeKeeper('c2', { ...FORM, title: 'c2의 글' }, true)()
  late()
  expect(draft.readNotice('c2')?.form.title).toBe('c2의 글')
  tab.chooseCenter(center('c1'))
  expect(kept()).toBeUndefined()
})

test('게시, 수정, 삭제에서 맡긴 것은 서로 섞이지 않고, 같은 공지에 다시 맡기면 앞의 것을 대신한다', async () => {
  const { draft, keep, kept } = await openKept(HEAD)
  const update = (announcementId: string) => ({ task: 'update', announcementId }) as const
  const remove = { task: 'delete', announcementId: 'n1' } as const
  const titleOf = (of?: Parameters<typeof draft.readNotice>[1]) => draft.readNotice('c1', of)?.form.title
  keep()
  draft.noticeKeeper('c1', { ...FORM, title: '첫 수정' }, true, update('n1'))()
  draft.noticeKeeper('c1', { ...FORM, title: '다른 공지' }, true, update('n2'))()
  draft.noticeKeeper('c1', { ...FORM, title: '지울 공지' }, true, remove)()
  draft.noticeKeeper('c1', { ...FORM, title: '다음 수정' }, true, update('n1'))()
  expect(kept()).toEqual(FORM)
  expect([titleOf(update('n1')), titleOf(update('n2')), titleOf(update('n3')), titleOf(remove)]).toEqual([
    '다음 수정',
    '다른 공지',
    undefined,
    '지울 공지',
  ])
  draft.dropNotice(draft.readNotice('c1', update('n1'))!)
  expect(titleOf(update('n1'))).toBeUndefined()
  // 지워진 공지에 하던 것만 모두 버린다.
  draft.noticeKeeper('c1', FORM, true, update('n1'))()
  draft.dropNoticesOf('n1')
  expect([titleOf(update('n1')), titleOf(remove), titleOf(update('n2')), titleOf()]).toEqual([
    undefined,
    undefined,
    '다른 공지',
    '쓰던 제목',
  ])
})
