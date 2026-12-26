import { expect, test } from 'vitest'
import { errorHandling, isAccessDenied, isMissingTarget } from './errors'

test('공통 오류 코드가 계획의 갈래로 나뉜다', () => {
  expect(
    Object.fromEntries(
      [
        'SESSION_INVALID',
        'ACCESS_DENIED',
        'INVALID_INPUT',
        'STATE_CHANGED',
        'REQUEST_CONFLICT',
        'TEMPORARILY_UNAVAILABLE',
        'INTERNAL_ERROR',
        'LOGIN_LOCKED',
      ].map((code) => [code, errorHandling(code)]),
    ),
  ).toEqual({
    SESSION_INVALID: 'session-ended',
    ACCESS_DENIED: 'recheck-access',
    INVALID_INPUT: 'fix-input',
    STATE_CHANGED: 'reread',
    REQUEST_CONFLICT: 'conflict',
    TEMPORARILY_UNAVAILABLE: 'try-later',
    INTERNAL_ERROR: 'server-error',
    LOGIN_LOCKED: 'locked',
  })
})

test('ID로 읽은 대상이 없다고 보는 것은 볼 수 없는 것과 ID의 모양이 틀린 것뿐이다', () => {
  const rejected = (code: string) => ({ kind: 'rejected' as const, status: 400, code, retryable: false })
  const codes = ['ACCESS_DENIED', 'INVALID_INPUT', 'STATE_CHANGED', 'TEMPORARILY_UNAVAILABLE', 'INTERNAL_ERROR', 'NEW_CODE']
  expect(codes.filter((code) => isMissingTarget(rejected(code)))).toEqual(['ACCESS_DENIED', 'INVALID_INPUT'])
  expect(codes.filter((code) => isAccessDenied(rejected(code)))).toEqual(['ACCESS_DENIED'])
  expect(isMissingTarget({ kind: 'no-response', reason: 'network' })).toBe(false)
})

test('모르는 코드는 unknown이다', () => {
  for (const code of ['NEW_CODE', 'toString', '']) expect(errorHandling(code)).toBe('unknown')
})
