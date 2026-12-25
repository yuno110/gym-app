import { z } from 'zod'
import type { AppActivityOperation, LoginHistory } from '../../../../contracts/generated/admin/types.gen.js'
import { addPeriodProblems, type Period } from '@/forms/period'

// 로그인 및 활동 기록(AW-04)에서 고르는 조건. 빈 글자는 전체다. 기간의 상한은 없다.

export type LoginForm = Period & { outcome: LoginHistory[number]['outcome'] | '' }
export type ActivityForm = Period & { centerId: string; operation: AppActivityOperation | '' }

const period = { from: z.string(), to: z.string() }

export const loginSchema = z
  .object({ ...period, outcome: z.custom<LoginForm['outcome']>() })
  .superRefine((form, context) => addPeriodProblems(context, form))

export const activitySchema = z
  .object({ ...period, centerId: z.string(), operation: z.custom<ActivityForm['operation']>() })
  .superRefine((form, context) => addPeriodProblems(context, form))

/** 서버가 한 번에 주는 줄 수 */
export const PAGE_SIZE = 200

/** 이어 볼 자리. 한 번에 주는 수를 채웠을 때만 있다. 마침 거기서 끝났으면 다음에 빈 배열이 온다. */
export const nextOf = (page: { eventId: string }[]) => (page.length < PAGE_SIZE ? undefined : page.at(-1)?.eventId)
