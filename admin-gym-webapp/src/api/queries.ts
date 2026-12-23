import { useQuery } from '@tanstack/react-query'
import { useCenterSelection } from '@/access/center-selection'
import { useCenterScope } from '@/access/scope'
import { queryClient, queryKeys, type Condition, type QueryName } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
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
    queryFn: () => read(JSON.stringify([sessionNo, name, conditions]), callApi(send)),
  })
}

/**
 * 지금 센터의 조회. 센터를 바꾸면 앞 센터의 응답은 늦게 와도 버린다. 나머지는 usePlatformQuery와 같다.
 *
 *   useCenterQuery('member', [memberId], (options, centerId) => getCenterMember({ ...options, path: { centerId, memberId } }))
 */
export function useCenterQuery<T>(
  name: QueryName,
  conditions: Condition[],
  send: (options: Parameters<Send<T>>[0], centerId: string) => ReturnType<Send<T>>,
) {
  const sessionNo = useSession((state) => state.sessionNo)
  const scopeNo = useCenterSelection((state) => state.scopeNo)
  const centerId = useCenterScope()?.centerId ?? ''
  return useQuery<T, QueryFailure>({
    queryKey: queryKeys.center(sessionNo, scopeNo, centerId, name, ...conditions),
    queryFn: () =>
      read(
        JSON.stringify([sessionNo, centerId, name, conditions]),
        callApi((options) => send(options, centerId), { dropOnCenterChange: true }),
      ),
    enabled: centerId !== '',
  })
}

/** 403을 받아 본인과 소속을 다시 확인하게 한 조회. 확인한 뒤에도 거절되면 확인을 되풀이하지 않는다. */
const denied = new Set<string>()

async function read<T>(id: string, call: Promise<ApiResult<T>>): Promise<T> {
  const result = await call
  if (result.kind === 'success') {
    denied.delete(id)
    return result.data
  }
  if (result.kind === 'rejected' && errorHandling(result.code) === 'recheck-access' && !denied.has(id)) {
    denied.add(id)
    // 볼 수 없게 된 자료를 남기지 않고, 권한이 남은 첫 화면부터 다시 연다.
    void queryClient.cancelQueries()
    queryClient.clear()
    restartEntry()
  }
  throw new QueryFailure(result)
}
