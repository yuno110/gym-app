import type { AnnouncementDetail } from '../../../contracts/generated/member';
import { getBody, type NoBody, type ReadState } from '../centers/center-view';
import {
  hasFailed,
  NOTICE_CHECKING,
  NOTICE_DELETED,
  NOTICE_DENIED,
  NOTICES_CLOSED,
  type NoticeRead,
} from '../queries/member-queries';

/**
 * 공지 상세의 본문. checking은 볼 수 없다는 답을 받아 까닭을 확인하는 중이고, unconfirmed는 그 확인에
 * 실패한 것이다. 둘 다 전에 받은 내용을 보이지 않는다.
 */
export type NoticeView =
  | { kind: NoBody | 'checking' | 'unconfirmed' | 'denied' | 'deleted' | 'closed' }
  | { kind: 'ready'; data: AnnouncementDetail };

/** 27의 결과와 내 센터 목록(09)의 상태로 본문을 정한다. */
export function getNoticeView(
  read: ReadState & { data?: NoticeRead },
  centers: ReadState,
): NoticeView {
  const { data } = read;
  if (data === NOTICE_CHECKING) return { kind: hasFailed(read) ? 'unconfirmed' : 'checking' };
  if (data === NOTICE_DENIED) return { kind: 'denied' };
  if (data === NOTICE_DELETED) return { kind: 'deleted' };
  if (data === NOTICES_CLOSED) return { kind: 'closed' };
  return getBody<AnnouncementDetail>({ ...read, data }, centers);
}
