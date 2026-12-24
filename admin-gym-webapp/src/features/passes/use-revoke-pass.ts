import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import type { PassResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { canWrite, useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { dropCenterQueries, rereadQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import { showToast } from '@/ui/show-toast'
import type { PassTarget } from './pass-facts'
import { REVOKED, REVOKE_REREADS, revoke } from './revoke-impact'

export const REVOKE = commandWords('회수')
const ALREADY = {
  title: '이미 회수된 수강권이에요',
  text: '다른 사람이 먼저 회수했어요. 돌아가면 수강권을 다시 읽어요.',
}
/** 정지도 아니고 다시 읽어도 회수돼 있지 않은 409 */
const CHANGED = { title: '잠시 문제가 생겼어요', text: `${REVOKE.notDone} 잠시 뒤 다시 시도해 주세요.` }

// 창이 견주는 값이라 그릴 때마다 새로 만들지 않는다.
const REFUSED: CommandState = { kind: 'rejected', code: 'STATE_CHANGED' }
const IDLE: CommandState = { kind: 'idle' }

type Props = {
  centerMemberId: string
  passId: string
  /** 지금 상세에 보이는 회원과 수강권. 다시 읽으면 새 값이 온다. 처음 읽는 동안과 찾지 못했을 때는 없다. */
  target: PassTarget | undefined
  /** 회원을 다시 읽는 중 */
  isReading: boolean
  /** 새로 읽지 못했다는 안내의 id. 새로 읽은 값이면 비운다. */
  staleId?: string
}

/**
 * 수강권 회수. 수강권마다 새로 만들어지는 상세에서 쓰고 창은 RevokePassDialog로 그린다.
 * 창은 누른 때의 수강권만 보고, 다시 읽은 것으로는 그사이 회수됐는지만 본다.
 */
export function useRevokePass({ centerMemberId, passId, target, isReading, staleId }: Props) {
  const center = useCenterScope()!
  const { centerId, byAppAdmin } = center
  const [open, setOpen] = useState(false)
  // 닫히는 동안에도 앞의 내용을 두려고 창이 닫혀도 비우지 않는다.
  const [asked, setAsked] = useState<PassTarget | null>(null)
  /** 여는 버튼이 사라지거나 막히므로 창이 닫힌 뒤 초점을 상세의 제목에 둔다. */
  const toTitle = useRef(false)
  const [lostId, unsureId] = [useId(), useId()]

  const { state, run, reset } = useCommand<PassResult>(() => {
    toTitle.current = true
    setOpen(false)
    showToast(REVOKED)
  }, null)
  const block = useCommandBlock({ operation: 'revoke_pass', centerId, input: { passId } })
  const check = useSuspendedCheck(state)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  /** 서버가 앱 관리자의 사유를 받지 않았다. 창에서 다시 받는다. */
  const reasonRefused = byAppAdmin && handling === 'fix-input'
  const onSettled = useEffectEvent(() => {
    if (state.kind !== 'unknown' && handling === null) return
    toTitle.current = !reasonRefused
    if (handling === 'recheck-access') {
      dropCenterQueries()
      restartEntry({
        path: `members/${centerMemberId}/passes/${passId}`,
        need: 'member_read',
        notice: '수강권을 회수하지 못해 권한을 다시 확인했어요',
        lost: { need: 'pass_read', path: `members/${centerMemberId}` },
      })
    } else if (!reasonRefused) {
      // 창이 열려 있는 동안 뒤의 화면을 미리 다시 읽는다. 회수됐는지는 revokedAt으로만 안다.
      rereadQueries(centerId, REVOKE_REREADS)
    }
  })
  useLayoutEffect(() => onSettled(), [state])

  const isRevoked = target !== undefined && target.pass.revokedAt !== null
  // 다 읽기 전에는 이미 회수된 것인지 모른다.
  const known = check.result === 'active' && isReading ? { ...check, result: 'checking' as const } : check
  const notice = isRevoked ? ALREADY : suspendedNotice(known, REVOKE, CHANGED, { noInput: true })
  const shown = isRevoked && (state.kind === 'idle' || state.kind === 'busy') ? REFUSED : reasonRefused ? IDLE : state

  const lost = block === 'unknown' && !isRevoked
  const blockedBy = !canWrite(center)
    ? SUSPENDED_NOTE_ID
    : lost
      ? lostId
      : check.blocks
        ? unsureId
        : staleId
  return {
    /** 여는 버튼에 준다. PC의 머리와 좁은 폭의 맨 아래에 하나씩 있다. */
    button: {
      busy: block === 'running',
      blockedBy,
      onPress: () => {
        if (!target) return
        toTitle.current = false
        setAsked(target)
        setOpen(true)
      },
    },
    /** 회수됐는지 모른다는 안내. 창이 열려 있으면 창이 말한다. */
    lostId: lost && !open ? lostId : undefined,
    /** 정지됐는지 모르는 채 창을 닫았다. 상세의 위쪽에서 다시 확인한다. */
    unsure: check.blocks && !open && !isRevoked && notice ? { id: unsureId, notice } : undefined,
    /** RevokePassDialog에 그대로 준다. */
    dialog: {
      open,
      asked,
      command: { state: shown, reset },
      rejected: notice,
      reasonRefused,
      byAppAdmin,
      close: () => setOpen(false),
      send: (reason: string) => {
        if (asked) run(revoke(centerId, asked, byAppAdmin ? reason : undefined))
      },
      goesToTitle: () => toTitle.current,
    },
  }
}

export type RevokePass = ReturnType<typeof useRevokePass>
