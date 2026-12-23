import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';

import { CentersProvider } from '../centers/centers-provider';
import { ToastProvider } from '../components/toast';
import { queryClient } from '../queries/app-queries';
import { SessionGate } from '../session/session-gate';
import { VersionGate } from '../startup/version-gate';
import { ThemeProvider, useTheme } from '../theme/theme-provider';

// 설정 화면을 주소로 바로 열어도 그 아래에 탭 화면을 둬서 닫을 곳이 있게 한다.
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return (
    <ThemeProvider>
      <VersionGate>
        <ToastProvider>
          <SessionGate>
            <QueryClientProvider client={queryClient}>
              <CentersProvider>
                <Screens />
              </CentersProvider>
            </QueryClientProvider>
          </SessionGate>
        </ToastProvider>
      </VersionGate>
    </ThemeProvider>
  );
}

function Screens() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      {/* 개발용 화면. 배포본에서는 주소로도 열리지 않는다. */}
      <Stack.Protected guard={__DEV__}>
        <Stack.Screen name="settings/parts" />
      </Stack.Protected>
    </Stack>
  );
}
