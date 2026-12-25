import { z } from 'zod'
import {
  createClassTemplate,
  deleteClassTemplate,
  updateClassTemplate,
} from '../../../../contracts/generated/admin/sdk.gen.js'
import type { ClassTemplateResult, ClassTemplates } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import {
  CAPACITY,
  DESCRIPTION,
  INSTRUCTOR,
  TITLE,
  typeChoice,
  WAIT_CAPACITY,
  type ClassInput,
  type KnownType,
  type TypeChoice,
} from '@/features/classes/class-form'
import { addProblem, numberProblem, textProblem, toInteger } from '@/forms/rules'
import { trimEnds } from '@/lib/text'

export type Template = ClassTemplates[number]

export const REGISTERED = '템플릿을 등록했어요'
export const SAVED = '템플릿을 저장했어요'
export const DELETED = '템플릿을 삭제했어요'

export const NAME = { label: '템플릿 이름', max: 100 }
export const HOURS = { label: '소요 시간(시간)' }
export const MINUTES = { label: '소요 시간(분)' }
const LONGEST = 24 * 60

/** 등록과 수정 화면의 주소. /centers/{centerId}/ 아래다. 적던 것을 맡기는 이름으로도 쓴다. */
export const templateScreen = (classTemplateId?: string) =>
  classTemplateId === undefined ? 'class-templates/new' : `class-templates/${classTemplateId}/edit`

export type TemplateForm = ClassInput & { name: string; hours: string; minutes: string }

/** 화면에 놓인 차례다. 위쪽 오류 요약이 이 차례를 따른다. */
const EMPTY: TemplateForm = {
  name: '',
  classTypeId: '',
  title: '',
  description: '',
  instructorName: '',
  hours: '',
  minutes: '',
  capacity: '',
  waitCapacity: '',
  visibility: '',
}

/** 칸의 처음 값. 등록이면 모두 비어 있고 노출도 고르지 않는다. */
export function templateForm(template?: Template): TemplateForm {
  if (!template) return EMPTY
  const { durationMinutes, instructorName, capacity, waitCapacity } = template
  return {
    name: template.name,
    classTypeId: template.classTypeId,
    title: template.title,
    description: template.description,
    instructorName: instructorName ?? '',
    hours: String(Math.floor(durationMinutes / 60)),
    minutes: String(durationMinutes % 60),
    capacity: String(capacity),
    waitCapacity: waitCapacity === null ? '' : String(waitCapacity),
    visibility: template.isVisible ? 'shown' : 'hidden',
  }
}

type Length = Pick<TemplateForm, 'hours' | 'minutes'>

/** 시간과 분을 합친 분. 비운 칸은 0이다. 숫자가 아닌 칸이 있거나 둘 다 비었으면 null이다. */
export function minutesOf({ hours, minutes }: Length): number | null {
  if (numberProblem(hours, HOURS) ?? numberProblem(minutes, MINUTES)) return null
  return trimEnds(hours + minutes) ? toInteger(hours) * 60 + toInteger(minutes) : null
}

/** 합친 시간의 검사. 말은 시간 칸 아래에 보인다. 분 칸만 틀렸으면 그 칸이 말한다. */
function lengthProblem(length: Length): string | undefined {
  if (!trimEnds(length.hours + length.minutes)) return '소요 시간을 입력해 주세요.'
  const total = minutesOf(length)
  if (total === null) return numberProblem(length.hours, HOURS)
  return total < 1 || total > LONGEST ? '소요 시간은 1분부터 24시간까지 정할 수 있어요.' : undefined
}

export const templateSchema = z
  .object({
    name: z.string(),
    classTypeId: z.string(),
    title: z.string(),
    description: z.string(),
    instructorName: z.string(),
    hours: z.string(),
    minutes: z.string(),
    capacity: z.string(),
    waitCapacity: z.string(),
    visibility: z.string(),
  })
  .superRefine((form, context) => {
    const add = (field: keyof TemplateForm, problem: string | undefined) => addProblem(context, field, problem)
    add('name', textProblem(form.name, { ...NAME, empty: '템플릿 이름을 입력해 주세요.' }))
    if (!form.classTypeId) add('classTypeId', '수업 종류를 골라 주세요.')
    add('title', textProblem(form.title, { ...TITLE, empty: '제목을 입력해 주세요.' }))
    add('description', textProblem(form.description, DESCRIPTION))
    add('instructorName', textProblem(form.instructorName, INSTRUCTOR))
    add('hours', lengthProblem(form))
    add('minutes', numberProblem(form.minutes, MINUTES))
    add('capacity', numberProblem(form.capacity, { ...CAPACITY, empty: '정원을 입력해 주세요.' }))
    add('waitCapacity', numberProblem(form.waitCapacity, WAIT_CAPACITY))
    if (!form.visibility) add('visibility', '노출과 미노출 중에 골라 주세요.')
  }) satisfies z.ZodType<TemplateForm>

/** 숫자 칸은 08과 8이 같다. 숫자가 아니면 적은 그대로다. */
const sameNumber = (value: string) => {
  const text = trimEnds(value)
  return /^[0-9]+$/.test(text) ? Number(text) : text
}

/** 저장될 뜻이 같으면 같은 값이 되는 목록 */
const meaning = ({ hours, minutes, instructorName, capacity, waitCapacity, ...rest }: TemplateForm) => [
  rest.name,
  rest.classTypeId,
  rest.title,
  rest.description,
  rest.visibility,
  trimEnds(instructorName) ? instructorName : '',
  minutesOf({ hours, minutes }) ?? [hours, minutes],
  sameNumber(capacity),
  sameNumber(waitCapacity),
]

/** 저장하면 달라지는 것이 있는지. 바꿨다가 되돌렸으면 없다. 1시간 0분과 0시간 60분도 같다. */
export const isChanged = (form: TemplateForm, saved: TemplateForm) =>
  JSON.stringify(meaning(form)) !== JSON.stringify(meaning(saved))

/** 같은 이름의 다른 템플릿이 있는지. 있어도 막지 않고 알리기만 한다. 적은 그대로 보내므로 그대로 견준다. */
export const hasSameName = (templates: ClassTemplates, name: string, ownId?: string) =>
  trimEnds(name) !== '' && templates.some((it) => it.name === name && it.classTemplateId !== ownId)

/**
 * 수정의 종류 칸. 목록을 읽지 못했거나 지금 종류가 목록에 없으면 지금 이름만 보이고 바꿀 수 없다.
 * 템플릿에는 늘 종류가 있어 종류를 만들러 갈 일은 없다.
 */
export function editTypeChoice(types: Parameters<typeof typeChoice>[0], picked: string, known: KnownType): TypeChoice {
  const choice = typeChoice(types, picked, [known])
  if (choice.kind === 'loading') return choice
  if (types.data?.some(({ classTypeId }) => classTypeId === known.id)) return choice
  return { kind: 'pick', options: [known], off: true }
}

/** 보낼 아홉 값. templateSchema를 지난 값만 준다. 비운 강사와 대기 정원은 null로 적는다. X8도 이 모양으로 묻는다. */
function inputOf(form: TemplateForm) {
  return {
    name: form.name,
    classTypeId: form.classTypeId,
    title: form.title,
    description: form.description,
    instructorName: trimEnds(form.instructorName) ? form.instructorName : null,
    durationMinutes: minutesOf(form)!,
    capacity: toInteger(form.capacity),
    waitCapacity: trimEnds(form.waitCapacity) ? toInteger(form.waitCapacity) : null,
    isVisible: form.visibility === 'shown',
  }
}

export function createTemplate(centerId: string, form: TemplateForm): Command<ClassTemplateResult> {
  const input = inputOf(form)
  return {
    operation: 'create_class_template',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['classTemplates'],
    label: { name: trimEnds(form.name), done: REGISTERED },
    send: (options, requestId) => createClassTemplate({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}

/** 바꾸지 않은 값까지 모두 보낸다. 빼고 보내면 강사와 대기 정원이 지워진다. */
export function updateTemplate(centerId: string, classTemplateId: string, form: TemplateForm): Command<ClassTemplateResult> {
  const values = inputOf(form)
  return {
    operation: 'update_class_template',
    centerId,
    input: { classTemplateId, ...values },
    confirm: 'x8',
    rereads: ['classTemplates'],
    label: { name: trimEnds(form.name), done: SAVED },
    send: (options, requestId) =>
      updateClassTemplate({ ...options, path: { centerId, classTemplateId }, body: { ...values, requestId } }),
  }
}

export function deleteTemplate(
  centerId: string,
  { classTemplateId, name }: Pick<Template, 'classTemplateId' | 'name'>,
): Command<ClassTemplateResult> {
  return {
    operation: 'delete_class_template',
    centerId,
    input: { classTemplateId },
    confirm: 'x8',
    rereads: ['classTemplates'],
    label: { name: trimEnds(name), done: DELETED },
    send: (options, requestId) =>
      deleteClassTemplate({ ...options, path: { centerId, classTemplateId }, body: { requestId } }),
  }
}
