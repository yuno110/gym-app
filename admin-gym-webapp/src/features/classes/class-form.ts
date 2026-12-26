import { z } from 'zod'
import { createClass } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { ClassResult, ClassTemplates, ClassTypes } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { addProblem, dateProblem, numberProblem, textProblem, toInteger } from '@/forms/rules'
import { koreanInstant } from '@/lib/datetime'
import { trimEnds } from '@/lib/text'
import type { ClassNewAddress } from './class-new-address'
import type { AdminClass } from './class-phase'
import { endAfter, minutesBetween, type EndFill, type Times } from './end-time'

export const OPENED = '수업을 개설했어요'

export const TITLE = { label: '제목', max: 100 }
export const DESCRIPTION = { label: '설명', max: 2000 }
export const INSTRUCTOR = { label: '강사 이름', max: 50 }
export const CAPACITY = { label: '정원', min: 1 }
export const WAIT_CAPACITY = { label: '대기 정원' }

/** 수업의 공통 칸(ClassFields)의 값. 개설, 수정, 템플릿이 함께 쓴다. */
export type ClassInput = {
  classTypeId: string
  title: string
  description: string
  instructorName: string
  capacity: string
  waitCapacity: string
  /** shown, hidden. 고르지 않았으면 빈 글자다. */
  visibility: string
}

/** 화면에 놓인 차례다. 위쪽 오류 요약이 이 차례를 따른다. */
export const EMPTY_CLASS = {
  classTypeId: '',
  title: '',
  description: '',
  instructorName: '',
  startDate: '',
  startTime: '',
  endDate: '',
  endTime: '',
  capacity: '',
  waitCapacity: '',
  visibility: '',
} satisfies ClassInput & Times

export type ClassForm = typeof EMPTY_CLASS

export const classSchema = z
  .object({
    classTypeId: z.string(),
    title: z.string(),
    description: z.string(),
    instructorName: z.string(),
    startDate: z.string(),
    startTime: z.string(),
    endDate: z.string(),
    endTime: z.string(),
    capacity: z.string(),
    waitCapacity: z.string(),
    visibility: z.string(),
  })
  .superRefine((form, context) => {
    const add = (field: keyof ClassForm, problem: string | undefined) => addProblem(context, field, problem)
    const { startDate, startTime, endDate, endTime } = form
    if (!form.classTypeId) add('classTypeId', '수업 종류를 골라 주세요.')
    add('title', textProblem(form.title, { ...TITLE, empty: '제목을 입력해 주세요.' }))
    add('description', textProblem(form.description, DESCRIPTION))
    add('instructorName', textProblem(form.instructorName, INSTRUCTOR))
    // 서버는 한국 시각 9999-12-31 자정보다 앞에 시작하는 수업만 받는다.
    add('startDate', dateProblem(startDate, { empty: '시작 날짜를 골라 주세요.', last: '9999-12-30' }))
    if (!startTime) add('startTime', '시작 시각을 골라 주세요.')
    add(
      'endDate',
      dateProblem(endDate, { empty: '종료 날짜를 골라 주세요.' }) ??
        (startDate && endDate < startDate ? '종료 날짜는 시작 날짜와 같거나 뒤여야 해요.' : undefined),
    )
    if (!endTime) add('endTime', '종료 시각을 골라 주세요.')
    else if (startDate === endDate && startTime && endTime <= startTime) {
      add('endTime', '종료 시각은 시작 시각보다 뒤여야 해요.')
    }
    add('capacity', numberProblem(form.capacity, { ...CAPACITY, empty: '정원을 입력해 주세요.' }))
    add('waitCapacity', numberProblem(form.waitCapacity, WAIT_CAPACITY))
    if (!form.visibility) add('visibility', '노출과 미노출 중에 골라 주세요.')
  }) satisfies z.ZodType<ClassForm>

/** 칸의 날짜와 시각으로 만든 한국 시각. 아직 다 고르지 않았으면 빈 글자다. */
export function instantOf(date: string, time: string): string {
  try {
    return koreanInstant(date, time)
  } catch {
    return ''
  }
}

/** 수업 개설을 시작할 때의 값. dirty는 이 값과 견준다. */
export type ClassStart = { form: ClassForm; fill: EndFill; source?: ClassSource }
/** 복사한 수업에서 화면에 보일 것 */
export type ClassSource = { title: string; startsAt: string; type: KnownType }

/** 날짜만 채운 빈 입력이나 템플릿의 값, 복사한 수업의 값. 복사하면 날짜와 시작은 비우고 길이를 이어 간다. */
export function classStart({ date, type }: ClassNewAddress, copied?: AdminClass, template?: Template): ClassStart {
  const minutes = copied ? minutesBetween(copied.startsAt, copied.endsAt) : 0
  const day = date ?? ''
  const fill = { minutes: minutes > 0 ? minutes : null, fixed: false, settled: { startDate: day, endDate: day } }
  const dates = date === null ? {} : { startDate: date, ...(fill.minutes === null && { endDate: date }) }
  const chosen = type === null ? {} : { classTypeId: type }
  if (template) {
    const loaded = loadTemplate({ ...EMPTY_CLASS, ...dates }, template)
    return { ...loaded, form: { ...loaded.form, ...chosen } }
  }
  if (!copied) return { form: { ...EMPTY_CLASS, ...dates, ...chosen }, fill }
  const { classTypeId, classTypeName, title, description, instructorName, startsAt } = copied
  return {
    form: {
      ...EMPTY_CLASS,
      classTypeId,
      title,
      description,
      instructorName,
      capacity: String(copied.capacity),
      waitCapacity: String(copied.waitCapacity),
      visibility: copied.isVisible ? 'shown' : 'hidden',
      ...dates,
      ...chosen,
    },
    fill,
    source: { title, startsAt, type: { id: classTypeId, name: classTypeName } },
  }
}

export type Template = ClassTemplates[number]

/** 개설 화면을 채운 템플릿. 화면에 보이기만 하고 서버에 보내지 않는다. */
export type LoadedTemplate = {
  name: string
  /** 종류 목록에 없어도 그대로 개설할 수 있는 종류. 그 종류로 낸 개설이 권한으로 거절됐으면 null이다. */
  typeId: string | null
}

/** 템플릿을 불러오면 바뀔 값이 있는지. 시작 날짜와 시각은 그대로 두므로 보지 않는다. */
export function hasInput({ startDate: _day, startTime: _time, endDate: _endDay, ...replaced }: ClassForm): boolean {
  return Object.values(replaced).some((value) => trimEnds(value) !== '')
}

/** 템플릿의 값으로 채운다. 시작 날짜와 시각은 그대로 두고, 종료는 직접 고쳤어도 시작에서 소요 시간 뒤로 다시 계산한다. */
export function loadTemplate(form: ClassForm, template: Template): Pick<ClassStart, 'form' | 'fill'> {
  const { startDate, startTime } = form
  const { classTypeId, title, description, instructorName, durationMinutes, capacity, waitCapacity, isVisible } = template
  const end = endAfter(startDate, startTime, durationMinutes)
  return {
    form: {
      classTypeId,
      title,
      description,
      instructorName: instructorName ?? '',
      startDate,
      startTime,
      ...end,
      capacity: String(capacity),
      waitCapacity: waitCapacity === null ? '' : String(waitCapacity),
      visibility: isVisible ? 'shown' : 'hidden',
    },
    fill: { minutes: durationMinutes, fixed: false, settled: { startDate, endDate: end.endDate } },
  }
}

/** useClassTypes가 준 것 */
type TypesRead = { data?: ClassTypes; isError: boolean; isFetching: boolean }
export type KnownType = { id: string; name: string }

export type TypeChoice =
  | { kind: 'loading' | 'empty' | 'error' }
  /** off면 목록을 읽지 못했거나 목록에 없어 이미 정해진 종류를 바꿀 수 없다. */
  | { kind: 'pick'; options: KnownType[]; off: boolean }

/**
 * 종류 칸에 무엇을 보일지. known은 목록 없이도 이름을 아는 종류다(복사한 수업의 종류, 방금 만든 종류).
 * 방금 만든 종류는 앞서 읽은 목록에 아직 없을 수 있어 함께 넣는다.
 * keptId는 불러온 템플릿의 종류다. 목록에 없으면 이름만 보이고 바꿀 수 없다. 개설은 막지 않는다.
 */
export function typeChoice(
  { data, isError, isFetching }: TypesRead,
  picked: string,
  known: KnownType[],
  keptId: string | null = null,
): TypeChoice {
  const its = known.find(({ id }) => id === picked)
  if (data && !(isFetching && data.length === 0)) {
    const options = data.map(({ classTypeId, name }) => ({ id: classTypeId, name }))
    if (its && !options.some(({ id }) => id === its.id)) {
      if (isFetching || isError) options.push(its)
      else if (its.id === keptId) return { kind: 'pick', options: [its], off: true }
    }
    return options.length > 0 ? { kind: 'pick', options, off: false } : { kind: 'empty' }
  }
  if (isFetching || !isError) return { kind: 'loading' }
  return its ? { kind: 'pick', options: [its], off: true } : { kind: 'error' }
}

/** 칸의 값을 바꾼 것이 있는지 */
export const differs = (form: ClassForm, start: ClassForm) =>
  (Object.keys(start) as (keyof ClassForm)[]).some((name) => form[name] !== start[name])

/** classSchema를 지난 값만 준다. 보내는 것은 화면의 값뿐이다. 복사한 수업의 ID는 보내지 않는다. */
export function openClass(centerId: string, form: ClassForm): Command<ClassResult> {
  const input = {
    classTypeId: form.classTypeId,
    title: form.title,
    description: form.description,
    instructorName: form.instructorName,
    startsAt: koreanInstant(form.startDate, form.startTime),
    endsAt: koreanInstant(form.endDate, form.endTime),
    capacity: toInteger(form.capacity),
    waitCapacity: trimEnds(form.waitCapacity) ? toInteger(form.waitCapacity) : null,
    isVisible: form.visibility === 'shown',
  }
  return {
    operation: 'create_class',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['classes'],
    label: { name: trimEnds(form.title), done: OPENED },
    send: (options, requestId) => createClass({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}
