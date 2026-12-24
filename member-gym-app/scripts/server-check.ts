/**
 * 로컬 Spring 서버에 앱의 api·세션 모듈을 직접 연결해 로그인부터 로그아웃까지 확인한다.
 * 켜는 법은 README의 "실제 서버로 시험하기"에 있다. 토큰과 비밀번호는 출력하지 않는다.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  completeSignup,
  isRegistered,
  sendOtp,
  setPassword,
  verifyOtp,
} from '../../contracts/generated/member/index';
import { getAppVersion } from '../src/api/app-version';
import * as auth from '../src/api/auth';
import type { SavedLogin } from '../src/api/auth-tokens';
import { callApi } from '../src/api/client';
import type { ApiResult } from '../src/api/result';
import { getProfile } from '../src/api/profile';
import { createSession, type AuthApi, type Ending } from '../src/session/session';
import { runVersionCheck } from '../src/startup/version-check';

// 문서에 있는 로컬 전용 가짜 번호와 고정 인증번호(backend의 application-local.yml)
const phone = '01000000001';
const otpCode = '123456';
const password = 'Example1!';
const unknownPhone = '01000000002';
const termIds: [string, string] = [
  '00000000-0000-4000-8000-00000000a001',
  '00000000-0000-4000-8000-00000000a002',
];

const host = new URL(process.env.EXPO_PUBLIC_API_BASE_URL ?? '').hostname;
assert.ok(['127.0.0.1', 'localhost'].includes(host), '이 PC에 띄운 서버에서만 실행해요.');

const calls: string[] = [];
let loseLogoutReply = false;
const api: AuthApi = {
  login: (...args) => (calls.push('A3'), auth.login(...args)),
  refresh: (...args) => (calls.push('A5'), auth.refresh(...args)),
  signupStatus: (...args) => (calls.push('02'), auth.signupStatus(...args)),
  verifyOtp: (...args) => (calls.push('A2'), auth.verifyOtp(...args)),
  setPassword: (...args) => (calls.push('A4'), auth.setPassword(...args)),
  completeSignup: (...args) => (calls.push('03'), auth.completeSignup(...args)),
  isRegistered: (...args) => (calls.push('01'), auth.isRegistered(...args)),
  getProfile: (...args) => (calls.push('X2'), getProfile(...args)),
  withdraw: (...args) => (calls.push('34'), auth.withdraw(...args)),
  async logout(...args) {
    calls.push('E1');
    const result = await auth.logout(...args);
    return loseLogoutReply ? { kind: 'no-response', reason: 'timeout' } : result;
  },
};

const disk = { login: null as SavedLogin | null, ending: null as Ending | null };
const openApp = () =>
  createSession({
    api,
    newRequestId: randomUUID,
    store: {
      readLogin: async () => disk.login,
      writeLogin: async (value) => void (disk.login = value),
      readEnding: async () => disk.ending,
      writeEnding: async (value) => void (disk.ending = value),
      readWithdrawal: async () => null,
      writeWithdrawal: async () => {},
    },
  });

function data<T>(result: ApiResult<T>): T {
  if (result.kind !== 'success') throw new Error(`실패: ${describe(result)}`);
  return result.data;
}
const describe = (result: { kind: string; status?: number; code?: string } | null) =>
  result ? [result.kind, result.status, result.code].filter(Boolean).join(' ') : '없음';

async function check(name: string, run: () => Promise<string | void>) {
  calls.length = 0;
  const detail = await run();
  console.log(`통과  ${name}${detail ? ` (${detail})` : ''}`);
}

await check('X1을 읽고 빌드 1은 통과한다', async () => {
  const result = await runVersionCheck(() => 1, () => getAppVersion('android'));
  assert.equal(result.kind, 'passed');
});

const { registered } = data(await callApi((signal) => isRegistered({ body: { phone }, signal })));
if (registered) {
  console.log('건너뜀 가입 미완료 (시험 회원이 이미 가입돼 있어요. 빈 DB에서만 볼 수 있어요)');
} else {
  data(await callApi((signal) => sendOtp({ body: { phone, purpose: 'sign_in' }, signal })));
  const body = { phone, code: otpCode, purpose: 'sign_in' as const };
  const { accessToken } = data(await callApi((signal) => verifyOtp({ body, signal })));
  data(await callApi((signal) => setPassword({ auth: accessToken, body: { password }, signal })));

  await check('가입 미완료면 E1로 끝낸 뒤 로그인 화면으로 갈 수 있다', async () => {
    const app = openApp();
    await app.start();
    assert.equal(await app.login(phone, password), null);
    assert.deepEqual(app.getState(), { kind: 'stopped', reason: 'incomplete', ended: true });
    assert.deepEqual(calls, ['A3', '02', 'E1']);
    assert.deepEqual(disk, { login: null, ending: null });
  });

  data(
    await callApi((signal) =>
      completeSignup({
        auth: accessToken,
        body: {
          name: '가상 회원',
          birthDate: '2000-01-01',
          gender: 'female',
          termIds,
          requestId: randomUUID(),
        },
        signal,
      }),
    ),
  );
}

let app = openApp();
await app.start();

await check('틀린 비밀번호', async () => {
  const failure = await app.login(phone, 'Wrong1234!');
  assert.equal(describe(failure), 'rejected 400 INVALID_INPUT');
  assert.equal(app.getState().kind, 'signed-out');
  assert.equal(disk.login, null);
});

await check('로그인', async () => {
  assert.equal(await app.login(phone, password), null);
  assert.equal(app.getState().kind, 'signed-in');
  return calls.join(' → ');
});

await check('껐다 켜면 A5와 02로 이어진다', async () => {
  app = openApp();
  await app.start();
  assert.equal(app.getState().kind, 'signed-in');
  return calls.join(' → ');
});

const { expiresAt } = data(await auth.refresh(disk.login!.refreshToken).then(remember));
/** 만료 시각을 보려고 A5를 직접 불렀으므로 새 토큰을 저장소에 넣고 앱을 다시 켠다. */
function remember(result: Awaited<ReturnType<typeof auth.refresh>>) {
  disk.login!.refreshToken = data(result).refreshToken;
  return result;
}
app = openApp();
await app.start();

const lifetime = expiresAt * 1000 - Date.now();
if (lifetime > 20_000) {
  console.log('건너뜀 접근 토큰 만료 (서버를 --gym.auth.jwt.access-token-ttl=5s로 띄우면 봐요)');
} else {
  await check('만료된 토큰으로 다섯 요청을 함께 보내도 A5는 한 번이다', async () => {
    await new Promise((resolve) => setTimeout(resolve, lifetime + 1500));
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => app.call(api.signupStatus)));
    assert.ok(results.every((result) => result.kind === 'success'));
    assert.equal(calls.filter((call) => call === 'A5').length, 1);
    assert.equal(calls.filter((call) => call === '02').length, 10);
    return `02 열 번, A5 한 번`;
  });
}

await check('이미 쓴 갱신 토큰을 다시 보내면 세션이 끊기고 로그인 화면으로 간다', async () => {
  const used = disk.login!.refreshToken;
  app = openApp();
  await app.start();
  assert.notEqual(disk.login!.refreshToken, used);
  assert.equal(describe(await auth.refresh(used)), 'rejected 401 SESSION_INVALID');
  assert.deepEqual(await app.call(api.signupStatus), { kind: 'dropped' });
  assert.deepEqual(app.getState(), { kind: 'signed-out', notice: 'gone' });
  assert.equal(disk.login, null);
});

await check('로그아웃', async () => {
  await app.login(phone, password);
  const { refreshToken } = disk.login!;
  calls.length = 0;
  await app.logout();
  assert.deepEqual(app.getState(), { kind: 'signed-out' });
  assert.deepEqual(disk, { login: null, ending: null });
  assert.equal(describe(await auth.refresh(refreshToken)), 'rejected 401 SESSION_INVALID');
  return calls.join(' → ');
});

await check('E1 응답을 잃고 꺼져도 다시 켜면 이어서 끝낸다', async () => {
  await app.login(phone, password);
  loseLogoutReply = true;
  await app.logout();
  assert.equal(app.getState().kind, 'hold');
  assert.ok(disk.ending);
  loseLogoutReply = false;

  calls.length = 0;
  app = openApp();
  await app.start();
  assert.deepEqual(app.getState(), { kind: 'signed-out' });
  assert.deepEqual(disk, { login: null, ending: null });
  return `다시 켠 뒤 ${calls.join(' → ')}`;
});

await check('같은 앱에서 E1을 같은 키로 다시 보내 SESSION_INVALID가 와도 완료다', async () => {
  await app.login(phone, password);
  loseLogoutReply = true;
  await app.logout();
  loseLogoutReply = false;
  calls.length = 0;
  await app.start();
  assert.deepEqual(app.getState(), { kind: 'signed-out' });
  return `확인 재개 뒤 ${calls.join(' → ')}`;
});

await check('다섯 번 틀리면 잠기고 남은 시간을 준다', async () => {
  let failure = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    failure = await app.login(unknownPhone, 'Wrong1234!');
  }
  assert.equal(describe(failure), 'rejected 429 LOGIN_LOCKED');
  const seconds = failure?.kind === 'rejected' ? failure.retryAfterSeconds : undefined;
  assert.ok(seconds && seconds > 0);
  return `Retry-After ${seconds}초`;
});
