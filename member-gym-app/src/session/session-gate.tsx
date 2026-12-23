import { useEffect, type ReactNode } from 'react';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { Refreshing } from '../components/refreshing';
import { Screen } from '../components/screen';
import { SplashPage } from '../components/splash-page';
import { Text } from '../components/text';
import { session, useSessionState } from './current-session';
import { LoginScreen } from './login-screen';

/**
 * 로그인한 회원에게만 children(앱의 모든 화면)을 그린다. 스프링 시큐리티의 필터와 같은 자리다.
 * 로그아웃하면 children이 통째로 사라지므로 뒤로 가기로 이전 화면이 열리지 않는다.
 * 글은 docs/member-app/copy.md의 F1-14~F1-33, F9-06, C-04·C-05를 따른다.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const state = useSessionState();

  useEffect(() => {
    session.start();
  }, []);

  switch (state.kind) {
    case 'signed-in':
      return children;
    case 'signed-out':
      return <LoginScreen notice={state.notice} />;
    case 'checking':
      return state.again ? (
        <Screen title="로그인 상태 확인">
          <Loading text="로그인 상태를 확인하는 중" />
        </Screen>
      ) : (
        <SplashPage text="로그인 상태를 확인하는 중" />
      );
    case 'hold':
      return (
        <Screen
          title="접근 보류"
          footer={<Button large label="확인 재개" onPress={session.start} />}
        >
          <Notice
            kind="warn"
            title="로그인 상태를 확인하지 못했어요"
            description="저장된 정보는 그대로 있어요. 연결을 확인한 뒤 확인 재개를 눌러 주세요."
          />
        </Screen>
      );
    case 'ending-resume':
      return <EndingScreen title="이전 로그인을 정리하고 있어요" />;
    case 'logging-out':
      return <EndingScreen title="로그아웃하고 있어요" />;
    case 'incomplete':
      return (
        <Screen
          title="가입을 마치지 않았어요"
          footer={
            <Button
              large
              label="처음부터 가입하기"
              disabledReason={state.ended ? undefined : '로그인 정리가 끝나면 이동할 수 있어요'}
              // 회원가입 화면이 생기는 11단계 전에는 로그인 화면으로 간다.
              onPress={session.leaveIncomplete}
            />
          }
        >
          <Card>
            <Text>회원가입을 약관 동의부터 다시 진행해 주세요.</Text>
            {!state.ended && <Refreshing text="이 폰의 로그인을 정리하는 중" />}
          </Card>
        </Screen>
      );
  }
}

function EndingScreen({ title }: { title: string }) {
  return (
    <Screen title={title}>
      <Loading text="이 폰의 로그인을 정리하는 중" description="끝나면 로그인 화면으로 이동해요." />
    </Screen>
  );
}
