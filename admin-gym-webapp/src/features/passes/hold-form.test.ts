import { afterEach, expect, test, vi } from 'vitest'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { createHold, EMPTY, holdDays, holdEffects, holdFacts, holdSchema, holdSum, lostPeriodLine, whyNoHold, type HoldForm } from './hold-form'
import type { PassTarget } from './pass-facts'

const sent = vi.hoisted(() => vi.fn())
vi.mock('../../../../contracts/generated/admin/sdk.gen.js', () => ({ adminCreateHold: sent }))
afterEach(() => {
  sent.mockReset()
  vi.useRealTimers()
})

type Pass = PassTarget['pass']
type Hold = Pass['holds'][number]

/** 오늘은 2027-01-12이고 수강권은 2027-04-03에 끝난다. 14일, 2회 남았다. */
const target = (pass: Partial<Pass> = {}, member: Partial<CenterMember> = {}) =>
  ({
    member: { name: '알렉산드라', phone: '01000000106', status: 'active', today: '2027-01-12', bookings: [], ...member },
    pass: {
      ...{ passId: 'p1', name: '그룹 10회권', kind: 'count', startsOn: '2027-01-04', endsOn: '2027-04-03', revokedAt: null },
      ...{ holdDaysLeft: 14, holdsLeft: 2, holds: [] },
      ...pass,
    },
  }) as unknown as PassTarget
const period = (startsOn: string, requestedEnd = startsOn): HoldForm => ({ startsOn, requestedEnd })
const hold = (status: Hold['status'], effectiveEnd: string): Hold => ({
  ...{ holdId: 'h1', startsOn: '2027-01-05', requestedEnd: '2027-01-20' },
  effectiveEnd,
  status,
})
/** 칸마다의 오류 */
const problems = (form: HoldForm, on = target()) =>
  Object.fromEntries((holdSchema(on).safeParse(form).error?.issues ?? []).map(({ path, message }) => [path[0], message]))

test.each([
  ['하루', '2027-02-01', '2027-02-01', 1],
  ['이틀', '2027-02-01', '2027-02-02', 2],
  ['한 주', '2027-02-01', '2027-02-07', 7],
  ['달을 넘김', '2027-01-30', '2027-02-02', 4],
  ['해를 넘김', '2027-12-30', '2028-01-02', 4],
  ['윤년의 2월', '2028-02-28', '2028-03-01', 3],
  ['평년의 2월', '2027-02-28', '2027-03-01', 2],
  ['윤일 하루', '2028-02-29', '2028-02-29', 1],
  ['한 해', '2027-01-01', '2027-12-31', 365],
  ['마지막 날짜', '9999-12-30', '9999-12-31', 2],
  ['거꾸로', '2027-02-02', '2027-02-01', 0],
  ['시작을 고르지 않음', '', '2027-02-01', 0],
  ['종료를 고르지 않음', '2027-02-01', '', 0],
])('날수는 양끝을 모두 센다: %s', (_, from, to, days) => {
  expect(holdDays(period(from, to))).toBe(days)
})

const YEAR = '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.'
test('고르지 않은 칸은 저마다 말한다', () => {
  expect(problems(EMPTY)).toEqual({ startsOn: '시작일을 골라 주세요.', requestedEnd: '종료일을 골라 주세요.' })
  expect(problems(period('2027-02-01', ''))).toEqual({ requestedEnd: '종료일을 골라 주세요.' })
  expect(problems(period('', '2027-02-01'))).toEqual({ startsOn: '시작일을 골라 주세요.' })
})

test.each([
  ['오늘 하루', {}, period('2027-01-12'), {}],
  ['어제', {}, period('2027-01-11', '2027-01-12'), { startsOn: '2027-01-12부터 고를 수 있어요.' }],
  ['시작 전인 수강권의 첫날', { startsOn: '2027-02-01' }, period('2027-02-01'), {}],
  ['시작 전인 수강권의 전날', { startsOn: '2027-02-01' }, period('2027-01-31', '2027-02-01'), { startsOn: '2027-02-01부터 고를 수 있어요.' }],
  ['수강권의 마지막 날 하루', {}, period('2027-04-03'), {}],
  ['마지막 날까지', {}, period('2027-04-01', '2027-04-03'), {}],
  ['마지막 날의 다음 날까지', {}, period('2027-04-01', '2027-04-04'), { requestedEnd: '수강권 종료일 2027-04-03까지 고를 수 있어요.' }],
  [
    '마지막 날 뒤',
    {},
    period('2027-04-04'),
    { startsOn: '수강권 종료일 2027-04-03까지 고를 수 있어요.', requestedEnd: '수강권 종료일 2027-04-03까지 고를 수 있어요.' },
  ],
  ['거꾸로', {}, period('2027-02-02', '2027-02-01'), { requestedEnd: '종료일은 시작일과 같거나 뒤여야 해요.' }],
  ['남은 일수를 다 씀', {}, period('2027-02-01', '2027-02-14'), {}],
  ['남은 일수보다 하루 많음', {}, period('2027-02-01', '2027-02-15'), { requestedEnd: '홀딩은 14일 남았어요. 기간을 줄여 주세요.' }],
  ['늘어난 종료일이 마지막 날짜', { endsOn: '9999-12-28' }, period('2027-02-01', '2027-02-03'), {}],
  [
    '늘어난 종료일이 마지막 날짜를 넘음',
    { endsOn: '9999-12-28' },
    period('2027-02-01', '2027-02-04'),
    { requestedEnd: '수강권 종료일이 9999-12-31을 넘어 신청할 수 없어요.' },
  ],
  ['연도를 두 자리로 친 두 날짜', {}, period('0027-02-01', '0027-02-07'), { startsOn: YEAR, requestedEnd: YEAR }],
  ['연도를 두 자리로 친 시작일', {}, period('0027-02-01', '2027-02-07'), { startsOn: YEAR }],
  ['연도를 두 자리로 친 종료일', {}, period('2027-02-01', '0027-02-07'), { requestedEnd: YEAR }],
  ['연도가 긴 날짜', {}, period('+12027-02-01', '2027-02-04'), { startsOn: expect.any(String) }],
] as [string, Partial<Pass>, HoldForm, Record<string, string>][])('화면의 검사: %s', (_, pass, form, expected) => {
  expect(problems(form, target(pass))).toEqual(expected)
})

test('오늘은 PC의 시계가 아니라 서버가 준 날짜다', () => {
  vi.useFakeTimers({ now: new Date('2031-06-01T00:00:00Z') })
  expect(problems(period('2027-01-12'))).toEqual({})
  expect(problems(period('2027-01-12'), target({}, { today: '2027-01-13' }))).toEqual({ startsOn: '2027-01-13부터 고를 수 있어요.' })
  expect(whyNoHold(target())).toBeUndefined()
  expect(whyNoHold(target({}, { today: '2027-04-04' }))).toBe('기간이 끝난 수강권은 홀딩할 수 없어요.')
})

const LIVE = '예정이거나 진행 중인 홀딩이 있어 새로 신청할 수 없어요.'
const NONE_LEFT = '남은 홀딩이 없어요.'
test.each([
  ['없음', {}, undefined],
  ['시작 전인 수강권', { startsOn: '2027-02-01' }, undefined],
  ['오늘이 마지막 날', { endsOn: '2027-01-12' }, undefined],
  ['어제 끝남', { endsOn: '2027-01-11' }, '기간이 끝난 수강권은 홀딩할 수 없어요.'],
  ['회수됨', { revokedAt: '2027-01-10T00:00:00Z', endsOn: '2027-01-11' }, '회수된 수강권은 홀딩할 수 없어요.'],
  ['예정', { holds: [hold('scheduled', '2027-02-01')] }, LIVE],
  ['진행 중', { holds: [hold('ongoing', '2027-01-20')], holdsLeft: 0 }, LIVE],
  ['오늘 끝냄', { holds: [hold('ended_early', '2027-01-12')] }, '오늘 끝낸 홀딩이 있어 내일부터 신청할 수 있어요.'],
  ['어제 끝냄', { holds: [hold('ended_early', '2027-01-11')] }, undefined],
  ['끝남', { holds: [hold('ended', '2027-01-11')] }, undefined],
  ['취소됨', { holds: [hold('cancelled', '2027-01-20')] }, undefined],
  ['횟수를 다 씀', { holdsLeft: 0 }, NONE_LEFT],
  ['일수를 다 씀', { holdDaysLeft: 0 }, NONE_LEFT],
] as [string, Partial<Pass>, string | undefined][])('신청을 막는 까닭: %s', (_, pass, why) => {
  expect(whyNoHold(target(pass))).toBe(why)
})

test.each([
  ['고르기 전', EMPTY, '신청한 일수만큼 수강권 종료일이 늘어나요.'],
  ['하나만 고름', period('2027-02-01', ''), '신청한 일수만큼 수강권 종료일이 늘어나요.'],
  ['하루', period('2027-02-01'), '1일을 써요. 수강권 종료일이 2027-04-04까지 늘어나요.'],
  ['한 주', period('2027-02-01', '2027-02-07'), '7일을 써요. 수강권 종료일이 2027-04-10까지 늘어나요.'],
])('칸 아래의 한 줄: %s', (_, form, line) => {
  expect(holdSum(target().pass, form)).toBe(line)
})

test('늘어날 종료일이 마지막 날짜를 넘으면 없는 날짜를 적지 않는다', () => {
  const { pass } = target({ endsOn: '9999-12-28' })
  expect(holdSum(pass, period('2027-02-01', '2027-02-03'))).toBe('3일을 써요. 수강권 종료일이 9999-12-31까지 늘어나요.')
  expect(holdSum(pass, period('2027-02-01', '2027-02-04'))).toBe('수강권 종료일이 9999-12-31을 넘어 신청할 수 없어요.')
})

test('확인창에 누구의 어느 수강권이 어떻게 바뀌는지 보인다', () => {
  expect(holdFacts({ ...target(), form: period('2027-02-01', '2027-02-07') })).toEqual([
    { name: '회원', lines: ['알렉산드라', '010-0000-0106'] },
    { name: '수강권', lines: ['그룹 10회권'] },
    { name: '홀딩 기간', lines: ['2027-02-01 ~ 2027-02-07 (7일)'] },
    { name: '수강권 종료일', lines: ['2027-04-03 → 2027-04-10'] },
    { name: '신청 뒤 남은 홀딩', lines: ['7일 · 1회'] },
  ])
})

test('결과를 모를 때 보낸 기간을 창에 보인 그대로 남긴다', () => {
  expect(lostPeriodLine(period('2027-02-01', '2027-02-07'))).toBe('신청한 기간은 2027-02-01 ~ 2027-02-07 (7일)이에요.')
  expect(lostPeriodLine(period('2027-02-01'))).toBe('신청한 기간은 2027-02-01 ~ 2027-02-01 (1일)이에요.')
})

test.each([
  ['내일 시작', '2027-01-13', false, '관리자 웹에서는 취소할 수 없어요. 시작하기 전에는 회원이 앱에서 취소할 수 있어요.'],
  ['오늘 시작', '2027-01-12', false, '관리자 웹에서는 취소할 수 없어요. 오늘 시작하면 회원도 취소할 수 없고 앱에서 일찍 끝낼 수만 있어요.'],
  ['정지 센터', '2027-01-13', true, '관리자 웹에서는 취소할 수 없어요. 센터 정지 중에는 회원도 앱에서 취소하거나 끝낼 수 없어요.'],
])('되돌릴 수 있는지: %s', (_, startsOn, suspended, line) => {
  expect(holdEffects({ ...target(), form: period(startsOn) }, suspended)).toEqual([
    '바로 확정돼요. 홀딩하는 동안 이 수강권으로 예약할 수 없어요.',
    line,
    '회원에게 수강권 변경 알림이 가요.',
  ])
})

test('보내는 것은 기간과 요청 번호뿐이고, 결과를 물을 때의 입력도 같은 기간이다', () => {
  const command = createHold('c1', { ...target(), form: period('2027-02-01', '2027-02-07') })
  expect(command).toMatchObject({
    operation: 'admin_create_hold',
    confirm: 'x8',
    rereads: ['member'],
    label: { name: '알렉산드라 그룹 10회권', done: '홀딩을 신청했어요' },
  })
  expect(command.input).toStrictEqual({ passId: 'p1', startsOn: '2027-02-01', requestedEnd: '2027-02-07' })
  void command.send({} as Parameters<typeof command.send>[0], 'r1')
  expect(sent.mock.calls[0]![0]).toStrictEqual({
    path: { centerId: 'c1', passId: 'p1' },
    body: { startsOn: '2027-02-01', requestedEnd: '2027-02-07', requestId: 'r1' },
  })
})
