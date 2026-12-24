import { expect, test } from 'vitest'
import type { LinkCandidates } from '../../../../contracts/generated/admin/types.gen.js'
import { approve, linkName, linkOf, NEW_MEMBER, reject, type JoinRequest } from './request-form'

const REQUEST: JoinRequest = {
  joinRequestId: 'j1',
  name: '노샘플',
  phone: '821000000104',
  birthDate: '1994-11-30',
  gender: 'male',
  consented: true,
  profileVersion: 'v1',
  requestedAt: '2027-01-10T09:02:00Z',
}
const candidate = (centerMemberId: string) => ({
  centerMemberId,
  previousSnapshotId: `s-${centerMemberId}`,
  nameMatches: true,
  birthDateMatches: false,
})
const review = (mode: LinkCandidates['mode'], ...ids: string[]): LinkCandidates => ({
  mode,
  review: 'review-1',
  profileVersion: 'v1',
  candidates: ids.map(candidate),
})

/** 보낸 요청의 경로와 본문을 그대로 돌려준다. */
async function sent(command: ReturnType<typeof approve> | ReturnType<typeof reject>) {
  let request: Request | undefined
  await command.send(
    {
      throwOnError: false,
      baseUrl: 'http://api.test',
      fetch: (input: RequestInfo | URL) => {
        request = input as Request
        return Promise.resolve(Response.json({ ok: true, data: {}, error: null }))
      },
    } as unknown as Parameters<typeof command.send>[0],
    'r1',
  )
  return { path: new URL(request!.url).pathname, body: (await request!.json()) as unknown }
}

test.each([
  ['new', review('new'), null, { mode: 'new', centerMemberId: null, previousSnapshotId: null }, '새 회원으로 등록'],
  [
    'reconnect',
    review('reconnect', 'm4'),
    null,
    { mode: 'reconnect', centerMemberId: 'm4', previousSnapshotId: 's-m4' },
    '연결이 끊긴 회원 다시 잇기',
  ],
  [
    'restore에서 둘째 예전 기록',
    review('restore', 'm8', 'm13'),
    'm13',
    { mode: 'restore', centerMemberId: 'm13', previousSnapshotId: 's-m13' },
    '예전 기록 2에 잇기',
  ],
  [
    'restore에서 새 회원',
    review('restore', 'm8', 'm13'),
    NEW_MEMBER,
    { mode: 'new', centerMemberId: null, previousSnapshotId: null },
    '새 회원으로 등록',
  ],
] as const)('승인 경로 %s의 요청 본문과 결과를 물을 입력', async (_, candidates, pick, link, name) => {
  const found = linkOf(candidates, pick)!
  expect(found).toEqual(link)
  expect(linkName(candidates, found)).toBe(name)
  const command = approve('c1', REQUEST, candidates.review, found)
  expect(await sent(command)).toEqual({
    path: '/api/v1/admin/centers/c1/join-requests/j1/approve',
    body: { ...link, review: 'review-1', confirmed: true, requestId: 'r1' },
  })
  expect(command).toMatchObject({ operation: 'approve_join', centerId: 'c1' })
  expect(command.input).toEqual({ joinRequestId: 'j1', ...link, review: 'review-1', confirmed: true })
})

test.each([
  ['restore에서 고르지 않음', review('restore', 'm8'), null],
  ['restore에서 없는 기록', review('restore', 'm8'), 'm9'],
  ['reconnect인데 후보가 없음', review('reconnect'), null],
] as const)('%s이면 보낼 값이 없다', (_, candidates, pick) => {
  expect(linkOf(candidates, pick)).toBeNull()
})

test('거절은 요청 번호만 보낸다', async () => {
  const command = reject('c1', REQUEST)
  expect(await sent(command)).toEqual({
    path: '/api/v1/admin/centers/c1/join-requests/j1/reject',
    body: { requestId: 'r1' },
  })
  expect(command.input).toEqual({ joinRequestId: 'j1' })
})

test('나중에 알릴 이름에 신청자의 이름과 번호를 넣지 않는다', () => {
  const link = { mode: 'new', centerMemberId: null, previousSnapshotId: null } as const
  for (const { label } of [approve('c1', REQUEST, 'review-1', link), reject('c1', REQUEST)]) {
    expect(label.name).toBe('01-10(일) 18:02 신청')
  }
})
