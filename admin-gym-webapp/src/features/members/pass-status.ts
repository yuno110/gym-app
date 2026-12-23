import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'

export type Pass = NonNullable<CenterMember['passes']>[number]

export type PassMark = '회수됨' | '만료' | '시작 전' | '홀딩 중'

/**
 * 수강권의 상태 표시. 쓰고 있는 수강권이면 null이다. today는 서버가 준 날짜다.
 * 소진은 예정된 예약까지 따져야 해서 판정하지 않고 남은 횟수만 보인다.
 */
export function passMark(pass: Pick<Pass, 'revokedAt' | 'startsOn' | 'endsOn' | 'holds'>, today: string): PassMark | null {
  if (pass.revokedAt !== null) return '회수됨'
  // YYYY-MM-DD끼리는 글자로 견줘도 날짜 차례다. 시작일과 종료일은 쓸 수 있는 날에 든다.
  if (pass.endsOn < today) return '만료'
  if (pass.startsOn > today) return '시작 전'
  return pass.holds.some(({ status }) => status === 'ongoing') ? '홀딩 중' : null
}
