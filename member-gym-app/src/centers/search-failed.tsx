import { Button } from '../components/button';
import { EmptyState } from '../components/empty-state';
import { memberQueries } from '../queries/app-queries';

/** 05를 읽지 못했다. 검색과 상세가 함께 쓴다. */
export function SearchFailed() {
  return (
    <EmptyState
      icon="cloudOff"
      title="센터 목록을 불러오지 못했어요"
      description="연결을 확인한 뒤 다시 시도해 주세요."
      action={<Button kind="secondary" label="다시 시도" onPress={memberQueries.readAgain} />}
    />
  );
}
