import type { Schedule } from '../../../contracts/generated/member';
import { CLASS_STATES, type StateLook } from '../classes/class-view';
import { dateTileLabel, dateTimeLabel } from '../dates/calendar';

// 내 일정과 지난 수업(16)의 글. docs/member-app/copy.md의 F12를 따른다.

export type ScheduleItem = Schedule[number];

/** 일정의 상태 글과 모양. 수업예약 탭과 같은 글을 쓴다. */
export function getState(
  { period, status, attendance }: ScheduleItem,
  checking = false,
): { label: string; look: StateLook } {
  if (checking) return { label: '확인 중', look: 'closed' };
  return CLASS_STATES[period === 'past' ? (attendance ?? 'unchecked') : status];
}

/** 날짜 칸과 그 옆의 글. 다음 해의 일정은 시각 앞에 연도를 붙이고, 달로 넘기는 지난 수업에는 붙이지 않는다. */
export function getWhen({ startsAt, period }: ScheduleItem, today: string) {
  const { year, month, day, clock } = dateTileLabel(startsAt, today);
  return { month, day, text: year && period === 'upcoming' ? `${year} ${clock}` : clock };
}

/** 낭독 글. 예: 1월 12일 (화) 19:00, 기초 요가, 예약중 */
export const getSpoken = (item: ScheduleItem, today: string, state: string) =>
  [dateTimeLabel(item.startsAt, today), item.title, state].join(', ');
