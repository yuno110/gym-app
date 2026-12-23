import type { MyCenters } from '../../../contracts/generated/member';
import { ACCESS_LOST, hasFailed } from '../queries/member-queries';

export type Center = MyCenters['active'][number];

/** 고른 센터가 목록에 있으면 그대로, 없으면 표시 순서의 첫 센터. 등록된 센터가 없으면 null이다. */
export function chooseCenter(active: Center[], selectedId: string | null): Center | null {
  return active.find((center) => center.centerId === selectedId) ?? active[0] ?? null;
}

/** 조회 하나의 지금 모습. react-query의 결과를 그대로 넣는다. */
export type ReadState = {
  data?: unknown;
  status: 'pending' | 'error' | 'success';
  isFetching: boolean;
  errorUpdateCount: number;
};

/** 읽는 중임을 보일 때인지. 실패를 보이면서 조용히 다시 읽는 동안은 아니다. */
export const isRefreshing = (read: ReadState) => read.isFetching && !hasFailed(read);

/** 센터 안의 조회를 아직 내용으로 보일 수 없는 까닭 */
export type NoBody = 'loading' | 'access-lost' | 'centers-failed' | 'failed';

/** 센터 안의 조회 하나와 내 센터 목록(09)의 상태로 본문을 정한다. */
export function getBody<T>(
  read: ReadState & { data?: T | typeof ACCESS_LOST },
  centers: ReadState,
): { kind: NoBody } | { kind: 'ready'; data: T } {
  if (read.data === ACCESS_LOST) {
    if (isRefreshing(read)) return { kind: 'loading' };
    // 09를 다시 읽는 중이다. 센터가 목록에서 빠졌으면 곧 다른 센터나 센터 없음으로 바뀐다.
    if (isRefreshing(centers)) return { kind: 'access-lost' };
    // 목록에 그대로 있으면 이 내용만 다시 읽게 한다.
    return { kind: hasFailed(centers) ? 'centers-failed' : 'failed' };
  }
  // 다시 읽기에 실패해도 전에 받은 내용은 그대로 보인다.
  if (read.data === undefined) return { kind: hasFailed(read) ? 'failed' : 'loading' };
  return { kind: 'ready', data: read.data as T };
}

/** 이미 보이는 내용 위에 놓는 안내. 처음 읽는 중이거나 보일 내용이 없는 실패는 본문이 보여 준다. */
export type ReadStatus = {
  refreshing: boolean;
  notice?: { title: string; description: string };
};

/**
 * 내 센터 목록(09)과 지금 탭의 조회를 묶어 안내 하나로 정한다.
 * 글은 docs/member-app/copy.md의 C-01~C-03, F4-01을 따른다.
 */
export function getReadStatus(input: {
  offline: boolean;
  centers: ReadState;
  /** 탭의 내용을 읽는 조회와 실패했을 때의 제목. 아직 내용이 없는 탭은 비운다. */
  tab?: { read: ReadState; failedTitle: string; accessLost: boolean };
}): ReadStatus {
  const { offline, centers, tab } = input;
  // 본문이 이미 진행 표시나 실패를 보여 주고 있으면 같은 말을 겹쳐 하지 않는다.
  const bodySpeaks = tab !== undefined && (tab.read.data === undefined || tab.accessLost);
  const refreshing =
    !bodySpeaks && (isRefreshing(centers) || (tab !== undefined && isRefreshing(tab.read)));

  if (offline) {
    return {
      refreshing,
      notice: {
        title: '인터넷에 연결되어 있지 않아요',
        description: '연결되면 다시 시도해 주세요.',
      },
    };
  }
  if (refreshing || bodySpeaks) return { refreshing };

  const title =
    tab && hasFailed(tab.read)
      ? tab.failedTitle
      : hasFailed(centers)
        ? '센터 정보를 확인하지 못했어요'
        : undefined;
  if (!title) return { refreshing };
  return { refreshing, notice: { title, description: '연결을 확인한 뒤 다시 시도해 주세요.' } };
}
