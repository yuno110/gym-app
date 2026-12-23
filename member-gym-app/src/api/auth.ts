import {
  login as sendLogin,
  logout as sendLogout,
  refresh as sendRefresh,
  signupStatus as readSignupStatus,
  type Login,
  type SignupStatus,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** A3. 번호는 하이픈 없는 010 뒤 8자리다. */
export function login(phone: string, password: string): Promise<ApiResult<Login>> {
  return callApi((signal) => sendLogin({ body: { phone, password }, signal }));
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
