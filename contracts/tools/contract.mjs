import assert from 'node:assert/strict';
import { activityOperation, appActivityOperation, array, attended, cancelReview, centerState, reason, date, gender, memberStatus, models, nil, nullable, object, platform, recordOutcome, ref, strings, uuid } from './models.mjs';
import { metadata, operations } from './operations.mjs';

const content = schema => ({ content: { 'application/json': { schema } } });
const literal = value => ({ type: typeof value, const: value });
const schemaName = schema => schema.$ref.split('/').at(-1);
const bearer = audience => ({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'aud = ' + audience });
const schemes = { memberBearer: bearer('member_app'), adminBearer: bearer('admin_web'),
  adminCookie: { type: 'apiKey', in: 'cookie', name: '__Secure-gym-admin', description: 'HttpOnly 갱신 쿠키. 브라우저가 전달한다.' },
  adminOtpCookie: { type: 'apiKey', in: 'cookie', name: '__Secure-gym-admin-otp', description: '앱 관리자의 로그인 시도를 시작한 브라우저 확인용 HttpOnly 쿠키. 5분 유효하며 브라우저가 전달한다.' } };

// Spring MVC가 받는 레코드·@NotNull을 유지하고 DB와 서비스에서 판정하는 입력을 보완한다.
function request(name, raw) {
  const fields = structuredClone(raw.properties);
  const required = raw.required ?? [];
  if (['HeadIssueBody', 'CoachIssueBody'].includes(name)) fields.loginId = { type: 'string' };
  if (fields.expectedVersion) fields.expectedVersion = { type: 'integer', minimum: 1, maximum: 2147483647 };
  if (fields.permissions) fields.permissions = ref('StaffPermissions');
  if (fields.loginId) fields.loginId.description = '앞뒤 공백을 제외한 영문·숫자·점·밑줄·하이픈 4~30자';
  if (fields.phone) fields.phone.pattern = '^010[0-9]{8}$';
  if (fields.code) fields.code.pattern = '^[0-9]{6}$';
  if (fields.platform) fields.platform = platform;
  if (fields.gender) fields.gender = gender;
  if (fields.termIds) Object.assign(fields.termIds, { uniqueItems: true, minItems: 2, maxItems: 2 });
  if (fields.centerIds) fields.centerIds.uniqueItems = true;
  if (name === 'ProfileRequest') Object.assign(fields, { name: { type: 'string' }, birthDate: date });
  if (name === 'OtpSendRequest') fields.purpose = strings('sign_in', 'reset', 'change_phone');
  if (name === 'OtpVerifyRequest') fields.purpose = strings('sign_in', 'reset');
  // 54와 공지 수정은 원본 JSON 타입을 DB에서 검사한다.
  if (name === 'AnnouncementBody') Object.assign(fields, { title: { type: 'string', pattern: '\\S' }, body: { type: 'string', pattern: '\\S' },
    isPinned: { type: 'boolean', description: '맨 위에 고정할지. 수정할 때도 지금 값을 함께 보낸다.' } });
  // 39와 TM2·TM3은 원본 JSON 타입과 범위를 DB에서 검사한다.
  const whole = (minimum, maximum = 2147483647) => ({ type: 'integer', format: 'int32', minimum, maximum });
  if (name === 'ClassTemplateBody') Object.assign(fields, {
    name: { type: 'string', pattern: '\\S' }, classTypeId: uuid, title: { type: 'string', pattern: '\\S' }, description: { type: 'string' },
    instructorName: { type: 'string', description: '생략, null, 공백은 모두 미입력이고 목록에는 null로 나온다.' },
    durationMinutes: whole(1, 1440), capacity: whole(1),
    waitCapacity: { ...whole(0), description: 'null이면 개설할 때 센터 기본값을 쓴다.' }, isVisible: { type: 'boolean' },
  });
  // 글자 수 상한(V31)은 새로 저장할 때 DB가 코드 포인트로 센다.
  const longest = { NewLessonBody: { title: 100, description: 2000, instructorName: 50 }, ClassTypeBody: { name: 50 },
    IssueBody: { name: 100 }, AnnouncementBody: { title: 100, body: 5000 },
    ClassTemplateBody: { name: 100, title: 100, description: 2000, instructorName: 50 } }[name] ?? {};
  for (const [key, maxLength] of Object.entries(longest)) fields[key].maxLength = maxLength;
  if (name === 'NewLessonBody') {
    // 41은 UTC 마이크로초로 저장하고 X8은 V10에서 원본 문자열을 검사한다.
    // queryVariant도 같은 필드 정의를 사용한다.
    for (const key of ['startsAt', 'endsAt']) {
      fields[key].pattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.source;
      fields[key].description = '오프셋 필수 RFC 3339 시각. 소수초는 생략하거나 1~6자리로 쓰고 X8에도 원문 그대로 보낸다.';
    }
    // 두 정원은 V32부터 43처럼 DB가 정수인지 판정한다. 공백 제목도 새로 저장할 때만 거절하므로 X8 입력에는 이 조건이 없다.
    fields.capacity = { type: 'integer', format: 'int32', minimum: 1 };
    fields.waitCapacity = { type: 'integer', format: 'int32', minimum: 0 };
    fields.title.pattern = '\\S';
  }
  if (name === 'IssueBody') {
    Object.assign(fields.classTypeIds, { uniqueItems: true, minItems: 1 });
    for (const key of ['cancelLimit', 'totalUses', 'holdDaysLimit', 'holdCountLimit']) fields[key].minimum = 0;
  }
  // Y1은 원본 JSON 타입을 서비스에서 검사한다. null은 생략과 같다.
  if (name === 'MemberQueryBody') Object.assign(fields, {
    name: { type: 'string', pattern: '\\S', description: '이름의 일부. 앞뒤 공백은 빼고 찾으며 특수 문자도 글자 그대로 본다.' },
    phoneDigits: { type: 'string', pattern: '^[0-9]{1,12}$', description: '번호(010 뒤 8자리)에 이어져 있는 숫자. 앞의 0도 그대로 보낸다.' },
    statuses: { ...array(memberStatus), minItems: 1, uniqueItems: true },
  });
  // 31은 원본 JSON 타입을 DB에서 검사한다. null은 생략과 같다.
  if (name === 'PushPreferencesBody') Object.assign(fields, { pushEnabled: { type: 'boolean' },
    items: { ...array(ref('PushPreference')), maxItems: 12, description: '바꿀 종류만 보낸다. 종류는 겹칠 수 없다.' } });
  if (name === 'AdjustBody') fields.delta.not = { const: 0 };
  // 51은 원본 JSON 타입을 DB에서 검사한다. note에는 문자열과 null만 허용한다.
  if (name === 'AdminCancelBody') fields.note = { type: 'string' };
  // 센터 생성·수정의 글자 수 상한과 설정 범위는 V24 center_request가 검사한다. 상한은 코드 포인트 수다.
  if (['CenterCreateBody', 'CenterEditBody'].includes(name)) {
    const limits = { name: 100, address: 200, phone: 50, openingHours: 500, description: 2000 };
    for (const [key, maxLength] of Object.entries(limits)) fields[key] = { type: 'string', maxLength };
    fields.name.pattern = '\\S';
  }
  if (['CenterCreateBody', 'SettingsBody'].includes(name)) {
    for (const key of ['openBeforeMin', 'bookBeforeMin', 'cancelBeforeMin', 'remindBeforeMin', 'waitCapacity']) {
      fields[key] = whole(key === 'remindBeforeMin' ? 1 : 0);
    }
    fields.openBeforeMin.description = 'bookBeforeMin보다 커야 한다.';
  }
  if (['HeadResetBody', 'CenterStateBody'].includes(name)) fields.reason = reason;
  if (fields.expectedStatusVersion) fields.expectedStatusVersion = { type: 'integer', minimum: 1, maximum: 2147483647 };
  // 38·46·47과 ST3~5의 사유는 앱 관리자에게만 필요하다. 직원 입력에는 키가 없어야 하므로 두 본문을 나눈다.
  const appReason = {
    DisconnectBody: '최고 관리자와 코치 입력. reason을 받지 않는다.',
    RevokeBody: '최고 관리자와 코치 입력. reason을 받지 않는다.',
    EndDateBody: '최고 관리자와 코치 입력. reason을 받지 않는다.',
    StaffVersionBody: '최고 관리자 입력. reason을 받지 않는다.',
    CoachPermissionsBody: '최고 관리자 입력. 앱 관리자가 권한 집합을 바꾸지 않고 재활성화할 때도 이 형태다.',
  }[name];
  if (appReason) delete fields.reason;
  // 42. 부분 수정이라 생략은 그대로 두는 것이고 null은 받지 않는다. 시작 이동과 네 시각 수정은 함께 보낼 수 없다.
  if (name === 'ClassEditBody') {
    const at = { type: 'string', format: 'date-time', description: '오프셋 필수 RFC 3339 시각. 소수초는 1~6자리까지다.',
      pattern: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.source };
    const base = { classTypeId: uuid, title: { type: 'string', maxLength: 100, pattern: '\\S' },
      description: { type: 'string', maxLength: 2000 }, instructorName: { type: 'string', maxLength: 50 },
      isVisible: { type: 'boolean' }, endsAt: at, requestId: fields.requestId };
    return { oneOf: [
      { ...object({ ...base, startsAt: at }, ['startsAt', 'requestId']),
        description: '시작 이동. 오픈·예약 마감·취소 마감·알림 시각도 같은 간격으로 움직인다.' },
      { ...object({ ...base, opensAt: at, bookingClosesAt: at, cancelClosesAt: at, remindAt: at }, ['requestId']), minProperties: 2,
        description: '시작을 옮기지 않는 수정. 바꿀 항목이 하나 이상 있어야 한다.' },
    ] };
  }
  const people = minimum => ({ type: 'integer', format: 'int32', minimum, maximum: 2147483647 });
  if (name === 'CapacityBody') return object({ capacity: people(1), waitCapacity: people(0), requestId: fields.requestId });
  // 44. 직원은 키만 보내고 앱 관리자는 확정 예약이 있는지에 따라 사유를 보낸다.
  if (name === 'ClassCancelBody') {
    const { requestId } = fields;
    return { oneOf: [
      { ...object({ requestId }), description: '최고 관리자와 코치 입력. 인원과 reason을 받지 않는다.' },
      { ...object({ expectedConfirmedCount: { type: 'integer', const: 0 }, expectedWaitingCount: people(0), requestId }),
        description: '앱 관리자 입력. 확정 예약이 없는 수업' },
      { ...object({ expectedConfirmedCount: people(1), expectedWaitingCount: people(0), reason, requestId }),
        description: '앱 관리자 입력. 확정 예약이 있는 수업' },
    ] };
  }
  // 53. 처리자와 첫 입력·정정에 따라 보내는 키가 다르다.
  if (name === 'AttendanceBody') {
    const base = { attendance: attended, requestId: fields.requestId };
    return { oneOf: [
      { ...object(base), description: '최고 관리자와 코치 입력. expectedAttendance와 reason을 받지 않는다.' },
      { ...object({ ...base, expectedAttendance: nil }), description: '앱 관리자의 첫 입력' },
      { ...object({ ...base, expectedAttendance: attended, reason }), description: '앱 관리자의 정정' },
    ] };
  }
  const optional = Object.keys(fields).filter(key => !required.includes(key));
  for (const key of optional) fields[key] = nullable(fields[key]);

  if (appReason) {
    return { oneOf: [
      { ...object(fields, required), description: appReason },
      { ...object({ ...fields, reason }, [...required, 'reason']), description: name === 'CoachPermissionsBody'
        ? '앱 관리자 입력. 권한 교체는 항상, 재활성화는 권한 집합을 바꿀 때만 이 형태다.' : '앱 관리자 입력' },
    ] };
  }
  if (name === 'AdminCancelBody') {
    const { note, requestId } = fields;
    return { oneOf: [
      { ...object({ note, requestId }, ['requestId']), description: '기존 최고 관리자 전용 입력' },
      { ...object({ note, requestId, cancelReview, warningConfirmed: { type: 'boolean' } },
        ['requestId', 'cancelReview', 'warningConfirmed']),
      description: '코치·최고 관리자·앱 관리자 입력. 앱 관리자는 공백이 아닌 note도 필수다.' },
    ] };
  }
  if (name === 'ApproveBody') {
    fields.confirmed = literal(true);
    return { oneOf: [
      object({ ...fields, mode: literal('new'), centerMemberId: nil, previousSnapshotId: nil }, required),
      object({ ...fields, mode: strings('reconnect', 'restore'), centerMemberId: uuid, previousSnapshotId: uuid }),
    ] };
  }
  if (name === 'IssueBody') {
    return { oneOf: [
      object({ ...fields, kind: literal('count'), totalUses: fields.totalUses.anyOf[0] }, [...required, 'totalUses']),
      object({ ...fields, kind: literal('unlimited'), totalUses: nil }, required),
    ] };
  }
  return object(fields, required);
}

function parameters(id, raw = []) {
  // MultiValueMap은 사용자가 보낼 query 필드가 아니다. 28과 Y2의 키는 여기에 적는다.
  const params = raw.filter(p => p.schema.$ref !== '#/components/schemas/MultiValueMapStringString');
  if (id === '28') params.push({ in: 'query', name: 'centerId', required: false, schema: uuid });
  if (id === 'Y2') params.push(
    { in: 'query', name: 'fromDate', required: false, schema: date }, { in: 'query', name: 'untilDate', required: false, schema: date },
    { in: 'query', name: 'classIds', required: false, style: 'form', explode: true,
      schema: { ...array(uuid), minItems: 1, maxItems: 100, uniqueItems: true } });
  for (const p of params) {
    if (p.name === 'platform') p.schema = platform;
    // 형식 오류와 누락을 같은 봉투로 처리하려고 MVC는 nullable, 서비스에서는 필수다.
    if (['13', '15', '16', 'E6', 'E7'].includes(id) || (['Y9-list', 'Q65-login', 'Q65-activity'].includes(id) && p.name.endsWith('Date'))) p.required = true;
    if (['E6', 'E7'].includes(id)) p.schema = p.name === 'deviceId' ? uuid : { type: 'string', minLength: 1, maxLength: 500 };
    if (id === 'Y9-list' && p.name === 'operation') p.schema = activityOperation;
    if (id === 'Q65-activity' && p.name === 'operation') p.schema = appActivityOperation;
    if (id === 'Q65-login' && p.name === 'outcome') p.schema = recordOutcome;
  }
  return params;
}

function responses(schemas, errors, result, codes) {
  const name = result + 'Success';
  schemas[name] = object({ ok: literal(true), data: ref(result), error: nil });
  const output = { 200: { description: '성공', ...content(ref(name)) } };
  for (const [status, group] of Object.entries(Object.groupBy(codes, code => errors[code].status))) {
    const failures = group.sort().map(code => {
      const type = 'Failure' + code.toLowerCase().replace(/(^|_)([a-z])/g, (_, a, b) => b.toUpperCase());
      schemas[type] = object({ ok: literal(false), data: nil,
        error: object({ code: literal(code), retryable: literal(errors[code].retryable) }) });
      return ref(type);
    });
    output[status] = { description: group.join(', '), ...content(failures.length === 1 ? failures[0] : { oneOf: failures }) };
    if (status === '429') output[status].headers = {
      'Retry-After': { required: true, description: '다시 시도하기까지 남은 초', schema: { type: 'integer', minimum: 1 } },
    };
  }
  return output;
}

// V15 get_command_result와 V10 command_arguments. 원 호출의 경로 인자를 복원하고
// DTO에서 생략 가능했던 필드도 X8의 input에서는 키를 명시한다.
function queryVariant({ operationId, tags, result }, body, params) {
  const operation = operationId.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase());
  const byCenter = params.some(p => p.name === 'centerId');
  // 29·30은 센터를 본문에서 고른다. X8에서는 input이 아니라 바깥 centerId로 보낸다.
  const chosen = ['mark_read', 'mark_all_read'].includes(operation);
  const input = (body.oneOf ?? [body]).map(variant => {
    const { requestId, ...fields } = variant.properties;
    if (chosen) delete fields.centerId;
    for (const { name, schema } of params) if (name !== 'centerId') fields[name] = schema;
    // V31 전에 성공한 긴 값도 원래 입력으로 결과를 찾을 수 있어야 한다.
    if (['create_class_type', 'create_class', 'issue_pass'].includes(operation)) {
      for (const [name, schema] of Object.entries(fields)) if (schema.maxLength) fields[name] = { ...schema, maxLength: undefined };
    }
    if (operation === 'create_class') fields.title = { ...fields.title, pattern: undefined };
    // 42만 부분 수정이라 보낸 항목과 classId만 있다.
    const partial = operation === 'update_class';
    const kept = variant.required.filter(name => name !== 'requestId');
    return { ...(partial ? object(fields, [...kept, 'classId']) : object(fields)),
      ...(partial && variant.minProperties && { minProperties: variant.minProperties }),
      ...(variant.description && { description: variant.description }) };
  });
  // V21까지는 사유 없이 초기화했다. 그 결과는 옛 입력으로만 대조할 수 있다.
  if (operation === 'reset_head') {
    const { reason: _, ...old } = input[0].properties;
    input.push({ ...object(old), description: '사유를 받기 전 요청의 결과 대조 전용. 새 요청에는 쓰지 않는다.' });
  }
  const shape = object({
    operation: literal(operation), requestId: uuid, centerId: byCenter ? uuid : chosen ? nullable(uuid) : nil,
    input: input.length === 1 ? input[0] : { oneOf: input },
  }, byCenter ? ['operation', 'requestId', 'centerId', 'input'] : ['operation', 'requestId', 'input']);
  // 발급 응답의 일회용 임시 비밀번호와 기한은 X8의 결과 타입에서 제외한다.
  return { role: tags[0], result: result === 'StaffIssued' ? 'StaffRef' : result, shape };
}

function commandSchemas(schemas, variants) {
  for (const role of ['member', 'admin']) {
    const entries = variants.filter(v => v.role === role);
    assert.equal(entries.length, role === 'member' ? 17 : 36);
    schemas[role + 'Command'] = { oneOf: entries.map(v => v.shape) };
    const keys = new Set(['Empty', ...entries.map(v => v.result)]);
    schemas[role + 'QueryResult'] = { oneOf: [
      object({ state: literal('UNKNOWN') }),
      object({ state: literal('DONE'), result: { anyOf: [...keys].sort().map(ref) } }),
    ] };
  }
  schemas.QueryBody = { oneOf: [ref('memberCommand'), ref('adminCommand')] };
  schemas.CommandResult = { anyOf: [ref('memberQueryResult'), ref('adminQueryResult')] };
}

export function contract({ spec, errors }) {
  const paths = {};
  const schemas = { ...models };
  const raw = spec.components.schemas;
  for (const name of ['AppVersion', 'Login', 'SignupStatus', 'MemberResult', 'DeviceResult', 'Access', 'Identity', 'Center',
    'OtpChallenge', 'OtpEnrollment', 'OtpReplacement', 'OtpReplacementResult', 'OtpStatus']) {
    // sealed LoginStep을 구현한 두 응답은 springdoc이 [부모, 본문]의 allOf로 준다.
    schemas[name] = object((raw[name].allOf?.[1] ?? raw[name]).properties);
  }
  schemas.Center.properties.role = strings('head', 'coach');
  schemas.Center.properties.permissions = ref('StaffPermissions');
  Object.assign(schemas.Center.properties, centerState);
  schemas.AdminCenters = { type: 'array', maxItems: 1, items: ref('Center') };
  schemas.Access.properties.expiresAt.description = '접근 토큰 만료 시각(Unix 초)';
  // 직원은 Access, 앱 관리자는 OtpChallenge다. step이 있는지로 구별한다.
  schemas.LoginStep = { oneOf: [ref('Access'), ref('OtpChallenge')] };
  schemas.OtpChallenge.properties.step = strings('enroll', 'verify');
  schemas.OtpReplacementResult.properties.state = strings('completed', 'cancelled');
  Object.assign(schemas.OtpStatus.properties, { state: strings('none', 'pending', 'completed', 'cancelled', 'expired'),
    replacementId: nullable(uuid), expiresAt: nullable({ type: 'string', format: 'date-time' }) });
  for (const name of ['OtpEnrollment', 'OtpReplacement']) {
    schemas[name].properties.qrPng.description = '등록용 QR의 PNG를 Base64로 적은 본문. 비밀값이므로 저장·기록하지 않고 완료·이탈·만료 때 지운다.';
  }
  schemas.AppVersion.properties.platform = platform;
  schemas.Login.properties.expiresAt.description = '접근 토큰 만료 시각(Unix 초)';
  const variants = [];
  const handlers = new Set();
  const codes = new Set();
  for (const path of Object.keys(spec.paths).sort()) {
    paths[path] = {};
    for (const [method, source] of Object.entries(spec.paths[path])) {
      const key = source['x-handler'];
      assert.ok(operations[key], '등록하지 않은 컨트롤러 ' + key);
      handlers.add(key);
      const meta = metadata(key, path);
      const { id, operationId, tags, description, result, security } = meta;
      const params = parameters(id, source.parameters);
      const operation = { operationId, 'x-call-id': id, tags, description, security };
      if (id.startsWith('AM1-') && method !== 'get') {
        params.push({ name: 'X-Admin-Request', in: 'header', required: true, schema: literal('1') });
        operation.description += ' 허용한 Origin과 X-Admin-Request 헤더를 함께 요구한다. 브라우저는 credentials: include로 보낸다.';
      }
      if (params.length) operation.parameters = params;
      if (source.requestBody) {
        const type = schemaName(source.requestBody.content['application/json'].schema);
        assert.equal(source.requestBody.required, true);
        operation.requestBody = { required: true, ...content(ref(type)) };
        if (id === 'X8') {
          assert.deepEqual(Object.keys(raw[type].properties).sort(), ['centerId', 'input', 'operation', 'requestId']);
          assert.deepEqual(raw[type].required, ['input', 'operation', 'requestId']);
        } else {
          schemas[type] = request(type, raw[type]);
          if (raw[type].properties.requestId && !['E1', '34'].includes(id)) {
            meta.codes.push('REQUEST_CONFLICT');
            if (id !== '03') variants.push(queryVariant(meta, schemas[type], params));
          }
        }
      }
      const success = Object.values(source.responses['200'].content)[0].schema;
      const data = raw[schemaName(success)].properties.data;
      if (data.$ref && schemaName(data) !== 'JsonNode') assert.equal(schemaName(data), result);
      operation.responses = responses(schemas, errors, result, meta.codes);
      if (['AM1-login', 'AM1-refresh', 'AM1-logout', 'AM1-otp-verify'].includes(id)) {
        operation.responses[200].headers = { 'Set-Cookie': { required: true, schema: { type: 'string' },
          description: 'HttpOnly, Secure, SameSite=Strict, Path=/api/v1/admin/auth. 임시 로그인·로그아웃이면 쿠키 삭제.'
            + (id === 'AM1-login' ? ' 앱 관리자면 갱신 쿠키를 지우고 5분짜리 __Secure-gym-admin-otp를 준다.'
              : id === 'AM1-otp-verify' ? ' 갱신 쿠키를 주고 __Secure-gym-admin-otp는 지운다.' : '') } };
      }
      meta.codes.forEach(code => codes.add(code));
      paths[path][method] = operation;
    }
  }
  assert.deepEqual(handlers, new Set(Object.keys(operations)));
  assert.deepEqual(codes, new Set(Object.keys(errors)));
  commandSchemas(schemas, variants);
  return {
    openapi: spec.openapi, info: { title: 'Gym API', version: 'v1' },
    paths, components: { securitySchemes: schemes, schemas },
  };
}

// 앱별 타입에도 반대 역할 전용 DTO가 섞이지 않도록 참조되는 모델만 따라간다.
export function forApp(document, role) {
  const { openapi, info, components } = document;
  const schemas = {};
  const paths = {};
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (value.$ref) {
      const name = schemaName(value);
      if (Object.hasOwn(schemas, name)) return;
      const model = name === 'QueryBody' ? ref(role + 'Command')
        : name === 'CommandResult' ? ref(role + 'QueryResult') : components.schemas[name];
      assert.ok(model, name);
      schemas[name] = model;
      visit(model);
    } else Object.values(value).forEach(visit);
  }
  const bearerName = role + 'Bearer';
  for (const [path, methods] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (!operation.tags.includes(role)) continue;
      const security = operation.security.filter(rule => !Object.keys(rule).length || rule[bearerName] || (role === 'admin' && (rule.adminCookie || rule.adminOtpCookie)));
      const local = { ...operation, tags: [role], security };
      // V15 get_command_result의 관리자 분기는 V4 check_actor의 회원 가입 검사를 거치지 않는다.
      if (operation['x-call-id'] === 'X8' && role === 'admin') {
        local.responses = { ...operation.responses,
          403: { description: 'ACCESS_DENIED', ...content(ref('FailureAccessDenied')) },
        };
      }
      (paths[path] ??= {})[method] = local;
      visit(local);
    }
  }
  return { openapi, info, paths, components: { schemas, securitySchemes: { [bearerName]: schemes[bearerName], ...(role === 'admin' ? { adminCookie: schemes.adminCookie, adminOtpCookie: schemes.adminOtpCookie } : {}) } } };
}
