import assert from 'node:assert/strict';
import test from 'node:test';

import { getSpoken, getState, getWhen, type ScheduleItem } from './schedule-view.ts';

const item = (change: Partial<ScheduleItem> = {}): ScheduleItem => ({
  attendance: null,
  bookingId: 'b1',
  classId: 'l1',
  startsAt: '2027-01-12T10:00:00Z',
  endsAt: '2027-01-12T11:00:00Z',
  period: 'upcoming',
  status: 'confirmed',
  title: '기초 요가',
  ...change,
});

test('예정된 일정은 예약중이나 대기중이고, 결과를 모르면 확인 중이다', () => {
  assert.equal(getState(item()).label, '예약중');
  assert.equal(getState(item({ status: 'waiting' })).label, '대기중');
  assert.equal(getState(item(), true).label, '확인 중');
});

test('지난 수업은 출석, 결석, 확인 전이다', () => {
  const past = (attendance: ScheduleItem['attendance']) =>
    getState(item({ period: 'past', attendance })).label;
  assert.deepEqual([past('present'), past('absent'), past(null)], ['● 출석', '× 결석', '○ 확인 전']);
});

test('다음 해의 예정에만 연도를 붙이고, 낭독에는 날짜를 모두 읽는다', () => {
  assert.deepEqual(getWhen(item(), '2027-01-10'), { month: '1월', day: '12', text: '(화) 19:00' });
  assert.equal(getWhen(item(), '2026-12-24').text, '2027년 (화) 19:00');
  assert.equal(getWhen(item({ period: 'past' }), '2028-01-01').text, '(화) 19:00');
  assert.equal(
    getSpoken(item(), '2026-12-24', '예약중'),
    '2027년 1월 12일 (화) 19:00, 기초 요가, 예약중',
  );
});
