import { appVersions, type AppVersion } from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** X1. 이 플랫폼의 최소·최신 빌드 번호와 스토어 주소를 읽는다. 로그인이 필요 없다. */
export function getAppVersion(platform: AppVersion['platform']): Promise<ApiResult<AppVersion>> {
  return callApi((signal) => appVersions({ path: { platform }, signal }));
}
