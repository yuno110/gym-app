import { approveJoin, rejectJoin } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { Applications, Approved, JoinResult, LinkCandidates } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { dateOf, dayLabel, timeOf } from '@/lib/datetime'
import { forgetRequest } from './requests-queries'

export type JoinRequest = Applications[number]

/** 관리자가 고른 것. 예전 기록이면 그 회원의 ID다. */
export const NEW_MEMBER = 'new'

/** 무엇으로 승인할지. 예전 기록을 잇지 않으면 두 ID가 모두 null이다. */
export type Link =
  | { mode: 'new'; centerMemberId: null; previousSnapshotId: null }
  | { mode: 'reconnect' | 'restore'; centerMemberId: string; previousSnapshotId: string }

/**
 * 서버가 정한 경로와 관리자가 고른 것으로 보낼 값을 정한다. 아직 고르지 않았으면 null이다.
 * restore에서만 고른다. 번호가 같은 예전 기록이 있어도 새 회원으로 등록할 수 있다.
 */
export function linkOf({ mode, candidates }: Pick<LinkCandidates, 'mode' | 'candidates'>, pick: string | null): Link | null {
  if (mode === 'new' || (mode === 'restore' && pick === NEW_MEMBER)) {
    return { mode: 'new', centerMemberId: null, previousSnapshotId: null }
  }
  const found = mode === 'reconnect' ? candidates[0] : candidates.find(({ centerMemberId }) => centerMemberId === pick)
  if (!found) return null
  return { mode, centerMemberId: found.centerMemberId, previousSnapshotId: found.previousSnapshotId }
}

/** 확인창과 고르기에 보일 이름 */
export const candidateName = (index: number) => `예전 기록 ${index + 1}`

export function linkName({ candidates }: Pick<LinkCandidates, 'candidates'>, link: Link): string {
  if (link.mode === 'new') return '새 회원으로 등록'
  if (link.mode === 'reconnect') return '연결이 끊긴 회원 다시 잇기'
  return `${candidateName(candidates.findIndex((it) => it.centerMemberId === link.centerMemberId))}에 잇기`
}

/** 신청한 때: 2027-01-10(일) 18:02 */
export const requestedLabel = (requestedAt: string) => `${dayLabel(dateOf(requestedAt))} ${timeOf(requestedAt)}`

export const REJECTED = '등록 신청을 거절했어요'

/** 나중에 끝난 것을 알릴 이름. 거절한 신청자의 이름을 남기지 않게 신청한 때로 부른다. */
const labelOf = ({ requestedAt }: JoinRequest) => `${requestedLabel(requestedAt).slice(5)} 신청`

/** 승인. review는 후보와 함께 받은 값 그대로다. 확인을 모두 마친 뒤에만 보낸다. */
export function approve(centerId: string, request: JoinRequest, review: string, link: Link): Command<Approved> {
  const { joinRequestId } = request
  const input = { ...link, review, confirmed: true as const }
  return {
    operation: 'approve_join',
    centerId,
    input: { joinRequestId, ...input },
    confirm: 'x8',
    rereads: ['joinRequests', 'pendingCount'],
    forget: () => forgetRequest(centerId, joinRequestId),
    label: { name: labelOf(request), done: '등록 신청을 승인했어요. 회원에게 알림이 가요.' },
    send: (options, requestId) =>
      approveJoin({ ...options, path: { centerId, joinRequestId }, body: { ...input, requestId } }),
  }
}

/** 거절. 사유는 누구에게도 받지 않는다. */
export function reject(centerId: string, request: JoinRequest): Command<JoinResult> {
  const { joinRequestId } = request
  return {
    operation: 'reject_join',
    centerId,
    input: { joinRequestId },
    confirm: 'x8',
    rereads: ['joinRequests', 'pendingCount'],
    forget: () => forgetRequest(centerId, joinRequestId),
    label: { name: labelOf(request), done: REJECTED },
    send: (options, requestId) => rejectJoin({ ...options, path: { centerId, joinRequestId }, body: { requestId } }),
  }
}
