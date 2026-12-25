import { QueryClient, type Query } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 실패를 바로 보이고 사용자가 "다시 시도"를 누른다.
      retry: false,
      // 조회도 서버에 활동으로 세이고 기록에 남으므로 저절로 다시 읽지 않는다.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      staleTime: 0,
      gcTime: 5 * 60_000,
      // 기본값은 인터넷이 끊기면 요청을 멈춰 두었다가 이어 보낸다. 바로 보내고 실패를 보인다.
      networkMode: 'always',
    },
    // 변경이 연결이 돌아온 뒤 저절로 나가지 않게 한다.
    mutations: { retry: false, networkMode: 'always' },
  },
})

/** 조회 이름. 겹치지 않게 여기에 모은다. 작업마다 자기 업무의 줄만 더한다. */
export type QueryName =
  // 1-5 앱 관리자의 센터 목록
  | 'staffCenters'
  // 7-1 앱 관리자가 보는 센터 한 곳, 관리자 계정 목록
  | 'platformCenter'
  | 'staffAccounts'
  // 7-3 관리자 계정 한 건
  | 'staffAccount'
  // 3-3 센터의 수업 종류
  | 'classTypes'
  // 2-2 회원 목록과 회원 상세
  | 'members'
  | 'member'
  // 2-3 기간의 수업, 수업 한 건, 그 수업의 명단
  | 'classes'
  | 'class'
  | 'classRoster'
  // 3-2 등록 신청 목록, 이어 줄 예전 기록 후보, 펼친 후보의 예전 정보, 승인한 회원, 메뉴의 대기 건수
  | 'joinRequests'
  | 'linkCandidates'
  | 'candidateMember'
  | 'approvedLink'
  | 'pendingCount'
  // 4-4 공지 목록, 공지 한 건
  | 'notices'
  | 'notice'
  // 5-4 수업 템플릿 목록
  | 'classTemplates'
  // 6-1 코치 목록
  | 'coaches'
  // 6-2 코치 한 명
  | 'coach'
  // 6-3 예약 규칙
  | 'centerSettings'
  // 6-4 대시보드의 오늘 현황. 등록 승인 대기는 3-2의 pendingCount를 쓴다.
  | 'todaySummary'
  // 6-5 고른 기간의 처리 이력, 펼친 한 건
  | 'activities'
  | 'activity'
  // 7-6 앱 관리자 본인의 로그인 기록과 활동 기록
  | 'loginHistory'
  | 'activityHistory'

export type Condition = string | number | boolean | null

/**
 * 조회 키. 앞자리로 한꺼번에 지울 수 있게 이 셋으로만 만든다.
 * 화면은 직접 만들지 않고 usePlatformQuery와 useCenterQuery(api/queries.ts)를 쓴다.
 */
export const queryKeys = {
  me: (sessionNo: number, name: QueryName, ...conditions: Condition[]) =>
    ['me', sessionNo, name, ...conditions] as const,
  platform: (sessionNo: number, name: QueryName, ...conditions: Condition[]) =>
    ['platform', sessionNo, name, ...conditions] as const,
  center: (
    sessionNo: number,
    scopeNo: number,
    centerId: string,
    name: QueryName,
    ...conditions: Condition[]
  ) => ['center', sessionNo, scopeNo, centerId, name, ...conditions] as const,
}

/** 이 조회를 보는 화면이 남아 있는지 */
export function isWatched(queryKey: readonly unknown[]): boolean {
  const query = queryClient.getQueryCache().find({ queryKey, exact: true })
  return query !== undefined && query.getObserversCount() > 0
}

/** 떠난 화면의 조회를 지운다. 이름을 주면 그것만, 주지 않으면 모두다. 지금 화면이 보는 조회는 남는다. */
export function dropUnwatchedQueries(name?: QueryName) {
  queryClient.removeQueries({
    predicate: (query) => query.getObserversCount() === 0 && (name === undefined || query.queryKey[2] === name),
  })
}

/** 권한을 잃어 볼 수 없게 된 자료를 남기지 않는다. 갈래부터 다시 하기 바로 전에 부른다. */
export function dropAllQueries() {
  void queryClient.cancelQueries()
  queryClient.clear()
}

/**
 * 변경이 끝난 뒤 이 이름의 조회를 다시 읽는다. 보고 있는 것은 바로, 나머지는 다음에 열 때 읽는다.
 * 센터의 변경이면 그 센터의 조회만이다. 다른 센터로 옮겨 갔으면 아무것도 읽지 않는다.
 *
 * 읽던 중이면 그 답은 변경 전의 것일 수 있어 버리고 새로 읽는다. invalidateQueries는 자료가 있는 조회만 그렇게 하고,
 * 처음 읽는 조회는 가던 요청의 답을 새것으로 남긴다. 그래서 처음 읽는 것은 먼저 취소한다. silent를 주면 가던 답을
 * 기다리던 쪽이 실패하지 않고 새로 읽는 답을 이어 기다린다. 화면에는 계속 읽는 중으로 보인다.
 *
 * 대시보드의 오늘 현황은 일정과 명단에서 센 수라, 둘 가운데 하나를 읽으면 함께 읽는다. 변경마다 적지 않는다.
 */
export function rereadQueries(centerId: string | null, changed: readonly QueryName[]) {
  const counted = changed.includes('classes') || changed.includes('classRoster')
  const names: readonly QueryName[] = counted ? [...changed, 'todaySummary'] : changed
  const isNamed = ({ queryKey: [area, , ...rest] }: Query) => {
    if (area !== 'center') return names.includes(rest[0] as QueryName)
    const [, itsCenterId, name] = rest
    return itsCenterId === centerId && names.includes(name as QueryName)
  }
  void queryClient.cancelQueries({ predicate: (query) => query.state.data === undefined && isNamed(query) }, { silent: true })
  void queryClient.invalidateQueries({ predicate: isNamed })
}

/** 이 센터의 조회를 마지막으로 읽어 온 때. 변경이 끝난 뒤 새로 읽은 것인지 가를 때 쓴다. 읽은 적이 없으면 0이다. */
export function readAtOf(centerId: string, name: QueryName, ...conditions: Condition[]): number {
  const isIt = ({ queryKey: [area, , , itsCenterId, ...rest] }: { queryKey: readonly unknown[] }) =>
    area === 'center' && itsCenterId === centerId && JSON.stringify(rest) === JSON.stringify([name, ...conditions])
  return Math.max(0, ...queryClient.getQueryCache().findAll({ predicate: isIt }).map(({ state }) => state.dataUpdatedAt))
}

/** 센터를 바꾸거나 나올 때 앞 센터의 조회를 취소하고 지운다. */
export function dropCenterQueries() {
  const filter = { queryKey: ['center'] }
  void queryClient.cancelQueries(filter)
  queryClient.removeQueries(filter)
}
