import { cancelClass } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { AdminClassList, ClassCancelBody, ClassResult, Roster } from '../../../../contracts/generated/admin/types.gen.js'
import { commandWords } from '@/command/command-words'
import type { Command } from '@/command/run-command'
import { isSameClass } from './classes-queries'
import { momentLabel, phaseOf, type AdminClass } from './class-phase'

export const CLOSE_WORDS = commandWords('폐강')
export const CLOSED = '수업을 폐강했어요'

/** 확인창에 보인 수업과 인원. 앱 관리자는 여기의 인원을 그대로 보낸다. */
export type CloseTarget = {
  classId: string
  /** 수업 정보를 읽지 못했으면 없다. */
  title?: string
  startsAt: string
  endsAt: string
  confirmed: number
  waiting: number
}

/**
 * 창을 열며 새로 읽은 수업 한 건과 명단에서 폐강할 것을 만든다. 읽지 못한 것은 null이다.
 * 인원은 명단에서 세고, 명단이 없으면 수업 정보의 인원을 쓴다. 두 값은 기준이 같다.
 * 이미 폐강했거나 끝났으면 changed, 읽은 것이 모자라거나 두 응답이 서로 다른 때의 것이면 null이다.
 */
export function closeTarget(info: AdminClassList | null, roster: Roster | null): CloseTarget | 'changed' | null {
  const cls = info?.classes[0]
  if (info && cls && (cls.cancelledAt !== null || phaseOf(cls, info.asOf) === 'ended')) return 'changed'
  if (cls && roster && !isSameClass(cls, roster)) return null
  const known = cls ?? roster
  if (!known) return null
  const { classId, startsAt, endsAt } = known
  return {
    classId,
    title: cls?.title,
    startsAt,
    endsAt,
    confirmed: roster ? roster.confirmed.length : cls!.confirmedCount,
    waiting: roster ? roster.waiting.length : cls!.waitingCount,
  }
}

/** 앱 관리자도 확정 예약이 있을 때만 사유가 있어야 한다. 대기만 있으면 받지 않는다. */
export const needsCloseReason = (byAppAdmin: boolean, { confirmed }: Pick<CloseTarget, 'confirmed'>) => byAppAdmin && confirmed > 0

type WithoutId<B> = B extends unknown ? Omit<B, 'requestId'> : never
type CloseInput = WithoutId<ClassCancelBody>

/** 역할과 경우별 본문. 필요 없는 인원이나 사유는 키도 넣지 않는다. 넣으면 서버가 INVALID_INPUT으로 거절한다. */
export function closeInput(byAppAdmin: boolean, target: Pick<CloseTarget, 'confirmed' | 'waiting'>, reason: string): CloseInput {
  if (!byAppAdmin) return {}
  const { confirmed, waiting: expectedWaitingCount } = target
  if (!needsCloseReason(byAppAdmin, target)) return { expectedConfirmedCount: 0, expectedWaitingCount }
  return { expectedConfirmedCount: confirmed, expectedWaitingCount, reason }
}

/** 볼 권한이 있어 화면에 떠 있는 것만 다시 읽힌다. 확정 예약이 있던 회원의 상세도 바뀐다. */
export const CLOSE_REREADS: Command<ClassResult>['rereads'] = ['class', 'classRoster', 'classes', 'member']

/** 수업을 폐강한다. 예약과 대기가 모두 끝나고 되돌릴 수 없다. */
export function closeClass(centerId: string, { classId, title, startsAt }: CloseTarget, input: CloseInput): Command<ClassResult> {
  return {
    operation: 'cancel_class',
    centerId,
    input: { classId, ...input },
    confirm: 'x8',
    rereads: CLOSE_REREADS,
    label: { name: title ?? momentLabel(startsAt), done: CLOSED },
    send: (options, requestId) => cancelClass({ ...options, path: { centerId, classId }, body: { ...input, requestId } }),
  }
}

/**
 * 폐강 버튼에 보일 막힌 까닭. 모르는 것은 막지 않고 서버의 답으로 알린다.
 * 결과를 모르던 폐강도 다시 읽은 수업이 폐강돼 있으면 그 사실만 말한다.
 */
export function whyNotClose(cls: AdminClass | undefined, asOf: string | undefined, isLost: boolean): string | null {
  if (cls && cls.cancelledAt !== null) return '이미 폐강한 수업이에요.'
  if (isLost) return `${CLOSE_WORDS.unknown}. ${CLOSE_WORDS.doNotRepeat}`
  if (cls && asOf !== undefined && phaseOf(cls, asOf) === 'ended') {
    return '끝난 수업은 폐강할 수 없어요. 예약을 하나씩 대리 취소해 주세요.'
  }
  return null
}
