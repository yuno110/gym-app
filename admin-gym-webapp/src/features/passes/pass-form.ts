import { z } from 'zod'
import { issuePass } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { CenterMember, ClassTypes, PassResult } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { addProblem, dateProblem, numberProblem, textProblem, toInteger } from '@/forms/rules'
import { periodLabel } from '@/lib/datetime'
import { phoneLabel } from '@/lib/phone'
import { trimEnds } from '@/lib/text'
import type { Fact } from '@/ui/FactGrid'

/** 빈 입력. 고칠 곳의 요약도 이 차례다. kind는 고르기 전에 빈 글자다. */
export const EMPTY = {
  name: '',
  kind: '',
  startsOn: '',
  endsOn: '',
  totalUses: '',
  cancelLimit: '',
  noCancelLimit: false,
  holdDaysLimit: '',
  holdCountLimit: '',
  classTypeIds: [] as string[],
}

export type PassForm = typeof EMPTY

export const NAME = { label: '수강권 이름', max: 100 }

/** 지난 날짜는 막지 않는다. 숨긴 칸(기간제의 전체 횟수, 제한 없음의 취소 가능 횟수)은 남은 글자가 틀려도 보지 않는다. */
export const passSchema = z
  .object({
    name: z.string(),
    kind: z.string(),
    startsOn: z.string(),
    endsOn: z.string(),
    totalUses: z.string(),
    cancelLimit: z.string(),
    noCancelLimit: z.boolean(),
    holdDaysLimit: z.string(),
    holdCountLimit: z.string(),
    classTypeIds: z.array(z.string()),
  })
  .superRefine((form, context) => {
    const add = (field: keyof PassForm, problem: string | undefined) => addProblem(context, field, problem)
    add('name', textProblem(form.name, { ...NAME, empty: '수강권 이름을 입력해 주세요.' }))
    if (!form.kind) add('kind', '횟수제와 기간제 중에 골라 주세요.')
    add('startsOn', dateProblem(form.startsOn, { empty: '시작일을 골라 주세요.' }))
    add(
      'endsOn',
      dateProblem(form.endsOn, { empty: '종료일을 골라 주세요.' }) ??
        (form.endsOn < form.startsOn ? '종료일은 시작일과 같거나 뒤여야 해요.' : undefined),
    )
    if (form.kind !== 'unlimited') {
      add('totalUses', numberProblem(form.totalUses, { label: '전체 횟수', empty: '전체 횟수를 입력해 주세요.' }))
    }
    if (!form.noCancelLimit) {
      const empty = '횟수를 입력하거나 제한 없음을 골라 주세요.'
      add('cancelLimit', numberProblem(form.cancelLimit, { label: '취소 가능 횟수', empty }))
    }
    for (const [field, label] of [
      ['holdDaysLimit', '홀딩 가능 일수'],
      ['holdCountLimit', '홀딩 가능 횟수'],
    ] as const) {
      add(field, numberProblem(form[field], { label, empty: `${label}를 입력해 주세요.` }))
    }
    if (form.classTypeIds.length === 0) add('classTypeIds', '수업 종류를 하나 이상 골라 주세요.')
  }) satisfies z.ZodType<PassForm>

/** 끝났을 때의 결과 알림 */
export const ISSUED = '수강권을 등록했어요. 회원에게 알림이 가요.'

/** 보낼 값. 숨긴 칸에 남은 글자는 넣지 않는다. 서버에 결과를 물을 때 원래 입력과 견주므로 null인 칸도 적는다. */
function passInput(centerMemberId: string, form: PassForm) {
  const common = {
    centerMemberId,
    name: form.name,
    startsOn: form.startsOn,
    endsOn: form.endsOn,
    // null은 제한 없음이다. 0은 한 번도 취소할 수 없는 것이다.
    cancelLimit: form.noCancelLimit ? null : toInteger(form.cancelLimit),
    holdDaysLimit: toInteger(form.holdDaysLimit),
    holdCountLimit: toInteger(form.holdCountLimit),
    classTypeIds: form.classTypeIds,
  }
  return form.kind === 'count'
    ? { ...common, kind: 'count' as const, totalUses: toInteger(form.totalUses) }
    : { ...common, kind: 'unlimited' as const, totalUses: null }
}

/** 수강권 등록. passSchema를 지난 입력만 준다. */
export function issue(centerId: string, centerMemberId: string, form: PassForm): Command<PassResult> {
  const input = passInput(centerMemberId, form)
  return {
    operation: 'issue_pass',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['member'],
    label: { name: trimEnds(form.name), done: ISSUED },
    send: (options, requestId) => issuePass({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}

const uses = (count: string) => `${toInteger(count).toLocaleString('ko-KR')}회`

/** 확인창에 보일 회원과 보낼 내용 */
export function passFacts(member: Pick<CenterMember, 'name' | 'phone'>, form: PassForm, types: ClassTypes): Fact[] {
  const days = toInteger(form.holdDaysLimit).toLocaleString('ko-KR')
  return [
    { name: '회원', lines: [member.name, phoneLabel(member.phone)] },
    { name: '수강권', lines: [form.name, form.kind === 'count' ? `횟수제 · 전체 ${uses(form.totalUses)}` : '기간제'] },
    { name: '기간', lines: [periodLabel(form.startsOn, form.endsOn)] },
    { name: '취소 가능', lines: [form.noCancelLimit ? '제한 없음' : uses(form.cancelLimit)] },
    { name: '홀딩 가능', lines: [`${days}일 · ${uses(form.holdCountLimit)}`] },
    {
      name: '수업 종류',
      lines: [
        types
          .filter(({ classTypeId }) => form.classTypeIds.includes(classTypeId))
          .map(({ name }) => name)
          .join(', '),
      ],
    },
  ]
}
