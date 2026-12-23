import { useState } from 'react';

import { Loading } from '../components/loading';
import { Screen } from '../components/screen';
import { OtpScreen } from '../otp/otp-screen';
import type { RequestResult } from '../otp/otp-view';
import { useOtp } from '../otp/use-otp';
import { session } from '../session/current-session';
import { HoldScreen } from '../session/hold-screen';
import { toPhoneNumber } from '../session/login-form';
import { useBack } from '../session/use-back';
import { NewPasswordStep } from './new-password-step';
import { PhoneStep } from './phone-step';

/** unsure: 인증번호 확인(A2)의 답을 잃었다. 로그인이 만들어졌는지 모른다. */
type Step = 'phone' | 'otp' | 'unsure';

type Props = {
  /** 인증을 마쳐 새 비밀번호를 정할 수 있다. 앱을 껐다 켜면 여기서 시작할 수도 있다. */
  verified: boolean;
  onExit: () => void;
  onSignup: () => void;
};

/**
 * 비밀번호 찾기의 순서: 번호 → 문자 확인 → 새 비밀번호. 입력은 메모리에만 있다. 인증한 뒤의 판정과
 * 도중 기록은 session.ts가 맡는다.
 */
export function ResetFlow({ verified, onExit, onSignup }: Props) {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<'sending' | 'verifying' | null>(null);
  const [result, setResult] = useState<RequestResult | null>(null);
  const otp = useOtp('reset');

  const toPhone = () => setStep('phone');
  useBack(busy || verified ? undefined : { phone: onExit, otp: toPhone, unsure: undefined }[step]);

  async function requestCode() {
    if (busy) return;
    setBusy('sending');
    setResult(null);
    const outcome = await otp.start(phone);
    if (outcome === 'sent') setStep('otp');
    else if (outcome !== 'limited') setResult(outcome);
    setBusy(null);
  }

  async function resend() {
    if (busy) return;
    setBusy('sending');
    const outcome = await otp.resend();
    if (outcome === 'not-member') {
      setResult(outcome);
      setStep('phone');
    }
    setBusy(null);
  }

  /** A2 → 02. again은 답을 잃은 확인을 사용자가 다시 누른 것이다. */
  async function verify(again: boolean) {
    if (busy) return;
    setBusy('verifying');
    const failure = await session.verifyReset(toPhoneNumber(otp.phone), otp.code);
    setBusy(null);
    // 성공하면 새 비밀번호 화면이 보인다. 그 인증을 쓸 수 없게 되면 번호부터 다시 한다.
    if (failure) setStep(otp.explain(failure, again) ? 'otp' : 'unsure');
    else setStep('phone');
  }

  if (verified) return <NewPasswordStep onReauth={() => setResult('reauth')} />;

  switch (step) {
    case 'phone':
      return (
        <PhoneStep
          phone={phone}
          onChange={(next) => {
            setPhone(next);
            setResult(null);
          }}
          busy={busy !== null}
          result={result}
          limitedSeconds={otp.limited ? otp.waitSeconds : 0}
          onRequest={requestCode}
          onSignup={onSignup}
          onCancel={onExit}
        />
      );
    case 'otp':
      return (
        <OtpScreen
          title="비밀번호 찾기"
          otp={otp}
          busy={busy}
          onVerify={() => verify(false)}
          onResend={resend}
          onChangePhone={toPhone}
          onCancel={onExit}
        />
      );
    case 'unsure':
      return busy ? (
        <Screen title="로그인 상태 확인">
          <Loading text="로그인 상태를 확인하는 중" />
        </Screen>
      ) : (
        <HoldScreen signup={false} onResume={() => verify(true)} />
      );
  }
}
