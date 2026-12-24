import { useRouter } from 'expo-router';
import { useState } from 'react';

import { changePhone } from '../api/auth';
import type { LoginOwner } from '../api/auth-tokens';
import { Button } from '../components/button';
import { Notice } from '../components/notice';
import { BackBar, Screen } from '../components/screen';
import { OtpScreen } from '../otp/otp-screen';
import type { RequestResult } from '../otp/otp-view';
import { useOtp } from '../otp/use-otp';
import { memberQueries } from '../queries/app-queries';
import { session } from '../session/current-session';
import { toPhoneNumber } from '../session/login-form';
import { useBack } from '../session/use-back';
import { useOffline } from '../session/use-offline';
import { useOnReconnect } from '../session/use-on-reconnect';
import { NewPhoneStep } from './new-phone-step';
import { PasswordScreen } from './password-screen';
import { createPhoneChange, type PhoneChange, type PhoneChangeResult } from './phone-change';

type Step =
  | 'password'
  | 'phone'
  | 'otp'
  /** 바뀌었는지 모른다. */
  | 'unknown'
  /** 서버 오류로 바뀌지 않았다. */
  | 'failed';

/** 결과를 모르는 변경. lost는 A6의 답을 잃었는지다. */
type Unsettled = { change: PhoneChange; lost: boolean };

type Props = {
  owner: LoginOwner;
  /** 지금 번호. 흐름을 연 순간의 값을 끝까지 쓴다. */
  phone: string;
};

/**
 * 번호 변경의 순서: 비밀번호 확인 → 새 번호 → 문자 확인. 입력은 메모리에만 있다. 결과 판정은
 * phone-change.ts가 맡는다. 글은 docs/member-app/copy.md의 F7-15~F7-28, F7-53~F7-64와 K08이다.
 */
export function PhoneChangeFlow({ owner, phone: currentPhone }: Props) {
  const router = useRouter();
  const [from] = useState(currentPhone);
  const [step, setStep] = useState<Step>('password');
  const [expired, setExpired] = useState(false);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<'sending' | 'verifying' | null>(null);
  const [result, setResult] = useState<RequestResult | null>(null);
  const [unsettled, setUnsettled] = useState<Unsettled | null>(null);
  const otp = useOtp('change_phone');
  const [phoneChange] = useState(() =>
    createPhoneChange({
      send: (to, code) => session.call((accessToken) => changePhone(accessToken, to, code)),
      readPhone: async () => (await memberQueries.readProfile(owner))?.phone ?? null,
    }),
  );

  const close = () => router.back();
  const toPhone = () => setStep('phone');
  // 결과를 모르는 채로 나가면 로그인 정보가 번호를 다시 읽어 보인다.
  const toAccount = () => router.dismissTo('/settings/account');
  const goBack = { password: close, phone: close, otp: toPhone, unknown: toAccount, failed: toPhone };
  // 비밀번호 화면은 뒤로 가기를 스스로 다룬다.
  useBack(step === 'password' ? undefined : busy ? () => {} : goBack[step]);

  const { offline } = useOffline();
  useOnReconnect(offline, () => {
    if (step === 'unknown') void checkAgain();
  });

  function askPassword() {
    setExpired(true);
    setResult(null);
    setStep('password');
  }

  /** 01 → A1. again은 같은 번호로 다시 받는 것이다. */
  async function requestCode(again: boolean) {
    if (busy) return;
    setBusy('sending');
    setResult(null);
    const outcome = again ? await otp.resend() : await otp.start(phone);
    setBusy(null);
    if (outcome === 'reauth') askPassword();
    else if (outcome === 'sent') setStep('otp');
    else if (outcome === 'taken' || (!again && outcome !== 'limited')) {
      setResult(outcome);
      setStep('phone');
    }
  }

  async function settle(change: PhoneChange, work: Promise<PhoneChangeResult>) {
    setBusy('verifying');
    // 확인하는 동안은 문자 확인 화면을 잠근 채로 둔다.
    setStep('otp');
    const settled = await work;
    setBusy(null);
    switch (settled.kind) {
      case 'changed':
        return router.dismissTo({ pathname: '/settings/account', params: { phone: 'changed' } });
      case 'other-device':
        return router.dismissTo({ pathname: '/settings/phone', params: { other: 'yes' } });
      case 'failed':
        return setStep('failed');
      case 'unknown':
        setUnsettled({ change, lost: settled.lost });
        return setStep('unknown');
      case 'reauth':
        return askPassword();
      case 'taken':
        setResult('taken');
        return setStep('phone');
      case 'code':
        otp.explain(settled.failure, false);
    }
  }

  async function verify() {
    if (busy) return;
    const { code, validUntil } = otp;
    const change = { from, to: toPhoneNumber(otp.phone), code, validUntil };
    await settle(change, phoneChange.submit(change));
  }

  async function checkAgain() {
    if (busy || !unsettled) return;
    const { change, lost } = unsettled;
    await settle(change, phoneChange.check(change, lost));
  }

  switch (step) {
    case 'password':
      return (
        <PasswordScreen
          purpose="phone"
          expired={expired}
          onPassed={() => {
            setStep('phone');
            return true;
          }}
          onBack={close}
        />
      );
    case 'phone':
      return (
        <NewPhoneStep
          phone={phone}
          onChange={(next) => {
            setPhone(next);
            setResult(null);
          }}
          busy={busy !== null}
          result={result}
          limitedSeconds={otp.limited ? otp.waitSeconds : 0}
          onRequest={() => requestCode(false)}
          onBack={close}
        />
      );
    case 'otp':
      return (
        <OtpScreen
          title="문자 확인"
          otp={otp}
          busy={busy}
          onVerify={verify}
          onResend={() => requestCode(true)}
          onChangePhone={toPhone}
        />
      );
    case 'unknown':
      return (
        <Screen
          title="문자 확인"
          bar={<BackBar onPress={toAccount} />}
          footer={
            <Button
              large
              label="결과 확인"
              disabledReason={offline ? '연결되면 확인할 수 있어요' : undefined}
              onPress={checkAgain}
            />
          }
        >
          <Notice
            kind="warn"
            title="번호 변경 결과 확인 중"
            description="번호가 바뀌었는지 아직 알 수 없어요. 다시 바꾸지 말고 결과 확인을 눌러 주세요."
          />
        </Screen>
      );
    case 'failed':
      return (
        <Screen
          title="문자 확인"
          bar={<BackBar onPress={toPhone} />}
          footer={<Button large label="다시 시도" onPress={() => setStep('otp')} />}
        >
          <Notice
            kind="warn"
            title="번호를 바꾸지 못했어요"
            description="지금 번호는 그대로예요. 잠시 뒤에 다시 시도해 주세요."
          />
        </Screen>
      );
  }
}
