import { QueryClient, queryOptions } from '@tanstack/react-query';

import type { MyCenters, PassList } from '../../../contracts/generated/member';
import type { LoginOwner, MemberResult } from '../api/auth-tokens';
import type { ApiResult } from '../api/result';

/**
 * 받아 둔 조회 결과를 보관하는 곳. 스프링의 @Cacheable 저장소와 비슷하다.
 * 자동 재시도는 하지 않는다. 다시 시도, 당겨서 새로고침, 앱 복귀, 재연결이 같은 일을 한다.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // always: 끊겨 있으면 연결을 기다리지 않고 바로 실패해 다시 시도를 보인다.
      queries: { retry: false, networkMode: 'always', refetchOnReconnect: true },
      // always가 아니면 끊긴 동안의 변경을 쌓아 뒀다가 연결될 때 저절로 보낸다.
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

/** 조회에 실패했다. 서버가 거절했으면 그 코드가 있다. */
export class ReadError extends Error {
  readonly code?: string;

  constructor(result: Exclude<MemberResult<unknown>, { kind: 'success' }>) {
    super(`조회하지 못했어요: ${result.kind}`);
    if (result.kind === 'rejected') this.code = result.code;
  }
}

/** 센터를 이용할 수 없게 됐다. 결과 자리에 이 값을 넣어 전에 받은 내용을 덮어쓴다. */
export const ACCESS_LOST = 'access-lost';

type Options = {
  client: QueryClient;
  /** session.call */
  call<T>(request: (accessToken: string) => Promise<ApiResult<T>>): Promise<MemberResult<T>>;
  api: {
    listMyCenters(accessToken: string): Promise<ApiResult<MyCenters>>;
    listPasses(accessToken: string, centerId: string): Promise<ApiResult<PassList>>;
  };
};

/**
 * 로그인한 회원의 조회. 키는 [계정 U, 세션 S, ...]로 시작하고, 센터의 것은 그 뒤에 센터 C가 온다.
 * 키가 다르면 다른 칸이라, 늦게 온 이전 센터의 응답이 지금 센터의 화면에 들어올 수 없다.
 */
export function createMemberQueries({ client, call, api }: Options) {
  const centersKey = ({ userId, sessionId }: LoginOwner) => [userId, sessionId, 'my-centers'];
  const centerKey = ({ userId, sessionId }: LoginOwner, centerId: string) => [
    userId,
    sessionId,
    'center',
    centerId,
  ];

  async function read<T>(request: (accessToken: string) => Promise<ApiResult<T>>): Promise<T> {
    const result = await call(request);
    if (result.kind !== 'success') throw new ReadError(result);
    return result.data;
  }

  /** 센터 안의 조회는 모두 이 함수로 한다. 접근이 거절되면 내 센터 목록(09)부터 다시 읽는다. */
  async function readInCenter<T>(
    owner: LoginOwner,
    request: (accessToken: string) => Promise<ApiResult<T>>,
  ): Promise<T | typeof ACCESS_LOST> {
    try {
      return await read(request);
    } catch (error) {
      if (!(error instanceof ReadError) || error.code !== 'ACCESS_DENIED') throw error;
      void client.invalidateQueries({ queryKey: centersKey(owner) });
      return ACCESS_LOST;
    }
  }

  return {
    /** 09 */
    centers: (owner: LoginOwner) =>
      queryOptions({ queryKey: centersKey(owner), queryFn: () => read(api.listMyCenters) }),

    /** 17 */
    passes: (owner: LoginOwner, centerId: string) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'passes'],
        queryFn: () => readInCenter(owner, (token) => api.listPasses(token, centerId)),
      }),

    /** 떠난 센터의 내용을 지운다. 아직 오지 않은 응답도 함께 버려진다. */
    forgetCenter(owner: LoginOwner, centerId: string) {
      client.removeQueries({ queryKey: centerKey(owner, centerId) });
    },
  };
}
