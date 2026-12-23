import { QueryClient } from '@tanstack/react-query'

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
  'staffCenters'

type Condition = string | number | boolean | null

/**
 * 조회 키. 앞자리로 한꺼번에 지울 수 있게 이 셋으로만 만든다.
 * sessionNo는 useSession, scopeNo(센터 전환 번호)는 작업 1-5의 센터 고르기에서 읽는다.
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
