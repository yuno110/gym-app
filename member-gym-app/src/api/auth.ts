import {
  changePhone as sendPhoneChange,
  completeSignup as sendSignup,
  isRegistered as readRegistered,
  login as sendLogin,
  logout as sendLogout,
  passwordCheck as sendPasswordCheck,
  refresh as sendRefresh,
  requestWithdrawal as sendWithdrawal,
  sendOtp as requestOtp,
  setPassword as sendPassword,
  signupStatus as readSignupStatus,
  verifyOtp as sendOtpCode,
  type Login,
  type OtpVerifyRequest,
  type Registration,
  type SignupRequest,
  type SignupStatus,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** A3. 번호는 하이픈 없는 010 뒤 8자리다. */
export function login(phone: string, password: string): Promise<ApiResult<Login>> {
  return callApi((signal) => sendLogin({ body: { phone, password }, signal }));
}

/** 01. 가입을 마친 회원의 번호인지 읽는다. */
export function isRegistered(phone: string): Promise<ApiResult<Registration>> {
  return callApi((signal) => readRegistered({ body: { phone }, signal }));
}

/** 인증번호를 받는 까닭. sign_in: 가입, reset: 비밀번호 찾기 */
export type OtpPurpose = OtpVerifyRequest['purpose'];

/** A1. 인증번호를 문자로 보낸다. 저절로 다시 부르지 않는다. */
export function sendOtp(phone: string, purpose: OtpPurpose): Promise<ApiResult<unknown>> {
  return callApi((signal) => requestOtp({ body: { phone, purpose }, signal }));
}

/** A2. 인증번호를 확인하고 로그인을 받는다. */
export function verifyOtp(
  phone: string,
  code: string,
  purpose: OtpPurpose,
): Promise<ApiResult<Login>> {
  return callApi((signal) => sendOtpCode({ body: { phone, code, purpose }, signal }));
}

/** A4. 인증번호로 받은 로그인에 비밀번호를 정한다. 저절로 다시 부르지 않는다. */
export function setPassword(accessToken: string, password: string): Promise<ApiResult<unknown>> {
  return callApi((signal) => sendPassword({ auth: accessToken, body: { password }, signal }));
}

/** password-check. 번호 변경과 탈퇴 앞에서 지금 비밀번호를 확인한다. 로그인은 그대로다. */
export function checkPassword(accessToken: string, password: string): Promise<ApiResult<unknown>> {
  return callApi((signal) => sendPasswordCheck({ auth: accessToken, body: { password }, signal }));
}

/** 번호 변경의 A1. 비밀번호를 확인한 지 10분 안이어야 한다. 저절로 다시 부르지 않는다. */
export function sendPhoneChangeOtp(
  accessToken: string,
  phone: string,
): Promise<ApiResult<unknown>> {
  const body = { phone, purpose: 'change_phone' } as const;
  return callApi((signal) => requestOtp({ auth: accessToken, body, signal }));
}

/** A6. 인증번호를 확인하고 번호를 바꾼다. 결과는 account/phone-change.ts가 판정한다. */
export function changePhone(
  accessToken: string,
  phone: string,
  code: string,
): Promise<ApiResult<unknown>> {
  return callApi((signal) => sendPhoneChange({ auth: accessToken, body: { phone, code }, signal }));
}

/** 34. 탈퇴한다. 답을 잃으면 같은 요청을 다시 보낸다. 순서와 판정은 session.ts가 맡는다. */
export function withdraw(accessToken: string, requestId: string): Promise<ApiResult<unknown>> {
  return callApi((signal) => sendWithdrawal({ auth: accessToken, body: { requestId }, signal }));
}

/** 03. 회원 정보와 약관 동의를 저장해 가입을 마친다. */
export function completeSignup(
  accessToken: string,
  body: SignupRequest,
): Promise<ApiResult<unknown>> {
  return callApi((signal) => sendSignup({ auth: accessToken, body, signal }));
}

/** A5. 갱신 토큰은 한 번만 쓸 수 있으므로 auth-tokens.ts에서만 부른다. */
export function refresh(refreshToken: string): Promise<ApiResult<Login>> {
  return callApi((signal) => sendRefresh({ body: { refreshToken }, signal }));
}

/** 02. 지금 로그인한 계정이 가입을 마쳤는지 읽는다. */
export function signupStatus(accessToken: string): Promise<ApiResult<SignupStatus>> {
  return callApi((signal) => readSignupStatus({ auth: accessToken, signal }));
}

/** E1. 이 폰의 세션만 끝낸다. 푸시 기기 등록(32)을 붙이면 deviceId도 보내야 한다. */
export function logout(accessToken: string, requestId: string): Promise<ApiResult<unknown>> {
  return callApi((signal) => sendLogout({ auth: accessToken, body: { requestId }, signal }));
}
