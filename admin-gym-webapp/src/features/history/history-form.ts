import { z } from 'zod'
import type { ActivityOperation } from '../../../../contracts/generated/admin/types.gen.js'
import { addProblem, dateProblem } from '@/forms/rules'
import { addDays, daysBetween } from '@/lib/datetime'

// 처리 이력에서 고르는 기간과 한 일(AW-60). 종료일은 그날까지 보인다.

export type HistoryForm = {
  from: string
  to: string
  /** 비면 전체 */
  operation: ActivityOperation | ''
}

/** 서버가 한 번에 주는 날수 */
const MOST_DAYS = 93
/** 보낼 때 하루를 더해도 네 자리 연도인 마지막 날 */
const LAST_DATE = '9999-12-30'

/** 오늘까지의 이레 */
export const recentWeek = (today: string) => ({ from: addDays(today, -6), to: today })

function periodProblem({ from, to }: HistoryForm): string | undefined {
  if (to < from) return '종료일은 시작일과 같거나 뒤여야 해요.'
  return daysBetween(from, to) > MOST_DAYS ? `한 번에 ${MOST_DAYS}일까지 볼 수 있어요. 기간을 줄여 주세요.` : undefined
}

export const historySchema = z
  .object({ from: z.string(), to: z.string(), operation: z.custom<HistoryForm['operation']>() })
  .superRefine((form, context) => {
    const from = dateProblem(form.from, { empty: '시작일을 골라 주세요.', last: LAST_DATE })
    const to = dateProblem(form.to, { empty: '종료일을 골라 주세요.', last: LAST_DATE })
    addProblem(context, 'from', from)
    addProblem(context, 'to', to ?? (from ? undefined : periodProblem(form)))
  })
