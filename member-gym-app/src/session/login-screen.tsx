import { useEffect, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { BrandBar, Screen } from '../components/screen';
import { TextField } from '../components/text-field';
import { session } from './current-session';
import { formatPhone, getLoginView, toPhoneNumber } from './login-form';
import type { LoginFailure } from './session';
import { useOffline } from './use-offline';

/** 로그인 화면. 회원가입과 비밀번호 찾기 버튼은 그 기능을 만드는 11단계에서 넣는다. */
export function LoginScreen({ notice }: { notice?: 'gone' | 'not-allowed' }) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const { waitSeconds, startWaiting } = useWaitSeconds();
  const { offline, recheck } = useOffline();
  const passwordField = useRef<TextInputInstance>(null);

  const view = getLoginView({ phone, password, offline, failure, waitSeconds, notice });

  const submit = async () => {
    if (busy || view.disabledReason) return;
    setBusy(true);
    setFailure(null);
    const result = await session.login(toPhoneNumber(phone), password);
    if (result?.kind === 'rejected') startWaiting(result.retryAfterSeconds ?? 0);
    setFailure(result);
    setBusy(false);
  };

  return (
    <Screen
      title="로그인"
      bar={<BrandBar />}
      footer={
        <>
          {offline && !busy && (
            <Button large kind="secondary" label="다시 시도" onPress={recheck} />
          )}
          <Button
            large
            label="로그인"
            busy={busy}
            disabledReason={view.disabledReason}
            onPress={submit}
          />
        </>
      }
    >
      {view.notice && !busy && <Notice key={view.notice.title} {...view.notice} />}
      <Card content="fields">
        <TextField
          label="휴대폰 번호"
          placeholder="010-0000-0000"
          inputMode="numeric"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="next"
          disabled={busy}
          value={phone}
          onChangeText={(text) => setPhone(formatPhone(text))}
          onSubmitEditing={() => passwordField.current?.focus()}
        />
        <TextField
          ref={passwordField}
          label="비밀번호"
          password
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          disabled={busy}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
        />
      </Card>
    </Screen>
  );
}

/** 남은 초를 센다. 앱이 뒤에 있던 시간도 맞게 끝나는 시각과 비교한다. */
function useWaitSeconds() {
  const [until, setUntil] = useState(0);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const isWaiting = waitSeconds > 0;

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(
      () => setWaitSeconds(Math.max(0, Math.ceil((until - Date.now()) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, [isWaiting, until]);

  const startWaiting = (seconds: number) => {
    setUntil(Date.now() + seconds * 1000);
    setWaitSeconds(seconds);
  };
  return { waitSeconds, startWaiting };
}
