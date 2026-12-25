import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import type { HoldResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { useCommands } from '@/command/command-store'
import { commandKey } from '@/command/command-target'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { askToLeave } from '@/forms/leave-state'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { dropCenterQueries, rereadQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import type { NoticeText } from '@/ui/CommandNotice'
import { showToast } from '@/ui/show-toast'
import { createHold, HELD, HOLD_REREADS, lostPeriodLine, whyNoHold, type HoldForm, type HoldRequest } from './hold-form'
import type { PassTarget } from './pass-facts'

export const HOLD = commandWords('신청')

/** 홀딩 신청에만 있는 거절. 하나를 고쳐도 다른 까닭으로 다시 거절될 수 있어, 모두 확인했다고 하지 않는다. */
const REJECTED: Record<string, NoticeText> = {
  HOLD_LIMIT_EXCEEDED: {
    title: '남은 홀딩이 부족해요',
    text: `${HOLD.notDone} 그사이 남은 일수나 횟수가 줄었어요. 돌아가면 수강권을 다시 읽어요.`,
  },
  HOLD_CONFLICT: {
    title: '이 기간에는 홀딩할 수 없어요',
    text: '홀딩 기간에 예약이나 대기가 있거나 다른 홀딩이 있어요. 예약을 자동으로 취소하지 않아요. 먼저 취소하거나 기간을 바꿔 주세요.',
  },
  PASS_REVOKED: {
    title: '이미 회수된 수강권이에요',
    text: `${HOLD.notDone} 회수된 수강권은 홀딩할 수 없어요. 돌아가면 수강권을 다시 읽어요.`,
  },
}
/** 화면의 검사는 지났지만 서버가 기간을 받지 않았다. */
const REFUSED = { title: '신청하지 못했어요', text: '기간을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.' }
const CHANGED = {
  title: '그사이 수강권이나 회원 상태가 바뀌었어요',
  text: `${HOLD.notDone} 돌아가서 다시 확인해 주세요.`,
}

type Props = {
  centerMemberId: string
  passId: string
  /** 지금 상세에 보이는 회원과 수강권. 다시 읽으면 새 값이 온다. */
  target: PassTarget | undefined
  /** 회원을 다시 읽는 중 */
  isReading: boolean
  /** 새로 읽지 못했다는 안내의 id. 새로 읽은 값이면 비운다. */
  staleId?: string
  /** 이 수강권의 회수가 처리 중이거나, 거절된 뒤 정지됐는지 모른다. 그 까닭이 있는 곳의 id와 입력의 실행 줄에 보일 글 */
  other?: { id: string; text?: string }
}

/**
 * 회원 대신 홀딩 신청. 수강권마다 새로 만들어지는 상세에서 쓴다. 입력은 HoldForm, 확인창은 HoldPassDialog로 그린다.
 * 적던 기간은 입력이 열려 있는 동안만 있다. 다시 읽은 수강권에 신청할 수 없으면 입력을 닫고 까닭을 보인다.
 */
export function useHoldPass({ centerMemberId, passId, target, isReading, staleId, other }: Props) {
  const center = useCenterScope()!
  const { centerId } = center
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  // 닫히는 동안에도 앞의 내용을 두려고 창이 닫혀도 비우지 않는다.
  const [asked, setAsked] = useState<HoldRequest | null>(null)
  const [openerId, lostId, unsureId, whyId] = [useId(), useId(), useId(), useId()]
  const formRef = useRef<HTMLFormElement>(null)
  /** 거절된 뒤 창을 닫으면 고칠 시작일로 간다. */
  const toStart = useRef(false)
  /** 창을 닫은 때 다시 읽는 중이라 칸이 막혀 있었다. 다 읽으면 간다. */
  const waitsToStart = useRef(false)

  /** 취소로 닫으면 다시 나온 여는 버튼으로 간다. */
  const toOpener = useRef(false)

  const { state, run, reset } = useCommand<HoldResult>(() => {
    setAsking(false)
    setOpen(false)
    showToast(HELD)
  }, asked?.form ?? null)
  const subject = { operation: 'admin_create_hold', centerId, input: { passId } } as const
  const block = useCommandBlock(subject)
  const lostPeriod = useLostPeriod(commandKey(subject))
  const check = useSuspendedCheck(state)

  const canHold = target?.member.status === 'active' && allows(center, 'pass_manage')
  const why = target && whyNoHold(target)
  const lost = block === 'unknown'
  // 적는 사이 신청할 수 없게 됐으면 닫는다. 까닭이 사라져도 저절로 다시 열리지 않는다.
  if (open && target && (!canHold || why || lost)) setOpen(false)

  const code = state.kind === 'rejected' ? state.code : null
  const handling = code === null ? null : errorHandling(code)
  const onSettled = useEffectEvent(() => {
    if (code === null) return
    if (handling === 'recheck-access') {
      dropCenterQueries()
      restartEntry({
        path: `members/${centerMemberId}/passes/${passId}`,
        need: 'member_read',
        notice: '홀딩을 신청하지 못해 권한을 다시 확인했어요',
        lost: { need: 'pass_read', path: `members/${centerMemberId}` },
      })
      return
    }
    toStart.current = true
    // 창이 열려 있는 동안 뒤의 화면을 미리 다시 읽는다.
    rereadQueries(centerId, HOLD_REREADS)
  })
  useLayoutEffect(() => onSettled(), [state])

  const startField = () => formRef.current?.querySelector('input') ?? null
  useEffect(() => {
    if (isReading || !waitsToStart.current) return
    waitsToStart.current = false
    // 그사이 다른 곳으로 갔으면 그대로 둔다.
    if (document.activeElement?.matches('body, h2')) startField()?.focus()
  }, [isReading])

  const rejected =
    code !== null && Object.hasOwn(REJECTED, code)
      ? REJECTED[code]
      : handling === 'fix-input'
        ? REFUSED
        : suspendedNotice(check, HOLD, CHANGED)

  useEffect(() => {
    if (open || !toOpener.current) return
    toOpener.current = false
    document.getElementById(openerId)?.focus()
  }, [open, openerId])

  const writable = canWrite(center)
  /** 위쪽 안내가 화면 밖일 때도 신청을 막은 까닭이 보이게 입력의 실행 줄에 둔다. 정지는 상단 안내가 늘 말한다. */
  const note = check.blocks ? rejected?.title : (other?.text ?? (staleId && '수강권을 불러오지 못했어요'))
  return {
    /** 여는 버튼을 보이는지. 등록된 회원의 수강권이고 수강권을 관리할 수 있을 때다. */
    canHold,
    isOpen: open,
    openerId,
    busy: block === 'running',
    /** 신청을 막는 까닭이 있는 곳의 id. 여는 버튼과 입력의 신청 버튼이 함께 쓴다. */
    blockedBy: !writable ? SUSPENDED_NOTE_ID : lost ? lostId : check.blocks ? unsureId : why ? whyId : (other?.id ?? staleId),
    /** 여는 버튼 아래의 까닭. 정지와 결과 모름은 위쪽 안내가 말한다. */
    why: canHold && writable && !lost && why ? { id: whyId, text: why } : undefined,
    /** 신청됐는지 모른다는 안내. 창이 열려 있으면 창이 말한다. */
    lost: lost && !asking ? { id: lostId, period: lostPeriod } : undefined,
    /** 정지됐는지 모르는 채 창을 닫았다. 상세의 위쪽에서 다시 확인한다. */
    unsure: check.blocks && !asking && rejected ? { id: unsureId, notice: rejected } : undefined,
    onOpen: () => {
      toOpener.current = false
      setOpen(true)
    },
    /** 적던 것이 있으면 먼저 묻고 입력을 닫는다. */
    onCancel: () =>
      askToLeave(() => {
        toOpener.current = true
        setOpen(false)
      }),
    /** 다른 탭을 보러 간다. 적던 것이 있으면 먼저 묻는다. */
    leaveTo: (go: () => void) =>
      askToLeave(() => {
        setOpen(false)
        go()
      }),
    form: {
      ref: formRef,
      sending: state.kind === 'running',
      note: writable && !asking ? note : undefined,
      ask: (form: HoldForm) => {
        if (!target) return
        toStart.current = false
        setAsked({ ...target, form })
        setAsking(true)
      },
    },
    /** HoldPassDialog에 그대로 준다. */
    dialog: {
      open: asking,
      asked,
      command: { state, reset },
      rejected,
      suspended: center.centerStatus === 'suspended',
      seesHistory: allows(center, 'history_read'),
      close: () => setAsking(false),
      send: () => {
        if (asked) run(createHold(centerId, asked))
      },
      /** 창이 닫힌 뒤 초점을 둘 곳. 없으면 상세의 제목이고, true면 창을 연 버튼이다. */
      goesTo: () => {
        if (!formRef.current) return null
        // 정지됐는지 다시 확인할 안내는 위쪽에 있다.
        if (check.blocks) return null
        if (!toStart.current) return true
        waitsToStart.current = isReading
        return isReading ? null : startField()
      },
    },
  }
}

/** 결과를 모르는 신청의 기간. 다른 화면에 다녀와도 안다. */
const useLostPeriod = (key: string) =>
  useCommands(({ entries }) => {
    const command = entries.find((it) => it.key === key && it.phase === 'unknown')?.command
    return command?.operation === 'admin_create_hold' ? lostPeriodLine(command.input) : null
  })

export type HoldPass = ReturnType<typeof useHoldPass>
