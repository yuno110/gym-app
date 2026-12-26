import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useCenterSelection } from '@/access/center-selection'
import { useCenterScope } from '@/access/scope'
import { dropAllQueries, dropUnwatchedQueries, isWatched, queryClient, queryKeys, type Condition, type QueryName } from '@/lib/query'
import { restartEntry, type ReturnTo } from '@/session/refresh'
import { useSession } from '@/session/session'
import { callApi } from './client'
import { isAccessDenied, isMissingTarget } from './errors'
import type { ApiResult } from './result'
import type { Send } from './send'

/** 조회의 실패. 서버의 코드가 필요하면 result에서 읽는다. */
export class QueryFailure extends Error {
  readonly result: Exclude<ApiResult<unknown>, { kind: 'success' }>

  constructor(result: QueryFailure['result']) {
    super('조회하지 못했다')
    this.result = result
  }
}

/**
 * 센터 밖에서 앱 관리자가 하는 조회. send가 쓰는 값은 conditions에 모두 넣는다. 값이 바뀌면 새로 읽는다.
 *
 *   usePlatformQuery('staffCenters', [], (options) => listStaffCenters(options))
 */
export function usePlatformQuery<T>(name: QueryName, conditions: Condition[], send: Send<T>) {
  const sessionNo = useSession((state) => state.sessionNo)
  return useQuery<T, QueryFailure>({
    queryKey: queryKeys.platform(sessionNo, name, ...conditions),
    queryFn: ({ queryKey }) => read(queryKey, JSON.stringify([sessionNo, name, conditions]), callApi(send)),
  })
}

/**
 * 센터 밖에서 앱 관리자가 하는, 앞에서부터 이어 읽는 조회. send는 이어 볼 자리(처음이면 null)를 함께 받고,
 * nextOf는 받은 한 쪽에서 다음 자리를 준다. 더 없으면 undefined다.
 *
 * start는 처음부터 읽을 때마다 새로 주는 번호다. 번호가 다르면 다른 조회라, 앞 조건의 답이 늦게 와도 섞이지 않고
 * 앞에 이어 본 만큼을 한꺼번에 다시 읽지도 않는다. 화면을 떠나면 읽은 것을 바로 버린다.
 */
export function usePlatformPages<T>(
  name: QueryName,
  conditions: Condition[],
  start: number,
  send: (options: Parameters<Send<T[]>>[0], after: string | null) => ReturnType<Send<T[]>>,
  nextOf: (page: T[]) => string | undefined,
) {
  const sessionNo = useSession((state) => state.sessionNo)
  const queryKey = queryKeys.platform(sessionNo, name, start, ...conditions)
  const query = useInfiniteQuery<T[], QueryFailure, InfiniteData<T[], string | null>, typeof queryKey, string | null>({
    queryKey,
    queryFn: ({ pageParam }) =>
      read(queryKey, JSON.stringify([sessionNo, name, conditions]), callApi((options) => send(options, pageParam))),
    initialPageParam: null,
    getNextPageParam: nextOf,
    gcTime: 0,
  })
  const { data, error, isFetching, isFetchingNextPage, isFetchNextPageError, hasNextPage, fetchNextPage, refetch } = query
  const failure = isFetching ? null : error
  const rows = useMemo(() => data?.pages.flat(), [data])

  return {
    /** 지금까지 이어 읽은 것. 처음 읽는 중이거나 그것에 실패했으면 undefined다. 읽은 것이 바뀔 때만 새 배열이다. */
    rows,
    /** 처음부터 읽는 중 */
    isReading: isFetching && !isFetchingNextPage,
    /** 처음부터 읽지 못했다. 앞서 읽은 rows는 남는다. */
    failure: isFetchNextPageError ? null : failure,
    /** 이어 읽는 중 */
    isReadingMore: isFetchingNextPage,
    /** 이어 읽지 못했다. */
    moreFailure: isFetchNextPageError ? failure : null,
    hasMore: hasNextPage,
    /** 이어 읽는다. 읽는 중에 다시 불러도 한 번만 나간다. */
    readMore: () => void fetchNextPage({ cancelRefetch: false }),
    /** 처음부터 다시 읽는다. 이어 본 것은 버리고, 이어 읽던 중이면 그 답도 버린다. */
    reread: () => {
      const wasMore = queryClient.getQueryState(queryKey)?.fetchMeta?.fetchMore !== undefined
      queryClient.setQueryData<InfiniteData<T[], string | null>>(queryKey, (old) =>
        old && { pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) },
      )
      void refetch({ cancelRefetch: wasMore })
    },
  }
}

/**
 * 지금 센터의 조회. 센터를 바꾸면 앞 센터의 응답은 늦게 와도 버린다. 나머지는 usePlatformQuery와 같다.
 * 권한이 없거나 조건이 틀려 보내지 않을 때는 enabled에 false를 준다. 그때도 refetch를 부르면 나가므로 부르지 않는다.
 * 403이면 본인과 소속을 다시 확인하고 첫 화면으로 간다. 상세처럼 자기 목록으로 가야 하면 returnTo를 주고,
 * 돌아온 까닭을 알리려면 그 안에 notice를, 어느 권한만 잃었을 때 다른 화면을 열려면 lost를 함께 준다.
 * 조건이 주소의 ID뿐이면 byId를 준다. ID의 모양이 틀려 거절된 것(INVALID_INPUT)도 403처럼 returnTo로 간다.
 *
 *   useCenterQuery('member', [memberId], (options, centerId) => getCenterMember({ ...options, path: { centerId, memberId } }))
 */
export function useCenterQuery<T>(
  name: QueryName,
  conditions: Condition[],
  send: (options: Parameters<Send<T>>[0], centerId: string) => ReturnType<Send<T>>,
  { enabled = true, returnTo, byId = false }: { enabled?: boolean; returnTo?: ReturnTo; byId?: boolean } = {},
) {
  const sessionNo = useSession((state) => state.sessionNo)
  const scopeNo = useCenterSelection((state) => state.scopeNo)
  const centerId = useCenterScope()?.centerId ?? ''
  return useQuery<T, QueryFailure>({
    queryKey: queryKeys.center(sessionNo, scopeNo, centerId, name, ...conditions),
    queryFn: ({ queryKey }) =>
      read(
        queryKey,
        JSON.stringify([sessionNo, centerId, name, conditions]),
        callApi((options) => send(options, centerId), { dropOnCenterChange: true }),
        returnTo,
        byId ? isMissingTarget : isAccessDenied,
      ),
    enabled: enabled && centerId !== '',
  })
}

/** 403을 받아 본인과 소속을 다시 확인하게 한 조회. 확인한 뒤에도 거절되면 확인을 되풀이하지 않는다. */
const denied = new Set<string>()
/** 403 때문에 본인과 소속을 다시 확인하게 한 횟수 */
let rechecks = 0

/** id는 전환 번호를 뺀 조회의 이름이다. 센터에 다시 들어가도 같은 조회인지 안다. */
async function read<T>(
  queryKey: readonly unknown[],
  id: string,
  call: Promise<ApiResult<T>>,
  returnTo?: ReturnTo,
  isDenied = isAccessDenied,
): Promise<T> {
  const rechecksBefore = rechecks
  const result = await call
  if (result.kind === 'success') {
    denied.delete(id)
    return result.data
  }
  if (isDenied(result)) {
    onDenied(queryKey, id, rechecks !== rechecksBefore, returnTo)
  }
  throw new QueryFailure(result)
}

function onDenied(queryKey: readonly unknown[], id: string, alreadyRechecked: boolean, returnTo?: ReturnTo) {
  if (alreadyRechecked) {
    // 함께 보낸 다른 조회의 403으로 이미 다시 확인했다. 한 번으로 합친다. 그사이 새로 보낸 것이 있으면 그 결과를 따른다.
    if (!queryClient.getQueryState(queryKey)) denied.add(id)
  } else if (!isWatched(queryKey)) {
    // 이 조회를 보던 화면을 떠났다. 그 화면의 자료만 지우고 지금 화면은 그대로 둔다.
    dropUnwatchedQueries()
  } else if (!denied.has(id)) {
    denied.add(id)
    rechecks += 1
    // 볼 수 없게 된 자료를 남기지 않고, 권한이 남은 화면부터 다시 연다.
    dropAllQueries()
    restartEntry(returnTo)
  }
}
