// HTTP 경로·메서드는 springdoc에서 읽는다. 메서드별로 07의 ID와 SDK 이름,
// 성공 data, 공통 오류 외의 업무 오류를 연결한다. 마지막 열의 코드는 Java ErrorCode를 참조한다.
const booking = 'STATE_CHANGED TIME_CONFLICT PASS_REVOKED PASS_TYPE_MISMATCH PASS_EXPIRED PASS_OUT_OF_PERIOD PASS_ON_HOLD PASS_EXHAUSTED';
export const operations = {
  'AdminAuthController.adminLogin': ['AM1-login', 'adminLogin', 'Access', 'ACCESS_DENIED LOGIN_LOCKED'],
  'AdminAuthController.adminRefresh': ['AM1-refresh', 'adminRefresh', 'Access'],
  'AdminAuthController.adminPasswordCheck': ['AM1-check', 'adminPasswordCheck', 'Empty', 'LOGIN_LOCKED'],
  'AdminAuthController.adminPassword': ['AM1-password', 'adminPassword', 'Empty', 'REAUTH_REQUIRED PASSWORD_REUSED STATE_CHANGED'],
  'AdminAuthController.adminInitialPassword': ['AM1-initial', 'adminInitialPassword', 'Empty', 'PASSWORD_REUSED STATE_CHANGED'],
  'AdminAuthController.adminLogout': ['AM1-logout', 'adminLogout', 'Empty'],
  'AdminAuthController.adminMe': ['AM2', 'adminMe', 'Identity'],
  'AdminAuthController.adminCenters': ['Y3', 'adminCenters', 'AdminCenters'],
  'AppVersionController.version': ['X1', 'appVersions', 'AppVersion'],
  'AuthController.phoneStatus': ['01', 'isRegistered', 'Registration', 'PHONE_STATUS_RATE_LIMITED'],
  'AuthController.sendOtp': ['A1', 'sendOtp', 'Empty', 'SESSION_INVALID REAUTH_REQUIRED OTP_RATE_LIMITED NOT_REGISTERED'],
  'AuthController.verifyOtp': ['A2', 'verifyOtp', 'Login', 'OTP_EXPIRED OTP_ATTEMPTS_EXCEEDED NOT_REGISTERED'],
  'AuthController.login': ['A3', 'login', 'Login', 'LOGIN_LOCKED'],
  'AuthController.setPassword': ['A4', 'setPassword', 'Empty', 'REAUTH_REQUIRED PASSWORD_REUSED STATE_CHANGED'],
  'AuthController.passwordCheck': ['password-check', 'passwordCheck', 'Empty', 'LOGIN_LOCKED'],
  'AuthController.refresh': ['A5', 'refresh', 'Login', 'SESSION_INVALID'],
  'AuthController.changePhone': ['A6', 'changePhone', 'Empty', 'REAUTH_REQUIRED OTP_EXPIRED OTP_ATTEMPTS_EXCEEDED'],
  'AuthController.logout': ['E1', 'logout', 'Empty', 'STATE_CHANGED'],

  'MemberController.signupStatus': ['02', 'signupStatus', 'SignupStatus'],
  'MemberController.completeSignup': ['03', 'completeSignup', 'MemberResult', 'REAUTH_REQUIRED TERMS_CHANGED STATE_CHANGED'],
  'MemberController.updateProfile': ['04', 'updateProfile', 'MemberResult'],
  'CenterController.search': ['05', 'searchCenters', 'CenterSearch'],
  'CenterController.requestJoin': ['06', 'requestJoin', 'JoinResult', 'TERMS_CHANGED STATE_CHANGED'],
  'CenterController.cancelJoin': ['07', 'cancelJoin', 'Empty', 'STATE_CHANGED'],
  'CenterController.deleteRejectedJoin': ['08', 'deleteRejectedJoin', 'Empty', 'STATE_CHANGED'],
  'CenterController.listMyCenters': ['09', 'listMyCenters', 'MyCenters'],
  'CenterController.reorder': ['10', 'reorderCenters', 'Empty', 'STATE_CHANGED'],
  'CenterController.previewDisconnect': ['11', 'previewDisconnect', 'DisconnectPreview'],
  'CenterController.disconnect': ['12', 'disconnectCenter', 'Empty', 'STATE_CHANGED'],
  'BookingController.listClasses': ['13', 'listClasses', 'ClassList'],
  'BookingController.classOptions': ['14', 'getClassOptions', 'ClassDetail'],
  'BookingController.calendar': ['15', 'getCalendar', 'CalendarDays'],
  'BookingController.myBookings': ['16', 'listMyBookings', 'Schedule'],
  'BookingController.passes': ['17', 'listPasses', 'PassList'],
  'BookingController.passHistory': ['18', 'getPassHistory', 'PassHistory'],
  'HoldController.createHold': ['19', 'createHold', 'HoldResult', 'PASS_REVOKED HOLD_CONFLICT HOLD_LIMIT_EXCEEDED'],
  'HoldController.cancelHold': ['20', 'cancelHold', 'HoldResult', 'STATE_CHANGED PASS_REVOKED HOLD_CONFLICT'],
  'HoldController.endHold': ['21', 'endHold', 'HoldResult', 'STATE_CHANGED PASS_REVOKED HOLD_CONFLICT'],
  'BookingController.book': ['22', 'bookClass', 'BookingResult', booking + ' NOT_OPEN BOOKING_CLOSED CLASS_FULL'],
  'BookingController.cancelBooking': ['23', 'cancelBooking', 'BookingResult', 'STATE_CHANGED CANCEL_CLOSED CANCEL_LIMIT_EXCEEDED'],
  'BookingController.joinWaitlist': ['24', 'joinWaitlist', 'BookingResult', booking + ' NOT_OPEN BOOKING_CLOSED WAITLIST_CLOSED'],
  'BookingController.cancelWait': ['25', 'cancelWait', 'BookingResult', 'STATE_CHANGED'],
  'MemberController.notifications': ['28', 'listNotifications', 'Notifications'],
  'MemberController.registerDevice': ['32', 'registerDevice', 'DeviceResult', 'STATE_CHANGED'],
  'MemberController.withdraw': ['34', 'requestWithdrawal', 'Empty', 'REAUTH_REQUIRED STATE_CHANGED'],

  'AdminCenterController.list': ['X3', 'listJoinRequests', 'Applications'],
  'AdminCenterController.linkCandidates': ['35', 'listLinkCandidates', 'LinkCandidates'],
  'AdminCenterController.approve': ['36', 'approveJoin', 'Approved', 'STATE_CHANGED'],
  'AdminCenterController.reject': ['37', 'rejectJoin', 'JoinResult', 'STATE_CHANGED'],
  'AdminCenterController.approvedLink': ['X4', 'getApprovedLink', 'CenterMemberResult'],
  'AdminMemberController.member': ['X5', 'getCenterMember', 'CenterMember'],
  'AdminMemberController.disconnect': ['38', 'adminDisconnect', 'CenterMemberResult', 'STATE_CHANGED'],
  'AdminClassController.createClassType': ['40', 'createClassType', 'ClassTypeResult'],
  'AdminClassController.createClass': ['41', 'createClass', 'ClassResult'],
  'AdminClassController.issuePass': ['45', 'issuePass', 'PassResult'],
  'AdminPassController.revoke': ['46', 'revokePass', 'PassResult', 'STATE_CHANGED'],
  'AdminPassController.changeEnd': ['47', 'changePassEnd', 'PassResult', 'PASS_REVOKED'],
  'AdminPassController.adjust': ['48', 'adjustUses', 'PassResult', 'PASS_REVOKED'],
  'AdminPassController.cancelHold': ['49', 'adminCancelHold', 'HoldResult', 'STATE_CHANGED'],
  'AdminClassController.roster': ['X6', 'getClassRoster', 'Roster'],
  'AdminPassController.book': ['50', 'adminBook', 'BookingResult', booking],
  'AdminPassController.cancelBooking': ['51', 'adminCancelBooking', 'BookingResult', 'STATE_CHANGED'],
  'AdminPassController.cancelWait': ['52', 'adminCancelWait', 'BookingResult', 'STATE_CHANGED'],

  'CommandResultController.query': ['X8', 'getCommandResult', 'CommandResult', 'REQUEST_CONFLICT SIGNUP_INCOMPLETE'],
};

const notes = {
  'AM1-login': '앞뒤 공백 제거·영문 소문자화 후 관리자 아이디와 비밀번호를 확인한다. 임시 로그인은 10분 내 최초 변경 또는 로그아웃만 허용한다.',
  'AM1-refresh': 'HttpOnly 쿠키로만 갱신한다. 갱신은 무활동 시간을 연장하지 않는다. 이미 쓴 쿠키를 다시 보내면 해당 세션이 종료된다.',
  'AM1-check': '일반 세션의 현재 비밀번호를 확인한다. 세션별 실패 잠금을 적용한다.',
  'AM1-password': '같은 세션의 비밀번호 확인 후 10분 안에 호출한다. 성공 시 다른 세션을 종료한다.',
  'AM1-initial': '임시 로그인만 가능하다. 성공 뒤 새 비밀번호로 다시 로그인한다.',
  'AM1-logout': '현재 일반 또는 제한 세션을 종료한다.',
  AM2: '본인의 정규화 아이디와 현재 앱 관리자 자격을 확인한다.',
  Y3: '해당 센터에 유효한 권한이 있는 본인의 소속 한 건 또는 빈 목록. 앱 관리자는 빈 목록이다.',
  X1: 'platform만 허용한다. 해당 행이 없으면 503을 반환한다.',
  '01': '번호는 JSON 본문으로만 받는다. 질의 문자열은 허용하지 않는다.',
  A1: 'sign_in과 reset은 공개다. change_phone은 현재 세션의 Bearer와 10분 내 비밀번호 확인이 필요하다.',
  A4: '10분 내 인증번호 확인 또는 비밀번호 확인이 필요하다.',
  A5: '회원 앱의 갱신 토큰을 본문에 넣어 회전한다.',
  A6: '10분 내 비밀번호 확인 뒤 change_phone으로 받은 코드를 사용한다.',
  E1: '이 세션에 등록된 기기가 있으면 deviceId를 보낸다. requestId는 항상 필수다.',
  '03': '최근 인증과 가입 동의 두 건이 필요하다. 응답 유실 시 02로 확인한다.',
  '04': '이름, 생년월일, 성별을 함께 교체한다. 질의 문자열은 받지 않는다.',
  '09': 'today는 서버의 한국 날짜다. 등록 센터가 없으면 active는 빈 배열이다.',
  '15': '한국 날짜 fromDate 이상 untilDate 미만이다.',
  '16': '한국 날짜 fromDate 이상 untilDate 미만이다.',
  '28': 'centerId 생략 시 전역만, 지정 시 등록 센터의 일반 내역도 포함한다. 빈 값·중복·다른 키는 거절한다.',
  '34': '5분 내 비밀번호 확인이 필요하다. 요청 키는 저장하지 않으며 X8 대상이 아니다.',
  '51': '수업 종료 시각부터 공백이 아닌 note가 필수다.',
  X8: '원 동작·요청 키와 입력을 대조한다. 선택 키도 원 입력에 맞춰 명시적 null을 넣는다. 관리자 UNKNOWN은 재전송하지 않는다.',
};

export function metadata(source, path) {
  const [id, operationId, result, extra] = operations[source];
  const publicAccess = ['X1', '01', 'A1', 'A2', 'A3', 'A5', 'AM1-login'].includes(id);
  const tags = id === 'X8' ? ['member', 'admin'] : [path.startsWith('/api/v1/admin/') ? 'admin' : 'member'];
  const security = tags.map(role => ({ [role + 'Bearer']: [] }));
  const codes = ['INTERNAL_ERROR', 'TEMPORARILY_UNAVAILABLE'];
  if (!['02', '09'].includes(id)) codes.push('INVALID_INPUT');
  if (!publicAccess) codes.push('SESSION_INVALID', 'ACCESS_DENIED');
  if (tags.includes('member') && Number(id) >= 4) codes.push('SIGNUP_INCOMPLETE');
  if (extra) codes.push(...extra.split(' '));
  return {
    id, operationId, tags, result, codes, description: notes[id],
    security: id === 'AM1-refresh' ? [{ adminCookie: [] }] : id === 'A1' ? [{}, ...security] : publicAccess ? [] : security,
  };
}
