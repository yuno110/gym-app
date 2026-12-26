import type * as Api from '../../../contracts/generated/admin/types.gen.js'
import type { ApiResult, Rejected } from './result'

/** 여러 화면에서 처리가 같은 오류 코드. 계약에서 코드가 사라지면 타입 검사가 깨진다. */
type CommonCode = (
  | Api.FailureSessionInvalid
  | Api.FailureAccessDenied
  | Api.FailureInvalidInput
  | Api.FailureStateChanged
  | Api.FailureRequestConflict
  | Api.FailureTemporarilyUnavailable
  | Api.FailureInternalError
  | Api.FailureLoginLocked
)['error']['code']

const HANDLING = {
  /** callApi가 이미 처리한다. 화면까지 오는 것은 토큰 없이 부른 호출과 임시 비밀번호 세션의 호출뿐이다. */
  SESSION_INVALID: 'session-ended',
  /** 화면 자료를 지우고 checkEntry로 본인과 소속을 다시 확인한다. */
  ACCESS_DENIED: 'recheck-access',
  /** 입력을 남기고 위쪽에 묶어 안내한다. */
  INVALID_INPUT: 'fix-input',
  /** 저장되지 않았다. 정지 여부와 최신 내용을 다시 읽는다. */
  STATE_CHANGED: 'reread',
  /** 같은 요청 번호에 다른 내용이다. 같은 내용일 때만 번호를 다시 쓰므로 나오지 않는다. 나오면 일반 오류로 알리고 그 번호로 다시 보내지 않는다. */
  REQUEST_CONFLICT: 'conflict',
  /** 효과가 없다. 다시 시도할 수 있다. */
  TEMPORARILY_UNAVAILABLE: 'try-later',
  /** 조회는 오류, 변경은 결과를 모르는 것으로 본다. */
  INTERNAL_ERROR: 'server-error',
  /** retryAfterSeconds 동안 제출을 막는다. */
  LOGIN_LOCKED: 'locked',
} as const satisfies Record<CommonCode, string>

export type ErrorHandling = (typeof HANDLING)[CommonCode] | 'unknown'

/** 코드별 공통 처리의 갈래. 화면마다 다른 코드는 화면이 먼저 가르고 나머지를 여기에 맡긴다. */
export function errorHandling(code: string): ErrorHandling {
  return Object.hasOwn(HANDLING, code) ? HANDLING[code as CommonCode] : 'unknown'
}

/** 권한이 없거나 볼 수 없는 대상이다. 본인과 소속을 다시 확인한다. */
export function isAccessDenied(result: ApiResult<unknown>): boolean {
  return result.kind === 'rejected' && errorHandling(result.code) === 'recheck-access'
}

/**
 * ID로 읽은 대상이 없거나 볼 수 없는지. 주소의 ID가 UUID 모양이 아니면 서버는 틀린 입력과 같은 코드로 거절하는데,
 * 다시 시도해도 같으므로 없는 대상과 같게 다룬다. 검색어나 날짜처럼 고칠 조건이 있는 조회에는 쓰지 않는다.
 */
export function isMissingTarget(result: ApiResult<unknown>): boolean {
  return isAccessDenied(result) || (result.kind === 'rejected' && errorHandling(result.code) === 'fix-input')
}

export function isSessionInvalid(result: ApiResult<unknown>): boolean {
  return result.kind === 'rejected' && errorHandling(result.code) === 'session-ended'
}

/** 서버가 처리하지 않은 것이 분명한 일시 장애. 갱신하지 못해 원래 호출을 다시 보내지 못한 때 쓴다. */
export const TEMPORARILY_UNAVAILABLE: Rejected = {
  kind: 'rejected',
  status: 503,
  code: 'TEMPORARILY_UNAVAILABLE' satisfies CommonCode,
  retryable: true,
}
