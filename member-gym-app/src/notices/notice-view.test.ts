import assert from 'node:assert/strict';
import test from 'node:test';

import type { AnnouncementDetail } from '../../../contracts/generated/member/index.ts';
import {
  ACCESS_LOST,
  NOTICE_CHECKING,
  NOTICE_DELETED,
  NOTICE_DENIED,
  NOTICES_CLOSED,
} from '../queries/member-queries.ts';
import { getNoticeView } from './notice-view.ts';

const idle = { status: 'success', isFetching: false, errorUpdateCount: 0 } as const;
const error = { status: 'error', isFetching: false, errorUpdateCount: 1 } as const;
const first = { status: 'pending', isFetching: true, errorUpdateCount: 0 } as const;
const data = { title: '휴무' } as AnnouncementDetail;
const kind = (read: Parameters<typeof getNoticeView>[0], centers: typeof idle | typeof first = idle) =>
  getNoticeView(read, centers).kind;

test('처음 읽는 중, 실패, 받은 내용을 구별하고, 있던 내용은 실패해도 남긴다', () => {
  assert.equal(kind(first), 'loading');
  assert.equal(kind(error), 'failed');
  assert.deepEqual(getNoticeView({ ...error, data }, idle), { kind: 'ready', data });
});

test('볼 수 없는 까닭마다 다른 안내이고, 확인에 실패하면 단정하지 않는다', () => {
  assert.equal(kind({ ...idle, isFetching: true, data: NOTICE_CHECKING }), 'checking');
  assert.equal(kind({ ...error, data: NOTICE_CHECKING }), 'unconfirmed');
  assert.equal(kind({ ...error, isFetching: true, data: NOTICE_CHECKING }), 'unconfirmed');
  assert.equal(kind({ ...idle, data: NOTICE_DENIED }), 'denied');
  assert.equal(kind({ ...idle, data: NOTICE_DELETED }), 'deleted');
  assert.equal(kind({ ...idle, data: NOTICES_CLOSED }), 'closed');
  assert.equal(kind({ ...idle, data: ACCESS_LOST }, first), 'access-lost');
});
