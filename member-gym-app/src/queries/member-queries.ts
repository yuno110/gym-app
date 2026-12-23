import { onlineManager, QueryClient, queryOptions } from '@tanstack/react-query';

import type { MyCenters, PassList } from '../../../contracts/generated/member';
import type { LoginOwner, MemberResult } from '../api/auth-tokens';
import type { ApiResult } from '../api/result';

/**
 * 끊긴 조회를 다시 보내기 전에 기다리는 시간. 연결이 돌아왔다고 알린 뒤에도 와이파이가 실제로
 * 통하기까지 몇 초가 걸린다. 1초 뒤와 다시 4초 뒤에 보내 처음 실패부터 5초까지 기다려 본다.
 */
const RETRY_DELAYS_MS = [1_000, 4_000];

/** 휴대폰이 끊긴 것이 분명하면 다시 보내지 않고 바로 알린다. */
function shouldRetry(failureCount: number, error: Error) {
  return (
    failureCount < RETRY_DELAYS_MS.length &&
    onlineManager.isOnline() &&
    error instanceof ReadError &&
    error.connectionLost
  );
}

/**
 * 받아 둔 조회 결과를 보관하는 곳. 스프링의 @Cacheable 저장소와 비슷하다.
 * 조회만 통신이 끊겼을 때 잠깐 다시 시도한다. 그 뒤에는 다시 시도, 당겨서 새로고침, 앱 복귀, 재연결이 다시 읽는다.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // always: 끊겨 있으면 연결을 기다리지 않고 바로 실패해 다시 시도를 보인다.
      queries: {
        retry: shouldRetry,
        retryDelay: (failureCount) => RETRY_DELAYS_MS[failureCount],
        networkMode: 'always',
        refetchOnReconnect: true,
      },
      // always가 아니면 끊긴 동안의 변경을 쌓아 뒀다가 연결될 때 저절로 보낸다.
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

/** 조회에 실패했다. 서버가 거절했으면 그 코드가 있다. */
export class ReadError extends Error {
  readonly code?: string;
  /** 조회 요청이 답을 받지 못하고 끊겼다. 다시 보내도 된다. */
  readonly connectionLost: boolean;

  constructor(result: Exclude<MemberResult<unknown>, { kind: 'success' }>, connectionLost: boolean) {
    super(`조회하지 못했어요: ${result.kind}`);
    this.connectionLost = connectionLost;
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
    // 토큰 갱신(A5)이 끊긴 것은 다시 보내지 않는다. 서버가 이미 쓴 갱신 토큰을 또 받으면 로그인을 끝낸다.
    let requestLost = false;
    const result = await call(async (accessToken) => {
      const response = await request(accessToken);
      requestLost = response.kind === 'no-response' && response.reason === 'network';
      return response;
    });
    if (result.kind !== 'success') {
      throw new ReadError(result, result.kind === 'no-response' && requestLost);
    }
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
