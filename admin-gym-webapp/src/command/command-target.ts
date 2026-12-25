import type { AdminCommand } from '../../../contracts/generated/admin/types.gen.js'
import { normalizeLoginId } from '@/lib/login-id'
import { trimEnds } from '@/lib/text'

type InputOf<O extends AdminCommand['operation']> = Extract<AdminCommand, { operation: O }>['input']

/** 대상이 센터 자신이거나 따로 없다. 센터는 commandKey가 견준다. */
const itsCenter: (input: object) => string = () => ''

/**
 * 결과를 모를 때 무엇을 막을지. 구현계획 4.10절의 동작별 target 표다.
 * 만들기는 아직 ID가 없어 적은 값으로 정한다. 값을 바꾸면 다른 대상이 되어 풀린다.
 * 표에 없는 동작은 베타에서 쓰지 않아 보낼 수 없다.
 */
const TARGETS = {
  create_class: ({ startsAt, title }: Pick<InputOf<'create_class'>, 'startsAt' | 'title'>) =>
    `${startsAt} ${trimEnds(title)}`,
  create_class_type: ({ name }: Pick<InputOf<'create_class_type'>, 'name'>) => trimEnds(name),
  create_class_template: ({ name }: Pick<InputOf<'create_class_template'>, 'name'>) => trimEnds(name),
  issue_coach: ({ loginId }: Pick<InputOf<'issue_coach'>, 'loginId'>) => normalizeLoginId(loginId),
  create_center: ({ name }: Pick<InputOf<'create_center'>, 'name'>) => trimEnds(name),
  issue_pass: ({ centerMemberId }: Pick<InputOf<'issue_pass'>, 'centerMemberId'>) => centerMemberId,
  admin_create_hold: ofPass,
  revoke_pass: ofPass,
  // 그 센터 최고 관리자의 초기화도 막아야 한다. 초기화 버튼은 이 동작의 막힘도 함께 본다.
  issue_head: itsCenter,
  edit_center: itsCenter,
  suspend_center: itsCenter,
  resume_center: itsCenter,
  update_center_settings: itsCenter,
  approve_join: ofRequest,
  reject_join: ofRequest,
  set_attendance: ofBooking,
  admin_cancel_booking: ofBooking,
  update_class: ofClass,
  cancel_class: ofClass,
  update_class_template: ofTemplate,
  delete_class_template: ofTemplate,
  replace_coach_permissions: ofAccount,
  reset_coach: ofAccount,
  deactivate_coach: ofAccount,
  reactivate_coach: ofAccount,
  reset_head: ofAccount,
  // 공지 셋은 결과를 몰라도 막지 않는다. 처리 중에 겹쳐 누르는 것만 막는다.
  publish_announcement: itsCenter,
  update_announcement: ofAnnouncement,
  delete_announcement: ofAnnouncement,
}

function ofPass({ passId }: { passId: string }) {
  return passId
}
function ofRequest({ joinRequestId }: { joinRequestId: string }) {
  return joinRequestId
}
function ofBooking({ bookingId }: { bookingId: string }) {
  return bookingId
}
function ofClass({ classId }: { classId: string }) {
  return classId
}
function ofTemplate({ classTemplateId }: { classTemplateId: string }) {
  return classTemplateId
}
function ofAccount({ accountId }: { accountId: string }) {
  return accountId
}
function ofAnnouncement({ announcementId }: { announcementId: string }) {
  return announcementId
}

export type Operation = keyof typeof TARGETS

/** 앱 관리자가 센터에 들어가지 않고 하는 변경. 대상 센터는 고른 센터와 상관없다. */
const FROM_OUTSIDE: readonly Operation[] = ['create_center', 'edit_center', 'suspend_center', 'resume_center', 'issue_head', 'reset_head']

export const isFromOutside = ({ operation }: { operation: Operation }) => FROM_OUTSIDE.includes(operation)

/** 서버에 물을 원 요청. 계약의 타입이 null을 받는 칸만 null로 적고, 없거나 ?인 키는 넣지 않는다. */
export type CommandQuestion = AdminCommand extends infer C
  ? C extends { operation: Operation; input: unknown }
    ? Pick<C, 'operation' | 'input'> & { centerId: C extends { centerId: string } ? string : null }
    : never
  : never

/** 막을 대상을 정하는 데 필요한 것. 만들기는 입력 칸의 지금 값을 넣는다. */
export type CommandSubject = {
  [O in Operation]: { operation: O; centerId: string | null; input: Parameters<(typeof TARGETS)[O]>[0] }
}[Operation]

/** 동작, 센터, 대상이 모두 같은 변경인지 견주는 글자 */
export function commandKey({ operation, centerId, input }: CommandSubject): string {
  const targetOf = TARGETS[operation] as (input: unknown) => string
  return JSON.stringify([operation, centerId, targetOf(input)])
}
