import { z } from 'zod'
import type { AdminLoginRequest, PasswordRequest } from '../../../../contracts/generated/admin/types.gen.js'
import { isLoginId, normalizeLoginId } from '@/lib/login-id'
import { passwordProblem } from '@/lib/password-rule'

/** 검사를 마친 값이 그대로 로그인 요청의 본문이다. */
export const loginSchema = z.object({
  loginId: z
    .string()
    .transform(normalizeLoginId)
    .pipe(
      z
        .string()
        .min(1, { error: '아이디를 입력해 주세요.', abort: true })
        .refine(isLoginId, '영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자를 입력해 주세요.'),
    ),
  // 규칙은 비밀번호를 정할 때의 것이라 여기서는 비었는지만 본다.
  password: z.string().min(1, '비밀번호를 입력해 주세요.'),
}) satisfies z.ZodType<AdminLoginRequest>

export const codeSchema = z.object({
  code: z.string().regex(/^[0-9]{6}$/, '숫자 6자리를 입력해 주세요.'),
})

export const PASSWORD_RULE = '8자 이상으로, 영문 대문자·소문자·숫자·특수문자를 모두 넣어 주세요.'
export const WEAK_PASSWORD = '비밀번호 규칙에 맞지 않아요.'

export type NewPassword = { next: string; again: string }

/** 새 비밀번호와 확인 칸에서 고칠 곳. 필수 변경과 비밀번호 변경이 함께 쓴다. */
export function checkNewPassword({ next, again }: NewPassword, add: (field: keyof NewPassword, message: string) => void) {
  const problem = passwordProblem(next)
  if (!next.trim()) add('next', '새 비밀번호를 입력해 주세요.')
  else if (problem) {
    add('next', problem === 'too-long' ? '비밀번호가 너무 길어요. 더 짧게 정해 주세요.' : WEAK_PASSWORD)
  }
  if (!again.trim()) add('again', '새 비밀번호를 한 번 더 입력해 주세요.')
  else if (again !== next) add('again', '새 비밀번호와 달라요.')
}

export const newPasswordSchema = z.object({ next: z.string(), again: z.string() }).superRefine((values, context) =>
  checkNewPassword(values, (field, message) => context.addIssue({ code: 'custom', path: [field], message })),
) satisfies z.ZodType<NewPassword>

/** 확인 칸은 화면에서만 견주고 보내지 않는다. */
export function toPasswordRequest({ next }: NewPassword): PasswordRequest {
  return { password: next }
}
