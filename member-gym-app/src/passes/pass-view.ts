import type { PassList } from '../../../contracts/generated/member';
import { isRefreshing, type ReadState } from '../centers/center-view';
import { daysUntil, shortDateLabel } from '../dates/calendar';
import { ACCESS_LOST, hasFailed } from '../queries/member-queries';

export type Pass = PassList['passes'][number];

/** 수강권 탭의 본문. 이유는 getPassesView의 각 줄에 있다. */
export type PassesView =
  | { kind: 'loading' | 'access-lost' | 'centers-failed' | 'failed' | 'empty' }
  | { kind: 'cards'; passes: Pass[] };

/** 17의 결과와 내 센터 목록(09)의 상태로 본문을 정한다. */
export function getPassesView(
  read: ReadState & { data?: PassList | typeof ACCESS_LOST },
  centers: ReadState,
): PassesView {
  if (read.data === ACCESS_LOST) {
    if (isRefreshing(read)) return { kind: 'loading' };
    // 09를 다시 읽는 중이다. 센터가 목록에서 빠졌으면 곧 다른 센터나 센터 없음으로 바뀐다.
    if (isRefreshing(centers)) return { kind: 'access-lost' };
    // 목록에 그대로 있으면 수강권만 다시 읽게 한다.
    return { kind: hasFailed(centers) ? 'centers-failed' : 'failed' };
  }
  // 다시 읽기에 실패해도 전에 받은 내용은 그대로 보인다.
  if (read.data === undefined) return { kind: hasFailed(read) ? 'failed' : 'loading' };
  if (read.data.passes.length === 0) return { kind: 'empty' };
  return { kind: 'cards', passes: read.data.passes };
}

const statusNames: Record<Pass['status'], string> = {
  active: '사용 중',
  upcoming: '시작 전',
  on_hold: '홀딩 중',
  exhausted: '소진',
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
  // 센터가 횟수를 더해 주면 남은 횟수가 전체보다 많을 수 있다.
  const ratio = totalUses > 0 ? Math.min(1, remainingUses / totalUses) : 0;
  return { ...face, count: { total: `${totalUses}회`, ratio } };
}

function getPeriod({ status, startsOn, endsOn }: Pass, today: string): string {
  const end = shortDateLabel(endsOn, today);
  if (status === 'upcoming') return `${shortDateLabel(startsOn, today)} ~ ${end}`;
  const days = daysUntil(endsOn, today);
  if (days > 0) return `${end}까지 · ${days}일 남음`;
  // 자정을 넘긴 직후에는 어제 끝난 수강권이 서버에서 다시 읽을 때까지 남아 있을 수 있다.
  return days === 0 ? `${end} · 오늘까지` : `${end}까지`;
}
