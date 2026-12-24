import { expect, test } from 'vitest'
import type { Pass } from '@/lib/pass-status'
import { bookingLine, entryLine, holdLine, leftLabel, passDetailFacts } from './pass-facts'

const pass = (more: Partial<Pass> = {}): Pass => ({
  passId: 'p1',
  name: '그룹 10회권',
  kind: 'count',
  startsOn: '2027-01-04',
  endsOn: '2027-04-03',
  remainingUses: 2,
  totalUses: 10,
  revokedAt: null,
  classTypeIds: ['t2', 't3'],
  cancelLimit: 5,
  cancelsLeft: 4,
  holdCountLimit: 2,
  holdsLeft: 1,
  holdDaysLimit: 14,
  holdDaysLeft: 7,
  holds: [],
  history: [],
  ...more,
})
const type = (classTypeId: string, name: string) => ({ classTypeId, name, createdAt: '2025-02-24T13:05:00+09:00' })
const TYPES = [type('t1', '개인 레슨'), type('t2', '그룹 필라테스'), type('t3', '요가')]
const valueOf = (it: Pass, name: string, types?: typeof TYPES) =>
  passDetailFacts(it, types).find((fact) => fact.name === name)?.lines[0]

test('횟수제의 기본 정보는 서버가 준 수 그대로다', () => {
  expect(passDetailFacts(pass(), TYPES).map(({ name, lines }) => [name, ...lines])).toEqual([
    ['종류', '횟수제'],
    ['기간', '2027-01-04 ~ 2027-04-03'],
    ['남은 횟수', '2회 / 전체 10회'],
    ['남은 취소', '4회 / 한도 5회'],
    ['홀딩 한도', '14일 · 2회'],
    ['수업 종류', '그룹 필라테스, 요가'],
  ])
})

test('null은 0이 아니라 무제한과 제한 없음이고, 0은 0으로 보인다', () => {
  const none = pass({ kind: 'unlimited', remainingUses: null, totalUses: null, cancelLimit: null, cancelsLeft: null })
  expect([valueOf(none, '종류'), valueOf(none, '남은 횟수'), valueOf(none, '남은 취소'), leftLabel(none)]).toEqual([
    '기간제',
    '무제한',
    '제한 없음',
    '무제한',
  ])
  const zero = pass({ remainingUses: 0, cancelLimit: 0, cancelsLeft: 0, holdDaysLimit: 0, holdCountLimit: 0 })
  expect([valueOf(zero, '남은 횟수'), valueOf(zero, '남은 취소'), valueOf(zero, '홀딩 한도'), leftLabel(zero)]).toEqual([
    '0회 / 전체 10회',
    '0회 / 한도 0회',
    '0일 · 0회',
    '0 / 10회',
  ])
})

test('종류의 이름을 읽지 못했거나 하나라도 모르면 몇 개인지만 말한다', () => {
  expect(valueOf(pass(), '수업 종류')).toBe('종류 2개')
  expect(valueOf(pass({ classTypeIds: ['t2', 't9'] }), '수업 종류', TYPES)).toBe('종류 2개')
  expect(valueOf(pass({ classTypeIds: [] }), '수업 종류', TYPES)).toBe('종류 0개')
})

test('회수됐으면 회수한 때를 한국 시각으로 더한다', () => {
  expect(valueOf(pass({ revokedAt: '2026-11-12T15:20:00Z' }), '회수한 때')).toBe('2026-11-13 00:20')
  expect(valueOf(pass(), '회수한 때')).toBeUndefined()
})

const hold = (status: Pass['holds'][number]['status'], effectiveEnd = '2027-01-18') =>
  holdLine({ holdId: 'h1', startsOn: '2027-01-12', requestedEnd: '2027-01-18', effectiveEnd, status })

test('홀딩의 상태는 서버가 준 다섯 가지이고, 일찍 끝난 것만 실제로 끝난 날을 더한다', () => {
  expect([hold('scheduled'), hold('ongoing'), hold('ended'), hold('cancelled')].map(({ status, note }) => [status, note])).toEqual([
    ['예정', undefined],
    ['진행 중', undefined],
    ['끝남', undefined],
    ['취소됨', undefined],
  ])
  expect(hold('ended_early', '2027-01-14')).toEqual({
    period: '2027-01-12 ~ 2027-01-18',
    status: '조기 종료',
    note: '2027-01-14에 끝났어요',
  })
})

test('이력은 수업이 없어도 종류와 증감을 보인다', () => {
  const lesson = { title: '매트 베이직', startsAt: '2027-01-11T01:00:00Z', endsAt: '2027-01-11T01:50:00Z' }
  const at = '2027-01-05T00:45:00Z'
  expect(entryLine({ kind: 'debit', delta: -1, lesson, createdAt: at })).toEqual({
    kind: '차감',
    lesson: { title: '매트 베이직', when: '2027-01-11(월) 10:00' },
    at: '2027-01-05 09:45',
    delta: '-1회',
  })
  expect(entryLine({ kind: 'refund', delta: 1, lesson: null, createdAt: at })).toMatchObject({ kind: '복구', lesson: null, delta: '+1회' })
  expect(entryLine({ kind: 'adjust', delta: -3, lesson: null, createdAt: at })).toMatchObject({ kind: '센터 조정', delta: '-3회' })
})

test('예약은 출석을 체크했을 때만 상태 대신 출석을 보인다', () => {
  const booking = { title: '요가', startsAt: '2027-01-12T10:00:00Z', endsAt: '2027-01-12T10:50:00Z' }
  const statusOf = (status: 'confirmed' | 'waiting' | 'cancelled' | 'expired', attendance: 'present' | 'absent' | null = null) =>
    bookingLine({ ...booking, status, attendance }).status
  expect(bookingLine({ ...booking, status: 'confirmed', attendance: null }).when).toBe('2027-01-12(화) 19:00~19:50')
  expect([statusOf('confirmed'), statusOf('confirmed', 'present'), statusOf('confirmed', 'absent')]).toEqual(['예약', '출석', '결석'])
  expect([statusOf('waiting'), statusOf('cancelled'), statusOf('expired')]).toEqual(['대기', '취소됨', '대기 종료'])
})
