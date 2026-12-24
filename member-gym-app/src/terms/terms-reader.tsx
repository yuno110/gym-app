import { useQuery } from '@tanstack/react-query';

import { Button } from '../components/button';
import { EmptyState } from '../components/empty-state';
import { Loading } from '../components/loading';
import { CloseBar, Screen } from '../components/screen';
import { memberQueries, termsQuery } from '../queries/app-queries';
import { hasFailed } from '../queries/member-queries';
import { TermsDocument } from './terms-document';

const titles = { service: '이용약관', privacy: '개인정보처리방침' };

type Props = { kind: 'service' | 'privacy'; onClose: () => void };

/** 동의를 받지 않고 원문만 보여 주는 화면. 앱 정보에서 연다. */
export function TermsReader({ kind, onClose }: Props) {
  const options = termsQuery(kind);
  const query = useQuery(options);
  if (query.data) {
    return <TermsDocument title={titles[kind]} terms={query.data} onClose={onClose} />;
  }
  return (
    <Screen title={titles[kind]} bar={<CloseBar onPress={onClose} />}>
      {hasFailed(query) ? (
        <EmptyState
          icon="cloudOff"
          title="약관을 불러오지 못했어요"
          description="연결을 확인한 뒤 다시 시도해 주세요."
          action={
            <Button
              kind="secondary"
              label="다시 불러오기"
              onPress={() => memberQueries.readPart(options.queryKey)}
            />
          }
        />
      ) : (
        <Loading text="약관을 불러오는 중" />
      )}
    </Screen>
  );
}
