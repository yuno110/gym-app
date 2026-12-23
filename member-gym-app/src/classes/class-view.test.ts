import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CLASS_STATES,
  getClassNote,
  getPeriod,
  getSeats,
  MARKS,
  movePeriod,
  type ClassCard,
} from './class-view.ts';

const today = '2027-01-10';
const card = {
  action: 'book',
  opensAt: '2027-01-12T10:00:00Z',
  confirmedCount: 7,
  capacity: 8,
  waitingCount: 0,
  conflictTitles: [],
  mine: null,
} as unknown as ClassCard;
const note = (change: Partial<ClassCard>) => getClassNote({ ...card, ...change }, today);

test('상태 글과 차례가 02의 4.4절과 같다', () => {
  assert.deepEqual(
    Object.entries(CLASS_STATES).map(([action, { label }]) => `${action} ${label}`),
    [
      'cancelled 폐강',
      'present ● 출석',
      'absent × 결석',
      'unchecked ○ 확인 전',
      'finished 종료',
      'confirmed 예약중',
      'waiting 대기중',
      'not_open 오픈 전',
      'booking_closed 예약 마감',
      'conflict 시간 중복',
      'waitlist_closed 대기 마감',
      'need_pass 수강권 필요',
      'join_waitlist 대기 신청',
      'book 예약하기',
    ],
  );
});

test('상태 글로 모르는 것만 한 줄로 더한다', () => {
  const mine = { bookingId: 'b1', status: 'waiting', attendance: null, rank: 1 } as ClassCard['mine'];
  assert.equal(note({ action: 'waiting', mine }), '내 대기 1번');
  assert.equal(note({ action: 'not_open' }), '1월 12일 (화) 19:00부터 예약');
  assert.equal(note({ action: 'conflict', conflictTitles: ['기초 요가'] }), '겹치는 수업 기초 요가');
  assert.equal(
    note({ action: 'conflict', conflictTitles: ['기초 요가', '필라테스'] }),
    '겹치는 수업 기초 요가, 필라테스',
  );
  assert.equal(note({}), null);
});

test('대기 인원은 만석일 때만 보인다', () => {
  assert.deepEqual(getSeats(card), { text: '7/8명', ratio: 7 / 8, full: false });
  assert.equal(getSeats({ ...card, waitingCount: 2 }).text, '7/8명');
  const full = { ...card, confirmedCount: 8 };
  assert.deepEqual(getSeats(full), { text: '8/8명', ratio: 1, full: true });
  assert.equal(getSeats({ ...full, waitingCount: 2 }).text, '8/8명 · 대기 2');
});

test('달력 표시는 기호가 서로 다르다', () => {
  assert.equal(new Set(MARKS.map(({ symbol }) => symbol)).size, 4);
});

test('주 달력은 일요일부터 다음 일요일 전까지 읽는다', () => {
  const { weeks, fromDate, untilDate } = getPeriod('week', '2026-12-31');
  assert.equal(weeks.length, 1);
  assert.deepEqual([fromDate, untilDate], ['2026-12-27', '2027-01-03']);
  assert.equal(movePeriod('week', '2026-12-25', 1), '2026-12-27');
  assert.equal(movePeriod('week', '2027-01-04', -1), '2026-12-27');
});

test('월 달력은 1일부터 다음 달 1일 전까지 읽고 해를 넘긴다', () => {
  const { fromDate, untilDate } = getPeriod('month', '2026-12-31');
  assert.deepEqual([fromDate, untilDate], ['2026-12-01', '2027-01-01']);
  assert.equal(movePeriod('month', '2026-12-31', 1), '2027-01-01');
  assert.equal(movePeriod('month', '2027-01-31', 1), '2027-02-01');
  assert.equal(movePeriod('month', '2027-01-31', -1), '2026-12-01');
});
