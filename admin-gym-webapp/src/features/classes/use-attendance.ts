import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { BookingResult, Roster, RosterEntry } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { useCenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { useCommands } from '@/command/command-store'
import { commandKey } from '@/command/command-target'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
import { dropCenterQueries, readAtOf } from '@/lib/query'
import { restartEntry, type ReturnTo } from '@/session/refresh'
import { attendanceInput, needsReason, saveAttendance, type AttendanceInput, type Mark } from './attendance-body'
import type { useClassDetail } from './classes-queries'

const WORDS = commandWords('저장')
const NOT_READ = '명단을 새로 읽지 못했어요.'

export type RosterReads = ReturnType<typeof useClassDetail>['reads']

/** 앱 관리자가 이미 체크한 값을 바꾸려고 연 사유 창. seen은 창을 연 때의 값이고 그대로 대조 값이 된다. */
export type Fix = {
  bookingId: string
  seen: Mark
  value: Mark
  /** 저장하지 않고 다시 받는 까닭. late는 첫 체크가 정정으로 바뀐 것, reason은 서버가 사유를 받지 않은 것이다. */
  why?: 'late' | 'reason'
}

/** 저장하지 않은 까닭. changed는 체크할 수 없게 된 예약, taken은 다른 사람이 먼저 체크한 것이다. */
export type RefusedWhy = 'changed' | 'taken'

/** 줄이 명단에 알리는 것. 줄이 명단에서 빠져도 알려야 하므로 줄 밖에 둔다. */
export type Tell = {
  refused: (bookingId: string, why: RefusedWhy) => void
  /** 저장하고 새 명단까지 읽었다. 이 줄의 앞선 거절은 더 알릴 것이 없다. */
  saved: (bookingId: string) => void
  /** 사유 창을 연다. 이미 열려 있으면 적던 것을 두려고 열지 않고 false를 준다. */
  fix: (fix: Fix) => boolean
}

/** 명단에서 빠진 사람의 출석을 저장하지 않았는지(not-saved), 저장됐는지 모르는지(unsure) */
export type Dropped = 'not-saved' | 'unsure'

/** 저장이 끝난 뒤 새로 읽은 명단을 기다린다. since보다 나중에 읽은 것만 바뀐 값이다. */
type Waiting = { why: 'done' | 'refused' | 'elsewhere'; since: number }

export type RowNote = { text: string; button?: { label: string; onPress: () => void; busy?: boolean } }

type Props = {
  entry: RosterEntry
  /** 명단에서 빠졌다. 보내던 것이 끝날 때까지만 남아 있다. */
  gone: boolean
  classId: string
  reads: RosterReads
  /** 권한이 없어 거절되면 본인과 소속을 다시 확인하고 갈 곳 */
  returnTo: ReturnTo
  tell: Tell
}

/**
 * 한 줄의 출석. 줄마다 하나씩 두어 저장 중, 거절, 결과 모름이 다른 줄과 섞이지 않는다.
 * 저장이 끝나도 명단을 새로 읽을 때까지 저장 중이다. 보낸 값을 성공한 값처럼 먼저 보이지 않는다.
 */
export function useAttendance({ entry, gone, classId, reads, returnTo, tell }: Props) {
  const { centerId, byAppAdmin } = useCenterScope()!
  const { bookingId, attendance } = entry
  const [waiting, setWaiting] = useState<Waiting | null>(null)
  const wait = useCallback(
    (why: Waiting['why']) => setWaiting({ why, since: readAtOf(centerId, 'classRoster', classId) }),
    [centerId, classId],
  )
  /** 마지막으로 보낸 것과 그때 보이던 값 */
  const sent = useRef<{ seen: Mark | null; input: AttendanceInput } | null>(null)
  const { state, run, reset } = useCommand<BookingResult>((_, { stay }) => {
    wait('done')
    stay()
  }, null)
  const check = useSuspendedCheck(state)

  const subject = { operation: 'set_attendance', centerId, input: { bookingId } } as const
  const block = useCommandBlock(subject)
  const saving = useSavingValue(commandKey(subject))
  /** 돌아가는 표시를 붙일 버튼. 저장이 끝나고 명단을 기다리는 동안에도 그대로다. */
  const [value, setValue] = useState<Mark | null>(null)
  if (saving && saving !== value) setValue(saving)

  const { reread, readAt, failed: readFailed, byHand } = reads
  const pending = waiting && readAt <= waiting.since ? waiting : null

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  useLeaveWhenDenied(handling === 'recheck-access', returnTo)

  // 거절은 공통 처리가 다시 읽지 않는다. 정지 때문이 아니면 명단과 수업을 함께 읽는다.
  const isRefused = handling === 'reread' ? check.result === 'active' : handling !== null && handling !== 'recheck-access'
  const handled = useRef<CommandState>(null)
  useLayoutEffect(() => {
    if (!isRefused || handled.current === state) return
    handled.current = state
    if (
      handling === 'fix-input' &&
      sent.current?.seen &&
      tell.fix({ bookingId, seen: sent.current.seen, value: sent.current.input.attendance, why: 'reason' })
    ) {
      reset()
      return
    }
    reread()
    wait('refused')
  }, [isRefused, handling, state, bookingId, reread, wait, reset, tell])

  // 떠났다 돌아온 화면에는 앞서 보낸 것의 막힘만 있다. 어떻게 끝났든 새로 읽은 뒤에 푼다.
  const elsewhere = block !== null && state.kind !== 'running' && state.kind !== 'unknown'
  const wasElsewhere = useRef(false)
  useLayoutEffect(() => {
    if (wasElsewhere.current && !elsewhere && block === null) {
      reread()
      wait('elsewhere')
    }
    wasElsewhere.current = elsewhere
  }, [elsewhere, block, reread, wait])

  // 거절된 까닭은 새로 읽은 값과 견주어야 안다. 한 번만 알린다.
  const told = useRef<Waiting>(null)
  useLayoutEffect(() => {
    if (!waiting || pending || told.current === waiting) return
    told.current = waiting
    if (waiting.why === 'done') tell.saved(bookingId)
    if (waiting.why !== 'refused' || handling !== 'reread' || !sent.current) return
    const { seen, input } = sent.current
    if (gone || attendance === seen) {
      tell.refused(bookingId, 'changed')
      return
    }
    // 앞 요청에 사유만 붙여 다시 보내지 않는다. 지금 값을 보이고 처음부터 새로 받는다.
    const isLateFix = byAppAdmin && seen === null && attendance && attendance !== input.attendance
    if (isLateFix && tell.fix({ bookingId, seen: attendance, value: input.attendance, why: 'late' })) return
    tell.refused(bookingId, 'taken')
  }, [waiting, pending, handling, gone, attendance, byAppAdmin, bookingId, tell])

  function send(seen: Mark | null, input: AttendanceInput) {
    sent.current = { seen, input }
    run(saveAttendance(centerId, entry, input))
  }
  /** 일시 장애 뒤에 같은 것을 그대로 다시 보낸다. */
  function retry() {
    if (sent.current) send(sent.current.seen, sent.current.input)
  }

  const isChecking = check.result === 'checking' && !check.rechecking
  const busy = state.kind === 'running' || block === 'running' || isChecking || (pending !== null && !readFailed)
  /** 결과를 모른 채 빠졌다고 알린 것을 손으로 다시 읽어 거뒀다. 거절과 달리 reset으로 풀리지 않는다. */
  const [unsureRead, setUnsureRead] = useState(false)
  let dropped: Dropped | null = null
  if (gone && !busy) {
    if (state.kind === 'rejected' || state.kind === 'busy') dropped = 'not-saved'
    else if (block === 'unknown' && !unsureRead) dropped = 'unsure'
  }

  // 손으로 다시 읽으면 앞의 안내를 거둔다. 저장 중이거나 결과를 모르는 것은 그대로 막혀 있다.
  // 거절된 까닭을 아직 확인하고 있으면 남긴다. 거두면 저장하지 않은 것을 알리지 못한다.
  const untold = useRef(false)
  useLayoutEffect(() => {
    untold.current = !dropped && (check.blocks || pending?.why === 'refused')
  })
  const [wasByHand, setWasByHand] = useState(byHand)
  if (byHand !== wasByHand) {
    setWasByHand(byHand)
    if (byHand && dropped === 'unsure') setUnsureRead(true)
  }
  useEffect(() => {
    if (byHand && !untold.current) reset()
  }, [byHand, reset])

  function rowNote(): RowNote | null {
    if (busy) return null
    if (block === 'unknown') {
      return { text: '저장됐는지 확인하지 못했어요. 다시 누르지 말고 명단을 다시 읽어 확인해 주세요.' }
    }
    if (pending) {
      const known = { done: '저장했지만 ', refused: `${WORDS.notDone} `, elsewhere: '' }[pending.why]
      return { text: known + NOT_READ, button: { label: '다시 읽기', onPress: reread } }
    }
    if (check.result && check.result !== 'active') {
      const notice = suspendedNotice(check, WORDS, { title: '', text: '' }, { noInput: true })
      return { text: noticeLine(notice)!, button: notice?.button }
    }
    if (state.kind === 'busy') {
      return { text: '저장하지 못했어요.', button: { label: '다시 시도', onPress: retry } }
    }
    return state.kind === 'rejected' ? { text: `${WORDS.notDone} 지금 값을 확인해 주세요.` } : null
  }

  return {
    /** 저장 중이거나, 저장한 뒤의 명단을 기다린다. */
    busy,
    value,
    /** 이 줄만의 까닭으로 누를 수 없다. 까닭은 note에 있다. */
    blocked: busy || block !== null || pending !== null || check.blocks,
    note: rowNote(),
    /** 정지됐는지 아직 모른다. 이 줄의 다른 변경도 막는다. */
    unsure: check.blocks,
    /** 저장하지 못했거나 결과를 모른 채 명단에서 빠졌다. 그 자리에 이름과 함께 알린다. */
    dropped,
    /** 앱 관리자가 이미 체크한 값을 바꾸려 하면 보내지 않고 사유 창을 연다. */
    press: (next: Mark) => {
      if (attendance && needsReason(byAppAdmin, attendance)) tell.fix({ bookingId, seen: attendance, value: next })
      else send(attendance, attendanceInput(byAppAdmin, attendance, next))
    },
    /** 사유 창의 실행. 창을 연 때의 값을 대조 값으로 보낸다. */
    correct: ({ seen, value }: Fix, reason: string) => send(seen, attendanceInput(byAppAdmin, seen, value, reason)),
  }
}

/** 보내고 있는 출석의 값. 떠났다 돌아온 화면에서도 안다. */
const useSavingValue = (key: string) =>
  useCommands(({ entries }) => {
    const command = entries.find((it) => it.key === key && it.phase === 'running')?.command
    return command?.operation === 'set_attendance' ? command.input.attendance : null
  })

type Saving = Pick<ReturnType<typeof useCommands.getState>, 'entries'>

/** 이 명단의 예약에 그 동작을 하나라도 보내고 있는지 */
const isRunning =
  (operation: 'set_attendance' | 'admin_cancel_booking') =>
  ({ entries }: Saving, centerId: string, { confirmed }: Pick<Roster, 'confirmed'>) =>
    entries.some(
      ({ phase, command }) =>
        phase === 'running' &&
        command.operation === operation &&
        command.centerId === centerId &&
        confirmed.some(({ bookingId }) => bookingId === command.input.bookingId),
    )

/** 출석을 저장하는 동안 대리 취소(4-2)와 폐강(4-3)을 막는다. */
export const isSavingAttendance = isRunning('set_attendance')

/** 예약을 대리 취소하는 동안 폐강(4-3)을 막는다. */
export const isCancellingBooking = isRunning('admin_cancel_booking')

/** 없는 예약이거나 권한이 없어졌다. 본인과 소속을 다시 확인하고 returnTo로 간다. */
function useLeaveWhenDenied(denied: boolean, returnTo: ReturnTo) {
  const latest = useRef(returnTo)
  useLayoutEffect(() => {
    latest.current = returnTo
  })
  useLayoutEffect(() => {
    if (!denied) return
    dropCenterQueries()
    restartEntry(latest.current)
  }, [denied])
}
