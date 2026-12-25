import {
  deactivateCoach,
  reactivateCoach,
  replaceCoachPermissions,
  resetCoach,
} from '../../../../contracts/generated/admin/sdk.gen.js'
import type { Coach, StaffIssued } from '../../../../contracts/generated/admin/types.gen.js'
import { permissionNames } from '@/access/permission-rules'
import type { Permission } from '@/access/permissions'
import { dropUnknown } from '@/command/command-store'
import { commandWords } from '@/command/command-words'
import type { Command } from '@/command/run-command'
import type { QueryName } from '@/lib/query'
import { dropUnseen, keepUnseen } from '@/ui/unseen-password'

/** 코치 상세에서 하는 네 가지 */
export type CoachAction = 'save' | 'reset' | 'deactivate' | 'reactivate'

export const WORDS = {
  save: commandWords('저장'),
  reset: commandWords('초기화'),
  deactivate: commandWords('비활성화'),
  reactivate: commandWords('재활성화'),
}

export const DONE: Record<CoachAction, string> = {
  save: '코치 권한을 저장했어요',
  reset: '비밀번호를 초기화했어요',
  deactivate: '코치 계정을 비활성화했어요',
  reactivate: '코치 계정을 재활성화했어요',
}

/** 목록의 줄에도 권한과 활성 여부가 보인다. */
export const COACH_REREADS: QueryName[] = ['coach', 'coaches']

/** 두 권한 조합이 같은지. 서버가 주는 차례는 화면의 차례와 다르다. */
export const isSamePick = (one: readonly Permission[], other: readonly Permission[]) =>
  permissionNames(one).join() === permissionNames(other).join()

/** 저장된 것과 견주어 더한 업무와 뺀 업무의 이름 */
export const permissionChanges = (saved: readonly Permission[], picked: readonly Permission[]) => ({
  added: permissionNames(picked.filter((id) => !saved.includes(id))),
  removed: permissionNames(saved.filter((id) => !picked.includes(id))),
})

/** 사유를 받아야 하는지. 앱 관리자에게만 받고, 재활성화는 권한을 바꾼 때만이다. 바꾸지 않았는데 보내면 서버가 받지 않는다. */
export const needsReason = (action: CoachAction, byAppAdmin: boolean, coach: Coach, picked: readonly Permission[]) =>
  byAppAdmin && (action !== 'reactivate' || !isSamePick(coach.permissions, picked))

/**
 * 이 코치의 비밀번호가 방금 바뀌었거나 계정이 꺼졌다. 그 전에 보내고 결과를 모르던 초기화, 재활성화, 비활성화, 생성을 버린다.
 * 남겨 두면 나중에 끝난 것을 알았을 때 다시 초기화하라고 알려 방금 전달한 비밀번호를 못 쓰게 만든다. 비활성화는 그 뒤에 생긴
 * "보여 드리지 못했어요" 안내를 거둔다.
 * 방금 끝난 것과 같거나 앞선 버전으로 보낸 것은 이제 처리될 수 없다. 뒤의 버전이면 아직 처리될 수 있으므로 남긴다.
 * 생성은 버전이 없지만 그 아이디의 계정이 이미 있으므로 처리될 수 없다.
 */
function dropPast(centerId: string, { accountId, loginId, version }: Coach) {
  const isPast = (input: object) => 'expectedVersion' in input && Number(input.expectedVersion) <= version
  dropUnknown({ operation: 'reset_coach', centerId, input: { accountId } }, isPast)
  dropUnknown({ operation: 'reactivate_coach', centerId, input: { accountId } }, isPast)
  dropUnknown({ operation: 'deactivate_coach', centerId, input: { accountId } }, isPast)
  dropUnknown({ operation: 'issue_coach', centerId, input: { loginId } })
}

type Asked = {
  /** 확인창을 연 때의 코치. 그 버전을 보내 그사이 바뀌었으면 서버가 거절한다. */
  coach: Coach
  picked: Permission[]
  /** needsReason일 때만 준다. 그 밖에는 키도 두지 않는다. */
  reason?: string
}

export function coachCommand(centerId: string, action: CoachAction, { coach, picked, reason }: Asked): Command<StaffIssued> {
  const { accountId, loginId, version } = coach
  /** 끝난 것을 알면 화면을 떠났어도 불린다. 임시 비밀번호를 보인 화면이 거둔다. */
  const forgetPast = (how: 'reset' | 'reactivated') => {
    const keep = keepUnseen(centerId, loginId, how)
    return () => {
      dropPast(centerId, coach)
      keep()
    }
  }
  const path = { centerId, accountId }
  const more = reason === undefined ? {} : { reason }
  const own = { expectedVersion: version, ...more }
  const withPicked = { ...own, permissions: picked }
  const shared = {
    centerId,
    confirm: 'x8' as const,
    rereads: COACH_REREADS,
    label: { name: loginId, done: DONE[action] },
  }
  switch (action) {
    case 'save':
      return {
        ...shared,
        operation: 'replace_coach_permissions',
        input: { accountId, ...withPicked },
        send: (options, requestId) => replaceCoachPermissions({ ...options, path, body: { ...withPicked, requestId } }),
      }
    case 'reset':
      return {
        ...shared,
        operation: 'reset_coach',
        input: { accountId, ...own },
        forget: forgetPast('reset'),
        send: (options, requestId) => resetCoach({ ...options, path, body: { ...own, requestId } }),
      }
    case 'deactivate':
      return {
        ...shared,
        operation: 'deactivate_coach',
        input: { accountId, ...own },
        // 전에 만든 임시 비밀번호도 못 쓰게 됐으므로 초기화하라고 알릴 것이 없다.
        forget: () => {
          dropPast(centerId, coach)
          dropUnseen(centerId, loginId)
        },
        send: (options, requestId) => deactivateCoach({ ...options, path, body: { ...own, requestId } }),
      }
    case 'reactivate':
      return {
        ...shared,
        operation: 'reactivate_coach',
        input: { accountId, ...withPicked },
        forget: forgetPast('reactivated'),
        send: (options, requestId) => reactivateCoach({ ...options, path, body: { ...withPicked, requestId } }),
      }
  }
}
