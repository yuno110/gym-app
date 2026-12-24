import assert from 'node:assert/strict';
import test from 'node:test';

import type { PersonalInfo } from '../signup/signup-form.ts';
import { checkProfile, getProfileNotice, PROFILE_TOO_YOUNG } from './profile-form.ts';

const TODAY = '2027-01-10';
const filled: PersonalInfo = { name: '하늘', birthDate: '2000-05-06', gender: 'female' };

test('고치지 않아도 저장할 수 있고, 만 14세 미만과 빈 실명은 막는다', () => {
  assert.deepEqual(checkProfile(filled, TODAY, null), { errors: {}, disabledReason: undefined });
  // 오늘 만 14세가 된 사람까지다.
  assert.equal(
    checkProfile({ ...filled, birthDate: '2013-01-10' }, TODAY, null).disabledReason,
    undefined,
  );
  const young = checkProfile({ ...filled, birthDate: '2013-01-11' }, TODAY, null);
  assert.equal(young.errors.birthDate, PROFILE_TOO_YOUNG);
  assert.equal(young.disabledReason, '표시된 항목을 고쳐 주세요');
  const empty = checkProfile({ ...filled, name: '' }, TODAY, null);
  assert.equal(empty.errors.name, '실명을 입력해 주세요');
  assert.equal(empty.disabledReason, '모든 항목을 입력해 주세요');
});

test('서버가 거절한 생년월일은 바꿀 때까지 그 칸에서 알린다', () => {
  const refused = checkProfile(filled, TODAY, '2000-05-06');
  assert.equal(refused.errors.birthDate, PROFILE_TOO_YOUNG);
  assert.equal(refused.disabledReason, '표시된 항목을 고쳐 주세요');
  assert.equal(checkProfile(filled, TODAY, '2000-05-07').disabledReason, undefined);
});

test('저장되지 않았으면 알리고, 입력 거절은 칸에서 알린다', () => {
  const rejected = (code: string) => getProfileNotice({ kind: 'rejected', code, refreshed: true });
  assert.equal(rejected('TEMPORARILY_UNAVAILABLE')?.title, '프로필을 저장하지 못했어요');
  assert.equal(getProfileNotice({ kind: 'expired', refreshed: true })?.kind, 'warn');
  assert.equal(rejected('INVALID_INPUT'), null);
  assert.equal(getProfileNotice({ kind: 'done', refreshed: false }), null);
});
