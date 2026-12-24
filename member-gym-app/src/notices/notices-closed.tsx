import type { Center } from '../centers/center-view';
import { PhoneButton } from '../centers/phone-button';
import { EmptyState } from '../components/empty-state';

/** 센터가 공지를 닫은 동안의 공지사항 탭과 상세. 글은 docs/member-app/copy.md의 F14-11, F14-12, F14-26을 따른다. */
export function NoticesClosed({ center }: { center: Center }) {
  return (
    <EmptyState
      icon="tabNotice"
      title="지금은 공지사항을 볼 수 없어요"
      description="궁금한 점은 센터에 문의해 주세요."
      action={<PhoneButton phone={center.phone} label="센터에 전화 걸기" />}
    />
  );
}
