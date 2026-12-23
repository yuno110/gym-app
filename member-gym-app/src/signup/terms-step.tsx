import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import type { Terms } from '../api/terms';
import { Button } from '../components/button';
import { ConsentCard, ConsentCheck } from '../components/consent-check';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { CloseBar, Screen } from '../components/screen';
import { memberQueries, queryClient, signupTermsQuery } from '../queries/app-queries';
import { hasFailed } from '../queries/member-queries';
import { useBack } from '../session/use-back';
import { isAgreed, isChanged, setAgreed, type Consent, type TermIds } from '../terms/terms-consent';
import { TermsDocument } from '../terms/terms-document';

const names: Record<Terms['kind'], string> = {
  service: '이용약관',
  privacy: '개인정보 수집 동의',
  center_share: '',
};

type Props = {
  consent: Consent;
  onChangeConsent: (consent: Consent) => void;
  /** 서버가 약관이 바뀌었다고 해서 다시 동의받는다. */
  changed: boolean;
  onNext: (termIds: TermIds) => void;
  /** 다시 동의받는 중에는 없다. */
  onCancel?: () => void;
};

/** 가입 1. 약관을 읽어 원문을 보이고 필수 동의를 받는다. 끊기면 저절로 다시 읽는다. */
export function TermsStep({ consent, onChangeConsent, changed, onNext, onCancel }: Props) {
  // 로그인하기 전이라 QueryClientProvider 밖이다. 보관소를 직접 준다.
  const query = useQuery(signupTermsQuery, queryClient);
  const [opened, setOpened] = useState<Terms | null>(null);
  useBack(opened ? () => setOpened(null) : onCancel);

  const terms = query.data;
  // 동의한 뒤에 원문이 바뀌었다. 옛 동의는 ID가 달라 저절로 풀린다.
  const replaced = terms?.some((item) => isChanged(consent, item));

  if (opened) {
    return (
      <TermsDocument title={names[opened.kind]} terms={opened} onClose={() => setOpened(null)} />
    );
  }

  const failed = hasFailed(query);
  const isAllAgreed = !failed && !!terms && terms.every((item) => isAgreed(consent, item));

  return (
    <Screen
      title="회원가입"
      step="1 약관 보기"
      lead={terms || failed ? '이용하려면 아래 약관에 동의해 주세요.' : undefined}
      bar={<CloseBar label="전체 취소" onPress={onCancel} />}
      notice={
        failed ? (
          <Notice
            kind="warn"
            title="약관을 불러오지 못했어요"
            description="동의하려면 약관을 다시 불러와 주세요."
          />
        ) : (
          terms &&
          (changed || replaced) && (
            <Notice
              kind="warn"
              title="약관이 바뀌었어요"
              description="바뀐 약관을 확인하고 다시 동의해 주세요."
            />
          )
        )
      }
      footer={
        <>
          {failed && (
            <Button
              large
              kind="secondary"
              label="다시 불러오기"
              onPress={memberQueries.readAgain}
            />
          )}
          <Button
            large
            label="다음"
            disabledReason={isAllAgreed ? undefined : '필수 약관에 모두 동의해 주세요'}
            onPress={() => terms && onNext([terms[0].termId, terms[1].termId])}
          />
        </>
      }
    >
      {!terms && !failed ? (
        <Loading text="약관을 불러오는 중" />
      ) : (
        <ConsentCard>
          <ConsentCheck
            all
            label="전체 선택"
            checked={isAllAgreed}
            disabled={failed}
            onChange={(agreed) => onChangeConsent(setAgreed(consent, terms ?? [], agreed))}
          />
          {(['service', 'privacy'] as const).map((kind) => {
            const item = terms?.find((row) => row.kind === kind);
            return (
              <ConsentCheck
                key={kind}
                label={names[kind]}
                checked={!failed && !!item && isAgreed(consent, item)}
                disabled={failed || !item}
                onChange={(agreed) => item && onChangeConsent(setAgreed(consent, [item], agreed))}
                onOpenDocument={() => item && setOpened(item)}
              />
            );
          })}
        </ConsentCard>
      )}
    </Screen>
  );
}
