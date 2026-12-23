import type { Center } from '../../../contracts/generated/admin/types.gen.js'

export type Permission = Center['permissions'][number]

/** 화면, 메뉴, 버튼에 필요한 것. head는 코치에게 줄 수 없는 최고 관리자 전용 업무다. */
export type Need = Permission | 'head'

/**
 * 이 센터에서 이 업무를 할 수 있는지. 화면, 메뉴, 버튼이 모두 이 함수로 판정한다.
 * 화면의 차단은 편의일 뿐이고 서버가 요청마다 다시 판정한다.
 *
 *   allows(center, 'member_read', 'pass_read')
 */
export function allows(member: Pick<Center, 'role' | 'permissions'>, ...needs: Need[]): boolean {
  return member.role === 'head' || needs.every((need) => need !== 'head' && member.permissions.includes(need))
}
