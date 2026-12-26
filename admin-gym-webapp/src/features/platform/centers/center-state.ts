import { resumeCenter, suspendCenter } from '../../../../../contracts/generated/admin/sdk.gen.js'
import type { CenterRef, PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'
import { changeChosenCenter } from '@/access/center-selection'
import { commandWords } from '@/command/command-words'
import type { Command } from '@/command/run-command'
import { dropUnwatchedQueries, type QueryName } from '@/lib/query'
import type { NoticeText } from '@/ui/CommandNotice'

/** 센터 상세에서 상태를 바꾸는 두 가지 */
export type StateAction = 'suspend' | 'resume'

export const WORDS = {
  suspend: commandWords('정지', { run: '센터 정지' }),
  resume: commandWords('복구', { run: '센터 복구' }),
}

export const DONE = { suspend: '센터를 정지했어요', resume: '센터를 복구했어요' }

/** 센터의 기본 정보나 상태를 바꾸면 다시 읽을 것 */
export const CENTER_REREADS: QueryName[] = ['platformCenter', 'staffCenters']

/** 다른 곳에서 먼저 바꿨거나 이미 그 상태다. */
export const changedNotice = (action: StateAction): NoticeText => ({
  title: '그사이 센터 상태가 바뀌었어요',
  text: `${WORDS[action].notDone} 돌아가서 지금 상태를 다시 확인해 주세요.`,
})
/** 화면의 검사는 지났지만 서버가 받지 않았다. 센터가 없는 때도 같은 코드라 까닭을 단정하지 않는다. */
export const refusedNotice = (action: StateAction): NoticeText => ({
  title: '센터 정보를 다시 확인해 주세요',
  text: `${WORDS[action].notDone} 돌아가면 센터 정보를 다시 읽어요.`,
})

/** 정지하면 달라지는 일. 정지 확인창과 정지한 센터의 상세가 함께 쓴다. 최고 관리자를 발급하기 전에는 원래 검색되지 않는다. */
export const suspendLimits = (headIssued: boolean) => [
  '직원은 조회만 할 수 있어요. 앱 관리자는 평소처럼 조회하고 변경할 수 있어요.',
  '회원은 내 기록 보기, 기존 예약·대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절된 신청 카드 지우기만 할 수 있어요.',
  '이미 잡힌 수업과 예약은 자동으로 취소되지 않아요.',
  '빈자리가 나도 대기자가 자동으로 확정되지 않고, 횟수 차감과 알림도 없어요. 대기 순서는 그대로예요.',
  '정지 중에도 취소 마감이 되면 남은 대기는 끝나고 대기 종료 알림이 가요.',
  '수업 시작 전 알림과 수강권 만료 알림은 그대로 가요.',
  '수강권 기간은 그대로 흘러요. 필요한 회원만 종료일을 늘려 주세요.',
  headIssued
    ? '회원 앱 검색에는 계속 보이지만 새 등록 신청은 받지 않아요. 회원에게는 “지금은 새 등록을 받지 않아요”라고만 보여요.'
    : '최고 관리자 계정을 만들기 전이라 회원 앱에서 검색되지 않아요.',
]

export const RESUME_EFFECTS = [
  '정지로 막혔던 일을 다시 할 수 있어요.',
  '취소 마감 전인 수업만 대기자를 기존 순서대로 다시 확인해 확정해요.',
  '확정된 회원에게 알림이 가고, 횟수제는 횟수가 차감돼요. 예약할 수 없게 된 대기는 끝나고 대기 종료 알림이 가요.',
]

/** 이 센터를 정지하거나 복구한다. 확인창을 연 때의 버전을 보내, 그사이 바뀌었으면 서버가 거절한다. */
export function stateCommand(
  action: StateAction,
  { centerId, name, statusVersion }: Pick<PlatformCenter, 'centerId' | 'name' | 'statusVersion'>,
  reason: string,
): Command<CenterRef> {
  const input = { expectedStatusVersion: statusVersion, reason }
  const [operation, send, centerStatus] =
    action === 'suspend'
      ? (['suspend_center', suspendCenter, 'suspended'] as const)
      : (['resume_center', resumeCenter, 'active'] as const)
  return {
    operation,
    centerId,
    input,
    confirm: 'x8',
    rereads: CENTER_REREADS,
    label: { name, done: DONE[action] },
    // 처리하는 사이 그 센터에 들어갔으면 상단 바의 정지 표시가 바로 바뀐다. 버전은 바뀔 때마다 하나씩 오른다.
    forget: () => {
      changeChosenCenter(centerId, { centerStatus, statusVersion: statusVersion + 1 })
      // 보는 화면이 없는 목록을 남기면 상단 바의 전환 목록을 열 때 앞의 상태로 되돌아간다.
      dropUnwatchedQueries('staffCenters')
    },
    send: (options, requestId) => send({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}
