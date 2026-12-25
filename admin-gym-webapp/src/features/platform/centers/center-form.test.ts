import { afterEach, describe, expect, test, vi } from 'vitest'
import type { PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'
import { commandKey } from '@/command/command-target'
import {
  BASICS,
  basicSchema,
  basicsOf,
  changedBasics,
  editBasics,
  editFacts,
  EMPTY_CENTER,
  followBasics,
  hasSameName,
  newCenter,
  newCenterFacts,
  newCenterSchema,
  type BasicForm,
  type NewCenterForm,
} from './center-form'

const sent = vi.hoisted(() => ({ create: vi.fn(), edit: vi.fn() }))
vi.mock('../../../../../contracts/generated/admin/sdk.gen.js', async (original) => ({
  ...(await original<object>()),
  createCenter: sent.create,
  editCenter: sent.edit,
}))
afterEach(() => vi.clearAllMocks())

const FORM: NewCenterForm = {
  name: ' 가상 늘봄 필라테스 ',
  address: '가상시 서구 예시로 12, 2층',
  phone: '010-0000-0012',
  openingHours: '평일 06:30~22:30\n토요일 09:00~15:00\n',
  description: '가상 센터예요.',
  openBeforeMin: '10080',
  bookBeforeMin: ' 030',
  cancelBeforeMin: '180',
  remindBeforeMin: '60',
  waitCapacity: '0',
}
const NOW: PlatformCenter = {
  ...basicsOf(FORM),
  centerId: 'c1',
  centerStatus: 'active',
  headIssued: true,
  statusVersion: 3,
}

/** 칸마다의 말. 고칠 곳이 없으면 비어 있다. */
function problems(form: Partial<NewCenterForm>, schema: typeof newCenterSchema | typeof basicSchema = newCenterSchema) {
  const { error } = schema.safeParse({ ...FORM, ...form })
  return Object.fromEntries(error?.issues.map(({ path, message }) => [path.join('.'), message]) ?? [])
}

describe('검사', () => {
  test.each([
    ['name', 100, '센터 이름은'],
    ['address', 200, '주소는'],
    ['phone', 50, '전화번호는'],
    ['openingHours', 500, '운영 시간은'],
    ['description', 2_000, '소개는'],
  ] as const)('%s은 코드 포인트로 %i자까지다', (name, max, topic) => {
    for (const schema of [newCenterSchema, basicSchema]) {
      for (const letter of ['가', '😀']) {
        expect(problems({ [name]: letter.repeat(max) }, schema)).toEqual({})
        expect(problems({ [name]: letter.repeat(max + 1) }, schema)).toEqual({
          [name]: `${topic} ${max.toLocaleString('ko-KR')}자까지 적을 수 있어요.`,
        })
      }
      // 앞뒤 공백도 그대로 보내므로 함께 센다.
      expect(problems({ [name]: `${'가'.repeat(max)} ` }, schema)).toHaveProperty(name)
    }
  })

  test('다섯 칸은 비었거나 공백뿐이면 그 칸만 막는다', () => {
    for (const { name, empty } of BASICS)
      for (const blank of ['', ' \n　'])
        for (const schema of [newCenterSchema, basicSchema]) expect(problems({ [name]: blank }, schema)).toEqual({ [name]: empty })
  })

  test('빈 폼은 열 칸을 모두 알린다', () => {
    expect(Object.keys(problems(EMPTY_CENTER))).toEqual(Object.keys(EMPTY_CENTER))
  })

  test('생성의 네 시간 값은 예외 없이 1년까지다', () => {
    const year = { openBeforeMin: '525600', cancelBeforeMin: '525600', remindBeforeMin: '525600' }
    expect(problems(year)).toEqual({})
    for (const name of ['openBeforeMin', 'cancelBeforeMin', 'remindBeforeMin'] as const)
      expect(problems({ [name]: '525601' })).toEqual({ [name]: '최대 1년까지 정할 수 있어요.' })
    expect(problems({ bookBeforeMin: '525601' })).toHaveProperty('bookBeforeMin', '최대 1년까지 정할 수 있어요.')
    expect(problems({ remindBeforeMin: '0' })).toHaveProperty('remindBeforeMin')
    expect(problems({ openBeforeMin: '30' })).toEqual({
      openBeforeMin: '예약 오픈은 예약 마감보다 커야 해요.',
      bookBeforeMin: '예약 마감은 예약 오픈보다 작아야 해요.',
    })
  })
})

describe('생성', () => {
  const body = {
    ...basicsOf(FORM),
    openBeforeMin: 10_080,
    bookBeforeMin: 30,
    cancelBeforeMin: 180,
    remindBeforeMin: 60,
    waitCapacity: 0,
  }

  test('열 값을 앞뒤 공백까지 그대로 보내고, 결과도 같은 값으로 묻는다', () => {
    const command = newCenter(FORM)
    expect(command).toMatchObject({ operation: 'create_center', centerId: null, confirm: 'x8' })
    expect(command.input).toEqual(body)
    void command.send({} as never, 'r1')
    expect(sent.create).toHaveBeenCalledExactlyOnceWith({ body: { ...body, requestId: 'r1' } })
  })

  test('앞뒤 공백만 다른 이름은 같은 생성으로 막고, 다른 이름은 막지 않는다', () => {
    const key = commandKey(newCenter(FORM))
    expect(commandKey(newCenter({ ...FORM, name: '가상 늘봄 필라테스', address: '다른 주소' }))).toBe(key)
    expect(commandKey(newCenter({ ...FORM, name: '가상 늘봄 필라테스 2' }))).not.toBe(key)
  })

  test('확인창에 열 값을 보인다', () => {
    const facts = newCenterFacts(FORM)
    expect(facts).toHaveLength(10)
    expect(facts[3]).toEqual({ name: '운영 시간', lines: [FORM.openingHours] })
    expect(facts.slice(5).map(({ lines }) => lines)).toEqual([
      ['10,080분, 수업 시작 7일 전'],
      ['30분, 수업 시작 30분 전'],
      ['180분, 수업 시작 3시간 전'],
      ['60분, 수업 시작 1시간 전'],
      ['0명, 대기를 받지 않음'],
    ])
  })
})

describe('수정', () => {
  test('고친 칸은 새 값, 고치지 않은 칸은 현재값 그대로 다섯 값을 보낸다', () => {
    // 서버의 줄바꿈이 \r\n이면 칸에서는 \n이 된다.
    const now = { ...NOW, openingHours: '평일\r\n주말', description: '' }
    const form: BasicForm = { ...basicsOf(now), openingHours: '평일\n주말', phone: ' 010-0000-0099 ' }
    const command = editBasics('c1', form, now)
    const body = { ...basicsOf(now), phone: ' 010-0000-0099 ' }
    expect(command).toMatchObject({ operation: 'edit_center', centerId: 'c1', confirm: 'x8' })
    expect(command.input).toEqual(body)
    void command.send({} as never, 'r2')
    expect(sent.edit).toHaveBeenCalledExactlyOnceWith({ path: { centerId: 'c1' }, body: { ...body, requestId: 'r2' } })
  })

  test('바꾼 칸은 글자로 가르고, 줄바꿈의 꼴만 다르면 바꾼 것이 아니다', () => {
    const labels = (form: Partial<BasicForm>, now = NOW) => changedBasics({ ...basicsOf(now), ...form }, now).map(({ label }) => label)
    expect(labels({})).toEqual([])
    expect(labels({ name: '가상 늘봄 필라테스' })).toEqual(['센터 이름'])
    expect(labels({ openingHours: 'a\nb' }, { ...NOW, openingHours: 'a\r\nb' })).toEqual([])
    expect(labels({ openingHours: 'a\n\nb' }, { ...NOW, openingHours: 'a\r\nb' })).toEqual(['운영 시간'])
  })

  test('현재값이 바뀌면 고치지 않은 칸만 따라간다', () => {
    const before = basicsOf(NOW)
    const after = { ...before, phone: '010-0000-0001', address: '새 주소' }
    expect(followBasics({ ...before, phone: '010-0000-0002' }, before, after)).toEqual({ ...after, phone: '010-0000-0002' })
  })

  test('확인창에 바뀌는 칸의 지금 값과 저장할 값을 보인다', () => {
    const now = { ...NOW, phone: '' }
    expect(editFacts({ ...basicsOf(now), phone: '010-0000-0002' }, now)).toEqual([
      { name: '전화번호', lines: ['지금:', '비어 있어요', '저장하면:', '010-0000-0002'] },
    ])
  })
})

test('같은 이름은 앞뒤 공백을 빼고 견주고, 자기 센터와 읽지 못한 목록에는 알리지 않는다', () => {
  const centers = [
    { centerId: 'c1', name: '가상 요가' },
    { centerId: 'c2', name: ' 가상 필라 ' },
  ] as Parameters<typeof hasSameName>[1]
  expect(hasSameName(' 가상 요가', centers)).toBe(true)
  expect(hasSameName('가상 필라', centers)).toBe(true)
  expect(hasSameName('가상  요가', centers)).toBe(false)
  expect(hasSameName('가상 요가', centers, 'c1')).toBe(false)
  expect(hasSameName('가상 필라', centers, 'c1')).toBe(true)
  expect(hasSameName(' ', [{ centerId: 'c3', name: ' ' }] as typeof centers)).toBe(false)
  expect(hasSameName('가상 요가', undefined)).toBe(false)
})
