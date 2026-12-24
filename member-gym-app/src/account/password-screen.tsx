import { useState } from 'react';

import { checkPassword } from '../api/auth';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { BackBar, Screen } from '../components/screen';
import { TextField } from '../components/text-field';
import { session } from '../session/current-session';
import type { LoginFailure } from '../session/session';
import { useBack } from '../session/use-back';
import { useOffline } from '../session/use-offline';
import { useSecondsUntil } from '../session/use-seconds-until';
import { getPasswordView, passwordTexts, type PasswordPurpose } from './password-view';
import { WithdrawingScreen } from './withdrawing-screen';

type Props = {
  purpose: PasswordPurpose;
  /** 전에 확인한 지 오래돼 다시 확인한다. */
  expired: boolean;
  /** 비밀번호가 맞으면 이어서 할 일. 통신에 실패해 시작하지 못했으면 false를 돌려준다. */
  onPassed: () => Promise<boolean> | boolean;
  onBack: () => void;
};

/** 지금 비밀번호를 다시 확인하는 화면. 번호 변경과 탈퇴가 함께 쓴다. 비밀번호는 메모리에만 있다. */
export function PasswordScreen({ purpose, expired, onPassed, onBack }: Props) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const waitSeconds = useSecondsUntil(lockedUntil);
  const { offline } = useOffline();
  useBack(busy ? () => {} : onBack);

  const view = getPasswordView({ purpose, password, offline, expired, failure, waitSeconds });
  const { lead, button } = passwordTexts[purpose];

  async function submit() {
    if (busy || view.disabledReason) return;
    setBusy(true);
    setFailure(null);
    const result = await session.call((accessToken) => checkPassword(accessToken, password));
    // 로그인이 끝났으면 이 화면도 곧 사라진다.
    if (result.kind === 'dropped') return;
    if (result.kind === 'success') {
      if (!(await onPassed())) setFailure({ kind: 'no-response', reason: 'network' });
    } else {
      if (result.kind === 'rejected') {
        if (result.code === 'INVALID_INPUT' || result.status === 429) setPassword('');
        setLockedUntil(Date.now() + (result.retryAfterSeconds ?? 0) * 1000);
      }
      setFailure(result);
    }
    setBusy(false);
  }

  // 비밀번호가 맞으면 멈추지 않고 탈퇴를 보내므로 확인하는 동안도 같은 모습이다.
  if (busy && purpose === 'withdraw') return <WithdrawingScreen />;
  return (
    <Screen
      title="비밀번호 확인"
      lead={lead}
      bar={<BackBar onPress={busy ? undefined : onBack} />}
      notice={view.notice && !busy && <Notice key={view.notice.title} {...view.notice} />}
      topKey={view.notice?.title}
      footer={
        <Button
          large
          kind={purpose === 'withdraw' ? 'secondary' : 'primary'}
          label={button}
          busy={busy}
          disabledReason={view.disabledReason}
          onPress={submit}
        />
      }
    >
      <Card content="fields">
        <TextField
          label="비밀번호"
          password
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          disabled={busy}
          error={busy ? undefined : view.error}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setFailure(null);
          }}
          onSubmitEditing={submit}
        />
      </Card>
    </Screen>
  );
}
