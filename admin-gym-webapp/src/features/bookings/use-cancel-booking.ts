import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { getCenterMember, listAdminClasses } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { BookingResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { allows } from '@/access/permissions'
import { useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { callApi } from '@/api/client'
import { errorHandling } from '@/api/errors'
import type { ApiResult } from '@/api/result'
import { commandWords } from '@/command/command-words'
import { useCommand, type CommandState } from '@/command/use-command'
import { dropCenterQueries, rereadQueries } from '@/lib/query'
import { restartEntry, type ReturnTo } from '@/session/refresh'
import { showToast } from '@/ui/show-toast'
import {
  cancelBooking,
  CANCELLED,
  CANCEL_REREADS,
  compareReview,
  findReview,
  type CancelTarget,
  type ClassTimes,
  type Review,
} from './cancel-review'

export const CANCEL_WORDS = commandWords('취소', { run: '예약 취소' })
const STALE = { title: '그사이 예약이 바뀌었어요', text: '취소하지 않았어요. 돌아가서 바뀐 예약을 확인해 주세요.' }

/** 창의 차례. command의 상태는 보낸 뒤의 것이고, 여기에는 보내기 전의 것이 있다. */
type Step =
  /** 창을 열고 회원을 읽는 중, 읽지 못함, 다시 읽는 중 */
  | 'reading'
  | 'failed'
  | 'retrying'
  | 'form'
  /** 보내기 직전에 한 번 더 읽는 중, 읽지 못해 보내지 않음 */
  | 'checking'
  | 'not-checked'
  /** 읽은 것이 누른 줄이나 창에 보인 것과 다르다. */
  | 'stale'

/** 보내지 않고 창에서 다시 받는 까닭. warning과 note는 보내기 직전에 달라진 것, reason은 서버가 사유를 받지 않은 것이다. */
export type AgainWhy = 'warning' | 'note' | 'reason'

type Asked = {
  target: CancelTarget
  step: Step
  review: Review | null
  times: ClassTimes | null
  /** 경고를 보고 "확인했어요"를 골랐다. */
  confirmed: boolean
  again: AgainWhy | null
  /** 폼을 새로 보인 횟수 */
  formNo: number
}

// 창이 견주는 값이라 그릴 때마다 새로 만들지 않는다.
const SHOWN: Partial<Record<Step, CommandState>> = {
  checking: { kind: 'running' },
  'not-checked': { kind: 'busy' },
  stale: { kind: 'rejected', code: 'STATE_CHANGED' },
}

const IDLE: CommandState = { kind: 'idle' }

const isDenied = (result: ApiResult<unknown>) =>
  result.kind === 'rejected' && errorHandling(result.code) === 'recheck-access'

/**
 * 대리 취소. 예약 줄이 모인 곳(명단, 회원 상세의 예약)에 하나 두고 창은 CancelBookingDialog로 그린다.
 * 줄이 사라지거나 바뀌어도 누른 때의 예약만 본다. 회원은 창을 열 때와 보내기 직전에 한 번씩 읽어 견주고, 그 답을
 * 기다리는 사이 화면을 떠났으면 보내지 않는다. returnTo는 권한이 없어 거절되면 다시 확인하고 갈 곳이다.
 */
export function useCancelBooking(returnTo: ReturnTo) {
  const center = useCenterScope()!
  const { centerId, byAppAdmin } = center
  const [open, setOpen] = useState(false)
  // 닫히는 동안에도 앞의 내용을 두려고 창이 닫혀도 비우지 않는다.
  const [asked, setAsked] = useState<Asked | null>(null)
  const patch = (change: Partial<Asked>) => setAsked((now) => now && { ...now, ...change })
  /** 폼을 처음 보이거나, 달라진 것을 보이고 다시 받는다. */
  const showForm = (change: Partial<Asked> = {}) =>
    setAsked((now) => now && { ...now, step: 'form', confirmed: false, formNo: now.formNo + 1, ...change })
  /** 창을 열거나 닫을 때마다 바뀐다. 앞에 보낸 조회의 답을 버린다. */
  const turn = useRef(0)
  /** 보내기 직전의 확인을 기다린다. 화면을 다시 그리기 전에 또 눌러도 하나만 간다. */
  const checking = useRef(false)
  /** 여는 버튼이 사라지거나 막히므로 창이 닫힌 뒤 초점을 상세의 제목에 둔다. */
  const toTitle = useRef(false)
  /** 취소를 마친 예약과 그때 */
  const [done, setDone] = useState<{ bookingId: string; at: number } | null>(null)

  function endTurn() {
    turn.current += 1
    checking.current = false
  }
  const onUnmount = useEffectEvent(endTurn)
  useEffect(() => () => onUnmount(), [])

  const { state, run, reset } = useCommand<BookingResult>(() => {
    if (asked) setDone({ bookingId: asked.target.bookingId, at: Date.now() })
    toTitle.current = true
    close()
    showToast(CANCELLED)
  }, null)
  const check = useSuspendedCheck(state)

  function close() {
    endTurn()
    setOpen(false)
  }

  /** 볼 수 없게 됐다. 본인과 소속을 다시 확인한다. */
  function leave() {
    endTurn()
    dropCenterQueries()
    restartEntry(returnTo)
  }

  /** 예약이 바뀌었다. 뒤의 화면을 다시 읽는다. */
  function reread() {
    toTitle.current = true
    rereadQueries(centerId, CANCEL_REREADS)
  }

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  /** 서버가 사유를 받지 않았다. 창에서 다시 받는다. */
  const noteRefused = handling === 'fix-input'
  const onSettled = useEffectEvent(() => {
    if (state.kind === 'unknown' || handling !== null) toTitle.current = !noteRefused
    if (handling === 'recheck-access') leave()
    else if (handling !== null && handling !== 'reread' && !noteRefused) reread()
  })
  useLayoutEffect(() => onSettled(), [state])

  // 정지 때문이 아니면 예약이 바뀐 것이다. 창을 닫은 뒤에 알았어도 다시 읽는다.
  const isChanged = check.result === 'active'
  const onChanged = useEffectEvent(reread)
  useLayoutEffect(() => {
    if (isChanged) onChanged()
  }, [isChanged])

  // 회원 정보와 끝난 뒤의 값이 섞이지 않게 화면의 캐시를 쓰지 않고 바로 읽는다.
  const readMember = (centerMemberId: string) =>
    callApi((options) => getCenterMember({ ...options, path: { centerId, centerMemberId } }), { dropOnCenterChange: true })

  async function compareFirst({ centerMemberId, bookingId, cancelReview }: CancelTarget) {
    const now = turn.current
    const result = await readMember(centerMemberId)
    if (turn.current !== now || result.kind === 'stale') return
    if (isDenied(result)) return leave()
    if (result.kind !== 'success') return patch({ step: 'failed' })
    const review = findReview(result.data, bookingId)
    if (review?.cancelReview === cancelReview) return showForm({ review })
    patch({ step: 'stale' })
    reread()
  }

  /** 안내에만 쓴다. 읽지 못하면 두 경우를 모두 적은 채로 둔다. */
  async function readTimes(classId: string) {
    const now = turn.current
    const result = await callApi(
      (options) => listAdminClasses({ ...options, path: { centerId }, query: { classIds: [classId] } }),
      { dropOnCenterChange: true },
    )
    if (turn.current !== now || result.kind !== 'success') return
    const [found] = result.data.classes
    if (found) patch({ times: { ...found, asOf: result.data.asOf } })
  }

  /** 창에 보일 것. 서버가 사유를 받지 않았으면 이제 꼭 있어야 한다. */
  const shown =
    asked?.review && noteRefused && asked.step === 'form'
      ? { ...asked, again: 'reason' as const, review: { ...asked.review, noteRequired: true } }
      : asked

  /** 줄의 "대리 취소"를 눌렀다. */
  function ask(target: CancelTarget) {
    endTurn()
    toTitle.current = false
    setAsked({ target, step: 'reading', review: null, times: null, confirmed: false, again: null, formNo: 0 })
    setOpen(true)
    void compareFirst(target)
    if (target.classId !== undefined && allows(center, 'schedule_read')) void readTimes(target.classId)
  }

  /** 회원을 한 번 더 읽어 창에 보인 것과 같을 때만 보낸다. note는 앞뒤 공백을 뺀 사유다. */
  async function send(note: string) {
    if (!asked?.review || checking.current || (asked.review.warningRequired && !asked.confirmed)) return
    const { target, review: seen } = asked
    checking.current = true
    const now = turn.current
    patch({ step: 'checking' })
    const result = await readMember(target.centerMemberId)
    if (turn.current !== now) return
    checking.current = false
    if (result.kind === 'stale') return
    if (isDenied(result)) return leave()
    if (result.kind !== 'success') return patch({ step: 'not-checked' })
    const review = findReview(result.data, target.bookingId)
    const compared = compareReview(seen, review, note)
    if (!review || compared === 'changed') {
      patch({ step: 'stale' })
      reread()
    } else if (compared === 'same') {
      patch({ step: 'form', review, again: null })
      run(cancelBooking(centerId, target, review, note))
    } else {
      reset()
      showForm({ review, again: compared })
    }
  }

  const notice = suspendedNotice(check, CANCEL_WORDS, STALE, { noInput: true })
  return {
    ask,
    /** 정지됐는지 아직 모른다. 여는 버튼과 같은 화면의 변경을 막고 창 밖에도 notice를 보인다. */
    unsure: check.blocks,
    notice,
    /** 취소를 마쳤지만 readAt에 읽은 것에는 아직 확정으로 남아 있다. */
    isGone: (bookingId: string, readAt: number) => done?.bookingId === bookingId && readAt < done.at,
    /** CancelBookingDialog에 그대로 준다. */
    dialog: {
      open,
      asked: shown,
      command: { state: (asked && SHOWN[asked.step]) ?? (noteRefused ? IDLE : state), reset },
      rejected: asked?.step === 'stale' ? STALE : notice,
      suspended: center.centerStatus === 'suspended',
      byAppAdmin,
      close,
      send,
      confirm: (confirmed: boolean) => patch({ confirmed }),
      retry: () => {
        if (!asked) return
        patch({ step: 'retrying' })
        void compareFirst(asked.target)
      },
      goesToTitle: () => toTitle.current,
    },
  }
}

export type CancelBooking = ReturnType<typeof useCancelBooking>
