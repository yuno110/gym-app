import type { ApiResult } from '@/api/result'
import { waitFor, type Wait } from '@/lib/use-countdown'

/** 여러 번 틀려 잠겼다. limited는 기다릴 시간을 모르는 것이다. */
export type Lock = { kind: 'locked'; wait: Wait } | { kind: 'limited' }

/** 기다릴 시간을 모르면 막지 않고 시간도 말하지 않는다. */
export function lockOf(reply: ApiResult<unknown>): Lock | null {
  if (reply.kind !== 'rejected' || reply.code !== 'LOGIN_LOCKED') return null
  return reply.retryAfterSeconds
    ? { kind: 'locked', wait: waitFor(reply.retryAfterSeconds) }
    : { kind: 'limited' }
}

export function codeOf(reply: ApiResult<unknown>): string | null {
  return reply.kind === 'rejected' ? reply.code : null
}
