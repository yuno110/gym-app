import { useState } from 'react';

import type { ApiResult } from '../api/result';
import type { LoginFailure } from '../session/session';
import { useSecondsUntil } from '../session/use-seconds-until';
import { OTP_RESEND_SECONDS, OTP_VALID_SECONDS, type OtpProblem } from './otp-view';

const after = (seconds: number) => Date.now() + seconds * 1000;

/** 보낸 인증번호 한 개의 상태. 가입과 비밀번호 찾기가 함께 쓴다. 메모리에만 있다. */
export function useOtp(send: (phone: string) => Promise<ApiResult<unknown>>) {
  /** 마지막으로 인증번호를 보낸 번호. 화면에 보이는 010-0000-0000 꼴이다. */
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<OtpProblem | null>(null);
  const [validUntil, setValidUntil] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [limited, setLimited] = useState(false);
  const [resendLost, setResendLost] = useState(false);
  const [reauth, setReauth] = useState(false);
  const waitSeconds = useSecondsUntil(resendAt);
  const expired = useSecondsUntil(validUntil) === 0;

  /** 서버가 준 시간만큼 발송을 막는다. 01과 A1의 429가 함께 쓴다. */
  function limit(seconds: number) {
    setLimited(true);
    setResendAt(after(seconds));
  }

  return {
    phone,
    code,
    problem,
    expired,
    waitSeconds,
    limited,
    resendLost,
    reauth,
    limit,

    /** 칸을 고치면 틀렸다는 안내는 지운다. 더 쓸 수 없는 번호라는 안내는 새로 받을 때까지 남긴다. */
    change(next: string) {
      setCode(next.replace(/\D/g, '').slice(0, 6));
      if (problem === 'wrong') setProblem(null);
    },

    /** A1. 저절로 다시 보내지 않는다. */
    async request(to: string): Promise<'sent' | 'limited' | 'failed'> {
      setResendLost(false);
      const result = await send(to.replaceAll('-', ''));
      if (result.kind === 'rejected' && result.status === 429) {
        limit(result.retryAfterSeconds ?? OTP_RESEND_SECONDS);
        return 'limited';
      }
      const sent = result.kind === 'success';
      if (sent) {
        setPhone(to);
        setCode('');
        setLimited(false);
        setResendAt(after(OTP_RESEND_SECONDS));
      }
      // 답을 잃었어도 문자는 왔을 수 있다. 그 번호를 넣을 수 있게 앞의 안내와 만료를 지운다.
      setResendLost(!sent);
      setProblem(null);
      setReauth(false);
      setValidUntil(after(OTP_VALID_SECONDS));
      return sent ? 'sent' : 'failed';
    },

    /**
     * A2의 실패를 안내로 바꾼다. 답이 없거나 알 수 없으면 false다. 다시 보낸 확인(again)이 틀렸다고
     * 하면 앞의 확인에서 이미 쓰인 번호일 수 있다.
     */
    explain(failure: LoginFailure, again: boolean): boolean {
      if (failure.kind !== 'rejected') return false;
      if (failure.code === 'OTP_EXPIRED') setProblem('expired');
      else if (failure.code === 'OTP_ATTEMPTS_EXCEEDED') setProblem('used');
      else if (failure.code === 'INVALID_INPUT') {
        setProblem(again ? 'used' : Date.now() >= validUntil ? 'expired' : 'wrong');
      } else return false;
      return true;
    },

    /** 이 인증번호로 만든 로그인을 더 쓸 수 없다. tooOld: 인증한 지 10분이 지났다. */
    requireNew(tooOld: boolean) {
      setCode('');
      setReauth(tooOld);
      setProblem(tooOld ? null : 'used');
    },
  };
}
