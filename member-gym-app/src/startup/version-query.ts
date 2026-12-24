import { queryOptions } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { getAppVersion } from '../api/app-version';
import { ReadError } from '../queries/member-queries';
import { getBuildNumber } from './build-number';
import { getVersionInfo } from './version-info';

/**
 * 앱 정보의 최신 버전(X1). 조회이므로 끊겼다가 연결되거나 스토어에서 돌아오면 저절로 다시 읽는다.
 * 화면을 닫으면 버려서, 열 때마다 새로 확인한다.
 */
export const versionQuery = queryOptions({
  queryKey: ['app-version'],
  queryFn: async () => {
    const result = await getAppVersion(Platform.OS === 'ios' ? 'ios' : 'android');
    if (result.kind === 'success') return getVersionInfo(getBuildNumber(), result.data);
    throw new ReadError(result, result.kind === 'no-response' ? result.reason : undefined);
  },
  gcTime: 0,
});
