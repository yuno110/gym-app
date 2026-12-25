import assert from 'node:assert/strict';
import test from 'node:test';

import type { PassList } from '../../../contracts/generated/member/index.ts';
import { ACCESS_LOST } from '../queries/member-queries.ts';
import {
  getPassesView,
  getPassFace,
  getPassHead,
  getUseRow,
  isPassSettled,
  type Pass,
} from './pass-view.ts';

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

test('전체가 0회여도 링을 그릴 수 있다', () => {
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

test('상세의 머리는 기간 전체와 취소 가능 횟수를 보인다', () => {
  const head = (change: Partial<Pass>) => getPassHead({ ...count, cancelsLeft: 2, ...change }, today);
  assert.equal(head({}).period, '1월 1일 ~ 3월 31일 · 80일 남음');
  assert.equal(head({ endsOn: today }).period, '1월 1일 ~ 1월 10일 · 오늘까지');
  assert.equal(
    head({ status: 'upcoming', startsOn: '2027-02-01' }).period,
    '2월 1일 ~ 3월 31일',
  );
  assert.deepEqual(head({}).more, ['취소 가능 횟수', '2회']);
  assert.deepEqual(head({ cancelsLeft: null }).more, ['취소 가능 횟수', '제한 없음']);
});

test('사용 내역은 수업과 종류, 증감, 처리 시각을 보인다', () => {
  const lesson = { title: '기초 요가', startsAt: '2027-01-19T10:00:00Z', endsAt: '' };
  const entry = { createdAt: '2027-01-10T01:00:00Z', delta: -1, kind: 'debit', lesson } as const;
  assert.deepEqual(getUseRow(entry, today), {
    name: '기초 요가',
    kind: '차감 · 1월 19일 (화) 19:00',
    delta: '−1회',
    gained: false,
    at: '1월 10일 10:00',
  });
  const adjust = getUseRow({ ...entry, delta: 2, kind: 'adjust', lesson: null }, today);
  assert.deepEqual([adjust.name, adjust.kind, adjust.delta], ['센터 조정', undefined, '+2회']);
});

test('알림에서 온 수강권은 다시 읽을 때까지 기다리고, 읽었는데 카드가 없으면 그만 기다린다', () => {
  const read = (status: 'success' | 'error', isFetching: boolean, passes: Pass[]) => ({
    data: { passes, manageableHolds: [] },
    status,
    isFetching,
    errorUpdateCount: 0,
  });
  assert.equal(isPassSettled(read('success', true, []), 'p1'), false);
  assert.equal(isPassSettled(read('success', true, [count]), 'p1'), false);
  assert.equal(isPassSettled(read('success', false, [count]), 'p1'), true);
  assert.equal(isPassSettled(read('success', false, []), 'p1'), true);
  assert.equal(isPassSettled(read('error', false, [count]), 'p1'), true);
  assert.equal(isPassSettled(read('error', false, []), 'p1'), false);
});
