import { Button } from '../components/button';
import { EmptyState } from '../components/empty-state';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { memberQueries } from '../queries/app-queries';
import type { NoBody } from './center-view';

type FailedProps = {
  title: string;
  /** 이 자리만 다시 읽을 때. 없으면 화면에 보이는 것을 모두 다시 읽는다. */
  onRetry?: () => void;
};

/** 조회에 실패한 자리. 글은 docs/member-app/copy.md의 C-01을 따른다. */
export function ReadFailed({ title, onRetry = memberQueries.readAgain }: FailedProps) {
  return (
    <EmptyState
      icon="cloudOff"
      title={title}
      description="연결을 확인한 뒤 다시 시도해 주세요."
      action={<Button kind="secondary" label="다시 시도" onPress={onRetry} />}
    />
  );
}

type Props = {
  kind: NoBody;
  /** 처음 읽는 중의 글 */
  loading: string;
  /** 읽지 못했을 때의 제목 */
  failed: string;
  onRetry?: () => void;
};

/** 센터 안의 내용을 아직 보일 수 없을 때 그 자리에 두는 것. 네 탭이 함께 쓴다. */
export function ReadBody({ kind, loading, failed, onRetry }: Props) {
  if (kind === 'loading') return <Loading text={loading} />;
  if (kind === 'failed') return <ReadFailed title={failed} onRetry={onRetry} />;
  if (kind === 'centers-failed') {
    return <ReadFailed title="센터 정보를 확인하지 못했어요" onRetry={onRetry} />;
  }
  return (
    <>
      <Notice
        kind="warn"
        title="이 센터를 이용할 수 없어요"
        description="내 센터 정보를 다시 불러오고 있어요."
      />
      <Loading text="센터를 확인하는 중" />
    </>
  );
}
