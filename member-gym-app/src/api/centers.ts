import {
  listMyCenters as readMyCenters,
  listPasses as readPasses,
  type MyCenters,
  type PassList,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** 09. 등록된 센터(표시 순서대로)와 신청 카드, 한국의 오늘 날짜를 읽는다. */
export function listMyCenters(
  accessToken: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<MyCenters>> {
  return callApi((signal) => readMyCenters({ auth: accessToken, signal }), cancelled);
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
