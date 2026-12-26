import { z } from 'zod'
import { updateClass } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { ClassEditBody, ClassResult } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { addProblem, dateProblem, FIRST_DATE, textProblem } from '@/forms/rules'
import { dateOf, timeOf } from '@/lib/datetime'
import { trimEnds } from '@/lib/text'
import type { Fact } from '@/ui/FactGrid'
import { momentLabel, phaseOf, type AdminClass } from './class-phase'
import { DESCRIPTION, INSTRUCTOR, instantOf, TITLE, type ClassInput } from './class-form'
import { endAfter, isPicked, isTooLong, minutesBetween, type Times } from './end-time'

// 수업 수정(AW-23)의 규칙. 칸의 값과 지금 저장된 수업을 견주어 바꾼 것만 보낸다.

export const EDITED = '수업을 수정했어요'

/** 예약과 알림의 네 시각. 서버는 시작을 옮기면 이 넷을 같은 간격으로 함께 옮긴다. */
export const CLOCKS = [
  { key: 'opensAt', name: '예약 오픈' },
  { key: 'bookingClosesAt', name: '예약 마감' },
  { key: 'cancelClosesAt', name: '취소 마감' },
  { key: 'remindAt', name: '시작 전 알림' },
] as const
type ClockKey = (typeof CLOCKS)[number]['key']
type Clocks = Record<ClockKey, string>

/** 칸의 값. 네 시각은 YYYY-MM-DDTHH:MM이다. 정원은 이 화면에서 바꾸지 않는다. */
export type ClassEditForm = Pick<ClassInput, 'classTypeId' | 'title' | 'description' | 'instructorName' | 'visibility'> &
  Times &
  Clocks
type Name = keyof ClassEditForm

const toField = (instant: string) => `${dateOf(instant)}T${timeOf(instant)}`
const clocksOf = (from: Clocks, change: (value: string) => string = (value) => value): Clocks => ({
  opensAt: change(from.opensAt),
  bookingClosesAt: change(from.bookingClosesAt),
  cancelClosesAt: change(from.cancelClosesAt),
  remindAt: change(from.remindAt),
})
/** 칸의 글자로 만든 한국 시각. 다 고르지 않았으면 빈 글자다. */
const fromField = (value: string) => instantOf(value.slice(0, 10), value.slice(11))

/** 저장된 값으로 채운 칸. 화면에 놓인 차례다. 위쪽 오류 요약이 이 차례를 따른다. */
export function classEditForm(cls: AdminClass): ClassEditForm {
  return {
    classTypeId: cls.classTypeId,
    title: cls.title,
    description: cls.description,
    instructorName: cls.instructorName,
    visibility: cls.isVisible ? 'shown' : 'hidden',
    startDate: dateOf(cls.startsAt),
    startTime: timeOf(cls.startsAt),
    endDate: dateOf(cls.endsAt),
    endTime: timeOf(cls.endsAt),
    ...clocksOf(cls, toField),
  }
}

/** 유효한 예약이나 대기가 있다. 종류, 시각, 미노출로 바꾸기를 잠근다. */
export const isReserved = ({ confirmedCount, waitingCount }: AdminClass) => confirmedCount > 0 || waitingCount > 0

/** 폐강했거나 끝나 아무것도 고칠 수 없는 까닭 */
export function overOf(cls: AdminClass, asOf: string): 'closed' | 'ended' | null {
  if (cls.cancelledAt !== null) return 'closed'
  return phaseOf(cls, asOf) === 'ended' ? 'ended' : null
}

/** 여러 줄 칸은 \r\n을 \n으로 바꾼다. 고쳤다가 되돌린 것이 바꾼 것으로 남지 않게 같은 글로 본다. */
const plain = (value: string) => value.replace(/\r\n?/g, '\n')
const differs = (one: ClassEditForm, other: ClassEditForm, name: Name) => plain(one[name]) !== plain(other[name])

/** 시작이 저장된 값과 다르다. 덜 고른 때도 그렇다. 그동안 네 시각은 잠근다. */
export const isStartMoved = (form: ClassEditForm, cls: AdminClass) => {
  const base = classEditForm(cls)
  return differs(form, base, 'startDate') || differs(form, base, 'startTime')
}

/** 서버가 옮길 네 시각. 저장된 시작에서 옮긴 만큼 그대로 더한다(core.update_class). */
export function movedClocks(cls: AdminClass, startsAt: string): Clocks {
  const by = Date.parse(startsAt) - Date.parse(cls.startsAt)
  return clocksOf(cls, (value) => new Date(Date.parse(value) + by).toISOString())
}

/** 바꾼 칸과 그 값. 시작을 옮기면 네 시각은 서버가 정하므로 바꾼 것으로 보지 않는다. */
export function changesOf(form: ClassEditForm, cls: AdminClass): Partial<ClassEditForm> {
  const base = classEditForm(cls)
  const moved = isStartMoved(form, cls)
  const names = (Object.keys(base) as Name[]).filter((name) => differs(form, base, name) && !(moved && isClock(name)))
  return Object.fromEntries(names.map((name) => [name, form[name]]))
}

const isClock = (name: string): name is ClockKey => CLOCKS.some(({ key }) => key === name)

/** 시작을 옮길 때 채울 것의 기준 */
export type EditFill = {
  /** 종료를 고쳐 새로 정한 수업 길이(분). 고치지 않았으면 null이고 저장된 길이를 쓴다. */
  minutes: number | null
  /**
   * 길이를 모르므로 시작을 고쳐도 종료를 그대로 둔다. 시작이 비었거나 틀린 동안 종료를 직접 고쳤거나, 저장된 시작이나
   * 종료가 2000년보다 앞이다.
   */
  endKept: boolean
  /** 칸의 종료는 직접 고친 것이다. 시작을 옮겨 종료를 다시 채우면 풀린다. */
  endTyped: boolean
  /** 시작을 옮기지 않았을 때의 네 시각. 직접 고친 값도 있다. 시작을 되돌리면 이 값으로 돌아온다. */
  clocks: Clocks
}

/** 칸에 고른 시작. 비었거나 잘못 친 날짜면 빈 글자다. 저장된 날짜는 오래됐어도 받는다. */
export const startOf = ({ startDate, startTime }: Times, cls: AdminClass) =>
  isPicked(startDate) || startDate === dateOf(cls.startsAt) ? instantOf(startDate, startTime) : ''

/** 수업 길이(분). 잘못 친 날짜로는 세지 않는다. 0027년부터 세면 약 2,000년이 된다. */
function lengthOf({ startDate, startTime, endDate, endTime }: Times): number | null {
  if (!isPicked(startDate) || !isPicked(endDate)) return null
  const minutes = minutesBetween(instantOf(startDate, startTime), instantOf(endDate, endTime))
  return minutes > 0 ? minutes : null
}

/**
 * 칸 하나를 고친 뒤 함께 채울 것(set). form은 고친 뒤의 값이다. 시작을 고치면 종료를 같은 길이로 다시 채우고
 * 네 시각에는 서버가 옮길 값을 보인다. 시작을 덜 골랐으면 그대로 둔다. 길이를 모르면 종료는 채우지 않는다.
 */
export function followEdit(
  form: ClassEditForm,
  changed: Name,
  cls: AdminClass,
  fill: EditFill,
): { fill: EditFill; set?: Partial<ClassEditForm> } {
  if (isClock(changed)) return { fill: { ...fill, clocks: clocksOf(form) } }
  const startsAt = startOf(form, cls)
  if (changed === 'endDate' || changed === 'endTime') {
    const typed = { ...fill, endTyped: true }
    if (!startsAt) return { fill: { ...typed, endKept: true } }
    const minutes = lengthOf(form)
    return { fill: minutes === null ? typed : { ...typed, minutes, endKept: false } }
  }
  if (changed !== 'startDate' && changed !== 'startTime') return { fill }
  if (!startsAt) return { fill }
  const clocks = isStartMoved(form, cls) ? clocksOf(movedClocks(cls, startsAt), toField) : fill.clocks
  const minutes = fill.endKept ? null : (fill.minutes ?? lengthOf(classEditForm(cls)))
  if (minutes === null) return { fill, set: clocks }
  return {
    fill: { ...fill, endTyped: false },
    set: { ...endAfter(form.startDate, form.startTime, minutes), ...clocks },
  }
}

/**
 * 지금 저장된 수업에 고치던 것을 얹는다. 화면을 열 때와, 적는 사이 수업을 새로 읽었을 때 쓴다.
 * 고치지 않은 칸은 새 값이 된다. 그사이 예약이나 대기가 생겼으면 잠기는 칸의 고친 값은 버린다.
 * before는 새로 읽기 전의 기준이다. 시작이 틀려 길이를 셀 수 없어도 종료를 고친 것을 이어 간다.
 * 권한을 다시 확인하고 돌아온 화면에는 endTyped만 있다.
 */
export function applyChanges(
  changes: Partial<ClassEditForm>,
  cls: AdminClass,
  before?: Pick<EditFill, 'endTyped'> & Partial<EditFill>,
): { form: ClassEditForm; fill: EditFill } {
  const base = classEditForm(cls)
  const { title, description, instructorName, visibility } = changes
  const open = {
    ...(title !== undefined && { title }),
    ...(description !== undefined && { description }),
    ...(instructorName !== undefined && { instructorName }),
    ...(visibility === 'shown' && { visibility }),
  }
  const form = { ...base, ...(isReserved(cls) ? open : changes) }
  const startsAt = startOf(form, cls)
  const moved = isStartMoved(form, cls)
  const timed = moved || differs(form, base, 'endDate') || differs(form, base, 'endTime')
  if (moved && startsAt) Object.assign(form, clocksOf(movedClocks(cls, startsAt), toField))
  const minutes = timed ? (lengthOf(form) ?? before?.minutes ?? null) : null
  return {
    form,
    fill: {
      minutes,
      endKept: (timed && (before?.endKept ?? false)) || (minutes ?? lengthOf(base)) === null,
      endTyped: timed && (before?.endTyped ?? false),
      clocks: clocksOf(moved ? base : form),
    },
  }
}

type WithoutId<B> = B extends unknown ? Omit<B, 'requestId'> : never
export type ClassPatch = WithoutId<ClassEditBody>

/**
 * 보낼 본문. 바꾼 칸만 넣는다. 시작을 옮기는 본문에는 네 시각을 넣지 않는다. 함께 보내면 서버가 INVALID_INPUT으로 거절하고,
 * 타입만으로는 막히지 않는다. 종료는 서버가 옮기지 않아 바뀌었으면 함께 보낸다. editSchema를 지난 값만 준다.
 */
export function patchOf(form: ClassEditForm, cls: AdminClass): ClassPatch {
  const { classTypeId, title, description, instructorName, visibility, startDate, startTime, endDate, endTime, ...clocks } =
    changesOf(form, cls)
  const common = {
    ...(classTypeId !== undefined && { classTypeId }),
    ...(title !== undefined && { title }),
    ...(description !== undefined && { description }),
    ...(instructorName !== undefined && { instructorName }),
    ...(visibility !== undefined && { isVisible: visibility === 'shown' }),
    ...((endDate ?? endTime) !== undefined && { endsAt: instantOf(form.endDate, form.endTime) }),
  }
  if ((startDate ?? startTime) !== undefined) return { ...common, startsAt: instantOf(form.startDate, form.startTime) }
  return { ...common, ...Object.fromEntries(Object.entries(clocks).map(([key, value]) => [key, fromField(value)])) }
}

/** 저장한 뒤의 수업 시각. 옮긴 네 시각도 들어 있다. */
function timesAfter(patch: ClassPatch, cls: AdminClass) {
  const startsAt = 'startsAt' in patch ? patch.startsAt : cls.startsAt
  const clocks = 'startsAt' in patch ? movedClocks(cls, startsAt) : { ...clocksOf(cls), ...patch }
  return { startsAt, endsAt: patch.endsAt ?? cls.endsAt, ...clocksOf(clocks as Clocks) }
}

const isTimed = (patch: ClassPatch) =>
  'startsAt' in patch || patch.endsAt !== undefined || CLOCKS.some(({ key }) => key in patch)

/** 확인창을 거칠지. 시각을 바꾸거나 회원 앱에서 사라지게 할 때다. 나머지는 바로 저장한다. */
export const needsAsk = (patch: ClassPatch) => isTimed(patch) || patch.isVisible === false

/**
 * 칸의 검사. 시각은 바꾼 값과 바꾸지 않은 지금 값을 합친 최종값으로 본다.
 * 제목, 설명, 강사와 날짜의 하한은 바꾼 칸만 본다. 규칙이 생기기 전의 긴 값, 빈 제목, 오래된 날짜가 남아 있어도 다른 칸은 고칠 수 있다.
 */
export const editSchema = (cls: AdminClass) =>
  z.custom<ClassEditForm>().superRefine((form, context) => {
    const add = (field: Name, problem: string | undefined) => addProblem(context, field, problem)
    const changes = changesOf(form, cls)
    if (!form.classTypeId) add('classTypeId', '수업 종류를 골라 주세요.')
    if (changes.title !== undefined) add('title', textProblem(form.title, { ...TITLE, empty: '제목을 입력해 주세요.' }))
    if (changes.description !== undefined) add('description', textProblem(form.description, DESCRIPTION))
    if (changes.instructorName !== undefined) add('instructorName', textProblem(form.instructorName, INSTRUCTOR))

    const { startDate, startTime, endDate, endTime } = form
    const moved = isStartMoved(form, cls)
    const endMoved = (changes.endDate ?? changes.endTime) !== undefined
    const startsAt = moved ? instantOf(startDate, startTime) : cls.startsAt
    const endsAt = endMoved ? instantOf(endDate, endTime) : cls.endsAt
    // 서버는 한국 시각 9999-12-31 자정보다 앞에 시작하는 수업만 받는다.
    const isOld = (name: 'startDate' | 'endDate') => changes[name] === undefined && form[name] < FIRST_DATE
    if (!isOld('startDate')) add('startDate', dateProblem(startDate, { empty: '시작 날짜를 골라 주세요.', last: '9999-12-30' }))
    if (!startTime) add('startTime', '시작 시각을 골라 주세요.')
    const isBefore = startDate !== '' && endDate !== '' && endDate < startDate
    add(
      'endDate',
      (isOld('endDate') ? undefined : dateProblem(endDate, { empty: '종료 날짜를 골라 주세요.' })) ??
        (isBefore ? '종료 날짜는 시작 날짜와 같거나 뒤여야 해요.' : undefined),
    )
    if (!endTime) add('endTime', '종료 시각을 골라 주세요.')
    else if (!isBefore && startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
      add('endTime', '종료 시각은 시작 시각보다 뒤여야 해요.')
    }

    const shifted = moved && startsAt ? movedClocks(cls, startsAt) : null
    /** 직접 고친 시각이 비었거나 날짜가 틀렸을 때의 말. 시작을 옮기는 동안에는 네 시각이 바꾼 칸이 아니다. */
    const wrongDate = (key: ClockKey) => {
      const empty = `${CLOCKS.find((it) => it.key === key)!.name} 시각을 골라 주세요.`
      return changes[key] === undefined ? undefined : dateProblem(changes[key].slice(0, 10), { empty })
    }
    const clockAt = (key: ClockKey) => {
      if (moved) return Date.parse(shifted?.[key] ?? '')
      if (changes[key] === undefined) return Date.parse(cls[key])
      return wrongDate(key) ? NaN : Date.parse(fromField(form[key]))
    }
    const start = Date.parse(startsAt)
    // 고르지 않았거나 날짜가 틀린 시각은 NaN이라 어느 쪽으로도 견주어지지 않는다.
    const problems: Record<ClockKey, string | false> = {
      opensAt: clockAt('opensAt') >= clockAt('bookingClosesAt') && '예약 오픈은 예약 마감보다 앞서야 해요.',
      bookingClosesAt: clockAt('bookingClosesAt') > start && '예약 마감은 시작과 같거나 앞서야 해요.',
      cancelClosesAt: clockAt('cancelClosesAt') > start && '취소 마감은 시작과 같거나 앞서야 해요.',
      remindAt: clockAt('remindAt') > start - 60_000 && '시작 전 알림은 시작 1분 전까지 정할 수 있어요.',
    }
    for (const { key } of CLOCKS) add(key, wrongDate(key) ?? (problems[key] || undefined))
  })

/** 2027-01-14(목) 10:00 ~ 10:50. 날이 다르면 종료에도 날짜를 적는다. */
const rangeLabel = (startsAt: string, endsAt: string) =>
  `${momentLabel(startsAt)} ~ ${dateOf(startsAt) === dateOf(endsAt) ? timeOf(endsAt) : momentLabel(endsAt)}`

const visibilityLabel = (isVisible: boolean) => (isVisible ? '노출' : '미노출')

/** 확인창에 보일 바뀌는 값. 칸이 아니라 보낼 본문에서 만들어 보인 값과 보낸 값이 어긋나지 않는다. */
export function changeFacts(patch: ClassPatch, cls: AdminClass): Fact[] {
  const facts: Fact[] = [{ name: '수업', lines: [cls.title] }]
  const then = (name: string, from: string, to: string) => facts.push({ name, lines: [from, `→ ${to}`] })
  const after = timesAfter(patch, cls)
  if ('startsAt' in patch || patch.endsAt !== undefined) {
    then('일시', rangeLabel(cls.startsAt, cls.endsAt), rangeLabel(after.startsAt, after.endsAt))
  }
  for (const { key, name } of CLOCKS) {
    if ('startsAt' in patch || key in patch) then(name, momentLabel(cls[key]), momentLabel(after[key]))
  }
  if (patch.isVisible !== undefined) then('노출', visibilityLabel(cls.isVisible), visibilityLabel(patch.isVisible))
  const others = [
    patch.classTypeId !== undefined && '종류',
    patch.title !== undefined && '제목',
    patch.description !== undefined && '설명',
    patch.instructorName !== undefined && '강사',
  ].filter((name) => name !== false)
  if (others.length > 0) facts.push({ name: '함께 저장', lines: [others.join(', ')] })
  return facts
}

/** 저장하면 생기는 일. 서버는 수업 수정의 알림을 만들지 않는다. 저장한 뒤 미노출이면 회원 앱에는 바뀐 내용도 보이지 않는다. */
export const changeEffects = (patch: ClassPatch, cls: AdminClass): string[] => [
  ...(patch.isVisible === false ? ['회원 앱의 수업 목록에서 사라져요.'] : []),
  (patch.isVisible ?? cls.isVisible)
    ? '회원에게 수정 알림은 가지 않아요. 회원 앱에는 바뀐 내용이 보여요.'
    : '회원에게 수정 알림은 가지 않아요.',
]

/**
 * 막지 않고 미리 알릴 지난 시각. now는 확인창을 연 때다. 종료가 지났으면 저장하자마자 끝난 수업이 되어 되돌릴 수 없으므로
 * 그것을 알리고, 시작만 지났으면 개설의 확인창과 같은 말로 알린다. 서버는 둘 다 받는다.
 */
export function pastOf(patch: ClassPatch, cls: AdminClass, now: number): 'start' | 'end' | null {
  const { startsAt, endsAt } = timesAfter(patch, cls)
  if (('startsAt' in patch || patch.endsAt !== undefined) && Date.parse(endsAt) <= now) return 'end'
  return 'startsAt' in patch && Date.parse(startsAt) < now ? 'start' : null
}

/** 바꾼 시각으로 24시간을 넘는 수업이 되는지. 시각을 바꾸지 않으면 원래 긴 수업이어도 말하지 않는다. */
export function isLongAfter(patch: ClassPatch, cls: AdminClass): boolean {
  const { startsAt, endsAt } = timesAfter(patch, cls)
  return ('startsAt' in patch || patch.endsAt !== undefined) && isTooLong(startsAt, endsAt)
}

/** 수업을 수정한다. 앱 관리자도 사유를 보내지 않는다. 예약한 회원의 상세에도 수업의 이름과 시각이 나온다. */
export function updateClassOf(centerId: string, { classId, title, startsAt }: AdminClass, patch: ClassPatch): Command<ClassResult> {
  return {
    operation: 'update_class',
    centerId,
    input: { classId, ...patch },
    confirm: 'x8',
    rereads: ['class', 'classRoster', 'classes', 'member'],
    label: { name: trimEnds(title) || momentLabel(startsAt), done: EDITED },
    send: (options, requestId) => updateClass({ ...options, path: { centerId, classId }, body: { ...patch, requestId } }),
  }
}
