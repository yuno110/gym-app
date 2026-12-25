import { RotateCw, Search } from 'lucide-react'
import {
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react'
import { useLocation } from 'react-router'
import type { ActivityHistory, LoginHistory } from '../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import type { QueryFailure } from '@/api/queries'
import type { Period } from '@/forms/period'
import { DayPassedNotice, FilterSlot, PeriodFilter } from '@/forms/PeriodFilter'
import { SelectField } from '@/forms/PickField'
import { dateOf, timeOf } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { Bullet, BulletList } from '@/ui/BulletList'
import { Chip } from '@/ui/Chip'
import { FullPane } from '@/ui/FullPane'
import { IconButton } from '@/ui/IconButton'
import { Notice } from '@/ui/Notice'
import { Plate } from '@/ui/Plate'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { APP_OPERATION_GROUPS, appOperationName, UNKNOWN } from '../history/operations'
import { centerName } from '../platform/accounts/account-text'
import { optionOf } from '../platform/accounts/head-form'
import { useStaffCenters } from '../platform/centers/centers-queries'
import { loginName } from './login-operations'
import { activitySchema, loginSchema } from './records-form'
import { useActivityHistory, useLoginHistory } from './records-queries'
import { useMissingCenters } from './use-missing-centers'
import { useRecordSearch } from './use-record-search'

const KINDS = [
  { kind: 'login', name: '로그인 기록' },
  { kind: 'activity', name: '활동 기록' },
] as const
type Kind = (typeof KINDS)[number]['kind']

/** AW-04 로그인 및 활동 기록. 앱 관리자 본인의 것만 온다. 메뉴로 다시 열면 처음부터 보인다. */
export function RecordsPage() {
  const { key } = useLocation()
  return <Records key={key} />
}

/** 위쪽의 "기록 다시 읽기"가 지금 보는 기록에 시키는 일 */
type Handle = { reread: () => void }
type KindProps = { ref: Ref<Handle>; titleRef: RefObject<HTMLElement | null> }

function Records() {
  const titleRef = useScreenTitle()
  const [kind, setKind] = useState<Kind>('login')
  const list = useRef<Handle>(null)
  return (
    <FullPane>
      <header className="flex min-h-gym-touch-min items-center justify-between gap-gym-12">
        <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
          로그인 및 활동 기록
        </h1>
        <IconButton tone="surface" icon={RotateCw} label="기록 다시 읽기" onClick={() => list.current?.reread()} />
      </header>
      <KindSwitch kind={kind} onChange={setKind} />
      {/* 기록을 바꾸면 조건과 이어 본 것을 버리고 처음 기간부터 보인다. */}
      {kind === 'login' ? <LoginRecords ref={list} titleRef={titleRef} /> : <ActivityRecords ref={list} titleRef={titleRef} />}
    </FullPane>
  )
}

function KindSwitch({ kind, onChange }: { kind: Kind; onChange: (kind: Kind) => void }) {
  return (
    <div role="group" aria-label="기록 종류" className="flex rounded-gym-full bg-gym-fill-pressed sm:self-start sm:bg-gym-fill">
      {KINDS.map((it) => (
        <button
          key={it.kind}
          type="button"
          aria-pressed={it.kind === kind}
          onClick={() => onChange(it.kind)}
          // 600px부터 보이는 알약은 36px이고, 누르는 영역은 투명한 테두리까지 44px이다.
          className="min-h-gym-touch-min rounded-gym-full border-4 border-transparent bg-clip-border px-gym-16 pt-gym-2 sm:bg-clip-padding font-medium not-first:sm:-ml-gym-8 aria-pressed:bg-gym-surface aria-pressed:font-bold"
        >
          {it.name}
        </button>
      ))}
    </div>
  )
}

const OUTCOMES = [
  { id: 'success', name: '성공' },
  { id: 'failure', name: '실패' },
]

const nameOfLogin = ({ operation }: LoginHistory[number]) => loginName(operation)
const nameOfActivity = ({ operation }: ActivityHistory[number]) => appOperationName(operation)

function LoginRecords(props: KindProps) {
  const search = useRecordSearch(loginSchema, { outcome: '' })
  const records = useLoginHistory(search.shown, search.start)
  return (
    <RecordList
      {...props}
      name="로그인 기록"
      search={search}
      records={records}
      refused="시작일, 종료일, 결과를 다시 골라 주세요."
      tips={['비밀번호 입력에 성공해도 번호까지 확인해야 로그인이 끝나요.', '실패한 이유는 보이지 않아요.']}
      nameOf={nameOfLogin}
    >
      <FilterSlot>
        <SelectField control={search.form.control} name="outcome" label="결과" none="전체" options={OUTCOMES} />
      </FilterSlot>
    </RecordList>
  )
}

function ActivityRecords(props: KindProps) {
  const search = useRecordSearch(activitySchema, { centerId: '', operation: '' })
  const records = useActivityHistory(search.shown, search.start)
  // 응답에는 센터의 ID만 있다. 이 목록을 읽는 것도 활동 기록에 한 줄로 남는다.
  const centers = useStaffCenters()
  useMissingCenters(records, centers)
  const { data, isFetching } = centers
  const nameOfCenter = useCallback(
    (it: ActivityHistory[number]) => (it.centerId === null ? null : centerName(it, data, isFetching)),
    [data, isFetching],
  )

  return (
    <RecordList
      {...props}
      name="활동 기록"
      search={search}
      records={records}
      two
      refused="시작일, 종료일, 센터, 한 일을 다시 골라 주세요."
      tips={[
        '화면을 하나 열어도 여러 줄이 남을 수 있어서 비슷한 줄이 이어지기도 해요.',
        '실패한 이유와 대상은 보이지 않아요. 바꾼 내용은 센터의 처리 이력에서 볼 수 있어요.',
      ]}
      nameOf={nameOfActivity}
      centerOf={nameOfCenter}
    >
      <FilterSlot>
        <SelectField
          control={search.form.control}
          name="centerId"
          label="센터"
          none="전체"
          options={centers.data?.map(optionOf) ?? []}
          help={!centers.data && centers.isError && !centers.isFetching ? NO_CENTERS : undefined}
        />
      </FilterSlot>
      <FilterSlot>
        <SelectField control={search.form.control} name="operation" label="한 일" none="전체" options={APP_OPERATION_GROUPS} />
      </FilterSlot>
    </RecordList>
  )
}

const NO_CENTERS = '센터를 불러오지 못했어요. 기록을 다시 읽으면 센터도 다시 불러와요.'

type Row = LoginHistory[number] | ActivityHistory[number]
type ListProps<T extends Period, R extends Row> = KindProps & {
  name: (typeof KINDS)[number]['name']
  search: ReturnType<typeof useRecordSearch<T>>
  records: {
    rows: R[] | undefined
    isReading: boolean
    failure: QueryFailure | null
    isReadingMore: boolean
    moreFailure: QueryFailure | null
    hasMore: boolean
    readMore: () => void
    reread: () => void
  }
  /** 기간 말고 고를 것이 둘이다. */
  two?: boolean
  /** 서버가 조건을 받지 않았을 때의 말 */
  refused: string
  tips: string[]
  /** 이것과 centerOf는 보일 이름이 바뀔 때만 새 함수를 준다. 새 함수면 줄을 모두 다시 그린다. */
  nameOf: (row: R) => string
  /** 센터 칸이 있는 기록만 준다. 센터가 없는 일이면 null이다. */
  centerOf?: (row: R) => string | null
  children: ReactNode
}

function RecordList<T extends Period, R extends Row>({
  ref,
  titleRef,
  name,
  search,
  records,
  two,
  refused,
  tips,
  nameOf,
  centerOf,
  children,
}: ListProps<T, R>) {
  const { form, shown } = search
  const { rows, isReading, failure, moreFailure } = records

  const { reread } = records
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reread()
  }
  useImperativeHandle(ref, () => ({ reread }))

  return (
    <>
      <PeriodFilter
        noun="기록"
        control={form.control}
        setFocus={form.setFocus}
        onSubmit={() => void form.handleSubmit((next) => search.show(next as unknown as T, reread))()}
        edited={search.edited}
        two={two}
      >
        {children}
      </PeriodFilter>
      {rows && failure && <StateBlock kind="stale" onRetry={retry} />}
      {rows && search.isPast && <DayPassedNotice noun="기록" to={shown.to} onShowToday={() => search.showToday(titleRef)} />}
      <section aria-label={name}>
        <Plate>
          {!rows &&
            (failure ? (
              <StateBlock
                kind="error"
                title="기록을 불러오지 못했어요"
                lines={isRefused(failure) ? [refused] : undefined}
                onRetry={retry}
              />
            ) : (
              <StateBlock kind="loading" title="기록을 불러오고 있어요" />
            ))}
          {rows && isReading && (
            <p role="status" className="sr-only">
              기록을 불러오고 있어요
            </p>
          )}
          {rows?.length === 0 && (
            <StateBlock
              kind="empty"
              icon={Search}
              title="이 조건에 맞는 기록이 없어요"
              lines={['기간이나 조건을 바꿔 보세요.']}
            />
          )}
          {rows && rows.length > 0 && (
            // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
            <div inert={isReading} className={cn(isReading && 'opacity-50')}>
              <Rows
                rows={rows}
                nameOf={nameOf}
                centerOf={centerOf}
                // 새로 읽지 못한 옛 내용에는 이어 붙이지 않는다. 다시 읽은 뒤에 이어 본다.
                more={
                  failure ? null : isRefused(moreFailure) ? (
                    <Notice
                      tone="warn"
                      title="이전 기록을 이어서 볼 수 없어요"
                      action={<ActionButton onClick={retry}>처음부터 다시 읽기</ActionButton>}
                    >
                      <p>기록을 처음부터 다시 읽어 주세요.</p>
                    </Notice>
                  ) : moreFailure ? (
                    <Notice
                      tone="warn"
                      title="이전 기록을 더 불러오지 못했어요"
                      action={<ActionButton onClick={records.readMore}>다시 시도</ActionButton>}
                    />
                  ) : (
                    (records.hasMore || records.isReadingMore) && (
                      <div className="flex justify-center">
                        <ActionButton busy={records.isReadingMore} onClick={records.readMore}>
                          {records.isReadingMore ? '불러오는 중' : '이전 기록 더 보기'}
                        </ActionButton>
                      </div>
                    )
                  )
                }
              />
            </div>
          )}
        </Plate>
      </section>
      <div className="text-gym-small-13 text-gym-muted">
        <BulletList>
          {['내 기록만 보이고 1년 동안 보관해요.', ...tips].map((tip) => (
            <Bullet key={tip}>{tip}</Bullet>
          ))}
        </BulletList>
      </div>
    </>
  )
}

const isRefused = (failure: QueryFailure | null) =>
  failure?.result.kind === 'rejected' && errorHandling(failure.result.code) === 'fix-input'

type RowsProps<R extends Row> = Pick<ListProps<Period, R>, 'nameOf' | 'centerOf'> & {
  rows: R[]
  /** 목록 끝에 이어 볼 버튼이나 안내 */
  more: ReactNode
}

/** 받은 줄을 그대로 보인다. 같은 줄이 이어져도 묶지 않고, 모르는 이름이어도 빼지 않는다. */
function Rows<R extends Row>({ rows, nameOf, centerOf, more }: RowsProps<R>) {
  const listRef = useRef<HTMLUListElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)
  /** 목록 끝의 버튼을 눌렀을 때 보이던 줄 수 */
  const pressedAt = useRef<number | null>(null)

  // 이어 보기를 누르면 그 버튼이 밀려나거나 사라진다. 새로 보인 첫 줄이나 그 자리에 나온 버튼으로 초점을 옮긴다.
  // 더 없으면 보던 마지막 줄에 둔다. 그사이 다른 것을 눌렀으면 빼앗지 않는다.
  useLayoutEffect(() => {
    const before = pressedAt.current
    if (before === null) return
    if (document.activeElement !== document.body && !moreRef.current!.contains(document.activeElement)) {
      pressedAt.current = null
      return
    }
    const button = moreRef.current!.querySelector('button')
    const isBusy = button?.getAttribute('aria-busy') === 'true'
    if (rows.length === before && button) button.focus()
    else {
      const items = listRef.current!.querySelectorAll<HTMLElement>('[data-time]')
      ;(items[before] ?? items[before - 1])?.focus()
    }
    if (!isBusy) pressedAt.current = null
  })

  // 이어 보면 수천 줄이 된다. 조건을 고치는 동안에는 다시 그리지 않는다.
  const list = useMemo(
    () => (
      <ul ref={listRef} className="grid max-sm:gap-gym-8">
        {rows.map((row) => {
          const { eventId, occurredAt, outcome } = row
          const center = centerOf?.(row)
          const result: string | undefined = { success: '성공', failure: '실패' }[outcome]
          return (
            <li
              key={eventId}
              className="grid items-center gap-x-gym-16 gap-y-gym-2 border-gym-line max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:px-gym-16 max-sm:py-gym-12 sm:grid-cols-[160px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:border-t sm:py-gym-12 sm:first:border-t-0"
            >
              <span
                data-time
                tabIndex={-1}
                className="whitespace-nowrap text-gym-muted max-sm:col-span-full max-sm:row-start-2 max-sm:text-gym-small-13"
              >
                {dateOf(occurredAt)} {timeOf(occurredAt)}
              </span>
              <strong className="max-sm:row-start-1">{nameOf(row)}</strong>
              {center && <span className="max-sm:col-span-full max-sm:row-start-3">{center}</span>}
              <span className="flex max-sm:col-start-2 max-sm:row-start-1 sm:col-start-4">
                <Chip tone={outcome === 'failure' ? 'warn' : 'plain'}>{result ?? UNKNOWN}</Chip>
              </span>
            </li>
          )
        })}
      </ul>
    ),
    [rows, nameOf, centerOf],
  )

  return (
    <>
      {list}
      {/* 버튼을 누르면 이 자리의 onClick보다 먼저 지나간다. */}
      <div ref={moreRef} onClickCapture={() => (pressedAt.current = rows.length)} className="not-empty:mt-gym-16">
        {more}
      </div>
    </>
  )
}
