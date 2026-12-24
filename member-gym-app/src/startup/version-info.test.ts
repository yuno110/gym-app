import assert from 'node:assert/strict';
import test from 'node:test';

import { getVersionInfo } from './version-info.ts';

test('최신보다 낮을 때만 스토어로 보낸다', () => {
  const server = { latestBuild: 12, storeUrl: 'https://example.invalid/store' };
  assert.deepEqual(getVersionInfo(11, server), { latest: 12, storeUrl: server.storeUrl });
  assert.deepEqual(getVersionInfo(12, server), { latest: 12 });
  assert.deepEqual(getVersionInfo(13, server), { latest: 12 });
});
