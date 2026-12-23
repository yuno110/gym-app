import {
  getCalendar as readCalendar,
  getClassOptions as readClass,
  listClasses as readClasses,
  listMyBookings as readMyBookings,
  type CalendarDays,
  type ClassDetail,
  type ClassList,
  type Schedule,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** 13. 하루의 수업을 시작순으로 읽는다. */
export function listClasses(
  accessToken: string,
  centerId: string,
  day: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<ClassList>> {
  return callApi(
    (signal) => readClasses({ auth: accessToken, path: { centerId }, query: { day }, signal }),
    cancelled,
  );
}

/** 14. 수업 하나와 지금 고를 수 있는 수강권을 읽는다. */
export function getClass(
  accessToken: string,
  classId: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<ClassDetail>> {
  return callApi((signal) => readClass({ auth: accessToken, path: { classId }, signal }), cancelled);
}

/** 15. 달력에 표시할 본인 기록을 읽는다. fromDate는 들어가고 untilDate는 들어가지 않는다. */
export function getCalendar(
  accessToken: string,
  centerId: string,
  range: { fromDate: string; untilDate: string },
  cancelled?: AbortSignal,
): Promise<ApiResult<CalendarDays>> {
  return callApi(
    (signal) => readCalendar({ auth: accessToken, path: { centerId }, query: range, signal }),
    cancelled,
  );
}

/** 16. 본인의 확정 예약과 유효한 대기를 시작순으로 읽는다. untilDate는 들어가지 않는다. */
export function listMyBookings(
  accessToken: string,
  centerId: string,
  range: { fromDate: string; untilDate: string },
  cancelled?: AbortSignal,
): Promise<ApiResult<Schedule>> {
  return callApi(
    (signal) => readMyBookings({ auth: accessToken, path: { centerId }, query: range, signal }),
    cancelled,
  );
}
