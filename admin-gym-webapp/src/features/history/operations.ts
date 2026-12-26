import type { Activity, ActivityOperation, AppActivityOperation } from '../../../../contracts/generated/admin/types.gen.js'

// 처리 이력(AW-60)의 행위와 대상의 이름. 앱 관리자의 활동 기록(AW-04)도 같은 이름을 쓴다.
// 서버가 이 앱보다 먼저 새 행위를 열 수 있다. 화면은 표를 바로 읽지 않고 아래의 함수로 이름을 얻는다.

const GROUPS = ['센터', '직원 계정', '신청·회원', '수업', '수강권·홀딩', '예약·출석', '공지', '수업 템플릿'] as const

/** 서버가 남기는 행위 전부. 빠뜨리면 타입 검사가 막는다. 고르기에는 이 순서로 나온다. */
export const OPERATIONS: Record<ActivityOperation, { name: string; group: (typeof GROUPS)[number] }> = {
  create_center: { name: '센터 생성', group: '센터' },
  edit_center: { name: '센터 기본 정보 수정', group: '센터' },
  suspend_center: { name: '센터 정지', group: '센터' },
  resume_center: { name: '센터 복구', group: '센터' },
  update_center_settings: { name: '예약 규칙 변경', group: '센터' },
  issue_head: { name: '최고 관리자 계정 생성', group: '직원 계정' },
  reset_head: { name: '최고 관리자 비밀번호 초기화', group: '직원 계정' },
  issue_coach: { name: '코치 계정 생성', group: '직원 계정' },
  replace_coach_permissions: { name: '코치 권한 변경', group: '직원 계정' },
  reset_coach: { name: '코치 비밀번호 초기화', group: '직원 계정' },
  deactivate_coach: { name: '코치 비활성화', group: '직원 계정' },
  reactivate_coach: { name: '코치 재활성화', group: '직원 계정' },
  approve_join: { name: '등록 신청 승인', group: '신청·회원' },
  reject_join: { name: '등록 신청 거절', group: '신청·회원' },
  admin_disconnect: { name: '회원 센터 연결 해제', group: '신청·회원' },
  create_class_type: { name: '수업 종류 만들기', group: '수업' },
  create_class: { name: '수업 개설', group: '수업' },
  update_class: { name: '수업 수정', group: '수업' },
  change_capacity: { name: '수업 정원 변경', group: '수업' },
  cancel_class: { name: '수업 폐강', group: '수업' },
  issue_pass: { name: '수강권 등록', group: '수강권·홀딩' },
  revoke_pass: { name: '수강권 회수', group: '수강권·홀딩' },
  change_pass_end: { name: '수강권 종료일 변경', group: '수강권·홀딩' },
  adjust_uses: { name: '수강권 횟수 조정', group: '수강권·홀딩' },
  admin_create_hold: { name: '대신 홀딩 신청', group: '수강권·홀딩' },
  admin_cancel_hold: { name: '홀딩 대리 취소', group: '수강권·홀딩' },
  admin_book: { name: '대리 예약', group: '예약·출석' },
  admin_cancel_booking: { name: '예약 대리 취소', group: '예약·출석' },
  admin_cancel_wait: { name: '대기 대리 취소', group: '예약·출석' },
  set_attendance: { name: '출석 체크·정정', group: '예약·출석' },
  publish_announcement: { name: '공지 게시', group: '공지' },
  update_announcement: { name: '공지 수정', group: '공지' },
  delete_announcement: { name: '공지 삭제', group: '공지' },
  create_class_template: { name: '수업 템플릿 등록', group: '수업 템플릿' },
  update_class_template: { name: '수업 템플릿 수정', group: '수업 템플릿' },
  delete_class_template: { name: '수업 템플릿 삭제', group: '수업 템플릿' },
}

/** 앱 관리자의 활동 기록(AW-04)에만 남는 조회. 처리 이력에는 나오지 않는다. 고르기에는 이 순서로 나온다. */
export const VIEWS: Record<Exclude<AppActivityOperation, ActivityOperation>, string> = {
  list_staff_centers: '전체 센터 목록 보기',
  get_platform_center: '센터 상세 보기',
  list_staff_accounts: '관리자 계정 목록 보기',
  get_staff_account: '관리자 계정 상세 보기',
  list_coaches: '코치 목록 보기',
  get_coach: '코치 상세 보기',
  list_staff_history: '직원 계정 이력 보기',
  list_activities: '센터 활동 이력 보기',
  get_activity: '센터 활동 상세 보기',
  list_join_requests: '등록 신청 목록 보기',
  count_join_requests: '승인 대기 건수 보기',
  list_link_candidates: '연결할 회원 후보 보기',
  get_approved_link: '승인한 회원 연결 보기',
  query_members: '회원 검색',
  get_center_member: '회원 상세 보기',
  list_class_types: '수업 종류 보기',
  list_admin_classes: '수업 일정 보기',
  get_class_roster: '수업 명단 보기',
  get_today_summary: '오늘 현황 보기',
  list_center_announcements: '공지 목록 보기',
  get_center_announcement: '공지 상세 보기',
  get_center_settings: '예약 규칙 보기',
  list_class_templates: '수업 템플릿 보기',
}

const TARGETS: Record<Activity['targetType'], string> = {
  center: '센터',
  account: '직원 계정',
  application: '등록 신청',
  member: '회원',
  classType: '수업 종류',
  class: '수업',
  pass: '수강권',
  hold: '홀딩',
  booking: '예약',
  announcement: '공지',
  classTemplate: '수업 템플릿',
}

/** 이 앱이 모르는 값 자리에 보일 말. 서버의 값을 그대로 보이지 않는다. */
export const UNKNOWN = '확인할 수 없음'
const UNKNOWN_OPERATION = '이름을 확인하지 못한 일'

const isOperation = (operation: string): operation is ActivityOperation => Object.hasOwn(OPERATIONS, operation)

export const operationName = (operation: string) =>
  isOperation(operation) ? OPERATIONS[operation].name : UNKNOWN_OPERATION

export const targetName = (targetType: string) =>
  Object.hasOwn(TARGETS, targetType) ? TARGETS[targetType as Activity['targetType']] : UNKNOWN

/** 활동 기록의 한 줄. 변경과 조회를 함께 찾는다. */
export const appOperationName = (operation: string) =>
  Object.hasOwn(VIEWS, operation) ? VIEWS[operation as keyof typeof VIEWS] : operationName(operation)

/** 한 일을 고르는 목록 */
export const OPERATION_GROUPS = GROUPS.map((group) => ({
  name: group,
  options: Object.entries(OPERATIONS).flatMap(([id, it]) => (it.group === group ? [{ id, name: it.name }] : [])),
}))

/** 활동 기록에서 한 일을 고르는 목록. 조회는 한 묶음으로 끝에 둔다. */
export const APP_OPERATION_GROUPS = [
  ...OPERATION_GROUPS,
  { name: '조회', options: Object.entries(VIEWS).map(([id, name]) => ({ id, name })) },
]

const ROLES = { head: '최고 관리자', coach: '코치', app_admin: '앱 관리자' }
const roleName = ({ actorRole }: Activity): string | undefined => ROLES[actorRole]

/** 앱 관리자의 아이디는 오지 않는다. 직원도 계정이 지워졌으면 아이디가 없을 수 있다. */
const loginIdOf = (activity: Activity) => (activity.actorRole === 'app_admin' ? undefined : activity.actorLoginId || undefined)

/** 목록의 처리자. 직원은 아이디만 쓴다. */
export const actorLine = (activity: Activity) => loginIdOf(activity) ?? roleName(activity) ?? UNKNOWN

/** 펼친 곳의 처리자. 직원은 역할과 아이디다. */
export const actorDetail = (activity: Activity) =>
  [roleName(activity), loginIdOf(activity)].filter(Boolean).join(' ') || UNKNOWN
