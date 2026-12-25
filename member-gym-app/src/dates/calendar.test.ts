import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addDays,
  addMonths,
  dateLabel,
  dateTileLabel,
  daysUntil,
  firstMonth,
  isInRange,
  isMonthInRange,
  koreanDateLabel,
  koreanDateTimeLabel,
  koreanToday,
  monthLabel,
  monthsOf,
  shortDateLabel,
  sixWeeksOf,
  timeRangeLabel,
  weekOf,
  weeksOf,
  yearsOf,
} from './calendar.ts';

test('오늘은 휴대폰의 시간대와 상관없이 한국 날짜다', () => {
  assert.equal(koreanToday(new Date('2027-01-09T14:59:59Z')), '2027-01-09');
  assert.equal(koreanToday(new Date('2027-01-09T15:00:00Z')), '2027-01-10');
  assert.equal(koreanToday(new Date('2026-12-31T15:00:00Z')), '2027-01-01');
});

test('등록일은 한국 날짜이고, 올해가 아니면 연도를 붙인다', () => {
  assert.equal(koreanDateLabel('2027-01-01T14:59:59Z', '2027-01-10'), '1월 1일');
  assert.equal(koreanDateLabel('2027-01-01T15:00:00Z', '2027-01-10'), '1월 2일');
  assert.equal(koreanDateLabel('2026-12-31T14:59:59Z', '2027-01-10'), '2026년 12월 31일');
  assert.equal(koreanDateLabel('2026-12-31T15:00:00Z', '2027-01-10'), '1월 1일');
});

test('달을 넘기면 해가 바뀐다', () => {
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', 0), '2027-01');
  assert.equal(addMonths('2027-01', 14), '2028-03');
});

test('한 달을 일요일부터 시작하는 주로 나눈다', () => {
  // 2027년 1월 1일은 금요일, 31일은 일요일
  const january = weeksOf('2027-01');
  assert.equal(january.length, 6);
  assert.deepEqual(january[0], [null, null, null, null, null, '2027-01-01', '2027-01-02']);
  assert.deepEqual(january[5], ['2027-01-31', null, null, null, null, null, null]);
  assert.ok(january.every((week) => week.length === 7));

  // 2026년 2월은 일요일에 시작해 28일에 끝나 빈칸이 없다
  assert.equal(weeksOf('2026-02').length, 4);
  assert.ok(weeksOf('2026-02').flat().every(Boolean));
  assert.equal(weeksOf('2028-02').flat().filter(Boolean).at(-1), '2028-02-29');
});

test('달력은 어느 달이나 여섯 주이고 짧은 달은 아래가 빈다', () => {
  // 2015년 2월은 네 주, 2012년 10월은 다섯 주, 2012년 9월은 여섯 주다
  for (const [month, weeks] of [['2015-02', 4], ['2012-10', 5], ['2012-09', 6]] as const) {
    assert.equal(weeksOf(month).length, weeks);
    const six = sixWeeksOf(month);
    assert.equal(six.length, 6);
    assert.ok(six.every((week) => week.length === 7));
    assert.deepEqual(six.slice(0, weeks), weeksOf(month));
    assert.ok(six.slice(weeks).flat().every((date) => date === null));
  }
});

test('연도는 범위의 마지막 해부터 첫 해까지 거꾸로 놓는다', () => {
  const years = yearsOf({ min: '1900-01-01', max: '2012-12-24' });
  assert.deepEqual(years.slice(0, 3), ['2012', '2011', '2010']);
  assert.equal(years.at(-1), '1900');
  assert.equal(years.length, 113);
  assert.deepEqual(yearsOf({ min: '2012-01-01', max: '2012-12-24' }), ['2012']);
});

test('한 해의 달은 열둘이고 범위 밖의 달은 고를 수 없다', () => {
  const months = monthsOf('2012');
  assert.equal(months.length, 12);
  assert.equal(months[0], '2012-01');
  assert.equal(months[11], '2012-12');
  const range = { min: '1900-01-01', max: '2012-03-01' };
  assert.deepEqual(months.filter((month) => isMonthInRange(month, range)), ['2012-01', '2012-02', '2012-03']);
});

test('고를 수 있는 범위는 양 끝 날짜를 포함한다', () => {
  const range = { min: '2027-01-10', max: '2027-03-31' };
  assert.equal(isInRange('2027-01-09', range), false);
  assert.equal(isInRange('2027-01-10', range), true);
  assert.equal(isInRange('2027-03-31', range), true);
  assert.equal(isInRange('2027-04-01', range), false);
  assert.equal(isInRange('1990-05-05', {}), true);
  assert.equal(isInRange('2027-01-09', { max: '2027-01-09' }), true);
});

test('고를 날이 없는 달로는 넘기지 않는다', () => {
  const range = { min: '2027-01-31', max: '2027-03-01' };
  assert.equal(isMonthInRange('2026-12', range), false);
  assert.equal(isMonthInRange('2027-01', range), true);
  assert.equal(isMonthInRange('2027-03', range), true);
  assert.equal(isMonthInRange('2027-04', range), false);
  assert.equal(isMonthInRange('1990-05', {}), true);
});

test('처음 보이는 달은 고른 날, 오늘, 범위의 가까운 끝 순서다', () => {
  const today = '2027-01-10';
  assert.equal(firstMonth('2027-05-05', today, {}), '2027-05');
  assert.equal(firstMonth(undefined, today, {}), '2027-01');
  assert.equal(firstMonth(undefined, today, { min: '2027-02-01' }), '2027-02');
  assert.equal(firstMonth(undefined, today, { max: '2012-12-31' }), '2012-12');
});

test('날짜 글은 올해가 아닐 때만 연도를 붙인다', () => {
  assert.equal(monthLabel('2027-01'), '2027년 1월');
  assert.equal(dateLabel('2027-01-18', '2027-01-10'), '1월 18일 (월)');
  assert.equal(dateLabel('2026-12-31', '2027-01-10'), '2026년 12월 31일 (목)');
});

test('요일 없는 날짜와 남은 날수', () => {
  assert.equal(shortDateLabel('2027-01-18', '2027-01-10'), '1월 18일');
  assert.equal(shortDateLabel('2028-01-18', '2027-01-10'), '2028년 1월 18일');
  assert.equal(daysUntil('2027-03-31', '2027-01-10'), 80);
  assert.equal(daysUntil('2027-01-10', '2027-01-10'), 0);
});

test('한 주는 일요일부터 토요일까지이고 해가 바뀌어도 이어진다', () => {
  const week = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
  assert.deepEqual(weekOf('2026-12-27'), week);
  assert.deepEqual(weekOf('2026-12-31'), week);
  assert.deepEqual(weekOf('2027-01-02'), week);
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test('수업 시간은 한국 시각의 시작과 끝이다', () => {
  assert.equal(timeRangeLabel('2027-01-13T01:00:00Z', '2027-01-13T02:00:00Z'), '10:00~11:00');
  assert.equal(timeRangeLabel('2027-01-13T14:30:00Z', '2027-01-13T15:30:00Z'), '23:30~00:30');
});

test('날짜 칸은 한국 날짜이고 다음 해에만 연도가 있다', () => {
  assert.deepEqual(dateTileLabel('2027-01-12T10:00:00Z', '2027-01-10'), {
    year: undefined,
    month: '1월',
    day: '12',
    clock: '(화) 19:00',
  });
  assert.deepEqual(dateTileLabel('2026-12-31T15:30:00Z', '2026-12-24'), {
    year: '2027년',
    month: '1월',
    day: '1',
    clock: '(금) 00:30',
  });
});

test('알림 시각은 요일 없이 한국 시각이고, 올해가 아니면 연도를 붙인다', () => {
  assert.equal(koreanDateTimeLabel('2027-01-10T01:00:00Z', '2027-01-10'), '1월 10일 10:00');
  assert.equal(koreanDateTimeLabel('2026-12-31T14:59:59Z', '2027-01-10'), '2026년 12월 31일 23:59');
  assert.equal(koreanDateTimeLabel('2026-12-31T15:00:00Z', '2027-01-10'), '1월 1일 00:00');
});
