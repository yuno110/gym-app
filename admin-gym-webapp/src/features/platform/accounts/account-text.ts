import type { StaffAccount, StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'

/** 관리자 계정 목록의 주소 */
export const ACCOUNTS = '/platform/accounts'

export const roleName = ({ role }: Pick<StaffAccount, 'role'>) => (role === 'head' ? '최고 관리자' : '앱 관리자')

export type StaffCenter = StaffCenters[number]

/** 계정에는 센터 이름이 없다. 센터 목록에서 찾는다. 앱 관리자이거나 찾지 못하면 undefined다. */
export const centerOf = ({ centerId }: Pick<StaffAccount, 'centerId'>, centers: StaffCenters | undefined) =>
  centerId === null ? undefined : centers?.find((center) => center.centerId === centerId)

/** 최고 관리자의 센터 이름. 찾지 못하면 비우지 않고 까닭을 적는다. */
export function centerName(account: Pick<StaffAccount, 'centerId'>, centers: StaffCenters | undefined, isReading: boolean): string {
  const center = centerOf(account, centers)
  if (center) return center.name
  return isReading ? '센터 이름을 불러오고 있어요' : '센터 이름을 확인하지 못했어요'
}
