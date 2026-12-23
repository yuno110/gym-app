import assert from 'node:assert/strict';
import test from 'node:test';

import { checkPassword } from './password-rules.ts';

const check = (password: string) => checkPassword(password, password);
const failedRules = (password: string) =>
  check(password)
    .rules.filter((rule) => !rule.ok)
    .map((rule) => rule.label);

test('비밀번호 조건을 하나씩 판정한다', () => {
  assert.deepEqual(failedRules('Abcd1234!'), []);
  assert.deepEqual(failedRules('Abc123!'), ['8자 이상']);
  assert.deepEqual(failedRules('abcd1234!'), ['영문 대문자']);
  assert.deepEqual(failedRules('ABCD1234!'), ['영문 소문자']);
  assert.deepEqual(failedRules('Abcdefgh!'), ['숫자']);
  assert.deepEqual(failedRules('Abcd12345'), ['특수문자']);
  // 빈칸과 한글은 특수문자가 아니다. 서버의 목록과 같다.
  assert.deepEqual(failedRules('Abcd1234 가'), ['특수문자']);
  for (const special of '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~') {
    assert.deepEqual(failedRules(`Abcd1234${special}`), [], special);
  }
});

test('비밀번호 확인이 다르면 표시하고 막는다', () => {
  const result = checkPassword('Abcd1234!', 'Abcd1234');
  assert.equal(result.errors.confirm, '비밀번호가 일치하지 않아요');
  assert.equal(result.rules.at(-1)?.ok, false);
  assert.equal(result.hasProblem, true);
  // 아직 입력하지 않은 칸은 틀린 것이 아니다.
  assert.equal(checkPassword('', '').hasProblem, false);
  assert.equal(checkPassword('Abcd1234!', '').hasProblem, false);
});

test('서버처럼 UTF-8 72바이트까지 받는다', () => {
  const base = 'Aa1!';
  const tooLong = '비밀번호가 너무 길어요';
  assert.equal(check(base + 'a'.repeat(68)).hasProblem, false);
  assert.equal(check(base + 'a'.repeat(69)).errors.password, tooLong);
  assert.equal(check(base + 'a'.repeat(69)).hasProblem, true);
  // 한글은 한 자가 3바이트다.
  assert.equal(check(base + '가'.repeat(22)).errors.password, undefined);
  assert.equal(check(base + '가'.repeat(23)).errors.password, tooLong);
  assert.deepEqual(failedRules(base + 'a'.repeat(69)), []);
});
