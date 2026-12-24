import { useEffect, useState } from 'react'
import {
  getApprovedLink,
  getCenterMember,
  listJoinRequests,
  listLinkCandidates,
} from '../../../../contracts/generated/admin/sdk.gen.js'
import type { Applications } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterScope } from '@/access/scope'
import { errorHandling } from '@/api/errors'
import { useCenterQuery } from '@/api/queries'
import { useListedCount } from '@/frame/pending-count'
import { queryClient, type QueryName } from '@/lib/query'
import { currentCredential } from '@/session/session'

/** 승인을 기다리는 신청 전체. 신청 시각순이다. 읽을 때마다 메뉴의 대기 건수도 맞춘다. */
export function useJoinRequests() {
  const list = useCenterQuery('joinRequests', [], (options, centerId) =>
    listJoinRequests({ ...options, path: { centerId } }),
  )
  const count = list.isFetching || list.isError ? undefined : list.data?.length
  useListedCount(useCenterScope()?.centerId ?? '', count, list.dataUpdatedAt)
  return list
}

export type JoinRequestList = ReturnType<typeof useJoinRequests>

/**
 * 신청 한 건의 승인 방법과 이어 줄 예전 기록. 목록에 있는 신청만 묻고, 목록을 읽을 때마다 그 뒤에 다시 묻는다.
 * leaving은 권한을 다시 확인하러 떠나는 중이라 묻지 않는다는 것이다.
 * 그사이 신청자의 정보가 바뀌어 목록과 다르면 목록부터 다시 읽는다. 그래도 다르면 읽지 못한 것으로 본다.
 */
export function useLinkCandidates(joinRequestId: string, list: JoinRequestList, leaving: boolean) {
  const listed = list.data?.find((it) => it.joinRequestId === joinRequestId)
  const centerId = useCenterScope()?.centerId ?? ''
  const { data, error, dataUpdatedAt, isError, isFetching, refetch } = useCenterQuery(
    'linkCandidates',
    [joinRequestId, listed?.profileVersion ?? null],
    (options, centerId) => listLinkCandidates({ ...options, path: { centerId, joinRequestId } }),
    {
      // 목록을 고친 직후에는 넘겨받은 목록이 한 박자 늦다. 방금 처리한 신청을 묻지 않게 캐시에도 있는지 본다.
      enabled: !leaving && listed !== undefined && !list.isFetching && isWaiting(centerId, joinRequestId),
      // 기다리는 신청이 아니어도 403이다. 권한을 다시 확인하고 이 신청으로 돌아오면 새 목록에 없어 볼 수 없다고 알린다.
      returnTo: { path: `requests/${joinRequestId}`, need: 'application_manage' },
    },
  )
  /** 목록과 어긋난 것을 처음 알았을 때 그 목록을 읽은 때. 맞으면 비운다. */
  const [differedAt, setDifferedAt] = useState<number | null>(null)

  const busy = list.isFetching || isFetching
  const differs = !busy && !isError && data !== undefined && data.profileVersion !== listed?.profileVersion
  const matches = !busy && !isError && data !== undefined && !differs
  const listReadAt = Math.max(list.dataUpdatedAt, list.errorUpdatedAt)
  if (differs && differedAt === null) setDifferedAt(listReadAt)
  if (matches && differedAt !== null) setDifferedAt(null)
  const { refetch: refetchList } = list
  useEffect(() => {
    if (differedAt !== null) void refetchList({ cancelRefetch: false })
  }, [differedAt, refetchList])

  const stillDiffers = differs && differedAt !== null && differedAt !== listReadAt
  const failed = !busy && (isError || stillDiffers)
  return {
    /** 지금 신청자의 정보와 맞는 것만 준다. */
    data: matches ? data : undefined,
    /** 읽은 때. 다시 읽으면 바뀌므로 고른 것을 버리는 데 쓴다. */
    readAt: dataUpdatedAt,
    failed,
    /** 권한을 다시 확인한 뒤에도 거절됐다. 볼 수 없는 신청이다. */
    refused: failed && error?.result.kind === 'rejected' && errorHandling(error.result.code) === 'recheck-access',
    /** 후보만 다시 읽는다. 목록과 어긋난 것이면 목록부터 읽는다. */
    retry: () => void (isError ? refetch({ cancelRefetch: false }) : refetchList({ cancelRefetch: false })),
  }
}

/** 펼친 예전 기록의 탈퇴 시점 정보. 펼칠 때만 부른다. */
export const useCandidateMember = (joinRequestId: string, centerMemberId: string) =>
  useCenterQuery(
    'candidateMember',
    [joinRequestId, centerMemberId],
    (options, centerId) => getCenterMember({ ...options, path: { centerId, centerMemberId } }),
    {
      returnTo: {
        path: `requests/${joinRequestId}`,
        need: 'application_manage',
        notice: '예전 정보를 볼 수 없어 신청을 다시 읽었어요',
      },
    },
  )

/** 승인한 신청의 회원. 거절돼도 승인은 그대로다. */
export const useApprovedLink = (joinRequestId: string, enabled: boolean) =>
  useCenterQuery(
    'approvedLink',
    [joinRequestId],
    (options, centerId) => getApprovedLink({ ...options, path: { centerId, joinRequestId } }),
    {
      enabled,
      returnTo: {
        path: 'requests',
        need: 'application_manage',
        notice: '승인은 끝났어요. 회원은 회원 목록에서 찾아 주세요.',
      },
    },
  )

const OF_ONE_REQUEST: readonly QueryName[] = ['linkCandidates', 'candidateMember']

const isOf = (centerId: string, names: readonly QueryName[], [area, , , itsCenterId, name]: readonly unknown[]) =>
  area === 'center' && itsCenterId === centerId && names.includes(name as QueryName)

const listsOf = (centerId: string) => ({
  predicate: ({ queryKey }: { queryKey: readonly unknown[] }) => isOf(centerId, ['joinRequests'], queryKey),
})

const isWaiting = (centerId: string, joinRequestId: string) =>
  queryClient
    .getQueriesData<Applications>(listsOf(centerId))
    .some(([, list]) => list?.some((it) => it.joinRequestId === joinRequestId))

/** 이 탭에서 승인이나 거절을 마친 신청의 ID. 누구의 신청이었는지는 두지 않는다. 다른 계정이 로그인하면 그 계정이 한 일이 아니다. */
const finished = new Set<string>()
const finishedKey = (joinRequestId: string) => `${currentCredential()?.accountId} ${joinRequestId}`

/** 지금 계정이 여기서 처리를 마친 신청인지. 새로고침하면 모른다. */
export const isFinishedHere = (joinRequestId: string) => finished.has(finishedKey(joinRequestId))

/** 처리가 끝난 신청의 자료를 캐시에서 지운다. 거절한 신청자의 정보는 더 볼 수 없다. */
export function forgetRequest(centerId: string, joinRequestId: string) {
  finished.add(finishedKey(joinRequestId))
  queryClient.setQueriesData<Applications>(listsOf(centerId), (list) =>
    list?.filter((it) => it.joinRequestId !== joinRequestId),
  )
  queryClient.removeQueries({
    predicate: ({ queryKey }) => isOf(centerId, OF_ONE_REQUEST, queryKey) && queryKey[5] === joinRequestId,
  })
}
