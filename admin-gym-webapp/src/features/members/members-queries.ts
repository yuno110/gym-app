import { getCenterMember, queryMembers } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { MemberQueryBody } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterQuery } from '@/api/queries'

/** 조건에 맞는 회원 전체. 이름순이다. POST지만 읽기 전용이다. body가 null이면 보내지 않는다. */
export const useMembers = (body: MemberQueryBody | null) =>
  useCenterQuery(
    'members',
    [JSON.stringify(body)],
    (options, centerId) => queryMembers({ ...options, path: { centerId }, body: body ?? {} }),
    { enabled: body !== null },
  )

/** 회원 한 명. 없는 회원과 다른 센터의 회원은 똑같이 거절되고, 권한을 다시 확인한 뒤 회원 목록으로 간다. */
export const useMember = (centerMemberId: string) =>
  useCenterQuery(
    'member',
    [centerMemberId],
    (options, centerId) => getCenterMember({ ...options, path: { centerId, centerMemberId } }),
    { returnTo: { path: 'members', need: 'member_read' } },
  )
