import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { VersionGate } from '../startup/version-gate';

export default function RootLayout() {
  return (
    <>
      <VersionGate>
        <Stack screenOptions={{ headerShown: false }} />
      </VersionGate>
      <StatusBar style="auto" />
    </>
  );
}
