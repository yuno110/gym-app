import type { Page } from '@playwright/test'
import type { StaffCenters } from '../../../contracts/generated/admin/types.gen.js'

export type StaffCenter = StaffCenters[number]

/** 앱 관리자의 센터 목록에 있는 한 곳. 이름과 주소는 모두 지어낸 것이다. */
export function staffCenter(centerId: string, more: Partial<StaffCenter> = {}): StaffCenter {
  return {
    centerId,
    name: `가상 센터 ${centerId}`,
    address: `가상시 예시로 ${centerId.slice(1)}`,
    centerStatus: 'active',
    headIssued: true,
    statusVersion: 1,
    ...more,
  }
}

/** 시안의 센터 여덟 곳. 긴 이름과 주소, 이름이 같은 둘, 정지, 최고 관리자 미발급이 들어 있다. */
export const MOCKUP_CENTERS: StaffCenters = [
  staffCenter('c1', { name: '가상 강변 필라테스', address: '가상시 강변구 예시로 1' }),
  staffCenter('c2', {
    name: '가상 바디밸런스 필라테스 앤 요가 스튜디오 중앙역점',
    address: '가상시 중앙구 예시대로 123, 예시빌딩 4층 401호',
  }),
  staffCenter('c3', { name: '가상 새벽 요가', address: '가상시 북구 예시로 20' }),
  staffCenter('c4', { name: '가상 새벽 요가', address: '가상시 남구 예시로 35, 2층' }),
  staffCenter('c5', { name: '가상 온 필라테스', address: '가상시 동구 예시로 48', centerStatus: 'suspended' }),
  staffCenter('c6', { name: '가상 움직임 연구소', address: '가상시 서구 예시로 7, 3층', headIssued: false }),
  staffCenter('c7', { name: '가상 하루 요가', address: '가상시 중앙구 예시로 66' }),
  staffCenter('c8', { name: '가상 힐링 스트레칭', address: '가상시 북구 예시로 90, 지하 1층' }),
]

/** 센터 목록에서 그 센터의 "들어가기"를 누른다. */
export const enterFromList = (page: Page, { name, address }: StaffCenter) =>
  page.getByRole('button', { name: `${name}, ${address} 센터 들어가기` }).click()

/** 상단 바의 센터 이름을 눌러 전환 목록을 펼친다. */
export async function openSwitch(page: Page, { name }: StaffCenter) {
  await page.getByRole('button', { name: `${name}, 센터 전환` }).click()
  return page.getByRole('dialog', { name: '센터 전환' })
}
