import { expect, test } from 'vitest'
import { EMPTY, issue, passFacts, passSchema, type PassForm } from './pass-form'

const FILLED: PassForm = {
  name: '그룹 20회권',
  kind: 'count',
  startsOn: '2027-01-12',
  endsOn: '2027-06-11',
  totalUses: '20',
  cancelLimit: '10',
  noCancelLimit: false,
  holdDaysLimit: '14',
  holdCountLimit: '2',
  classTypeIds: ['t2', 't3'],
}
const problems = (change: Partial<PassForm>) => {
  const { error } = passSchema.safeParse({ ...FILLED, ...change })
  return Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path.join('.'), message]))
}
const inputOf = (change: Partial<PassForm> = {}) => issue('c1', 'm12', { ...FILLED, ...change }).input
const MAX = '2147483647'

test('횟수제는 전체 횟수를, 기간제는 null을 보낸다', () => {
  const common = {
    centerMemberId: 'm12',
    name: '그룹 20회권',
    startsOn: '2027-01-12',
    endsOn: '2027-06-11',
    cancelLimit: 10,
    holdDaysLimit: 14,
    holdCountLimit: 2,
    classTypeIds: ['t2', 't3'],
  }
  expect(inputOf()).toEqual({ ...common, kind: 'count', totalUses: 20 })
  // 횟수제로 적다가 기간제로 바꾸면 숨긴 칸의 값은 가지 않는다.
  expect(inputOf({ kind: 'unlimited' })).toEqual({ ...common, kind: 'unlimited', totalUses: null })
})

test('제한 없음은 null이고 0은 0이다. 숨긴 칸의 글자는 가지 않는다', () => {
  expect(inputOf({ cancelLimit: '0' })).toMatchObject({ cancelLimit: 0 })
  expect(inputOf({ cancelLimit: '', noCancelLimit: true })).toMatchObject({ cancelLimit: null })
  expect(inputOf({ cancelLimit: '7', noCancelLimit: true })).toMatchObject({ cancelLimit: null })
  expect(inputOf({ totalUses: '0', holdDaysLimit: '0', holdCountLimit: ' 0 ' })).toMatchObject({
    totalUses: 0,
    holdDaysLimit: 0,
    holdCountLimit: 0,
  })
})

test('이름은 적은 그대로 보낸다', () => {
  expect(inputOf({ name: ' 그룹  20회권 ' })).toMatchObject({ name: ' 그룹  20회권 ' })
})

test('회원의 이름과 번호는 보낼 값에도 나중에 알릴 말에도 없다', () => {
  const { input, label } = issue('c1', 'm12', FILLED)
  expect(Object.keys(input)).not.toContain('phone')
  expect(label).toEqual({ name: '그룹 20회권', done: '수강권을 등록했어요. 회원에게 알림이 가요.' })
})

test('빈 칸마다 고칠 말이 하나씩 있다', () => {
  expect(problems(EMPTY)).toEqual({
    name: '수강권 이름을 입력해 주세요.',
    kind: '횟수제와 기간제 중에 골라 주세요.',
    startsOn: '시작일을 골라 주세요.',
    endsOn: '종료일을 골라 주세요.',
    totalUses: '전체 횟수를 입력해 주세요.',
    cancelLimit: '횟수를 입력하거나 제한 없음을 골라 주세요.',
    holdDaysLimit: '홀딩 가능 일수를 입력해 주세요.',
    holdCountLimit: '홀딩 가능 횟수를 입력해 주세요.',
    classTypeIds: '수업 종류를 하나 이상 골라 주세요.',
  })
})

test('이름은 공백뿐이면 안 되고 코드 포인트로 100자까지다', () => {
  expect(problems({ name: ' 　' })).toEqual({ name: '수강권 이름을 입력해 주세요.' })
  expect(problems({ name: '🧘'.repeat(100) })).toEqual({})
  expect(problems({ name: '가'.repeat(101) })).toEqual({ name: '수강권 이름은 100자까지 적을 수 있어요.' })
})

test.each([
  ['totalUses', '전체 횟수는'],
  ['cancelLimit', '취소 가능 횟수는'],
  ['holdDaysLimit', '홀딩 가능 일수는'],
  ['holdCountLimit', '홀딩 가능 횟수는'],
] as const)('%s는 0부터 int32까지의 정수다', (field, topic) => {
  expect(problems({ [field]: '0' })).toEqual({})
  expect(problems({ [field]: MAX })).toEqual({})
  expect(problems({ [field]: '2147483648' })).toEqual({ [field]: `${topic} 2,147,483,647 이하의 숫자로 입력해 주세요.` })
  for (const wrong of ['-1', '1.5', '1e3', '십', '1 0', '０']) {
    expect(problems({ [field]: wrong })).toEqual({ [field]: `${topic} 0 이상의 숫자로 입력해 주세요.` })
  }
})

test('숨긴 칸에 남은 틀린 글자는 막지 않는다', () => {
  expect(problems({ kind: 'unlimited', totalUses: 'x' })).toEqual({})
  expect(problems({ noCancelLimit: true, cancelLimit: 'x' })).toEqual({})
})

test('종료일은 시작일부터 9999-12-31까지이고 지난 날짜도 된다', () => {
  expect(problems({ startsOn: '2020-01-01', endsOn: '2020-01-01' })).toEqual({})
  expect(problems({ endsOn: '9999-12-31' })).toEqual({})
  expect(problems({ endsOn: '2027-01-11' })).toEqual({ endsOn: '종료일은 시작일과 같거나 뒤여야 해요.' })
  expect(problems({ endsOn: '10000-01-01' })).toEqual({ endsOn: '9999-12-31까지의 날짜로 골라 주세요.' })
  const year = '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.'
  expect(problems({ startsOn: '0027-01-12' })).toEqual({ startsOn: year })
  expect(problems({ endsOn: '0027-06-11' })).toEqual({ endsOn: year })
})

test('확인창에 어느 회원의 무엇인지 모두 적는다', () => {
  const member = { name: '황보샘플', phone: '01000000112' }
  const types = [
    { classTypeId: 't1', name: '개인 레슨', createdAt: '' },
    { classTypeId: 't2', name: '그룹 필라테스', createdAt: '' },
    { classTypeId: 't3', name: '요가', createdAt: '' },
  ]
  const lines = (form: PassForm) => passFacts(member, form, types).map(({ name, lines }) => [name, ...lines])
  expect(lines(FILLED)).toEqual([
    ['회원', '황보샘플', '010-0000-0112'],
    ['수강권', '그룹 20회권', '횟수제 · 전체 20회'],
    ['기간', '2027-01-12 ~ 2027-06-11'],
    ['취소 가능', '10회'],
    ['홀딩 가능', '14일 · 2회'],
    ['수업 종류', '그룹 필라테스, 요가'],
  ])
  const month = lines({ ...FILLED, kind: 'unlimited', noCancelLimit: true })
  expect(month[1]).toEqual(['수강권', '그룹 20회권', '기간제'])
  expect(month[3]).toEqual(['취소 가능', '제한 없음'])
})
