import { z } from 'zod'
import type { AdminOtpConfirmRequest, PasswordRequest } from '../../../../contracts/generated/admin/types.gen.js'
import { checkNewPassword, type NewPassword } from '@/features/auth/login-form'

const NOW_EMPTY = '지금 비밀번호를 입력해 주세요.'
export const NOW_WRONG = '지금 비밀번호가 맞지 않아요.'
export const SAME_PASSWORD = '지금 비밀번호와 다르게 정해 주세요.'

/** 본인 확인. 규칙은 비밀번호를 정할 때의 것이라 여기서는 비었는지만 본다. */
export const nowSchema = z.object({ now: z.string().min(1, NOW_EMPTY) })

export type PasswordChange = NewPassword & { now: string }

export const passwordChangeSchema = z
  .object({ now: z.string(), next: z.string(), again: z.string() })
  .superRefine(({ now, next, again }, context) => {
    const add = (field: keyof PasswordChange, message: string) => {
      problems.add(field)
      context.addIssue({ code: 'custom', path: [field], message })
    }
    const problems = new Set<keyof PasswordChange>()
    if (!now) add('now', NOW_EMPTY)
    checkNewPassword({ next, again }, add)
    if (now && now === next && !problems.has('next')) add('next', SAME_PASSWORD)
  }) satisfies z.ZodType<PasswordChange>

/** 두 호출의 본문. 확인 칸은 화면에서만 견주고 보내지 않는다. */
export function toChangeRequests({ now, next }: PasswordChange): { check: PasswordRequest; change: PasswordRequest } {
  return { check: { password: now }, change: { password: next } }
}

export type Candidate = {
  replacementId: string
  /** 받은 때의 등록 버전. 확인에 성공하면 서버의 버전이 이보다 1 크다. */
  version: number
}

export function toConfirmRequest({ replacementId, version }: Candidate, code: string): AdminOtpConfirmRequest {
  return { replacementId, expectedVersion: version, code }
}
