import { useState } from 'react';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { CloseBar, Screen } from '../components/screen';
import { PasswordFields } from '../password/password-fields';
import { checkPassword } from '../password/password-rules';
import { session } from '../session/current-session';
import { useOffline } from '../session/use-offline';

type Props = {
  /** 인증한 지 10분이 지나 번호부터 다시 해야 한다. */
  onReauth: () => void;
};

/** 찾기 3. 새 비밀번호를 정한다. 바꿨거나 결과를 모르면 세션의 상태가 바뀌어 이 화면이 사라진다. */
export function NewPasswordStep({ onReauth }: Props) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [reused, setReused] = useState(false);
  const { offline, recheck } = useOffline();

  const disabledReason = offline
    ? '연결되면 비밀번호를 바꿀 수 있어요'
    : checkPassword(password, confirm).hasProblem
      ? '표시된 항목을 고쳐 주세요'
      : password === '' || confirm === ''
        ? '모든 항목을 입력해 주세요'
        : undefined;

  const submit = async () => {
    if (busy || disabledReason) return;
    setBusy(true);
    const retry = await session.resetPassword(password);
    if (retry === 'otp') return onReauth();
    setReused(retry === 'reused');
    setBusy(false);
  };

  return (
    <Screen
      title="비밀번호 찾기"
      step="새 비밀번호 정하기"
      bar={<CloseBar label="전체 취소" onPress={busy ? undefined : session.cancelReset} />}
      topKey={offline ? 'offline' : reused ? 'reused' : undefined}
      footer={
        <>
          {offline && !busy && (
            <Button large kind="secondary" label="다시 시도" onPress={recheck} />
          )}
          <Button
            large
            label="비밀번호 변경"
            busy={busy}
            disabledReason={disabledReason}
            onPress={submit}
          />
        </>
      }
    >
      {offline && !busy && (
        <Notice
          kind="warn"
          title="인터넷에 연결되어 있지 않아요"
          description="연결되면 다시 시도해 주세요."
        />
      )}
      <Card content="fields">
        <PasswordFields
          label="새 비밀번호"
          password={password}
          confirm={confirm}
          onChange={(change) => {
            if (change.password !== undefined) setPassword(change.password);
            if (change.confirm !== undefined) setConfirm(change.confirm);
            setReused(false);
          }}
          disabled={busy}
          error={reused ? '예전과 다른 비밀번호를 입력해 주세요' : undefined}
          returnKeyType="done"
          onSubmit={submit}
        />
      </Card>
    </Screen>
  );
}
