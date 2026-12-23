import { expect, test } from 'vitest'
import { toReply } from './result'

const response = (status: number, retryAfter: string | null = null) => ({
  status,
  headers: { get: () => retryAfter },
})
const rejection = (code: string, retryable = false) => ({ ok: false, data: null, error: { code, retryable } })

test('성공 봉투는 data만 돌려준다', () => {
  const body = { ok: true, data: [1], error: null }
  expect(toReply({ data: body, response: response(200) }, false)).toEqual({ kind: 'success', data: [1] })
})

test('오류 봉투는 상태, 코드, 재시도 가능 여부로 거절이 된다', () => {
  expect(toReply({ error: rejection('STATE_CHANGED'), response: response(409) }, false)).toEqual({
    kind: 'rejected',
    status: 409,
    code: 'STATE_CHANGED',
    retryable: false,
  })
})

test('Retry-After는 숫자일 때만 읽는다', () => {
  const locked = { error: rejection('LOGIN_LOCKED', true) }
  expect(toReply({ ...locked, response: response(429, '90') }, false)).toMatchObject({ retryAfterSeconds: 90 })
  for (const value of [null, '', 'soon', '-1', '1.5', 'Wed, 21 Oct 2026 07:28:00 GMT']) {
    expect(toReply({ ...locked, response: response(429, value) }, false)).not.toHaveProperty('retryAfterSeconds')
  }
})

test('응답이 없거나 받다가 끊기면 no-response다', () => {
  expect(toReply({ error: new TypeError('x') }, false)).toEqual({ kind: 'no-response', reason: 'network' })
  expect(toReply({ error: new TypeError('x'), response: response(200) }, false)).toEqual({
    kind: 'no-response',
    reason: 'network',
  })
  expect(toReply({ error: new TypeError('x') }, true)).toEqual({ kind: 'no-response', reason: 'timeout' })
})

test('봉투가 아닌 응답은 성공이나 빈 목록이 아니라 unexpected다', () => {
  const cases = [
    { data: {} as never, response: response(200) },
    { data: [] as never, response: response(200) },
    { error: new SyntaxError('html'), response: response(200) },
    { error: '<html>', response: response(502) },
    { error: { ok: false, error: { code: 1 } }, response: response(500) },
  ]
  for (const sdk of cases) expect(toReply(sdk, false)).toEqual({ kind: 'unexpected', status: sdk.response.status })
})
