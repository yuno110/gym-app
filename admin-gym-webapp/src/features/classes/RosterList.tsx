import { UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import type { Roster, RosterEntry } from '../../../../contracts/generated/admin/types.gen.js'
import { cn } from '@/lib/utils'
import { ActionLink } from '@/ui/ActionLink'
import { ExpandButton } from '@/ui/ExpandButton'
import { Panel } from '@/ui/Panel'
import { StateBlock } from '@/ui/StateBlock'
import { peopleLabel, showsWaiting, type AdminClass } from './class-phase'

const MARKS = {
  present: { sign: '●', name: '출석', tone: 'text-gym-success' },
  absent: { sign: '✕', name: '결석', tone: 'text-gym-warn' },
  none: { sign: '○', name: '확인 전', tone: 'text-gym-mark-reserved' },
}
const markOf = ({ attendance }: RosterEntry) => MARKS[attendance ?? 'none']

type Props = {
  roster: Roster
  /** 수업 정보를 읽지 못했으면 없다. 그때도 명단은 쓸 수 있다. */
  cls?: AdminClass
  /** 회원 상세의 앞 주소. 회원 조회 권한이 없으면 비운다. */
  membersPath?: string
}

/** 확정 명단과 대기 명단. 순서는 서버가 준 그대로다. */
export function RosterList({ roster: { confirmed, waiting }, cls, membersPath }: Props) {
  const [opened, setOpened] = useState<string | null>(null)
  const cancelled = cls !== undefined && cls.cancelledAt !== null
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
      {confirmed.length === 0 ? (
        <StateBlock kind="empty" icon={UserRound} title={cancelled ? '폐강해서 예약이 모두 취소됐어요' : '확정 예약이 없어요'} />
      ) : (
        <ul className="max-sm:grid max-sm:gap-gym-8 sm:border-b sm:border-gym-line">
          {confirmed.map((entry) => (
            <Attendee
              key={entry.bookingId}
              entry={entry}
              memberPath={membersPath && `${membersPath}/${entry.centerMemberId}`}
              open={opened === entry.bookingId}
              onToggle={() => setOpened(opened === entry.bookingId ? null : entry.bookingId)}
            />
          ))}
        </ul>
      )}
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
  memberPath?: string
  open: boolean
  onToggle: () => void
}

/** 참석자 한 명. 휴대폰에서는 카드이고, 할 일이 있으면 이름을 눌러 펼친다. */
function Attendee({ entry, memberPath, open, onToggle }: AttendeeProps) {
  const { name, waitNo } = entry
  const mark = markOf(entry)
  return (
    <li className="flex min-h-15.5 flex-wrap items-center gap-x-gym-8 py-gym-8 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:pr-gym-12 max-sm:pl-gym-16 sm:min-h-gym-row-min sm:border-t sm:border-gym-line">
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
      <p className={cn('text-gym-label-14 font-bold whitespace-nowrap', mark.tone)}>
        <span aria-hidden="true">{mark.sign}</span> {mark.name}
      </p>
      {memberPath && open && (
        <div className="mt-gym-10 flex basis-full border-t border-gym-line pt-gym-12 pb-gym-4 sm:hidden">
          <ActionLink to={memberPath} aria-label={`${name} 회원 보기`}>
            회원 보기
          </ActionLink>
        </div>
      )}
    </li>
  )
}
