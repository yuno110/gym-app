import assert from 'node:assert/strict';
import test from 'node:test';

import type { MyCenters } from '../../../contracts/generated/member/index.ts';
import type { Center } from '../centers/center-view.ts';
import { getDestination, hasUnread, isSettled, type InboxItem } from './inbox-view.ts';

const center = (centerId: string, open = true) =>
  ({ centerId, canBrowseClasses: open, canReadAnnouncements: open }) as Center;
const item = (kind: InboxItem['kind'], more: Partial<InboxItem> = {}): InboxItem => ({
  notificationId: 'f1',
  centerId: 'a',
  kind,
  title: '',
  body: '',
  createdAt: '2027-01-10T01:00:00Z',
  readAt: null,
  registrationResult: null,
  classId: null,
  classDate: null,
  passId: null,
  announcementId: null,
  ...more,
});
const classKinds = [
  'booked',
  'promoted',
  'booking_cancelled',
  'wait_ended',
  'class_cancelled',
  'class_reminder',
] as const;
const passKinds = ['pass_issued', 'pass_changed', 'pass_expiring'] as const;

test('등록 승인은 지금도 등록된 센터일 때만 그 센터로 간다', () => {
  const approved = item('registration', { registrationResult: 'approved', centerId: 'b' });
  assert.deepEqual(getDestination(approved, [center('a'), center('b', false)]), {
    kind: 'home',
    centerId: 'b',
  });
  assert.deepEqual(getDestination(approved, [center('a')]), { kind: 'not-active' });
  assert.deepEqual(getDestination(approved, []), { kind: 'not-active' });
});

test('등록 거절과 연결 해제는 내역에 남고, 읽고 나면 누를 수 없다', () => {
  const read = { readAt: '2027-01-10T02:00:00Z' };
  for (const stay of [
    item('registration', { registrationResult: 'rejected' }),
    item('disconnected'),
  ]) {
    assert.deepEqual(getDestination(stay, [center('a')]), { kind: 'stay' });
    assert.equal(isSettled(stay), false);
    assert.equal(isSettled({ ...stay, ...read }), true);
  }
  assert.equal(isSettled(item('registration', { registrationResult: 'approved', ...read })), false);
  assert.equal(isSettled(item('booked', read)), false);
});

test('수업 알림 여섯 종은 그 날짜의 수업예약으로, 수업을 볼 수 없는 센터면 내 일정으로 간다', () => {
  for (const kind of classKinds) {
    const lesson = item(kind, { classDate: '2027-01-14' });
    assert.deepEqual(getDestination(lesson, [center('a')]), { kind: 'classes', day: '2027-01-14' });
    assert.deepEqual(getDestination(lesson, [center('a', false)]), { kind: 'schedule' });
  }
});

test('수강권 알림 세 종은 정지한 센터에서도 수강권 탭으로 간다', () => {
  for (const kind of passKinds) {
    for (const open of [true, false]) {
      assert.deepEqual(getDestination(item(kind, { passId: 'p1' }), [center('a', open)]), {
        kind: 'passes',
        passId: 'p1',
      });
    }
  }
});

test('공지 알림은 그 공지로 가고, 센터가 공지를 닫았으면 내역에서 알린다', () => {
  const notice = item('announcement', { announcementId: 'g1' });
  assert.deepEqual(getDestination(notice, [center('a')]), {
    kind: 'notice',
    centerId: 'a',
    announcementId: 'g1',
  });
  const closed = center('a', false);
  assert.deepEqual(getDestination(notice, [closed]), { kind: 'notice-closed', center: closed });
});

test('이미 떠난 센터의 알림으로는 아무 화면도 열지 않는다', () => {
  for (const kind of [...classKinds, ...passKinds, 'announcement'] as const) {
    assert.deepEqual(getDestination(item(kind), [center('b')]), { kind: 'not-active' });
  }
});

test('종의 점은 고른 센터나 전역 알림이 안 읽혔을 때만 켜진다', () => {
  const mine = (globalUnread: boolean) => ({ globalUnread }) as MyCenters;
  const chosen = (unread: boolean) => ({ ...center('a'), hasUnread: unread });
  assert.equal(hasUnread(undefined, null), false);
  assert.equal(hasUnread(mine(false), null), false);
  assert.equal(hasUnread(mine(true), null), true);
  assert.equal(hasUnread(mine(false), chosen(false)), false);
  assert.equal(hasUnread(mine(false), chosen(true)), true);
  assert.equal(hasUnread(mine(true), chosen(false)), true);
});
