import { addDays, daysBetween } from '@/lib/datetime'
import { addProblem, dateProblem } from './rules'

// 지난 일을 기간으로 고르는 화면(처리 이력 AW-60, 로그인 및 활동 기록 AW-04)이 함께 쓴다. 종료일은 그날까지 보인다.

export type Period = { from: string; to: string }

/** 보낼 때 하루를 더해도 네 자리 연도인 마지막 날 */
const LAST_DATE = '9999-12-30'

/** 오늘까지의 이레 */
export const recentWeek = (today: string): Period => ({ from: addDays(today, -6), to: today })

/** zod의 superRefine 안에서 부른다. 한 번에 볼 수 있는 날수가 정해져 있으면 mostDays를 준다. */
export function addPeriodProblems(context: Parameters<typeof addProblem>[0], { from, to }: Period, mostDays = Infinity) {
  const fromProblem = dateProblem(from, { empty: '시작일을 골라 주세요.', last: LAST_DATE })
  const toProblem = dateProblem(to, { empty: '종료일을 골라 주세요.', last: LAST_DATE })
  addProblem(context, 'from', fromProblem)
  addProblem(context, 'to', toProblem ?? (fromProblem ? undefined : lengthProblem({ from, to }, mostDays)))
}

function lengthProblem({ from, to }: Period, mostDays: number): string | undefined {
  if (to < from) return '종료일은 시작일과 같거나 뒤여야 해요.'
  return daysBetween(from, to) > mostDays ? `한 번에 ${mostDays}일까지 볼 수 있어요. 기간을 줄여 주세요.` : undefined
}
