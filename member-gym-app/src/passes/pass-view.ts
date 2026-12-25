import type { Hold, PassEntry, PassList } from '../../../contracts/generated/member';
import { getBody, type NoBody, type ReadState } from '../centers/center-view';
import { dateTimeLabel, daysUntil, shortDateLabel } from '../dates/calendar';
import type { ACCESS_LOST } from '../queries/member-queries';

export type Pass = PassList['passes'][number];

type ManagedHolds = PassList['manageableHolds'];

/** 수강권 탭의 본문. holds는 취소하거나 끝낼 수 있는 홀딩이고, 카드가 없어도 있을 수 있다. */
export type PassesView =
  | { kind: NoBody }
  | { kind: 'empty'; holds: ManagedHolds }
  | { kind: 'cards'; passes: Pass[]; holds: ManagedHolds };

/** 17의 결과와 내 센터 목록(09)의 상태로 본문을 정한다. */
export function getPassesView(
  read: ReadState & { data?: PassList | typeof ACCESS_LOST },
  centers: ReadState,
): PassesView {
  const body = getBody<PassList>(read, centers);
  if (body.kind !== 'ready') return body;
  const { passes, manageableHolds: holds } = body.data;
  return passes.length === 0 ? { kind: 'empty', holds } : { kind: 'cards', passes, holds };
}

/**
 * 알림에서 온 수강권의 카드를 더 기다리지 않아도 되는지. 새 수강권은 17을 다시 읽어야 카드가 생기고,
 * 다시 읽었는데 없으면 회수된 것이다. 읽지 못했으면 카드가 이미 있을 때만 참이다.
 */
export function isPassSettled(
  read: ReadState & { data?: PassList | typeof ACCESS_LOST },
  passId: string,
): boolean {
  if (read.isFetching) return false;
  if (read.status === 'success') return true;
  const passes = typeof read.data === 'object' ? read.data.passes : [];
  return passes.some((pass) => pass.passId === passId);
}

const statusNames: Record<Pass['status'], string> = {
  active: '사용 중',
  upcoming: '시작 전',
  on_hold: '홀딩 중',
  exhausted: '소진',
};

export const holdStatusNames: Record<Hold['status'], string> = {
  scheduled: '예정',
  ongoing: '진행 중',
  ended: '종료',
  ended_early: '조기 종료',
  cancelled: '취소',
};

/** 수강권 카드 한 장의 글. 기준은 docs/member-app/design-system.md의 수강권 카드다. */
export type PassFace = {
  /** 그룹 10회권 · 사용 중 */
  label: string;
  /** 4회 또는 무제한 */
  left: string;
  /** 횟수권에만 있다. ratio는 링에서 채우는 부분(0~1)이다. */
  count?: { total: string; ratio: number };
  /** 3월 31일까지 · 80일 남음 */
  period: string;
};

/** today는 서버가 09로 준 한국의 오늘이다. */
export function getPassFace(pass: Pass, today: string): PassFace {
  const { remainingUses, totalUses } = pass;
  const face = {
    label: `${pass.name} · ${statusNames[pass.status]}`,
    left: remainingUses === null ? '무제한' : `${remainingUses}회`,
    period: getPeriod(pass, today),
  };
  if (remainingUses === null || totalUses === null) return face;
  const ratio = totalUses > 0 ? remainingUses / totalUses : 0;
  return { ...face, count: { total: `${totalUses}회`, ratio } };
}

/** 상세의 머리. 카드와 같은 글에 기간 전체와 취소 가능 횟수를 보인다. */
export function getPassHead(pass: Pass, today: string): PassFace & { more: [string, string] } {
  const { status, startsOn, endsOn, cancelsLeft } = pass;
  const whole = `${shortDateLabel(startsOn, today)} ~ ${shortDateLabel(endsOn, today)}`;
  const days = daysUntil(endsOn, today);
  const left = days > 0 ? ` · ${days}일 남음` : days === 0 ? ' · 오늘까지' : '';
  return {
    ...getPassFace(pass, today),
    period: status === 'upcoming' ? whole : `${whole}${left}`,
    more: ['취소 가능 횟수', cancelsLeft === null ? '제한 없음' : `${cancelsLeft}회`],
  };
}

/** 사용 내역(18) 한 줄의 글 */
export type UseRow = { name: string; kind?: string; delta: string; gained: boolean; at: string };

const kindNames: Record<PassEntry['kind'], string> = {
  debit: '차감',
  refund: '복구',
  adjust: '센터 조정',
};

export function getUseRow({ createdAt, delta, kind, lesson }: PassEntry, today: string): UseRow {
  const kindName = kindNames[kind];
  return {
    name: lesson ? lesson.title : kindName,
    ...(lesson && { kind: `${kindName} · ${dateTimeLabel(lesson.startsAt, today)}` }),
    delta: `${delta < 0 ? '−' : '+'}${Math.abs(delta)}회`,
    gained: delta > 0,
    // 1월 10일 10:00. 요일은 뺀다.
    at: dateTimeLabel(createdAt, today).replace(/ \(.\)/, ''),
  };
}

function getPeriod({ status, startsOn, endsOn }: Pass, today: string): string {
  const end = shortDateLabel(endsOn, today);
  if (status === 'upcoming') return `${shortDateLabel(startsOn, today)} ~ ${end}`;
  const days = daysUntil(endsOn, today);
  if (days > 0) return `${end}까지 · ${days}일 남음`;
  // 자정을 넘긴 직후에는 어제 끝난 수강권이 서버에서 다시 읽을 때까지 남아 있을 수 있다.
  return days === 0 ? `${end} · 오늘까지` : `${end}까지`;
}
