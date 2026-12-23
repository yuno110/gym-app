import { expect, test } from 'vitest'
import type { z } from 'zod'
import { codeSchema, loginSchema, newPasswordSchema, toPasswordRequest } from './login-form'

/** 칸마다 처음 나온 이유. 화면이 보이는 것과 같다. */
function problems(schema: z.ZodType, value: unknown) {
  const found: Record<string, string> = {}
  for (const { path, message } of schema.safeParse(value).error?.issues ?? []) found[String(path[0])] ??= message
  return found
}

const FORMAT = '영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자를 입력해 주세요.'

test('로그인 본문은 다듬은 아이디와 적은 그대로의 비밀번호뿐이다', () => {
  expect(loginSchema.parse({ loginId: ' Example-Head ', password: ' Pass word ', reason: 'x' })).toEqual({
    loginId: 'example-head',
    password: ' Pass word ',
  })
})

test('로그인은 빈 칸과 아이디 형식만 막는다', () => {
  expect(problems(loginSchema, { loginId: '  ', password: '' })).toEqual({
    loginId: '아이디를 입력해 주세요.',
    password: '비밀번호를 입력해 주세요.',
  })
  expect(problems(loginSchema, { loginId: '가상코치', password: 'a' })).toEqual({ loginId: FORMAT })
  expect(problems(loginSchema, { loginId: 'abc', password: 'a' })).toEqual({ loginId: FORMAT })
})

test('인증 앱 번호는 앞자리 0을 남긴 6자리 문자열이다', () => {
  expect(codeSchema.parse({ code: '000123' })).toEqual({ code: '000123' })
  for (const code of ['', '12345', '1234567', '12345a', '12 456', '１２３４５６']) {
    expect(problems(codeSchema, { code }), code).toEqual({ code: '숫자 6자리를 입력해 주세요.' })
  }
})

test.each([
  [{ next: '', again: '' }, { next: '새 비밀번호를 입력해 주세요.', again: '새 비밀번호를 한 번 더 입력해 주세요.' }],
  [{ next: 'short', again: 'other' }, { next: '비밀번호 규칙에 맞지 않아요.', again: '새 비밀번호와 달라요.' }],
  [{ next: 'Example!1', again: 'Example!2' }, { again: '새 비밀번호와 달라요.' }],
  [
    { next: `Aa1!${'가'.repeat(23)}`, again: `Aa1!${'가'.repeat(23)}` },
    { next: '비밀번호가 너무 길어요. 더 짧게 정해 주세요.' },
  ],
  [{ next: 'Example!1', again: 'Example!1' }, {}],
])('새 비밀번호 %j', (value, expected) => {
  expect(problems(newPasswordSchema, value)).toEqual(expected)
})

test('확인 칸의 값은 본문에 없다', () => {
  expect(toPasswordRequest({ next: 'Example!1', again: 'Example!1' })).toEqual({ password: 'Example!1' })
})
