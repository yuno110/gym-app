import type { PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'

/** 앱 관리자가 하는 변경의 결과를 끝내 모를 때 볼 곳. 앱 관리자가 운영자라 운영자에게 묻게 하지 않는다. */
export const CHECK_RECORDS = '계속 확인되지 않으면 운영 기록을 확인해 주세요.'

/** 센터 목록의 주소 */
export const CENTERS = '/platform/centers'

export const stateName = (status: PlatformCenter['centerStatus']) => (status === 'active' ? '운영 중' : '정지')

/** 저장된 값. 서버는 이름 말고는 빈 글도 받으므로, 비었으면 비었다고 적는다. */
export const textOf = (value: string) => (value.trim() ? value : '비어 있어요')
