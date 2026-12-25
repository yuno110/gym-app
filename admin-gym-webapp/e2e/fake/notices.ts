import type { Locator, Page, Route } from '@playwright/test'
import type {
  AnnouncementBody,
  AnnouncementDeleteBody,
  AnnouncementDetail,
  AnnouncementDetailSuccess,
  AnnouncementResultSuccess,
  AnnouncementsSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { drawn } from './press'

// 공지(AW-40~42). 시안(flow-10-notices.html)과 같은 자료다.

type Answer = Parameters<FakeAuth['always']>[1]

export const notice = (
  announcementId: string,
  title: string,
  publishedAt: string,
  body: string,
  isPinned = false,
): AnnouncementDetail => ({ announcementId, title, publishedAt, body, isPinned })

export const NOTICES: AnnouncementDetail[] = [
  notice(
    'n1',
    '센터 이용 안내',
    '2026-12-01T01:00:00.000000Z',
    '수업 시작 10분 전까지 와 주세요.\n\n- 탈의실과 물품 보관함은 입구 왼쪽에 있어요.\n- 미끄럼 방지 양말을 꼭 신어 주세요.',
    true,
  ),
  notice('n2', '설 연휴 휴무 안내', '2027-01-11T02:30:00.000000Z', '2027-02-06 (토)부터 2027-02-09 (화)까지 쉬어요.\n\n즐거운 명절 보내세요.'),
  notice('n3', '토요일 오전 매트 수업이 새로 열려요', '2027-01-08T06:10:00.000000Z', '토요일 오전 10시에 주말 매트 베이직 수업을 시작해요.'),
  notice(
    'n4',
    '새해를 맞아 물품 보관함을 정리해요. 두고 가신 물건이 있으면 1월 31일까지 찾아가 주세요',
    '2027-01-04T00:00:00.000000Z',
    '이름이 적혀 있지 않은 물건은 안내 데스크에 모아 두었어요.',
  ),
]

const PATH = '/centers/c1/notices'
export const LIST = PATH
export const WRITE = `${PATH}/new`

/**
 * 목록, 상세, 게시, 수정, 삭제에 답한다. 게시하면 목록에 더하고 고치거나 지우면 반영한다.
 * 목록과 게시, 상세와 수정은 주소가 같아 메서드로 가른다. 상세와 수정의 요청 이름은 공지의 ID, 삭제는 delete다.
 * 지운 공지의 상세는 409, 없는 공지의 상세는 403이다. 결과를 묻는 호출(X8)에는 답을 두지 않아, 부르면 시험이 실패한다.
 */
export function serveNotices(server: FakeAuth, start = NOTICES) {
  let now = start
  const list: Answer = (route) =>
    succeed<AnnouncementsSuccess>(
      now
        .toSorted((a, b) => Number(b.isPinned) - Number(a.isPinned))
        .map(({ announcementId, title, publishedAt, isPinned }) => ({ announcementId, title, publishedAt, isPinned })),
    )(route)
  const post = ({ title, body, isPinned }: AnnouncementBody) => {
    const id = `made-${now.length}`
    const made = notice(id, title, '2027-01-12T03:00:00.000000Z', body, isPinned)
    now = [made, ...now]
    server.always(id, one(id))
    return id
  }
  const make: Answer = (route) =>
    succeed<AnnouncementResultSuccess>({ announcementId: post(route.request().postDataJSON() as AnnouncementBody) })(route)
  const detail =
    (id: string): Answer =>
    (route) => {
      const found = now.find(({ announcementId }) => announcementId === id)
      return found ? succeed<AnnouncementDetailSuccess>(found)(route) : reject(409, 'ANNOUNCEMENT_DELETED')(route)
    }
  const change = (id: string, next: Partial<AnnouncementDetail>) =>
    void (now = now.map((it) => (it.announcementId === id ? { ...it, ...next } : it)))
  const remove = (id: string) => void (now = now.filter(({ announcementId }) => announcementId !== id))
  const has = (id: string) => now.some(({ announcementId }) => announcementId === id)
  /** 고치거나 지울 공지의 ID */
  const idOf = (route: Route) => /announcements\/([^/]+)/.exec(route.request().url())![1]!
  const put = (route: Route) => {
    const { title, body, isPinned } = route.request().postDataJSON() as AnnouncementBody
    change(idOf(route), { title, body, isPinned })
  }
  const ifThere =
    (answer: Answer): Answer =>
    (route) => (has(idOf(route)) ? answer : reject(409, 'STATE_CHANGED'))(route)
  const save = ifThere((route) => {
    put(route)
    return succeed<AnnouncementResultSuccess>({ announcementId: idOf(route) })(route)
  })
  const erase = ifThere((route) => {
    remove(idOf(route))
    return succeed<AnnouncementResultSuccess>({ announcementId: idOf(route) })(route)
  })
  /** 시험이 바꿔 끼운다. */
  const answers = {
    list,
    make,
    save,
    erase,
    /** 정하지 않으면 지금 내용을 준다. */
    detail: null as Answer | null,
  }
  const one =
    (id: string): Answer =>
    (route) => (route.request().method() === 'PUT' ? answers.save : (answers.detail ?? detail(id)))(route)
  server.always('announcements', (route) => (route.request().method() === 'POST' ? answers.make : answers.list)(route))
  for (const { announcementId } of start) server.always(announcementId, one(announcementId))
  server.always('delete', (route) => answers.erase(route))
  return {
    answers,
    list,
    make,
    /** 처리는 됐지만 응답이 오지 않는다. */
    makeAndCut: ((route) => {
      post(route.request().postDataJSON() as AnnouncementBody)
      return route.abort('connectionreset')
    }) as Answer,
    save,
    saveAndCut: ((route) => {
      put(route)
      return route.abort('connectionreset')
    }) as Answer,
    erase,
    eraseAndCut: ((route) => {
      remove(idOf(route))
      return route.abort('connectionreset')
    }) as Answer,
    /** 다른 사람이 지우거나 고쳤다. 다시 읽어야 보인다. */
    remove,
    change,
    saved: (id: string) => server.bodies(id).filter(Boolean) as AnnouncementBody[],
    erased: () => server.bodies('delete') as AnnouncementDeleteBody[],
    sent: () => server.bodies('announcements').filter(Boolean) as AnnouncementBody[],
    lists: () => server.bodies('announcements').filter((body) => !body).length,
  }
}

export const parts = (page: Page) => {
  const list = page.getByRole('region', { name: '공지 목록' })
  const detail = page.getByRole('region', { name: '공지 상세' })
  return {
    list,
    detail,
    title: page.getByRole('heading', { name: '공지 목록', level: 1 }),
    rows: list.getByRole('listitem'),
    row: (title: string) => list.getByRole('link', { name: title }),
    search: page.getByRole('searchbox', { name: '제목으로 찾기' }),
    reload: page.getByRole('button', { name: '공지 목록 다시 읽기' }),
    /** 목록 위의 안내 */
    lost: list.getByRole('alert').filter({ hasText: '올라갔는지 확인하지 못했어요' }),
    gone: list.getByRole('alert').filter({ hasText: '이미 삭제된 공지예요.' }),
    /** 폭마다 하나만 보인다. */
    write: list.getByRole('link', { name: '공지 작성' }).filter({ visible: true }),
    blockedWrite: list.getByRole('button', { name: '공지 작성' }).filter({ visible: true }),
    name: detail.getByRole('heading', { level: 2 }),
    edit: detail.getByRole('link', { name: '수정' }),
    remove: detail.getByRole('button', { name: /^(삭제|삭제하는 중)$/ }),
    /** 수정이나 삭제의 응답을 받지 못했다는 안내. where는 목록이나 상세 */
    lostSave: (where: Locator) => where.getByRole('alert').filter({ hasText: '저장됐는지 확인하지 못했어요' }),
    lostRemove: (where: Locator) => where.getByRole('alert').filter({ hasText: '삭제됐는지 확인하지 못했어요' }),
  }
}

export const form = (page: Page, name: '공지 작성' | '공지 수정' = '공지 작성') => {
  const it = page.getByRole('form', { name })
  return {
    form: it,
    heading: page.getByRole('heading', { name, level: 1 }),
    title: it.getByRole('textbox', { name: /^제목/ }),
    body: it.getByRole('textbox', { name: /^본문/ }),
    pin: (name: '고정' | '고정 안 함') => it.getByRole('radio', { name, exact: true }),
    preview: it.getByRole('region', { name: '미리 보기' }),
    submit: it.getByRole('button', { name: /^(게시|저장)(하는 중)?$/ }),
    cancelLink: it.getByRole('link', { name: '취소' }),
    /** 쓰던 내용을 다시 채웠다는 안내 */
    again: page.getByRole('status').filter({ hasText: /(쓰던|고치던) 내용을 다시 채웠어요/ }),
  }
}

export const FILLED = {
  title: '1월 넷째 주 수업 시간 안내',
  body: '1월 25일 (월)부터 저녁 수업이 10분 늦게 시작해요.\n\n- 저녁 리포머 밸런스: 19:10\n- 리커버리 요가: 21:10\n\n예약하신 수업의 시각을 확인해 주세요.',
}

export const ASK = '공지를 게시할까요?'
export const confirm = (page: Page) => page.getByRole('dialog', { name: ASK })
export const run = (page: Page, name = '게시') => confirm(page).getByRole('button', { name, exact: true })

export async function fillNotice(page: Page, { title, body } = FILLED) {
  await form(page).title.fill(title)
  await form(page).body.fill(body)
}

/** 채워서 확인창까지 연다. */
export async function askNotice(page: Page, filled = FILLED) {
  await fillNotice(page, filled)
  await form(page).submit.click()
  await drawn(confirm(page))
}
