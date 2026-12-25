import type { Page } from '@playwright/test'
import type { ClassTemplates } from '../../contracts/generated/admin/types.gen.js'
import { center, COACH, reject, type FakeAuth } from './fake/auth'
import { ask, CLASS_NEW, confirm, expectValues, field, fill, form, openButton, run, serveClassNew, setNow, TYPES as CLASS_TYPES } from './fake/class-new'
import { makeType, TYPES } from './fake/class-types'
import { held } from './fake/classes'
import { leaveTo, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import { LIST as TEMPLATE_LIST, rows as templateRows, serveTemplates, TEMPLATES } from './fake/templates'
import { ALL_WIDTHS, expect, look, SIZES, test } from './fake/test'

// AW-21 템플릿 불러오기와 AW-28의 "이 템플릿으로 개설"(5-5). 이름 앞의 영어는 시안(flow-8-class-new.html)의 상태다.
test.use({ workScreens: true })
test.beforeEach(({ page }) => setNow(page))

const WIDTHS = [...ALL_WIDTHS, 599, 600]
const CLASSES = '/centers/c1/classes'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const denied = reject(403, 'ACCESS_DENIED')
const FIXED = '종료를 직접 고쳐서 시작을 바꿔도 따라 바뀌지 않아요.'
const NOT_LISTED = '지금 종류가 수업 종류 목록에 없어 바꿀 수 없어요.'

const main = (page: Page) => page.getByRole('main')
const title = (page: Page) => page.getByRole('heading', { name: '수업 개설', level: 1 })
const listTitle = (page: Page) => page.getByRole('heading', { name: '수업 템플릿', level: 1 })
const detailTitle = (page: Page) => page.getByRole('region', { name: '수업 상세' }).getByRole('heading', { level: 2 })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const opener = (page: Page) => main(page).getByRole('button', { name: '템플릿 불러오기' })
const picker = (page: Page) => page.getByRole('dialog', { name: '템플릿 불러오기' })
const over = (page: Page) => page.getByRole('dialog', { name: '입력한 내용을 바꿀까요?' })
const rows = (page: Page) => picker(page).getByRole('listitem').getByRole('button')
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
const summary = (page: Page) => form(page).getByRole('alert').filter({ hasText: '고칠 곳이 있어요' })
const resize = (page: Page, width: number, height = 900) => page.setViewportSize({ width, height })
const from = (name: string) => `템플릿 “${name}”에서 불러왔어요`
const byId = (id: string) => TEMPLATES.find((it) => it.classTemplateId === id)!

/** 개설과 템플릿을 함께 답한다. 두 화면의 종류는 하나다. */
function serve(server: FakeAuth, templates: ClassTemplates = TEMPLATES, types = [...TYPES]) {
  const list = serveTemplates(server, templates)
  return { templates: list, ...serveClassNew(server, types) }
}

async function openPicker(page: Page) {
  await opener(page).click()
  await expect(rows(page).first()).toBeVisible()
  await handStops(page)
}
/** 빈 입력에 바로 채우거나, 바꿀지 물으면 바꾼다. */
async function load(page: Page, name: string) {
  await openPicker(page)
  await row(page, name).click()
  await expect(picker(page)).toHaveCount(0)
  if (await over(page).isVisible()) {
    await handStops(page)
    await over(page).getByRole('button', { name: '불러오기' }).click()
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await handStops(page)
}
/** 서버가 받은 개설의 본문에서 요청마다 다른 값을 뺀 것 */
const bodies = (fake: ReturnType<typeof serve>) => fake.sent().map(({ requestId: _requestId, ...body }) => body)
async function openIt(page: Page) {
  await openButton(page).click()
  await drawn(confirm(page))
  await run(page).click()
}

const YOGA = {
  type: '요가', title: '리커버리 요가', description: '처음 오신 분도 따라 하기 쉬운 수업이에요.', instructor: '', capacity: '10', wait: '3',
}
const REFORMER = {
  type: '그룹 필라테스', title: '모닝 리포머', description: '리포머로 균형과 코어를 다지는 수업이에요.', instructor: '이예시', capacity: '8', wait: '',
}
const EMPTY = { type: '골라 주세요', title: '', description: '', instructor: '', startDate: '', startTime: '', endDate: '', endTime: '', capacity: '', wait: '' }

test.describe('고르기 창', () => {
  test('pick: 한 줄을 누르면 바로 채우고, 날짜를 고르면 종료가 찬다. 템플릿의 ID는 보내지 않고 템플릿도 바꾸지 않는다', async ({ page, server }) => {
    const fake = serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await openPicker(page)
    await expect(rows(page)).toHaveText([
      '강사 연습강사 연습 수업 · 50분',
      '모닝 리포머 50분모닝 리포머 · 50분',
      '저녁 리포머 밸런스저녁 리포머 밸런스 · 50분',
      '저녁 요가 60분리커버리 요가 · 1시간',
      '체형 교정 소도구 집중 클래스 80분체형 교정을 위한 소도구 필라테스 집중 클래스 · 1시간 20분',
    ])
    await expect(rows(page).first()).toBeFocused()
    await expect(picker(page).getByRole('link', { name: '템플릿 관리' })).toHaveAttribute('href', TEMPLATE_LIST)
    await look(page, WIDTHS)
    await resize(page, 1440)
    await row(page, '저녁 요가 60분').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(opener(page)).toBeFocused()
    await expect(main(page)).toContainText(from('저녁 요가 60분'))
    await expectValues(page, { ...YOGA, startDate: '', startTime: '', endDate: '', endTime: '' })
    await expect(form(page).getByRole('radio', { name: /^노출/ })).toBeChecked()
    await expect(form(page)).toContainText('시작을 고르면 종료를 1시간 뒤로 채워요.')
    await look(page, WIDTHS)
    await resize(page, 1440)

    await fill(page, { startDate: '2027-01-31', startTime: '23:30' })
    await expectValues(page, { endDate: '2027-02-01', endTime: '00:30' })
    await expect(form(page)).toContainText('시작에서 1시간 뒤로 채웠어요.')
    await openButton(page).click()
    await drawn(confirm(page))
    await expect(confirm(page)).toContainText('강사미입력')
    await expect(confirm(page)).toContainText('일시2027-01-31(일) 23:30 ~ 2027-02-01(월) 00:30')
    await run(page).click()
    await expect(page).toHaveURL(`${CLASSES}/made-class-1?date=2027-01-31&view=day`)
    expect(bodies(fake)).toEqual([
      {
        classTypeId: 't3', title: '리커버리 요가', description: YOGA.description, instructorName: '', capacity: 10, waitCapacity: 3, isVisible: true,
        startsAt: '2027-01-31T23:30:00+09:00', endsAt: '2027-02-01T00:30:00+09:00',
      },
    ])
    expect(fake.templates.sent).toEqual([])

    // 이어서 다시 개설하면 앞 템플릿이 남지 않는다.
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    await move(page, CLASS_NEW)
    await expectValues(page, EMPTY)
    await expect(main(page)).not.toContainText('에서 불러왔어요')
    await expect(form(page)).toContainText('종료 날짜는 시작 날짜와 같게 채워요.')
  })

  test('pick-over: 날짜와 시작 시각만 적었으면 묻지 않고, 나머지가 하나라도 있으면 묻는다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?date=2027-01-19` })
    await fill(page, { startTime: '19:00' })
    await expectValues(page, { endDate: '2027-01-19', endTime: '' })
    await openPicker(page)
    await row(page, '모닝 리포머 50분').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectValues(page, { ...REFORMER, startDate: '2027-01-19', startTime: '19:00', endDate: '2027-01-19', endTime: '19:50' })

    // 채운 뒤 그대로여도 다른 템플릿을 고르면 묻는다.
    await handStops(page)
    await openPicker(page)
    await row(page, '저녁 요가 60분').click()
    await expect(over(page)).toHaveText(
      /지금 입력한 종류, 제목, 설명, 강사, 정원, 대기 정원, 노출 여부가 템플릿의 값으로 바뀌어요\. 종료 시각도 다시 계산해요\.날짜와 시작 시각은 그대로 둬요\./,
    )
    await expect(over(page).getByRole('button', { name: '돌아가기' })).toBeFocused()
    await expect(over(page).getByRole('button', { name: '돌아가기' })).toHaveAccessibleDescription(/템플릿의 값으로 바뀌어요/)
    await look(page, WIDTHS)
    await resize(page, 1440)
    await handStops(page)
    // 돌아가기도 Esc도 목록의 그 줄로 간다.
    for (const back of [() => over(page).getByRole('button', { name: '돌아가기' }).click(), () => page.keyboard.press('Escape')]) {
      await back()
      await expect(row(page, '저녁 요가 60분')).toBeFocused()
      await handStops(page)
      await row(page, '저녁 요가 60분').click()
      await expect(over(page)).toBeVisible()
      await handStops(page)
    }
    await resize(page, 360)
    await over(page).getByRole('button', { name: '닫기' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(opener(page)).toBeFocused()
    await expectValues(page, REFORMER)
    await expect(main(page)).toContainText(from('모닝 리포머 50분'))

    // 다시 열면 물음이 아니라 목록이다. 창의 바깥을 누르면 물음에서는 목록으로, 목록에서는 화면으로 간다.
    await resize(page, 1440)
    await handStops(page)
    await openPicker(page)
    await row(page, '저녁 요가 60분').click()
    await expect(over(page)).toBeVisible()
    await handStops(page)
    await page.mouse.click(20, 450)
    await expect(row(page, '저녁 요가 60분')).toBeFocused()
    await handStops(page)
    await page.mouse.click(20, 450)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectValues(page, REFORMER)
    await handStops(page)
    await openPicker(page)
    await expect(rows(page).first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(opener(page)).toBeFocused()
  })

  for (const [name, values] of [
    ['설명', { description: 'ㄱ' }], ['대기 정원', { wait: '0' }], ['종료 시각', { endTime: '20:00' }], ['종류', { type: '요가' }],
  ] as const) {
    test(`${name}만 적었어도 바꿀지 묻는다`, async ({ page, server }) => {
      serve(server)
      await openAsHead(page, server, { path: CLASS_NEW })
      await fill(page, values)
      await openPicker(page)
      await row(page, '강사 연습').click()
      await expect(over(page)).toBeVisible()
      await expectValues(page, values)
    })
  }

  test('두 번 불러와 고치고 개설하면 마지막 템플릿의 값과 그 뒤에 고친 값이 간다', async ({ page, server }) => {
    const fake = serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await load(page, '체형 교정')
    await fill(page, { title: 'ㄱ', startDate: '2027-01-19', startTime: '19:00', endTime: '21:00' })
    await expect(form(page)).toContainText(FIXED)
    await fill(page, { startTime: '18:00' })
    await expectValues(page, { endTime: '21:00' })
    await load(page, '모닝 리포머 50분')
    await expect(main(page)).toContainText(from('모닝 리포머 50분'))
    await expectValues(page, { ...REFORMER, startDate: '2027-01-19', startTime: '18:00', endDate: '2027-01-19', endTime: '18:50' })
    await expect(form(page)).toContainText('시작에서 50분 뒤로 채웠어요.')
    // 다시 시작을 따른다.
    await fill(page, { startTime: '10:00' })
    await expectValues(page, { endTime: '10:50' })
    await fill(page, { capacity: '6', instructor: '박샘플', type: '개인 레슨' })
    await openIt(page)
    await expect(page).toHaveURL(/made-class-1/)
    expect(bodies(fake)).toEqual([
      {
        classTypeId: 't1', title: '모닝 리포머', description: REFORMER.description, instructorName: '박샘플', capacity: 6, waitCapacity: null,
        isVisible: true, startsAt: '2027-01-19T10:00:00+09:00', endsAt: '2027-01-19T10:50:00+09:00',
      },
    ])
    expect(fake.templates.sent).toEqual([])
  })

  test('시작 날짜가 틀린 동안 불러오면 종료를 비우고, 바로잡으면 소요 시간으로 채운다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await fill(page, { startDate: '0027-01-19', startTime: '19:00', endDate: '2027-01-19', endTime: '22:00' })
    await load(page, '저녁 요가 60분')
    await expectValues(page, { startDate: '0027-01-19', startTime: '19:00', endDate: '', endTime: '' })
    await expect(form(page)).toContainText('시작을 고르면 종료를 1시간 뒤로 채워요.')
    await fill(page, { startDate: '2027-01-19' })
    await expectValues(page, { endDate: '2027-01-19', endTime: '20:00' })
    await fill(page, { startDate: '0027-01-19' })
    await expect(form(page)).toContainText('시작을 고르면 종료를 1시간 뒤로 채워요.')
  })

  test('고칠 곳을 보이고 있을 때 불러오면 채워진 칸의 말은 사라지고 남은 칸만 말한다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await openButton(page).click()
    await expect(summary(page).getByRole('button')).toHaveCount(8)
    await load(page, '저녁 요가 60분')
    await expect(summary(page).getByRole('button')).toHaveText([
      '시작 날짜를 골라 주세요.', '시작 시각을 골라 주세요.', '종료 날짜를 골라 주세요.', '종료 시각을 골라 주세요.',
    ])
    await fill(page, { startDate: '2027-01-19', startTime: '19:00' })
    await expect(summary(page)).toHaveCount(0)
  })

  test('복사로 연 개설에서도 묻고 바꾼다. 돌아갈 곳은 그 수업이다', async ({ page, server }) => {
    serve(server, TEMPLATES, [...TYPES, ...CLASS_TYPES.slice(2)])
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    await expect(main(page)).toContainText('수업 “리커버리 요가”의 내용으로 채웠어요')
    await openPicker(page)
    await row(page, '모닝 리포머 50분').click()
    await expect(over(page)).toBeVisible()
    await handStops(page)
    await over(page).getByRole('button', { name: '불러오기' }).click()
    await expect(main(page)).toContainText(from('모닝 리포머 50분'))
    await expect(main(page)).not.toContainText('의 내용으로 채웠어요')
    await expectValues(page, REFORMER)
    await form(page).getByRole('link', { name: '취소' }).click()
    await leaveTo(page, detailTitle(page), '입력한 내용이 사라져요')
    await expect(page).toHaveURL(`${CLASSES}/k9?date=2027-01-12&view=day`)
  })

  test('pick-error, pick-empty: 읽지 못하면 다시 시도하고, 적던 값은 그대로다. 등록한 것이 없으면 관리로 보낸다', async ({ page, server }) => {
    const fake = serve(server)
    const slow = held(unavailable)
    fake.templates.answers.list = slow.answer
    await openAsHead(page, server, { path: CLASS_NEW })
    await fill(page, { title: 'ㄱ' })
    await opener(page).click()
    await expect(picker(page)).toContainText('템플릿을 불러오고 있어요')
    await look(page, WIDTHS)
    slow.release()
    await expect(picker(page).getByRole('alert')).toHaveText('템플릿을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await look(page, WIDTHS)
    await resize(page, 1440)
    fake.templates.answers.list = fake.templates.usual.list
    fake.templates.list.length = 0
    await handStops(page)
    await button(page, '다시 시도').click()
    await expect(picker(page)).toContainText('등록한 템플릿이 없어요템플릿 관리에서 먼저 등록해 주세요.')
    await expect(picker(page)).toBeFocused()
    await look(page, WIDTHS)
    await resize(page, 1440)
    await handStops(page)
    await picker(page).getByRole('button', { name: '닫기' }).click()
    await expect(opener(page)).toBeFocused()
    await expectValues(page, { title: 'ㄱ' })

    // 적던 것이 있으면 관리로 가기 전에 묻는다. 남으면 창이 그대로다.
    await handStops(page)
    await opener(page).click()
    await handStops(page)
    const leaving = page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
    await picker(page).getByRole('link', { name: '템플릿 관리' }).click()
    await drawn(leaving)
    await leaving.getByRole('button', { name: '계속 입력' }).click()
    await expect(picker(page)).toBeVisible()
    await picker(page).getByRole('link', { name: '템플릿 관리' }).click()
    await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
    await expect(page).toHaveURL(TEMPLATE_LIST)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('적은 것이 없으면 묻지 않고 관리로 가고, 새 화면의 제목이 초점을 받는다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await openPicker(page)
    await picker(page).getByRole('link', { name: '템플릿 관리' }).click()
    await expect(page).toHaveURL(TEMPLATE_LIST)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(listTitle(page)).toBeFocused()
    await page.goBack()
    await expectValues(page, EMPTY)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('창을 열 때마다 새로 읽고, 읽는 중에 닫으면 늦게 온 목록이 창을 열지 않는다', async ({ page, server }) => {
    const fake = serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    expect(fake.templates.reads()).toBe(0)
    const slow = held(fake.templates.usual.list)
    fake.templates.answers.list = slow.answer
    await opener(page).click()
    await expect(picker(page)).toContainText('템플릿을 불러오고 있어요')
    await handStops(page)
    await page.keyboard.press('Escape')
    await expect(picker(page)).toHaveCount(0)
    slow.release()
    await handStops(page)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    fake.templates.answers.list = fake.templates.usual.list
    fake.templates.put('g3', { ...byId('g3'), capacity: 7 })
    await load(page, '저녁 요가 60분')
    await expectValues(page, { capacity: '7' })
    expect(fake.templates.reads()).toBe(2)

    // 앞서 읽은 목록이 있어도 새로 읽는 동안에는 보이지 않는다.
    const again = held(fake.templates.usual.list)
    fake.templates.answers.list = again.answer
    await opener(page).click()
    await expect(picker(page)).toContainText('템플릿을 불러오고 있어요')
    await expect(rows(page)).toHaveCount(0)
    again.release()
    await expect(rows(page).first()).toBeFocused()
  })

  test('템플릿이 많으면 창 안만 스크롤하고, 묻다가 돌아오면 누른 줄이 보인다', async ({ page, server }) => {
    const many = Array.from({ length: 60 }, (_, index) => ({ ...byId('g2'), classTemplateId: `m${index}`, name: `템플릿 ${String(index).padStart(2, '0')}` }))
    serve(server, many)
    await openAsHead(page, server, { path: CLASS_NEW })
    await fill(page, { title: 'ㄱ' })
    for (const [width, height] of SIZES) {
      await resize(page, width, height)
      await openPicker(page)
      await expect(rows(page)).toHaveCount(60)
      for (const name of ['템플릿 관리', ...(width >= 600 ? ['닫기'] : [])]) await expect(picker(page).getByText(name, { exact: true })).toBeInViewport({ ratio: 1 })
      await row(page, '템플릿 47').click()
      await expect(over(page)).toBeVisible()
      await handStops(page)
      await page.keyboard.press('Escape')
      await expect(row(page, '템플릿 47')).toBeFocused()
      await expect(row(page, '템플릿 47')).toBeInViewport({ ratio: 1 })
      await look(page, [width])
      await resize(page, width, height)
      await handStops(page)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await handStops(page)
    }
  })
})

test.describe('이어 누르기', () => {
  /** 줄마다의 가운데를 이어 누른다. 창이 닫힌 뒤 그 자리에 있던 것이 눌렸는지 본다. */
  for (const [width, height] of SIZES) {
    for (const presses of [2, 3]) {
      test(`${width}x${height}: 줄을 ${presses}번 눌러도 창 밑의 칸과 버튼은 눌리지 않는다`, async ({ page, server }) => {
        const many = Array.from({ length: 12 }, (_, index) => ({ ...byId('g2'), classTemplateId: `m${index}`, name: `템플릿 ${String(index).padStart(2, '0')}` }))
        const fake = serve(server, many)
        await resize(page, width, height)
        await openAsHead(page, server, { path: CLASS_NEW })
        // 창 밑에서 눌리거나 초점을 받은 것을 적는다. 창 안과 여는 버튼은 뺀다.
        await page.evaluate(() => {
          const touched: string[] = []
          Object.assign(window, { touched })
          const note = (event: Event) => {
            const target = event.target as Element
            if (target.closest?.('main') && !target.textContent?.includes('템플릿 불러오기')) touched.push(`${event.type} ${target.tagName}`)
          }
          for (const name of ['click', 'change', 'focusin']) document.querySelector('#root')!.addEventListener(name, note, true)
        })
        for (const index of [0, 3, 6]) {
          await openPicker(page)
          const target = rows(page).nth(index)
          await target.scrollIntoViewIfNeeded()
          const box = (await target.boundingBox())!
          for (let press = 0; press < presses; press++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 20 })
          await expect(page.getByRole('dialog')).toHaveCount(0)
          await expect(form(page).getByRole('radio', { name: /^노출/ })).toBeChecked()
          await expect(opener(page)).toBeFocused()
          expect(await page.evaluate(() => (window as unknown as { touched: string[] }).touched)).toEqual([])
          await handStops(page)
          // 다음 줄은 빈 입력에서 다시 한다.
          await move(page, `${CLASS_NEW}?date=2027-01-${19 + index}`)
          await leaveTo(page, title(page), '입력한 내용이 사라져요')
          await expectValues(page, { startDate: `2027-01-${19 + index}`, title: '' })
          await page.evaluate(() => ((window as unknown as { touched: string[] }).touched.length = 0))
        }
        expect(fake.sent()).toEqual([])
      })
    }
  }

  // 물음은 목록보다 작아, 누른 줄의 자리가 "불러오기"나 창의 바깥이 된다.
  for (const [width, height] of SIZES) {
    test(`${width}x${height}: 적은 것이 있을 때 줄을 세 번 눌러도 바꾸지 않고 물은 채로 있다`, async ({ page, server }) => {
      serve(server)
      await resize(page, width, height)
      await openAsHead(page, server, { path: CLASS_NEW })
      await fill(page, { title: 'ㄱ' })
      await openPicker(page)
      for (let index = 0; index < 5; index++) {
        const box = (await rows(page).nth(index).boundingBox())!
        for (let press = 0; press < 3; press++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await handStops(page)
        await expect(over(page)).toBeVisible()
        await expectValues(page, { title: 'ㄱ' })
        await over(page).getByRole('button', { name: '돌아가기' }).click()
        await expect(rows(page)).toHaveCount(5)
        await handStops(page)
      }
    })
  }

  test('Enter를 누르고 있어도 창이 다시 열리거나 바뀌지 않는다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await openPicker(page)
    await page.keyboard.down('Enter')
    for (let press = 0; press < 8; press++) {
      await page.keyboard.down('Enter')
      await page.waitForTimeout(60)
    }
    await page.keyboard.up('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(main(page)).toContainText(from('강사 연습'))
    await handStops(page)
    // 이제 물으므로, 누르고 있는 Enter가 "불러오기"까지 누르지 않는다.
    await openPicker(page)
    await page.keyboard.press('ArrowDown')
    await row(page, '저녁 요가 60분').focus()
    for (let press = 0; press < 8; press++) {
      await page.keyboard.down('Enter')
      await page.waitForTimeout(60)
    }
    await page.keyboard.up('Enter')
    await expect(over(page)).toBeVisible()
    await expect(main(page)).toContainText(from('강사 연습'))
  })

  test('창이 닫힌 뒤 다른 자리를 누른 것은 바로 받는다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await openPicker(page)
    await row(page, '강사 연습').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await form(page).getByRole('radio', { name: /^노출/ }).click()
    await expect(form(page).getByRole('radio', { name: /^노출/ })).toBeChecked()
  })
})

test.describe('템플릿 목록에서', () => {
  test('new-template: "이 템플릿으로 개설"을 누르면 새로 읽은 값으로 채워 연다. 고치지 않았으면 묻지 않고 목록으로 돌아간다', async ({ page, server }) => {
    const fake = serve(server)
    await openAsHead(page, server, { path: TEMPLATE_LIST })
    await expect(templateRows(page)).toHaveCount(5)
    // 목록을 읽은 뒤 다른 사람이 고쳤다.
    fake.templates.put('g3', { ...byId('g3'), capacity: 12 })
    const slow = held(fake.templates.usual.list)
    fake.templates.answers.list = slow.answer
    await main(page).getByRole('link', { name: '저녁 요가 60분, 이 템플릿으로 개설' }).click()
    await expect(page).toHaveURL(`${CLASS_NEW}?template=g3`)
    await expect(title(page)).toBeFocused()
    await expect(main(page)).toContainText('템플릿을 불러오고 있어요')
    await expect(opener(page)).toHaveCount(0)
    slow.release()
    await expect(main(page)).toContainText(from('저녁 요가 60분'))
    await expect(title(page)).toBeFocused()
    await expectValues(page, { ...YOGA, capacity: '12', startDate: '', startTime: '', endDate: '', endTime: '' })
    await expect(form(page)).toContainText('시작을 고르면 종료를 1시간 뒤로 채워요.')
    await look(page, WIDTHS)
    await resize(page, 360)
    await expect(page.getByRole('link', { name: '템플릿 목록으로' })).toHaveAttribute('href', TEMPLATE_LIST)
    await resize(page, 1440)
    await form(page).getByRole('link', { name: '취소' }).click()
    await expect(page).toHaveURL(TEMPLATE_LIST)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // 뒤로, 앞으로. 적던 것은 남지 않고 다시 읽은 템플릿의 값이다.
    await page.goBack()
    await expectValues(page, { ...YOGA, capacity: '12' })
    await fill(page, { title: 'ㄱ' })
    await form(page).getByRole('link', { name: '취소' }).click()
    await leaveTo(page, listTitle(page), '입력한 내용이 사라져요')
    // 다시 읽기까지 끝난 뒤에 바꾼다. 읽는 중이면 그 답이 바꾸기 전의 값이다.
    await expect(templateRows(page)).toHaveCount(5)
    await expect(page.locator('[inert]')).toHaveCount(0)
    fake.templates.put('g3', { ...byId('g3'), capacity: 5 })
    await page.goBack()
    await expectValues(page, { ...YOGA, capacity: '5' })
    await page.goForward()
    await expect(page).toHaveURL(TEMPLATE_LIST)

    // 개설하면 수업 상세로 가고, 뒤로 가도 개설 화면이 아니다.
    await main(page).getByRole('link', { name: '강사 연습, 이 템플릿으로 개설' }).click()
    await fill(page, { startDate: '2027-01-19', startTime: '19:00' })
    await openIt(page)
    await expect(page).toHaveURL(/made-class-1/)
    expect(bodies(fake)[0]).toMatchObject({ classTypeId: 't3', instructorName: '최보기', waitCapacity: 0, isVisible: false, endsAt: '2027-01-19T19:50:00+09:00' })
    await expect(detailTitle(page)).toHaveText('강사 연습 수업')
    await page.goBack()
    await expect(page).toHaveURL(TEMPLATE_LIST)
  })

  test('날짜와 함께 열면 날짜가 남고, 다른 템플릿의 주소로 옮기면 그 값으로 다시 연다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?date=2027-01-19&template=g3` })
    await expectValues(page, { ...YOGA, startDate: '2027-01-19', endDate: '', endTime: '' })
    await move(page, `${CLASS_NEW}?template=g1`)
    await expectValues(page, { ...REFORMER, startDate: '' })
    await expect(main(page)).toContainText(from('모닝 리포머 50분'))
  })

  test('new-gone: 지워졌거나 다른 센터의 템플릿이면 빈 입력과 안내를 보이고, 다른 것을 불러오면 안내가 사라진다', async ({ page, server }) => {
    const fake = serve(server)
    await openAsHead(page, server, { path: TEMPLATE_LIST })
    await expect(templateRows(page)).toHaveCount(5)
    fake.templates.drop('g3')
    await main(page).getByRole('link', { name: '저녁 요가 60분, 이 템플릿으로 개설' }).click()
    const gone = main(page).getByRole('alert')
    await expect(gone).toHaveText('고른 템플릿이 이미 지워졌어요직접 입력하거나 다른 템플릿을 불러와 주세요.')
    await expectValues(page, EMPTY)
    await expect(main(page)).not.toContainText('에서 불러왔어요')
    await look(page, WIDTHS)
    await resize(page, 1440)
    await load(page, '모닝 리포머 50분')
    await expect(gone).toHaveCount(0)
    await expectValues(page, REFORMER)
  })

  test('템플릿을 읽지 못하면 빈 입력을 보이지 않고 다시 시도하게 한다', async ({ page, server }) => {
    const fake = serve(server)
    fake.templates.answers.list = unavailable
    await openAsHead(page, server, { path: `${CLASS_NEW}?template=g3` })
    await expect(main(page).getByRole('alert')).toHaveText('템플릿을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await expect(form(page)).toHaveCount(0)
    await look(page)
    fake.templates.answers.list = fake.templates.usual.list
    await button(page, '다시 시도').click()
    await expectValues(page, YOGA)
    await expect(title(page)).toBeFocused()
  })
})

test.describe('종류', () => {
  test('new-types-template: 종류를 읽지 못해도 템플릿의 종류로 개설한다. 종류는 바꿀 수 없다', async ({ page, server }) => {
    const fake = serve(server)
    fake.types.answers.list = unavailable
    await openAsHead(page, server, { path: `${CLASS_NEW}?template=g2` })
    await expect(field(page, '수업 종류')).toBeDisabled()
    await expectValues(page, { type: '그룹 필라테스', title: '저녁 리포머 밸런스' })
    await expect(field(page, '수업 종류')).toHaveAccessibleDescription('수업 종류 목록을 불러오지 못해 지금은 바꿀 수 없어요.')
    await look(page, WIDTHS)
    await resize(page, 1440)
    // 다른 종류의 템플릿을 불러오면 그 종류의 이름이다.
    await load(page, '저녁 요가 60분')
    await expect(field(page, '수업 종류')).toBeDisabled()
    await expectValues(page, { type: '요가' })
    await fill(page, { startDate: '2027-01-19', startTime: '19:00' })
    await openButton(page).click()
    await drawn(confirm(page))
    await expect(confirm(page)).toContainText('수업리커버리 요가요가')
    await run(page).click()
    await expect(page).toHaveURL(/made-class-1/)
    expect(bodies(fake)[0]).toMatchObject({ classTypeId: 't3' })
  })

  test('종류를 읽지 못해 개설이 막힌 화면도 창에서 템플릿을 불러오면 개설할 수 있다', async ({ page, server }) => {
    const fake = serve(server)
    fake.types.answers.list = unavailable
    await openAsHead(page, server, { path: CLASS_NEW })
    await expect(form(page)).toContainText('수업 종류를 불러오지 못했어요')
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true')
    await load(page, '강사 연습')
    await expectValues(page, { type: '요가' })
    await expect(openButton(page)).not.toHaveAttribute('aria-disabled')
  })

  for (const [name, types] of [['템플릿의 종류가 없으면', TYPES.slice(0, 1)], ['종류가 하나도 없으면', []]] as const) {
    test(`종류 목록에 ${name} 이름만 보이고 그 종류로 개설한다. 목록에 있는 종류의 템플릿을 불러오면 다시 고를 수 있다`, async ({ page, server }) => {
      const fake = serve(server, [...TEMPLATES, { ...byId('g1'), classTemplateId: 'g6', name: '하나 레슨', classTypeId: 't1', classTypeName: '개인 레슨' }], [...types])
      await openAsHead(page, server, { path: `${CLASS_NEW}?template=g3` })
      await expect(field(page, '수업 종류')).toBeDisabled()
      await expectValues(page, { type: '요가' })
      await expect(field(page, '수업 종류')).toHaveAccessibleDescription(NOT_LISTED)
      await look(page)
      await resize(page, 1440)
      await fill(page, { startDate: '2027-01-19', startTime: '19:00' })
      await openIt(page)
      await expect(page).toHaveURL(/made-class-1/)
      expect(bodies(fake)[0]).toMatchObject({ classTypeId: 't3' })
      if (types.length === 0) return
      await expect(detailTitle(page)).toHaveText('리커버리 요가')
      await move(page, `${CLASS_NEW}?template=g3`)
      await expect(field(page, '수업 종류')).toBeDisabled()
      await load(page, '하나 레슨')
      await expect(field(page, '수업 종류')).toBeEnabled()
      await expectValues(page, { type: '개인 레슨' })
    })
  }

  test('권한 거절로 돌아오면 불러온 표시와 적던 값이 남고, 목록에 없는 종류는 다시 고르게 한다', async ({ page, server }) => {
    const fake = serve(server, TEMPLATES, TYPES.slice(0, 2))
    fake.answers.open = denied
    await openAsHead(page, server, { path: `${CLASS_NEW}?template=g3` })
    await fill(page, { title: 'ㄱ', startDate: '2027-01-19', startTime: '19:00', endTime: '20:30' })
    await openIt(page)
    await expect(toast(page, '수업을 개설하지 않았어요. 수업 종류를 확인해 주세요.')).toBeVisible()
    await expect(page).toHaveURL(`${CLASS_NEW}?template=g3`)
    await expect(main(page)).toContainText(from('저녁 요가 60분'))
    await expectValues(page, { ...YOGA, type: '골라 주세요', title: 'ㄱ', startDate: '2027-01-19', startTime: '19:00', endTime: '20:30' })
    await expect(form(page)).toContainText(FIXED)
    fake.answers.open = fake.usual.open
    await fill(page, { type: '그룹 필라테스' })
    await handStops(page)
    await openIt(page)
    await expect(page).toHaveURL(/made-class-1/)
    expect(bodies(fake).at(-1)).toMatchObject({ classTypeId: 't2', title: 'ㄱ' })
  })

  test('종류를 만들러 갔다 와도 불러온 표시와 적던 값이 남는다', async ({ page, server }) => {
    const fake = serve(server, TEMPLATES, [])
    await openAsHead(page, server, { path: `${CLASS_NEW}?template=none` })
    await expect(main(page)).toContainText('고른 템플릿이 이미 지워졌어요')
    await fill(page, { title: 'ㄱ' })
    await form(page).getByRole('link', { name: '수업 종류 만들기' }).click()
    await expect(page).toHaveURL(/class-types\?from=class-new&template=none/)
    await makeType(page, '새 종류')
    await expect(page).toHaveURL(/classes\/new\?.*template=none/)
    await expectValues(page, { title: 'ㄱ', type: '새 종류' })
    expect(fake.templates.reads()).toBe(1)
  })
})

test.describe('역할과 정지', () => {
  test('정지 센터의 직원은 목록에서도 개설 화면에서도 막히고 이유가 읽힌다', async ({ page, server }) => {
    serve(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?template=g3`, suspended: true })
    await expectValues(page, YOGA)
    for (const blocked of [opener(page), openButton(page)]) {
      await expect(blocked).toHaveAttribute('aria-disabled', 'true')
      await expect(blocked).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
    }
    await opener(page).click({ force: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await look(page, WIDTHS)
  })

  test('앱 관리자는 정지 센터에서도 불러와 개설한다', async ({ page, server }) => {
    const fake = serve(server)
    await openAsAppAdminInCenter(page, server, { path: CLASS_NEW, suspended: true })
    await load(page, '저녁 요가 60분')
    await fill(page, { startDate: '2027-01-19', startTime: '19:00' })
    await openIt(page)
    await expect(page).toHaveURL(/made-class-1/)
    expect(Object.keys(bodies(fake)[0]!)).not.toContain('reason')
  })

  test('창을 연 사이 수업 관리 권한을 잃었으면 창도 화면도 닫힌다', async ({ page, server }) => {
    const fake = serve(server)
    await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: CLASS_NEW })
    await fill(page, { title: 'ㄱ' })
    fake.templates.answers.list = denied
    server.use({ ...COACH, centers: [center('coach', ['schedule_read'])] })
    await opener(page).click()
    await expect(page).toHaveURL(/\/centers\/c1\/classes(\?|$)/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(form(page)).toHaveCount(0)
  })

  test('센터를 바꾸면 불러온 것도 남지 않는다', async ({ page, server }) => {
    serve(server)
    await openAsAppAdminInCenter(page, server, { path: CLASS_NEW })
    await load(page, '저녁 요가 60분')
    await button(page, /센터 전환$/).click()
    await page.getByRole('button', { name: /가상 센터 c2/ }).click()
    await leaveTo(page, page.getByRole('heading', { name: '수업 일정', level: 1 }))
    await move(page, '/centers/c2/classes/new')
    await expectValues(page, EMPTY)
    await expect(main(page)).not.toContainText('에서 불러왔어요')
  })
})

test('불러온 뒤에도 적은 것을 모두 채워 개설할 수 있다', async ({ page, server }) => {
  const fake = serve(server)
  await openAsHead(page, server, { path: CLASS_NEW })
  await load(page, '저녁 요가 60분')
  await ask(page)
  await run(page).click()
  await expect(page).toHaveURL(/made-class-1/)
  expect(bodies(fake)[0]).toMatchObject({ title: '리커버리 요가', instructorName: '최보기', capacity: 8, endsAt: '2027-01-19T20:00:00+09:00' })
})
