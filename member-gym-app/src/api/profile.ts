import {
  getProfile as readProfile,
  type MyProfile,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** X2. 내 이름, 번호, 생년월일, 성별을 읽는다. */
export function getProfile(
  accessToken: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<MyProfile>> {
  return callApi((signal) => readProfile({ auth: accessToken, signal }), cancelled);
}
