import type { Page } from '@playwright/test'
import type {
  Applications,
  ApplicationsSuccess,
  ApprovedSuccess,
  Center,
  CenterMemberResultSuccess,
  CommandResultSuccess,
  JoinResultSuccess,
  LinkCandidates,
  LinkCandidatesSuccess,
  PendingCountSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { useMembers } from './members'

// 시안(flow-6-requests.html)의 신청 셋. 사람과 번호는 모두 지어낸 것이다.

type JoinRequest = Applications[number]

const joinRequest = (
  joinRequestId: string,
  name: string,
  last: string,
  birthDate: string,
  gender: JoinRequest['gender'],
  requestedAt: string,
): JoinRequest => ({
  joinRequestId,
  name,
  phone: `82100000${last}`,
  birthDate,
  gender,
  requestedAt,
  consented: true,
  profileVersion: `profile-${joinRequestId}-1`,
})

/** j1은 연결이 끊긴 회원, j2는 새 회원, j3은 번호가 같은 탈퇴 회원 기록이 둘 있다. */
export const REQUESTS: Applications = [
  joinRequest('j1', '노샘플', '0104', '1994-11-30', 'male', '2027-01-10T09:02:00Z'),
  joinRequest('j2', '오예시', '0201', '2001-03-08', 'female', '2027-01-11T12:14:00Z'),
  joinRequest('j3', '정보기', '0108', '1989-12-03', 'male', '2027-01-11T23:37:00Z'),
]

const candidate = (centerMemberId: string, nameMatches: boolean, birthDateMatches: boolean) => ({
  centerMemberId,
  previousSnapshotId: `snapshot-${centerMemberId}`,
  nameMatches,
  birthDateMatches,
})

const REVIEWS: Record<string, Pick<LinkCandidates, 'mode' | 'candidates'>> = {
  j1: { mode: 'reconnect', candidates: [candidate('m4', true, true)] },
  j2: { mode: 'new', candidates: [] },
  j3: { mode: 'restore', candidates: [candidate('m8', true, true), candidate('m13', false, false)] },
}

const EVERYTHING: Center['permissions'] = ['member_read', 'pass_read', 'schedule_read', 'booking_manage']

/**
 * 진짜 서버처럼 기다리는 신청을 들고 있다. 승인하거나 거절하면 목록과 건수에서 빠지고, 빠진 신청은 403이나 409다.
 * 이름은 모든 신청이 함께 쓴다(join-requests, link-candidates, approve, reject, link).
 */
export function useRequests(server: FakeAuth, start: Applications = REQUESTS, permissions = EVERYTHING) {
  const waiting = [...start]
  /** 신청을 물은 차례. link-candidates의 이름만으로는 어느 신청인지 모른다. */
  const reviewed: string[] = []
  const idOf = (url: string) => /join-requests\/([^/]+)\//.exec(url)![1]!
  const indexOf = (id: string) => waiting.findIndex(({ joinRequestId }) => joinRequestId === id)
  const find = (id: string) => waiting[indexOf(id)]
  const remove = (id: string) => void waiting.splice(indexOf(id), find(id) ? 1 : 0)

  useMembers(server, undefined, permissions)
  server.always('join-requests', (route) => succeed<ApplicationsSuccess>(waiting)(route))
  server.always('pending-count', (route) => succeed<PendingCountSuccess>({ count: waiting.length })(route))
  server.always('link-candidates', (route) => {
    const id = idOf(route.request().url())
    reviewed.push(id)
    const found = find(id)
    if (!found) return reject(403, 'ACCESS_DENIED')(route)
    const { profileVersion } = found
    return succeed<LinkCandidatesSuccess>({ ...REVIEWS[id]!, profileVersion, review: `review of ${profileVersion}` })(route)
  })
  server.always('approve', (route) => {
    const id = idOf(route.request().url())
    if (!find(id)) return reject(409, 'STATE_CHANGED')(route)
    remove(id)
    return succeed<ApprovedSuccess>({ joinRequestId: id })(route)
  })
  server.always('reject', (route) => {
    const id = idOf(route.request().url())
    if (!find(id)) return reject(409, 'STATE_CHANGED')(route)
    remove(id)
    return succeed<JoinResultSuccess>({ joinRequestId: id })(route)
  })
  server.always('link', succeed<CenterMemberResultSuccess>({ centerMemberId: 'm7' }))

  return {
    reviewed,
    /** 회원이 취소했거나 다른 사람이 처리했다. */
    remove,
    /** 새 신청이 오거나 신청자가 정보를 바꿨다. */
    put(request: JoinRequest) {
      const at = indexOf(request.joinRequestId)
      waiting.splice(at < 0 ? waiting.length : at, 1, request)
    },
  }
}

export const requestOf = (id: string) => REQUESTS.find(({ joinRequestId }) => joinRequestId === id)!

/** 물어본 결과(X8)에서 처리가 끝난 것으로 답한다. */
export const requestDone = (joinRequestId: string) =>
  succeed<CommandResultSuccess>({ state: 'DONE', result: { joinRequestId } })

export const parts = (page: Page) => {
  const list = page.getByRole('region', { name: '등록 신청' })
  const review = page.getByRole('region', { name: '신청 검토' })
  return {
    list,
    review,
    rows: list.getByRole('listitem'),
    count: list.getByText(/^\d+건$/),
    title: page.getByRole('heading', { name: '등록 신청', level: 1 }),
    /** 신청자의 이름. 읽는 동안과 볼 수 없을 때는 "신청 검토"다. */
    name: review.getByRole('heading', { level: 2 }),
    search: page.getByRole('searchbox', { name: '이름이나 번호로 찾기' }),
    approve: review.getByRole('button', { name: '승인', exact: true }),
    reject: review.getByRole('button', { name: '거절', exact: true }),
    applicant: review.getByRole('region', { name: '신청자 정보' }),
    reload: review.getByRole('button', { name: '신청 다시 읽기' }),
  }
}

/** 화면이 들고 있는 것 전부: 조회 캐시, 처리 중인 변경, 주소. 신청자의 정보가 남았는지 본다. */
export const leftInMemory = (page: Page) =>
  page.evaluate(
    async ([query, store]) => {
      const { queryClient } = (await import(query)) as typeof import('../../src/lib/query')
      const { useCommands } = (await import(store)) as typeof import('../../src/command/command-store')
      const cached = queryClient.getQueryCache().getAll().map(({ queryKey, state }) => [queryKey, state.data])
      return JSON.stringify([cached, useCommands.getState(), location.href, history.state])
    },
    ['/src/lib/query.ts', '/src/command/command-store.ts'] as const,
  )
