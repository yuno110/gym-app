// tsc 전용 회귀. 금지된 입력의 타입이 느슨해져도 @ts-expect-error가 실패한다.
import * as member from './generated/member';
import * as admin from './generated/admin';

declare const id: string;
declare const version: member.AppVersionsResponse;
const enabled: true = version.ok;
const absent: null = version.error;
const minimum: number = version.data.minimumBuild;
declare const centers: member.ListMyCentersResponse;
const today: string = centers.data.today;
const unread: boolean = centers.data.active[0].hasUnread;
declare const limit: member.IsRegisteredErrors[429];
const retry: true = limit.error.retryable;
const code: 'PHONE_STATUS_RATE_LIMITED' = limit.error.code;
declare const roster: admin.GetClassRosterResponse;
const waitNumber: string | null = roster.data.waiting[0].waitNo;
const name: string = roster.data.confirmed[0].name;
// @ts-expect-error 수강권 ID는 명단의 필드가 아니다.
roster.data.confirmed[0].passId;
declare const detail: admin.GetCenterMemberResponse;
const title: string = detail.data.bookings[0].title;
// @ts-expect-error 회원 조회만으로는 수강권을 받을 수 없다.
detail.data.passes[0].passId;
// @ts-expect-error 예약 관리 없이 bookingId를 가정할 수 없다.
const bookingId: string = detail.data.bookings[0].bookingId;
// X8에서 각 역할에 허용된 403 코드가 추가되거나 빠지면 컴파일이 실패한다.
const adminForbidden: Record<admin.GetCommandResultErrors[403]['error']['code'], true> = {
  ACCESS_DENIED: true,
};
const memberForbidden: Record<member.GetCommandResultErrors[403]['error']['code'], true> = {
  ACCESS_DENIED: true, SIGNUP_INCOMPLETE: true,
};
// A6의 점유와 이미 본인 번호는 오입력(400)과 다른 409 코드다.
const phoneConflict: Record<member.ChangePhoneErrors[409]['error']['code'], true> = {
  PHONE_TAKEN: true, PHONE_UNCHANGED: true,
};
declare const mine: member.GetProfileResponse;
const birthDate: string = mine.data.birthDate;
// @ts-expect-error X2는 내부 회원 ID를 주지 않는다.
mine.data.memberId;
const pushOn: boolean = mine.data.pushEnabled && mine.data.items.every(item => item.enabled);
member.setPushPreferences({ body: { requestId: id, items: [{ kind: 'announcement', enabled: false }] } });
// @ts-expect-error 없는 종류는 보낼 수 없다.
member.setPushPreferences({ body: { requestId: id, items: [{ kind: 'marketing', enabled: false }] } });
// @ts-expect-error E6에는 참조와 기기가 모두 필요하다.
member.readPushDelivery({ query: { deviceId: id } });
declare const delivery: member.ReadPushDeliveryResponse;
const until: string | null = delivery.data[0].pushBefore;
// @ts-expect-error E6·E7은 토큰을 주지 않는다.
delivery.data[0].token;
// @ts-expect-error X1에는 지원 플랫폼만 보낸다.
member.appVersions({ path: { platform: 'web' } });
// @ts-expect-error 13 day는 필수다.
member.listClasses({ path: { centerId: id } });
// @ts-expect-error E1은 기기를 생략하더라도 요청 키가 필수다.
member.logout({ body: {} });
// @ts-expect-error 가입 완료 여부는 토큰으로 결정한다.
member.signupStatus({ query: { phone: id } });
// @ts-expect-error 36 재연결에는 두 식별자가 필요하다.
const missingSnapshot: admin.ApproveBody = { mode: 'reconnect', confirmed: true, review: id, requestId: id };
const staffRevoke: admin.RevokeBody = { requestId: id };
const appRevoke: admin.RevokeBody = { requestId: id, reason: id };
const headReset: admin.HeadResetBody = { requestId: id, expectedVersion: 1, reason: id };
// @ts-expect-error AM11-head는 항상 사유가 필요하다.
const reasonlessReset: admin.HeadResetBody = { requestId: id, expectedVersion: 1 };
const coachResets: admin.StaffVersionBody[] = [{ requestId: id, expectedVersion: 1 }, { requestId: id, expectedVersion: 1, reason: id }];
// @ts-expect-error 코치 발급에는 reason 키가 없다.
const coachReason: admin.CoachIssueBody = { requestId: id, loginId: id, permissions: [], reason: id };
const oldReset: admin.QueryBody = { operation: 'reset_head', requestId: id, input: { accountId: id, expectedVersion: 1 } };
const basic = { name: id, address: id, phone: id, openingHours: id, description: id };
const settings = { openBeforeMin: 2, bookBeforeMin: 1, cancelBeforeMin: 0, remindBeforeMin: 1, waitCapacity: 0 };
const newCenter: admin.CenterCreateBody = { requestId: id, ...basic, ...settings };
const lookup: admin.QueryBody = { operation: 'create_center', requestId: id, input: { ...basic, ...settings } };
// @ts-expect-error 센터 ID는 서버가 만든다.
const chosenCenter: admin.CenterCreateBody = { requestId: id, ...basic, ...settings, centerId: id };
// @ts-expect-error 센터 수정은 예약 설정을 받지 않는다.
const editSettings: admin.CenterEditBody = { requestId: id, ...basic, waitCapacity: 1 };
// @ts-expect-error 센터 생성·수정에는 사유가 없다.
const editReason: admin.CenterEditBody = { requestId: id, ...basic, reason: id };
// @ts-expect-error 센터 생성은 회원 SDK에 노출하지 않는다.
member.createCenter;
declare const found: member.SearchCentersResponse;
// @ts-expect-error 회원에게 최고 관리자 발급 여부를 알리지 않는다.
found.data[0].headIssued;
const joinable: boolean = found.data[0].canRequestJoin;
const card: boolean = centers.data.active[0].canBrowseClasses && centers.data.requests[0].canRequestAgain;
// @ts-expect-error 회원에게 센터의 운영 상태를 알리지 않는다.
centers.data.active[0].centerStatus;
// @ts-expect-error 정지는 회원 SDK에 노출하지 않는다.
member.suspendCenter;
const closing: admin.CenterStateBody = { requestId: id, expectedStatusVersion: 1, reason: id };
// @ts-expect-error 정지·복구에는 사유가 필요하다.
const silent: admin.CenterStateBody = { requestId: id, expectedStatusVersion: 1 };
declare const event: admin.StaffEvent;
// @ts-expect-error 앱 관리자가 처리한 행에는 아이디가 없다.
const processor: string = event.actorLoginId;
const staffProcessor: string | null = event.actorRole === 'app_admin' ? null : event.actorLoginId;
declare const activity: admin.Activity;
// @ts-expect-error 앱 관리자가 처리한 활동에는 아이디가 없다.
activity.actorLoginId;
// @ts-expect-error 볼 수 없는 대상은 키가 없을 수 있다.
const activityTarget: string = activity.targetId;
const activityMember: string | undefined = activity.memberName;
declare const activityDetail: admin.ActivityDetail;
const activityChange = 'reason' in activityDetail && activityDetail.operation === 'change_pass_end'
  ? [activityDetail.reason, activityDetail.before.endsOn, activityDetail.after.endsOn] : [];
// @ts-expect-error 사유가 없는 행도 있다.
activityDetail.reason;
// @ts-expect-error 기간은 필수다.
admin.listActivities({ path: { centerId: id }, query: { fromDate: id } });
// @ts-expect-error 열리지 않은 동작으로는 거를 수 없다.
admin.listActivities({ path: { centerId: id }, query: { fromDate: id, untilDate: id, operation: 'update_center' } });
admin.listActivities({ path: { centerId: id }, query: { fromDate: id, untilDate: id, operation: 'set_attendance' } });
// @ts-expect-error 활동 이력은 회원 앱에 노출하지 않는다.
member.listActivities;
declare const ownActivity: admin.ActivityHistory[number];
// @ts-expect-error 센터가 없는 활동이 있다.
const ownCenter: string = ownActivity.centerId;
admin.listActivityHistory({ query: { fromDate: id, untilDate: id, centerId: id, operation: 'get_class_roster', beforeEventId: id } });
// @ts-expect-error 로그인 단계는 활동 기록에 없다.
admin.listActivityHistory({ query: { fromDate: id, untilDate: id, operation: 'login_otp' } });
// @ts-expect-error 기간은 필수다.
admin.listLoginHistory({ query: { fromDate: id } });
admin.listLoginHistory({ query: { fromDate: id, untilDate: id, outcome: 'failure' } });
// @ts-expect-error 앱 관리자 기록은 회원 앱에 노출하지 않는다.
member.listLoginHistory;
declare const memberRow: admin.MemberList[number];
// @ts-expect-error 회원 목록에는 성별이 없다.
memberRow.gender;
// @ts-expect-error 회원 목록은 화면 표시 문구가 아닌 상태 값으로 거른다.
admin.queryMembers({ path: { centerId: id }, body: { statuses: ['이용 중'] } });
admin.listAdminClasses({ path: { centerId: id }, query: { classIds: [id] } });
const attendanceInputs: admin.AttendanceBody[] = [{ requestId: id, attendance: 'present' },
  { requestId: id, attendance: 'present', expectedAttendance: null },
  { requestId: id, attendance: 'absent', expectedAttendance: 'present', reason: id }];
// @ts-expect-error 출석을 미체크로 되돌릴 수 없다.
const unchecked: admin.AttendanceBody = { requestId: id, attendance: null };
const attendanceChange = 'reason' in activityDetail && activityDetail.operation === 'set_attendance'
  ? [activityDetail.before.attendance, activityDetail.after.attendance] : [];
const classEdits: admin.ClassEditBody[] = [{ requestId: id, title: id }, { requestId: id, startsAt: id, endsAt: id },
  { requestId: id, opensAt: id, remindAt: id }];
// @ts-expect-error 수업 수정에는 null을 보내지 않는다.
const nullEdit: admin.ClassEditBody = { requestId: id, title: null };
// @ts-expect-error 정원은 수업 수정으로 바꿀 수 없다.
const seatEdit: admin.ClassEditBody = { requestId: id, capacity: 1 };
const proxyHold: admin.HoldBody = { requestId: id, startsOn: id, requestedEnd: id };
admin.adminCreateHold({ path: { centerId: id, passId: id }, body: proxyHold });
// @ts-expect-error 대신 홀딩 신청에는 사유가 없다.
admin.adminCreateHold({ path: { centerId: id, passId: id }, body: { ...proxyHold, reason: id } });
// @ts-expect-error 센터의 대신 신청은 회원 앱에 노출하지 않는다.
member.adminCreateHold;
const announcementInput: admin.AnnouncementBody = { title: id, body: id, isPinned: true, requestId: id };
// @ts-expect-error 공지에는 사유가 없다.
admin.publishAnnouncement({ path: { centerId: id }, body: { ...announcementInput, reason: id } });
// @ts-expect-error 고정 여부는 늘 보낸다.
const unpinned: admin.AnnouncementBody = { title: id, body: id, requestId: id };
admin.updateAnnouncement({ path: { centerId: id, announcementId: id }, body: announcementInput });
// @ts-expect-error 수정은 세 값을 늘 함께 보낸다.
admin.updateAnnouncement({ path: { centerId: id, announcementId: id }, body: { title: id, requestId: id } });
// @ts-expect-error 공지 삭제에는 사유가 없다.
admin.deleteAnnouncement({ path: { centerId: id, announcementId: id }, body: { requestId: id, reason: id } });
// @ts-expect-error 공지 삭제는 회원 앱에 노출하지 않는다.
member.deleteAnnouncement;
const deletedNotice: member.GetAnnouncementErrors[409]['error']['code'] = 'ANNOUNCEMENT_DELETED';
// @ts-expect-error 공지 게시는 회원 앱에 노출하지 않는다.
member.publishAnnouncement;
// @ts-expect-error 알림 읽음은 관리자 웹에 없다.
admin.markAllRead;
const settingsInput: admin.SettingsBody = { requestId: id, ...settings };
// @ts-expect-error 다섯 값을 늘 함께 보낸다.
const partSettings: admin.SettingsBody = { requestId: id, waitCapacity: 1 };
// @ts-expect-error 예약 설정 변경에는 사유가 없다.
const settingsReason: admin.SettingsBody = { requestId: id, ...settings, reason: id };
// @ts-expect-error 예약 설정은 회원 앱에 노출하지 않는다.
member.getCenterSettings;
const templateInput: admin.ClassTemplateBody = { requestId: id, name: id, classTypeId: id, title: id, description: id, durationMinutes: 50,
  capacity: 1, isVisible: true };
admin.updateClassTemplate({ path: { centerId: id, classTemplateId: id }, body: { ...templateInput, instructorName: null, waitCapacity: null } });
// @ts-expect-error 템플릿 수정도 전체 값을 보낸다.
const partTemplate: admin.ClassTemplateBody = { requestId: id, name: id };
declare const templateRow: admin.ClassTemplates[number];
const defaultWait: number | null = templateRow.waitCapacity;
// @ts-expect-error 강사는 비어 있을 수 있다.
const templateTeacher: string = templateRow.instructorName;
// @ts-expect-error 수업 템플릿은 회원 앱에 노출하지 않는다.
member.listClassTemplates;
declare const noticeRow: member.Announcements[number];
// @ts-expect-error 목록에는 본문이 없다.
noticeRow.body;
const readInputs: member.ReadBody[] = [{ requestId: id }, { requestId: id, centerId: null }, { requestId: id, centerId: id }];
const readLookup: member.QueryBody = { operation: 'mark_all_read', centerId: null, requestId: id, input: {} };
const classClosings: admin.ClassCancelBody[] = [{ requestId: id }, { requestId: id, expectedConfirmedCount: 0, expectedWaitingCount: 1 },
  { requestId: id, expectedConfirmedCount: 1, expectedWaitingCount: 1, reason: id }];
const closedAt = 'reason' in activityDetail && activityDetail.operation === 'cancel_class'
  ? [activityDetail.before.confirmedCount, activityDetail.after.cancelledAt] : [];
declare const summary: admin.TodaySummary;
const uncheckedCount: number = summary.attendance.unchecked;
// @ts-expect-error 승인 대기 건수는 오늘 현황에 섞지 않는다.
summary.pending;
// @ts-expect-error 폐강은 회원 앱에 노출하지 않는다.
member.cancelClass;
// @ts-expect-error 출석 입력은 회원 앱에 노출하지 않는다.
member.setAttendance;
// @ts-expect-error 오늘 현황은 회원 앱에 노출하지 않는다.
member.getTodaySummary;
// @ts-expect-error 관리자 회원 목록은 회원 앱에 노출하지 않는다.
member.queryMembers;
// @ts-expect-error 관리자 수업 일정은 회원 앱에 노출하지 않는다.
member.listAdminClasses;
// @ts-expect-error 38·46·47의 reason은 null일 수 없다.
const nullReason: admin.DisconnectBody = { requestId: id, reason: null };
// @ts-expect-error 사유를 받지 않는 업무에는 reason 키가 없다.
const holdReason: admin.RequestKeyBody = { requestId: id, reason: id };
// @ts-expect-error X8 관리자 업무는 회원 앱에 노출하지 않는다.
const wrongMember: member.QueryBody = { operation: 'reject_join', centerId: id, input: { joinRequestId: id }, requestId: id };
// @ts-expect-error 관리자에게 회원 본인 동작을 허용하지 않는다.
const wrongAdmin: admin.QueryBody = { operation: 'book_class', input: { classId: id, passId: id }, requestId: id };
// @ts-expect-error 신청 승인은 회원 기능이 아니다.
member.approveJoin;
declare const account: admin.AdminLoginResponse;
// @ts-expect-error 앱 관리자는 토큰 대신 step을 받으므로 먼저 구별해야 한다.
account.data.accessToken;
if ('step' in account.data) {
  const step: 'enroll' | 'verify' = account.data.step;
  // @ts-expect-error 번호를 확인하기 전에는 접근 토큰이 없다.
  account.data.accessToken;
} else {
  const mustChange: boolean = account.data.passwordChangeRequired;
}
// @ts-expect-error 교체 확인에는 발급 때 받은 버전이 필요하다.
const confirmOtp: admin.AdminOtpConfirmRequest = { replacementId: id, code: '000000' };
// @ts-expect-error 인증 앱 확인은 회원 SDK에 없다.
member.adminOtpVerify;
// @ts-expect-error 관리자 토큰 갱신은 쿠키 전용이다.
account.data.refreshToken;
// @ts-expect-error 관리자 로그인은 회원 SDK에 노출하지 않는다.
member.adminLogin;
// @ts-expect-error 관리자 인증 변경에는 전용 헤더가 필요하다.
admin.adminLogin({ body: { loginId: id, password: id } });
// @ts-expect-error 회원 로그인은 관리자 SDK에 없다.
admin.login;
