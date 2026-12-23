import { useRef, useState } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { BrandBar, Screen } from '../components/screen';
import { Text } from '../components/text';
import { TextButton } from '../components/text-button';
import { TextField } from '../components/text-field';
import { space } from '../theme/sizes';
import { session } from './current-session';
import { formatPhone, getLoginView, toPhoneNumber } from './login-form';
import type { LoginFailure } from './session';
import { useOffline } from './use-offline';
import { useSecondsUntil } from './use-seconds-until';

type Props = { notice?: 'gone' | 'not-allowed'; onReset: () => void; onSignup: () => void };

/** 로그인 화면 */
export function LoginScreen({ notice, onReset, onSignup }: Props) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [waitUntil, setWaitUntil] = useState(0);
  const waitSeconds = useSecondsUntil(waitUntil);
  const { offline, recheck } = useOffline();
  const passwordField = useRef<TextInputInstance>(null);

  const view = getLoginView({ phone, password, offline, failure, waitSeconds, notice });

  const submit = async () => {
    if (busy || view.disabledReason) return;
    setBusy(true);
    setFailure(null);
    const result = await session.login(toPhoneNumber(phone), password);
    if (result?.kind === 'rejected') {
      setWaitUntil(Date.now() + (result.retryAfterSeconds ?? 0) * 1000);
    }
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
          {!busy && (
            // 줄마다 누르는 영역이 44라서 두 줄 사이는 더 띄우지 않는다.
            <View>
              <TextButton label="비밀번호 찾기" onPress={onReset} />
              <View style={styles.signup}>
                <Text color="muted">계정이 없으신가요?</Text>
                <TextButton label="회원가입" onPress={onSignup} />
              </View>
            </View>
          )}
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

const styles = StyleSheet.create({
  signup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: space.s4,
  },
});
