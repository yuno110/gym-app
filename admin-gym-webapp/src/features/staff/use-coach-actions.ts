import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import type { Coach, StaffIssued } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import type { Permission } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { dropUnknown, useCommands } from '@/command/command-store'
import { commandKey } from '@/command/command-target'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { dropCenterQueries, rereadQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import type { NoticeText } from '@/ui/CommandNotice'
import { showToast } from '@/ui/show-toast'
import { COACH_REREADS, coachCommand, DONE, needsReason, WORDS, type CoachAction } from './coach-body'
import type { CoachDraft } from './use-coach-draft'
import type { ShownPassword } from './use-issued-password'

const ACTIONS: readonly CoachAction[] = ['save', 'reset', 'deactivate', 'reactivate']
const OPERATIONS = {
  save: 'replace_coach_permissions',
  reset: 'reset_coach',
  deactivate: 'deactivate_coach',
  reactivate: 'reactivate_coach',
} as const

const CHANGED = {
  title: '그사이 코치 계정이 바뀌었어요',
  text: '바꾸지 않았어요. 돌아가면 코치 정보를 다시 읽어요.',
}
/** 화면의 검사는 지났지만 서버가 권한을 받지 않았다. */
const refused = (action: CoachAction): NoticeText => ({
  title: `${action === 'save' ? '저장' : '재활성화'}하지 못했어요`,
  text: '맡길 업무를 다시 확인해 주세요. 고른 업무는 그대로 있어요.',
})
/** 권한은 그대로인데 거절됐다. */
const DENIED: Record<CoachAction, string> = {
  save: '코치 권한을 저장하지 않았어요. 지금 코치 정보를 확인해 주세요.',
  reset: '비밀번호를 초기화하지 않았어요. 지금 코치 정보를 확인해 주세요.',
  deactivate: '코치 계정을 비활성화하지 않았어요. 지금 코치 정보를 확인해 주세요.',
  reactivate: '코치 계정을 재활성화하지 않았어요. 지금 코치 정보를 확인해 주세요.',
}

// 창이 견주는 값이라 그릴 때마다 새로 만들지 않는다.
const IDLE: CommandState = { kind: 'idle' }

/** 확인창을 연 때의 것. 뒤에서 코치를 다시 읽어도 창의 내용은 바뀌지 않는다. */
export type AskedCoach = { action: CoachAction; coach: Coach; picked: Permission[] }

type Props = {
  /** 지금 상세에 보이는 코치. 다시 읽으면 새 값이 온다. */
  coach: Coach
  draft: CoachDraft
  /** 코치를 다시 읽는 중 */
  isReading: boolean
  /** 새로 읽지 못했다는 안내의 id. 새로 읽은 값이면 비운다. */
  staleId?: string
  /** 방금 받은 임시 비밀번호를 창에 보인다. 받은 값이 든 묶음은 이 화면의 함수들이 오래 붙들므로 받지 않는다. */
  showPassword: ShownPassword['show']
}

/**
 * 코치 상세의 네 동작. 확인창은 하나이고 한 번에 하나만 한다. 하나가 처리 중이면 나머지도 누르지 못한다.
 * 모두 읽은 버전을 함께 보내므로, 결과를 모르던 것은 다시 읽은 버전이 그보다 오르면 더는 처리될 수 없다. 그때 다시 열어 준다.
 */
export function useCoachActions({ coach, draft, isReading, staleId, showPassword }: Props) {
  const center = useCenterScope()!
  const { centerId, byAppAdmin } = center
  const { accountId } = coach
  const [open, setOpen] = useState(false)
  // 닫히는 동안에도 앞의 내용을 두려고 창이 닫혀도 비우지 않는다.
  const [asked, setAsked] = useState<AskedCoach | null>(null)
  /** 여는 버튼이 사라지거나 막히므로 창이 닫힌 뒤 초점을 상세의 제목에 둔다. */
  const toTitle = useRef(false)
  const [unsureId, runningId, lostId] = [useId(), useId(), useId()]

  const { state, run, reset } = useCommand<StaffIssued>((result) => {
    const { action, coach } = asked!
    toTitle.current = true
    setOpen(false)
    if (action === 'save' || action === 'reactivate') draft.finish()
    if ('temporaryPassword' in result) {
      const issued = { loginId: coach.loginId, password: result.temporaryPassword }
      showPassword(issued, action === 'reset' ? 'reset' : 'reactivated')
    } else {
      // 초기화와 재활성화를 서버에 물어 알았으면 임시 비밀번호가 오지 않는다. 위쪽 안내가 초기화하라고 알린다.
      showToast(DONE[action])
    }
  }, null)
  const check = useSuspendedCheck(state)

  const blocks = {
    save: useBlock('save', centerId, coach),
    reset: useBlock('reset', centerId, coach),
    deactivate: useBlock('deactivate', centerId, coach),
    reactivate: useBlock('reactivate', centerId, coach),
  }
  const running = ACTIONS.find((action) => blocks[action] === 'running')

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const asksReason = asked !== null && needsReason(asked.action, byAppAdmin, asked.coach, asked.picked)
  /** 서버가 앱 관리자의 사유를 받지 않았다. 창에서 다시 받는다. */
  const reasonRefused = asksReason && handling === 'fix-input'
  const onSettled = useEffectEvent(() => {
    if (state.kind !== 'unknown' && handling === null) return
    toTitle.current = !reasonRefused
    if (handling === 'recheck-access') {
      dropCenterQueries()
      restartEntry({ path: `coaches/${accountId}`, need: 'head', notice: DENIED[asked!.action] })
    } else if (!reasonRefused) {
      // 창이 열려 있는 동안 뒤의 화면을 미리 다시 읽는다.
      rereadQueries(centerId, COACH_REREADS)
    }
  })
  useLayoutEffect(() => onSettled(), [state])

  // 다 읽기 전에는 코치가 바뀌었는지 모른다.
  const known = check.result === 'active' && isReading ? { ...check, result: 'checking' as const } : check
  const words = WORDS[asked?.action ?? 'save']
  const isSame = asked?.coach.version === coach.version && staleId === undefined
  const tryLater = { title: '잠시 문제가 생겼어요', text: `${words.notDone} 잠시 뒤 다시 시도해 주세요.` }
  const picks = asked?.action === 'save' || asked?.action === 'reactivate'
  const notice =
    suspendedNotice(known, words, isSame ? tryLater : CHANGED, { noInput: !draft.dirty }) ??
    (handling === 'fix-input' && picks ? refused(asked.action) : undefined)

  const isLost = (action: CoachAction) => blocks[action] === 'unknown' && !(open && asked?.action === action)
  const submit: CoachAction = coach.active ? 'save' : 'reactivate'
  return {
    writable: canWrite(center),
    /** 처리 중인 동작. 떠났다 돌아와도 안다. */
    running,
    runningId,
    /** 결과를 모르는지. 창이 열려 있으면 창이 말한다. */
    isLost,
    /** 결과를 모르던 것이 이미 끝났고, 이것 때문인지는 모르지만 계정이 바뀌었다. */
    isOver: (action: CoachAction) => blocks[action] === 'over',
    /** 저장이나 재활성화의 결과를 모른다는 위쪽 안내 */
    lostId,
    /** 정지됐는지 모르는 채 창을 닫았다. 상세의 위쪽에서 다시 확인한다. */
    unsure: check.blocks && !open && notice ? { id: unsureId, notice } : undefined,
    /** 동작을 막는 까닭이 있는 곳의 id. ownId는 결과를 모른다는 그 동작의 안내다. */
    blockedBy: (action: CoachAction, ownId: string) =>
      !canWrite(center)
        ? SUSPENDED_NOTE_ID
        : blocks[action] === 'unknown'
          ? ownId
          : check.blocks
            ? unsureId
            : running
              ? runningId
              : staleId,
    submit,
    ask: (action: CoachAction) => {
      toTitle.current = false
      setAsked({ action, coach, picked: draft.picked })
      setOpen(true)
    },
    /** CoachActionDialog에 그대로 준다. */
    dialog: {
      open,
      asked,
      words,
      command: { state: reasonRefused ? IDLE : state, reset },
      rejected: notice,
      asksReason,
      reasonRefused,
      close: () => setOpen(false),
      send: (reason: string) => {
        if (!asked) return
        const { action } = asked
        if (blocks[action] === 'over') dropUnknown(subjectOf(action, centerId, accountId))
        run(coachCommand(centerId, action, { ...asked, reason: asksReason ? reason : undefined }))
      },
      goesToTitle: () => toTitle.current,
    },
  }
}

const subjectOf = (action: CoachAction, centerId: string, accountId: string) =>
  ({ operation: OPERATIONS[action], centerId, input: { accountId } }) as const

/** useCommandBlock에, 결과를 모르던 것이 보낸 버전보다 지금 버전이 올랐으면 over를 더한다. */
function useBlock(action: CoachAction, centerId: string, { accountId, version }: Coach) {
  const subject = subjectOf(action, centerId, accountId)
  const block = useCommandBlock(subject)
  const key = commandKey(subject)
  const sentVersion = useCommands(({ entries }) => {
    const input = entries.find((it) => it.key === key && it.phase === 'unknown')?.command.input
    return input && 'expectedVersion' in input ? Number(input.expectedVersion) : null
  })
  return block === 'unknown' && sentVersion !== null && version > sentVersion ? 'over' : block
}

export type CoachActions = ReturnType<typeof useCoachActions>
