import { getCenterMember, listClassTypes } from '../../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from '@/api/queries'

/** 수강권을 받을 회원. 회원 상세와 같은 자료라 읽어 둔 것이 있으면 먼저 보이고 새로 읽는다. 볼 수 없는 회원이면 회원 목록으로 간다. */
export const usePassMember = (centerMemberId: string) =>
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

/** 수강권으로 예약할 수 있게 고를 이 센터의 수업 종류. 서버가 이름순으로 준다. */
export const usePassClassTypes = () =>
  useCenterQuery('classTypes', [], (options, centerId) => listClassTypes({ ...options, path: { centerId } }))
