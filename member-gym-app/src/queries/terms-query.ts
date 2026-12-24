import { queryOptions } from '@tanstack/react-query';

import { readTerms, type Terms, type TermsKind } from '../api/terms';
import { ReadError } from './member-queries';

/**
 * 가입 약관 두 건. 둘 다 맞아야 성공이다. 끊겼을 때 저절로 다시 읽는 규칙은 회원 조회와 같고,
 * 원문이 어긋났을 때는 되풀이하지 않고 화면의 "다시 불러오기"를 기다린다.
 */
export const createSignupTermsQuery = (baseUrl: string) =>
  queryOptions({
    queryKey: ['terms', 'signup'],
    queryFn: ({ signal }) =>
      Promise.all([read(baseUrl, 'service', signal), read(baseUrl, 'privacy', signal)]),
  });

/** 앱 정보에서 보는 원문 한 건 */
export const createTermsQuery = (baseUrl: string, kind: 'service' | 'privacy') =>
  queryOptions({
    queryKey: ['terms', kind],
    queryFn: ({ signal }) => read(baseUrl, kind, signal),
  });

/** 센터 정보 제공 동의(center_share) 한 건 */
export const createCenterShareTermsQuery = (baseUrl: string) =>
  queryOptions({
    queryKey: ['terms', 'center-share'],
    queryFn: ({ signal }) => read(baseUrl, 'center_share', signal),
  });

async function read(baseUrl: string, kind: TermsKind, signal: AbortSignal): Promise<Terms> {
  const result = await readTerms(baseUrl, kind, signal);
  if (result.kind === 'success') return result.data;
  throw new ReadError(result, result.kind === 'no-response' ? result.reason : undefined);
}
