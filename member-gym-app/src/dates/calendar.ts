/**
 * 달력의 날짜 계산. 날짜는 서버와 같은 'YYYY-MM-DD', 달은 'YYYY-MM' 글자로 다룬다.
 * 휴대폰의 시간대에 따라 하루가 밀리지 않도록 계산은 모두 UTC로 한다(자바의 LocalDate처럼 쓴다).
 */
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const toDate = (time: Date) => time.toISOString().slice(0, 10);

/** 한국의 오늘. 휴대폰이 다른 시간대에 있어도 한국 날짜다. */
export function koreanToday(now: Date = new Date()): string {
  return toDate(new Date(now.getTime() + 9 * 60 * 60 * 1000));
}

/** 달력에 있는 'YYYY-MM-DD'인지. 2000-02-30은 아니다. */
export function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1000') return false;
  const time = utc(date);
  return !Number.isNaN(time.getTime()) && toDate(time) === date;
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(month: string, count: number): string {
  const first = utc(`${month}-01`);
  first.setUTCMonth(first.getUTCMonth() + count);
  return monthOf(toDate(first));
}

export function addDays(date: string, count: number): string {
  return toDate(new Date(utc(date).getTime() + count * 86_400_000));
}

/** 그날이 든 일요일부터 토요일까지의 7일 */
export function weekOf(date: string): string[] {
  const sunday = addDays(date, -utc(date).getUTCDay());
  return Array.from({ length: 7 }, (_, index) => addDays(sunday, index));
}

/** 일요일부터 시작하는 주의 목록. 그 달이 아닌 칸은 null이다. */
export function weeksOf(month: string): (string | null)[][] {
  const first = utc(`${month}-01`);
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  const cells: (string | null)[] = Array(first.getUTCDay()).fill(null);
  for (let day = 1; day <= lastDay.getUTCDate(); day++) {
    cells.push(`${month}-${String(day).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/** 달력에 그릴 여섯 주. 짧은 달은 아래를 빈 주로 채워 어느 달이나 높이가 같다. */
export function sixWeeksOf(month: string): (string | null)[][] {
  const weeks = weeksOf(month);
  while (weeks.length < 6) weeks.push(Array(7).fill(null));
  return weeks;
}

/** 고를 수 있는 범위. 양 끝 날짜를 포함하고, 없으면 그쪽은 제한이 없다. */
export type DateRange = { min?: string; max?: string };

export function isInRange(date: string, { min, max }: DateRange): boolean {
  return (!min || date >= min) && (!max || date <= max);
}

/** 고를 수 있는 날이 하루라도 있는 달인지. 없으면 그 달로 넘기는 버튼을 막는다. */
export function isMonthInRange(month: string, { min, max }: DateRange): boolean {
  return (!min || month >= monthOf(min)) && (!max || month <= monthOf(max));
}

/** 고를 수 있는 연도. 최근 해가 먼저다. */
export function yearsOf({ min, max }: Required<DateRange>): string[] {
  const latest = Number(max.slice(0, 4));
  const count = latest - Number(min.slice(0, 4)) + 1;
  return Array.from({ length: count }, (_, index) => String(latest - index));
}

/** 그 해의 열두 달 */
export function monthsOf(year: string): string[] {
  return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);
}

/** 달력을 열 때 처음 보일 달: 고른 날 → 오늘 → 범위의 가까운 끝 */
export function firstMonth(selected: string | undefined, today: string, range: DateRange): string {
  if (selected) return monthOf(selected);
  if (range.min && today < range.min) return monthOf(range.min);
  if (range.max && today > range.max) return monthOf(range.max);
  return monthOf(today);
}

/** 2027년 1월 */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return `${year}년 ${number}월`;
}

/** 1월 18일. 올해가 아니면 앞에 연도를 붙인다. */
export function shortDateLabel(date: string, today: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const prefix = date.slice(0, 4) === today.slice(0, 4) ? '' : `${year}년 `;
  return `${prefix}${month}월 ${day}일`;
}

/** 서버가 준 시각의 한국 날짜. 1월 18일 */
export function koreanDateLabel(time: string, today: string): string {
  return shortDateLabel(koreanTime(time).slice(0, 10), today);
}

/** 지난 기록의 한국 시각. 요일 없이 1월 10일 10:00 */
export function koreanDateTimeLabel(time: string, today: string): string {
  return `${koreanDateLabel(time, today)} ${koreanTime(time).slice(11, 16)}`;
}

/** 1월 18일 (월) */
export function dateLabel(date: string, today: string): string {
  return `${shortDateLabel(date, today)} (${WEEKDAYS[utc(date).getUTCDay()]})`;
}

/** 서버가 준 시각을 한국 시각으로. 1월 12일 (화) 19:00 */
export function dateTimeLabel(time: string, today: string): string {
  const korean = koreanTime(time);
  return `${dateLabel(korean.slice(0, 10), today)} ${korean.slice(11, 16)}`;
}

/** 목록의 날짜 칸에 쓰게 나눈 시각. year는 올해가 아닐 때만 있고, clock은 (화) 19:00이다. */
export function dateTileLabel(time: string, today: string) {
  const words = dateTimeLabel(time, today).split(' ');
  const [month, day, ...clock] = words.slice(-4);
  return { year: words.at(-5), month, day: day.replace('일', ''), clock: clock.join(' ') };
}

const koreanTime = (time: string) =>
  new Date(Date.parse(time) + 9 * 60 * 60 * 1000).toISOString();

/** 한국 시각의 시작과 끝. 19:00~20:00 */
export function timeRangeLabel(from: string, to: string): string {
  return `${koreanTime(from).slice(11, 16)}~${koreanTime(to).slice(11, 16)}`;
}

/** 오늘 다음 날부터 그날까지의 날수. 그날이 오늘이면 0이다. */
export function daysUntil(date: string, today: string): number {
  return Math.round((utc(date).getTime() - utc(today).getTime()) / 86_400_000);
}
