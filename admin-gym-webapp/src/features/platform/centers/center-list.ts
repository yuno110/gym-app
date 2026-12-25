import type { PlatformCenter, StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'

/**
 * 센터 목록에서 이 센터의 줄을 상세에서 읽은 값으로 바꾼다. 바뀐 것이 없으면 받은 목록 그대로다.
 * 정지 여부는 버전으로, 나머지는 늦게 읽은 쪽을 따른다. 목록보다 앞서 읽어 둔 상세가 새 목록을 되돌리지 않게 한다.
 */
export function followDetail(centers: StaffCenters, detail: PlatformCenter, isLater: boolean): StaffCenters {
  const { centerId, name, address, headIssued, centerStatus, statusVersion } = detail
  const row = centers.find((center) => center.centerId === centerId)
  if (!row || statusVersion < row.statusVersion || (statusVersion === row.statusVersion && !isLater)) return centers
  const next = { centerId, name, address, headIssued, centerStatus, statusVersion }
  const isSame = Object.entries(next).every(([key, value]) => row[key as keyof typeof next] === value)
  return isSame ? centers : centers.map((center) => (center === row ? next : center))
}
