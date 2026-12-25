import { z } from 'zod'
import type { StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'
import { addProblem, loginIdProblem } from '@/forms/rules'
import type { StaffCenter } from './account-text'

export type HeadForm = { centerId: string; loginId: string }

/** taken은 서버가 이미 쓴다고 답한 아이디다. 그대로 다시 내면 보내지 않고 알린다. */
export const headSchema = (taken: string | null) =>
  z.object({ centerId: z.string(), loginId: z.string() }).superRefine((form, context) => {
    addProblem(context, 'centerId', form.centerId ? undefined : '센터를 골라 주세요.')
    addProblem(context, 'loginId', loginIdProblem(form.loginId, taken))
  }) satisfies z.ZodType<HeadForm>

/**
 * 고를 수 있는 센터. 최고 관리자가 없는 곳이다. 앞서 누른 생성이 처리 중이거나 결과를 모르는 센터는 그사이 생겼어도 남긴다.
 * 빼면 막힌 까닭을 볼 수 없다.
 */
export const pickable = (centers: StaffCenters, unsettled: readonly (string | null)[]): StaffCenters =>
  centers.filter(({ centerId, headIssued }) => !headIssued || unsettled.includes(centerId))

/** 이름이 같은 센터가 있어 주소를 함께 보인다. */
export const optionOf = ({ centerId, name, address }: StaffCenter) => ({ id: centerId, name: `${name} (${address})` })

/**
 * 생성이 STATE_CHANGED로 거절된 까닭. 센터에 이미 최고 관리자가 있거나 이미 쓰는 아이디다. 거절된 뒤에 새로 읽은 센터로 가른다.
 * 계정 목록에는 코치가 없어 아이디가 겹치는지 다 알 수 없으므로, 센터에 최고 관리자가 없으면 아이디 때문이다.
 */
export const refusedBy = (centerId: string, centers: StaffCenters): 'issued' | 'taken' =>
  centers.some((center) => center.centerId === centerId && center.headIssued) ? 'issued' : 'taken'
