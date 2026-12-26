import { getCenterMember, listClassTemplates, listClassTypes } from '../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from './queries'

// 둘 이상의 업무가 함께 쓰는 조회. 한 업무만 쓰는 것은 그 화면 폴더의 *-queries.ts에 둔다.

/** 회원 한 명. 없는 회원과 다른 센터의 회원은 똑같이 거절되고, 권한을 다시 확인한 뒤 회원 목록으로 가서 알린다. */
export const useMember = (centerMemberId: string) =>
  useCenterQuery(
    'member',
    [centerMemberId],
    (options, centerId) => getCenterMember({ ...options, path: { centerId, centerMemberId } }),
    {
      byId: true,
      returnTo: {
        path: 'members',
        need: 'member_read',
        notice: '회원 정보를 볼 수 없어 목록으로 돌아왔어요',
      },
    },
  )

/** 이 센터의 모든 수업 종류. 서버가 이름순으로 준다. */
export const useClassTypes = () =>
  useCenterQuery('classTypes', [], (options, centerId) => listClassTypes({ ...options, path: { centerId } }))

/** 이 센터의 모든 수업 템플릿. 서버가 이름순으로 준다. 한 건만 읽는 조회는 없다. 쓸 때만 읽으려면 enabled를 준다. */
export const useTemplates = (enabled = true) =>
  useCenterQuery('classTemplates', [], (options, centerId) => listClassTemplates({ ...options, path: { centerId } }), { enabled })
