import { useQuery } from '@tanstack/react-query'
import { useCenterSelection } from '@/access/center-selection'
import { useCenterScope } from '@/access/scope'
import { dropUnwatchedQueries, isWatched, queryClient, queryKeys, type Condition, type QueryName } from '@/lib/query'
import { restartEntry, type ReturnTo } from '@/session/refresh'
import { useSession } from '@/session/session'
import { callApi } from './client'
import { errorHandling } from './errors'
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
 * 지금 센터의 조회. 센터를 바꾸면 앞 센터의 응답은 늦게 와도 버린다. 나머지는 usePlatformQuery와 같다.
 * 권한이 없거나 조건이 틀려 보내지 않을 때는 enabled에 false를 준다. 그때도 refetch를 부르면 나가므로 부르지 않는다.
 * 403이면 본인과 소속을 다시 확인하고 첫 화면으로 간다. 상세처럼 자기 목록으로 가야 하면 returnTo를 주고,
 * 돌아온 까닭을 알리려면 그 안에 notice를, 어느 권한만 잃었을 때 다른 화면을 열려면 lost를 함께 준다.
 *
 *   useCenterQuery('member', [memberId], (options, centerId) => getCenterMember({ ...options, path: { centerId, memberId } }))
 */
export function useCenterQuery<T>(
  name: QueryName,
  conditions: Condition[],
  send: (options: Parameters<Send<T>>[0], centerId: string) => ReturnType<Send<T>>,
  { enabled = true, returnTo }: { enabled?: boolean; returnTo?: ReturnTo } = {},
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
): Promise<T> {
  const rechecksBefore = rechecks
  const result = await call
  if (result.kind === 'success') {
    denied.delete(id)
    return result.data
  }
  if (result.kind === 'rejected' && errorHandling(result.code) === 'recheck-access') {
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
    void queryClient.cancelQueries()
    queryClient.clear()
    restartEntry(returnTo)
  }
}
