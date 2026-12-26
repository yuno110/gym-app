import type { LoginEventOperation } from '../../../../contracts/generated/admin/types.gen.js'

// 로그인 기록(AW-04)의 이름. 서버가 이 앱보다 먼저 새 이름을 남길 수 있어 화면은 loginName으로 얻는다.

/** 서버가 남기는 것 전부. 빠뜨리면 타입 검사가 막는다. */
export const LOGIN_OPERATIONS: Record<LoginEventOperation, string> = {
  login_password: '비밀번호 입력',
  otp_qr: '등록 QR 받기',
  otp_enroll: '인증 앱 첫 등록',
  login_otp: '번호 확인(로그인)',
  login_lock: '로그인 잠김',
  replace_start: 'OTP 다시 등록 시작',
  replace_confirm: 'OTP 다시 등록 완료',
  replace_cancel: 'OTP 다시 등록 취소',
  replace_lock: 'OTP 다시 등록 잠김',
  password_check: '현재 비밀번호 확인',
  password_check_lock: '비밀번호 확인 잠김',
  password_change: '비밀번호 변경',
  logout: '로그아웃',
  server_recover: '서버에서 비밀번호 복구',
  server_reset_otp: '서버에서 인증 앱 초기화',
}

/** 모르는 이름이어도 서버의 값을 보이지 않고, 줄은 숨기지 않는다. */
export const loginName = (operation: string) =>
  Object.hasOwn(LOGIN_OPERATIONS, operation) ? LOGIN_OPERATIONS[operation as LoginEventOperation] : '이름을 확인하지 못한 일'
