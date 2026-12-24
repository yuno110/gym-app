import { focusManager } from '@tanstack/react-query';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { AppState } from 'react-native';

import { parseBaseUrl } from '../api/base-url';
import * as centersApi from '../api/centers';
import * as classesApi from '../api/classes';
import * as inboxApi from '../api/inbox';
import * as noticesApi from '../api/notices';
import * as profileApi from '../api/profile';
import { session } from '../session/current-session';
import { isOffline } from '../session/use-offline';
import { createMemberQueries, createQueryClient } from './member-queries';
import { createCenterShareTermsQuery, createSignupTermsQuery, createTermsQuery } from './terms-query';

/** 앱에서 하나만 쓰는 조회 보관소 */
export const queryClient = createQueryClient();

export const memberQueries = createMemberQueries({
  client: queryClient,
  call: session.call,
  allowRenewal: session.allowRenewal,
  confirmMember: session.confirmMember,
  api: { ...centersApi, ...classesApi, ...inboxApi, ...noticesApi, ...profileApi },
});

const termsBaseUrl = parseBaseUrl(
  process.env.EXPO_PUBLIC_TERMS_BASE_URL,
  'EXPO_PUBLIC_TERMS_BASE_URL',
  8790,
);

/** 가입 약관(W). 로그인하지 않고 읽는다. */
export const signupTermsQuery = createSignupTermsQuery(termsBaseUrl);

/** 앱 정보에서 보는 원문(W) */
export const termsQuery = (kind: 'service' | 'privacy') => createTermsQuery(termsBaseUrl, kind);

/** 센터에 정보를 제공하는 동의의 약관(W) */
export const centerShareTermsQuery = createCenterShareTermsQuery(termsBaseUrl);

// 로그아웃하거나 로그인이 끝나면 받아 둔 것을 모두 지운다. 약관은 회원의 것이 아니라 남긴다.
session.subscribe(() => {
  if (session.getState().kind !== 'signed-in') {
    queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'terms' });
  }
});

// 앱으로 돌아오거나 망이 바뀌면 지금 화면에 붙어 있는 조회만 다시 읽는다.
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (state) => {
    // inactive는 아이폰에서 알림 센터를 잠깐 내렸을 때라 떠난 것으로 보지 않는다.
    if (state !== 'inactive') setFocused(state === 'active');
  });
  return () => subscription.remove();
});
focusManager.subscribe((focused) => {
  if (focused) memberQueries.readAgain();
});

const showNetwork = (state: NetworkState) =>
  memberQueries.setNetwork(isOffline(state) ? null : (state.type ?? 'UNKNOWN'));
// 알림은 바뀔 때만 온다. 끊긴 채로 앱을 켰을 때도 알 수 있게 처음 한 번은 직접 묻는다.
getNetworkStateAsync().then(showNetwork).catch(() => {});
addNetworkStateListener(showNetwork);
