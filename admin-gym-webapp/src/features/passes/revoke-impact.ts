import { revokePass } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { PassResult } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { dateOf, periodLabel, timeOf } from '@/lib/datetime'
import { phoneLabel } from '@/lib/phone'
import type { Fact } from '@/ui/FactGrid'
import type { PassTarget } from './pass-facts'

/**
 * 이 수강권의 오늘 이후 예약과 대기. 오늘은 서버가 준 날짜(한국)이고 오늘도 든다.
 * 회수하면 시작 전의 것만 취소되는데 화면은 지금 시각을 모른다. 그래서 취소될 수가 아니라 참고로만 보이고,
 * 오늘 수업은 시작 시각을 함께 보여 관리자가 보게 한다.
 */
export function upcomingBookings({ member: { bookings, today }, pass: { passId } }: PassTarget) {
  const upcoming = bookings.filter(
    (it) =>
      it.passId === passId &&
      (it.status === 'confirmed' || it.status === 'waiting') &&
      dateOf(it.startsAt) >= today,
  )
  const confirmed = upcoming.filter(({ status }) => status === 'confirmed').length
  return {
    confirmed,
    waiting: upcoming.length - confirmed,
    todays: upcoming.filter(({ startsAt }) => dateOf(startsAt) === today),
  }
}

/** 확인창에 보일, 누구의 어느 수강권인지와 참고 건수 */
export function revokeFacts(target: PassTarget): Fact[] {
  const { member, pass } = target
  const { confirmed, waiting, todays } = upcomingBookings(target)
  return [
    { name: '회원', lines: [member.name, phoneLabel(member.phone)] },
    { name: '수강권', lines: [pass.name, periodLabel(pass.startsOn, pass.endsOn)] },
    {
      name: '오늘 이후 예약',
      lines: [
        `예약 ${confirmed}건 · 대기 ${waiting}건`,
        ...todays.map(({ startsAt, title }) => `오늘 ${timeOf(startsAt)} ${title}`),
      ],
    },
  ]
}

/** 회수하면 생기는 일. 서버가 실제로 하는 것과 맞춘다(V39 revoke_pass, V10 close_pass_bookings·close_pass_holds). */
export function revokeEffects(target: PassTarget): string[] {
  const { member, pass } = target
  const { todays } = upcomingBookings(target)
  return [
    pass.kind === 'count'
      ? '시작 전인 예약과 대기가 모두 취소돼요. 취소된 예약의 횟수는 기록에 복구로 남아요.'
      : '시작 전인 예약과 대기가 모두 취소돼요. 기간제 수강권은 횟수가 바뀌지 않아요.',
    ...(todays.length > 0 ? ['오늘 이미 시작한 수업의 예약은 취소되지 않아요.'] : []),
    '예정된 홀딩은 취소되고, 진행 중인 홀딩은 오늘로 끝나요.',
    '회원 앱의 수강권 목록에서 사라져요.',
    member.status === 'active' ? noticeLine(upcomingBookings(target)) : '등록된 회원이 아니어서 알림은 가지 않아요.',
    '되돌릴 수 없어요. 다시 쓰게 하려면 새로 등록해야 해요.',
  ]
}

/**
 * 예약이 취소되면 예약 취소, 대기가 끝나면 대기 종료 알림이 따로 간다. 없는 것의 알림이 간다고 하지 않는다.
 * 이미 시작한 수업의 것은 취소되지 않아 알림도 없다. 오늘 것만 남았으면 시작했는지 몰라 단정하지 않는다.
 */
function noticeLine({ confirmed, waiting, todays }: ReturnType<typeof upcomingBookings>): string {
  const [hasConfirmed, hasWaiting] = [confirmed > 0, waiting > 0]
  const todaysConfirmed = todays.filter(({ status }) => status === 'confirmed').length
  const onlyToday =
    (hasConfirmed && confirmed === todaysConfirmed) || (hasWaiting && waiting === todays.length - todaysConfirmed)
  if (onlyToday) return '회원에게 수강권 변경 알림이 가요. 취소되는 예약이나 대기가 있으면 그 알림도 가요.'
  if (hasConfirmed && hasWaiting) return '회원에게 수강권 변경, 예약 취소, 대기 종료 알림이 가요.'
  if (hasConfirmed) return '회원에게 수강권 변경과 예약 취소 알림이 가요.'
  if (hasWaiting) return '회원에게 수강권 변경과 대기 종료 알림이 가요.'
  return '회원에게 수강권 변경 알림이 가요.'
}

export const REVOKED = '수강권을 회수했어요'
/** 예약과 대기도 취소되므로 수업의 인원과 명단도 바뀐다. */
export const REVOKE_REREADS: Command<PassResult>['rereads'] = ['member', 'classes', 'class', 'classRoster']

/** 수강권 한 장을 회수한다. reason은 앱 관리자만 준다. 직원이 함께 보내면 서버가 받지 않으므로 키도 두지 않는다. */
export function revoke(centerId: string, { member, pass }: PassTarget, reason?: string): Command<PassResult> {
  const { passId } = pass
  const more = reason === undefined ? {} : { reason }
  return {
    operation: 'revoke_pass',
    centerId,
    input: { passId, ...more },
    confirm: 'x8',
    rereads: REVOKE_REREADS,
    label: { name: `${member.name} ${pass.name}`, done: REVOKED },
    send: (options, requestId) => revokePass({ ...options, path: { centerId, passId }, body: { ...more, requestId } }),
  }
}
