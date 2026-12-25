import { z } from 'zod'
import { updateCenterSettings } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { CenterRef, CenterSettings } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { addProblem, numberProblem, toInteger } from '@/forms/rules'
import { durationLabel } from '@/lib/duration'
import { trimEnds } from '@/lib/text'

export const SAVED = '예약 규칙을 저장했어요. 앞으로 개설하는 수업부터 적용돼요.'

export type RuleName = keyof CenterSettings
type Rule = { name: RuleName; label: string; mean: string; unit: '분' | '명'; min?: number; help?: string }

/** 예약 규칙 다섯. 화면에 놓인 차례다. 센터 생성(AW-71)도 이 이름과 뜻, 검사를 쓴다. */
export const RULES: readonly Rule[] = [
  { name: 'openBeforeMin', label: '예약 오픈', mean: '수업 시작 몇 분 전부터 예약을 받을지', unit: '분' },
  { name: 'bookBeforeMin', label: '예약 마감', mean: '수업 시작 몇 분 전까지 예약을 받을지', unit: '분' },
  { name: 'cancelBeforeMin', label: '취소 마감', mean: '수업 시작 몇 분 전까지 회원이 취소할 수 있을지', unit: '분' },
  { name: 'remindBeforeMin', label: '수업 시작 전 알림', mean: '수업 시작 몇 분 전에 알림을 보낼지', unit: '분', min: 1 },
  {
    name: 'waitCapacity',
    label: '대기 정원',
    mean: '수업마다 기다릴 수 있는 회원 수',
    unit: '명',
    help: '수업을 개설할 때나 템플릿에 대기 정원을 적으면 그 수를 써요.',
  },
]

/** 1년. 네 시간 값의 상한이다(U89). */
const YEAR = 365 * 24 * 60
const OVER = '최대 1년까지 정할 수 있어요.'

export type RulesForm = Record<RuleName, string>

const eachRule = <T>(of: (rule: Rule) => T) =>
  Object.fromEntries(RULES.map((rule) => [rule.name, of(rule)])) as Record<RuleName, T>

export const rulesForm = (settings: CenterSettings): RulesForm => eachRule(({ name }) => String(settings[name]))

/** 칸에 적은 수. 비었거나 서버가 담을 수 없는 글자면 null이다. */
function numberOf(text: string): number | null {
  return numberProblem(text, { label: '', empty: '빈 칸' }) ? null : toInteger(text)
}

/** 값을 말로 푼 것: 수업 시작 7일 전, 수업마다 5명 */
export function ruleSay(name: RuleName, value: number): string {
  if (name === 'waitCapacity') return value === 0 ? '대기를 받지 않음' : `수업마다 ${value.toLocaleString('ko-KR')}명`
  return value === 0 ? '수업 시작할 때' : `수업 시작 ${durationLabel(value)} 전`
}

/** 적는 중인 칸의 풀이. 숫자가 아니면 없다. */
export function typedSay(name: RuleName, text: string): string | undefined {
  const value = numberOf(text)
  return value === null ? undefined : ruleSay(name, value)
}

export const ruleAmount = ({ unit }: Rule, value: number) => `${value.toLocaleString('ko-KR')}${unit}`

/** 확인창의 한 줄: 10,080분, 수업 시작 7일 전 */
export const ruleLine = (rule: Rule, value: number) => `${ruleAmount(rule, value)}, ${ruleSay(rule.name, value)}`

/** 현재값과 다른 칸인지. 0120과 120은 같다. */
export const isRuleChanged = (name: RuleName, form: RulesForm, now: CenterSettings) => numberOf(form[name]) !== now[name]

export const changedRules = (form: RulesForm, now: CenterSettings) => RULES.filter(({ name }) => isRuleChanged(name, form, now))

/** 현재값이 before에서 after로 바뀌었을 때의 칸. 고친 칸은 그대로 두고, 고치지 않은 칸은 새 현재값을 따른다. */
export const followRules = (form: RulesForm, before: CenterSettings, after: CenterSettings): RulesForm =>
  eachRule(({ name }) => (isRuleChanged(name, form, before) ? form[name] : String(after[name])))

/**
 * 칸마다의 검사. now는 이미 저장된 값이다. 1년이 넘어도 저장된 그대로면 막지 않는다. 서버도 같다(V39).
 * 센터 생성에는 저장된 값이 없으므로 now를 주지 않는다.
 */
export function ruleProblem({ name, label, unit, min }: Rule, form: RulesForm, now?: CenterSettings): string | undefined {
  const empty = unit === '명' ? '대기 정원을 입력해 주세요. 받지 않으면 0을 적어 주세요.' : `${label} 시간을 분으로 입력해 주세요.`
  // 서버가 담지 못하는 큰 수여도 시간 칸은 1년을 말하므로 먼저 본다.
  const digits = trimEnds(form[name])
  if (unit === '분' && /^[0-9]+$/.test(digits) && Number(digits) > YEAR && Number(digits) !== now?.[name]) return OVER
  const problem = numberProblem(form[name], { label, min, empty })
  if (problem) return problem
  const [open, book] = [numberOf(form.openBeforeMin), numberOf(form.bookBeforeMin)]
  if (open === null || book === null || open > book) return undefined
  if (name === 'openBeforeMin') return '예약 오픈은 예약 마감보다 커야 해요.'
  return name === 'bookBeforeMin' ? '예약 마감은 예약 오픈보다 작아야 해요.' : undefined
}

export const rulesSchema = (now?: CenterSettings) =>
  z.object(eachRule(() => z.string())).superRefine((form, context) => {
    for (const rule of RULES) addProblem(context, rule.name, ruleProblem(rule, form, now))
  }) satisfies z.ZodType<RulesForm>

/** 위쪽 오류 요약의 한 줄. 1년 상한은 여러 칸이 같은 말이라 칸 이름을 붙인다(U90). 칸 아래에는 붙이지 않는다. */
export const summaryLine = (name: string, message: string) =>
  message === OVER ? `${RULES.find((rule) => rule.name === name)!.label}: ${OVER}` : message

/** 확인창에 보일, 바뀌는 칸의 지금 값과 저장할 값 */
export const ruleFacts = (form: RulesForm, now: CenterSettings) =>
  changedRules(form, now).map((rule) => ({
    name: rule.label,
    lines: [`지금 ${ruleLine(rule, now[rule.name])}`, `저장하면 ${ruleLine(rule, toInteger(form[rule.name]))}`],
  }))

/** 보낼 다섯 값. rulesSchema를 지난 값만 준다. */
export const settingsOf = (form: RulesForm): CenterSettings => eachRule(({ name }) => toInteger(form[name]))

/** 서버는 다섯 값을 모두 받는다. 고치지 않은 칸은 방금 읽은 현재값 그대로다. 앱 관리자도 사유를 보내지 않는다. */
export function saveSettings(centerId: string, form: RulesForm): Command<CenterRef> {
  const input = settingsOf(form)
  return {
    operation: 'update_center_settings',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['centerSettings'],
    label: { name: '예약 규칙', done: SAVED },
    send: (options, requestId) => updateCenterSettings({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}
