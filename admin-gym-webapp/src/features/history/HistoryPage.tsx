import { zodResolver } from '@hookform/resolvers/zod'
import { History as HistoryIcon, RotateCw } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useForm, useWatch } from 'react-hook-form'
import { useLocation } from 'react-router'
import type { Activities } from '../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import { DateField } from '@/forms/DateTimeField'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBody } from '@/forms/FormLayout'
import { SelectField } from '@/forms/PickField'
import { periodLabel } from '@/lib/datetime'
import { scrollerOf } from '@/lib/scroller'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { FullPane } from '@/ui/FullPane'
import { IconButton } from '@/ui/IconButton'
import { Notice } from '@/ui/Notice'
import { Paged } from '@/ui/Paged'
import { Plate } from '@/ui/Plate'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { historySchema, recentWeek, type HistoryForm } from './history-form'
import { currentScope, readPlace, savePlace, type HistoryPlace } from './history-place'
import { useActivities, useKoreanToday } from './history-queries'
import { HistoryRow } from './HistoryRow'
import { OPERATION_GROUPS } from './operations'

const PAGE_SIZE = 20

/** AW-60 처리 이력. 뒤로 오면 보던 자리를 잇고, 메뉴로 열면 처음부터 보인다. */
export function HistoryPage() {
  const { key } = useLocation()
  return <HistoryScreen key={key} placeKey={key} />
}

function HistoryScreen({ placeKey }: { placeKey: string }) {
  const [restored] = useState(() => readPlace(placeKey))
  const titleRef = useScreenTitle(!restored)
  const today = useKoreanToday()

  /** 보이는 이력의 조건. 고르는 칸은 "이력 보기"를 눌러야 여기에 온다. */
  const [shown, setShown] = useState<HistoryForm>(() => restored?.shown ?? { ...recentWeek(today), operation: '' })
  /** 그 조건을 고른 때의 오늘 */
  const [ranOn, setRanOn] = useState(restored?.ranOn ?? today)
  const [openId, setOpenId] = useState(restored?.openId ?? null)
  const [count, setCount] = useState(restored?.count ?? PAGE_SIZE)
  /** 이력 보기나 다시 읽기를 누른 횟수. 누르면 처음 20건부터 보인다. */
  const [round, setRound] = useState(0)
  /** 다시 읽기를 눌러 읽는 중 */
  const [byHand, setByHand] = useState(false)

  const { control, clearErrors, handleSubmit, reset, setFocus } = useForm<HistoryForm>({
    resolver: zodResolver(historySchema),
    defaultValues: shown,
    shouldFocusError: false,
  })
  const picked = useWatch({ control }) as HistoryForm
  const { data, error, isError, isFetching, refetch } = useActivities(shown)
  const failed = isError && !isFetching
  if (byHand && !isFetching) setByHand(false)

  const contentRef = useRef<HTMLDivElement>(null)
  usePlace(placeKey, contentRef, titleRef, restored, { shown, ranOn, openId, count }, data !== undefined)

  function show(next: HistoryForm, on = today) {
    setOpenId(null)
    setCount(PAGE_SIZE)
    setRound(round + 1)
    setRanOn(on)
    if (isSame(next, shown)) {
      setByHand(true)
      void refetch({ cancelRefetch: false })
    } else setShown(next)
  }
  /** 조건을 이 화면이 대신 고친다. 누른 버튼이 사라지므로 초점을 제목에 둔다. */
  function showInstead(next: HistoryForm) {
    titleRef.current?.focus()
    reset(next)
    clearErrors()
    show(next)
  }
  const reread = () => show(shown, ranOn)
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reread()
  }

  /** 앞서 펼친 줄이 위에서 접혀도 누른 줄은 제자리에 둔다. */
  function toggle(eventId: string, button: HTMLElement) {
    const before = button.getBoundingClientRect().top
    flushSync(() => setOpenId(openId === eventId ? null : eventId))
    scrollerOf(button).scrollTop += button.getBoundingClientRect().top - before
  }

  const isPast = ranOn === shown.to && today > shown.to
  const refused = failed && error.result.kind === 'rejected' && errorHandling(error.result.code) === 'fix-input'
  return (
    <FullPane>
      <header className="flex min-h-gym-touch-min items-center justify-between gap-gym-12">
        <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
          처리 이력
        </h1>
        <IconButton tone="surface" icon={RotateCw} label="처리 이력 다시 읽기" onClick={reread} />
      </header>
      <div className="rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24 lg:max-xl:px-gym-20">
        <FormBody busy={false} aria-label="이력 고르기" onSubmit={(event) => void handleSubmit((form) => show(form))(event)}>
          <ErrorSummary control={control} setFocus={setFocus} />
          <div className="@container">
            <div className="flex flex-col gap-gym-16 sm:flex-row sm:flex-wrap sm:items-start sm:*:data-filter:flex-[0_1_200px]">
              <div data-filter>
                <DateField control={control} name="from" label="시작일" required deps={['to']} />
              </div>
              <div data-filter>
                <DateField control={control} name="to" label="종료일" required />
              </div>
              <div data-filter>
                <SelectField control={control} name="operation" label="한 일" none="전체" options={OPERATION_GROUPS} />
              </div>
              {/* 한 줄에 다 들어가면 칸 아래에 오류가 나와도 입력 셋과 버튼의 밑이 나란하다. */}
              <ActionButton
                type="submit"
                tone="primary"
                className="@min-[750px]:mt-[calc(var(--gym-label-14-lh)+var(--gym-space-8)+var(--gym-field-height)-var(--gym-touch-min))]"
              >
                이력 보기
              </ActionButton>
            </div>
          </div>
          {!isSame(picked, shown) && (
            <p role="status" className="text-gym-label-14 text-gym-muted">
              아래는 바꾸기 전에 고른 조건의 이력이에요. 바꾼 조건으로 보려면 “이력 보기”를 눌러 주세요.
            </p>
          )}
        </FormBody>
      </div>
      {data && failed && <StateBlock kind="stale" onRetry={retry} />}
      {data && isPast && (
        <Notice
          tone="surface"
          title="날짜가 바뀌었어요"
          action={
            <ActionButton onClick={() => showInstead({ ...recentWeek(today), operation: shown.operation })}>
              오늘까지 보기
            </ActionButton>
          }
        >
          <p>아래는 {shown.to}까지의 이력이에요.</p>
        </Notice>
      )}
      <div ref={contentRef}>
        <section aria-label="처리 이력 목록">
          <Plate>
            {!data &&
              (failed ? (
                <StateBlock
                  kind="error"
                  title="처리 이력을 불러오지 못했어요"
                  lines={refused ? ['시작일, 종료일, 한 일을 다시 골라 주세요.'] : undefined}
                  onRetry={retry}
                />
              ) : (
                <StateBlock kind="loading" title="처리 이력을 불러오고 있어요" />
              ))}
            {data && isFetching && (
              <p role="status" className="sr-only">
                처리 이력을 불러오고 있어요
              </p>
            )}
            {data?.length === 0 &&
              (shown.operation === '' ? (
                <StateBlock kind="empty" icon={HistoryIcon} title="이 기간에 남은 이력이 없어요" lines={['기간을 바꿔 보세요.']} />
              ) : (
                <StateBlock
                  kind="empty"
                  icon={HistoryIcon}
                  title="이 기간에 고른 일을 한 이력이 없어요"
                  lines={['기간이나 한 일을 바꿔 보세요.']}
                  action={<ActionButton onClick={() => showInstead({ ...shown, operation: '' })}>전체 보기</ActionButton>}
                />
              ))}
            {data && data.length > 0 && (
              // 손으로 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다. 저절로 다시 읽을 때는 그대로 쓴다.
              <div inert={byHand} className={cn(byHand && 'opacity-50')}>
                <p className="mb-gym-8 text-gym-muted">
                  {periodLabel(shown.from, shown.to)}, {data.length.toLocaleString('ko-KR')}건
                </p>
                <Paged
                  items={data}
                  size={PAGE_SIZE}
                  start={count}
                  onShow={setCount}
                  resetKey={String(round)}
                  moreLabel={(more) => `${more}건 더 보기`}
                >
                  {(rows) => <HistoryTable rows={rows} openId={openId} onToggle={toggle} />}
                </Paged>
              </div>
            )}
          </Plate>
        </section>
      </div>
    </FullPane>
  )
}

const isSame = (one: HistoryForm, other: HistoryForm) =>
  one.from === other.from && one.to === other.to && one.operation === other.operation

type TableProps = { rows: Activities; openId: string | null; onToggle: (eventId: string, button: HTMLElement) => void }

function HistoryTable({ rows, openId, onToggle }: TableProps) {
  return (
    <table className="w-full border-collapse max-sm:grid max-sm:gap-gym-8">
      <caption className="sr-only">처리 이력</caption>
      <thead className="max-sm:hidden">
        <tr>
          {['시각', '한 일', '대상', '처리자'].map((name) => (
            <th
              key={name}
              scope="col"
              className="pt-gym-4 pr-gym-12 pb-gym-12 text-left text-gym-label-14 font-normal whitespace-nowrap text-gym-muted"
            >
              {name}
            </th>
          ))}
          <th scope="col">
            <span className="sr-only">펼치기</span>
          </th>
        </tr>
      </thead>
      {rows.map((activity) => (
        <HistoryRow
          key={activity.eventId}
          activity={activity}
          open={activity.eventId === openId}
          onToggle={(button) => onToggle(activity.eventId, button)}
        />
      ))}
    </table>
  )
}

const openButton = (content: Element) => content.querySelector<HTMLElement>('button[aria-expanded=true]')

/** 스크롤 자리의 위에서 이 요소까지. 화면의 위에서 재면 떠날 때 먼저 그려진 다른 메뉴의 하위 메뉴 줄만큼 어긋난다. */
function topIn(scroller: Element, element: Element) {
  const start = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top
  return element.getBoundingClientRect().top - start
}

/** 떠날 때 보던 자리를 적어 두고, 뒤로 와서 목록이 다시 그려지면(ready) 그 자리와 펼친 줄의 초점을 되돌린다. */
function usePlace(
  key: string,
  contentRef: RefObject<HTMLElement | null>,
  titleRef: RefObject<HTMLElement | null>,
  restored: HistoryPlace | undefined,
  now: Pick<HistoryPlace, 'shown' | 'ranOn' | 'openId' | 'count'>,
  ready: boolean,
) {
  const [scope] = useState(currentScope)
  const latest = useRef(now)
  useLayoutEffect(() => {
    latest.current = now
  })

  const isBack = useRef(false)
  useLayoutEffect(() => {
    if (!restored || !ready || isBack.current) return
    isBack.current = true
    const content = contentRef.current!
    const scroller = scrollerOf(content)
    const opener = openButton(content)
    if (opener && restored.rowTop !== null) scroller.scrollTop += topIn(scroller, opener) - restored.rowTop
    else scroller.scrollTop = restored.scrollTop
    // 읽는 사이 다른 것을 눌렀으면 초점을 빼앗지 않는다.
    if (document.activeElement === document.body) (opener ?? titleRef.current)?.focus({ preventScroll: true })
  }, [restored, ready, contentRef, titleRef])

  // 화면을 치우기 전에 재야 해서 useEffect를 쓰지 않는다.
  useLayoutEffect(
    () => () => {
      // 뒤로 온 화면이 목록을 아직 되돌리지 못했으면 앞에 적은 자리를 그대로 둔다.
      if (restored && !isBack.current) return
      const content = contentRef.current
      if (!content) return
      const [scroller, opener] = [scrollerOf(content), openButton(content)]
      savePlace(scope, key, {
        ...latest.current,
        scrollTop: scroller.scrollTop,
        rowTop: opener && topIn(scroller, opener),
      })
    },
    [scope, key, restored, contentRef],
  )
}
