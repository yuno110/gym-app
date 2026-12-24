import { z } from 'zod'
import { createClassType } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { ClassTypeResult, ClassTypes } from '../../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { addProblem, textProblem } from '@/forms/rules'
import { trimEnds } from '@/lib/text'

// 서버는 이름을 다듬지 않는다. 비교하고, 확인창에 보이고, 세고, 보내는 것은 모두 앞뒤 공백을 뺀 이름이다.

export const NAME = { label: '종류 이름', max: 50, trims: true }
export const MADE = '수업 종류를 만들었어요'

export const typeSchema = z.object({ name: z.string() }).superRefine((form, context) => {
  addProblem(context, 'name', textProblem(form.name, { ...NAME, empty: '종류 이름을 입력해 주세요.' }))
})
export type TypeForm = z.infer<typeof typeSchema>

/** 같은 이름의 종류가 있는지. 있어도 막지 않고 알리기만 한다. */
export const hasSameName = (types: ClassTypes, name: string) =>
  types.some((type) => trimEnds(type.name) === trimEnds(name))

export function createType(centerId: string, name: string): Command<ClassTypeResult> {
  const input = { name: trimEnds(name) }
  return {
    operation: 'create_class_type',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['classTypes'],
    label: { name: input.name, done: MADE },
    send: (options, requestId) => createClassType({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}

/** 개설 화면이 처음 열릴 때 주소에 두었던 것. 돌아갈 때 그대로 돌려준다. */
const KEPT = ['date', 'copy', 'template'] as const

/** 어느 개설 화면에서 왔는지. 맡아 둔 입력을 찾는 데 쓴다. */
export const classNewOpened = (params: URLSearchParams) =>
  Object.fromEntries(KEPT.map((key) => [key, params.get(key) || null])) as Record<(typeof KEPT)[number], string | null>

/**
 * 수업 개설에서 종류를 만들러 왔으면 돌아갈 주소를 만드는 함수. 아니면 null이다.
 * 개설 화면은 class-types?from=class-new에 자기 주소의 date, copy, template을 이어서 보낸다.
 * 갈 곳은 늘 이 센터의 수업 개설이다. 주소에 적힌 다른 곳으로는 보내지 않는다.
 * 만든 종류의 ID는 type으로 준다.
 */
export function backToClassNew(centerId: string, params: URLSearchParams) {
  if (params.get('from') !== 'class-new') return null
  return (classTypeId?: string) => {
    const search = new URLSearchParams()
    for (const key of KEPT) {
      const value = params.get(key)
      if (value) search.set(key, value)
    }
    if (classTypeId) search.set('type', classTypeId)
    return { pathname: `/centers/${centerId}/classes/new`, search: search.toString() }
  }
}
