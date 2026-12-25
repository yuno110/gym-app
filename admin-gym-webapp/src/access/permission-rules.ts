import type { Permission } from './permissions'

// 코치에게 맡길 업무를 고르는 규칙. 화면과 메뉴를 여는 판정은 permissions.ts가 하고 여기와 섞지 않는다.
// 서버도 선행 권한이 빠진 목록을 받지 않는다.

type Rule = {
  id: Permission
  name: string
  group: string
  /** 새 코치에게 처음부터 고른 업무 */
  start?: true
  /** 함께 있어야 하는 권한. 그 권한이 필요로 하는 것까지 모두 적는다. */
  needs?: readonly Permission[]
}

/** 화면에 보이는 순서다. 고른 권한도 이 순서로 보이고 보낸다. */
export const PERMISSION_RULES: readonly Rule[] = [
  { id: 'schedule_read', name: '수업 일정 조회', group: '수업', start: true },
  { id: 'roster_read', name: '수업 참석자 명단 조회', group: '수업', start: true, needs: ['schedule_read'] },
  { id: 'attendance_write', name: '출석 체크', group: '수업', start: true, needs: ['schedule_read', 'roster_read'] },
  { id: 'class_manage', name: '수업 관리', group: '수업', needs: ['schedule_read'] },
  { id: 'member_read', name: '회원 조회', group: '회원과 예약' },
  { id: 'application_manage', name: '회원 등록 신청 관리', group: '회원과 예약', needs: ['member_read'] },
  { id: 'booking_manage', name: '예약 관리', group: '회원과 예약', needs: ['member_read'] },
  { id: 'pass_read', name: '수강권 조회', group: '수강권과 이력', needs: ['member_read'] },
  { id: 'pass_manage', name: '수강권 관리', group: '수강권과 이력', needs: ['member_read', 'pass_read'] },
  { id: 'history_read', name: '관리자 활동 이력 조회', group: '수강권과 이력', needs: ['member_read', 'pass_read'] },
  { id: 'notice_read', name: '공지 조회', group: '공지', start: true },
  { id: 'notice_manage', name: '공지 관리', group: '공지', needs: ['notice_read'] },
]

const needsOf = ({ needs = [] }: Rule) => needs
const inOrder = (has: (rule: Rule) => boolean) => PERMISSION_RULES.filter(has).map(({ id }) => id)

/** 새 코치에게 처음부터 고른 업무 */
export const START_PERMISSIONS: readonly Permission[] = inOrder(({ start }) => start === true)

export const permissionNames = (picked: readonly Permission[]) =>
  PERMISSION_RULES.filter(({ id }) => picked.includes(id)).map(({ name }) => name)

/** 하나를 고른다. added는 빠져 있어 함께 고른 선행 권한이다. */
export function pickPermission(picked: readonly Permission[], id: Permission) {
  const needs = PERMISSION_RULES.filter((rule) => rule.id === id).flatMap(needsOf)
  return {
    picked: inOrder((rule) => rule.id === id || needs.includes(rule.id) || picked.includes(rule.id)),
    added: inOrder((rule) => needs.includes(rule.id) && !picked.includes(rule.id)),
  }
}

/** 고른 것 가운데 이 권한이 있어야 할 수 있는 업무. 다른 업무를 거쳐 필요한 것도 표의 needs에 모두 적혀 있다. */
export const relyingOn = (picked: readonly Permission[], id: Permission) =>
  inOrder((rule) => needsOf(rule).includes(id) && picked.includes(rule.id))

/** 하나를 풀고, 그것이 있어야 할 수 있는 업무도 함께 푼다. */
export function dropPermission(picked: readonly Permission[], id: Permission) {
  const gone = [id, ...relyingOn(picked, id)]
  return inOrder((rule) => picked.includes(rule.id) && !gone.includes(rule.id))
}
