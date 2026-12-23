import { useQuery } from '@tanstack/react-query';
import { useState, type RefObject } from 'react';
import { Modal, type HostInstance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BottomSheet } from '../components/bottom-sheet';
import { BulletList } from '../components/bullet-list';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { ConsentCard, ConsentCheck } from '../components/consent-check';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { Text } from '../components/text';
import { centerShareTermsQuery, memberQueries } from '../queries/app-queries';
import { hasFailed } from '../queries/member-queries';
import { isAgreed, isChanged, setAgreed, type Consent } from '../terms/terms-consent';
import { TermsDocument } from '../terms/terms-document';

type Props = {
  visible: boolean;
  centerName: string;
  /** 서버가 약관이 바뀌었다고 해서 다시 동의받는다. */
  changed: boolean;
  busy: boolean;
  offline: boolean;
  onApply: (termId: string) => void;
  onClose: () => void;
  returnFocusRef: RefObject<HostInstance | null>;
};

/**
 * 센터에 내 정보를 제공하는 동의. 신청할 때마다 새로 받고, 누르면 바로 신청한다.
 * 글은 docs/member-app/copy.md의 C-06~C-10, F4-21~F4-25·F4-39를 따른다.
 */
export function ConsentSheet({
  visible,
  centerName,
  changed,
  busy,
  offline,
  onApply,
  onClose,
  returnFocusRef,
}: Props) {
  const [consent, setConsent] = useState<Consent>({});
  const [reading, setReading] = useState(false);
  const query = useQuery({ ...centerShareTermsQuery, enabled: visible });
  const terms = query.data;
  const failed = hasFailed(query);
  const agreed = !failed && !!terms && isAgreed(consent, terms);

  // 다시 열면 지난번 동의를 남기지 않는다.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setConsent({});
    else setReading(false);
  }
  const [wasChanged, setWasChanged] = useState(changed);
  if (changed !== wasChanged) {
    setWasChanged(changed);
    setConsent({});
  }

  const disabledReason = failed
    ? '원문을 불러온 뒤 동의할 수 있어요'
    : !agreed
      ? '정보 제공에 동의하면 신청할 수 있어요'
      : offline
        ? '연결되면 신청할 수 있어요'
        : undefined;

  return (
    <BottomSheet
      visible={visible}
      title="정보 제공 동의"
      busy={busy}
      onClose={onClose}
      returnFocusRef={returnFocusRef}
      footer={
        <>
          {failed && (
            <Button large kind="secondary" label="다시 불러오기" onPress={memberQueries.readAgain} />
          )}
          <Button
            large
            label="동의하고 신청"
            busy={busy}
            disabledReason={disabledReason}
            onPress={() => terms && onApply(terms.termId)}
          />
        </>
      }
    >
      {failed && (
        <Notice
          kind="warn"
          title="약관을 불러오지 못했어요"
          description="동의하려면 약관을 다시 불러와 주세요."
        />
      )}
      {!failed && terms && !busy && (changed || isChanged(consent, terms)) && (
        <Notice
          kind="warn"
          title="약관이 바뀌었어요"
          description="바뀐 약관을 확인하고 다시 동의해 주세요."
        />
      )}
      <Card>
        <Text weight={700}>{`${centerName}에 아래 정보를 제공해요.`}</Text>
        <BulletList twoColumns items={['이름', '휴대폰 번호', '생년월일', '성별']} />
      </Card>
      {!terms && !failed ? (
        <Loading text="약관을 불러오는 중" />
      ) : (
        <ConsentCard>
          <ConsentCheck
            label="위 정보 제공에 동의해요"
            documentName="정보 제공 동의"
            checked={agreed}
            disabled={failed || busy}
            onChange={(checked) => terms && setConsent(setAgreed(consent, [terms], checked))}
            onOpenDocument={() => setReading(true)}
          />
        </ConsentCard>
      )}
      {/* iOS는 시트 밖의 창을 함께 띄우지 못해 원문도 시트 안에서 연다. */}
      <Modal
        visible={reading && terms !== undefined}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setReading(false)}
      >
        <SafeAreaProvider>
          {terms && (
            <TermsDocument title="정보 제공 동의" terms={terms} onClose={() => setReading(false)} />
          )}
        </SafeAreaProvider>
      </Modal>
    </BottomSheet>
  );
}
