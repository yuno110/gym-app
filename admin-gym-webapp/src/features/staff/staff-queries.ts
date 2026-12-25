import { issueCoach, listCoaches } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { StaffIssued } from '../../../../contracts/generated/admin/types.gen.js'
import type { Permission } from '@/access/permissions'
import { useCenterQuery } from '@/api/queries'
import type { Command } from '@/command/run-command'
import { normalizeLoginId } from '@/lib/login-id'
import { keepUnseen } from './unseen-password'

export const CREATED = '코치 계정을 만들었어요'

/** 센터의 코치 전부. 비활성도 있고 아이디순이다. */
export const useCoaches = () =>
  useCenterQuery('coaches', [], (options, centerId) => listCoaches({ ...options, path: { centerId } }))

/** 코치 생성. 아이디는 다듬은 값으로 보내고, 결과를 물을 때도 같은 값이 간다. */
export function createCoach(centerId: string, loginId: string, permissions: Permission[]): Command<StaffIssued> {
  const input = { loginId: normalizeLoginId(loginId), permissions }
  return {
    operation: 'issue_coach',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['coaches'],
    label: { name: input.loginId, done: CREATED },
    // 끝난 것을 알면 화면을 떠났어도 불린다. 임시 비밀번호를 보인 화면이 dropUnseen으로 거둔다.
    forget: keepUnseen(centerId, input.loginId),
    send: (options, requestId) => issueCoach({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}
