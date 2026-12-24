import type { MemberResult } from '../api/auth-tokens';
import type { LoginFailure } from '../session/session';

/** 번호 변경 한 번의 값. 메모리에만 있다. 번호는 모두 서버의 꼴(010 뒤 8자리)이다. */
export type PhoneChange = {
  /** 바꾸기 전의 내 번호 */
  from: string;
  to: string;
  code: string;
  /** 인증번호를 쓸 수 있는 마지막 시각 */
  validUntil: number;
};

export type PhoneChangeResult =
  /** 바뀌었다. refreshed가 false면 새 번호를 아직 읽지 못했다. */
  | { kind: 'changed'; refreshed: boolean }
  /** 이전 번호도 새 번호도 아니다. 다른 기기에서 바꿨다. */
  | { kind: 'other-device' }
  /** 바뀌지 않았다. */
  | { kind: 'failed' }
  /** 바뀌었는지 모른다. lost면 A6의 답을 잃었고, 아니면 서버 오류를 받았다. */
  | { kind: 'unknown'; lost: boolean }
  /** 바뀌지 않았고, 비밀번호를 확인한 지 10분이 지났다. */
  | { kind: 'reauth' }
  /** 다른 계정이 쓰는 번호다. */
  | { kind: 'taken' }
  /** 인증번호가 틀렸거나 더 쓸 수 없다. */
  | { kind: 'code'; failure: LoginFailure }
  /** 로그인이 끝났다. 로그인 화면으로 간다. */
  | { kind: 'dropped' };

type Options = {
  /** A6 */
  send(phone: string, code: string): Promise<MemberResult<unknown>>;
  /** X2로 지금 내 번호를 새로 읽는다. 읽지 못하면 null이다. */
  readPhone(): Promise<string | null>;
  now?: () => number;
};

const CODE_PROBLEMS = ['INVALID_INPUT', 'OTP_EXPIRED', 'OTP_ATTEMPTS_EXCEEDED'];
const expired: LoginFailure = {
  kind: 'rejected',
  status: 400,
  code: 'OTP_EXPIRED',
  retryable: false,
};

/**
 * 번호 변경(A6)의 결과 판정. docs/backend/07-api-specification.md #phone-change-result의 표와 순서를 따른다.
 * 답을 잃었거나 서버 오류면 X2의 번호로만 판정한다. 01과 A1은 바뀐 내 번호도 이미 쓰는 번호라고 답한다.
 */
export function createPhoneChange({ send, readPhone, now = Date.now }: Options) {
  async function submit(change: PhoneChange, resent = false): Promise<PhoneChangeResult> {
    const result = await send(change.to, change.code);
    if (result.kind === 'dropped') return result;
    if (
      result.kind === 'success' ||
      (result.kind === 'rejected' && result.code === 'PHONE_UNCHANGED')
    ) {
      return { kind: 'changed', refreshed: (await readPhone()) !== null };
    }
    if (result.kind !== 'rejected') return await check(change, true, resent);
    if (result.status >= 500) return await check(change, false);
    if (result.code === 'PHONE_TAKEN') return { kind: 'taken' };
    if (CODE_PROBLEMS.includes(result.code)) return { kind: 'code', failure: result };
    if (result.code !== 'REAUTH_REQUIRED') return { kind: 'failed' };
    // 다시 보낸 것이면 앞의 요청이 그사이 처리됐을 수 있다.
    const checked = resent ? await check(change, false) : null;
    return checked && checked.kind !== 'failed' ? checked : { kind: 'reauth' };
  }

  /**
   * X2의 번호로 판정한다. 답을 잃은(lost) 뒤 아직 이전 번호면 같은 번호와 인증번호로 한 번 다시 보낸다.
   * 다시 보낸 답도 잃었으면(resent) 모르는 채로 둔다.
   */
  async function check(
    change: PhoneChange,
    lost: boolean,
    resent = false,
  ): Promise<PhoneChangeResult> {
    const phone = await readPhone();
    if (phone === null) return { kind: 'unknown', lost };
    if (phone === change.to) return { kind: 'changed', refreshed: true };
    if (phone !== change.from) return { kind: 'other-device' };
    if (!lost) return { kind: 'failed' };
    if (now() >= change.validUntil) return { kind: 'code', failure: expired };
    return resent ? { kind: 'unknown', lost } : await submit(change, true);
  }

  return {
    submit: (change: PhoneChange) => submit(change),
    /** 모르는 채로 끝난 변경을 다시 확인한다. */
    check: (change: PhoneChange, lost: boolean) => check(change, lost),
  };
}
