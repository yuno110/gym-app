import { Calendar, Plus, RotateCw } from 'lucide-react'
import { useId, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { dateOf } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { IconButton } from '@/ui/IconButton'
import { ListHead } from '@/ui/ListHead'
import { SplitView } from '@/ui/SplitView'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { ClassDetail } from './ClassDetail'
import { ClassEditPage } from './ClassEditPage'
import { ClassNewLink } from './ClassNewLink'
import type { AdminClass } from './class-phase'
import { useSchedule } from './classes-queries'
import { DateNav } from './DateNav'
import { DayGroup } from './DayGroup'
import { readScheduleAddress, scheduleSearch, type ScheduleAddress, type ScheduleView } from './schedule-address'
import { ScheduleRow } from './ScheduleRow'

/** 보일 수업이 없는 까닭. 받은 수업이 없는 날과 거르기로 모두 숨긴 날을 나눠 말한다. */
const EMPTY = {
  none: { title: '이날은 수업이 없어요', lines: [], inWeek: '수업 없음' },
  filtered: {
    title: '조건에 맞는 수업이 없어요',
    lines: ['미노출·폐강 숨기기를 끄면 모두 보여요.'],
    inWeek: '조건에 맞는 수업 없음',
  },
}

/** AW-20 수업 일정, AW-22 수업 상세, AW-23 수업 수정(editing). 세 주소가 함께 그려 오가도 일정의 거르기와 스크롤 자리가 남는다. */
export function SchedulePage({ editing = false }: { editing?: boolean }) {
  const { centerId, classId } = useParams()
  const center = useCenterScope()!
  // 상세의 주소로 열렸으면 초점은 상세의 제목이 받는다.
  const titleRef = useScreenTitle(classId === undefined)
  const titleId = useId()
  const [searchParams, setSearchParams] = useSearchParams()
  const address = readScheduleAddress(searchParams)
  const { view } = address
  const { date, days, query } = useSchedule(address)
  const { data, isError, isFetching, refetch } = query
  const [hidesOff, setHidesOff] = useState(false)

  // 날짜를 여러 번 옮겨도 뒤로 가기 한 번에 앞 화면으로 간다.
  // 바로 그린다. 미루면 날짜 칸에 이어 친 숫자가 앞 날짜로 그려지며 지워진다.
  const show = (next: Partial<ScheduleAddress>) =>
    setSearchParams(scheduleSearch({ ...address, ...next }), { replace: true, flushSync: true })
  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  const failed = isError && !isFetching
  const base = `/centers/${centerId}/classes`
  const search = scheduleSearch({ date, view })
  const canOpen = allows(center, 'class_manage')
  // 하루 보기의 날짜를 시작 날짜로 채운다.
  const classNew = view === 'day' ? { date } : {}
  const shownOf = (classes: AdminClass[]) => classes.filter((it) => !hidesOff || (it.isVisible && it.cancelledAt === null))
  const emptyOf = (classes: AdminClass[]) => (classes.length > 0 ? EMPTY.filtered : EMPTY.none)
  const rows = (classes: AdminClass[]) => (
    <ul className="max-sm:grid max-sm:gap-gym-8">
      {classes.map((it) => (
        <ScheduleRow
          key={it.classId}
          item={it}
          asOf={data!.asOf}
          current={it.classId === classId}
          to={{ pathname: `${base}/${it.classId}`, search }}
        />
      ))}
    </ul>
  )

  return (
    <SplitView
      titleId={titleId}
      detailLabel={editing ? '수업 수정' : '수업 상세'}
      detailOpen={classId !== undefined}
      list={
        <>
          <ListHead
            titleId={titleId}
            titleRef={titleRef}
            title="수업 일정"
            actions={
              <>
                <IconButton tone="neutral" icon={RotateCw} label="수업 일정 다시 읽기" onClick={reload} />
                {canOpen && (
                  <ClassNewLink address={classNew} tone="primary">
                    <Plus aria-hidden="true" strokeWidth={1.8} className="-mt-gym-2 size-gym-icon-20" />
                    수업 개설
                  </ClassNewLink>
                )}
              </>
            }
          >
            <DateNav
              date={date}
              days={days}
              view={view}
              onPick={(picked) => show({ date: picked })}
              onToday={() => show({ date: null })}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-gym-12 gap-y-gym-4">
              <ViewSwitch view={view} onChange={(next) => show({ view: next })} />
              <label className="inline-flex cursor-pointer items-center gap-gym-8 text-gym-label-14">
                <input
                  type="checkbox"
                  checked={hidesOff}
                  onChange={({ target }) => setHidesOff(target.checked)}
                  className="h-gym-touch-min w-4.5 shrink-0 cursor-pointer accent-gym-accent"
                />
                미노출·폐강 숨기기
              </label>
            </div>
            {data && failed && <StateBlock kind="stale" onRetry={retry} />}
          </ListHead>
          {!data && !failed && <StateBlock kind="loading" title="수업 일정을 불러오고 있어요" />}
          {!data && failed && <StateBlock kind="error" title="수업 일정을 불러오지 못했어요" onRetry={retry} />}
          {data && isFetching && (
            <p role="status" className="sr-only">
              수업 일정을 불러오고 있어요
            </p>
          )}
          {data && (
            // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
            <div inert={isFetching} className={cn(isFetching && 'opacity-50')}>
              {view === 'week' ? (
                days.map((day) => {
                  const classes = data.classes.filter(({ startsAt }) => dateOf(startsAt) === day)
                  const shown = shownOf(classes)
                  return (
                    <DayGroup
                      key={day}
                      date={day}
                      isToday={day === data.today}
                      count={shown.length}
                      emptyLabel={emptyOf(classes).inWeek}
                    >
                      {shown.length > 0 && rows(shown)}
                    </DayGroup>
                  )
                })
              ) : shownOf(data.classes).length > 0 ? (
                rows(shownOf(data.classes))
              ) : (
                <StateBlock
                  kind="empty"
                  icon={Calendar}
                  title={emptyOf(data.classes).title}
                  lines={emptyOf(data.classes).lines}
                  action={
                    data.classes.length === 0 &&
                    canOpen &&
                    canWrite(center) && <ClassNewLink address={classNew}>수업 개설</ClassNewLink>
                  }
                />
              )}
            </div>
          )}
        </>
      }
      detail={
        classId !== undefined && editing ? (
          <ClassEditPage key={classId} classId={classId} back={{ pathname: base, search }} address={address} />
        ) : classId !== undefined ? (
          <ClassDetail key={classId} classId={classId} back={{ pathname: base, search }} search={scheduleSearch(address)} />
        ) : (
          data && (
            <div className="grid flex-1">
              <StateBlock
                kind="empty"
                icon={Calendar}
                title="수업을 골라 주세요"
                lines={['목록에서 고르면 여기에 상세가 보여요.']}
              />
            </div>
          )
        )
      }
    />
  )
}

const VIEWS = [
  { view: 'day', name: '하루' },
  { view: 'week', name: '주' },
] as const

function ViewSwitch({ view, onChange }: { view: ScheduleView; onChange: (view: ScheduleView) => void }) {
  return (
    <div role="group" aria-label="보기 방식" className="inline-flex rounded-gym-full bg-gym-fill max-sm:bg-gym-fill-pressed">
      {VIEWS.map((it) => (
        <button
          key={it.view}
          type="button"
          aria-pressed={it.view === view}
          onClick={() => onChange(it.view)}
          // 600px부터 보이는 알약은 36px이고, 누르는 영역은 투명한 테두리까지 44px이다.
          className="min-h-gym-touch-min rounded-gym-full border-4 border-transparent bg-clip-border px-gym-16 pt-gym-2 sm:bg-clip-padding font-medium not-first:sm:-ml-gym-8 aria-pressed:bg-gym-surface aria-pressed:font-bold"
        >
          {it.name}
        </button>
      ))}
    </div>
  )
}
