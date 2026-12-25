import type { PlatformCenter, StaffAccount } from '../../../../../contracts/generated/admin/types.gen.js'

export type CenterHead =
  | { kind: 'issued'; accountId: string; loginId: string }
  | { kind: 'none' }
  /** 발급 여부와 계정 목록이 서로 다르다. 어느 쪽이 맞는지 화면은 모른다. */
  | { kind: 'mismatch' }

/** 센터의 발급 여부와 계정 목록을 견주어 최고 관리자를 찾는다. 둘이 맞을 때만 계정이나 발급으로 이어 준다. */
export function headOf(
  { centerId, headIssued }: Pick<PlatformCenter, 'centerId' | 'headIssued'>,
  accounts: readonly StaffAccount[],
): CenterHead {
  const heads = accounts.filter((account) => account.role === 'head' && account.centerId === centerId)
  const [head] = heads
  if (heads.length > 1 || headIssued !== (head !== undefined)) return { kind: 'mismatch' }
  return head ? { kind: 'issued', accountId: head.accountId, loginId: head.loginId } : { kind: 'none' }
}
