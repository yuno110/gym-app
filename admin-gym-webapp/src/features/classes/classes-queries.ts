import { useCallback, useEffect, useRef, useState } from 'react'
import { getClassRoster, listAdminClasses } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { AdminClassList, Roster } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterQuery } from '@/api/queries'
import { useCenterScope } from '@/access/scope'
import { dateOf } from '@/lib/datetime'
import { queryClient, rereadQueries } from '@/lib/query'
import type { ReturnTo } from '@/session/refresh'
import { scheduleDays, type ScheduleAddress } from './schedule-address'

type ServerToday = Pick<AdminClassList, 'today' | 'asOf'>

/** 서버의 오늘은 가장 늦게 조회한 응답을 따른다. 남아 있던 옛 응답이 오늘을 되돌리지 않는다. */
export function latestToday(known: ServerToday | null, response: ServerToday | undefined): ServerToday | null {
  if (!response || (known && Date.parse(response.asOf) <= Date.parse(known.asOf))) return known
  return { today: response.today, asOf: response.asOf }
}

/**
 * 일정에 보일 날짜와 그 수업. 고른 날짜가 없으면 오늘이다.
 * 오늘은 화면을 열 때의 PC 날짜로 먼저 읽고, 서버의 오늘과 다르면 서버의 오늘로 다시 읽는다. 고른 날짜는 바꾸지 않는다.
 */
export function useSchedule(address: ScheduleAddress) {
  const [openedOn] = useState(() => dateOf(new Date().toISOString()))
  const [server, setServer] = useState<ServerToday | null>(null)
  const { date, days, fromDate, untilDate } = scheduleDays(address, server?.today ?? openedOn)
  const query = useCenterQuery('classes', [fromDate, untilDate], (options, centerId) =>
    listAdminClasses({ ...options, path: { centerId }, query: { fromDate, untilDate } }),
  )
  // 그리는 중에 바꾸면 이 결과는 화면에 나오지 않는다. 다른 날의 "수업 없음"이 스치지 않는다.
  const latest = latestToday(server, query.data)
  if (latest !== server) setServer(latest)
  return { date, days, query }
}

/** 볼 수 없는 수업이면 일정에서 알린다. */
const TO_SCHEDULE = { need: 'schedule_read', notice: '수업 정보를 볼 수 없어 일정으로 돌아왔어요' } as const

/**
 * 복사해 새로 개설할 수업. 복사하지 않으면 classId는 null이다.
 * 상세에서 읽어 둔 값을 쓰지 않고 새로 읽은 것만 준다. 볼 수 없는 수업이면 일정으로 간다.
 */
export function useCopiedClass(classId: string | null) {
  const { data, isSuccess, isFetchedAfterMount, isFetching, refetch } = useCenterQuery(
    'class',
    [classId],
    (options, centerId) => listAdminClasses({ ...options, path: { centerId }, query: { classIds: [classId ?? ''] } }),
    { enabled: classId !== null, byId: true, returnTo: { path: 'classes', ...TO_SCHEDULE } },
  )
  const cls = classId !== null && isSuccess && isFetchedAfterMount ? data.classes[0] : undefined
  return {
    cls,
    failed: !cls && !isFetching && isFetchedAfterMount,
    reload: () => void refetch({ cancelRefetch: false }),
  }
}

/**
 * 수정할 수업의 지금 값. 상세에서 읽어 둔 값을 쓰지 않고 새로 읽은 것만 준다. 앞서 읽은 값을 고쳐 보내면 그사이 바뀐 것을 놓친다.
 * 볼 수 없는 수업이면 search(보던 날짜와 보기)의 일정으로 간다.
 */
export function useEditedClass(classId: string, search: string) {
  const { data, isSuccess, isFetchedAfterMount, isFetching, refetch } = useCenterQuery(
    'class',
    [classId],
    (options, centerId) => listAdminClasses({ ...options, path: { centerId }, query: { classIds: [classId] } }),
    { byId: true, returnTo: { path: `classes${search}`, ...TO_SCHEDULE } },
  )
  return {
    read: isSuccess && isFetchedAfterMount ? data : undefined,
    failed: !isSuccess && !isFetching && isFetchedAfterMount,
    isFetching,
    /** 이미 읽고 있으면 그 답을 함께 기다린다. */
    reload: () => refetch({ cancelRefetch: false }),
    /** 읽던 답은 버리고 새로 읽는다. 읽지 못했으면 undefined다. */
    reread: async () => {
      const { data, isError } = await refetch()
      return isError ? undefined : data
    },
  }
}

type Compared = Pick<Roster, 'startsAt' | 'endsAt' | 'classTypeId'>

/** 두 응답이 같은 때의 수업인지. 두 조회 사이에 수업이 수정되면 다르다. */
export function isSameClass(one: Compared, other: Compared): boolean {
  return (
    Date.parse(one.startsAt) === Date.parse(other.startsAt) &&
    Date.parse(one.endsAt) === Date.parse(other.endsAt) &&
    one.classTypeId === other.classTypeId
  )
}

/**
 * 화면의 일정에 이 수업의 인원이 새 명단과 다르게 남는지. 대리 취소, 폐강, 수강권 회수는 끝날 때 일정도 새로 읽게 하므로,
 * 그 답을 기다리는 중이거나 이미 왔으면 더 읽지 않는다. 그 전부터 읽던 답은 옛것일 수 있어 새로 읽는다.
 * 조회가 실패해도 isInvalidated가 true가 된다. 마지막 답이 실패였으면 변경 뒤의 읽기인지 다시 시도인지 알 수 없어 새로 읽는다.
 */
function isScheduleBehind(centerId: string, { classId, confirmed, waiting }: Roster): boolean {
  const shown = queryClient.getQueryCache().findAll({
    type: 'active',
    predicate: ({ queryKey: [area, , , itsCenterId, name] }) => area === 'center' && itsCenterId === centerId && name === 'classes',
  })
  return shown.some(({ state: { data, dataUpdatedAt, errorUpdatedAt, fetchStatus, isInvalidated } }) => {
    if (fetchStatus === 'fetching') return !isInvalidated || errorUpdatedAt > dataUpdatedAt
    const row = (data as AdminClassList | undefined)?.classes.find((it) => it.classId === classId)
    return row !== undefined && (row.confirmedCount !== confirmed.length || row.waitingCount !== waiting.length)
  })
}

/**
 * 수업 한 건과 그 명단. 명단 권한이 없으면 명단은 보내지 않는다.
 * 두 응답이 서로 다른 때의 것이면 둘 다 한 번만 다시 읽는다. 그래도 다르면 멈추고 outOfStep으로 알린다.
 * 볼 수 없는 수업이면 search(보던 날짜와 보기)의 일정으로 가서 알린다. 명단 권한만 잃었으면 명단 없이 이 수업에 머문다.
 *
 * 출석을 저장한 뒤의 다시 읽기는 화면을 막지 않는다. 다른 줄을 이어서 누를 수 있어야 한다. 처음 읽을 때, 손으로
 * 다시 읽을 때, 두 응답이 어긋날 때만 isFetching이 true다.
 *
 * 새로 읽은 명단의 인원이 앞과 다르고 일정이 뒤처져 있으면 일정도 다시 읽어 그 줄의 인원을 맞춘다.
 */
export function useClassDetail(classId: string, withRoster: boolean, search: string) {
  const centerId = useCenterScope()?.centerId ?? ''
  const returnTo: ReturnTo = { path: `classes${search}`, ...TO_SCHEDULE }
  const info = useCenterQuery(
    'class',
    [classId],
    (options, centerId) => listAdminClasses({ ...options, path: { centerId }, query: { classIds: [classId] } }),
    { byId: true, returnTo },
  )
  const roster = useCenterQuery(
    'classRoster',
    [classId],
    (options, centerId) => getClassRoster({ ...options, path: { centerId, classId } }),
    {
      enabled: withRoster,
      byId: true,
      returnTo: { ...returnTo, lost: { need: 'roster_read', path: `classes/${classId}${search}` } },
    },
  )
  /** due는 어긋나서 곧 다시 읽을 때, done은 이미 다시 읽은 뒤다. 다시 맞을 때까지 done에 머물러 되풀이하지 않는다. */
  const [reread, setReread] = useState<'none' | 'due' | 'done'>('none')
  /** 화면을 막고 읽는 중 */
  const [whole, setWhole] = useState(true)

  const cls = info.data?.classes[0]
  const isFetching = info.isFetching || roster.isFetching
  const settled = !isFetching && !info.isError && !roster.isError
  const same = settled && cls && roster.data ? isSameClass(cls, roster.data) : null
  const differs = same === false
  if (differs && reread === 'none') {
    setReread('due')
    setWhole(true)
  }
  if (isFetching && reread === 'due') setReread('done')
  if (same && reread !== 'none') setReread('none')
  if (whole && !isFetching && !(differs && reread !== 'done')) setWhole(false)

  const { refetch: refetchInfo } = info
  const { refetch: refetchRoster } = roster
  useEffect(() => {
    if (reread !== 'due') return
    void refetchInfo({ cancelRefetch: false })
    void refetchRoster({ cancelRefetch: false })
  }, [reread, refetchInfo, refetchRoster])

  const rosterNow = roster.data
  const people = rosterNow && `${rosterNow.confirmed.length}/${rosterNow.waiting.length}`
  const knownPeople = useRef(people)
  useEffect(() => {
    if (!rosterNow || people === knownPeople.current) return
    if (knownPeople.current !== undefined && isScheduleBehind(centerId, rosterNow)) rereadQueries(centerId, ['classes'])
    knownPeople.current = people
  }, [people, rosterNow, centerId])

  /** 화면을 막지 않고 둘 다 새로 읽는다. 앞서 보낸 조회의 답은 버린다. */
  const readQuietly = useCallback(() => rereadQueries(centerId, ['class', 'classRoster']), [centerId])

  function reload() {
    setWhole(true)
    void refetchInfo({ cancelRefetch: false })
    // 권한이 없어 보내지 않는 조회도 refetch를 부르면 나간다.
    if (withRoster) void refetchRoster({ cancelRefetch: false })
  }

  return {
    info,
    roster,
    cls,
    /** 진행 중과 끝남을 정하는 서버의 시각 */
    asOf: info.data?.asOf,
    /** 화면을 막고 읽는 중이거나, 서로 달라 곧 다시 읽는다. */
    isFetching: (whole && isFetching) || reread === 'due',
    /** 다시 읽어도 두 응답이 다르다. */
    outOfStep: reread === 'done' && (differs || (isFetching && !whole)),
    reload,
    /** 출석 줄이 저장한 뒤의 명단을 기다리는 데 쓰는 것 */
    reads: {
      /** 명단을 마지막으로 읽어 온 때 */
      readAt: roster.dataUpdatedAt,
      /** 명단을 새로 읽지 못했다. 보이는 값은 앞서 읽은 것이다. */
      failed: roster.isError && !roster.isFetching,
      byHand: whole && isFetching,
      reread: readQuietly,
    },
  }
}
