import assert from 'node:assert/strict';
import test from 'node:test';

import { chooseCenter, getReadStatus, type Center, type ReadState } from './center-view.ts';

const [a, b, c] = ['a', 'b', 'c'].map((centerId) => ({ centerId }) as Center);
const done = { data: {}, status: 'success', isFetching: false, errorUpdateCount: 0 } as const;
const fetching = { ...done, isFetching: true };
const failed = { ...done, status: 'error', errorUpdateCount: 1 } as const;
const tabOf = (read: ReadState) => ({
  read,
  failedTitle: '탭 실패',
  accessLost: false,
});

test('고른 센터가 없으면 표시 순서의 첫 센터다', () => {
  assert.equal(chooseCenter([a, b], null), a);
});

test('새 센터가 앞에 승인돼도 고른 센터를 유지한다', () => {
  assert.equal(chooseCenter([c, a, b], 'a'), a);
});

test('고른 센터가 사라지면 남은 첫 센터, 하나도 없으면 센터 없음이다', () => {
  assert.equal(chooseCenter([b, c], 'a'), b);
  assert.equal(chooseCenter([], 'a'), null);
});

test('다시 읽는 동안에는 갱신 표시만 보인다', () => {
  assert.deepEqual(getReadStatus({ offline: false, centers: fetching }), { refreshing: true });
  assert.deepEqual(getReadStatus({ offline: false, centers: failed, tab: tabOf(fetching) }), {
    refreshing: true,
  });
});

test('실패를 보이면서 조용히 다시 읽는 동안에는 안내를 그대로 둔다', () => {
  const rechecking = { ...failed, isFetching: true };
  for (const read of [failed, rechecking]) {
    assert.deepEqual(getReadStatus({ offline: false, centers: rechecking, tab: tabOf(read) }), {
      refreshing: false,
      notice: { title: '탭 실패', description: '연결을 확인한 뒤 다시 시도해 주세요.' },
    });
  }
});

test('다시 읽지 못하면 안내는 하나이고 탭의 것이 먼저다', () => {
  const title = (input: Parameters<typeof getReadStatus>[0]) => getReadStatus(input).notice?.title;
  assert.equal(title({ offline: false, centers: failed, tab: tabOf(failed) }), '탭 실패');
  assert.equal(
    title({ offline: false, centers: failed, tab: tabOf(done) }),
    '센터 정보를 확인하지 못했어요',
  );
  assert.equal(title({ offline: false, centers: done, tab: tabOf(done) }), undefined);
  assert.equal(
    title({ offline: true, centers: failed, tab: tabOf(failed) }),
    '인터넷에 연결되어 있지 않아요',
  );
});

test('본문이 진행 표시나 실패를 보이는 동안에는 겹쳐 알리지 않는다', () => {
  const first = { status: 'pending', isFetching: true, errorUpdateCount: 0 } as const;
  const firstFailed = { status: 'error', isFetching: false, errorUpdateCount: 1 } as const;
  for (const read of [first, firstFailed]) {
    assert.deepEqual(getReadStatus({ offline: false, centers: failed, tab: tabOf(read) }), {
      refreshing: false,
    });
  }
  const accessLost = { ...tabOf(done), accessLost: true };
  assert.deepEqual(getReadStatus({ offline: false, centers: fetching, tab: accessLost }), {
    refreshing: false,
  });
});
