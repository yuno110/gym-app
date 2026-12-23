// Spring의 Map / JsonNode 응답은 DB 함수가 만드는 공개 JSON을 명시한다.
// 필수인 nullable 속성과 아예 생략할 수 있는 속성을 구별한다.
export const ref = name => ({ $ref: '#/components/schemas/' + name });
export const array = items => ({ type: 'array', items });
export const object = (properties, required = Object.keys(properties)) => ({
  type: 'object', additionalProperties: false, properties,
  ...(required.length ? { required: [...required].sort() } : {}),
});
export const nil = { type: 'null' };
export const nullable = schema => ({ anyOf: [schema, nil] });
export const strings = (...values) => ({ type: 'string', enum: values });
export const uuid = { type: 'string', format: 'uuid' };
export const date = { type: 'string', format: 'date' };
export const platform = strings('ios', 'android');
export const gender = strings('male', 'female');
const text = { type: 'string' };
const bool = { type: 'boolean' };
const integer = { type: 'integer', format: 'int32' };
const instant = { type: 'string', format: 'date-time' };
const times = { startsAt: instant, endsAt: instant };
const center = { centerId: uuid, name: text, address: text, phone: text, openingHours: text, description: text };
// 관리자에게만 준다. 회원에게는 기능별 가능 여부만 준다.
export const centerState = { centerStatus: strings('active', 'suspended'), statusVersion: { type: 'integer', format: 'int32', minimum: 1 } };
const profile = { name: text, birthDate: date, gender, phone: { type: 'string', pattern: '^8210[0-9]{8}$' } };
const status = strings('confirmed', 'waiting');
export const memberStatus = strings('active', 'disconnected', 'withdrawn');
export const reason = { type: 'string', pattern: '\\S', description: '앱 관리자 처리 사유. 활동 이력 한 건 조회에서 최고 관리자와 앱 관리자에게만 보이고 회원 응답·알림에는 나오지 않는다.' };
export const cancelReview = { type: 'string', pattern: '^[a-f0-9]{64}$' };
export const attended = strings('present', 'absent');
const attendance = nullable(attended);
const slot = { bookingId: uuid, classId: uuid, title: text, ...times, status };
const hold = { holdId: uuid, startsOn: date, requestedEnd: date, effectiveEnd: date };
const balance = {
  kind: strings('count', 'unlimited'), remainingUses: nullable(integer),
  cancelLimit: nullable(integer), cancelsLeft: nullable(integer),
};
const pass = {
  passId: uuid, name: text, startsOn: date, endsOn: date, totalUses: nullable(integer), ...balance,
  holdDaysLimit: integer, holdDaysLeft: integer, holdCountLimit: integer, holdsLeft: integer,
  classTypeIds: array(uuid), holds: array(ref('Hold')), history: array(ref('PassEntry')),
};
const lesson = {
  classId: uuid, classTypeId: uuid, classTypeName: text, title: text, description: text, instructorName: text,
  ...times, capacity: integer, waitCapacity: integer, opensAt: instant, bookingClosesAt: instant,
  cancelClosesAt: instant, remindAt: instant, cancelledAt: nullable(instant),
  confirmedCount: integer, waitingCount: integer,
};
const card = {
  ...lesson, conflictTitles: array(text),
  mine: nullable(object({ bookingId: uuid, status, rank: nullable(integer), attendance })),
  action: strings('cancelled', 'present', 'absent', 'unchecked', 'finished', 'confirmed', 'waiting',
    'not_open', 'booking_closed', 'conflict', 'waitlist_closed', 'need_pass', 'join_waitlist', 'book'),
  choices: array(ref('PassChoice')),
};

const announcement = { announcementId: uuid, title: text, isPinned: bool, publishedAt: instant };

const staffEvent = { occurredAt: instant, accountId: uuid,
  operation: strings('issue_head', 'reset_head', 'issue_coach', 'replace_coach_permissions', 'reset_coach',
    'deactivate_coach', 'reactivate_coach') };

// Y9. private.activity_operations(V38)와 같은 목록이며 백엔드 시험이 두 목록을 비교한다.
export const activityOperation = strings('create_center', 'edit_center', 'suspend_center', 'resume_center',
  'issue_head', 'reset_head', 'issue_coach', 'replace_coach_permissions', 'reset_coach', 'deactivate_coach', 'reactivate_coach',
  'approve_join', 'reject_join', 'admin_disconnect', 'create_class_type', 'create_class',
  'update_class', 'change_capacity', 'cancel_class',
  'issue_pass', 'revoke_pass', 'change_pass_end', 'adjust_uses', 'admin_create_hold', 'admin_cancel_hold',
  'admin_book', 'admin_cancel_booking', 'admin_cancel_wait', 'set_attendance', 'publish_announcement',
  'update_announcement', 'delete_announcement',
  'update_center_settings', 'create_class_template', 'update_class_template', 'delete_class_template');
// 앱 관리자 본인의 두 기록(V36). 활동은 private.app_activity_operations와 같은 목록이며 백엔드 시험이 비교한다.
export const appActivityOperation = strings(...activityOperation.enum,
  'list_staff_centers', 'get_platform_center', 'list_staff_accounts', 'get_staff_account',
  'list_coaches', 'get_coach', 'list_staff_history', 'list_activities', 'get_activity',
  'list_join_requests', 'count_join_requests', 'list_link_candidates', 'get_approved_link',
  'query_members', 'get_center_member', 'list_class_types', 'list_admin_classes', 'get_class_roster',
  'get_today_summary', 'list_center_announcements', 'get_center_announcement', 'get_center_settings', 'list_class_templates');
const securityOperation = strings('login_password', 'otp_qr', 'otp_enroll', 'login_otp', 'login_lock',
  'replace_start', 'replace_confirm', 'replace_cancel', 'replace_lock',
  'password_check', 'password_check_lock', 'password_change', 'logout', 'server_recover', 'server_reset_otp');
export const recordOutcome = strings('success', 'failure');
const activity = { eventId: uuid, occurredAt: instant, operation: ref('ActivityOperation'),
  targetType: strings('center', 'account', 'application', 'member', 'classType', 'class', 'pass', 'hold', 'booking', 'announcement', 'classTemplate'),
  targetId: uuid, targetLabel: text,
  memberName: { type: 'string', description: '수강권·홀딩·예약 행의 회원 이름. 회원이 대상인 행은 targetLabel에 있다.' } };
const activityKeys = ['eventId', 'occurredAt', 'operation', 'targetType', 'actorRole'];
// 앱 관리자의 중요 변경. 동작마다 전후 값의 키가 정해져 있다.
const changed = (values, ...operations) => object({ ...activity, operation: strings(...operations), actorRole: strings('app_admin'),
  reason: { ...reason, description: '저장된 처리 사유 원문' }, before: object(values), after: object(values) },
[...activityKeys, 'reason', 'before', 'after']);

const noticeKind = strings('registration', 'disconnected', 'booked', 'promoted', 'booking_cancelled', 'wait_ended',
  'class_cancelled', 'class_reminder', 'pass_issued', 'pass_changed', 'pass_expiring', 'announcement');
const target = { registrationResult: nullable(strings('approved', 'rejected')), classId: nullable(uuid), classDate: nullable(date),
  passId: nullable(uuid), announcementId: nullable(uuid) };

export const models = {
  MyProfile: object({ ...profile, loginMethod: strings('phone'), pushEnabled: { ...bool, description: '푸시 전체 스위치' },
    items: { ...array(ref('PushPreference')), minItems: 12, maxItems: 12, description: '종류 12개를 항상 같은 순서로 준다. 저장한 적 없는 종류는 켜짐이다.' } }),
  PushPreference: object({ kind: noticeKind, enabled: bool }),
  StaffCenters: array(object({ centerId: uuid, name: text, address: text, headIssued: bool, ...centerState })),
  PlatformCenter: object({ ...center, headIssued: bool, ...centerState }),
  CenterRef: object({ centerId: uuid }),
  StaffAccount: { oneOf: [
    object({ accountId: uuid, loginId: text, role: strings('head'), centerId: uuid, version: integer }),
    object({ accountId: uuid, loginId: text, role: strings('app_admin'), centerId: nil, version: nil }),
  ] },
  StaffAccounts: array(ref('StaffAccount')),
  StaffPermissions: { ...array(strings('schedule_read', 'roster_read', 'attendance_write', 'notice_read',
    'member_read', 'application_manage', 'pass_read', 'pass_manage', 'class_manage', 'booking_manage',
    'notice_manage', 'history_read')), maxItems: 12, uniqueItems: true,
    description: 'U43 선행 권한을 포함한 전체 선택 목록. 빈 배열 허용. 자동 부여하지 않는다.' },
  Coach: object({ accountId: uuid, loginId: text, active: bool, permissions: ref('StaffPermissions'), version: integer }),
  Coaches: array(ref('Coach')),
  StaffRef: object({ accountId: uuid }),
  StaffIssued: { oneOf: [ref('StaffRef'), object({ accountId: uuid,
    temporaryPassword: { type: 'string', readOnly: true }, temporaryUntil: instant })] },
  // 앱 관리자가 처리한 행에는 역할만 있다. 대상 accountId는 최고 관리자와 앱 관리자에게만 준다.
  StaffEvent: { oneOf: [
    object({ ...staffEvent, actorRole: strings('head', 'coach'), actorLoginId: text },
      ['occurredAt', 'operation', 'actorRole', 'actorLoginId']),
    object({ ...staffEvent, actorRole: strings('app_admin') }, ['occurredAt', 'operation', 'actorRole']),
  ] },
  StaffHistory: array(ref('StaffEvent')),
  ActivityOperation: activityOperation,
  AppActivityOperation: appActivityOperation,
  LoginEventOperation: securityOperation,
  RecordOutcome: recordOutcome,
  LoginHistory: array(object({ eventId: uuid, occurredAt: instant, operation: ref('LoginEventOperation'), outcome: ref('RecordOutcome') })),
  ActivityHistory: array(object({ eventId: uuid, occurredAt: instant, operation: ref('AppActivityOperation'), outcome: ref('RecordOutcome'),
    centerId: nullable(uuid) })),
  // 앱 관리자가 처리한 행에는 역할만 있다. targetId와 targetLabel은 볼 수 있고 지금 읽을 수 있을 때만 준다.
  Activity: { oneOf: [
    object({ ...activity, actorRole: strings('head', 'coach'), actorLoginId: text }, [...activityKeys, 'actorLoginId']),
    object({ ...activity, actorRole: strings('app_admin') }, activityKeys),
  ] },
  Activities: array(ref('Activity')),
  ActivityDetail: { oneOf: [
    ref('Activity'),
    changed(centerState, 'suspend_center', 'resume_center'),
    changed({ version: integer, passwordChangeRequired: bool }, 'reset_head', 'reset_coach'),
    changed({ version: integer, permissions: ref('StaffPermissions') }, 'replace_coach_permissions', 'reactivate_coach'),
    changed({ version: integer, active: bool }, 'deactivate_coach'),
    changed({ status: strings('active', 'disconnected') }, 'admin_disconnect'),
    changed({ revokedAt: nullable(instant), remainingUses: nullable(integer) }, 'revoke_pass'),
    changed({ endsOn: date }, 'change_pass_end'),
    changed({ totalUses: integer, remainingUses: integer }, 'adjust_uses'),
    changed({ status: strings('confirmed', 'cancelled'), remainingUses: nullable(integer) }, 'admin_cancel_booking'),
    changed({ attendance: attended }, 'set_attendance'),
    changed({ cancelledAt: nullable(instant), confirmedCount: integer, waitingCount: integer }, 'cancel_class'),
  ] },
  Empty: object({}),
  Registration: object({ registered: bool }),
  // 06·37은 지워진 신청의 같은 요청 키를 대조할 때 빈 객체도 돌려준다.
  JoinResult: object({ joinRequestId: uuid }, []),
  Approved: object({ joinRequestId: uuid }),
  CenterMemberResult: object({ centerMemberId: uuid }),
  ClassTypeResult: object({ classTypeId: uuid }),
  ClassResult: object({ classId: uuid }),
  BookingResult: object({ bookingId: uuid }),
  PassResult: object({ passId: uuid }),
  HoldResult: object({ holdId: uuid }),
  ClassTemplateResult: object({ classTemplateId: uuid }),
  AnnouncementResult: object({ announcementId: uuid }),
  NotificationResult: object({ notificationId: uuid }),

  CenterSearch: array(object({ ...center, status: strings('none', 'pending', 'rejected', 'active'), canRequestJoin: bool })),
  MyCenters: object({
    active: array(object({ ...center, hasUnread: bool, canBrowseClasses: bool, canReadAnnouncements: bool, canBook: bool,
      canManageHolds: bool, canDisconnect: bool })),
    requests: array(object({ joinRequestId: uuid, centerId: uuid, name: text, status: strings('pending', 'rejected'),
      canCancelRequest: bool, canDeleteRequest: bool, canRequestAgain: bool })),
    globalUnread: bool, today: date,
  }),
  Slot: object(slot),
  DisconnectPreview: object({
    cancel: array(ref('Slot')), endWait: array(ref('Slot')), keep: array(ref('Slot')),
    cancelCount: integer, waitCount: integer, keepCount: integer, refundUses: integer,
    canRequestAgain: bool,
  }),
  PassChoice: object({
    passId: uuid, name: text, startsOn: date, endsOn: date, remainingUses: nullable(integer),
    cancelsLeft: nullable(integer), eligible: bool, afterBooking: nullable(integer),
    reasons: array(strings('PASS_TYPE_MISMATCH', 'PASS_OUT_OF_PERIOD', 'PASS_ON_HOLD', 'PASS_EXHAUSTED')),
    blockedHold: nullable(object({ startsOn: date, effectiveEnd: date })),
  }),
  ClassCard: object(card),
  ClassList: array(ref('ClassCard')),
  ClassDetail: object({
    ...card, asOf: instant, bookingClosed: bool, cancelClosed: bool, selectedPassId: nullable(uuid),
    usedPassName: nullable(text), waitingPass: nullable(object({ ...balance, afterBooking: nullable(integer) })),
    cancelBlock: nullable(strings('CANCEL_CLOSED', 'CANCEL_LIMIT_EXCEEDED')), canRebook: bool,
    canCancelBooking: bool, canCancelWait: bool, canAutoConfirm: bool,
  }),
  CalendarDays: array(object({
    day: date, marks: { ...array(strings('present', 'absent', 'confirmed', 'waiting')), maxItems: 3, uniqueItems: true },
  })),
  Schedule: array(object({ ...slot, attendance, period: strings('upcoming', 'past') })),
  Hold: object({ ...hold, status: strings('scheduled', 'ongoing', 'ended', 'ended_early', 'cancelled') }),
  PassEntry: object({
    kind: strings('debit', 'refund', 'adjust'), createdAt: instant, delta: integer,
    lesson: nullable(object({ title: text, ...times })),
  }),
  PassHistory: array(ref('PassEntry')),
  PassList: object({
    passes: array(object({ ...pass, status: strings('on_hold', 'upcoming', 'exhausted', 'active') })),
    manageableHolds: array(object({ ...hold, passId: uuid, status: strings('scheduled', 'ongoing') })),
  }),
  Notifications: array(object({
    notificationId: uuid, centerId: uuid, title: text, body: text,
    kind: noticeKind, ...target, createdAt: instant, readAt: nullable(instant),
  })),
  // E6·E7. 받은 신호를 앱이 표시할 내용이다. 토큰과 발송 상태는 주지 않는다.
  PushDeliveries: array(object({
    notificationId: { ...uuid, description: '같은 값을 이미 표시했으면 다시 표시하지 않는다.' }, centerId: uuid, title: text, body: text,
    kind: noticeKind, ...target, pushBefore: { ...nullable(instant), description: '이 시각부터는 표시하지 않는다. 수업 시작 전 알림에만 있다.' },
  })),

  // 26·27. 회원과 관리자가 같은 모양을 받는다. 본문은 상세에만 있고 처리자는 어디에도 없다.
  Announcements: array(object(announcement)),
  AnnouncementDetail: object({ ...announcement, body: { type: 'string', description: '저장한 그대로의 글. 줄바꿈을 지키고 서식 없는 글자로만 보여 준다.' } }),

  Applications: array(object({ joinRequestId: uuid, requestedAt: instant, consented: bool, ...profile, profileVersion: text })),
  LinkCandidates: object({
    profileVersion: text, review: text, mode: strings('new', 'reconnect', 'restore'),
    candidates: array(object({
      centerMemberId: uuid, previousSnapshotId: uuid, nameMatches: bool, birthDateMatches: bool,
    })),
  }),
  CenterMember: object({
    centerMemberId: uuid, today: date, status: memberStatus, ...profile,
    passes: array(object({ ...pass, revokedAt: nullable(instant) })),
    bookings: array(object({
      title: text, ...times, status: strings('confirmed', 'waiting', 'cancelled', 'expired'), attendance,
      bookingId: uuid, classId: uuid, passId: uuid, cancelReview, warningRequired: bool, noteRequired: bool,
    }, ['title', 'startsAt', 'endsAt', 'status', 'attendance'])),
  }, ['centerMemberId', 'today', 'status', ...Object.keys(profile), 'bookings']),
  RosterEntry: object({
    bookingId: uuid, centerMemberId: uuid, name: text, status, attendance, cancelReview,
    waitNo: nullable({ type: 'string', pattern: '^[0-9]+$' }),
  }, ['bookingId', 'centerMemberId', 'name', 'status', 'attendance', 'waitNo']),
  ClassTypes: array(object({ classTypeId: uuid, name: text, createdAt: instant })),
  // Y7. 39도 같은 다섯 값을 받는다.
  CenterSettings: object({ openBeforeMin: integer, bookBeforeMin: integer, cancelBeforeMin: integer, remindBeforeMin: integer, waitCapacity: integer }),
  // TM1. 빈 강사와 센터 기본 대기 정원은 null이다. 처리자와 시각은 주지 않는다.
  ClassTemplates: array(object({ classTemplateId: uuid, name: text, classTypeId: uuid, classTypeName: text, title: text, description: text,
    instructorName: nullable(text), durationMinutes: integer, capacity: integer, waitCapacity: nullable(integer), isVisible: bool })),
  // Y1에는 성별을 주지 않는다. Y2는 X6과 같은 기준으로 센 인원만 주고 참석자는 X6으로 본다.
  MemberList: array(object({ centerMemberId: uuid, status: memberStatus, name: text, phone: profile.phone, birthDate: date })),
  AdminClassList: object({ today: date, asOf: instant, classes: array(object({ ...lesson, isVisible: bool })) }),
  // Y8. 예약과 출석은 폐강을 뺀 오늘 수업의 연인원이다. 이름·번호·식별 값은 없다.
  TodaySummary: object({
    today: date, asOf: instant,
    classes: object({ total: integer, hidden: integer, cancelled: integer }),
    bookings: object({ confirmed: integer, waiting: integer }),
    attendance: object({ target: integer, present: integer, absent: integer, unchecked: integer }),
  }),
  PendingCount: object({ count: integer }),
  Roster: object({
    classId: uuid, classTypeId: uuid, ...times,
    confirmed: array(ref('RosterEntry')), waiting: array(ref('RosterEntry')),
  }),
};
