import { RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import type { To } from 'react-router'
import type { TodaySummary } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { useCenterScope } from '@/access/scope'
import { usePendingCountQuery } from '@/frame/pending-count'
import { dayLabel, timeOf } from '@/lib/datetime'
import { ActionButton } from '@/ui/ActionButton'
import { FullPane } from '@/ui/FullPane'
import { IconButton } from '@/ui/IconButton'
import { RowLink } from '@/ui/ListRow'
import { Notice } from '@/ui/Notice'
import { useScreenTitle } from '@/ui/use-screen-title'
import { useDayOver, useTodaySummary } from './dashboard-queries'

type Read = { isSuccess: boolean; isError: boolean; isFetching: boolean }

/** 숫자는 새로 읽은 것만 보인다. 다시 읽는 동안은 비우고, 읽지 못하면 0이나 앞의 수로 채우지 않는다. */
const stateOf = ({ isSuccess, isError, isFetching }: Read) =>
  isFetching ? 'loading' : isSuccess ? 'shown' : isError ? 'failed' : 'loading'

/** AW-05 대시보드. 일정 조회가 없는 코치의 첫 화면이다. 두 조회는 따로 읽고 따로 실패한다. */
export function DashboardPage() {
  const center = useCenterScope()!
  const titleRef = useScreenTitle()
  const seesRequests = allows(center, 'application_manage')
  const today = useTodaySummary()
  const waiting = usePendingCountQuery(seesRequests)
  const [todayState, waitingState] = [stateOf(today), stateOf(waiting)]
  const summary = todayState === 'shown' ? today.data : undefined
  const dayOver = useDayOver(summary, today.dataUpdatedAt)

  const readToday = () => void today.refetch({ cancelRefetch: false })
  const readWaiting = () => void waiting.refetch({ cancelRefetch: false })
  function readAll() {
    readToday()
    // 권한이 없어 보내지 않는 조회도 refetch를 부르면 나간다.
    if (seesRequests) readWaiting()
  }
  /** 누른 버튼이 사라지므로 초점을 제목에 둔다. */
  const toTitle = (read: () => void) => () => {
    titleRef.current?.focus()
    read()
  }

  const base = `/centers/${center.centerId}`
  // 화면의 숫자를 센 날로 간다. 자정을 넘긴 화면에서도 숫자와 일정이 같은 날이다.
  const classes: To | undefined = allows(center, 'schedule_read')
    ? { pathname: `${base}/classes`, search: summary && `?date=${summary.today}&view=day` }
    : undefined

  return (
    <FullPane>
      <header className="flex items-center justify-between gap-gym-12">
        <div className="min-w-0">
          <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
            대시보드
          </h1>
          <p className="text-gym-small-13 text-gym-muted">
            {center.centerName}
            {summary && (
              <>
                {' · '}
                <span className="whitespace-nowrap">{dayLabel(summary.today)}</span>{' '}
                <span className="whitespace-nowrap">{timeOf(summary.asOf)} 기준</span>
              </>
            )}
          </p>
        </div>
        <IconButton tone="neutral" icon={RotateCw} label="오늘 현황 다시 읽기" onClick={readAll} />
      </header>
      {summary && dayOver && (
        <Notice
          tone="surface"
          title="날짜가 바뀌었어요"
          action={<ActionButton onClick={toTitle(readAll)}>다시 읽기</ActionButton>}
        >
          <p>아래는 {dayLabel(summary.today)}의 현황이에요. 다시 읽으면 오늘 현황이 보여요.</p>
        </Notice>
      )}
      {todayState === 'failed' && (
        <Notice
          tone="warn"
          title="오늘 수업·예약·출석을 불러오지 못했어요"
          action={<ActionButton onClick={toTitle(readToday)}>다시 시도</ActionButton>}
        >
          <p>잠시 뒤 다시 시도해 주세요.</p>
        </Notice>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-gym-8 sm:gap-gym-20">
        {todayState !== 'failed' && <TodayTiles summary={summary} to={classes} />}
        {seesRequests && (
          <Tile
            name="등록 승인 대기"
            unit="건"
            to={`${base}/requests`}
            failed={waitingState === 'failed'}
            value={waitingState === 'shown' ? waiting.data?.count : undefined}
          >
            {waitingState === 'failed' ? (
              // 칸이 좁아 버튼을 옆(action)에 두면 글이 한 글자씩 꺾인다. 칸 전체가 링크라 버튼을 그 위에 올린다.
              <Notice tone="warn" title="불러오지 못했어요">
                <ActionButton className="relative z-1 mt-gym-6 self-end" onClick={toTitle(readWaiting)}>
                  다시 시도
                </ActionButton>
              </Notice>
            ) : (
              waitingState === 'shown' && <p className="text-gym-muted">날짜와 상관없이 지금 기다리는 신청이에요.</p>
            )}
          </Tile>
        )}
      </div>
    </FullPane>
  )
}

/** 같은 때에 센 셋. summary가 없으면 읽는 중이다. */
function TodayTiles({ summary, to }: { summary: TodaySummary | undefined; to: To | undefined }) {
  const attendance = summary?.attendance
  return (
    <>
      <Tile name="오늘 수업" unit="개" to={to} value={summary?.classes.total}>
        {summary && <Parts parts={[['미노출', summary.classes.hidden], ['폐강', summary.classes.cancelled]]} />}
      </Tile>
      <Tile name="확정 예약" unit="명" to={to} value={summary?.bookings.confirmed}>
        {summary && <Parts parts={[['대기', summary.bookings.waiting]]} />}
      </Tile>
      <Tile name="출석 미체크" unit="명" to={to} value={attendance?.unchecked}>
        {attendance &&
          (attendance.target > 0 ? (
            <Parts parts={[['출석', attendance.present], ['결석', attendance.absent]]} />
          ) : (
            <p className="text-gym-muted">아직 출석을 체크할 예약이 없어요.</p>
          ))}
      </Tile>
    </>
  )
}

type TileProps = {
  name: string
  unit: string
  /** 누르면 갈 곳. 권한이 없으면 비우고 숫자만 보인다. */
  to: To | undefined
  /** 읽는 중이거나 읽지 못했으면 비운다. */
  value: number | undefined
  failed?: boolean
  /** 숫자 아래의 내역이나 안내 */
  children: ReactNode
}

/** 숫자 한 칸. 휴대폰에서는 이름과 값이 한 줄이다. */
function Tile({ name, unit, to, value, failed, children }: TileProps) {
  return (
    <section
      aria-label={name}
      className="relative grid min-w-0 content-start gap-gym-8 rounded-gym-20 bg-gym-surface max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:px-gym-16 max-sm:py-gym-12 sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24"
    >
      <h2 className="text-gym-heading-20 font-bold">
        {to ? (
          <RowLink to={to} current={false} className="after:rounded-gym-20 max-sm:after:rounded-gym-20">
            {name}
          </RowLink>
        ) : (
          name
        )}
      </h2>
      <p className="font-semibold whitespace-nowrap max-sm:text-gym-heading-20">
        {value !== undefined ? (
          <>
            <strong className="font-extrabold sm:text-gym-figure-40">{value.toLocaleString('ko-KR')}</strong>
            {unit}
          </>
        ) : (
          !failed && (
            <>
              <span role="status" className="sr-only">
                불러오는 중
              </span>
              <span aria-hidden="true" className="sm:text-gym-figure-40">
                –
              </span>
            </>
          )
        )}
      </p>
      {children && <div className="text-gym-label-14 max-sm:col-span-full">{children}</div>}
    </section>
  )
}

function Parts({ parts }: { parts: [name: string, value: number][] }) {
  return (
    <dl className="flex flex-wrap gap-x-gym-16 gap-y-gym-2">
      {parts.map(([name, value]) => (
        <div key={name}>
          <dt className="inline text-gym-muted">{name}</dt>{' '}
          <dd className="inline font-semibold">{value.toLocaleString('ko-KR')}</dd>
        </div>
      ))}
    </dl>
  )
}
