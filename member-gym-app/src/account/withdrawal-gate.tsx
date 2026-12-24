import { Button } from '../components/button';
import { Notice } from '../components/notice';
import { Screen } from '../components/screen';
import { session } from '../session/current-session';
import type { SessionState } from '../session/session';
import { useBack } from '../session/use-back';
import { useOffline } from '../session/use-offline';
import { useOnReconnect } from '../session/use-on-reconnect';
import { PasswordScreen } from './password-screen';
import { WithdrawingScreen } from './withdrawing-screen';

type Props = {
  state: Extract<
    SessionState,
    { kind: 'withdrawing' | 'withdrawal-unknown' | 'withdrawal-reauth' | 'withdrawn' }
  >;
};

const stay = () => {};

/**
 * 탈퇴를 보낸 뒤의 화면. 회원 화면 밖(session-gate.tsx)에서 그려서 뒤로 가도 옛 화면이 열리지 않고,
 * 앱을 껐다 켜도 이어진다. 글은 docs/member-app/copy.md의 F9-20~F9-27을 따른다.
 */
export function WithdrawalGate({ state }: Props) {
  useBack(state.kind === 'withdrawing' || state.kind === 'withdrawal-unknown' ? stay : undefined);
  switch (state.kind) {
    case 'withdrawing':
      return <WithdrawingScreen />;
    case 'withdrawal-unknown':
      return <UnknownScreen repeat={state.repeat} />;
    case 'withdrawal-reauth':
      return (
        <PasswordScreen
          purpose="withdraw"
          expired
          onPassed={session.withdraw}
          onBack={session.cancelWithdrawal}
        />
      );
    case 'withdrawn':
      return (
        <Screen
          title="서비스 탈퇴"
          footer={<Button large label="확인" onPress={session.leaveWithdrawn} />}
        >
          <Notice
            kind="ok"
            title="탈퇴가 완료됐어요"
            description="모든 폰에서 로그인이 끝났어요."
          />
        </Screen>
      );
  }
}

/** 처리됐는지 모를 때. 연결이 돌아오면 저절로 한 번 확인하고, 버튼으로도 확인할 수 있다. */
function UnknownScreen({ repeat }: { repeat: boolean }) {
  const { offline } = useOffline();
  useOnReconnect(offline, session.recheckWithdrawal);
  return (
    <Screen
      title="서비스 탈퇴"
      footer={
        <Button
          large
          label="다시 확인"
          disabledReason={offline ? '연결되면 확인할 수 있어요' : undefined}
          onPress={session.recheckWithdrawal}
        />
      }
    >
      <Notice
        kind="warn"
        title="탈퇴가 처리됐는지 아직 알 수 없어요"
        description={
          repeat
            ? '다시 탈퇴하지 말고 잠시 뒤에 다시 확인해 주세요. 계속되면 운영팀에 문의해 주세요.'
            : '다시 탈퇴하지 말고 잠시 뒤에 다시 확인해 주세요.'
        }
      />
    </Screen>
  );
}
