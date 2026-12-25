import { listClassTemplates } from '../../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from '@/api/queries'

/** 이 센터의 모든 수업 템플릿. 서버가 이름순으로 준다. 한 건만 읽는 조회는 없다. */
export const useTemplates = () =>
  useCenterQuery('classTemplates', [], (options, centerId) => listClassTemplates({ ...options, path: { centerId } }))
