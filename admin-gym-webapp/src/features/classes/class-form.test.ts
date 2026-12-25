import { describe, expect, test } from 'vitest'
import type { AdminClass } from './class-phase'
import { classSchema, classStart, differs, EMPTY_CLASS, instantOf, openClass, typeChoice, type ClassForm } from './class-form'

const FILLED: ClassForm = {
  classTypeId: 't2',
  title: ' 리커버리 요가 ',
  description: '',
  instructorName: '',
  startDate: '2027-01-19',
  startTime: '19:00',
  endDate: '2027-01-19',
  endTime: '20:00',
  capacity: ' 8 ',
  waitCapacity: '',
  visibility: 'hidden',
}
const NO_ADDRESS = { date: null, copy: null, template: null, type: null }

const problems = (more: Partial<ClassForm>) =>
  Object.fromEntries(
    (classSchema.safeParse({ ...FILLED, ...more }).error?.issues ?? []).map(({ path, message }) => [path[0], message]),
  )

describe('칸마다의 검사', () => {
  test('빈 화면에서는 필수 칸을 화면의 차례대로 알린다', () => {
    const { error } = classSchema.safeParse(EMPTY_CLASS)
    expect(error?.issues.map(({ message }) => message)).toEqual([
      '수업 종류를 골라 주세요.', '제목을 입력해 주세요.', '시작 날짜를 골라 주세요.', '시작 시각을 골라 주세요.',
      '종료 날짜를 골라 주세요.', '종료 시각을 골라 주세요.', '정원을 입력해 주세요.', '노출과 미노출 중에 골라 주세요.',
    ])
  })

  test.each<[string, Partial<ClassForm>, Record<string, string>]>([
    ['맞는 값', {}, {}],
    ['공백뿐인 제목', { title: ' \t' }, { title: '제목을 입력해 주세요.' }],
    ['제목 100자', { title: '😀'.repeat(100) }, {}],
    ['제목 101자', { title: '가'.repeat(101) }, { title: '제목은 100자까지 적을 수 있어요.' }],
    ['설명 2,001자', { description: '가'.repeat(2001) }, { description: '설명은 2,000자까지 적을 수 있어요.' }],
    ['강사 51자', { instructorName: '가'.repeat(51) }, { instructorName: '강사 이름은 50자까지 적을 수 있어요.' }],
    ['끝이 시작과 같음', { endTime: '19:00' }, { endTime: '종료 시각은 시작 시각보다 뒤여야 해요.' }],
    ['자정을 넘김', { startTime: '23:30', endDate: '2027-01-20', endTime: '00:20' }, {}],
    ['종료 날짜가 앞', { endDate: '2027-01-18' }, { endDate: '종료 날짜는 시작 날짜와 같거나 뒤여야 해요.' }],
    ['마지막 시작 날짜', { startDate: '9999-12-30', endDate: '9999-12-31' }, {}],
    [
      '그다음 날',
      { startDate: '9999-12-31', endDate: '9999-12-31' },
      { startDate: '9999-12-30까지의 날짜로 골라 주세요.' },
    ],
    ['시작 날짜의 연도가 두 자리', { startDate: '0027-01-19' }, { startDate: '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.' }],
    ['종료 날짜의 연도가 두 자리', { endDate: '0027-01-19' }, { endDate: '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.' }],
    ['정원 0', { capacity: '0' }, { capacity: '정원은 1 이상의 숫자로 입력해 주세요.' }],
    ['정원 소수', { capacity: '1.5' }, { capacity: '정원은 1 이상의 숫자로 입력해 주세요.' }],
    ['가장 큰 정원', { capacity: '2147483647' }, {}],
    ['넘는 정원', { capacity: '2147483648' }, { capacity: '정원은 2,147,483,647 이하의 숫자로 입력해 주세요.' }],
    ['대기 0', { waitCapacity: '0' }, {}],
    ['대기 -1', { waitCapacity: '-1' }, { waitCapacity: '대기 정원은 0 이상의 숫자로 입력해 주세요.' }],
  ])('%s', (_, more, expected) => {
    expect(problems(more)).toEqual(expected)
  })
})

describe('보내는 값', () => {
  const inputOf = (more: Partial<ClassForm> = {}) => openClass('c1', { ...FILLED, ...more }).input

  test('비운 설명과 강사는 빈 글자, 비운 대기 정원은 null, 정원은 숫자, 시각은 초가 있는 한국 시간이다', () => {
    expect(inputOf()).toEqual({
      classTypeId: 't2',
      title: ' 리커버리 요가 ',
      description: '',
      instructorName: '',
      startsAt: '2027-01-19T19:00:00+09:00',
      endsAt: '2027-01-19T20:00:00+09:00',
      capacity: 8,
      waitCapacity: null,
      isVisible: false,
    })
  })

  test('대기 정원 0은 비운 것과 다르고, 자정을 넘으면 종료 날짜가 다르다', () => {
    const more = { waitCapacity: '0', visibility: 'shown', endDate: '2027-01-21', endTime: '00:10' }
    expect(inputOf(more)).toMatchObject({ waitCapacity: 0, isVisible: true, endsAt: '2027-01-21T00:10:00+09:00' })
  })

  test('덜 고른 시각은 빈 글자다', () => {
    expect(instantOf('2027-01-19', '19:00')).toBe('2027-01-19T19:00:00+09:00')
    expect([instantOf('', '19:00'), instantOf('2027-01-19', ''), instantOf('2027-02-30', '19:00')]).toEqual(['', '', ''])
  })
})

describe('처음 채울 값', () => {
  const copied = {
    classId: 'k9',
    classTypeId: 't3',
    classTypeName: '요가',
    title: '리커버리 요가',
    description: '설명',
    instructorName: '최보기',
    startsAt: '2027-01-12T14:30:00Z',
    endsAt: '2027-01-12T15:20:00Z',
    capacity: 8,
    waitCapacity: 0,
    isVisible: false,
  } as AdminClass

  test('일정에서 고른 날짜는 시작과 종료 날짜에 채우고, 만든 종류를 고른다', () => {
    const { form, fill } = classStart({ ...NO_ADDRESS, date: '2027-01-15', type: 't9' })
    expect(form).toEqual({ ...EMPTY_CLASS, startDate: '2027-01-15', endDate: '2027-01-15', classTypeId: 't9' })
    expect(fill).toEqual({ minutes: null, fixed: false, settled: { startDate: '2027-01-15', endDate: '2027-01-15' } })
    expect(classStart(NO_ADDRESS).form).toEqual(EMPTY_CLASS)
  })

  test('복사하면 날짜와 시작만 비우고 길이를 이어 간다', () => {
    const { form, fill, source } = classStart({ ...NO_ADDRESS, copy: 'k9' }, copied)
    expect(form).toEqual({
      ...EMPTY_CLASS,
      classTypeId: 't3',
      title: '리커버리 요가',
      description: '설명',
      instructorName: '최보기',
      capacity: '8',
      waitCapacity: '0',
      visibility: 'hidden',
    })
    expect(fill).toEqual({ minutes: 50, fixed: false, settled: { startDate: '', endDate: '' } })
    expect(source).toEqual({ title: '리커버리 요가', startsAt: copied.startsAt, type: { id: 't3', name: '요가' } })
  })

  test('처음 채운 값에서 달라진 것이 있는지 본다', () => {
    expect(differs(FILLED, FILLED)).toBe(false)
    expect(differs({ ...FILLED, endTime: '20:30' }, FILLED)).toBe(true)
  })
})

describe('종류 칸에 보일 것', () => {
  const YOGA = { id: 't3', name: '요가' }
  const listed = [{ classTypeId: 't2', name: '그룹 필라테스', createdAt: '2025-02-24T13:06:00+09:00' }]
  const read = (more: object) => ({ data: undefined, isError: false, isFetching: false, ...more })
  const group = { id: 't2', name: '그룹 필라테스' }

  test.each([
    ['처음 읽는 중', read({ isFetching: true }), { kind: 'loading' }],
    ['읽지 못함. 정해진 종류는 바꾸지 못한다', read({ isError: true }), { kind: 'pick', options: [YOGA], off: true }],
    ['다시 시도하는 중', read({ isError: true, isFetching: true }), { kind: 'loading' }],
    ['읽음', read({ data: listed }), { kind: 'pick', options: [group], off: false }],
    // 앞서 읽은 목록에는 방금 만든 종류가 아직 없다.
    ['앞의 목록을 다시 읽는 중', read({ data: listed, isFetching: true }), { kind: 'pick', options: [group, YOGA], off: false }],
    ['다시 읽지 못함', read({ data: listed, isError: true }), { kind: 'pick', options: [group, YOGA], off: false }],
    ['빈 목록을 다시 읽는 중', read({ data: [], isFetching: true }), { kind: 'loading' }],
    ['종류가 없음', read({ data: [] }), { kind: 'empty' }],
  ])('%s', (_, types, expected) => {
    expect(typeChoice(types, 't3', [YOGA])).toEqual(expected)
  })

  test('이름을 모르는 종류를 읽지 못했으면 오류로 둔다', () => {
    expect(typeChoice(read({ isError: true }), 't3', [])).toEqual({ kind: 'error' })
    expect(typeChoice(read({ isError: true }), '', [YOGA])).toEqual({ kind: 'error' })
  })
})
