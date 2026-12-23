import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
} from 'react-native';

import { getAppVersion } from '../api/app-version';
import { getBuildNumber } from './build-number';
import { checkVersion, type VersionCheck } from './version-check';

async function runCheck(): Promise<VersionCheck> {
  const result = await getAppVersion(Platform.OS === 'ios' ? 'ios' : 'android');
  return checkVersion(getBuildNumber(), result);
}

/**
 * 버전 확인을 통과해야 children(앱의 모든 화면)을 그린다.
 * 통과 전에는 뒤에 다른 화면이 없으므로 뒤로 가기로 우회할 수 없다.
 * 글은 docs/member-app/copy.md의 F1-01~F1-13과 C-01을 그대로 쓴다.
 */
export function VersionGate({ children }: { children: ReactNode }) {
  const [check, setCheck] = useState<VersionCheck | { kind: 'checking' }>({ kind: 'checking' });
  const recheck = () => setCheck({ kind: 'checking' });

  useEffect(() => {
    if (check.kind !== 'checking') return;
    let ignore = false;
    runCheck().then((next) => {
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
      return (
        <Page title="gym-app">
          <ActivityIndicator />
          <Body>버전을 확인하는 중</Body>
        </Page>
      );
    case 'blocked':
      return (
        <Page title="업데이트가 필요해요">
          <Body>지금 버전으로는 이용할 수 없어요</Body>
          <Body>스토어에서 최신 버전으로 업데이트해 주세요.</Body>
          <Body>지금 버전 {check.build}</Body>
          <Body>최소 지원 버전 {check.minimumBuild}</Body>
          <Button label="스토어로 이동" onPress={() => openStore(check.storeUrl)} />
          <Button label="다시 확인" onPress={recheck} />
        </Page>
      );
    case 'suggested':
      return (
        <Page title="새 버전이 있어요">
          <Body>업데이트하면 최신 기능을 쓸 수 있어요</Body>
          <Body>지금 버전으로도 계속 이용할 수 있어요.</Body>
          <Button label="스토어로 이동" onPress={() => openStore(check.storeUrl)} />
          <Button label="나중에 하기" onPress={() => setCheck({ kind: 'passed' })} />
        </Page>
      );
    case 'failed':
      return (
        <Page title="앱 버전을 확인하지 못했어요">
          <Body>연결을 확인한 뒤 다시 시도해 주세요.</Body>
          <Button label="다시 시도" onPress={recheck} />
        </Page>
      );
  }
}

function openStore(storeUrl: string) {
  Linking.openURL(storeUrl).catch(() => console.warn('스토어 주소를 열지 못했어요.'));
}

// 아래 부품은 임시다. 색과 배치는 테마와 공통 부품을 만들 때 바꾼다.
function useColors() {
  const isDark = useColorScheme() === 'dark';
  return isDark
    ? { background: '#111111', text: '#FFFFFF' }
    : { background: '#FFFFFF', text: '#111111' };
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.page}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {title}
      </Text>
      {children}
    </ScrollView>
  );
}

function Body({ children }: { children: ReactNode }) {
  return <Text style={[styles.body, { color: useColors().text }]}>{children}</Text>;
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.button, { borderColor: colors.text }]}
    >
      <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  body: {
    fontSize: 16,
    textAlign: 'center',
  },
  button: {
    alignSelf: 'stretch',
    minHeight: 48,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 16,
  },
});
