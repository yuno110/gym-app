import { expect, test } from 'vitest'
import { backToClassNew, createType, hasSameName, typeSchema } from './class-type-form'

const problems = (name: string) => typeSchema.safeParse({ name }).error?.issues.map(({ message }) => message) ?? []

test('보내는 이름은 앞뒤 공백만 빼고 가운데는 그대로다. 다른 키는 없다', () => {
  const command = createType('c1', '  그룹  수업 ')
  expect(command).toMatchObject({ operation: 'create_class_type', centerId: 'c1', confirm: 'x8', rereads: ['classTypes'] })
  expect(command.input).toEqual({ name: '그룹  수업' })
  expect(command.label).toEqual({ name: '그룹  수업', done: '수업 종류를 만들었어요' })
})

test.each(['', '   ', '\t\n', '\u3000'])('비었거나 공백뿐인 이름(%j)은 막는다', (name) => {
  expect(problems(name)).toEqual(['종류 이름을 입력해 주세요.'])
})

test('50자까지 받는다. 앞뒤 공백은 세지 않고 가운데 공백과 이모지는 한 글자로 센다', () => {
  const fifty = `가 ${'😀'.repeat(48)}`
  expect([...fifty]).toHaveLength(50)
  expect(problems(fifty)).toEqual([])
  expect(problems(`   ${fifty}   `)).toEqual([])
  expect(problems(`${fifty}나`)).toEqual(['종류 이름은 50자까지 적을 수 있어요.'])
  expect(problems(`가  ${'😀'.repeat(48)}`)).toEqual(['종류 이름은 50자까지 적을 수 있어요.'])
})

test('같은 이름은 두 쪽 모두 앞뒤 공백을 빼고 견준다. 가운데 공백이 다르면 다른 이름이다', () => {
  const types = [' 요가', '그룹  수업'].map((name, index) => ({
    classTypeId: `t${index}`,
    name,
    createdAt: '2027-01-10T10:00:00Z',
  }))
  expect(hasSameName(types, '요가 ')).toBe(true)
  expect(hasSameName(types, ' 그룹  수업 ')).toBe(true)
  expect(hasSameName(types, '그룹 수업')).toBe(false)
  expect(hasSameName(types, '')).toBe(false)
})

const back = (search: string) => backToClassNew('c1', new URLSearchParams(search))

test('수업 개설에서 왔으면 개설 화면의 조건을 그대로 돌려주고 만든 종류를 더한다', () => {
  const to = back('from=class-new&date=2027-01-10&copy=k1&template=g1')!
  expect(to()).toEqual({ pathname: '/centers/c1/classes/new', search: 'date=2027-01-10&copy=k1&template=g1' })
  expect(to('t1').search).toBe('date=2027-01-10&copy=k1&template=g1&type=t1')
  // 앞서 고른 종류가 주소에 있어도 만든 것으로 바꾼다.
  expect(back('from=class-new&type=old&name=요가')!('t1').search).toBe('type=t1')
})

test.each([
  '',
  'date=2027-01-10',
  'from=',
  'from=https://example.com',
  'from=//example.com',
  'from=/centers/c2/classes/new',
  'from=javascript:alert(1)',
  'returnTo=https://example.com',
])('정해진 표시가 아니면(%j) 돌아갈 곳이 없다', (search) => {
  expect(back(search)).toBeNull()
})

test('조건에 다른 주소를 넣어도 갈 곳은 이 센터의 수업 개설이다', () => {
  const to = back('from=class-new&returnTo=https://example.com&date=//example.com/%23?a=1%26type=evil')!('t1')
  expect(to.pathname).toBe('/centers/c1/classes/new')
  expect(Object.fromEntries(new URLSearchParams(to.search))).toEqual({ date: '//example.com/#?a=1&type=evil', type: 't1' })
})
