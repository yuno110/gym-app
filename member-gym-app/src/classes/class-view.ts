import type { CalendarDays, ClassList } from '../../../contracts/generated/member';
import { addDays, addMonths, dateTimeLabel, monthOf, weekOf, weeksOf } from '../dates/calendar';

export type ClassCard = ClassList[number];

/** 상태 글의 모양. book은 채운 알약, open은 테두리 알약, mine과 waiting은 옅은 알약, 나머지는 글만이다. */
export type StateLook =
  | 'present'
  | 'absent'
  | 'unchecked'
  | 'closed'
  | 'mine'
  | 'waiting'
  | 'open'
  | 'book';

/**
 * 수업의 상태 글. 차례는 docs/foundation/02-requirements.md 4.4절과 같고, 한 수업이 여럿에 맞으면
 * 위의 것이 이긴다. 그 판정은 서버가 마감 시각까지 보고 끝내 action 하나로 준다. 폰 시각으로 다시 정하지 않는다.
 */
export const CLASS_STATES: Record<ClassCard['action'], { label: string; look: StateLook }> = {
  cancelled: { label: '폐강', look: 'closed' },
  present: { label: '● 출석', look: 'present' },
  absent: { label: '× 결석', look: 'absent' },
  unchecked: { label: '○ 확인 전', look: 'unchecked' },
  finished: { label: '종료', look: 'closed' },
  confirmed: { label: '예약중', look: 'mine' },
  waiting: { label: '대기중', look: 'waiting' },
  not_open: { label: '오픈 전', look: 'closed' },
  booking_closed: { label: '예약 마감', look: 'closed' },
  conflict: { label: '시간 중복', look: 'closed' },
  waitlist_closed: { label: '대기 마감', look: 'closed' },
  need_pass: { label: '수강권 필요', look: 'open' },
  join_waitlist: { label: '대기 신청', look: 'open' },
  book: { label: '예약하기', look: 'book' },
};

/** 상태 글만으로는 모르는 것 한 줄. 없으면 null이다. today는 09로 받은 한국의 오늘이다. */
export function getClassNote(
  { action, mine, opensAt, conflictTitles }: ClassCard,
  today: string,
): string | null {
  if (action === 'waiting' && mine?.rank) return `내 대기 ${mine.rank}번`;
  if (action === 'not_open') return `${dateTimeLabel(opensAt, today)}부터 예약`;
  if (action === 'conflict' && conflictTitles.length > 0) {
    return `겹치는 수업 ${conflictTitles.join(', ')}`;
  }
  return null;
}

/** 7/8명, 만석이고 대기가 있으면 8/8명 · 대기 2. ratio는 막대에서 채우는 부분(0~1)이다. */
export function getSeats({ confirmedCount, capacity, waitingCount }: ClassCard) {
  const full = confirmedCount >= capacity;
  const waiting = full && waitingCount > 0 ? ` · 대기 ${waitingCount}` : '';
  return {
    text: `${confirmedCount}/${capacity}명${waiting}`,
    ratio: capacity > 0 ? Math.min(1, confirmedCount / capacity) : 1,
    full,
  };
}

type Mark = CalendarDays[number]['marks'][number];

/** 달력 표시. 색만으로 구별하지 않게 기호가 서로 다르다. 범례의 차례이기도 하다. */
export const MARKS: {
  mark: Mark;
  symbol: string;
  label: string;
  color: 'success' | 'warn' | 'markReserved' | 'muted';
}[] = [
  { mark: 'present', symbol: '●', label: '출석', color: 'success' },
  { mark: 'absent', symbol: '×', label: '결석', color: 'warn' },
  { mark: 'confirmed', symbol: '○', label: '예약', color: 'markReserved' },
  { mark: 'waiting', symbol: '—', label: '대기', color: 'muted' },
];

export type CalendarUnit = 'week' | 'month';

/** date가 든 주나 달. weeks는 그릴 칸이고 fromDate(포함)와 untilDate(제외)는 15로 읽을 범위다. */
export function getPeriod(unit: CalendarUnit, date: string) {
  if (unit === 'week') {
    const week = weekOf(date);
    return { weeks: [week], fromDate: week[0], untilDate: addDays(week[0], 7) };
  }
  const month = monthOf(date);
  return {
    weeks: weeksOf(month),
    fromDate: `${month}-01`,
    untilDate: `${addMonths(month, 1)}-01`,
  };
}

/** 이전(-1)이나 다음(1) 주·달의 첫날. 두 달에 걸친 주도 어느 쪽에서 넘어오든 같은 날이라 제목이 같다. */
export function movePeriod(unit: CalendarUnit, date: string, step: -1 | 1): string {
  return unit === 'week'
    ? addDays(weekOf(date)[0], 7 * step)
    : `${addMonths(monthOf(date), step)}-01`;
}
