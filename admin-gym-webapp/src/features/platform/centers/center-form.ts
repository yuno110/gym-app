import { z } from 'zod'
import { createCenter, editCenter } from '../../../../../contracts/generated/admin/sdk.gen.js'
import type { CenterRef, PlatformCenter, StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'
import { changeChosenCenter } from '@/access/center-selection'
import type { Command } from '@/command/run-command'
import { RULES, ruleLine, rulesSchema, settingsOf, type RulesForm } from '@/features/settings/rules-form'
import { addProblem, textProblem, toInteger } from '@/forms/rules'
import { dropUnwatchedQueries, queryClient, queryKeys } from '@/lib/query'
import { trimEnds } from '@/lib/text'
import { useSession } from '@/session/session'
import { CENTER_REREADS } from './center-state'
import { textOf } from './center-text'

export const CREATED = '센터를 만들었어요. 이제 최고 관리자 계정을 만들어 주세요.'
export const SAVED = '센터 기본 정보를 저장했어요'

export type BasicName = 'name' | 'address' | 'phone' | 'openingHours' | 'description'
export type BasicForm = Record<BasicName, string>
export type NewCenterForm = BasicForm & RulesForm

type Basic = { name: BasicName; label: string; max: number; empty: string; rows?: number }

/** 기본 정보 다섯. 화면에 놓인 차례다. 모두 필수이고 상한은 서버와 같다(U66). 서버는 이름 말고는 빈 글을 받으므로 화면이 막는다. */
export const BASICS: readonly Basic[] = [
  { name: 'name', label: '센터 이름', max: 100, empty: '센터 이름을 입력해 주세요.' },
  { name: 'address', label: '주소', max: 200, empty: '주소를 입력해 주세요.' },
  { name: 'phone', label: '전화번호', max: 50, empty: '전화번호를 입력해 주세요.' },
  { name: 'openingHours', label: '운영 시간', max: 500, empty: '운영 시간을 입력해 주세요.', rows: 3 },
  { name: 'description', label: '소개', max: 2_000, empty: '소개를 입력해 주세요.', rows: 5 },
]

const eachBasic = <T>(of: (basic: Basic) => T) =>
  Object.fromEntries(BASICS.map((basic) => [basic.name, of(basic)])) as Record<BasicName, T>

/** 폼이나 센터에서 기본 정보 다섯만 */
export const basicsOf = (from: BasicForm): BasicForm => eachBasic(({ name }) => from[name])

/** 예약 규칙도 미리 채우지 않는다. */
export const EMPTY_CENTER: NewCenterForm = {
  ...eachBasic(() => ''),
  ...(Object.fromEntries(RULES.map(({ name }) => [name, ''])) as RulesForm),
}

export const basicSchema = z.object(eachBasic(() => z.string())).superRefine((form, context) => {
  for (const { name, ...rule } of BASICS) addProblem(context, name, textProblem(form[name], rule))
}) satisfies z.ZodType<BasicForm>

/** 생성에는 저장된 규칙이 없으므로 시간 값은 예외 없이 1년까지다. */
export const newCenterSchema = basicSchema.and(rulesSchema()) satisfies z.ZodType<NewCenterForm>

/** 여러 줄 칸은 고치면 줄바꿈이 \n이 된다. 저장된 줄바꿈이 \r\n이어도 고친 것으로 보지 않는다. */
const sameText = (one: string, other: string) => one.replaceAll('\r\n', '\n') === other.replaceAll('\r\n', '\n')

/** 현재값과 다른 칸 */
export const changedBasics = (form: BasicForm, now: BasicForm) => BASICS.filter(({ name }) => !sameText(form[name], now[name]))

/** 현재값이 before에서 after로 바뀌었을 때의 칸. 고친 칸은 그대로 두고, 고치지 않은 칸은 새 현재값을 따른다. */
export const followBasics = (form: BasicForm, before: BasicForm, after: BasicForm): BasicForm =>
  eachBasic(({ name }) => (sameText(form[name], before[name]) ? after[name] : form[name]))

/** 이름이 같은 센터가 있는지. 막지 않고 알리기만 한다. ownId는 고치는 센터다. */
export function hasSameName(name: string, centers: StaffCenters | undefined, ownId?: string): boolean {
  const trimmed = trimEnds(name)
  return !!trimmed && !!centers?.some((center) => trimEnds(center.name) === trimmed && center.centerId !== ownId)
}

/** 생성 확인창에 보일 열 값 */
export const newCenterFacts = (form: NewCenterForm) => [
  ...BASICS.map(({ name, label }) => ({ name: label, lines: [form[name]] })),
  ...RULES.map((rule) => ({ name: rule.label, lines: [ruleLine(rule, toInteger(form[rule.name]))] })),
]

/** 수정 확인창에 보일, 바뀌는 칸의 지금 값과 저장할 값 */
export const editFacts = (form: BasicForm, now: BasicForm) =>
  changedBasics(form, now).map(({ name, label }) => ({ name: label, lines: ['지금:', textOf(now[name]), '저장하면:', form[name]] }))

/** 새 센터를 만든다. 앞뒤 공백도 적은 그대로 보낸다. 되돌릴 수 없으므로 결과를 모르면 같은 이름은 다시 만들지 못한다. */
export function newCenter(form: NewCenterForm): Command<CenterRef> {
  const input = { ...basicsOf(form), ...settingsOf(form) }
  return {
    operation: 'create_center',
    centerId: null,
    input,
    confirm: 'x8',
    rereads: ['staffCenters'],
    label: { name: trimEnds(form.name), done: '센터를 만들었어요' },
    send: (options, requestId) => createCenter({ ...options, body: { ...input, requestId } }),
  }
}

/** 서버는 다섯 값을 모두 받는다. 고치지 않은 칸은 방금 읽은 현재값 그대로다. 사유와 버전은 보내지 않는다. */
export function editBasics(centerId: string, form: BasicForm, now: BasicForm): Command<CenterRef> {
  const input = followBasics(form, now, now)
  return {
    operation: 'edit_center',
    centerId,
    input,
    confirm: 'x8',
    rereads: CENTER_REREADS,
    label: { name: trimEnds(input.name), done: SAVED },
    forget: () => {
      // 뒤이어 다시 읽다 실패해도 저장하기 전의 값이 현재값으로 보이지 않는다.
      const { sessionNo } = useSession.getState()
      queryClient.setQueryData<PlatformCenter>(queryKeys.platform(sessionNo, 'platformCenter', centerId), (center) =>
        center && { ...center, ...input },
      )
      changeChosenCenter(centerId, { name: input.name })
      dropUnwatchedQueries('staffCenters')
    },
    send: (options, requestId) => editCenter({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}
