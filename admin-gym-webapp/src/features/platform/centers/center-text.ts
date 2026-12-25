import type { PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'

/** 센터 목록의 주소 */
export const CENTERS = '/platform/centers'

export const stateName = (status: PlatformCenter['centerStatus']) => (status === 'active' ? '운영 중' : '정지')

/** 값의 줄. 서버는 이름 말고는 빈 글도 받으므로, 비었으면 비었다고 적는다. */
export const linesOf = (value: string) => (value.trim() ? value.split('\n') : ['비어 있어요'])
