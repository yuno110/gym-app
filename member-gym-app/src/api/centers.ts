import {
  getPassHistory as readPassHistory,
  listMyCenters as readMyCenters,
  listPasses as readPasses,
  previewDisconnect as readDisconnectPreview,
  searchCenters as readCenters,
  type CenterSearch,
  type DisconnectPreview,
  type MyCenters,
  type PassHistory,
  type PassList,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** 05. 이름에 검색어가 들어간 센터를 이름순으로 읽는다. 빈 검색어는 전체다. */
export function searchCenters(
  accessToken: string,
  query: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<CenterSearch>> {
  return callApi(
    (signal) => readCenters({ auth: accessToken, query: query ? { query } : {}, signal }),
    cancelled,
  );
}

/** 09. 등록된 센터(표시 순서대로)와 신청 카드, 한국의 오늘 날짜를 읽는다. */
export function listMyCenters(
  accessToken: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<MyCenters>> {
  return callApi((signal) => readMyCenters({ auth: accessToken, signal }), cancelled);
}

/** 11. 지금 연결을 끊으면 취소되거나 남는 예약과 대기, 돌아오는 횟수를 읽는다. */
export function previewDisconnect(
  accessToken: string,
  centerId: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<DisconnectPreview>> {
  return callApi(
    (signal) => readDisconnectPreview({ auth: accessToken, path: { centerId }, signal }),
    cancelled,
  );
}

/** 17. 한 센터의 수강권을 읽는다. 순서는 서버가 정한다(사용 중 먼저, 종료일이 가까운 순). */
export function listPasses(
  accessToken: string,
  centerId: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<PassList>> {
  return callApi(
    (signal) => readPasses({ auth: accessToken, path: { centerId }, signal }),
    cancelled,
  );
}

/** 18. 수강권 하나의 사용 내역을 최신순으로 읽는다. */
export function getPassHistory(
  accessToken: string,
  passId: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<PassHistory>> {
  return callApi(
    (signal) => readPassHistory({ auth: accessToken, path: { passId }, signal }),
    cancelled,
  );
}
