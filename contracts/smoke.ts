import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as member from './generated/member';
import * as admin from './generated/admin';
import { client as memberClient } from './generated/member/client.gen';
import { client as adminClient } from './generated/admin/client.gen';
import { capture, failure, report, requestValidator, success } from './tools/verify';

type Fixtures = {
  port: number; centerId: string; otherCenter: string; operatorPassword: string; phonePort: number; member: string;
  share: string; service: string; privacy: string; today: string;
  signup: { phone: string; code: string; nextPhone: string; nextCode: string };
};
const f: Fixtures & { admin: string } = { ...JSON.parse(readFileSync(0, 'utf8')), admin: '' };
assert.ok(Number.isInteger(f.port));
const baseUrl = 'http://127.0.0.1:' + f.port;
memberClient.setConfig({ baseUrl });
adminClient.setConfig({ baseUrl, credentials: 'include' });
memberClient.interceptors.request.use(capture);
adminClient.interceptors.request.use(capture);
const key = () => ({ requestId: randomUUID() });
const path = { centerId: f.centerId };
const center = { get auth() { return f.admin; }, path };
const password = 'Aa1!' + randomUUID();
const day = (offset: number) => new Date(Date.parse(f.today) + offset * 86400000).toISOString().slice(0, 10);

// Node Fetch에는 브라우저 쿠키 저장소가 없다. 시험에서만 응답 쿠키를 다음 한 요청에 직접 연결한다.
const headers = { Origin: 'http://localhost:5173', 'X-Admin-Request': '1' } as const;
type LoginInput = Parameters<typeof admin.adminLogin>[0]['body'];
/** 직원 로그인. 앱 관리자의 중간 단계가 오면 실패한다. */
async function staffLogin(body: LoginInput) {
  const login = await success(admin.adminLogin({ headers, body }));
  assert.ok(!('step' in login));
  return login;
}
const cookieOf = (response: Response | undefined, name: string) => response?.headers.getSetCookie()
  .find(value => value.startsWith(name + '='))?.split(';')[0] ?? '';
/** 시험 쪽 인증 앱. QR 그림만 보내고 앞 구간·지금·다음 구간의 번호를 받는다. */
async function scan(qrPng: string): Promise<string[]> {
  return (await fetch('http://127.0.0.1:' + f.phonePort, { method: 'POST', body: qrPng })).json();
}
/** 비밀번호 단계. 다음 호출에 붙일 시도와 전용 쿠키를 돌려준다. */
async function operatorStep(step: 'enroll' | 'verify') {
  const call = admin.adminLogin({ headers, body: { loginId: 'contract.operator', password: f.operatorPassword } });
  const login = await success(call);
  assert.ok('step' in login && login.step === step);
  const cookie = cookieOf((await call).response, '__Secure-gym-admin-otp');
  assert.ok(cookie.length > 40);
  return { challengeId: login.challengeId, headers: { ...headers, Cookie: cookie } };
}
/** 앱 관리자의 첫 등록, 다음 로그인, 기기 교체와 취소. */
async function signInOperator() {
  const first = await operatorStep('enroll');
  const { qrPng } = await success(admin.adminOtpEnroll({ headers: first.headers, body: { challengeId: first.challengeId } }));
  const numbers = await scan(qrPng);
  await failure(admin.adminOtpVerify({ headers, body: { challengeId: first.challengeId, code: numbers[0] } }), 403, 'ACCESS_DENIED');
  const enrolled = await success(admin.adminOtpVerify({ headers: first.headers, body: { challengeId: first.challengeId, code: numbers[0] } }));
  const next = await operatorStep('verify');
  await failure(admin.adminOtpEnroll({ headers: next.headers, body: { challengeId: next.challengeId } }), 403, 'ACCESS_DENIED');
  await failure(admin.adminOtpVerify({ headers: next.headers, body: { challengeId: next.challengeId, code: numbers[0] } }), 400, 'INVALID_INPUT');
  const call = admin.adminOtpVerify({ headers: next.headers, body: { challengeId: next.challengeId, code: numbers[1] } });
  const { accessToken: auth } = await success(call);
  assert.ok(cookieOf((await call).response, '__Secure-gym-admin').length > 40);
  await failure(admin.adminOtpVerify({ headers: next.headers, body: { challengeId: next.challengeId, code: numbers[2] } }), 409, 'STATE_CHANGED');
  assert.deepEqual(await success(admin.adminOtpStatus({ auth })),
    { registered: true, version: 1, replacementId: null, state: 'none', expiresAt: null });
  const start = () => success(admin.adminOtpReplace({ headers, auth, body: { password: f.operatorPassword } }));
  const dropped = await start();
  const { replacementId } = dropped;
  assert.deepEqual(await success(admin.adminOtpStatus({ auth })),
    { registered: true, version: 1, replacementId, state: 'pending', expiresAt: dropped.expiresAt });
  assert.deepEqual(await success(admin.adminOtpReplaceCancel({ headers, auth, body: { replacementId } })),
    { replacementId, state: 'cancelled', version: 1 });
  const chosen = await start();
  const body = { replacementId: chosen.replacementId, expectedVersion: chosen.version, code: (await scan(chosen.qrPng))[0] };
  assert.deepEqual(await success(admin.adminOtpReplaceConfirm({ headers, auth, body })),
    { replacementId: chosen.replacementId, state: 'completed', version: 2 });
  await failure(admin.adminOtpReplaceConfirm({ headers, auth, body }), 409, 'STATE_CHANGED');
  await failure(admin.adminMe({ auth: enrolled.accessToken }), 401, 'SESSION_INVALID');
  return auth;
}

async function signInAdmin(temporary: string) {
  const loginId = ' Contract.Head ';
  const first = await staffLogin({ loginId, password: temporary });
  assert.equal(first.passwordChangeRequired, true);
  await failure(admin.adminMe({ auth: first.accessToken }), 403, 'ACCESS_DENIED');
  await success(admin.adminInitialPassword({ headers, auth: first.accessToken, body: { password } }));
  await failure(admin.adminMe({ auth: first.accessToken }), 401, 'SESSION_INVALID');
  const normal = admin.adminLogin({ headers, body: { loginId, password } });
  const signed = await success(normal);
  assert.ok(!('step' in signed) && !signed.passwordChangeRequired);
  const cookie = (await normal).response?.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie && cookie.startsWith('__Secure-gym-admin='));
  const rotated = await success(admin.adminRefresh({ headers: { ...headers, Cookie: cookie } }));
  f.admin = rotated.accessToken;
  const auth = f.admin;
  assert.deepEqual(await success(admin.adminMe({ auth })), {
    accountId: rotated.accountId, loginId: 'contract.head', isAppAdmin: false,
  });
  const [membership] = await success(admin.adminCenters({ auth }));
  assert.equal(membership.role, 'head');
  assert.equal(membership.centerId, f.centerId);
  await success(admin.adminPasswordCheck({ headers, auth, body: { password } }));
  await success(admin.adminPassword({ headers, auth, body: { password: 'Abc!3' + randomUUID() } }));
}

async function startup() {
  const ios = await success(member.appVersions({ path: { platform: 'ios' } }));
  assert.deepEqual(ios, { platform: 'ios', minimumBuild: 10, latestBuild: 12, storeUrl: 'https://example.invalid/store' });
  await failure(member.appVersions({ path: { platform: 'android' } }), 503, 'TEMPORARILY_UNAVAILABLE');
  await failure(member.signupStatus(), 401, 'SESSION_INVALID');
  await failure(member.signupStatus({ auth: f.admin }), 403, 'ACCESS_DENIED');
  await failure(admin.listJoinRequests({ path, auth: f.member }), 403, 'ACCESS_DENIED');
  await failure(admin.listJoinRequests({ path: { centerId: f.otherCenter }, auth: f.admin }), 403, 'ACCESS_DENIED');
  assert.equal((await success(admin.listJoinRequests(center))).length, 0);

  const { phone, code, nextPhone, nextCode } = f.signup;
  const profile = { name: '계약 시험', birthDate: '2000-01-01', gender: 'female' } as const;
  assert.equal((await success(member.isRegistered({ body: { phone } }))).registered, false);
  const signup = await success(member.verifyOtp({ body: { phone, code, purpose: 'sign_in' } }));
  const session = { auth: signup.accessToken };
  assert.equal((await success(member.signupStatus(session))).registered, false);
  await failure(member.getProfile(session), 403, 'SIGNUP_INCOMPLETE');
  await failure(member.listMyCenters(session), 403, 'SIGNUP_INCOMPLETE');
  await failure(member.getCommandResult({ ...session, body: {
    ...path, ...key(), operation: 'request_join', input: { termId: f.share },
  } }), 403, 'SIGNUP_INCOMPLETE');
  await success(member.setPassword({ ...session, body: { password } }));
  const termIds: [string, string] = [f.service, f.privacy];
  const registered = await success(member.completeSignup({ ...session, body: { ...profile, termIds, ...key() } }));
  for (let i = 1; i < 5; i++) {
    assert.equal((await success(member.isRegistered({ body: { phone } }))).registered, true);
  }
  await failure(member.isRegistered({ body: { phone } }), 429, 'PHONE_STATUS_RATE_LIMITED');
  await failure(member.login({ body: { phone, password: randomUUID() } }), 400, 'INVALID_INPUT');
  const login = await success(member.login({ body: { phone, password } }));
  const refreshed = await success(member.refresh({ body: { refreshToken: login.refreshToken } }));
  assert.ok(refreshed.sessionId === login.sessionId && refreshed.refreshToken !== login.refreshToken);
  await failure(member.refresh({ body: { refreshToken: randomUUID() } }), 401, 'SESSION_INVALID');
  const auth = refreshed.accessToken;
  assert.equal((await success(member.signupStatus({ auth }))).registered, true);
  assert.deepEqual(await success(member.listMyCenters({ auth })), {
    active: [], requests: [], globalUnread: false, today: f.today,
  });
  const updated = await success(member.updateProfile({ auth, body: { ...profile, name: '변경 시험', ...key() } }));
  assert.ok(registered.memberId === updated.memberId);
  const kinds = ['registration', 'disconnected', 'booked', 'promoted', 'booking_cancelled', 'wait_ended', 'class_cancelled',
    'class_reminder', 'pass_issued', 'pass_changed', 'pass_expiring', 'announcement'] as const;
  const items = kinds.map(kind => ({ kind, enabled: true }));
  const mine = { ...profile, name: '변경 시험', loginMethod: 'phone', pushEnabled: true, items };
  assert.deepEqual(await success(member.getProfile({ auth })), { ...mine, phone: '82' + phone.slice(1) });
  await success(member.passwordCheck({ auth, body: { password } }));
  const change = { auth, body: { phone: nextPhone, purpose: 'change_phone' as const } };
  await success(member.sendOtp(change));
  await failure(member.sendOtp(change), 429, 'OTP_RATE_LIMITED');
  const move = { auth, body: { phone: nextPhone, code: nextCode } };
  await failure(member.changePhone({ ...move, body: { ...move.body, code: '000000' } }), 400, 'INVALID_INPUT');
  await success(member.changePhone(move));
  await failure(member.changePhone(move), 409, 'PHONE_UNCHANGED');
  assert.deepEqual(await success(member.getProfile({ auth })), { ...mine, phone: '82' + nextPhone.slice(1) });
  const device = await success(member.registerDevice({
    auth, body: { token: randomUUID(), platform: 'ios', reset: false, ...key() },
  }));
  // 31은 보낸 항목만 바꾸고 X8은 정규화한 입력으로 결과를 찾는다.
  const quiet = { items: [{ kind: 'announcement' as const, enabled: false }], ...key() };
  await success(member.setPushPreferences({ auth, body: quiet }));
  assert.deepEqual((await success(member.getProfile({ auth }))).items.filter(item => !item.enabled), quiet.items);
  assert.deepEqual(await success(member.getCommandResult({ auth, body: { operation: 'set_push_preferences', requestId: quiet.requestId,
    input: { pushEnabled: null, items: quiet.items } } })), { state: 'DONE', result: {} });
  await failure(member.setPushPreferences({ auth, body: { ...quiet, pushEnabled: false } }), 409, 'REQUEST_CONFLICT');
  await failure(member.setPushPreferences({ auth, body: key() }), 400, 'INVALID_INPUT');
  await success(member.setPushPreferences({ auth, body: { pushEnabled: true, items, ...key() } }));
  // 보낸 적 없는 기기와 만든 적 없는 참조는 빈 배열이다. 내용이 있는 응답은 백엔드 시험이 확인한다.
  const phoneQuery = { deviceId: device.deviceId };
  assert.deepEqual(await success(member.readPushDelivery({ auth, query: { reference: 'unknown', ...phoneQuery } })), []);
  assert.deepEqual(await success(member.listPendingPushDeliveries({ auth, query: phoneQuery })), []);
  await failure(member.logout({ auth, body: key() }), 409, 'STATE_CHANGED');
  await success(member.logout({ auth, body: { deviceId: device.deviceId, ...key() } }));
  await failure(member.signupStatus({ auth }), 401, 'SESSION_INVALID');
  await failure(member.getProfile({ auth }), 401, 'SESSION_INVALID');
  return (await success(member.login({ body: { phone: nextPhone, password } }))).accessToken;
}

async function apply(auth: string) {
  const body = { termId: f.share, ...key() };
  const { joinRequestId } = await success(member.requestJoin({ auth, path, body }));
  assert.ok(joinRequestId);
  assert.ok((await success(member.listMyCenters({ auth }))).requests.some(c => c.status === 'pending'));
  const result = await success(member.getCommandResult({ auth, body: {
    ...path, operation: 'request_join', requestId: body.requestId, input: { termId: f.share },
  } }));
  assert.ok(result.state === 'DONE' && 'joinRequestId' in result.result && result.result.joinRequestId === joinRequestId);
  return { ...path, joinRequestId };
}

async function approve(auth: string) {
  const target = { auth: f.admin, path: await apply(auth) };
  const queue = await success(admin.listJoinRequests(center));
  const review = await success(admin.listLinkCandidates(target));
  assert.match(queue[0].requestedAt, /Z$/);
  assert.ok(queue[0].consented && queue[0].profileVersion === review.profileVersion && review.mode === 'new');
  await success(admin.approveJoin({ ...target, body: { ...key(), review: review.review, mode: 'new', confirmed: true } }));
  const { centerMemberId } = await success(admin.getApprovedLink(target));
  const list = await success(member.listMyCenters({ auth }));
  assert.ok(list.globalUnread && list.active[0].centerId === f.centerId && list.requests.length === 0);
  await success(member.reorderCenters({ auth, body: { centerIds: [f.centerId], ...key() } }));
  return centerMemberId;
}

async function registration(auth: string) {
  assert.equal((await success(member.searchCenters({ auth, query: { query: '계약' } }))).length, 1);
  await success(member.cancelJoin({ auth, path: await apply(auth), body: key() }));
  const rejected = await apply(auth);
  const body = key();
  await success(admin.rejectJoin({ auth: f.admin, path: rejected, body }));
  await success(member.deleteRejectedJoin({ auth, path: rejected, body: key() }));
  const check = { auth: f.admin, body: { ...path, ...body, operation: 'reject_join' as const,
    input: { joinRequestId: rejected.joinRequestId } } };
  await failure(admin.getCommandResult({ ...check, auth }), 403, 'ACCESS_DENIED');
  await failure(admin.getCommandResult({ ...check, body: { ...check.body, centerId: f.otherCenter } }),
    403, 'ACCESS_DENIED');
  assert.deepEqual(await success(admin.getCommandResult(check)), { state: 'DONE', result: {} });
  assert.deepEqual(await success(admin.getCommandResult({ ...check, body: { ...check.body, ...key() } })),
    { state: 'UNKNOWN' });
  assert.ok((await success(member.listNotifications({ auth }))).some(n => n.registrationResult === 'rejected'));
  return approve(auth);
}

async function createLesson(classTypeId: string) {
  const create = requestValidator('41');
  const lookup = requestValidator('X8');
  const base = {
    classTypeId, title: '예약 시험', description: '', instructorName: '강사', capacity: 1, isVisible: true,
    waitCapacity: null,
  };
  const times = (date: string, fraction: string) => ({
    startsAt: date + 'T11:00:00' + fraction + '+09:00', endsAt: date + 'T03:00:00' + fraction + 'Z',
  });
  // 한쪽 필드만 바꿔 41과 X8의 전체 요청을 각각 검사한다. 계약 밖의 값은 전송하지 않는다.
  const request = key();
  const query = { ...path, ...request, operation: 'create_class' as const };
  for (const digits of [0, 1, 6, 7, 9]) {
    const sample = times(day(2), digits ? '.' + '1'.repeat(digits) : '');
    for (const field of ['startsAt', 'endsAt'] as const) {
      const input = { ...base, ...times(day(2), ''), [field]: sample[field] };
      assert.equal(create({ ...input, ...request }), digits <= 6, '41 ' + field + ' ' + digits);
      assert.equal(lookup({ ...query, input }), digits <= 6, 'X8 ' + field + ' ' + digits);
    }
  }
  const open = async (date: string, fraction: string) => {
    const input = { ...base, ...times(date, fraction) };
    const { requestId } = key();
    const result = await success(admin.createClass({ ...center, body: { ...input, requestId } }));
    assert.deepEqual(await success(admin.getCommandResult({ auth: f.admin, body: {
      ...path, operation: 'create_class', requestId, input,
    } })), { state: 'DONE', result });
    return result;
  };
  await open(day(3), '');
  return open(day(2), '.123456');
}

async function bookings(a: string, b: string, first: string, second: string) {
  const type = { name: '시범 수업', ...key() };
  const { classTypeId } = await success(admin.createClassType({ ...center, body: type }));
  await failure(admin.createClassType({ ...center, body: { ...type, name: '다른 입력' } }), 409, 'REQUEST_CONFLICT');
  const { classId } = await createLesson(classTypeId);
  const issue = (centerMemberId: string, totalUses: number) => success(admin.issuePass({ ...center, body: {
    centerMemberId, name: '시험권', kind: 'count', startsOn: f.today, endsOn: day(30), totalUses,
    cancelLimit: 1, holdDaysLimit: 10, holdCountLimit: 3, classTypeIds: [classTypeId], ...key(),
  } }));
  const { passId } = await issue(first, 3);
  const passB = (await issue(second, 1)).passId;
  const lesson = { auth: f.admin, path: { ...path, classId } };
  const owner = { auth: f.admin, path: { ...path, centerMemberId: first } };
  const passA = { auth: f.admin, path: { ...path, passId } };
  const query = { fromDate: f.today, untilDate: day(31) };
  const hold = async (start: number) => (await success(member.createHold({ auth: a, path: { passId },
    body: { startsOn: day(start), requestedEnd: day(start + 1), ...key() } }))).holdId;
  await success(member.cancelHold({ auth: a, path: { holdId: await hold(10) }, body: key() }));
  await success(admin.adminCancelHold({ auth: f.admin, path: { ...path, holdId: await hold(8) }, body: key() }));
  await success(member.endHold({ auth: a, path: { holdId: await hold(0) }, body: key() }));
  await success(admin.changePassEnd({ ...passA, body: { endsOn: day(35), ...key() } }));

  const classes = await success(member.listClasses({ auth: a, path, query: { day: day(2) } }));
  assert.equal(classes[0].startsAt, day(2) + 'T02:00:00.123456Z');
  assert.equal(classes[0].endsAt, day(2) + 'T03:00:00.123456Z');
  assert.ok(classes[0].choices[0].eligible);
  const { bookingId } = await success(member.bookClass({ auth: a, body: { classId, passId, ...key() } }));
  const wait = () => success(member.joinWaitlist({ auth: b, body: { classId, passId: passB, ...key() } }));
  await failure(member.bookClass({ auth: b, body: { classId, passId: passB, ...key() } }), 409, 'CLASS_FULL');
  await success(member.cancelWait({ auth: b, path: await wait(), body: key() }));
  await success(admin.adminCancelWait({ auth: f.admin, path: { ...path, ...await wait() }, body: key() }));
  const queued = await wait();
  const roster = await success(admin.getClassRoster(lesson));
  assert.ok(roster.waiting[0].waitNo !== null && roster.confirmed.length === 1);
  await success(member.getClassOptions({ auth: b, path: { classId } }));
  const cancel = key();
  await success(member.cancelBooking({ auth: a, path: { bookingId }, body: cancel }));
  const recovered = await success(member.getCommandResult({
    auth: a, body: { ...cancel, operation: 'cancel_booking', input: { bookingId } },
  }));
  assert.deepEqual(recovered, { state: 'DONE', result: { bookingId } });
  const schedule = async (auth: string) => {
    const { today } = await success(member.listMyCenters({ auth }));
    return success(member.listMyBookings({ auth, path, query: { fromDate: today, untilDate: '9999-12-31' } }));
  };
  assert.equal((await schedule(a)).length, 0);
  const promoted = await schedule(b);
  assert.ok(promoted[0].bookingId === queued.bookingId && promoted[0].status === 'confirmed');
  assert.equal(promoted[0].period, 'upcoming');
  const detail = await success(member.getClassOptions({ auth: b, path: { classId } }));
  assert.equal(detail.mine?.bookingId, queued.bookingId);
  assert.deepEqual((await success(member.getCalendar({ auth: b, path, query })))[0].marks, ['confirmed']);
  const card = (await success(member.listPasses({ auth: a, path }))).passes[0];
  assert.ok(card.remainingUses === 3 && card.cancelsLeft === 0);
  assert.equal((await success(member.listPasses({ auth: b, path }))).passes[0].remainingUses, 0);
  assert.deepEqual(await success(member.getPassHistory({ auth: a, path: { passId } })), card.history);
  const cancelled = await success(member.listNotifications({ auth: a, query: path }));
  assert.equal(cancelled.filter(n => n.kind === 'booking_cancelled').length, 1);
  const notices = await success(member.listNotifications({ auth: b, query: path }));
  assert.equal(notices.filter(n => n.kind === 'promoted').length, 1);

  const proxy = await success(admin.adminBook({ ...center, body: { centerMemberId: first, classId, passId, ...key() } }));
  const headCancel = key();
  await success(admin.adminCancelBooking({ auth: f.admin, path: { ...path, ...proxy }, body: headCancel }));
  assert.deepEqual(await success(admin.getCommandResult({ auth: f.admin, body: {
    ...path, ...headCancel, operation: 'admin_cancel_booking', input: { ...proxy, note: null },
  } })), { state: 'DONE', result: proxy });
  await coachPermissions(first, classId, passId);
  await success(admin.adjustUses({ ...passA, body: { delta: 1, note: '시험', ...key() } }));
  await success(admin.revokePass({ ...passA, body: key() }));
  assert.ok((await success(admin.getCenterMember(owner))).passes?.[0].revokedAt);
  await success(admin.adminDisconnect({ ...owner, body: key() }));
  assert.equal((await success(member.previewDisconnect({ auth: b, path }))).cancelCount, 1);
  await success(member.disconnectCenter({ auth: b, path, body: key() }));
}

async function coachPermissions(centerMemberId: string, classId: string, passId: string) {
  const loginId = 'contract.permissions';
  const coach = await success(admin.issueCoach({ ...center, body: { ...key(), loginId, permissions: ['member_read'] } }));
  assert.ok('temporaryPassword' in coach);
  const first = await staffLogin({ loginId, password: coach.temporaryPassword });
  await success(admin.adminInitialPassword({ auth: first.accessToken, headers, body: { password } }));
  const { accessToken: auth } = await staffLogin({ loginId, password });
  let version = 1;
  const change = (permissions: admin.StaffPermissions) => success(admin.replaceCoachPermissions({
    auth: f.admin, path: { ...path, accountId: coach.accountId }, body: { ...key(), expectedVersion: version++, permissions },
  }));
  const { bookingId } = await success(admin.adminBook({ ...center, body: { centerMemberId, classId, passId, ...key() } }));
  const detail = () => admin.getCenterMember({ auth, path: { ...path, centerMemberId } });
  const roster = () => admin.getClassRoster({ auth, path: { ...path, classId } });
  const minimal = await success(detail());
  assert.ok(!('passes' in minimal));
  for (const row of minimal.bookings) {
    assert.equal(row.title, '예약 시험');
    assert.deepEqual(Object.keys(row).sort(), ['attendance', 'endsAt', 'startsAt', 'status', 'title']);
  }
  await failure(roster(), 403, 'ACCESS_DENIED');
  await change(['schedule_read', 'roster_read']);
  await failure(detail(), 403, 'ACCESS_DENIED');
  const entries = (await success(roster())).confirmed;
  assert.ok(entries.some(row => row.bookingId === bookingId));
  for (const row of entries) {
    assert.ok(row.name);
    assert.deepEqual(Object.keys(row).sort(), ['attendance', 'bookingId', 'centerMemberId', 'name', 'status', 'waitNo']);
  }
  await change(['member_read', 'booking_manage']);
  await failure(roster(), 403, 'ACCESS_DENIED');
  const read = async () => (await success(detail())).bookings.find(b => b.bookingId === bookingId);
  const before = await read();
  assert.ok(before?.cancelReview && before.noteRequired === false && before.warningRequired === false);
  assert.ok(!('passId' in before) && !('classId' in before));
  const request = key();
  const review = { cancelReview: before.cancelReview, warningConfirmed: false };
  const query = { ...path, ...request, operation: 'admin_cancel_booking' as const };
  const cancelSchema = requestValidator('51');
  const querySchema = requestValidator('X8');
  for (const fields of [
    { cancelReview: null }, { warningConfirmed: null }, { cancelReview: null, warningConfirmed: null },
    { ...review, note: 123 }, { ...review, note: true },
  ]) {
    assert.equal(cancelSchema({ ...request, ...fields }), false);
    assert.equal(querySchema({ ...query, input: { bookingId, note: null, ...fields } }), false);
  }
  const input = { bookingId, note: null, ...review };
  const lookup = () => admin.getCommandResult({ auth, body: { ...query, input } });
  assert.deepEqual(await read(), before);
  await success(admin.adminCancelBooking({ auth, path: { ...path, bookingId }, body: { ...request, ...review } }));
  assert.deepEqual(await success(lookup()), { state: 'DONE', result: { bookingId } });
  await change(['member_read', 'pass_read']);
  await failure(lookup(), 403, 'ACCESS_DENIED');
  const withPass = await success(detail());
  assert.ok(withPass.passes?.some(p => p.passId === passId));
  assert.ok(withPass.bookings.every(b => b.passId === passId && !('bookingId' in b)));
}

async function staffAccounts() {
  const auth = await signInOperator();
  const gyms = await success(admin.listStaffCenters({ auth }));
  assert.ok(gyms.some(gym => gym.centerId === path.centerId && !gym.headIssued));
  const issue = { auth, path, body: { ...key(), loginId: 'contract.head' } };
  const head = await success(admin.issueHead(issue));
  assert.ok('temporaryPassword' in head);
  const accountId = head.accountId;
  const check = { auth, body: { ...path, requestId: issue.body.requestId,
    operation: 'issue_head' as const, input: { loginId: issue.body.loginId } } };
  assert.deepEqual(await success(admin.getCommandResult(check)), { state: 'DONE', result: { accountId } });
  assert.deepEqual(await success(admin.issueHead(issue)), { accountId });
  await signInAdmin(head.temporaryPassword);
  const headPath = { accountId };
  const account = await success(admin.getStaffAccount({ auth, path: headPath }));
  assert.ok(account.role === 'head' && account.version === 1);
  const input = { loginId: 'contract.coach', permissions: ['member_read', 'history_read', 'pass_read'] as admin.StaffPermissions };
  const request = key();
  const coach = await success(admin.issueCoach({ ...center, body: { ...input, ...request } }));
  assert.ok('temporaryPassword' in coach);
  const target = { auth: f.admin, path: { ...path, accountId: coach.accountId } };
  assert.equal((await success(admin.listCoaches(center))).length, 1);
  assert.ok((await success(admin.getCoach(target))).active);
  // 앱 관리자는 고른 센터에서 최고 관리자와 같은 코치를 읽는다.
  assert.deepEqual(await success(admin.listCoaches({ auth, path })), await success(admin.listCoaches(center)));
  assert.ok(!(await success(admin.listStaffAccounts({ auth }))).some(row => row.accountId === coach.accountId));
  const command = { ...path, ...request, input, operation: 'issue_coach' as const };
  assert.deepEqual(await success(admin.getCommandResult({ auth: f.admin, body: command })),
    { state: 'DONE', result: { accountId: coach.accountId } });
  // 결과를 모르면 원 변경은 재전송하지 않는다.
  assert.deepEqual(await success(admin.getCommandResult({ auth: f.admin, body: { ...command, ...key() } })),
    { state: 'UNKNOWN' });
  const restricted = await staffLogin({ loginId: input.loginId, password: coach.temporaryPassword });
  await success(admin.adminInitialPassword({ auth: restricted.accessToken, headers, body: { password } }));
  const worker = await staffLogin({ loginId: input.loginId, password });
  const scope = { auth: worker.accessToken, path };
  await failure(admin.listCoaches(scope), 403, 'ACCESS_DENIED');
  const seen = await success(admin.listStaffHistory(scope));
  assert.ok(seen.every(row => !('accountId' in row)));
  assert.deepEqual(seen.map(row => [row.operation, row.actorRole, 'actorLoginId' in row]),
    [['issue_coach', 'head', true], ['issue_head', 'app_admin', false]]);
  await success(admin.replaceCoachPermissions({ ...target, body: { ...key(), permissions: [], expectedVersion: 1 } }));
  await failure(admin.listStaffHistory(scope), 403, 'ACCESS_DENIED');
  await failure(admin.deactivateCoach({ ...target, body: { ...key(), expectedVersion: 1 } }), 409, 'STATE_CHANGED');
  await success(admin.resetCoach({ ...target, body: { ...key(), expectedVersion: 2 } }));
  await failure(admin.adminMe({ auth: worker.accessToken }), 401, 'SESSION_INVALID');
  await success(admin.deactivateCoach({ ...target, body: { ...key(), expectedVersion: 3 } }));
  await success(admin.reactivateCoach({ ...target, body: { ...key(), expectedVersion: 4, permissions: ['notice_read'] } }));
  assert.equal((await success(admin.listStaffHistory(center))).length, 6);
  return { operator: auth, resetHead: async () => {
    const reason = '계약 초기화 사유';
    const body = { ...key(), expectedVersion: 1, reason };
    // 명세에 어긋난 요청은 보내지 않는다. 서버의 400은 백엔드 시험이 확인한다.
    const schema = requestValidator('AM11-head');
    assert.ok(schema(body));
    for (const wrong of [undefined, null, '', '  ', 7]) {
      const { reason: _, ...rest } = body;
      assert.equal(schema(wrong === undefined ? rest : { ...rest, reason: wrong }), false);
    }
    const reset = await success(admin.resetHead({ auth, path: headPath, body }));
    assert.ok('temporaryPassword' in reset);
    assert.deepEqual(await success(admin.getCommandResult({ auth, body: { operation: 'reset_head',
      requestId: body.requestId, input: { accountId, expectedVersion: 1, reason } } })),
      { state: 'DONE', result: { accountId } });
    // 사유 없는 옛 형식은 결과 대조에만 남아 있다.
    assert.deepEqual(await success(admin.getCommandResult({ auth, body: { operation: 'reset_head',
      ...key(), input: { accountId, expectedVersion: 1 } } })), { state: 'UNKNOWN' });
    await success(admin.adminLogout({ headers, auth }));
  } };
}

// 센터를 만들고 결과를 확인한 뒤 고친다. 최고 관리자를 발급해야 회원에게 보인다.
async function platformCenters(auth: string, a: string) {
  const basic = { name: '새 계약 센터', address: '서울', phone: '', openingHours: '매일', description: '' };
  const settings = { openBeforeMin: 1440, bookBeforeMin: 30, cancelBeforeMin: 60, remindBeforeMin: 10, waitCapacity: 2 };
  const input = { ...basic, ...settings };
  let r = key();
  const lookup = { operation: 'create_center' as const, input };
  assert.deepEqual(await success(admin.getCommandResult({ auth, body: { ...lookup, ...r } })), { state: 'UNKNOWN' });
  const made = await success(admin.createCenter({ auth, body: { ...input, ...r } }));
  assert.deepEqual(await success(admin.createCenter({ auth, body: { ...input, ...r } })), made);
  assert.deepEqual(await success(admin.getCommandResult({ auth, body: { ...lookup, ...r } })), { state: 'DONE', result: made });
  await failure(admin.createCenter({ auth, body: { ...input, phone: '다름', ...r } }), 409, 'REQUEST_CONFLICT');
  await failure(admin.createCenter({ auth, body: { ...input, openBeforeMin: 30, ...key() } }), 400, 'INVALID_INPUT');
  assert.deepEqual(await success(admin.getPlatformCenter({ auth, path: made })), { ...made, ...basic, headIssued: false, centerStatus: 'active', statusVersion: 1 });
  const hidden = () => member.searchCenters({ auth: a, query: { query: '새 계약' } });
  assert.deepEqual(await success(hidden()), []);
  const ask = () => member.requestJoin({ auth: a, path: made, body: { termId: f.share, ...key() } });
  await failure(ask(), 403, 'ACCESS_DENIED');

  const next = { ...basic, name: '새 계약 센터 수정' };
  r = key();
  assert.deepEqual(await success(admin.editCenter({ auth, path: made, body: { ...next, ...r } })), made);
  assert.deepEqual(await success(admin.getCommandResult({ auth, body: { operation: 'edit_center', ...made, ...r, input: next } })),
    { state: 'DONE', result: made });
  await success(admin.issueHead({ auth, path: made, body: { loginId: 'contract.new.head', ...key() } }));
  assert.deepEqual(await success(hidden()), [{ ...made, ...next, status: 'none', canRequestJoin: true }]);
  const { joinRequestId } = await success(ask());
  assert.ok(joinRequestId);
  await success(member.cancelJoin({ auth: a, path: { ...made, joinRequestId }, body: key() }));
  assert.equal((await success(admin.getPlatformCenter({ auth, path: made }))).headIssued, true);

  await suspension(auth, a, made);

  // 최고 관리자에게는 닫혀 있고, 없는 센터는 입력 오류다.
  await failure(admin.getPlatformCenter({ auth: f.admin, path }), 403, 'ACCESS_DENIED');
  await failure(admin.createCenter({ auth: f.admin, body: { ...input, ...key() } }), 403, 'ACCESS_DENIED');
  await failure(admin.editCenter({ auth: f.admin, path, body: { ...next, ...key() } }), 403, 'ACCESS_DENIED');
  await failure(admin.getPlatformCenter({ auth, path: { centerId: randomUUID() } }), 400, 'INVALID_INPUT');
  // 명세 밖의 값은 보내지 않는다. 서버의 400은 백엔드 시험이 확인한다.
  const create = requestValidator('AM4');
  const edit = requestValidator('AM5');
  const query = requestValidator('X8');
  assert.ok(create({ ...input, ...key() }) && edit({ ...basic, ...key() }));
  for (const wrong of [{ name: ' ' }, { name: '가'.repeat(101) }, { reason: '사유' }, { remindBeforeMin: 0 },
    { waitCapacity: 1.5 }, { openBeforeMin: '1' }]) {
    assert.equal(create({ ...input, ...wrong, ...key() }), false);
    assert.equal(query({ ...lookup, input: { ...input, ...wrong }, ...key() }), false);
  }
  for (const wrong of [{ reason: '사유' }, { waitCapacity: 1 }, { expectedVersion: 1 }]) {
    assert.equal(edit({ ...basic, ...wrong, ...key() }), false);
  }
}

// 정지 중에는 새 신청과 직원 변경이 막히고 조회와 결과 확인은 된다. 복구하면 다시 열린다.
async function suspension(auth: string, a: string, made: { centerId: string }) {
  const input = { expectedStatusVersion: 1, reason: '계약 시험 정지' };
  const target = { auth, path: made };
  const r = key();
  const lookup = { operation: 'suspend_center' as const, ...made, ...r, input };
  assert.deepEqual(await success(admin.suspendCenter({ ...target, body: { ...input, ...r } })), made);
  assert.deepEqual(await success(admin.suspendCenter({ ...target, body: { ...input, ...r } })), made);
  assert.deepEqual(await success(admin.getCommandResult({ auth, body: lookup })), { state: 'DONE', result: made });
  await failure(admin.suspendCenter({ ...target, body: { ...input, reason: '다름', ...r } }), 409, 'REQUEST_CONFLICT');
  await failure(admin.suspendCenter({ ...target, body: { ...input, expectedStatusVersion: 2, ...key() } }), 409, 'STATE_CHANGED');
  await failure(admin.suspendCenter({ auth: f.admin, path, body: { ...input, ...key() } }), 403, 'ACCESS_DENIED');
  const seen = await success(admin.getPlatformCenter(target));
  assert.ok(seen.centerStatus === 'suspended' && seen.statusVersion === 2);
  const found = () => member.searchCenters({ auth: a, query: { query: '새 계약' } });
  assert.equal((await success(found()))[0].canRequestJoin, false);
  await failure(member.requestJoin({ auth: a, path: made, body: { termId: f.share, ...key() } }), 409, 'STATE_CHANGED');
  await failure(admin.resumeCenter({ ...target, body: { ...input, ...key() } }), 409, 'STATE_CHANGED');
  const back = { ...input, expectedStatusVersion: 2, ...key() };
  assert.deepEqual(await success(admin.resumeCenter({ ...target, body: back })), made);
  assert.equal((await success(found()))[0].canRequestJoin, true);

  // 직원의 센터에서는 Y3가 상태를 알리고 변경만 막힌다.
  await success(admin.suspendCenter({ auth, path, body: { ...input, ...key() } }));
  const [mine] = await success(admin.adminCenters({ auth: f.admin }));
  assert.ok(mine.centerStatus === 'suspended' && mine.statusVersion === 2);
  await success(admin.listJoinRequests(center));
  await failure(admin.createClassType({ ...center, body: { name: '막힘', ...key() } }), 409, 'STATE_CHANGED');
  await success(admin.resumeCenter({ auth, path, body: { ...input, expectedStatusVersion: 2, ...key() } }));
  await success(admin.createClassType({ ...center, body: { name: '다시 열림', ...key() } }));

  for (const id of ['AM-suspend', 'AM-resume']) {
    const check = requestValidator(id);
    assert.ok(check({ ...input, ...key() }));
    for (const wrong of [{ expectedStatusVersion: 0 }, { expectedStatusVersion: 1.5 }, { expectedStatusVersion: '1' },
      { reason: ' ' }, { reason: null }, { expectedVersion: 1 }]) {
      assert.equal(check({ ...input, ...wrong, ...key() }), false);
    }
  }
}

// 앱 관리자가 센터를 골라 같은 토큰으로 센터 업무 18개와 X8을 부른다.
async function appBusiness(auth: string, a: string, b: string) {
  const place = { centerId: f.otherCenter };
  const at = <T extends object>(target: T) => ({ auth, path: { ...place, ...target } });
  assert.deepEqual(await success(admin.adminCenters({ auth })), []);
  const chosen = (await success(admin.listStaffCenters({ auth }))).find(gym => gym.centerId === place.centerId);
  assert.ok(chosen && !chosen.headIssued);
  // 미발급 센터는 신청을 받지 않는다. 발급한 뒤부터 회원이 참여한다.
  await failure(member.requestJoin({ auth: a, path: place, body: { termId: f.share, ...key() } }), 403, 'ACCESS_DENIED');
  await success(admin.issueHead({ auth, path: place, body: { loginId: 'contract.other.head', ...key() } }));
  // operation·input 조합은 생성된 X8 입력 타입으로 검사한다.
  type Query = admin.QueryBody;
  type Asked = Query extends infer Q ? Q extends Query ? Omit<Q, 'centerId' | 'requestId'> : never : never;
  const done = async (asked: Asked, requestId: string, result: object) => {
    const body = { ...place, requestId, ...asked } as Query;
    assert.deepEqual(await success(admin.getCommandResult({ auth, body })), { state: 'DONE', result });
    await failure(admin.getCommandResult({ auth, body: { ...body, centerId: f.centerId } as Query }), 409, 'REQUEST_CONFLICT');
    // 같은 센터의 최고 관리자에게도 앱 관리자의 결과를 넘기지 않는다.
    await failure(admin.getCommandResult({ auth: f.admin, body }), 403, 'ACCESS_DENIED');
  };
  const reason = ' 계약 확인 사유 ';
  const type = { name: '앱 관리자 종류' };
  let r = key();
  const kind = await success(admin.createClassType({ ...at({}), body: { ...type, ...r } }));
  await done({ operation: 'create_class_type', input: type }, r.requestId, kind);

  const enter = async (member_: string) => {
    const { joinRequestId } = await success(member.requestJoin({ auth: member_, path: place, body: { termId: f.share, ...key() } }));
    assert.ok(joinRequestId);
    return { joinRequestId };
  };
  const refused = await enter(a);
  r = key();
  const refusal = await success(admin.rejectJoin({ ...at(refused), body: r }));
  await done({ operation: 'reject_join', input: refused }, r.requestId, refusal);
  const admit = async (member_: string) => {
    const join = await enter(member_);
    assert.equal((await success(admin.listJoinRequests(at({})))).length, 1);
    const { review } = await success(admin.listLinkCandidates(at(join)));
    const input = { review, mode: 'new', confirmed: true, centerMemberId: null, previousSnapshotId: null } as const;
    r = key();
    const approved = await success(admin.approveJoin({ ...at(join), body: { ...input, ...r } }));
    await done({ operation: 'approve_join', input: { ...input, ...join } }, r.requestId, approved);
    return success(admin.getApprovedLink(at(join)));
  };
  const first = await admit(a);
  const second = await admit(b);

  const lesson = { ...kind, title: '앱 수업', description: '', instructorName: '강사', capacity: 1, isVisible: true,
    waitCapacity: 2, startsAt: day(2) + 'T05:00:00Z', endsAt: day(2) + 'T06:00:00Z' };
  r = key();
  const opened = await success(admin.createClass({ ...at({}), body: { ...lesson, ...r } }));
  await done({ operation: 'create_class', input: lesson }, r.requestId, opened);
  const issue = async (owner: { centerMemberId: string }) => {
    const input = { ...owner, name: '앱 발급권', kind: 'count', startsOn: f.today, endsOn: day(30), totalUses: 5,
      cancelLimit: null, holdDaysLimit: 10, holdCountLimit: 3, classTypeIds: [kind.classTypeId] } as const;
    const body = { ...input, classTypeIds: [kind.classTypeId] };
    r = key();
    const pass = await success(admin.issuePass({ ...at({}), body: { ...body, ...r } }));
    await done({ operation: 'issue_pass', input: body }, r.requestId, pass);
    return pass;
  };
  const pass = await issue(first);
  const other = await issue(second);
  const proxy = { ...first, ...opened, ...pass };
  r = key();
  const booked = await success(admin.adminBook({ ...at({}), body: { ...proxy, ...r } }));
  await done({ operation: 'admin_book', input: proxy }, r.requestId, booked);
  const waiting = await success(member.joinWaitlist({ auth: b, body: { ...opened, ...other, ...key() } }));
  const roster = await success(admin.getClassRoster(at(opened)));
  assert.ok(roster.confirmed.length === 1 && roster.waiting.length === 1);
  r = key();
  await success(admin.adminCancelWait({ ...at(waiting), body: r }));
  await done({ operation: 'admin_cancel_wait', input: waiting }, r.requestId, waiting);

  const row = (await success(admin.getCenterMember(at(first)))).bookings.find(x => x.bookingId === booked.bookingId);
  assert.ok(row?.cancelReview && row.noteRequired === true && row.warningRequired === false);
  await failure(admin.adminCancelBooking({ ...at(booked), body: key() }), 400, 'INVALID_INPUT');
  const cancel = { cancelReview: row.cancelReview, warningConfirmed: false, note: reason };
  r = key();
  await success(admin.adminCancelBooking({ ...at(booked), body: { ...cancel, ...r } }));
  await done({ operation: 'admin_cancel_booking', input: { ...cancel, ...booked } }, r.requestId, booked);

  const hold = await success(member.createHold({ auth: a, path: pass, body: { startsOn: day(8), requestedEnd: day(9), ...key() } }));
  r = key();
  await success(admin.adminCancelHold({ ...at(hold), body: r }));
  await done({ operation: 'admin_cancel_hold', input: hold }, r.requestId, hold);

  // Y10. 회원의 19와 같은 입력이고 사유는 받지 않는다.
  const period = { startsOn: day(8), requestedEnd: day(9) };
  r = key();
  const helped = await success(admin.adminCreateHold({ ...at(pass), body: { ...period, ...r } }));
  await done({ operation: 'admin_create_hold', input: { ...period, ...pass } }, r.requestId, helped);
  await failure(admin.adminCreateHold({ ...at(pass), body: { ...period, ...key() } }), 409, 'HOLD_CONFLICT');
  await failure(admin.adminCreateHold({ ...at(pass), body: { startsOn: day(9), requestedEnd: day(8), ...key() } }), 400, 'INVALID_INPUT');
  assert.ok((await success(member.listNotifications({ auth: a, query: place }))).some(n => n.kind === 'pass_changed'
    && n.title === '수강권 변경' && n.body.includes('홀딩이 신청됐어요.')));
  await success(admin.adminCancelHold({ ...at(helped), body: key() }));

  // 54·26·27·29·30. 같은 공지를 관리자와 회원이 같은 모양으로 읽는다.
  const notice = { title: '계약 <b>공지</b>', body: '첫 줄\n둘째 줄 https://example.invalid', isPinned: true };
  await success(admin.publishAnnouncement({ ...at({}), body: { ...notice, title: '먼저 올린 고정 아님', isPinned: false, ...key() } }));
  r = key();
  const posted = await success(admin.publishAnnouncement({ ...at({}), body: { ...notice, ...r } }));
  await done({ operation: 'publish_announcement', input: notice }, r.requestId, posted);
  await failure(admin.publishAnnouncement({ ...at({}), body: { ...notice, body: '다름', ...r } }), 409, 'REQUEST_CONFLICT');
  const announced = await success(member.listAnnouncements({ auth: a, path: place }));
  assert.deepEqual(announced.map(x => x.isPinned), [true, false]);
  assert.deepEqual(await success(admin.listCenterAnnouncements(at({}))), announced);
  const full = await success(member.getAnnouncement({ auth: a, path: { ...place, ...posted } }));
  assert.deepEqual(full, { ...announced[0], ...notice });
  assert.deepEqual(await success(admin.getCenterAnnouncement(at(posted))), full);
  await failure(member.getAnnouncement({ auth: a, path: { ...place, announcementId: randomUUID() } }), 403, 'ACCESS_DENIED');
  const news = (await success(member.listNotifications({ auth: a, query: place }))).find(n => n.announcementId === posted.announcementId);
  assert.ok(news && news.title === '새 공지' && news.body === notice.title && news.readAt === null);
  // 수정과 삭제. 받은 알림은 그대로이고 회원은 지워진 공지임을 안다.
  const edited = { title: '고친 공지', body: '고친 본문', isPinned: false };
  r = key();
  assert.deepEqual(await success(admin.updateAnnouncement({ ...at(posted), body: { ...edited, ...r } })), posted);
  await done({ operation: 'update_announcement', input: { ...edited, ...posted } }, r.requestId, posted);
  assert.deepEqual(await success(member.getAnnouncement({ auth: a, path: { ...place, ...posted } })), { ...full, ...edited });
  await failure(admin.updateAnnouncement({ ...at({ announcementId: randomUUID() }), body: { ...edited, ...key() } }), 403, 'ACCESS_DENIED');
  r = key();
  assert.deepEqual(await success(admin.deleteAnnouncement({ ...at(posted), body: r })), posted);
  await done({ operation: 'delete_announcement', input: posted }, r.requestId, posted);
  await failure(admin.deleteAnnouncement({ ...at(posted), body: key() }), 409, 'STATE_CHANGED');
  await failure(admin.updateAnnouncement({ ...at(posted), body: { ...edited, ...key() } }), 409, 'STATE_CHANGED');
  await failure(member.getAnnouncement({ auth: a, path: { ...place, ...posted } }), 409, 'ANNOUNCEMENT_DELETED');
  await failure(admin.getCenterAnnouncement(at(posted)), 409, 'ANNOUNCEMENT_DELETED');
  assert.equal((await success(member.listAnnouncements({ auth: a, path: place }))).length, 1);
  assert.deepEqual((await success(member.listNotifications({ auth: a, query: place }))).find(n => n.announcementId === posted.announcementId), news);
  const { notificationId } = news;
  r = key();
  assert.deepEqual(await success(member.markRead({ auth: a, path: { notificationId }, body: { ...place, ...r } })), { notificationId });
  assert.deepEqual(await success(member.getCommandResult({ auth: a, body: { operation: 'mark_read', ...place, ...r, input: { notificationId } } })),
    { state: 'DONE', result: { notificationId } });
  await failure(member.markRead({ auth: b, path: { notificationId }, body: { ...place, ...key() } }), 403, 'ACCESS_DENIED');
  r = key();
  await success(member.markAllRead({ auth: a, body: r }));
  assert.deepEqual(await success(member.getCommandResult({ auth: a, body: { operation: 'mark_all_read', centerId: null, ...r, input: {} } })),
    { state: 'DONE', result: {} });
  await success(member.markAllRead({ auth: a, body: { ...place, ...key() } }));
  const inbox = await success(member.listNotifications({ auth: a, query: place }));
  assert.ok(inbox.length && inbox.every(n => n.readAt !== null));
  const centers = await success(member.listMyCenters({ auth: a }));
  assert.ok(!centers.globalUnread && centers.active.find(x => x.centerId === place.centerId)?.hasUnread === false);
  const writing = requestValidator('54');
  assert.ok(writing({ ...notice, title: '🏋'.repeat(100), body: '가'.repeat(5000), ...key() }));
  for (const wrong of [{ title: ' ' }, { title: '가'.repeat(101) }, { body: '\n' }, { body: '가'.repeat(5001) }, { isPinned: 'true' }, { reason }])
    assert.equal(writing({ ...notice, ...key(), ...wrong }), false);

  // Y7·39. 뒤에 만드는 수업에 영향이 없도록 끝에 원래 값으로 돌린다.
  const before = await success(admin.getCenterSettings(at({})));
  const changed = { ...before, openBeforeMin: before.openBeforeMin + 1, waitCapacity: 0 };
  r = key();
  assert.deepEqual(await success(admin.updateCenterSettings({ ...at({}), body: { ...changed, ...r } })), place);
  await done({ operation: 'update_center_settings', input: changed }, r.requestId, place);
  assert.deepEqual(await success(admin.getCenterSettings(at({}))), changed);
  await failure(admin.updateCenterSettings({ ...at({}), body: { ...before, ...r } }), 409, 'REQUEST_CONFLICT');
  await failure(admin.updateCenterSettings({ ...at({}), body: { ...changed, ...key() } }), 400, 'INVALID_INPUT');
  await success(admin.updateCenterSettings({ ...at({}), body: { ...before, ...key() } }));
  const setting = requestValidator('39');
  assert.ok(setting({ openBeforeMin: 1, bookBeforeMin: 0, cancelBeforeMin: 0, remindBeforeMin: 1, waitCapacity: 2147483647, ...key() }));
  for (const wrong of [{ openBeforeMin: '1' }, { bookBeforeMin: 1.5 }, { cancelBeforeMin: -1 }, { remindBeforeMin: 0 }, { waitCapacity: null }, { reason }])
    assert.equal(setting({ ...before, ...key(), ...wrong }), false);

  // TM1~4. 응답 행은 저장한 값에 ID와 종류 이름을 더한 것이다.
  assert.deepEqual(await success(admin.listClassTemplates(at({}))), []);
  const [listed] = await success(admin.listClassTypes(at({})));
  assert.ok(listed);
  const form = { name: '계약 템플릿', classTypeId: listed.classTypeId, title: '저녁 수업', description: '', instructorName: null, durationMinutes: 50,
    capacity: 8, waitCapacity: null, isVisible: true };
  r = key();
  const saved = await success(admin.createClassTemplate({ ...at({}), body: { ...form, ...r } }));
  await done({ operation: 'create_class_template', input: form }, r.requestId, saved);
  assert.deepEqual(await success(admin.listClassTemplates(at({}))), [{ ...form, ...saved, classTypeName: listed.name }]);
  await failure(admin.createClassTemplate({ ...at({}), body: { ...form, classTypeId: randomUUID(), ...key() } }), 403, 'ACCESS_DENIED');
  const renamed = { ...form, name: '고친 템플릿', instructorName: '강사', waitCapacity: 2 };
  r = key();
  assert.deepEqual(await success(admin.updateClassTemplate({ ...at(saved), body: { ...renamed, ...r } })), saved);
  await done({ operation: 'update_class_template', input: { ...renamed, ...saved } }, r.requestId, saved);
  assert.deepEqual(await success(admin.listClassTemplates(at({}))), [{ ...renamed, ...saved, classTypeName: listed.name }]);
  r = key();
  assert.deepEqual(await success(admin.deleteClassTemplate({ ...at(saved), body: r })), saved);
  await done({ operation: 'delete_class_template', input: saved }, r.requestId, saved);
  await failure(admin.deleteClassTemplate({ ...at(saved), body: key() }), 409, 'STATE_CHANGED');
  await failure(admin.updateClassTemplate({ ...at({ classTemplateId: randomUUID() }), body: { ...form, ...key() } }), 403, 'ACCESS_DENIED');
  const templating = requestValidator('TM2');
  assert.ok(templating({ ...form, name: '🏋'.repeat(100), durationMinutes: 1440, ...key() }));
  for (const wrong of [{ name: ' ' }, { name: '가'.repeat(101) }, { title: '' }, { description: null }, { instructorName: '가'.repeat(51) },
    { durationMinutes: 1441 }, { capacity: 0 }, { waitCapacity: -1 }, { isVisible: 1 }, { reason }])
    assert.equal(templating({ ...form, ...key(), ...wrong }), false);

  const adjust = { delta: 1, note: reason };
  r = key();
  await success(admin.adjustUses({ ...at(pass), body: { ...adjust, ...r } }));
  await done({ operation: 'adjust_uses', input: { ...adjust, ...pass } }, r.requestId, pass);

  // 42~44. 앱 관리자는 폐강 때 읽은 인원을 늘 보내고 확정 예약이 있을 때만 사유를 보낸다.
  const spare = await success(admin.createClass({ ...at({}), body: { ...lesson, title: '바꿀 수업', ...key() } }));
  const patch = { title: '바꾼 수업', isVisible: true };
  r = key();
  await success(admin.updateClass({ ...at(spare), body: { ...patch, ...r } }));
  await done({ operation: 'update_class', input: { ...patch, ...spare } }, r.requestId, spare);
  await failure(admin.updateClass({ ...at(spare), body: { endsAt: day(-1) + 'T15:00:00Z', ...key() } }), 400, 'INVALID_INPUT');
  const taken = { ...first, ...spare, ...pass };
  await success(admin.adminBook({ ...at({}), body: { ...taken, ...key() } }));
  await failure(admin.updateClass({ ...at(spare), body: { isVisible: false, ...key() } }), 409, 'STATE_CHANGED');
  const seats = { capacity: 2, waitCapacity: 1 };
  r = key();
  await success(admin.changeCapacity({ ...at(spare), body: { ...seats, ...r } }));
  await done({ operation: 'change_capacity', input: { ...seats, ...spare } }, r.requestId, spare);
  await failure(admin.cancelClass({ ...at(spare), body: key() }), 400, 'INVALID_INPUT');
  await failure(admin.cancelClass({ ...at(spare), body: { expectedConfirmedCount: 0, expectedWaitingCount: 0, ...key() } }), 409,
    'STATE_CHANGED');
  const closing = { expectedConfirmedCount: 1, expectedWaitingCount: 0, reason };
  r = key();
  await success(admin.cancelClass({ ...at(spare), body: { ...closing, ...r } }));
  await done({ operation: 'cancel_class', input: { ...closing, ...spare } }, r.requestId, spare);
  assert.ok((await success(member.listNotifications({ auth: a, query: place }))).some(n => n.kind === 'class_cancelled' && n.title === '수업 폐강'));
  const opening = requestValidator('41');
  assert.ok(opening({ ...lesson, ...key() }) && !opening({ ...lesson, title: ' ', ...key() }) && !opening({ ...lesson, capacity: 1.5, ...key() }));
  const change = requestValidator('42');
  assert.ok(change({ title: '가'.repeat(100), ...key() }) && !change({ title: '가'.repeat(101), ...key() }) && !change(key()));
  assert.ok(!change({ title: null, ...key() }) && !change({ startsAt: day(2) + 'T00:00:00Z', opensAt: day(1) + 'T00:00:00Z', ...key() }));

  // 53. 한국 시간 오늘 0시에 시작한 수업이라 언제 돌려도 이미 시작했다.
  const past = await success(admin.createClass({ ...at({}), body: { ...lesson, title: '시작한 수업', startsAt: day(-1) + 'T15:00:00Z',
    endsAt: day(-1) + 'T15:50:00Z', ...key() } }));
  const came = await success(admin.adminBook({ ...at({}), body: { ...second, ...past, ...other, ...key() } }));
  await failure(admin.setAttendance({ ...at(came), body: { attendance: 'present', ...key() } }), 400, 'INVALID_INPUT');
  const entry = { attendance: 'present', expectedAttendance: null } as const;
  r = key();
  await success(admin.setAttendance({ ...at(came), body: { ...entry, ...r } }));
  await done({ operation: 'set_attendance', input: { ...entry, ...came } }, r.requestId, came);
  await failure(admin.setAttendance({ ...at(came), body: { ...entry, ...key() } }), 409, 'STATE_CHANGED');
  const correction = { attendance: 'absent', expectedAttendance: 'present', reason } as const;
  r = key();
  await success(admin.setAttendance({ ...at(came), body: { ...correction, ...r } }));
  await done({ operation: 'set_attendance', input: { ...correction, ...came } }, r.requestId, came);
  const checked = (await success(admin.getClassRoster(at(past)))).confirmed;
  assert.deepEqual(checked.map(x => x.attendance), ['absent']);

  const endsOn = day(20);
  await failure(admin.changePassEnd({ ...at(pass), body: { endsOn, ...key() } }), 400, 'INVALID_INPUT');
  r = key();
  await success(admin.changePassEnd({ ...at(pass), body: { endsOn, reason, ...r } }));
  await done({ operation: 'change_pass_end', input: { endsOn, reason, ...pass } }, r.requestId, pass);
  await failure(admin.revokePass({ ...at(pass), body: key() }), 400, 'INVALID_INPUT');
  r = key();
  await success(admin.revokePass({ ...at(pass), body: { reason, ...r } }));
  await done({ operation: 'revoke_pass', input: { reason, ...pass } }, r.requestId, pass);
  const detail = JSON.stringify(await success(admin.getCenterMember(at(first))));
  assert.ok(detail.includes('앱 발급권') && !detail.includes(reason.trim()));
  await failure(admin.adminDisconnect({ ...at(first), body: key() }), 400, 'INVALID_INPUT');
  r = key();
  await success(admin.adminDisconnect({ ...at(first), body: { reason, ...r } }));
  await done({ operation: 'admin_disconnect', input: { reason, ...first } }, r.requestId, first);

  // 직원 입력에는 reason이 없고 다른 센터 토큰은 거절된다.
  await failure(admin.revokePass({ auth: f.admin, path: { ...place, ...other }, body: key() }), 403, 'ACCESS_DENIED');
  await failure(admin.listJoinRequests({ auth, path: { centerId: randomUUID() } }), 403, 'ACCESS_DENIED');
  for (const id of ['38', '46'] as const) {
    const body = requestValidator(id);
    assert.ok(body(key()) && body({ ...key(), reason }));
    for (const wrong of [null, '', '  ', 7]) assert.equal(body({ ...key(), reason: wrong }), false);
  }
}

// 앱 관리자가 최고 관리자 미발급 센터에서 직원 관리 8개와 변경 5개의 X8을 부른다.
async function appStaff(auth: string) {
  const place = { centerId: f.otherCenter };
  const at = { auth, path: place };
  const reason = '계약 직원 사유';
  assert.deepEqual(await success(admin.listCoaches(at)), []);
  assert.deepEqual(await success(admin.listStaffHistory(at)), []);
  const input = { loginId: 'contract.app.coach', permissions: ['notice_read'] as admin.StaffPermissions };
  let r = key();
  const issued = await success(admin.issueCoach({ ...at, body: { ...input, ...r } }));
  assert.ok('temporaryPassword' in issued);
  const { accountId } = issued;
  const one = { auth, path: { ...place, accountId } };
  type Query = admin.QueryBody;
  type Asked = Query extends infer Q ? Q extends Query ? Omit<Q, 'centerId' | 'requestId'> : never : never;
  const done = async (asked: Asked, requestId: string) => {
    const body = { ...place, requestId, ...asked } as Query;
    assert.deepEqual(await success(admin.getCommandResult({ auth, body })), { state: 'DONE', result: { accountId } });
    await failure(admin.getCommandResult({ auth, body: { ...body, centerId: f.centerId } as Query }), 409, 'REQUEST_CONFLICT');
    await failure(admin.getCommandResult({ auth: f.admin, body }), 403, 'ACCESS_DENIED');
  };
  await done({ operation: 'issue_coach', input }, r.requestId);
  const permissions: admin.StaffPermissions = ['schedule_read', 'notice_read'];
  await failure(admin.replaceCoachPermissions({ ...one, body: { ...key(), expectedVersion: 1, permissions } }), 400, 'INVALID_INPUT');
  r = key();
  await success(admin.replaceCoachPermissions({ ...one, body: { ...r, expectedVersion: 1, permissions, reason } }));
  await done({ operation: 'replace_coach_permissions', input: { accountId, expectedVersion: 1, permissions, reason } }, r.requestId);
  await failure(admin.resetCoach({ ...one, body: { ...key(), expectedVersion: 2 } }), 400, 'INVALID_INPUT');
  r = key();
  const reset = await success(admin.resetCoach({ ...one, body: { ...r, expectedVersion: 2, reason } }));
  assert.ok('temporaryPassword' in reset);
  await done({ operation: 'reset_coach', input: { accountId, expectedVersion: 2, reason } }, r.requestId);
  await failure(admin.deactivateCoach({ ...one, body: { ...key(), expectedVersion: 3 } }), 400, 'INVALID_INPUT');
  r = key();
  await success(admin.deactivateCoach({ ...one, body: { ...r, expectedVersion: 3, reason } }));
  await done({ operation: 'deactivate_coach', input: { accountId, expectedVersion: 3, reason } }, r.requestId);
  // 재활성화는 저장된 권한 집합이 달라질 때만 사유를 받는다.
  await failure(admin.reactivateCoach({ ...one, body: { ...key(), expectedVersion: 4, permissions, reason } }), 400, 'INVALID_INPUT');
  await failure(admin.reactivateCoach({ ...one, body: { ...key(), expectedVersion: 4, permissions: [] } }), 400, 'INVALID_INPUT');
  r = key();
  await success(admin.reactivateCoach({ ...one, body: { ...r, expectedVersion: 4, permissions } }));
  await done({ operation: 'reactivate_coach', input: { accountId, expectedVersion: 4, permissions } }, r.requestId);
  await success(admin.deactivateCoach({ ...one, body: { ...key(), expectedVersion: 5, reason } }));
  r = key();
  await success(admin.reactivateCoach({ ...one, body: { ...r, expectedVersion: 6, permissions: [], reason } }));
  await done({ operation: 'reactivate_coach', input: { accountId, expectedVersion: 6, permissions: [], reason } }, r.requestId);
  assert.deepEqual(await success(admin.getCoach(one)),
    { accountId, loginId: input.loginId, active: true, permissions: [], version: 7 });
  const history = await success(admin.listStaffHistory(at));
  assert.equal(history.length, 7);
  for (const row of history) {
    assert.deepEqual(Object.keys(row).sort(), ['accountId', 'actorRole', 'occurredAt', 'operation']);
    assert.equal(row.actorRole, 'app_admin');
  }
  assert.ok(!JSON.stringify(history).includes(reason));
  assert.ok(!(await success(admin.listStaffAccounts({ auth }))).some(row => row.accountId === accountId));

  // 다른 센터의 코치, 없는 센터, 최고 관리자의 사유는 거절한다.
  await failure(admin.getCoach({ auth, path: { ...path, accountId } }), 403, 'ACCESS_DENIED');
  await failure(admin.listCoaches({ auth, path: { centerId: randomUUID() } }), 403, 'ACCESS_DENIED');
  const [mine] = await success(admin.listCoaches(center));
  await failure(admin.resetCoach({ auth: f.admin, path: { ...path, accountId: mine.accountId },
    body: { ...key(), expectedVersion: mine.version, reason } }), 400, 'INVALID_INPUT');
  for (const id of ['ST4', 'ST5-deactivate'] as const) {
    const body = requestValidator(id);
    const fields = { ...key(), expectedVersion: 1 };
    assert.ok(body(fields) && body({ ...fields, reason }));
    for (const wrong of [null, '', '  ', 7]) assert.equal(body({ ...fields, reason: wrong }), false);
  }
}

// Y9. 앞의 시험들이 남긴 두 센터의 이력을 최고 관리자와 앱 관리자로 읽는다. 응답은 매번 계약 스키마와 대조된다.
async function activities(auth: string) {
  const query = { fromDate: day(-1), untilDate: day(2) };
  const mine = await success(admin.listActivities({ ...center, query }));
  assert.deepEqual(await success(admin.listActivities({ auth, path, query })), mine);
  const theirs = await success(admin.listActivities({ auth, path: { centerId: f.otherCenter }, query }));
  const reasons = new Set<string>();
  for (const [rows, centerId, viewer] of [[mine, f.centerId, f.admin], [theirs, f.otherCenter, auth]] as const) {
    assert.ok(rows.length);
    for (const row of rows) {
      assert.equal('actorLoginId' in row, row.actorRole !== 'app_admin');
      assert.equal('memberName' in row, ['pass', 'hold', 'booking'].includes(row.targetType));
      const detail = await success(admin.getActivity({ auth: viewer, path: { centerId, eventId: row.eventId } }));
      const { reason, before, after, ...rest } = detail as typeof row & { reason?: string; before?: object; after?: object };
      assert.deepEqual(rest, row);
      assert.equal(reason === undefined, before === undefined);
      assert.equal(reason === undefined, after === undefined);
      if (reason) reasons.add(row.operation);
    }
  }
  assert.ok(reasons.size >= 5, [...reasons].join());
  const [first] = mine;
  const same = await success(admin.listActivities({ ...center, query: { ...query, operation: first.operation } }));
  assert.deepEqual(same, mine.filter(row => row.operation === first.operation));
  await failure(admin.listActivities({ ...center, query: { ...query, untilDate: day(100) } }), 400, 'INVALID_INPUT');
  await failure(admin.listActivities({ auth: f.admin, path: { centerId: f.otherCenter }, query }), 403, 'ACCESS_DENIED');
  for (const eventId of [theirs[0].eventId, randomUUID()]) {
    await failure(admin.getActivity({ auth: f.admin, path: { ...path, eventId } }), 403, 'ACCESS_DENIED');
  }
}

// 앱 관리자 본인의 두 기록. 앞의 시험들이 남긴 로그인과 업무를 읽는다. 조회 자체는 기록에 남지 않는다.
async function ownHistory(auth: string) {
  const query = { fromDate: day(-1), untilDate: day(2) };
  const logins = await success(admin.listLoginHistory({ auth, query }));
  assert.ok(logins.some(row => row.operation === 'login_otp' || row.operation === 'otp_enroll'));
  const failed = await success(admin.listLoginHistory({ auth, query: { ...query, outcome: 'failure' } }));
  assert.ok(failed.every(row => row.outcome === 'failure'));

  const recent = await success(admin.listActivityHistory({ auth, query }));
  // 상한 200건의 경계는 백엔드 시험이 본다. 여기서는 중간부터 이어 봐도 겹치거나 빠지지 않는지 본다.
  assert.ok(recent.length > 100 && recent.length <= 200);
  assert.deepEqual(await success(admin.listActivityHistory({ auth, query })), recent);
  const next = await success(admin.listActivityHistory({ auth, query: { ...query, beforeEventId: recent[99].eventId } }));
  assert.deepEqual(next.slice(0, recent.length - 100), recent.slice(100));
  const here = await success(admin.listActivityHistory({ auth, query: { ...query, ...path, operation: 'list_activities' } }));
  assert.ok(here.length && here.every(row => row.centerId === f.centerId && row.operation === 'list_activities'));

  for (const call of [admin.listLoginHistory, admin.listActivityHistory]) {
    await failure(call({ auth, query: { ...query, untilDate: query.fromDate } }), 400, 'INVALID_INPUT');
    await failure(call({ auth, query: { ...query, beforeEventId: randomUUID() } }), 400, 'INVALID_INPUT');
    await failure(call({ auth: f.admin, query }), 403, 'ACCESS_DENIED');
    await failure(call({ query }), 401, 'SESSION_INVALID');
  }
}

// Y6·Y1·Y2. 앞의 시험들이 만든 종류·회원·수업을 최고 관리자와 앱 관리자로 읽고 X5·X6과 대조한다.
async function basicReads(auth: string) {
  const foreign = { auth: f.admin, path: { centerId: f.otherCenter } };
  const kinds = await success(admin.listClassTypes(center));
  assert.ok(kinds.length);
  assert.deepEqual(await success(admin.listClassTypes({ auth, path })), kinds);
  await failure(admin.listClassTypes(foreign), 403, 'ACCESS_DENIED');

  const members = await success(admin.queryMembers({ ...center, body: {} }));
  assert.ok(members.length);
  assert.deepEqual(await success(admin.queryMembers({ auth, path, body: {} })), members);
  for (const row of members) {
    const one = await success(admin.getCenterMember({ ...center, path: { ...path, centerMemberId: row.centerMemberId } }));
    assert.deepEqual({ ...row }, { centerMemberId: one.centerMemberId, status: one.status, name: one.name, phone: one.phone, birthDate: one.birthDate });
    for (const phoneDigits of [row.phone, '0' + row.phone.slice(2)]) {
      const found = await success(admin.queryMembers({ ...center, body: { phoneDigits, name: row.name, statuses: [row.status] } }));
      assert.ok(found.some(m => m.centerMemberId === row.centerMemberId) && found.every(m => m.phone === row.phone));
    }
  }
  await failure(admin.queryMembers({ ...center, body: { name: '계약\u0000' } }), 400, 'INVALID_INPUT');
  await failure(admin.queryMembers({ ...foreign, body: {} }), 403, 'ACCESS_DENIED');

  const query = { fromDate: day(0), untilDate: day(30) };
  const { classes, today } = await success(admin.listAdminClasses({ ...center, query }));
  assert.ok(classes.length > 1 && today === f.today);
  assert.deepEqual((await success(admin.listAdminClasses({ auth, path, query }))).classes, classes);
  const classIds = classes.map(row => row.classId);
  assert.deepEqual((await success(admin.listAdminClasses({ ...center, query: { classIds: classIds.toReversed() } }))).classes, classes);
  for (const row of classes) {
    assert.ok(kinds.some(kind => kind.classTypeId === row.classTypeId && kind.name === row.classTypeName));
    const roster = await success(admin.getClassRoster({ ...center, path: { ...path, classId: row.classId } }));
    assert.deepEqual([row.confirmedCount, row.waitingCount], [roster.confirmed.length, roster.waiting.length]);
  }
  await failure(admin.listAdminClasses(center), 400, 'INVALID_INPUT');
  await failure(admin.listAdminClasses({ ...center, query: { ...query, classIds } }), 400, 'INVALID_INPUT');
  await failure(admin.listAdminClasses({ ...center, query: { classIds: [classIds[0], randomUUID()] } }), 403, 'ACCESS_DENIED');
}

// Y8과 승인 대기 건수를 Y2·X6·X3과 대조한다. 직원의 53도 여기서 부른다.
async function dashboard(auth: string) {
  const query = { fromDate: day(0), untilDate: day(1) };
  for (const [viewer, centerId] of [[f.admin, f.centerId], [auth, f.centerId], [auth, f.otherCenter]]) {
    const one = { auth: viewer, path: { centerId } };
    const summary = await success(admin.getTodaySummary(one));
    const { today, classes } = await success(admin.listAdminClasses({ ...one, query }));
    const open = classes.filter(row => !row.cancelledAt);
    let target = 0, present = 0, absent = 0;
    for (const row of open.filter(x => x.startsAt <= summary.asOf)) {
      const { confirmed } = await success(admin.getClassRoster({ ...one, path: { centerId, classId: row.classId } }));
      target += confirmed.length;
      present += confirmed.filter(x => x.attendance === 'present').length;
      absent += confirmed.filter(x => x.attendance === 'absent').length;
    }
    assert.deepEqual(summary, { today, asOf: summary.asOf,
      classes: { total: open.length, hidden: open.filter(x => !x.isVisible).length, cancelled: classes.length - open.length },
      bookings: { confirmed: open.reduce((n, x) => n + x.confirmedCount, 0), waiting: open.reduce((n, x) => n + x.waitingCount, 0) },
      attendance: { target, present, absent, unchecked: target - present - absent } });
    assert.equal((await success(admin.countJoinRequests(one))).count, (await success(admin.listJoinRequests(one))).length);
  }
  const foreign = { auth: f.admin, path: { centerId: f.otherCenter } };
  await failure(admin.getTodaySummary(foreign), 403, 'ACCESS_DENIED');
  await failure(admin.countJoinRequests(foreign), 403, 'ACCESS_DENIED');
  const booking = { ...center, path: { ...path, bookingId: randomUUID() } };
  await failure(admin.setAttendance({ ...booking, body: { attendance: 'present', ...key() } }), 403, 'ACCESS_DENIED');
}

async function main() {
  const { operator, resetHead } = await staffAccounts();
  const a = await startup();
  const first = await registration(a);
  const second = await approve(f.member);
  await bookings(a, f.member, first, second);
  await appStaff(operator);
  await appBusiness(operator, a, f.member);
  await platformCenters(operator, a);
  await activities(operator);
  await ownHistory(operator);
  await basicReads(operator);
  await dashboard(operator);
  await success(member.passwordCheck({ auth: a, body: { password } }));
  await success(member.requestWithdrawal({ auth: a, body: key() }));
  await failure(member.signupStatus({ auth: a }), 401, 'SESSION_INVALID');
  await success(admin.adminLogout({ headers, auth: f.admin }));
  await failure(admin.adminMe({ auth: f.admin }), 401, 'SESSION_INVALID');
  await resetHead();
  report();
}

void main();
