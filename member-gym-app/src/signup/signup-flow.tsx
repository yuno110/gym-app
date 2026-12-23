import { useState } from 'react';

import * as api from '../api/auth';
import { Button } from '../components/button';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { Screen } from '../components/screen';
import { OtpScreen } from '../otp/otp-screen';
import { useOtp } from '../otp/use-otp';
import { queryClient, signupTermsQuery } from '../queries/app-queries';
import { session } from '../session/current-session';
import { toPhoneNumber } from '../session/login-form';
import type { SignupRetry } from '../session/session';
import { InfoStep } from './info-step';
import { emptyInfo, type SignupInfo } from './signup-form';
import type { Consent, TermIds } from './terms-consent';
import { TermsStep } from './terms-step';
import { useBack } from './use-back';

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
  const [result, setResult] = useState<'registered' | 'failed' | null>(null);
  const otp = useOtp(api.sendOtp);

  const goBack = { info: () => setStep('terms'), otp: () => setStep('info') };
  useBack(!busy && (step === 'info' || step === 'otp') ? goBack[step] : undefined);

  /** 01 → A1 */
  async function requestCode() {
    if (busy) return;
    // 번호를 바꾸지 않고 되돌아왔고 다시 받기까지 시간이 남았으면 받은 인증번호를 그대로 쓴다.
    if (otp.phone === info.phone && otp.waitSeconds > 0) return setStep('otp');
    setBusy('sending');
    setResult(null);
    const status = await api.isRegistered(toPhoneNumber(info.phone));
    if (status.kind === 'success' && status.data.registered === false) {
      const outcome = await otp.request(info.phone);
      if (outcome === 'sent') setStep('otp');
      if (outcome === 'failed') setResult('failed');
    } else if (status.kind === 'success' && status.data.registered === true) {
      setResult('registered');
    } else if (status.kind === 'rejected' && status.status === 429) {
      otp.limit(status.retryAfterSeconds ?? 60);
    } else {
      setResult('failed');
    }
    setBusy(null);
  }

  async function resend() {
    if (busy) return;
    setBusy('sending');
    await otp.request(otp.phone);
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
          registered={result === 'registered'}
          failed={result === 'failed'}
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
        <SignupHoldScreen onResume={() => verify(true)} />
      );
    case 'finishing':
      return (
        <Screen title="회원가입" step="3 문자 확인">
          <Loading text="가입을 마무리하는 중" />
        </Screen>
      );
  }
}

/** 가입이 됐는지 알 수 없어 멈춘 화면. 사용자가 누를 때만 다시 확인한다. */
export function SignupHoldScreen({ onResume }: { onResume: () => void }) {
  return (
    <Screen title="접근 보류" footer={<Button large label="확인 재개" onPress={onResume} />}>
      <Notice
        kind="warn"
        title="가입 상태를 확인하지 못했어요"
        description="연결을 확인한 뒤 확인 재개를 눌러 주세요."
      />
    </Screen>
  );
}
