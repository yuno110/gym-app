import { getStaffAccount, issueHead, resetHead } from '../../../../../contracts/generated/admin/sdk.gen.js'
import type { StaffAccount, StaffIssued } from '../../../../../contracts/generated/admin/types.gen.js'
import { usePlatformQuery } from '@/api/queries'
import { dropUnknown } from '@/command/command-store'
import type { Command } from '@/command/run-command'
import { normalizeLoginId } from '@/lib/login-id'
import type { QueryName } from '@/lib/query'
import { keepUnseen } from '@/ui/unseen-password'

/** 최고 관리자 계정. 센터와 버전이 늘 있다. */
export type HeadAccount = Extract<StaffAccount, { role: 'head' }>

export const ISSUED = '최고 관리자 계정을 만들었어요'
export const RESET = '비밀번호를 초기화했어요'

/** 계정 한 건. 최고 관리자와 앱 관리자만 있다. 없는 계정과 코치는 똑같이 거절된다. */
export const useStaffAccount = (accountId: string) =>
  usePlatformQuery('staffAccount', [accountId], (options) => getStaffAccount({ ...options, path: { accountId } }))

export const ACCOUNT_REREADS: QueryName[] = ['staffAccount', 'staffAccounts']
/** 발급하면 센터의 발급 표시도 바뀐다. */
export const ISSUE_REREADS: QueryName[] = [...ACCOUNT_REREADS, 'staffCenters', 'platformCenter']

/** 센터의 최고 관리자 계정을 만든다. 센터마다 한 명이라 결과를 모르면 아이디를 바꿔도 이 센터에는 다시 만들지 못한다. */
export function issueHeadOf(centerId: string, loginId: string): Command<StaffIssued> {
  const input = { loginId: normalizeLoginId(loginId) }
  return {
    operation: 'issue_head',
    centerId,
    input,
    confirm: 'x8',
    rereads: ISSUE_REREADS,
    label: { name: input.loginId, done: ISSUED },
    // 끝난 것을 알면 화면을 떠났어도 불린다. 임시 비밀번호를 보인 화면이 거둔다.
    forget: keepUnseen(null, input.loginId, 'issued'),
    send: (options, requestId) => issueHead({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}

/** 최고 관리자의 비밀번호를 초기화한다. 확인창을 연 때의 버전을 보내, 그사이 바뀌었으면 서버가 거절한다. */
export function resetHeadOf({ accountId, loginId, version }: HeadAccount, reason: string): Command<StaffIssued> {
  const body = { expectedVersion: version, reason }
  const keep = keepUnseen(null, loginId, 'reset')
  return {
    operation: 'reset_head',
    centerId: null,
    input: { accountId, ...body },
    confirm: 'x8',
    rereads: ACCOUNT_REREADS,
    label: { name: loginId, done: RESET },
    forget: () => {
      // 같거나 앞선 버전으로 보내고 결과를 모르던 것은 이제 처리될 수 없다. 남겨 두면 나중에 끝난 것을 알았을 때
      // 다시 초기화하라고 알려, 방금 전달한 비밀번호를 못 쓰게 만든다.
      dropUnknown(
        { operation: 'reset_head', centerId: null, input: { accountId } },
        (input) => 'expectedVersion' in input && Number(input.expectedVersion) <= version,
      )
      keep()
    },
    send: (options, requestId) => resetHead({ ...options, path: { accountId }, body: { ...body, requestId } }),
  }
}
