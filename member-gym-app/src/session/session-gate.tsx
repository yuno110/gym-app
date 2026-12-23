import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { Refreshing } from '../components/refreshing';
import { Screen } from '../components/screen';
import { SplashPage } from '../components/splash-page';
import { Text } from '../components/text';
import { SignupFlow, SignupHoldScreen } from '../signup/signup-flow';
import { session, useSessionState } from './current-session';
import { LoginScreen } from './login-screen';
import type { SessionState, StopReason } from './session';

type Guest = Extract<SessionState, { kind: 'signed-out' | 'signing-up' }>;

/**
 * 로그인한 회원에게만 children(앱의 모든 화면)을 그린다. 스프링 시큐리티의 필터와 같은 자리다.
 * 로그아웃하면 children이 통째로 사라지므로 뒤로 가기로 이전 화면이 열리지 않는다.
 * 글은 docs/member-app/copy.md의 F1-14~F1-33, F2-19~F2-26, F9-06, C-04·C-05·C-18·C-19를 따른다.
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
    case 'signing-up':
      return <GuestScreens state={state} />;
    case 'checking':
      return state.again ? (
        <Screen title="로그인 상태 확인">
          <Loading text="로그인 상태를 확인하는 중" />
        </Screen>
      ) : (
        <SplashPage text="로그인 상태를 확인하는 중" />
      );
    case 'hold':
      if (state.signup) return <SignupHoldScreen onResume={session.start} />;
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
    case 'checking-signup':
      return (
        <Screen title="회원가입">
          <Loading
            text={state.submitted ? '가입 결과를 확인하는 중' : '가입 상태를 확인하는 중'}
          />
        </Screen>
      );
    case 'stopped':
      return <StoppedScreen {...state} />;
  }
}

/**
 * 로그인하지 않은 동안의 화면. 가입은 인증번호를 확인한 뒤(signing-up)에도 입력을 들고 이어 가야 해서
 * 상태가 바뀌어도 같은 자리에 그린다.
 */
function GuestScreens({ state }: { state: Guest }) {
  const isSignup = state.kind === 'signed-out' && state.signup === true;
  const [signup, setSignup] = useState(isSignup);
  if (signup) return <SignupFlow onExit={() => setSignup(false)} />;
  const notice = state.kind === 'signed-out' ? state.notice : undefined;
  return <LoginScreen notice={notice} onSignup={() => setSignup(true)} />;
}

const stoppedTexts = {
  incomplete: {
    title: '가입을 마치지 않았어요',
    body: '회원가입을 약관 동의부터 다시 진행해 주세요.',
    button: '처음부터 가입하기',
  },
  restart: {
    title: '가입을 마치지 않았어요',
    body: '입력한 정보를 지우고 약관 동의부터 다시 진행해요.',
    button: '약관부터 다시 하기',
  },
  'already-member': {
    title: '이미 가입된 번호예요',
    body: '이 번호의 계정으로 로그인해 주세요.',
    button: '로그인',
  },
  'not-allowed': { title: '이 번호로는 회원가입할 수 없어요', body: undefined, button: '로그인' },
};

/** 이어 갈 수 없는 로그인을 끝내는 동안과 그 뒤의 안내. 끝나기 전에는 이동할 수 없다. */
function StoppedScreen({ reason, ended }: { reason: StopReason; ended: boolean }) {
  const { title, body, button } = stoppedTexts[reason];
  const isLogin = reason === 'incomplete';
  const waiting = isLogin
    ? '로그인 정리가 끝나면 이동할 수 있어요'
    : '인증 정리가 끝나면 이동할 수 있어요';
  return (
    <Screen
      title={title}
      footer={
        <Button
          large
          label={button}
          disabledReason={ended ? undefined : waiting}
          onPress={session.leaveStopped}
        />
      }
    >
      {(body || !ended) && (
        <Card>
          {body && <Text>{body}</Text>}
          {!ended && (
            <Refreshing
              text={isLogin ? '이 폰의 로그인을 정리하는 중' : '진행 중인 인증을 정리하는 중'}
            />
          )}
        </Card>
      )}
    </Screen>
  );
}

function EndingScreen({ title }: { title: string }) {
  return (
    <Screen title={title}>
      <Loading text="이 폰의 로그인을 정리하는 중" description="끝나면 로그인 화면으로 이동해요." />
    </Screen>
  );
}
