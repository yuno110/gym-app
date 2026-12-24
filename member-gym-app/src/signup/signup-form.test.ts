import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkInfo,
  emptyInfo,
  formatBirthDate,
  latestBirthDate,
  type SignupInfo,
} from './signup-form.ts';
import { isAgreed, isChanged, setAgreed } from '../terms/terms-consent.ts';

const TODAY = '2027-01-10';
const filled: SignupInfo = {
  phone: '010-0000-0021',
  password: 'Abcd1234!',
  confirm: 'Abcd1234!',
  name: '하늘',
  birthDate: '2000-05-06',
  gender: 'female',
};
const check = (change: Partial<SignupInfo>, today = TODAY) =>
  checkInfo({ ...filled, ...change }, today);

test('모두 맞으면 보낼 수 있고, 빠진 것이 있으면 막는다', () => {
  assert.equal(check({}).disabledReason, undefined);
  assert.equal(checkInfo(emptyInfo, TODAY).disabledReason, '모든 항목을 입력해 주세요');
  for (const change of [
    { phone: '010-0000-002' },
    { phone: '011-0000-0021' },
    { password: '', confirm: '' },
    { confirm: '' },
    { name: '' },
    { birthDate: '2000-05' },
    { gender: undefined },
  ]) {
    assert.equal(check(change).disabledReason, '모든 항목을 입력해 주세요', JSON.stringify(change));
  }
});

test('비밀번호가 약하거나 너무 길거나 확인과 다르면 막는다', () => {
  const long = `Aa1!${'a'.repeat(69)}`;
  for (const change of [
    { password: 'abcd1234!', confirm: 'abcd1234!' },
    { password: long, confirm: long },
    { confirm: 'Abcd1234' },
  ]) {
    assert.equal(check(change).disabledReason, '표시된 항목을 고쳐 주세요');
  }
});

test('잘못 채운 칸이 있으면 빈 칸보다 먼저 알린다', () => {
  const wrong = { name: '', birthDate: '2015-01-01' };
  assert.equal(check(wrong).disabledReason, '표시된 항목을 고쳐 주세요');
});

test('빈칸뿐인 실명은 받지 않는다', () => {
  assert.equal(check({ name: '  ' }).errors.name, '실명을 입력해 주세요');
  assert.equal(check({ name: '  ' }).disabledReason, '표시된 항목을 고쳐 주세요');
});

test('만 14세가 되는 당일부터 가입할 수 있다', () => {
  const young = '만 14세 미만은 가입할 수 없어요';
  assert.equal(check({ birthDate: '2013-01-10' }).errors.birthDate, undefined);
  assert.equal(check({ birthDate: '2013-01-11' }).errors.birthDate, young);
  assert.equal(check({ birthDate: '2027-01-11' }).errors.birthDate, young);
  assert.equal(latestBirthDate(TODAY), '2013-01-10');
  // 2월 29일생은 서버(DB의 날짜 + 14년)처럼 평년에 2월 28일부터다.
  assert.equal(check({ birthDate: '2012-02-29' }, '2026-02-27').errors.birthDate, young);
  assert.equal(check({ birthDate: '2012-02-29' }, '2026-02-28').errors.birthDate, undefined);
  assert.equal(latestBirthDate('2026-02-27'), '2012-02-27');
  assert.equal(latestBirthDate('2026-02-28'), '2012-02-29');
  assert.equal(latestBirthDate('2026-03-01'), '2012-03-01');
  assert.equal(latestBirthDate('2027-02-28'), '2013-02-28');
  assert.equal(latestBirthDate('2028-02-29'), '2014-02-28');
});

test('없는 날짜는 다시 확인하게 한다', () => {
  for (const birthDate of ['2000-02-30', '2001-02-29', '2000-13-01', '0000-01-01']) {
    assert.equal(check({ birthDate }).errors.birthDate, '생년월일을 다시 확인해 주세요', birthDate);
  }
});

test('생년월일은 숫자만 받아 하이픈을 넣는다', () => {
  assert.equal(formatBirthDate('2000'), '2000');
  assert.equal(formatBirthDate('200005'), '2000-05');
  assert.equal(formatBirthDate('2000.05.06'), '2000-05-06');
  assert.equal(formatBirthDate('2000-'), '2000');
});

test('동의는 원문의 ID에 묶여서, 원문이 바뀌면 풀린다', () => {
  const terms = (kind: 'service' | 'privacy', termId: string) => ({
    kind,
    termId,
    documentUrl: '',
    html: '',
  });
  const service = terms('service', 's1');
  const privacy = terms('privacy', 'p1');
  const consent = setAgreed({}, [service, privacy], true);
  assert.ok(isAgreed(consent, service) && isAgreed(consent, privacy));

  const renewed = terms('service', 's2');
  assert.equal(isAgreed(consent, renewed), false);
  assert.equal(isChanged(consent, renewed), true);
  assert.equal(isChanged(consent, privacy), false);
  // 스스로 동의를 푼 것은 바뀐 것이 아니다.
  assert.equal(isChanged(setAgreed(consent, [service], false), service), false);
});
