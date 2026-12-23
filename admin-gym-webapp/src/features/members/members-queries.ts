import { useState } from 'react'
import { getCenterMember, queryMembers } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { MemberList, MemberQueryBody } from '../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import { useCenterQuery } from '@/api/queries'
import type { useMemberSearch } from './member-search'

/** 조건에 맞는 회원 전체. 이름순이다. POST지만 읽기 전용이다. body가 null이면 보내지 않는다. */
const useMembers = (body: MemberQueryBody | null) =>
  useCenterQuery(
    'members',
    [JSON.stringify(body)],
    (options, centerId) => queryMembers({ ...options, path: { centerId }, body: body ?? {} }),
    { enabled: body !== null },
  )

/** 화면에 보일 결과와 그것을 찾은 조건. key는 그 조건을 이은 글자다. */
type Found = { members: MemberList; body: MemberQueryBody; key: string }

/**
 * 회원 검색의 결과. found는 지금 보일 것이고, 없으면 읽는 중이거나 읽지 못했거나 보낼 수 없는 조건이다.
 * midway면 조합하던 글자로 찾은 것이라, 읽는 동안 앞서 보이던 결과를 그대로 둔다. holdsEmpty면 0명일 때도 둔다.
 * 오류는 그대로 알린다.
 * 앞의 결과는 이 화면의 상태에만 둔다. 센터나 로그인이 바뀌거나 403을 받으면 화면이 새로 그려져 사라진다.
 */
export function useMemberSearchResult(
  body: MemberQueryBody | null,
  { midway, holdsEmpty }: Pick<ReturnType<typeof useMemberSearch>, 'midway' | 'holdsEmpty'>,
) {
  const { data, error, isError, isFetching, refetch } = useMembers(body)
  const [before, setBefore] = useState<Found | null>(null)

  const failed = isError && !isFetching
  const refused = failed && error.result.kind === 'rejected' && errorHandling(error.result.code) === 'fix-input'
  const now = body && data && !refused ? { members: data, body, key: JSON.stringify(body) } : null
  const undecided = now ? holdsEmpty && now.members.length === 0 : midway && body !== null && !failed
  // 고른 상태가 다르면 고르지 않은 상태의 회원이 보이므로 두지 않는다.
  const keeps = undecided && before && String(before.body.statuses) === String(body?.statuses)
  const found = keeps ? before : now
  if (found && (found.members !== before?.members || found.key !== before.key)) setBefore(found)

  return {
    found,
    /** 서버가 조건을 거절했다. */
    refused,
    failed,
    /** 보이는 결과를 다시 읽는 중. 조합하는 동안에는 글자마다 흐려지지 않게 알리지 않는다. */
    refreshing: isFetching && !midway,
    refetch,
  }
}

/** 회원 한 명. 없는 회원과 다른 센터의 회원은 똑같이 거절되고, 권한을 다시 확인한 뒤 회원 목록으로 가서 알린다. */
export const useMember = (centerMemberId: string) =>
  useCenterQuery(
    'member',
    [centerMemberId],
    (options, centerId) => getCenterMember({ ...options, path: { centerId, centerMemberId } }),
    {
      returnTo: {
        path: 'members',
        need: 'member_read',
        notice: '회원 정보를 볼 수 없어 목록으로 돌아왔어요',
      },
    },
  )
