import { expect, type Page } from '@playwright/test'
import type {
  ClassTemplateBody,
  ClassTemplateResultSuccess,
  ClassTemplates,
  ClassTemplatesSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { serveClassTypes, TYPES } from './class-types'

// AW-28 수업 템플릿 목록과 AW-29 등록·수정·삭제. 시안(flow-9-templates.html)과 같은 자료다.

export type Template = ClassTemplates[number]
type Answer = Parameters<FakeAuth['always']>[1]
type Body = Partial<ClassTemplateBody>

const REFORMER = '리포머로 균형과 코어를 다지는 수업이에요.'
const template = (id: string, name: string, typeId: string, title: string, more: Partial<Template> = {}): Template => ({
  classTemplateId: id,
  name,
  classTypeId: typeId,
  classTypeName: TYPES.find((type) => type.classTypeId === typeId)!.name,
  title,
  description: '',
  instructorName: null,
  durationMinutes: 50,
  capacity: 8,
  waitCapacity: null,
  isVisible: true,
  ...more,
})

export const TEMPLATES: ClassTemplates = [
  template('g4', '강사 연습', 't3', '강사 연습 수업', { instructorName: '최보기', capacity: 10, waitCapacity: 0, isVisible: false }),
  template('g1', '모닝 리포머 50분', 't2', '모닝 리포머', { description: REFORMER, instructorName: '이예시' }),
  template('g2', '저녁 리포머 밸런스', 't2', '저녁 리포머 밸런스', { description: REFORMER, instructorName: '이예시', waitCapacity: 3 }),
  template('g3', '저녁 요가 60분', 't3', '리커버리 요가', {
    description: '처음 오신 분도 따라 하기 쉬운 수업이에요.', durationMinutes: 60, capacity: 10, waitCapacity: 3,
  }),
  template('g5', '체형 교정 소도구 집중 클래스 80분', 't2', '체형 교정을 위한 소도구 필라테스 집중 클래스', {
    description: '소도구로 어깨와 골반의 균형을 잡는 수업이에요.\n편한 옷과 미끄럼 방지 양말을 준비해 주세요.', instructorName: '박샘플', durationMinutes: 80,
  }),
]

const KEYS = ['name', 'classTypeId', 'title', 'description', 'instructorName', 'durationMinutes', 'capacity', 'waitCapacity', 'isVisible']
const whole = (value: unknown, from: number, to = Infinity) => Number.isInteger(value) && (value as number) >= from && (value as number) <= to

/** 템플릿 넷을 진짜 서버처럼 답한다. 목록은 이름순이고, 이미 지운 것은 409, 없는 것과 다른 종류는 403이다. 첫 번째로 등록한 템플릿은 made-1이다. */
export function serveTemplates(server: FakeAuth, templates: ClassTemplates = TEMPLATES) {
  const types = serveClassTypes(server)
  const list = [...templates]
  const gone = new Set<string>()
  const sent: { operation: 'create' | 'update' | 'delete'; id: string | null; body: Body }[] = []

  function refuse(route: Parameters<Answer>[0], id: string | null, body?: Body) {
    if (body) {
      const { name, title, description, instructorName, durationMinutes, capacity, waitCapacity, isVisible } = body
      const isText = (text: unknown, max: number, empty = false) => typeof text === 'string' && [...text].length <= max && (empty || text.trim() !== '')
      const fits =
        Object.keys(body).every((key) => KEYS.includes(key) || key === 'requestId') &&
        isText(name, 100) && isText(title, 100) && isText(description, 2000, true) &&
        (instructorName == null || isText(instructorName, 50)) &&
        whole(durationMinutes, 1, 1440) && whole(capacity, 1) && (waitCapacity == null || whole(waitCapacity, 0)) && typeof isVisible === 'boolean'
      if (!fits) return reject(400, 'INVALID_INPUT')(route)
    }
    if (id !== null && gone.has(id)) return reject(409, 'STATE_CHANGED')(route)
    if (id !== null && !list.some((it) => it.classTemplateId === id)) return reject(403, 'ACCESS_DENIED')(route)
    if (body && !types.list.some((type) => type.classTypeId === body.classTypeId)) return reject(403, 'ACCESS_DENIED')(route)
    return null
  }
  /** 다른 사람이 지웠거나 지우기가 됐다. */
  function drop(id: string) {
    gone.add(id)
    list.splice(list.findIndex((it) => it.classTemplateId === id), 1)
  }
  /** 다른 사람이 고쳤거나 저장이 됐다. */
  function put(id: string, { requestId: _requestId, ...values }: Body) {
    const at = list.findIndex((it) => it.classTemplateId === id)
    const merged = { classTemplateId: id, instructorName: null, waitCapacity: null, ...values } as Template
    const next = { ...merged, classTypeName: types.list.find((type) => type.classTypeId === merged.classTypeId)?.name ?? '요가' }
    if (at < 0) list.push(next)
    else list[at] = next
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.classTemplateId < b.classTemplateId ? -1 : 1))
  }

  const usual = {
    list: ((route) => succeed<ClassTemplatesSuccess>(list)(route)) as Answer,
    create: ((route) => {
      const { body } = sent.at(-1)!
      const refused = refuse(route, null, body)
      if (refused) return refused
      const id = `made-${sent.filter(({ operation }) => operation === 'create').length}`
      put(id, body)
      return succeed<ClassTemplateResultSuccess>({ classTemplateId: id })(route)
    }) as Answer,
    update: ((route) => {
      const { id, body } = sent.at(-1)!
      const refused = refuse(route, id, body)
      if (refused) return refused
      put(id!, body)
      return succeed<ClassTemplateResultSuccess>({ classTemplateId: id! })(route)
    }) as Answer,
    delete: ((route) => {
      const { id } = sent.at(-1)!
      const refused = refuse(route, id)
      if (refused) return refused
      drop(id!)
      return succeed<ClassTemplateResultSuccess>({ classTemplateId: id! })(route)
    }) as Answer,
  }
  const answers = { ...usual }
  let reads = 0
  server.always('class-templates', (route) => {
    if (route.request().method() === 'GET') {
      reads += 1
      return answers.list(route)
    }
    sent.push({ operation: 'create', id: null, body: route.request().postDataJSON() as Body })
    return answers.create(route)
  })
  for (const { classTemplateId: id } of templates) {
    server.always(id, (route) => {
      sent.push({ operation: 'update', id, body: route.request().postDataJSON() as Body })
      return answers.update(route)
    })
  }
  server.always('delete', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2)!
    sent.push({ operation: 'delete', id, body: route.request().postDataJSON() as Body })
    return answers.delete(route)
  })
  return {
    list,
    types,
    /** 시험이 바꿔 끼운다. usual로 되돌린다. */
    answers,
    usual,
    drop,
    put,
    /** 온 변경 */
    sent,
    /** 온 본문에서 요청마다 다른 값을 뺀 것 */
    bodies: () => sent.map(({ body }) => Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'requestId'))),
    requestIds: () => sent.map(({ body }) => body.requestId),
    reads: () => reads,
  }
}

export const LIST = '/centers/c1/class-templates'
export const NEW = `${LIST}/new`
export const editPath = (id: string) => `${LIST}/${id}/edit`

export const rows = (page: Page) => page.getByRole('table', { name: '수업 템플릿 목록' }).locator('tbody').getByRole('row')
export const form = (page: Page) => page.getByRole('form', { name: /^템플릿 (등록|수정)$/ })
export const submit = (page: Page) => form(page).getByRole('button', { name: /^(등록|등록하는 중|저장|저장하는 중)$/ })
export const deleteButton = (page: Page) => form(page).getByRole('button', { name: '템플릿 삭제' })
export const confirm = (page: Page) => page.getByRole('dialog', { name: '템플릿을 삭제할까요?' })
export const runDelete = (page: Page) => confirm(page).getByRole('button', { name: /^삭제/ })

const LABELS = {
  name: '템플릿 이름',
  type: '수업 종류',
  title: '제목',
  description: '설명',
  instructor: '강사 이름',
  hours: '소요 시간(시간)',
  minutes: '소요 시간(분)',
  capacity: '정원',
  wait: '대기 정원',
}
type Name = keyof typeof LABELS
type Values = Partial<Record<Name, string>> & { visibility?: '노출' | '미노출' }

export const field = (page: Page, name: Name) => form(page).getByLabel(new RegExp(`^${LABELS[name].replace(/[()]/g, '\\$&')}`))
export const radio = (page: Page, name: '노출' | '미노출') => form(page).getByRole('radio', { name: new RegExp(`^${name}`) })

export async function fill(page: Page, { visibility, ...values }: Values) {
  for (const [name, value] of Object.entries(values) as [Name, string][]) {
    if (name === 'type') await field(page, name).selectOption(value)
    else await field(page, name).fill(value)
  }
  if (visibility) await radio(page, visibility).check()
}

export async function expectValues(page: Page, { visibility, ...values }: Values) {
  for (const [name, value] of Object.entries(values) as [Name, string][]) {
    if (name === 'type') await expect(field(page, name).locator('option:checked')).toHaveText(value)
    else await expect(field(page, name), name).toHaveValue(value)
  }
  if (visibility) await expect(radio(page, visibility)).toBeChecked()
}

/** 시안의 new-filled */
export const FILLED: Values = {
  name: '주말 매트 60분', type: '그룹 필라테스', title: '주말 매트 베이직', description: '처음 오신 분도 따라 하기 쉬운 수업이에요.',
  instructor: '박샘플', hours: '1', minutes: '0', capacity: '6', visibility: '노출',
}
export const FILLED_BODY = {
  name: '주말 매트 60분', classTypeId: 't2', title: '주말 매트 베이직', description: '처음 오신 분도 따라 하기 쉬운 수업이에요.',
  instructorName: '박샘플', durationMinutes: 60, capacity: 6, waitCapacity: null, isVisible: true,
}
