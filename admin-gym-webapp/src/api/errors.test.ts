import { expect, test } from 'vitest'
import { errorHandling } from './errors'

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

test('모르는 코드는 unknown이다', () => {
  for (const code of ['NEW_CODE', 'toString', '']) expect(errorHandling(code)).toBe('unknown')
})
