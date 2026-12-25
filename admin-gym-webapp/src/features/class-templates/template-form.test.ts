import { describe, expect, test } from 'vitest'
import {
  createTemplate,
  deleteTemplate,
  editTypeChoice,
  hasSameName,
  isChanged,
  minutesOf,
  templateForm,
  templateSchema,
  updateTemplate,
  type Template,
  type TemplateForm,
} from './template-form'

const TEMPLATE: Template = {
  classTemplateId: 'g3',
  name: '저녁 요가 60분',
  classTypeId: 't3',
  classTypeName: '요가',
  title: '리커버리 요가',
  description: '',
  instructorName: null,
  durationMinutes: 60,
  capacity: 10,
  waitCapacity: null,
  isVisible: true,
}
const FORM = templateForm(TEMPLATE)

function problems(change: Partial<TemplateForm>) {
  const { error } = templateSchema.safeParse({ ...FORM, ...change })
  return Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path.join('.'), message]))
}

describe('보내는 값', () => {
  test('등록과 수정은 바꾸지 않은 값까지 아홉 값을 모두 보내고, 비운 강사와 대기 정원은 null로 적는다', () => {
    const values = {
      name: '저녁 요가 60분',
      classTypeId: 't3',
      title: '리커버리 요가',
      description: '',
      instructorName: null,
      durationMinutes: 60,
      capacity: 10,
      waitCapacity: null,
      isVisible: true,
    }
    expect(createTemplate('c1', FORM).input).toEqual(values)
    expect(updateTemplate('c1', 'g3', FORM).input).toEqual({ classTemplateId: 'g3', ...values })
    expect(deleteTemplate('c1', TEMPLATE).input).toEqual({ classTemplateId: 'g3' })
  })

  test('이름과 글자 칸은 적은 그대로, 공백뿐인 강사는 null, 대기 정원 0은 0이다', () => {
    const form = { ...FORM, name: ' 새벽 요가 ', instructorName: '  ', hours: '', minutes: '08', capacity: '012', waitCapacity: '0', visibility: 'hidden' as const }
    expect(createTemplate('c1', form).input).toMatchObject({
      name: ' 새벽 요가 ', instructorName: null, durationMinutes: 8, capacity: 12, waitCapacity: 0, isVisible: false,
    })
    // 공백뿐인 대기 정원은 0이 아니라 비운 것이다.
    expect(createTemplate('c1', { ...FORM, waitCapacity: ' ' }).input).toMatchObject({ waitCapacity: null })
  })
})

describe('소요 시간', () => {
  test.each([
    ['1', '0', 60],
    ['1', '', 60],
    ['', '50', 50],
    ['0', '90', 90],
    ['24', '0', 1440],
    ['', '', null],
    ['한', '0', null],
  ])('%j시간 %j분은 %j분이다', (hours, minutes, total) => {
    expect(minutesOf({ hours, minutes })).toBe(total)
  })

  test.each([1, 59, 60, 61, 1439, 1440])('%i분은 받고, 읽은 값을 나눠 보였다가 그대로 되돌려 보낸다', (durationMinutes) => {
    const form = templateForm({ ...TEMPLATE, durationMinutes })
    expect(templateSchema.safeParse(form).success).toBe(true)
    expect(updateTemplate('c1', 'g3', form).input).toMatchObject({ durationMinutes })
  })

  const RANGE = '소요 시간은 1분부터 24시간까지 정할 수 있어요.'
  test.each([
    ['0', '0', RANGE],
    ['0', '', RANGE],
    ['', '0', RANGE],
    ['24', '1', RANGE],
    ['0', '1441', RANGE],
    ['25', '', RANGE],
    ['', '', '소요 시간을 입력해 주세요.'],
    [' ', ' ', '소요 시간을 입력해 주세요.'],
  ])('%j시간 %j분은 시간 칸에서 알린다', (hours, minutes, problem) => {
    expect(problems({ hours, minutes })).toEqual({ hours: problem })
  })

  test('숫자가 아니면 그 칸에서만 알린다', () => {
    expect(Object.keys(problems({ hours: '1', minutes: '반' }))).toEqual(['minutes'])
    expect(Object.keys(problems({ hours: '-1', minutes: '0' }))).toEqual(['hours'])
    expect(Object.keys(problems({ hours: '1.5', minutes: '반' }))).toEqual(['hours', 'minutes'])
  })
})

test('비운 필수 칸은 화면에 놓인 차례로 알리고, 설명과 강사와 대기 정원은 비워도 된다', () => {
  expect(problems(templateForm())).toEqual({
    name: '템플릿 이름을 입력해 주세요.',
    classTypeId: '수업 종류를 골라 주세요.',
    title: '제목을 입력해 주세요.',
    hours: '소요 시간을 입력해 주세요.',
    capacity: '정원을 입력해 주세요.',
    visibility: '노출과 미노출 중에 골라 주세요.',
  })
  expect(Object.keys(templateForm())).toEqual([
    'name', 'classTypeId', 'title', 'description', 'instructorName', 'hours', 'minutes', 'capacity', 'waitCapacity', 'visibility',
  ])
})

test('이름은 100자까지다', () => {
  expect(problems({ name: '가'.repeat(100) })).toEqual({})
  expect(Object.keys(problems({ name: '가'.repeat(101) }))).toEqual(['name'])
})

test.each<[string, Partial<TemplateForm>, boolean]>([
  ['그대로', {}, false],
  ['공백뿐인 강사', { instructorName: '  ' }, false],
  ['0시간 60분', { hours: '0', minutes: '60' }, false],
  ['1시간만 적음', { hours: '1', minutes: '' }, false],
  ['앞에 0을 붙인 정원', { capacity: '010' }, false],
  ['다른 분', { minutes: '1' }, true],
  ['비운 소요 시간', { hours: '', minutes: '' }, true],
  ['숫자가 아닌 분', { minutes: '반' }, true],
  ['이름 뒤 공백', { name: '저녁 요가 60분 ' }, true],
  ['대기 정원 0', { waitCapacity: '0' }, true],
  ['미노출', { visibility: 'hidden' }, true],
  ['다른 종류', { classTypeId: 't1' }, true],
])('바꾼 것이 있는지: %s', (_, change, expected) => {
  expect(isChanged({ ...FORM, ...change }, FORM)).toBe(expected)
})

test('같은 이름은 적은 그대로 견주고 자기는 빼며, 빈 이름은 알리지 않는다', () => {
  expect(hasSameName([TEMPLATE], '저녁 요가 60분')).toBe(true)
  expect(hasSameName([TEMPLATE], '저녁 요가 60분 ')).toBe(false)
  expect(hasSameName([TEMPLATE], '저녁 요가 60분', 'g3')).toBe(false)
  expect(hasSameName([TEMPLATE], '저녁 요가 60분', 'g1')).toBe(true)
  expect(hasSameName([{ ...TEMPLATE, name: ' ' }], ' ')).toBe(false)
})

describe('수정의 종류 칸', () => {
  const known = { id: 't3', name: '요가' }
  const list = (...ids: string[]) => ids.map((id) => ({ classTypeId: id, name: id, createdAt: '2025-02-24T13:05:00+09:00' }))
  type Types = Parameters<typeof editTypeChoice>[0]

  test('목록을 읽지 못했거나 지금 종류가 목록에 없으면 지금 이름만 보이고 바꿀 수 없다', () => {
    const locked = { kind: 'pick', options: [known], off: true }
    expect(editTypeChoice({ data: undefined, isError: true, isFetching: false } as Types, 't3', known)).toEqual(locked)
    expect(editTypeChoice({ data: list('t1'), isError: false, isFetching: false } as Types, 't3', known)).toEqual(locked)
    expect(editTypeChoice({ data: [], isError: false, isFetching: false } as unknown as Types, 't3', known)).toEqual(locked)
  })

  test('읽었으면 고를 수 있다', () => {
    const choice = editTypeChoice({ data: list('t1', 't3'), isError: false, isFetching: false } as Types, 't3', known)
    expect(choice).toMatchObject({ kind: 'pick', off: false })
  })
})
