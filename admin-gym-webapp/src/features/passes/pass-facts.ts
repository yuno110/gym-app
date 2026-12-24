import type { CenterMember, ClassTypes } from '../../../../contracts/generated/admin/types.gen.js'
import { dateOf, dayLabel, periodLabel, timeOf, timeRange } from '@/lib/datetime'
import type { Pass } from '@/lib/pass-status'
import type { Fact } from '@/ui/FactGrid'

type Entry = Pass['history'][number]
type Hold = Pass['holds'][number]
type Booking = CenterMember['bookings'][number]

/**
 * 회수나 홀딩 신청을 누른 때의 회원과 수강권. 창에 보이는 것도 보내는 passId도 이 하나에서 나온다.
 * 뒤의 화면을 다시 읽어도 바뀌지 않는다.
 */
export type PassTarget = { member: CenterMember; pass: Pass }

const number = (value: number) => value.toLocaleString('ko-KR')

/** 그 시각의 한국 날짜와 시각: 2027-01-10 18:00 */
const momentLabel = (instant: string) => `${dateOf(instant)} ${timeOf(instant)}`

/** 상세의 기본 정보. 횟수의 null은 무제한, 취소 가능 횟수의 null은 제한 없음이다. 남은 수는 서버의 값 그대로다. */
export function passDetailFacts(pass: Pass, types: ClassTypes | undefined): Fact[] {
  const { kind, startsOn, endsOn, remainingUses, totalUses, cancelsLeft, cancelLimit, revokedAt } = pass
  const facts: Fact[] = [
    { name: '종류', lines: [kind === 'count' ? '횟수제' : '기간제'] },
    { name: '기간', lines: [periodLabel(startsOn, endsOn)] },
    {
      name: '남은 횟수',
      lines: [
        remainingUses === null || totalUses === null
          ? '무제한'
          : `${number(remainingUses)}회 / 전체 ${number(totalUses)}회`,
      ],
    },
    {
      name: '남은 취소',
      lines: [
        cancelsLeft === null || cancelLimit === null
          ? '제한 없음'
          : `${number(cancelsLeft)}회 / 한도 ${number(cancelLimit)}회`,
      ],
    },
    { name: '홀딩 한도', lines: [`${number(pass.holdDaysLimit)}일 · ${number(pass.holdCountLimit)}회`] },
    { name: '수업 종류', lines: [typeNames(pass.classTypeIds, types)] },
  ]
  if (revokedAt !== null) facts.push({ name: '회수한 때', lines: [momentLabel(revokedAt)] })
  return facts
}

/** 이름을 하나라도 모르면 몇 개인지만 말한다. 아는 이름만 적으면 그것이 전부로 읽힌다. */
function typeNames(ids: string[], types: ClassTypes | undefined): string {
  const names = ids.map((id) => types?.find(({ classTypeId }) => classTypeId === id)?.name)
  return names.length > 0 && names.every((name) => name !== undefined) ? names.join(', ') : `종류 ${ids.length}개`
}

/** 왼쪽 목록의 줄에 보일 남은 횟수 */
export const leftLabel = ({ remainingUses, totalUses }: Pick<Pass, 'remainingUses' | 'totalUses'>) =>
  remainingUses === null || totalUses === null ? '무제한' : `${number(remainingUses)} / ${number(totalUses)}회`

const HOLD_STATUS = { scheduled: '예정', ongoing: '진행 중', ended: '끝남', ended_early: '조기 종료', cancelled: '취소됨' }

/** 홀딩의 한 줄. 기간은 신청한 대로이고, 일찍 끝난 것만 실제로 끝난 날을 더한다. */
export const holdLine = ({ startsOn, requestedEnd, effectiveEnd, status }: Hold) => ({
  period: periodLabel(startsOn, requestedEnd),
  status: HOLD_STATUS[status],
  note: status === 'ended_early' ? `${effectiveEnd}에 끝났어요` : undefined,
})

const ENTRY_KIND = { debit: '차감', refund: '복구', adjust: '센터 조정' }

/** 사용 이력의 한 줄. 센터 조정과 회원에게 보이지 않는 수업의 이력에는 수업이 없다. */
export const entryLine = ({ kind, delta, lesson, createdAt }: Entry) => ({
  kind: ENTRY_KIND[kind],
  lesson: lesson && { title: lesson.title, when: `${dayLabel(dateOf(lesson.startsAt))} ${timeOf(lesson.startsAt)}` },
  at: momentLabel(createdAt),
  delta: `${delta > 0 ? '+' : ''}${number(delta)}회`,
})

const BOOKING_STATUS = { confirmed: '예약', waiting: '대기', cancelled: '취소됨', expired: '대기 종료' }
const ATTENDANCE = { present: '출석', absent: '결석' }

/** 이 수강권의 예약 한 줄. 출석을 체크했으면 예약 대신 그것을 보인다. */
export const bookingLine = ({ title, startsAt, endsAt, status, attendance }: Booking) => ({
  title,
  when: `${dayLabel(dateOf(startsAt))} ${timeRange(startsAt, endsAt)}`,
  status: status === 'confirmed' && attendance ? ATTENDANCE[attendance] : BOOKING_STATUS[status],
})
