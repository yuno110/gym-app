import * as SecureStore from 'expo-secure-store';

import type { SessionStore } from './session';

// 테마가 있는 AsyncStorage와 달리 휴대폰이 암호화하는 저장소다. 안드로이드 백업에서 빼는 일은
// app.json의 expo-secure-store 플러그인이, 아이폰에서 다른 폰으로 옮기지 않는 일은 아래 옵션이 한다.
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function readSecure<T>(key: string): Promise<T | null> {
  const text = await SecureStore.getItemAsync(key, options);
  return text === null ? null : (JSON.parse(text) as T);
}

export function writeSecure(key: string, value: object | null): Promise<void> {
  return value === null
    ? SecureStore.deleteItemAsync(key, options)
    : SecureStore.setItemAsync(key, JSON.stringify(value), options);
}

export const secureSessionStore: SessionStore = {
  readLogin: () => readSecure('session.login'),
  writeLogin: (login) => writeSecure('session.login', login),
  readEnding: () => readSecure('session.ending'),
  writeEnding: (ending) => writeSecure('session.ending', ending),
  readWithdrawal: () => readSecure('session.withdrawal'),
  writeWithdrawal: (withdrawal) => writeSecure('session.withdrawal', withdrawal),
};
