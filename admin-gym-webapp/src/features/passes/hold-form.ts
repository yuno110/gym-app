import { z } from 'zod'
import { adminCreateHold } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { HoldResult } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { addProblem, dateProblem, LAST_DATE } from '@/forms/rules'
import { addDays, daysBetween, periodLabel } from '@/lib/datetime'
import { phoneLabel } from '@/lib/phone'
import type { Fact } from '@/ui/FactGrid'
import type { PassTarget } from './pass-facts'

/** 빈 입력. 양끝을 모두 홀딩하는 한국 날짜다. */
export const EMPTY = { startsOn: '', requestedEnd: '' }
export type HoldForm = typeof EMPTY

/** 신청 버튼을 누른 때의 회원과 수강권, 적은 기간. 확인창에 보이는 것도 보내는 것도 이 하나에서 나온다. */
export type HoldRequest = PassTarget & { form: HoldForm }

const OVER = `수강권 종료일이 ${LAST_DATE}을 넘어 신청할 수 없어요.`

/** 홀딩하는 날수. 다 고르지 않았거나 거꾸로면 0이다. */
export function holdDays({ startsOn, requestedEnd }: HoldForm): number {
  const isWhole = [startsOn, requestedEnd].every((date) => dateProblem(date, { empty: '비어 있음' }) === undefined)
  return isWhole && startsOn <= requestedEnd ? daysBetween(startsOn, requestedEnd) : 0
}

/** 홀딩한 날수만큼 늦어진 수강권 종료일. 쓸 수 있는 마지막 날짜를 넘으면 없다. */
const endAfter = (endsOn: string, days: number) =>
  days < daysBetween(endsOn, LAST_DATE) ? addDays(endsOn, days) : undefined

/**
 * 지금 새 홀딩을 신청할 수 없는 까닭. 하나만 말하고, 없으면 undefined다. 오늘은 서버가 준 날짜다.
 * 없다고 해서 신청이 되는 것은 아니다. 그 기간의 예약과 대기는 서버가 본다.
 */
export function whyNoHold({ member: { today }, pass }: PassTarget): string | undefined {
  const { revokedAt, endsOn, holds, holdsLeft, holdDaysLeft } = pass
  if (revokedAt !== null) return '회수된 수강권은 홀딩할 수 없어요.'
  if (endsOn < today) return '기간이 끝난 수강권은 홀딩할 수 없어요.'
  if (holds.some(({ status }) => status === 'scheduled' || status === 'ongoing')) {
    return '예정이거나 진행 중인 홀딩이 있어 새로 신청할 수 없어요.'
  }
  if (holds.some(({ status, effectiveEnd }) => status === 'ended_early' && effectiveEnd >= today)) {
    return '오늘 끝낸 홀딩이 있어 내일부터 신청할 수 있어요.'
  }
  return holdsLeft < 1 || holdDaysLeft < 1 ? '남은 홀딩이 없어요.' : undefined
}

/** 화면이 아는 것만 본다. 지났다고 그 기간에 홀딩할 수 있는 것은 아니다. */
export function holdSchema({ member: { today }, pass: { startsOn: passStart, endsOn, holdDaysLeft } }: PassTarget) {
  const first = passStart > today ? passStart : today
  const past = `수강권 종료일 ${endsOn}까지 고를 수 있어요.`
  return z.object({ startsOn: z.string(), requestedEnd: z.string() }).superRefine((form, context) => {
    const { startsOn, requestedEnd } = form
    const days = holdDays(form)
    addProblem(
      context,
      'startsOn',
      dateProblem(startsOn, { empty: '시작일을 골라 주세요.' }) ??
        (startsOn < first ? `${first}부터 고를 수 있어요.` : startsOn > endsOn ? past : undefined),
    )
    addProblem(
      context,
      'requestedEnd',
      dateProblem(requestedEnd, { empty: '종료일을 골라 주세요.' }) ??
        (requestedEnd < startsOn
          ? '종료일은 시작일과 같거나 뒤여야 해요.'
          : requestedEnd > endsOn
            ? past
            : days > holdDaysLeft
              ? `홀딩은 ${holdDaysLeft}일 남았어요. 기간을 줄여 주세요.`
              : days > 0 && !endAfter(endsOn, days)
                ? OVER
                : undefined),
    )
  }) satisfies z.ZodType<HoldForm>
}

/** 칸 아래에 보일, 고른 기간이 쓰는 날수와 늘어날 종료일 */
export function holdSum({ endsOn }: PassTarget['pass'], form: HoldForm): string {
  const days = holdDays(form)
  if (days === 0) return '신청한 일수만큼 수강권 종료일이 늘어나요.'
  const end = endAfter(endsOn, days)
  return end ? `${days}일을 써요. 수강권 종료일이 ${end}까지 늘어나요.` : OVER
}

/** 홀딩하는 기간과 날수 */
export const holdPeriod = (form: HoldForm) => `${periodLabel(form.startsOn, form.requestedEnd)} (${holdDays(form)}일)`

/** 확인창에 보일, 누구의 어느 수강권을 언제 홀딩하는지. holdSchema를 지난 기간만 준다. */
export function holdFacts({ member, pass, form }: HoldRequest): Fact[] {
  const days = holdDays(form)
  return [
    { name: '회원', lines: [member.name, phoneLabel(member.phone)] },
    { name: '수강권', lines: [pass.name] },
    { name: '홀딩 기간', lines: [holdPeriod(form)] },
    { name: '수강권 종료일', lines: [`${pass.endsOn} → ${endAfter(pass.endsOn, days)}`] },
    { name: '신청 뒤 남은 홀딩', lines: [`${pass.holdDaysLeft - days}일 · ${pass.holdsLeft - 1}회`] },
  ]
}

/**
 * 신청하면 생기는 일. 서버가 실제로 하는 것과 맞춘다(V32 admin_create_hold, V10 change_own_hold).
 * 회원은 시작 전의 홀딩만 취소하고, 시작한 것은 일찍 끝낼 수만 있다. 정지 센터에서는 둘 다 못 한다.
 */
export function holdEffects({ member: { today }, form: { startsOn } }: HoldRequest, suspended: boolean): string[] {
  return [
    '바로 확정돼요. 홀딩하는 동안 이 수강권으로 예약할 수 없어요.',
    suspended
      ? '관리자 웹에서는 취소할 수 없어요. 센터 정지 중에는 회원도 앱에서 취소하거나 끝낼 수 없어요.'
      : startsOn > today
        ? '관리자 웹에서는 취소할 수 없어요. 시작하기 전에는 회원이 앱에서 취소할 수 있어요.'
        : '관리자 웹에서는 취소할 수 없어요. 오늘 시작하면 회원도 취소할 수 없고 앱에서 일찍 끝낼 수만 있어요.',
    '회원에게 수강권 변경 알림이 가요.',
  ]
}

/** 같은 기간의 홀딩이 보여도 회원이나 다른 직원이 신청한 것일 수 있다. 이력을 볼 수 있으면 거기서 가른다. */
export const howToCheckHold = (seesHistory: boolean) =>
  `같은 기간의 홀딩이 보여도 이 신청의 결과가 아닐 수 있어요. ${
    seesHistory ? '처리 이력에서 누가 신청했는지 확인해 주세요.' : '최고 관리자에게 처리 이력 확인을 요청해 주세요.'
  }`

/** 창을 닫은 뒤에도 처리 이력과 견줄 수 있게 보낸 기간을 남긴다. */
export const lostPeriodLine = (form: HoldForm) => `신청한 기간은 ${holdPeriod(form)}이에요.`

export const HELD = '홀딩을 신청했어요'
/** 예약은 바뀌지 않으므로 회원만 다시 읽는다. */
export const HOLD_REREADS: Command<HoldResult>['rereads'] = ['member']

/** 회원 대신 홀딩을 신청한다. 앱 관리자도 사유를 보내지 않는다. 보내면 서버가 받지 않는다. */
export function createHold(centerId: string, { member, pass, form }: HoldRequest): Command<HoldResult> {
  const { passId } = pass
  const period = { startsOn: form.startsOn, requestedEnd: form.requestedEnd }
  return {
    operation: 'admin_create_hold',
    centerId,
    input: { passId, ...period },
    confirm: 'x8',
    rereads: HOLD_REREADS,
    label: { name: `${member.name} ${pass.name}`, done: HELD },
    send: (options, requestId) =>
      adminCreateHold({ ...options, path: { centerId, passId }, body: { ...period, requestId } }),
  }
}
