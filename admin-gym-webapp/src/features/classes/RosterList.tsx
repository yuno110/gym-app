import { UserRound } from 'lucide-react'
import { useId, useMemo, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router'
import type { Roster, RosterEntry } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { useCommands } from '@/command/command-store'
import { commandWords } from '@/command/command-words'
import { useCommandBlock } from '@/command/use-command'
import { CancelBookingDialog } from '@/features/bookings/CancelBookingDialog'
import { CancelButton } from '@/features/bookings/CancelButton'
import { CancelLost, CancelUnsure } from '@/features/bookings/CancelNotes'
import { useCancelBooking } from '@/features/bookings/use-cancel-booking'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { ExpandButton } from '@/ui/ExpandButton'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { StateBlock } from '@/ui/StateBlock'
import { canCheckAt, MARK_NAMES, type Mark } from './attendance-body'
import { AttendanceButtons } from './AttendanceButtons'
import { peopleLabel, showsWaiting, type AdminClass } from './class-phase'
import { useSteadyPress } from './steady-press'
import { isSavingAttendance, useAttendance, type Dropped, type Fix, type RefusedWhy, type RosterReads, type Tell } from './use-attendance'

const MARKS = {
  present: { sign: '●', name: '출석', tone: 'text-gym-success' },
  absent: { sign: '✕', name: '결석', tone: 'text-gym-warn' },
  none: { sign: '○', name: '확인 전', tone: 'text-gym-mark-reserved' },
}
const markOf = ({ attendance }: RosterEntry) => MARKS[attendance ?? 'none']

const REFUSED: Record<RefusedWhy, { title: string; text: string }> = {
  changed: { title: '지금은 체크할 수 없는 예약이에요', text: '그사이 예약이 바뀌어 명단을 다시 읽었어요.' },
  taken: {
    title: '그사이 출석이 바뀌었어요',
    text: '다른 사람이 먼저 체크해 명단을 다시 읽었어요. 지금 값을 확인해 주세요.',
  },
}

/** 명단에서 빠진 사람의 자리에 남기는 말 */
const DROPPED: Record<Dropped, string> = {
  'not-saved': '출석을 저장하지 않았어요.',
  unsure: '출석이 저장됐는지 확인하지 못했어요.',
}

const CANCEL_DENIED = '예약을 취소하지 못해 권한을 다시 확인했어요'

type Props = {
  roster: Roster
  /** 수업 정보를 읽지 못했으면 없다. 그때도 명단은 쓸 수 있다. */
  cls?: AdminClass
  /** 서버가 수업 정보를 조회한 시각. 모르면 출석 버튼을 켜 둔다. */
  asOf?: string
  reads: RosterReads
  /** 새로 읽지 못했다는 안내의 id */
  staleId: string
  /** 상세의 제목. 취소한 줄이 사라지면 초점을 받는다. */
  titleRef: RefObject<HTMLElement | null>
  /** 보던 날짜와 보기. 거절돼 화면을 다시 열 때 이어 간다. */
  search: string
  /** 회원 상세의 앞 주소. 회원 조회 권한이 없으면 비운다. */
  membersPath?: string
}

/** 확정 명단과 대기 명단. 순서는 서버가 준 그대로다. */
export function RosterList({ roster, cls, asOf, reads, staleId, titleRef, search, membersPath }: Props) {
  const { confirmed, waiting } = roster
  const [opened, setOpened] = useState<string | null>(null)
  const [beforeId, savingId, unsureId] = [useId(), useId(), useId()]
  const center = useCenterScope()!
  const cancelled = cls !== undefined && cls.cancelledAt !== null
  const canMark = allows(center, 'attendance_write') && !cancelled
  const started = canCheckAt(roster, asOf)

  const cancel = useCancelBooking({
    path: `classes/${roster.classId}${search}`,
    need: 'schedule_read',
    notice: CANCEL_DENIED,
  })
  // 취소할 예약은 회원을 읽어 견준다. 서버는 예약 관리를 회원 조회와 함께만 준다.
  const canCancel = allows(center, 'booking_manage', 'member_read') && !cancelled
  const isSaving = useCommands((commands) => isSavingAttendance(commands, center.centerId, roster))
  /** 출석과 대리 취소가 함께 막힌 까닭 */
  const allBlockedBy = !canWrite(center) ? SUSPENDED_NOTE_ID : reads.failed ? staleId : cancel.unsure ? unsureId : undefined
  const blockedBy = allBlockedBy ?? (started ? undefined : beforeId)
  const cancelBlockedBy = allBlockedBy ?? (isSaving ? savingId : undefined)

  /** 저장하지 않은 줄마다의 까닭. 그 줄을 다시 저장하면 빠진다. */
  const [refused, setRefused] = useState<ReadonlyMap<string, RefusedWhy>>(new Map())
  const whys = new Set(refused.values())
  const [fix, setFix] = useState<Fix | null>(null)
  /** 사유 창이 열려 있는지. 두 줄이 한꺼번에 열려고 해도 먼저 연 것을 안다. */
  const fixing = useRef(false)
  const tell = useMemo<Tell>(
    () => ({
      refused: (bookingId, why) => setRefused((now) => new Map(now).set(bookingId, why)),
      saved: (bookingId) =>
        setRefused((now) => (now.has(bookingId) ? new Map([...now].filter(([id]) => id !== bookingId)) : now)),
      fix: (next) => {
        if (fixing.current) return false
        fixing.current = true
        setFix(next)
        return true
      },
    }),
    [],
  )
  // 손으로 다시 읽기 시작할 때만 거둔다. 읽는 사이에 새로 알게 된 거절은 남긴다.
  const [wasByHand, setWasByHand] = useState(reads.byHand)
  if (reads.byHand !== wasByHand) {
    setWasByHand(reads.byHand)
    if (reads.byHand) setRefused(new Map())
  }

  // 저장하는 사이 명단에서 빠진 줄도 제자리에 남겨 결과를 받는다. 저장하지 못했거나 결과를 모를 때만 그 자리에 알린다.
  const [known, setKnown] = useState(confirmed)
  const rows = keepPlaces(known, confirmed)
  if (rows.length !== known.length || rows.some((it, index) => it !== known[index])) setKnown(rows)

  const list = useRef<HTMLUListElement>(null)
  const steady = useSteadyPress(list)
  const people = cls && !cancelled ? peopleLabel(confirmed.length, cls.capacity) : confirmed.length > 0 && `${confirmed.length}명`
  const isFull = cls !== undefined && !cancelled && confirmed.length >= cls.capacity
  return (
    <Panel
      title="확정 명단"
      rows
      aria-label="명단"
      headClassName="max-sm:mb-gym-12 max-sm:min-h-0"
      count={people && <strong className={cn(isFull && 'text-gym-warn')}>{people}</strong>}
      aside={confirmed.length > 0 && <Tally confirmed={confirmed} />}
    >
      <CancelUnsure id={unsureId} cancel={cancel} className="mb-gym-12" />
      {canCancel && isSaving && (
        <p id={savingId} className="sr-only">
          출석을 저장하는 동안에는 대리 취소와 폐강을 할 수 없어요.
        </p>
      )}
      {canMark && (
        <div className="flex flex-col gap-gym-12 not-empty:mb-gym-12">
          {(['changed', 'taken'] as const).map(
            (why) =>
              whys.has(why) && (
                <Notice key={why} tone="warn" title={REFUSED[why].title}>
                  <p>{REFUSED[why].text}</p>
                </Notice>
              ),
          )}
          {!started && confirmed.length > 0 && (
            <Notice id={beforeId} title="수업이 시작한 뒤에 출석을 체크할 수 있어요">
              <p>시작했다면 다시 읽어 주세요.</p>
            </Notice>
          )}
        </div>
      )}
      {confirmed.length === 0 && (
        <StateBlock kind="empty" icon={UserRound} title={cancelled ? '폐강해서 예약이 모두 취소됐어요' : '확정 예약이 없어요'} />
      )}
      <ul
        ref={list}
        {...steady}
        className={cn(
          'empty:hidden max-sm:grid max-sm:gap-gym-8 sm:border-b sm:border-gym-line',
          // 빠진 사람만 남으면 빈 명단의 카드 아래에 온다.
          confirmed.length === 0 && 'max-sm:mt-gym-8',
        )}
      >
        {rows.map((entry) => (
          <Attendee
            key={entry.bookingId}
            entry={entry}
            gone={!confirmed.includes(entry)}
            classId={roster.classId}
            memberPath={membersPath && `${membersPath}/${entry.centerMemberId}`}
            open={opened === entry.bookingId}
            onToggle={() => setOpened(opened === entry.bookingId ? null : entry.bookingId)}
            canMark={canMark}
            blockedBy={blockedBy}
            onCancel={
              canCancel && entry.cancelReview !== undefined
                ? () => cancel.ask({ ...entry, cancelReview: entry.cancelReview!, classId: roster.classId })
                : undefined
            }
            cancelBlockedBy={cancelBlockedBy}
            cancelDone={cancel.isGone(entry.bookingId, reads.readAt)}
            reads={reads}
            search={search}
            tell={tell}
            fix={fix?.bookingId === entry.bookingId ? fix : null}
            onFixClose={() => {
              fixing.current = false
              setFix(null)
            }}
          />
        ))}
      </ul>
      <CancelBookingDialog dialog={cancel.dialog} titleRef={titleRef} />
      {!cancelled && showsWaiting(waiting.length, cls?.waitCapacity ?? 0) && (
        <div className="max-sm:mt-gym-16 sm:min-h-14 sm:pt-gym-16 sm:pb-gym-8">
          <div className="flex items-baseline gap-gym-8">
            <h3 className="text-gym-heading-17 font-extrabold">대기 명단</h3>
            <span className="text-gym-muted">
              {cls ? peopleLabel(waiting.length, cls.waitCapacity) : `${waiting.length}명`}
            </span>
          </div>
          {waiting.length > 0 && (
            <ol className="grid max-sm:mt-gym-8 max-sm:gap-gym-8 sm:mt-gym-4">
              {/* waitNo는 건너뛸 수 있는 서버의 비교값이라 보이지 않는다. 순서는 배열의 자리다. */}
              {waiting.map(({ bookingId, name }, index) => (
                <li
                  key={bookingId}
                  className="flex min-h-10 items-center gap-gym-12 max-sm:min-h-12 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:px-gym-16"
                >
                  <span className="text-gym-muted">{index + 1}</span>
                  <span className="min-w-0 text-gym-body-16 font-bold">{name}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Panel>
  )
}

/** 새 명단의 순서에, 앞서 있다가 빠진 줄을 바로 앞줄 다음에 끼운다. */
function keepPlaces(known: RosterEntry[], confirmed: RosterEntry[]): RosterEntry[] {
  const rows = [...confirmed]
  const placeOf = (entry?: RosterEntry) => rows.findIndex(({ bookingId }) => bookingId === entry?.bookingId)
  known.forEach((entry, index) => {
    if (placeOf(entry) < 0) rows.splice(placeOf(known[index - 1]) + 1, 0, entry)
  })
  return rows
}

function Tally({ confirmed }: Pick<Roster, 'confirmed'>) {
  return (
    <ul
      aria-label="출석 현황"
      className="flex flex-wrap gap-x-gym-16 gap-y-gym-4 text-gym-label-14 font-bold max-sm:basis-full max-sm:justify-between max-sm:gap-x-gym-8"
    >
      {Object.values(MARKS).map((mark) => (
        <li key={mark.name} className={cn('whitespace-nowrap', mark.tone)}>
          <span aria-hidden="true">{mark.sign}</span> {mark.name}{' '}
          <strong className="font-semibold text-gym-text">
            {confirmed.filter((entry) => markOf(entry) === mark).length}명
          </strong>
        </li>
      ))}
    </ul>
  )
}

type AttendeeProps = {
  entry: RosterEntry
  /** 명단에서 빠졌다. 저장하지 못했거나 결과를 모른다고 알릴 때만 그린다. */
  gone: boolean
  classId: string
  memberPath?: string
  open: boolean
  onToggle: () => void
  /** 출석 체크 권한이 있다. 없으면 상태를 글자로만 보인다. */
  canMark: boolean
  /** 모든 줄이 함께 막힌 까닭이 있는 곳의 id */
  blockedBy?: string
  /** 대리 취소를 누를 때. 예약 관리 권한이 없으면 비운다. */
  onCancel?: () => void
  /** 모든 줄의 대리 취소가 함께 막힌 까닭이 있는 곳의 id */
  cancelBlockedBy?: string
  /** 취소를 마쳤고 새 명단을 기다린다. */
  cancelDone: boolean
  reads: RosterReads
  search: string
  tell: Tell
  /** 이 줄의 사유 창이 열려 있다. */
  fix: Fix | null
  onFixClose: () => void
}

const ROW_LOOK =
  'flex min-h-15.5 items-center py-gym-8 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:pr-gym-12 max-sm:pl-gym-16 sm:min-h-gym-row-min sm:border-t sm:border-gym-line'

/** 참석자 한 명. 휴대폰에서는 카드이고, 할 일이 있으면 이름을 눌러 펼친다. */
function Attendee(props: AttendeeProps) {
  const { entry, gone, classId, memberPath, open, onToggle, canMark, blockedBy, reads, search, tell, fix, onFixClose } = props
  const { onCancel, cancelBlockedBy, cancelDone } = props
  const { name, waitNo, attendance, bookingId } = entry
  const [noteId, cancelId, lostId] = [useId(), useId(), useId()]
  const buttons = useRef<HTMLDivElement>(null)
  const returnTo = {
    path: `classes/${classId}${search}`,
    need: 'schedule_read',
    notice: '출석을 저장하지 못해 권한을 다시 확인했어요',
  } as const
  const { busy, value, blocked, note, unsure, dropped, press, correct } = useAttendance({ entry, gone, classId, reads, returnTo, tell })
  const mark = markOf(entry)
  const { centerId } = useCenterScope()!
  const cancelBlock = useCommandBlock({ operation: 'admin_cancel_booking', centerId, input: { bookingId } })
  /** 취소하는 동안에는 이 줄의 출석도 받지 않는다. 결과를 모르면 대리 취소만 막는다. */
  const cancelling = cancelBlock === 'running' || cancelDone

  function pressNote(onPress: () => void) {
    // 누른 버튼이 사라지므로 초점을 그 값의 출석 버튼에 둔다.
    buttons.current?.querySelectorAll('button')[value === 'absent' ? 1 : 0]?.focus()
    onPress()
  }

  return (
    <>
      {!gone && (
        <li className={cn(ROW_LOOK, 'flex-wrap gap-x-gym-8')}>
          <div className="min-w-0 flex-1 sm:pt-gym-2">
            {memberPath ? (
              <>
                <Link
                  to={memberPath}
                  // 줄의 높이는 그대로 두고 누르는 영역만 44px로 넓힌다.
                  className="relative inline-block text-gym-body-16 font-bold after:absolute after:inset-x-0 after:top-1/2 after:h-gym-touch-min after:-translate-y-1/2 hover:underline max-sm:hidden"
                >
                  {name}
                </Link>
                <ExpandButton name={name} open={open} onToggle={onToggle} />
              </>
            ) : (
              <p className="text-gym-body-16 font-bold max-sm:py-gym-10">{name}</p>
            )}
            {waitNo !== null && (
              <p className="text-gym-small-13 text-gym-muted max-sm:-mt-gym-10 max-sm:pb-1.25">대기에서 확정</p>
            )}
          </div>
          {canMark ? (
            <AttendanceButtons
              ref={buttons}
              name={name}
              now={attendance}
              saving={busy ? value : null}
              blocked={blocked || blockedBy !== undefined || cancelling}
              blockedBy={blockedBy ?? (note ? noteId : cancelling ? cancelId : undefined)}
              onPress={press}
            />
          ) : (
            <p className={cn('text-gym-label-14 font-bold whitespace-nowrap', mark.tone)}>
              <span aria-hidden="true">{mark.sign}</span> {mark.name}
            </p>
          )}
          {memberPath && (
            <div
              className={cn(
                'flex sm:flex-none sm:justify-end',
                onCancel ? 'sm:w-25 lg:max-xl:w-21' : 'sm:hidden',
                open
                  ? 'max-sm:mt-gym-10 max-sm:basis-full max-sm:justify-between max-sm:gap-gym-8 max-sm:border-t max-sm:border-gym-line max-sm:pt-gym-12 max-sm:pb-gym-4'
                  : 'max-sm:hidden',
              )}
            >
              <ActionLink to={memberPath} aria-label={`${name} 회원 보기`} className="sm:hidden">
                회원 보기
              </ActionLink>
              {onCancel && (
                <CancelButton
                  id={cancelId}
                  subject={name}
                  busy={cancelling}
                  blockedBy={cancelBlockedBy ?? (cancelBlock === 'unknown' ? lostId : unsure ? noteId : undefined)}
                  onPress={onCancel}
                />
              )}
            </div>
          )}
          {onCancel && cancelBlock === 'unknown' && <CancelLost id={lostId} className="basis-full pt-gym-8 pb-gym-4" />}
          {canMark && note && (
            <div
              role="alert"
              data-attendance
              className="flex basis-full items-center justify-between gap-gym-12 pt-gym-8 pb-gym-4 text-gym-label-14 font-semibold text-gym-warn"
            >
              <p id={noteId}>{note.text}</p>
              {note.button && (
                <ActionButton
                  busy={note.button.busy}
                  aria-label={`${name} 출석 ${note.button.label}`}
                  onClick={() => pressNote(note.button!.onPress)}
                  className="shrink-0"
                >
                  {note.button.label}
                </ActionButton>
              )}
            </div>
          )}
        </li>
      )}
      {dropped && (
        // 줄과 같은 높이라 아래 줄이 움직이지 않는다. 인원에는 세지 않는다.
        <li className={ROW_LOOK}>
          <p role="alert" className="text-gym-label-14 font-semibold text-gym-warn">
            {name} 님은 명단에서 빠졌어요. {DROPPED[dropped]}
          </p>
        </li>
      )}
      <FixDialog
        name={name}
        fix={fix}
        onClose={onFixClose}
        onRun={(reason) => {
          onFixClose()
          correct(fix!, reason)
        }}
      />
    </>
  )
}

const FIX_WORDS = commandWords('저장', { run: '바꾸기' })
/** 창은 사유만 받는다. 실행하면 바로 닫히고 저장 중과 결과는 그 줄에 나온다. */
const NOT_SENT = { state: { kind: 'idle' }, reset: () => {} } as const
const WHY = {
  late: {
    title: '그사이 다른 사람이 출석을 체크했어요',
    text: '저장하지 않았어요. 바꾸려면 지금 값을 확인하고 사유를 적어 주세요.',
  },
  reason: { title: '사유를 다시 적어 주세요', text: '저장하지 않았어요.' },
}

type FixDialogProps = { name: string; fix: Fix | null; onClose: () => void; onRun: (reason: string) => void }

/** 앱 관리자가 이미 체크한 출석을 바꿀 때의 사유 창 */
function FixDialog({ name, fix, onClose, onRun }: FixDialogProps) {
  // 닫히는 동안에도 앞의 내용을 둔다.
  const [last, setLast] = useState(fix)
  if (fix && fix !== last) setLast(fix)
  const change = ({ seen, value }: { seen: Mark; value: Mark }) => `${MARK_NAMES[seen]}에서 ${MARK_NAMES[value]}으로`
  return (
    <ConfirmDialog
      title="출석을 바꿀까요?"
      open={fix !== null}
      onClose={onClose}
      command={NOT_SENT}
      onRun={onRun}
      words={FIX_WORDS}
      facts={last ? [{ name: '회원', lines: [name] }, { name: '출석', lines: [change(last)] }] : []}
      heads={last?.why && [WHY[last.why]]}
      howToCheck=""
      needsReason
      small
    />
  )
}
