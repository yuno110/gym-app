import { useState } from 'react';

import { Loading } from '../components/loading';
import { Screen } from '../components/screen';
import { OtpScreen } from '../otp/otp-screen';
import type { RequestResult } from '../otp/otp-view';
import { useOtp } from '../otp/use-otp';
import { queryClient, signupTermsQuery } from '../queries/app-queries';
import { session } from '../session/current-session';
import { HoldScreen } from '../session/hold-screen';
import { toPhoneNumber } from '../session/login-form';
import type { SignupRetry } from '../session/session';
import { useBack } from '../session/use-back';
import { InfoStep } from './info-step';
import { emptyInfo, type SignupInfo } from './signup-form';
import type { Consent, TermIds } from '../terms/terms-consent';
import { TermsStep } from './terms-step';

type Step =
  | 'terms'
  | 'info'
  | 'otp'
  /** 인증번호 확인(A2)의 답을 잃었다. 로그인이 만들어졌는지 모른다. */
  | 'unsure'
  /** 인증을 마치고 비밀번호와 회원 정보를 저장하는 중 */
  | 'finishing'
  /** 저장하기 직전에 약관이 바뀌었다. 다시 동의하면 회원 정보만 다시 보낸다. */
  | 'consent-again';

type Props = { onExit: () => void };

/**
 * 가입 화면의 순서: 약관 → 회원 정보 → 문자 확인 → 마무리. 입력은 모두 여기 메모리에만 있어서
 * 앱을 끄거나 나가면 사라진다. 인증한 뒤의 판정과 도중 기록은 session.ts가 맡는다.
 */
export function SignupFlow({ onExit }: Props) {
  const [step, setStep] = useState<Step>('terms');
  const [consent, setConsent] = useState<Consent>({});
  const [termIds, setTermIds] = useState<TermIds>(['', '']);
  const [info, setInfo] = useState<SignupInfo>(emptyInfo);
  const [busy, setBusy] = useState<'sending' | 'verifying' | null>(null);
  const [result, setResult] = useState<RequestResult | null>(null);
  const otp = useOtp('sign_in');

  const goBack = { info: () => setStep('terms'), otp: () => setStep('info') };
  useBack(!busy && (step === 'info' || step === 'otp') ? goBack[step] : undefined);

  async function requestCode() {
    if (busy) return;
    setBusy('sending');
    setResult(null);
    const outcome = await otp.start(info.phone);
    if (outcome === 'sent') setStep('otp');
    else if (outcome !== 'limited') setResult(outcome);
    setBusy(null);
  }

  async function resend() {
    if (busy) return;
    setBusy('sending');
    await otp.resend();
    setBusy(null);
  }

  /** A2 → 02 → A4 → 03. again은 답을 잃은 확인을 사용자가 다시 누른 것이다. */
  async function verify(again: boolean) {
    if (busy) return;
    setBusy('verifying');
    const failure = await session.verifySignup(toPhoneNumber(otp.phone), otp.code);
    setBusy(null);
    if (failure) return setStep(otp.explain(failure, again) ? 'otp' : 'unsure');
    setStep('finishing');
    showRetry(await session.finishSignup(form(termIds)));
  }

  /** 다시 동의한 약관으로 03만 새로 보낸다. */
  async function agreeAgain(ids: TermIds) {
    setTermIds(ids);
    setStep('finishing');
    showRetry(await session.resubmitSignup(form(ids)));
  }

  function form(ids: TermIds) {
    const { password, name, birthDate, gender = 'female' } = info;
    return { password, name: name.trim(), birthDate, gender, termIds: ids };
  }

  /** 가입이 끝났거나 이어 갈 수 없으면 세션의 상태가 바뀌어 이 화면이 사라진다. */
  function showRetry(retry: SignupRetry | null) {
    if (retry === 'terms') {
      queryClient.removeQueries({ queryKey: signupTermsQuery.queryKey });
      setConsent({});
      return setStep('consent-again');
    }
    otp.requireNew(retry === 'otp');
    setStep('otp');
  }

  switch (step) {
    case 'terms':
      return (
        <TermsStep
          consent={consent}
          onChangeConsent={setConsent}
          changed={false}
          onNext={(ids) => {
            setTermIds(ids);
            setStep('info');
          }}
          onCancel={onExit}
        />
      );
    case 'consent-again':
      return (
        <TermsStep consent={consent} onChangeConsent={setConsent} changed onNext={agreeAgain} />
      );
    case 'info':
      return (
        <InfoStep
          info={info}
          onChange={(change) => setInfo((current) => ({ ...current, ...change }))}
          busy={busy !== null}
          result={result}
          limitedSeconds={otp.limited ? otp.waitSeconds : 0}
          onRequest={requestCode}
          onBack={goBack.info}
          onCancel={onExit}
        />
      );
    case 'otp':
      return (
        <OtpScreen
          title="회원가입"
          step="3 문자 확인"
          otp={otp}
          busy={busy}
          onVerify={() => verify(false)}
          onResend={resend}
          onChangePhone={goBack.otp}
          onCancel={onExit}
        />
      );
    case 'unsure':
      return busy ? (
        <Screen title="회원가입">
          <Loading text="가입 상태를 확인하는 중" />
        </Screen>
      ) : (
        <HoldScreen signup onResume={() => verify(true)} />
      );
    case 'finishing':
      return (
        <Screen title="회원가입" step="3 문자 확인">
          <Loading text="가입을 마무리하는 중" />
        </Screen>
      );
  }
}
