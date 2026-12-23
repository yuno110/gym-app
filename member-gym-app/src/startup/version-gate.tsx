import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { getAppVersion } from '../api/app-version';
import { Button } from '../components/button';
import { Card, LabelValue } from '../components/card';
import { EmptyState } from '../components/empty-state';
import { Notice } from '../components/notice';
import { Screen } from '../components/screen';
import { SplashPage } from '../components/splash-page';
import { getBuildNumber } from './build-number';
import { runVersionCheck, type VersionCheck } from './version-check';

/**
 * 버전 확인을 통과해야 children(앱의 모든 화면)을 그린다.
 * 통과 전에는 뒤에 다른 화면이 없으므로 뒤로 가기로 우회할 수 없다.
 * 글은 docs/member-app/copy.md의 F1-01~F1-13과 C-01, 모양은 flows/flow-1-start.html을 따른다.
 */
export function VersionGate({ children }: { children: ReactNode }) {
  const [check, setCheck] = useState<VersionCheck | { kind: 'checking' }>({ kind: 'checking' });
  const recheck = () => setCheck({ kind: 'checking' });

  useEffect(() => {
    if (check.kind !== 'checking') return;
    let ignore = false;
    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    runVersionCheck(getBuildNumber, () => getAppVersion(platform)).then((next) => {
      if (!ignore) setCheck(next);
    });
    return () => {
      ignore = true;
    };
  }, [check.kind]);

  // 차단 화면에서 스토어에 다녀오면 다시 확인한다.
  useEffect(() => {
    if (check.kind !== 'blocked') return;
    let wasInBackground = false;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') wasInBackground = true;
      if (state === 'active' && wasInBackground) setCheck({ kind: 'checking' });
    });
    return () => subscription.remove();
  }, [check.kind]);

  switch (check.kind) {
    case 'passed':
      return children;
    case 'checking':
      return <SplashPage text="버전을 확인하는 중" />;
    case 'blocked':
      return (
        <Screen
          title="업데이트가 필요해요"
          footer={
            <>
              <Button large label="스토어로 이동" onPress={() => openStore(check.storeUrl)} />
              <Button large kind="secondary" label="다시 확인" onPress={recheck} />
            </>
          }
        >
          <Notice
            kind="warn"
            title="지금 버전으로는 이용할 수 없어요"
            description="스토어에서 최신 버전으로 업데이트해 주세요."
          />
          <Card content="values">
            <LabelValue label="지금 버전" value={String(check.build)} />
            <LabelValue label="최소 지원 버전" value={String(check.minimumBuild)} />
          </Card>
        </Screen>
      );
    case 'suggested':
      return (
        <Screen
          title="새 버전이 있어요"
          footer={
            <>
              <Button large label="스토어로 이동" onPress={() => openStore(check.storeUrl)} />
              <Button
                large
                kind="secondary"
                label="나중에 하기"
                onPress={() => setCheck({ kind: 'passed' })}
              />
            </>
          }
        >
          <Notice
            kind="info"
            title="업데이트하면 최신 기능을 쓸 수 있어요"
            description="지금 버전으로도 계속 이용할 수 있어요."
          />
        </Screen>
      );
    case 'failed':
      return (
        <Screen
          title="일시 오류"
          footer={<Button large label="다시 시도" onPress={recheck} />}
        >
          <EmptyState
            icon="cloudOff"
            title="앱 버전을 확인하지 못했어요"
            description="연결을 확인한 뒤 다시 시도해 주세요."
          />
        </Screen>
      );
  }
}

function openStore(storeUrl: string) {
  Linking.openURL(storeUrl).catch(() => console.warn('스토어 주소를 열지 못했어요.'));
}
