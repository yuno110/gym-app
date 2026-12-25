import type { MyCenters, Notifications } from '../../../contracts/generated/member';
import type { Center } from '../centers/center-view';

export type InboxItem = Notifications[number];

/** 종에 빨간 점을 보일지. 고른 센터의 알림이나, 어느 센터에서나 보이는 등록 결과·연결 해제가 안 읽혔을 때다. */
export function hasUnread(mine: MyCenters | undefined, center: Center | null): boolean {
  return mine !== undefined && (mine.globalUnread || center?.hasUnread === true);
}

/** 등록 결과와 연결 해제. 어느 센터를 골라도 보이고, 읽음(29)도 센터 없이 보낸다. */
export const isGlobal = ({ kind }: InboxItem) => kind === 'registration' || kind === 'disconnected';

/** 등록 승인. 지금도 등록된 센터인지 09로 확인한 뒤에 연다. */
export const isApproval = ({ registrationResult }: InboxItem) => registrationResult === 'approved';

/** 읽고 나면 더 할 것이 없는 알림. 등록 거절과 연결 해제는 갈 화면이 없다. */
export const isSettled = (item: InboxItem) =>
  item.readAt !== null && isGlobal(item) && !isApproval(item);

/**
 * 알림을 누르면 갈 곳. stay는 내역에 그대로, not-active는 승인됐지만 이미 떠난 센터,
 * notice-closed는 센터가 공지를 닫은 동안이라 내역에서 알리는 경우다.
 */
export type Destination =
  | { kind: 'stay' | 'not-active' | 'schedule' }
  | { kind: 'home'; centerId: string }
  | { kind: 'classes'; day: string | null }
  | { kind: 'passes'; passId: string | null }
  | { kind: 'notice'; centerId: string; announcementId: string }
  | { kind: 'notice-closed'; center: Center };

/** 규칙은 docs/member-app/screen-flows.md의 "알림 내역과 권한"에 있는 12종 표다. active는 09의 등록된 센터다. */
export function getDestination(item: InboxItem, active: Center[]): Destination {
  if (isGlobal(item) && !isApproval(item)) return { kind: 'stay' };
  const center = active.find(({ centerId }) => centerId === item.centerId);
  if (!center) return { kind: 'not-active' };
  const { centerId } = center;

  switch (item.kind) {
    case 'registration':
      return { kind: 'home', centerId };
    case 'booked':
    case 'promoted':
    case 'booking_cancelled':
    case 'wait_ended':
    case 'class_cancelled':
    case 'class_reminder':
      return center.canBrowseClasses
        ? { kind: 'classes', day: item.classDate }
        : { kind: 'schedule' };
    case 'pass_issued':
    case 'pass_changed':
    case 'pass_expiring':
      return { kind: 'passes', passId: item.passId };
    case 'announcement':
      if (!item.announcementId) return { kind: 'stay' };
      return center.canReadAnnouncements
        ? { kind: 'notice', centerId, announcementId: item.announcementId }
        : { kind: 'notice-closed', center };
    default:
      return { kind: 'stay' };
  }
}
