import { useState } from 'react';

import * as api from '../api/auth';
import { session } from '../session/current-session';
import { toPhoneNumber } from '../session/login-form';
import type { LoginFailure } from '../session/session';
import { useSecondsUntil } from '../session/use-seconds-until';
import {
  OTP_RESEND_SECONDS,
  OTP_VALID_SECONDS,
  type OtpProblem,
  type RequestResult,
} from './otp-view';

const after = (seconds: number) => Date.now() + seconds * 1000;

/** limited의 안내는 limited와 waitSeconds로 보인다. */
type Outcome = 'sent' | 'limited' | RequestResult;

/** 보낸 인증번호 한 개의 상태. 가입, 비밀번호 찾기, 번호 변경이 함께 쓴다. 메모리에만 있다. */
export function useOtp(purpose: api.OtpPurpose | 'change_phone') {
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

  /** 서버가 준 시간만큼 발송을 막는다. */
  function limit(seconds: number) {
    setLimited(true);
    setResendAt(after(seconds));
  }

  /** A1. 저절로 다시 보내지 않는다. */
  async function request(to: string): Promise<Outcome> {
    setResendLost(false);
    const number = toPhoneNumber(to);
    const result =
      purpose === 'change_phone'
        ? await session.call((accessToken) => api.sendPhoneChangeOtp(accessToken, number))
        : await api.sendOtp(number, purpose);
    if (result.kind === 'rejected' && result.status === 429) {
      limit(result.retryAfterSeconds ?? OTP_RESEND_SECONDS);
      return 'limited';
    }
    if (result.kind === 'rejected' && result.code === 'NOT_REGISTERED') return 'not-member';
    if (purpose === 'change_phone' && result.kind === 'rejected') {
      if (result.code === 'REAUTH_REQUIRED') return 'reauth';
      if (result.code === 'INVALID_INPUT') return 'taken';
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
  }

  return {
    phone,
    code,
    problem,
    validUntil,
    expired,
    waitSeconds,
    limited,
    resendLost,
    reauth,

    /** 칸을 고치면 틀렸다는 안내는 지운다. 더 쓸 수 없는 번호라는 안내는 새로 받을 때까지 남긴다. */
    change(next: string) {
      setCode(next.replace(/\D/g, '').slice(0, 6));
      if (problem === 'wrong') setProblem(null);
    },

    /** 01 → A1. 가입과 번호 변경은 아직 회원이 아닌 번호, 찾기는 회원의 번호에만 보낸다. */
    async start(to: string): Promise<Outcome> {
      // 번호를 바꾸지 않고 되돌아왔고 다시 받기까지 시간이 남았으면 받은 인증번호를 그대로 쓴다.
      if (phone === to && waitSeconds > 0) return 'sent';
      const status = await api.isRegistered(toPhoneNumber(to));
      if (status.kind === 'rejected' && status.status === 429) {
        limit(status.retryAfterSeconds ?? OTP_RESEND_SECONDS);
        return 'limited';
      }
      const registered = status.kind === 'success' ? status.data.registered : undefined;
      if (typeof registered !== 'boolean') return 'failed';
      if (registered !== (purpose === 'reset')) return registered ? 'registered' : 'not-member';
      return await request(to);
    },

    /** 같은 번호로 다시 받는다. */
    resend: () => request(phone),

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
