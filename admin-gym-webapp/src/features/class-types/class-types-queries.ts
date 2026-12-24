import { listClassTypes } from '../../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from '@/api/queries'

/** 이 센터의 모든 수업 종류. 서버가 이름순으로 준다. */
export const useClassTypes = () =>
  useCenterQuery('classTypes', [], (options, centerId) => listClassTypes({ ...options, path: { centerId } }))
