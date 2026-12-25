import { z } from 'zod'
import type { ActivityOperation } from '../../../../contracts/generated/admin/types.gen.js'
import { addPeriodProblems, type Period } from '@/forms/period'

// 처리 이력에서 고르는 기간과 한 일(AW-60)

export type HistoryForm = Period & {
  /** 비면 전체 */
  operation: ActivityOperation | ''
}

/** 서버가 한 번에 주는 날수 */
const MOST_DAYS = 93

export const historySchema = z
  .object({ from: z.string(), to: z.string(), operation: z.custom<HistoryForm['operation']>() })
  .superRefine((form, context) => addPeriodProblems(context, form, MOST_DAYS))
