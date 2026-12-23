import type { Terms } from '../api/terms';

/** 약관 종류별로 동의한 원문의 ID. 원문이 바뀌면 ID가 달라져 저절로 동의하지 않은 것이 된다. */
export type Consent = Partial<Record<Terms['kind'], string>>;

/** 서버에 보내는 순서: 이용약관, 개인정보 수집 동의 */
export type TermIds = [string, string];

export const isAgreed = (consent: Consent, { kind, termId }: Terms) => consent[kind] === termId;

/** 동의한 적이 있는 약관의 원문이 그 뒤에 바뀌었는지 */
export const isChanged = (consent: Consent, { kind, termId }: Terms) =>
  consent[kind] !== undefined && consent[kind] !== termId;

export function setAgreed(consent: Consent, terms: Terms[], agreed: boolean): Consent {
  return {
    ...consent,
    ...Object.fromEntries(terms.map(({ kind, termId }) => [kind, agreed ? termId : undefined])),
  };
}
