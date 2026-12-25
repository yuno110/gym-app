import { z } from 'zod'
import { PERMISSION_RULES, permissionNames, START_PERMISSIONS } from '@/access/permission-rules'
import type { Permission } from '@/access/permissions'
import { addProblem, loginIdProblem } from '@/forms/rules'
import { normalizeLoginId } from '@/lib/login-id'

const IDS = PERMISSION_RULES.map(({ id }) => id)

/** taken은 서버가 이미 쓴다고 답한 아이디다. 그대로 다시 내면 보내지 않고 알린다. */
export const coachSchema = (taken: string | null) =>
  z.object({ loginId: z.string(), permissions: z.array(z.enum(IDS)) }).superRefine((form, context) => {
    addProblem(context, 'loginId', loginIdProblem(form.loginId, taken))
  })
export type CoachForm = z.infer<ReturnType<typeof coachSchema>>

export const EMPTY_COACH: CoachForm = { loginId: '', permissions: [...START_PERMISSIONS] }

/** 버리기 전에 물어야 하는지. 아이디 칸의 공백만으로는 묻지 않는다. */
export const isTouched = ({ loginId, permissions }: CoachForm) =>
  normalizeLoginId(loginId) !== '' || permissions.join() !== START_PERMISSIONS.join()

/** 생성, 초기화, 재활성화의 확인창에서 임시 비밀번호가 나온다고 미리 알리는 줄 */
export const PASSWORD_NEXT =
  '임시 비밀번호는 바로 다음 창에서 한 번만 보여요. 본인이 맞는지 확인한 뒤 직접 전달해 주세요.'

/** 목록의 줄에 보이는 요약 */
export function permissionSummary(permissions: readonly Permission[]) {
  const names = permissionNames(permissions)
  if (names.length === 0) return '맡은 업무 없음'
  return names.slice(0, 2).join(', ') + (names.length > 2 ? ` 외 ${names.length - 2}개` : '')
}

/** 확인창에 보이는 맡길 업무 */
export function permissionLines(permissions: readonly Permission[]) {
  const names = permissionNames(permissions)
  return names.length > 0 ? names : ['없음(대시보드만 볼 수 있어요)']
}
