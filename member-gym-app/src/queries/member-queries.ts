import {
  notifyManager,
  onlineManager,
  QueryClient,
  queryOptions,
  type QueryFilters,
  type QueryKey,
} from '@tanstack/react-query';

import type {
  AnnouncementDetail,
  Announcements,
  CalendarDays,
  CenterSearch,
  ClassDetail,
  ClassList,
  DisconnectPreview,
  MyCenters,
  MyProfile,
  Notifications,
  PassHistory,
  PassList,
  Schedule,
  SignupStatus,
} from '../../../contracts/generated/member';
import type { CallOptions, LoginOwner, MemberResult } from '../api/auth-tokens';
import type { ApiResult } from '../api/result';
import { addDays, addMonths, monthOf } from '../dates/calendar';

/**
 * 답 없이 끊긴 조회를 실패로 보이기 전에 다시 보내는 간격과 횟수. 연결이 돌아왔다고 알린 뒤에도
 * 몇 초는 통하지 않을 수 있어, 그동안은 실패 안내보다 갱신 표시를 먼저 보인다.
 */
const RETRY_EVERY_MS = 1_000;
const RETRY_COUNT = 5;

/** 통신 실패 안내가 떠 있는 동안 조용히 다시 읽는 간격. 이때도 끊기면 위의 재시도를 거친다. */
const RECHECK_EVERY_MS = 3_000;

/** 조회에 실패했다. 서버가 거절했으면 그 코드가 있다. */
export class ReadError extends Error {
  readonly code?: string;
  /** 조회 요청이 답을 받지 못했다. 저절로 다시 보내도 된다. */
  readonly lost?: 'network' | 'timeout';

  constructor(
    result: Exclude<MemberResult<unknown>, { kind: 'success' }>,
    lost?: 'network' | 'timeout',
  ) {
    super(`조회하지 못했어요: ${result.kind}`);
    this.lost = lost;
    if (result.kind === 'rejected') this.code = result.code;
  }
}

/**
 * 실패를 보이고 있는 조회인지. 조용히 다시 읽는 동안에도 참이라 안내가 깜빡이지 않는다.
 * 라이브러리는 받아 둔 내용이 없는 조회를 다시 읽을 때 isError를 지우므로 실패한 횟수로 본다.
 */
export function hasFailed(read: { data?: unknown; status: string; errorUpdateCount: number }) {
  return read.data === undefined ? read.errorUpdateCount > 0 : read.status === 'error';
}

/**
 * 받아 둔 조회 결과를 보관하는 곳. 스프링의 @Cacheable 저장소와 비슷하다.
 * 앱 복귀와 재연결 때 다시 읽는 일은 라이브러리 대신 아래의 readAgain이 한다.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 휴대폰이 끊긴 것이 분명하면 다시 보내지 않고 바로 알린다.
        retry: (failureCount, error) =>
          failureCount < RETRY_COUNT &&
          onlineManager.isOnline() &&
          error instanceof ReadError &&
          error.lost === 'network',
        retryDelay: RETRY_EVERY_MS,
        refetchInterval: ({ state }) =>
          onlineManager.isOnline() && state.error instanceof ReadError && state.error.lost
            ? RECHECK_EVERY_MS
            : false,
        // always: 끊겨 있으면 연결을 기다리지 않고 바로 실패해 다시 시도를 보인다.
        networkMode: 'always',
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
      },
      // always가 아니면 끊긴 동안의 변경을 쌓아 뒀다가 연결될 때 저절로 보낸다.
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

/** 센터를 이용할 수 없게 됐다. 결과 자리에 이 값을 넣어 전에 받은 내용을 덮어쓴다. */
export const ACCESS_LOST = 'access-lost';

/**
 * 새 예약을 받지 않는 센터에서 내 예약도 대기도 없는 수업이다(14의 STATE_CHANGED). 취소했거나, 이미 끝났거나,
 * 예약하기 전에 센터가 닫혔다. 어느 쪽이든 이 수업에서 더 보거나 할 것이 없다.
 */
export const NOTHING_LEFT = 'nothing-left';

/** 센터가 공지를 닫았다(26·27의 STATE_CHANGED). */
export const NOTICES_CLOSED = 'notices-closed';
/** 공지를 볼 수 없다는 답을 받고 까닭을 확인하는 중이다. 확인할 때까지 전에 받은 내용을 가린다. */
export const NOTICE_CHECKING = 'notice-checking';
/** 센터는 그대로인데 이 공지만 볼 수 없다. */
export const NOTICE_DENIED = 'notice-denied';
/** 센터가 지운 공지다. */
export const NOTICE_DELETED = 'notice-deleted';

/** 공지 상세(27)를 읽은 결과 */
export type NoticeRead =
  | AnnouncementDetail
  | typeof ACCESS_LOST
  | typeof NOTICES_CLOSED
  | typeof NOTICE_CHECKING
  | typeof NOTICE_DENIED
  | typeof NOTICE_DELETED;

/** 서버가 받는 가장 늦은 날짜. 예정된 일정은 여기까지 한 번에 읽는다. */
const LAST_DAY = '9999-12-31';

/** 홀딩하거나 홀딩을 줄일 기간에 그 수강권으로 한 예약이나 대기 */
export type HoldConflict = Pick<
  Schedule[number],
  'classId' | 'title' | 'startsAt' | 'status' | 'period'
> & {
  /** 회원이 지금 앱에서 취소할 수 있는지 */
  canCancel: boolean;
};

type Options = {
  client: QueryClient;
  /** session.call */
  call<T>(
    request: (accessToken: string) => Promise<ApiResult<T>>,
    options: CallOptions,
  ): Promise<MemberResult<T>>;
  /** 처음부터 다시 읽을 때 부른다. A5의 답을 잃은 뒤에도 다시 갱신할 수 있게 한다. */
  allowRenewal(): void;
  /** 02로 지금도 회원인지 확인한다. 회원이 아니면 로그인을 끝내는 일까지 한다. */
  confirmMember(): Promise<MemberResult<SignupStatus>>;
  api: {
    listMyCenters(accessToken: string, signal: AbortSignal): Promise<ApiResult<MyCenters>>;
    searchCenters(
      accessToken: string,
      query: string,
      signal: AbortSignal,
    ): Promise<ApiResult<CenterSearch>>;
    listPasses(
      accessToken: string,
      centerId: string,
      signal: AbortSignal,
    ): Promise<ApiResult<PassList>>;
    getPassHistory(
      accessToken: string,
      passId: string,
      signal: AbortSignal,
    ): Promise<ApiResult<PassHistory>>;
    listClasses(
      accessToken: string,
      centerId: string,
      day: string,
      signal: AbortSignal,
    ): Promise<ApiResult<ClassList>>;
    getClass(
      accessToken: string,
      classId: string,
      signal: AbortSignal,
    ): Promise<ApiResult<ClassDetail>>;
    getCalendar(
      accessToken: string,
      centerId: string,
      range: { fromDate: string; untilDate: string },
      signal: AbortSignal,
    ): Promise<ApiResult<CalendarDays>>;
    listMyBookings(
      accessToken: string,
      centerId: string,
      range: { fromDate: string; untilDate: string },
      signal: AbortSignal,
    ): Promise<ApiResult<Schedule>>;
    previewDisconnect(
      accessToken: string,
      centerId: string,
      signal: AbortSignal,
    ): Promise<ApiResult<DisconnectPreview>>;
    getProfile(accessToken: string, signal: AbortSignal): Promise<ApiResult<MyProfile>>;
    listNotices(
      accessToken: string,
      centerId: string,
      signal: AbortSignal,
    ): Promise<ApiResult<Announcements>>;
    getNotice(
      accessToken: string,
      centerId: string,
      announcementId: string,
      signal: AbortSignal,
    ): Promise<ApiResult<AnnouncementDetail>>;
    listNotifications(
      accessToken: string,
      centerId: string | null,
      signal: AbortSignal,
    ): Promise<ApiResult<Notifications>>;
  };
};

/**
 * 로그인한 회원의 조회. 키는 [계정 U, 세션 S, ...]로 시작하고, 센터의 것은 그 뒤에 센터 C가 온다.
 * 키가 다르면 다른 칸이라, 늦게 온 이전 센터의 응답이 지금 센터의 화면에 들어올 수 없다.
 */
export function createMemberQueries({
  client,
  call,
  allowRenewal,
  confirmMember,
  api,
}: Options) {
  const centersKey = ({ userId, sessionId }: LoginOwner) => [userId, sessionId, 'my-centers'];
  const searchKey = ({ userId, sessionId }: LoginOwner) => [userId, sessionId, 'search'];
  const profileKey = ({ userId, sessionId }: LoginOwner) => [userId, sessionId, 'profile'];
  const centerKey = ({ userId, sessionId }: LoginOwner, centerId: string) => [
    userId,
    sessionId,
    'center',
    centerId,
  ];
  // 예약이나 홀딩이 바뀌어도 공지는 그대로라서, 그때 함께 다시 읽거나 버리지 않게 따로 둔다.
  const noticesKey = ({ userId, sessionId }: LoginOwner, centerId: string) => [
    userId,
    sessionId,
    'notices',
    centerId,
  ];
  const inboxKey = ({ userId, sessionId }: LoginOwner) => [userId, sessionId, 'inbox'];
  const removeCenter = (owner: LoginOwner, centerId: string) => {
    client.removeQueries({ queryKey: centerKey(owner, centerId) });
    client.removeQueries({ queryKey: noticesKey(owner, centerId) });
    client.removeQueries({ queryKey: [...inboxKey(owner), centerId] });
  };

  async function read<T>(request: (accessToken: string) => Promise<ApiResult<T>>): Promise<T> {
    // 토큰 갱신(A5)이 끊긴 것은 다시 보내지 않는다. 서버가 이미 쓴 갱신 토큰을 또 받으면 로그인을 끝낸다.
    // automatic은 함께 되풀이되던 다른 조회가 그 A5를 다시 보내는 것도 막는다.
    let lost: 'network' | 'timeout' | undefined;
    const result = await call(async (accessToken) => {
      const response = await request(accessToken);
      lost = response.kind === 'no-response' ? response.reason : undefined;
      return response;
    }, { automatic: true });
    if (result.kind !== 'success') {
      throw new ReadError(result, result.kind === 'no-response' ? lost : undefined);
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

  /** 받아 둔 09에서 새 예약을 받지 않는 센터인지 */
  const isClosed = (owner: LoginOwner, centerId: string) =>
    client
      .getQueryData<MyCenters>(centersKey(owner))
      ?.active?.some((center) => center.centerId === centerId && !center.canBrowseClasses) === true;

  /** 센터의 본인 일정(16) 가운데 period의 것만 읽는다. 예정인지 지났는지는 서버가 정한다. */
  async function readSchedule(
    owner: LoginOwner,
    centerId: string,
    range: { fromDate: string; untilDate: string },
    period: Schedule[number]['period'],
    signal: AbortSignal,
  ): Promise<Schedule | typeof ACCESS_LOST> {
    const schedule = await readInCenter(owner, (token) =>
      api.listMyBookings(token, centerId, range, signal),
    );
    return schedule === ACCESS_LOST ? schedule : schedule.filter((item) => item.period === period);
  }

  /** 겹친 일정(16) 하나의 14를 읽어 이 수강권으로 한 것이면 돌려준다. 그사이 없어졌거나 볼 수 없으면 뺀다. */
  async function readConflict(
    { classId, title, startsAt, status, period }: Schedule[number],
    passId: string,
    signal: AbortSignal,
  ): Promise<HoldConflict | null> {
    try {
      const detail = await read((token) => api.getClass(token, classId, signal));
      if (!detail.mine || detail.selectedPassId !== passId) return null;
      const canCancel = detail.canCancelBooking || detail.canCancelWait;
      return { classId, title, startsAt, status, period, canCancel };
    } catch (error) {
      const code = error instanceof ReadError ? error.code : undefined;
      if (code === 'ACCESS_DENIED' || code === 'STATE_CHANGED') return null;
      throw error;
    }
  }

  /**
   * 화면에 붙어 있는 조회를 처음부터 다시 읽는다. 기다리던 요청은 버리고 실패 안내도 지운다.
   * 조회 요청만 끊는다. 진행 중인 토큰 갱신(A5)은 끝까지 두고, 새 조회도 그 결과를 함께 기다린다.
   */
  function restart(filters: QueryFilters = {}) {
    allowRenewal();
    notifyManager.batch(() => {
      for (const query of client.getQueryCache().findAll({ ...filters, type: 'active' })) {
        if (query.state.data === undefined) query.reset();
        else if (hasFailed(query.state)) query.setState({ status: 'success', error: null });
      }
      void client.refetchQueries({ ...filters, type: 'active' });
    });
  }

  /** 화면에 보이는 것을 모두 다시 읽는다. */
  const readAgain = () => restart();

  const centers = (owner: LoginOwner) =>
    queryOptions({
      queryKey: centersKey(owner),
      queryFn: ({ signal }) => read((token) => api.listMyCenters(token, signal)),
    });

  /** 다른 조회에 필요한 09를 새로 읽는다. 이미 읽는 중이면 그 답을 함께 기다린다. */
  async function readCenters(owner: LoginOwner): Promise<MyCenters> {
    try {
      return await client.fetchQuery({ ...centers(owner), staleTime: 0 });
    } catch (error) {
      if (!(error instanceof ReadError) || error.lost !== 'network') throw error;
      // 09가 이미 여러 번 다시 보낸 뒤다. 부른 조회가 그만큼을 또 되풀이하지 않게 한다.
      throw new ReadError({ kind: 'no-response', reason: 'network' }, 'timeout');
    }
  }

  /** 센터가 공지를 닫아 거절됐으면(26·27의 STATE_CHANGED) 09도 다시 읽는다. */
  async function readNotices<T>(owner: LoginOwner, work: () => Promise<T>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof ReadError) || error.code !== 'STATE_CHANGED') throw error;
      void client.invalidateQueries({ queryKey: centersKey(owner) });
      return NOTICES_CLOSED;
    }
  }

  /**
   * 27의 ACCESS_DENIED만으로는 까닭을 알 수 없다. 02를 한 번, 이어서 09를 읽어 정한다.
   * 확인하지 못하면 오류로 끝나고, 27부터 다시 읽을 때 새로 확인한다.
   */
  async function explainDenial(owner: LoginOwner, centerId: string) {
    const member = await confirmMember();
    if (member.kind !== 'success') {
      throw new ReadError(member, member.kind === 'no-response' ? member.reason : undefined);
    }
    // 회원이 아니면 confirmMember가 이미 로그인을 끝내고 있다.
    if (!member.data.registered) throw new ReadError({ kind: 'dropped' });
    const { active } = await readCenters(owner);
    return active.some((center) => center.centerId === centerId) ? NOTICE_DENIED : ACCESS_LOST;
  }

  let network: string | null | undefined;

  return {
    readAgain,

    /** 한 화면의 여러 조회 가운데 실패한 것 하나만 다시 읽는다. */
    readPart: (queryKey: QueryKey) => restart({ queryKey }),

    /**
     * 휴대폰이 지금 쓰는 망의 종류를 알린다. 끊겼으면 null이다. 휴대폰 데이터에서 와이파이로 넘어갈
     * 때처럼 계속 연결돼 있어도, 이전 망으로 나간 요청은 답이 오지 않을 수 있어 다시 읽는다.
     */
    setNetwork(next: string | null) {
      if (next === network) return;
      const first = network === undefined;
      network = next;
      onlineManager.setOnline(next !== null);
      if (next !== null && !first) readAgain();
    },

    /** 09 */
    centers,

    /** 05. 검색어마다 다른 칸이라 늦게 온 이전 검색어의 결과가 지금 목록을 덮지 않는다. */
    search: (owner: LoginOwner, query: string) =>
      queryOptions({
        queryKey: [...searchKey(owner), query],
        queryFn: ({ signal }) => read((token) => api.searchCenters(token, query, signal)),
      }),

    /** 센터의 신청 상태가 바뀌었다. 09와 보고 있는 05를 다시 읽고, 모두 읽었으면 true다. */
    async refreshCenters(owner: LoginOwner): Promise<boolean> {
      const keys = [centersKey(owner), searchKey(owner)];
      client.removeQueries({ queryKey: searchKey(owner), type: 'inactive' });
      await Promise.all(keys.map((queryKey) => client.refetchQueries({ queryKey })));
      return keys.every((queryKey) =>
        client
          .getQueryCache()
          .findAll({ queryKey })
          .every(({ state }) => state.status === 'success'),
      );
    },

    /**
     * 예약이나 대기가 바뀌었다. 09, 17과 보고 있는 13~16을 다시 읽고, 모두 읽었으면 true다.
     * 수강권 탭은 가려져 있어도 바로 맞도록 17은 늘 다시 읽는다. 보고 있지 않은 날의 수업과 내 일정은
     * 버려서 그 화면을 열 때 새로 읽는다.
     * change는 처리된 일의 결과이고, 처리되지 않았으면 없다. 예약했거나 대기하면 목록을 다시 읽지 못해도
     * 예약하기가 남지 않도록 먼저 바꿔 둔다. 새 예약을 받지 않는 센터에서 취소하면 14를 다시 읽지 않는다.
     */
    async refreshClass(
      owner: LoginOwner,
      { centerId, classId }: { centerId: string; classId: string },
      change?: 'confirmed' | 'waiting' | 'cancelled',
    ): Promise<boolean> {
      const center = centerKey(owner, centerId);
      const detail = this.classDetail(owner, centerId, classId);
      const ended = change === 'cancelled' && isClosed(owner, centerId);
      for (const part of ['classes', 'calendar', 'class', 'upcoming', 'past', 'history', 'conflicts']) {
        client.removeQueries({ queryKey: [...center, part], type: 'inactive' });
      }
      const sheet = client.getQueryCache().find({ queryKey: detail.queryKey });
      if (change && change !== 'cancelled') {
        client.setQueriesData<ClassList | typeof ACCESS_LOST>(
          { queryKey: [...center, 'classes'] },
          (cards) =>
            Array.isArray(cards)
              ? cards.map((card) => (card.classId === classId ? { ...card, action: change } : card))
              : cards,
        );
      }
      const passes = this.passes(owner, centerId);
      await client.cancelQueries(passes);
      const keys = [centersKey(owner), center];
      const reads = keys.map((queryKey) =>
        client.refetchQueries({ queryKey, predicate: (query) => !ended || query !== sheet }),
      );
      // 보고 있는 화면이 없으면 위에서 빠지므로 따로 읽는다. 이미 읽는 중이면 그 답을 함께 기다린다.
      await Promise.all([...reads, client.fetchQuery({ ...passes, staleTime: 0 }).catch(() => {})]);
      if (ended && sheet) client.setQueryData(detail.queryKey, NOTHING_LEFT);
      const closed = isClosed(owner, centerId);
      // 시트를 닫았거나 그사이 센터가 닫혀 화면이 사라졌으면 위에서 14를 읽지 못했다. 처리되지 않은 까닭을
      // 알릴 수 있게 따로 읽는다.
      if (closed && !change && !sheet?.isActive()) {
        await client.fetchQuery({ ...detail, staleTime: 0 }).catch(() => {});
      }
      // 닫힌 센터의 13과 15는 읽을 수 없는 것이 맞고, 닫힌 화면이 방금 읽기 시작한 것은 그 화면이 알린다.
      const unread = closed ? ['classes', 'calendar'] : [];
      return keys.every((queryKey) =>
        client
          .getQueryCache()
          .findAll({
            queryKey,
            predicate: (query) =>
              (!query.isDisabled() || query.isFetched()) &&
              !unread.includes(String(query.queryKey[center.length])),
          })
          .every(({ state }) => state.status === 'success' || (closed && state.status === 'pending')),
      );
    },

    /**
     * 홀딩이 바뀌었다. 09, 17과 보고 있는 13~16, 18을 다시 읽고, 모두 읽었으면 true다. 보고 있지 않은
     * 것은 버려서 그 화면을 열 때 새로 읽는다.
     */
    async refreshHold(owner: LoginOwner, centerId: string): Promise<boolean> {
      const center = centerKey(owner, centerId);
      const passes = this.passes(owner, centerId);
      const keep = String(passes.queryKey[center.length]);
      client.removeQueries({
        queryKey: center,
        type: 'inactive',
        predicate: ({ queryKey }) => queryKey[center.length] !== keep,
      });
      await client.cancelQueries(passes);
      const keys = [centersKey(owner), center];
      await Promise.all([
        ...keys.map((queryKey) => client.refetchQueries({ queryKey })),
        client.fetchQuery({ ...passes, staleTime: 0 }).catch(() => {}),
      ]);
      return keys.every((queryKey) =>
        client
          .getQueryCache()
          .findAll({ queryKey, predicate: (query) => !query.isDisabled() || query.isFetched() })
          .every(({ state }) => state.status === 'success'),
      );
    },

    /** 17 */
    passes: (owner: LoginOwner, centerId: string) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'passes'],
        queryFn: ({ signal }) =>
          readInCenter(owner, (token) => api.listPasses(token, centerId, signal)),
      }),

    /** 18. 센터는 그대로인데 ACCESS_LOST가 오면 센터가 회수해 더 볼 수 없는 수강권이다. */
    passHistory: (owner: LoginOwner, centerId: string, passId: string) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'history', passId],
        queryFn: ({ signal }) =>
          readInCenter(owner, (token) => api.getPassHistory(token, passId, signal)),
      }),

    /**
     * 그 기간에 이 수강권으로 한 예약과 대기. 16에는 어느 수강권인지 없어서 수업마다 14로 확인한다.
     * untilDate는 들어가지 않는다.
     */
    holdConflicts: (
      owner: LoginOwner,
      centerId: string,
      { passId, fromDate, untilDate }: { passId: string; fromDate: string; untilDate: string },
    ) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'conflicts', passId, fromDate, untilDate],
        queryFn: async ({ signal }): Promise<HoldConflict[] | typeof ACCESS_LOST> => {
          const range = { fromDate, untilDate };
          const items = await readInCenter(owner, (token) =>
            api.listMyBookings(token, centerId, range, signal),
          );
          if (items === ACCESS_LOST) return items;
          const found = await Promise.all(items.map((item) => readConflict(item, passId, signal)));
          return found.filter((item) => item !== null);
        },
      }),

    /** 13. 날짜마다 다른 칸이라 늦게 온 다른 날의 수업이 지금 목록을 덮지 않는다. */
    classes: (owner: LoginOwner, centerId: string, day: string) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'classes', day],
        queryFn: ({ signal }) =>
          readInCenter(owner, (token) => api.listClasses(token, centerId, day, signal)),
      }),

    /** 15. 보고 있는 주나 달마다 다른 칸이다. untilDate는 들어가지 않는다. */
    calendar: (owner: LoginOwner, centerId: string, fromDate: string, untilDate: string) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'calendar', fromDate, untilDate],
        queryFn: ({ signal }) =>
          readInCenter(owner, (token) =>
            api.getCalendar(token, centerId, { fromDate, untilDate }, signal),
          ),
      }),

    /**
     * 14. 센터는 그대로인데 ACCESS_LOST가 오면 그 수업만 더 볼 수 없게 된 것이다. NOTHING_LEFT인데
     * 09에서는 아직 예약을 받는 센터였으면 09도 다시 읽는다.
     */
    classDetail: (owner: LoginOwner, centerId: string, classId: string) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'class', classId],
        queryFn: async ({ signal }): Promise<
          ClassDetail | typeof ACCESS_LOST | typeof NOTHING_LEFT
        > => {
          try {
            return await readInCenter(owner, (token) => api.getClass(token, classId, signal));
          } catch (error) {
            if (!(error instanceof ReadError) || error.code !== 'STATE_CHANGED') throw error;
            if (!isClosed(owner, centerId)) {
              void client.invalidateQueries({ queryKey: centersKey(owner) });
            }
            return NOTHING_LEFT;
          }
        },
      }),

    /**
     * 16. 예정된 본인의 예약과 대기를 끝까지 읽는다. 휴대폰의 날짜는 틀릴 수 있어, 읽을 때마다
     * 09부터 새로 읽고 거기서 받은 오늘을 쓴다.
     */
    upcoming: (owner: LoginOwner, centerId: string) =>
      queryOptions({
        queryKey: [...centerKey(owner, centerId), 'upcoming'],
        queryFn: async ({ signal }) => {
          const { today } = await readCenters(owner);
          if (today >= LAST_DAY) return [];
          const range = { fromDate: today, untilDate: LAST_DAY };
          return await readSchedule(owner, centerId, range, 'upcoming', signal);
        },
      }),

    /** 16. 한 달('YYYY-MM')의 지난 수업. 이번 달은 오늘까지 읽는다. today는 09로 받은 오늘이다. */
    past: (owner: LoginOwner, centerId: string, month: string, today: string) => {
      const untilDate = month === monthOf(today) ? addDays(today, 1) : `${addMonths(month, 1)}-01`;
      const range = { fromDate: `${month}-01`, untilDate };
      return queryOptions({
        queryKey: [...centerKey(owner, centerId), 'past', month, untilDate],
        queryFn: ({ signal }) => readSchedule(owner, centerId, range, 'past', signal),
      });
    },

    /** 26 */
    notices: (owner: LoginOwner, centerId: string) =>
      queryOptions({
        queryKey: [...noticesKey(owner, centerId), 'list'],
        queryFn: ({ signal }) =>
          readNotices(owner, () =>
            readInCenter(owner, (token) => api.listNotices(token, centerId, signal)),
          ),
      }),

    /** 27 */
    notice: (owner: LoginOwner, centerId: string, announcementId: string) => {
      const queryKey = [...noticesKey(owner, centerId), 'detail', announcementId];
      return queryOptions({
        queryKey,
        queryFn: ({ signal }): Promise<NoticeRead> =>
          readNotices(owner, async () => {
            try {
              return await read((token) => api.getNotice(token, centerId, announcementId, signal));
            } catch (error) {
              const code = error instanceof ReadError ? error.code : undefined;
              if (code === 'ANNOUNCEMENT_DELETED') return NOTICE_DELETED;
              if (code !== 'ACCESS_DENIED') throw error;
            }
            // 확인하는 동안 보이던 내용을 바로 가린다. 이미 볼 수 없다고 알린 뒤면 그 안내를 그대로 둔다.
            if (!signal.aborted) {
              client.setQueryData<NoticeRead>(queryKey, (shown) =>
                shown === NOTICE_DENIED ? shown : NOTICE_CHECKING,
              );
            }
            return await explainDenial(owner, centerId);
          }),
      });
    },

    /** 28. 등록된 센터가 없으면 centerId는 null이다. */
    inbox: (owner: LoginOwner, centerId: string | null) =>
      queryOptions({
        queryKey: [...inboxKey(owner), centerId],
        queryFn: ({ signal }): Promise<Notifications | typeof ACCESS_LOST> => {
          const request = (token: string) => api.listNotifications(token, centerId, signal);
          return centerId === null ? read(request) : readInCenter(owner, request);
        },
      }),

    /** 알림을 읽음으로 바꿨거나 내역을 닫았다. 보고 있는 28과, 종의 점이 있는 09를 다시 읽는다. */
    async refreshInbox(owner: LoginOwner): Promise<void> {
      const keys = [inboxKey(owner), centersKey(owner)];
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
    },

    /** 알림 내역을 열었다. 보이는 것은 그대로 두고 09를 다시 읽는다. 이미 읽는 중이면 또 보내지 않는다. */
    async recheckCenters(owner: LoginOwner): Promise<void> {
      await client.refetchQueries({ queryKey: centersKey(owner) }, { cancelRefetch: false });
    },

    /** 받아 둔 것이나 이미 읽던 것을 쓰지 않고 09를 새로 읽는다. 읽지 못하면 null이다. */
    async confirmCenters(owner: LoginOwner): Promise<MyCenters | null> {
      const options = centers(owner);
      await client.cancelQueries(options);
      allowRenewal();
      return await client.fetchQuery({ ...options, staleTime: 0 }).catch(() => null);
    },

    /** X2 */
    profile: (owner: LoginOwner) =>
      queryOptions({
        queryKey: profileKey(owner),
        queryFn: ({ signal }) => read((token) => api.getProfile(token, signal)),
      }),

    /** 프로필을 저장했다. X2를 다시 읽고, 읽었으면 true다. */
    async refreshProfile(owner: LoginOwner): Promise<boolean> {
      const queryKey = profileKey(owner);
      await client.refetchQueries({ queryKey });
      return client.getQueryState(queryKey)?.status !== 'error';
    },

    /**
     * 받아 둔 것이나 이미 읽던 것을 쓰지 않고 X2를 새로 읽는다. 읽지 못하면 null이다. 번호가 바뀌었는지
     * 확인할 때 쓰고, 읽은 값은 프로필이 보이는 모든 곳에 함께 보인다.
     */
    async readProfile(owner: LoginOwner): Promise<MyProfile | null> {
      const options = this.profile(owner);
      await client.cancelQueries(options);
      allowRenewal();
      return await client.fetchQuery({ ...options, staleTime: 0 }).catch(() => null);
    },

    /**
     * 11. 확인창을 열 때마다 새로 읽도록 닫으면 바로 버린다. 연결을 끊는 동안에도 확인창에 남아
     * 있어야 해서 센터의 칸(centerKey) 밖에 둔다.
     */
    disconnectPreview: (owner: LoginOwner, centerId: string) =>
      queryOptions({
        queryKey: [owner.userId, owner.sessionId, 'disconnect-preview', centerId],
        queryFn: ({ signal }) => read((token) => api.previewDisconnect(token, centerId, signal)),
        gcTime: 0,
      }),

    /** 연결을 끊은 센터를 내 센터 목록에서 바로 빼고 내용을 지운다. 09를 다시 읽지 못해도 남지 않는다. */
    dropCenter(owner: LoginOwner, centerId: string) {
      client.setQueryData<MyCenters>(
        centersKey(owner),
        (mine) =>
          mine && { ...mine, active: mine.active.filter((center) => center.centerId !== centerId) },
      );
      removeCenter(owner, centerId);
    },

    /** 떠난 센터의 내용을 지운다. 아직 오지 않은 응답도 함께 버려진다. */
    forgetCenter(owner: LoginOwner, centerId: string) {
      removeCenter(owner, centerId);
    },
  };
}
