import type { PassList } from '../../../contracts/generated/member';
import { getBody, type NoBody, type ReadState } from '../centers/center-view';
import { daysUntil, shortDateLabel } from '../dates/calendar';
import type { ACCESS_LOST } from '../queries/member-queries';

export type Pass = PassList['passes'][number];

/** 수강권 탭의 본문 */
export type PassesView = { kind: NoBody | 'empty' } | { kind: 'cards'; passes: Pass[] };

/** 17의 결과와 내 센터 목록(09)의 상태로 본문을 정한다. */
export function getPassesView(
  read: ReadState & { data?: PassList | typeof ACCESS_LOST },
  centers: ReadState,
): PassesView {
  const body = getBody<PassList>(read, centers);
  if (body.kind !== 'ready') return body;
  const { passes } = body.data;
  return passes.length === 0 ? { kind: 'empty' } : { kind: 'cards', passes };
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
