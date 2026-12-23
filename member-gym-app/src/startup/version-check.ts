import type { AppVersion } from '../../../contracts/generated/member';
import type { ApiResult } from '../api/result';

export type VersionCheck =
  | { kind: 'passed' }
  | { kind: 'suggested'; storeUrl: string }
  | { kind: 'blocked'; storeUrl: string; build: number; minimumBuild: number }
  | { kind: 'failed' };

/** 내 빌드 번호와 X1 결과로 시작 화면을 정한다. X1을 읽지 못하면 추정하지 않고 failed다. */
export function checkVersion(build: number, result: ApiResult<AppVersion>): VersionCheck {
  if (result.kind !== 'success') return { kind: 'failed' };

  const { minimumBuild, latestBuild, storeUrl } = result.data;
  if (build >= latestBuild) return { kind: 'passed' };
  if (build >= minimumBuild) return { kind: 'suggested', storeUrl };
  return { kind: 'blocked', storeUrl, build, minimumBuild };
}

/** 빌드 번호와 X1을 읽어 판정한다. 도중에 예외가 나도 확인 중에 멈추지 않고 failed로 끝낸다. */
export async function runVersionCheck(
  getBuild: () => number,
  getVersion: () => Promise<ApiResult<AppVersion>>,
): Promise<VersionCheck> {
  try {
    return checkVersion(getBuild(), await getVersion());
  } catch (error) {
    console.warn('버전 확인 중에 예외가 났어요.', error);
    return { kind: 'failed' };
  }
}

/** 안드로이드 versionCode(숫자)와 iOS buildNumber(글자)를 같은 숫자로 맞춘다. */
export function parseBuildNumber(value: string | number | null | undefined): number {
  if (!/^\d+$/.test(String(value))) {
    throw new Error(
      `빌드 번호를 읽지 못했어요: ${value}. app.json의 android.versionCode와 ios.buildNumber를 정수로 적어 주세요.`,
    );
  }
  return Number(value);
}
