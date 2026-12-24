import type { AppVersion } from '../../../contracts/generated/member';

/** 앱 정보에 보이는 버전. storeUrl은 새 버전이 있을 때만 있다. */
export type VersionInfo = { latest: number; storeUrl?: string };

export function getVersionInfo(
  build: number,
  { latestBuild, storeUrl }: Pick<AppVersion, 'latestBuild' | 'storeUrl'>,
): VersionInfo {
  return { latest: latestBuild, ...(build < latestBuild && { storeUrl }) };
}
