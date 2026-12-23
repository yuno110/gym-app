import assert from 'node:assert/strict';
import test from 'node:test';

import type { PassList } from '../../../contracts/generated/member/index.ts';
import { ACCESS_LOST } from '../queries/member-queries.ts';
import { getPassesView, getPassFace, type Pass } from './pass-view.ts';

const today = '2027-01-10';
const count = {
  passId: 'p1',
  name: '그룹 10회권',
  kind: 'count',
  status: 'active',
  startsOn: '2027-01-01',
  endsOn: '2027-03-31',
  remainingUses: 4,
  totalUses: 10,
} as Pass;
const unlimited = { ...count, name: '1개월 자유권', remainingUses: null, totalUses: null } as Pass;
const period = (change: Partial<Pass>) => getPassFace({ ...count, ...change }, today).period;

test('횟수권은 시안과 같은 글과 링을 보인다', () => {
  assert.deepEqual(getPassFace(count, today), {
    label: '그룹 10회권 · 사용 중',
    left: '4회',
    count: { total: '10회', ratio: 0.4 },
    period: '3월 31일까지 · 80일 남음',
  });
});

test('기간권은 무제한이고 전체 횟수가 없다', () => {
  const face = getPassFace(unlimited, today);
  assert.equal(face.left, '무제한');
  assert.equal(face.count, undefined);
});

test('남은 횟수가 전체보다 많거나 전체가 0이어도 링은 0과 1 사이다', () => {
  assert.equal(getPassFace({ ...count, remainingUses: 12 }, today).count?.ratio, 1);
  assert.equal(getPassFace({ ...count, remainingUses: 0, totalUses: 0 }, today).count?.ratio, 0);
});

test('상태 이름', () => {
  const name = (status: Pass['status']) => getPassFace({ ...count, status }, today).label;
  assert.equal(name('upcoming'), '그룹 10회권 · 시작 전');
  assert.equal(name('on_hold'), '그룹 10회권 · 홀딩 중');
  assert.equal(name('exhausted'), '그룹 10회권 · 소진');
});

test('기간은 종료일 당일, 이미 끝난 날, 시작 전, 다음 해를 구별한다', () => {
  assert.equal(period({ endsOn: '2027-01-11' }), '1월 11일까지 · 1일 남음');
  assert.equal(period({ endsOn: today }), '1월 10일 · 오늘까지');
  assert.equal(period({ endsOn: '2027-01-09' }), '1월 9일까지');
  assert.equal(period({ status: 'upcoming', startsOn: '2027-02-01' }), '2월 1일 ~ 3월 31일');
  assert.equal(period({ endsOn: '2028-01-10' }), '2028년 1월 10일까지 · 365일 남음');
});

test('본문은 빈 목록과 실패를 구별하고, 있던 내용은 실패해도 남긴다', () => {
  const list = (passes: Pass[]) => ({ passes, manageableHolds: [] }) as PassList;
  const idle = { status: 'success', isFetching: false, errorUpdateCount: 0 } as const;
  const error = { status: 'error', isFetching: false, errorUpdateCount: 1 } as const;
  const first = { status: 'pending', isFetching: true, errorUpdateCount: 0 } as const;
  const kind = (read: Parameters<typeof getPassesView>[0], centers = idle) =>
    getPassesView(read, centers).kind;

  assert.equal(kind(first), 'loading');
  assert.equal(kind(error), 'failed');
  // 라이브러리는 내용 없이 다시 읽기 시작하면 상태를 pending으로 되돌린다.
  assert.equal(kind({ ...first, errorUpdateCount: 1 }), 'failed');
  assert.equal(kind({ ...idle, data: list([]) }), 'empty');
  assert.equal(kind({ ...error, data: list([count]) }), 'cards');
});

test('접근을 잃으면 09의 결과가 나올 때까지 내용을 가린다', () => {
  const idle = { data: {}, status: 'success', isFetching: false, errorUpdateCount: 0 } as const;
  const failed = { ...idle, status: 'error', errorUpdateCount: 1 } as const;
  const lost = { ...idle, data: ACCESS_LOST } as const;
  const kind = (centers: typeof idle | typeof failed, isFetching = false) =>
    getPassesView(lost, { ...centers, isFetching }).kind;
  assert.equal(kind(idle, true), 'access-lost');
  assert.equal(kind(failed), 'centers-failed');
  assert.equal(kind(failed, true), 'centers-failed');
  assert.equal(kind(idle), 'failed');
});
