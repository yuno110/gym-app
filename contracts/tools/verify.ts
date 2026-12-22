import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Ajv2020, type AnySchema } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';

type Media = { content: { 'application/json': { schema: AnySchema } } };
type Operation = {
  'x-call-id': string;
  requestBody?: Media;
  responses: Record<number, Media>;
};
const spec: { paths: Record<string, Record<string, Operation>>; components: object } =
  JSON.parse(readFileSync('openapi.json', 'utf8'));
const ajv = addFormats(new Ajv2020({ strict: false }));
const covered = new Set<string>();
const statuses = new Set<number>();
const routes = Object.entries(spec.paths).map(([path, methods]) => ({
  pattern: new RegExp('^' + path.replace(/\{\w+\}/g, '[^/]+') + '$'), methods,
}));
let calls = 0;

function validator(media: Media) {
  const schema = media.content['application/json'].schema;
  assert.ok(typeof schema === 'object');
  return ajv.compile({ ...schema, components: spec.components });
}

export function requestValidator(id: string) {
  const operation = routes.flatMap(route => Object.values(route.methods)).find(op => op['x-call-id'] === id);
  assert.ok(operation?.requestBody, id + ' 요청 본문 없음');
  return validator(operation.requestBody);
}

function validate(media: Media, value: unknown, label: string) {
  const check = validator(media);
  if (!check(value)) {
    // 입력값·본문·토큰을 로그에 싣지 않는다.
    const problem = check.errors?.[0];
    throw new Error(label + ' ' + problem?.instancePath + ' ' + problem?.message);
  }
}

type Exchange<T> = Promise<{
  data?: { ok: true; data: T; error: null };
  error?: { ok: false; data: null; error: { code: string; retryable: boolean } };
  response?: Response;
  request?: Request;
}>;

// 전송 전 생성된 요청의 JSON만 잠깐 보관하고 검사 뒤 폐기한다.
const bodies = new WeakMap<Request, unknown>();
export async function capture(request: Request) {
  assert.equal(new URL(request.url).hostname, '127.0.0.1');
  if (request.body) bodies.set(request, await request.clone().json());
  return request;
}

async function exchange<T>(pending: Exchange<T>, status: number) {
  const { request, response, data, error } = await pending;
  assert.ok(request && response, 'HTTP 응답 없음');
  const path = new URL(request.url).pathname;
  const op = routes.find(route => route.pattern.test(path))?.methods[request.method.toLowerCase()];
  assert.ok(op, '명세에 없는 경로');
  const id = op['x-call-id'];
  assert.equal(response.status, status, id + ' HTTP ' + response.status + ' ' + (error?.error.code ?? ''));
  assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
  if (op.requestBody) validate(op.requestBody, bodies.get(request), id + ' request');
  else assert.ok(!bodies.has(request));
  bodies.delete(request);
  assert.ok(op.responses[status], id + ' 미정의 상태 ' + status);
  validate(op.responses[status], data ?? error, id + ' response');
  if (status === 200) covered.add(id);
  if (status === 429) assert.match(response.headers.get('retry-after') ?? '', /^[1-9][0-9]*$/);
  statuses.add(status);
  calls++;
  return { data, error };
}

export async function success<T>(pending: Exchange<T>): Promise<T> {
  const { data } = await exchange(pending, 200);
  assert.ok(data?.ok);
  return data.data;
}

export async function failure(pending: Exchange<unknown>, status: number, code: string) {
  const { error } = await exchange(pending, status);
  assert.equal(error?.error.code, code);
}

export function report() {
  assert.equal(covered.size, 119);
  assert.deepEqual([...statuses].sort(), [200, 400, 401, 403, 409, 429, 503]);
  console.log('Spring HTTP: ' + calls + ' calls, ' + covered.size + ' successful operations, statuses ' +
    [...statuses].sort().join(', '));
}
