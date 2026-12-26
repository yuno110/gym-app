import type { Page } from '@playwright/test'
import type { AdminCentersSuccess, ClassTypesSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, COACH, disconnect, reject, succeed } from './fake/auth'
import { openSwitch, staffCenter } from './fake/centers'
import { held } from './fake/classes'
import { UNKNOWN } from './fake/commands'
import { leaveTo, logOut, menus, move } from './fake/frame'
import { button } from './fake/login'
import { drawn, handStops, pressSettles } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import {
  confirm, deleteButton, editPath, expectValues, field, fill, FILLED, FILLED_BODY, form, LIST, NEW, rows, runDelete, serveTemplates, submit, TEMPLATES,
} from './fake/templates'
import { ALL_WIDTHS, expect, expectOnPlate, expectReasonInView, expectReasonStays, expectTabUncovered, look, SIZES, test } from './fake/test'

// AW-28 수업 템플릿 목록, AW-29 등록·수정·삭제(5-4). 이름 앞의 영어는 시안(flow-9-templates.html)의 상태다.
test.use({ workScreens: true })

const WIDTHS = [...ALL_WIDTHS, 599, 600, 1280]
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const changed = reject(409, 'STATE_CHANGED')
const denied = reject(403, 'ACCESS_DENIED')
const suspendedNow = succeed<AdminCentersSuccess>([{ ...center('head'), centerStatus: 'suspended' }])

const NOTHING = '바꾼 내용이 없어요.'
const SAME = '같은 이름의 템플릿이 있어요. 그대로 저장할 수도 있어요.'
const KEPT = '템플릿을 고치거나 지워도 이미 개설한 수업은 바뀌지 않아요.'
const GONE = '이미 지워진 템플릿이에요그사이 지워졌어요. 목록에서 다시 확인해 주세요.'
const LOST_NEW = '등록됐는지 확인하지 못했어요. 다시 등록하지 마세요.'
const LOST_SAVE = '저장됐는지 확인하지 못했어요. 다시 저장하지 마세요.'
const LOST_DELETE = '삭제됐는지 확인하지 못했어요. 다시 삭제하지 마세요. 템플릿 목록에서 사라졌는지 확인해 주세요.'
const ASK_OPERATOR = '계속 확인되지 않으면 운영자에게 문의해 주세요.'

const title = (page: Page, name: '수업 템플릿' | '템플릿 등록' | '템플릿 수정') => page.getByRole('heading', { name, level: 1 })
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
const main = (page: Page) => page.getByRole('main')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text })
const leaving = (page: Page) => page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
const newLink = (page: Page) => main(page).getByRole('link', { name: '템플릿 등록' })
const editLink = (page: Page, name: string) => main(page).getByRole('link', { name: `${name} 수정`, exact: true })
const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 900 })

async function askDelete(page: Page) {
  await deleteButton(page).click()
  await drawn(confirm(page))
}

test.describe('AW-28 목록', () => {
  test('list: 메뉴에서 열면 서버가 준 차례로 나온다. PC와 태블릿은 표, 휴대폰은 카드다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server)
    await menus(page).subNav.getByRole('link', { name: '수업 템플릿' }).click()
    await expect(page).toHaveURL(LIST)
    await expect(title(page, '수업 템플릿')).toBeFocused()
    await expect(rows(page)).toHaveCount(5)
    const read = async () => (await rows(page).allInnerTexts()).map((text) => text.replace(/\s*\n\s*|\t/g, ' ').trim())
    expect(await read()).toEqual([
      '강사 연습 미노출 강사 연습 수업 요가 최보기 강사 50분 10명 대기 0명 이 템플릿으로 개설 수정',
      '모닝 리포머 50분 모닝 리포머 그룹 필라테스 이예시 강사 50분 8명 대기 예약 규칙대로 이 템플릿으로 개설 수정',
      '저녁 리포머 밸런스 저녁 리포머 밸런스 그룹 필라테스 이예시 강사 50분 8명 대기 3명 이 템플릿으로 개설 수정',
      '저녁 요가 60분 리커버리 요가 요가 강사 미입력 1시간 10명 대기 3명 이 템플릿으로 개설 수정',
      '체형 교정 소도구 집중 클래스 80분 체형 교정을 위한 소도구 필라테스 집중 클래스 그룹 필라테스 박샘플 강사 1시간 20분 8명 대기 예약 규칙대로 이 템플릿으로 개설 수정',
    ])
    await expect(page.getByRole('columnheader')).toHaveText(['템플릿', '종류·강사', '소요 시간', '정원', '할 일'])
    await expect(main(page).getByRole('link', { name: '강사 연습, 이 템플릿으로 개설' })).toHaveAttribute('href', '/centers/c1/classes/new?template=g4')
    await look(page, WIDTHS)

    await resize(page, 360)
    await expect(page.getByRole('columnheader')).toHaveCount(0)
    await expect(row(page, '강사 연습')).toContainText('정원 10명')
    // 이름과 소요 시간이 같은 줄이고 수정은 그 아래다.
    const y = async (text: string) => (await row(page, '저녁 요가 60분').getByText(text, { exact: true }).boundingBox())!.y
    expect(Math.abs((await y('저녁 요가 60분')) - (await y('1시간')))).toBeLessThan(4)
    expect(await y('수정')).toBeGreaterThan(await y('강사 미입력'))
    // 개설이 수정의 왼쪽에서 남은 폭을 채운다.
    const [open, edit] = await Promise.all(
      ['이 템플릿으로 개설', '수정'].map(async (text) => (await row(page, '저녁 요가 60분').getByText(text, { exact: true }).boundingBox())!),
    )
    expect(Math.abs(open!.y - edit!.y)).toBeLessThan(2)
    expect(open!.width).toBeGreaterThan(200)
    expect(open!.x + open!.width).toBeLessThan(edit!.x)

    fake.list.reverse()
    await button(page, '수업 템플릿 다시 읽기').click()
    await expect(rows(page).first()).toContainText('체형 교정')
  })

  test('list-empty: 등록한 것이 없으면 쓰임을 알리고 등록으로 보낸다', async ({ page, server }) => {
    serveTemplates(server, [])
    await openAsHead(page, server, { path: LIST })
    await expect(main(page)).toContainText('등록한 템플릿이 없어요자주 여는 수업을 등록해 두면 개설할 때 불러올 수 있어요.템플릿 등록')
    await look(page, WIDTHS)
    await newLink(page).last().click()
    await expect(page).toHaveURL(NEW)
  })

  test('list-loading, list-error: 읽는 중과 실패를 알리고, 다시 읽다 실패하면 앞의 목록이 남는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    const slow = held(unavailable)
    fake.answers.list = slow.answer
    await openAsHead(page, server, { path: LIST })
    await expect(main(page)).toContainText('수업 템플릿을 불러오고 있어요')
    await look(page, WIDTHS)
    slow.release()
    await expect(main(page)).toContainText('수업 템플릿을 불러오지 못했어요')
    await look(page, WIDTHS)
    fake.answers.list = fake.usual.list
    await button(page, '다시 시도').click()
    await expect(rows(page)).toHaveCount(5)
    await expect(title(page, '수업 템플릿')).toBeFocused()

    const again = held(unavailable)
    fake.answers.list = again.answer
    await button(page, '수업 템플릿 다시 읽기').click()
    await expect(page.locator('[inert]').getByText('강사 연습 수업')).toBeVisible()
    again.release()
    await expect(button(page, '다시 시도')).toBeVisible()
    await expect(rows(page)).toHaveCount(5)
    await expect(editLink(page, '강사 연습')).toBeVisible()
    await look(page)
  })

  test('list-suspended: 정지 센터의 직원은 보기만 한다. 등록, 수정, 개설로 갈 수 없다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: LIST, suspended: true })
    await expect(rows(page)).toHaveCount(5)
    await expect(main(page).getByRole('link')).toHaveCount(0)
    for (const name of ['템플릿 등록', '강사 연습 수정', '강사 연습, 이 템플릿으로 개설']) {
      await expect(button(page, name)).toHaveAttribute('aria-disabled', 'true')
      await expect(button(page, name)).toHaveAccessibleDescription(/정지/)
    }
    await look(page, WIDTHS)
    fake.list.length = 0
    await button(page, '수업 템플릿 다시 읽기').click()
    await expect(main(page)).toContainText('등록한 템플릿이 없어요')
    await expect(button(page, '템플릿 등록')).toHaveCount(1)
  })

  test('list-denied: 수업 관리가 없으면 메뉴도 없고 주소로도 읽지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsCoach(page, server, ['schedule_read'], { path: LIST })
    await expect(main(page)).not.toContainText('수업 템플릿')
    await expect(page.getByRole('link', { name: '수업 템플릿' })).toHaveCount(0)
    expect(fake.reads()).toBe(0)
  })
})

test.describe('AW-29 등록', () => {
  test('new, new-filled: 비어 있는 채로 열리고, 등록하면 아홉 값이 한 번 가고 목록으로 돌아온다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: LIST })
    await newLink(page).click()
    await expect(title(page, '템플릿 등록')).toBeFocused()
    await expectValues(page, { name: '', type: '골라 주세요', title: '', description: '', instructor: '', hours: '', minutes: '', capacity: '', wait: '' })
    await expect(form(page).getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(form(page)).toContainText(KEPT)
    await expect(field(page, 'instructor')).toHaveAccessibleDescription(/비워도 돼요. 수업을 개설할 때 채울 수 있어요./)
    await expect(deleteButton(page)).toHaveCount(0)
    await look(page, WIDTHS)

    await fill(page, FILLED)
    await look(page, WIDTHS)
    await resize(page, 1440)
    const reads = fake.reads()
    // 화면을 다시 그리기 전에 세 번 누른 것까지 본다.
    await submit(page).evaluate((element: HTMLElement) => {
      for (let press = 0; press < 3; press++) element.click()
    })
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
    await expect(page).toHaveURL(LIST)
    await expect(row(page, '주말 매트 60분')).toContainText('1시간')
    expect(fake.bodies()).toEqual([FILLED_BODY])
    expect(fake.requestIds()[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(fake.reads()).toBeGreaterThan(reads)
    // 뒤로 가도 등록한 입력으로 돌아오지 않는다.
    await page.goBack()
    await expect(page).toHaveURL(LIST)
  })

  test('비운 선택 칸은 null과 빈 글로, 이름과 제목의 공백은 적은 그대로 간다. 앱 관리자도 사유를 보내지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsAppAdminInCenter(page, server, { path: NEW, suspended: true })
    await fill(page, { ...FILLED, name: ' 새벽 요가 ', description: '', instructor: '   ', hours: '', minutes: '45', visibility: '미노출' })
    await submit(page).click()
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
    expect(fake.bodies()).toEqual([
      { ...FILLED_BODY, name: ' 새벽 요가 ', description: '', instructorName: null, durationMinutes: 45, isVisible: false },
    ])
  })

  test('new-invalid: 고칠 곳을 묶어 보이고 보내지 않는다. 소요 시간은 1분부터 24시간까지다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: NEW })
    await submit(page).click()
    const summary = alert(page, '고칠 곳이 있어요')
    await expect(summary.getByRole('button')).toHaveText([
      '템플릿 이름을 입력해 주세요.', '수업 종류를 골라 주세요.', '제목을 입력해 주세요.', '소요 시간을 입력해 주세요.', '정원을 입력해 주세요.',
      '노출과 미노출 중에 골라 주세요.',
    ])
    await look(page, WIDTHS)
    await resize(page, 1440)
    await fill(page, { ...FILLED, hours: '0' })
    const RANGE = '소요 시간은 1분부터 24시간까지 정할 수 있어요.'
    await expect(summary.getByRole('button')).toHaveText([RANGE])
    await expect(field(page, 'hours')).toHaveAccessibleDescription(RANGE)
    await fill(page, { hours: '24' })
    await expect(summary).toHaveCount(0)
    // 분만 고쳐도 시간 칸의 말이 바로 따라온다.
    await fill(page, { minutes: '1' })
    await expect(summary.getByRole('button')).toHaveText([RANGE])
    await submit(page).click()
    expect(fake.sent).toEqual([])
    await fill(page, { minutes: '0' })
    await submit(page).click()
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
    expect(fake.bodies()[0]).toMatchObject({ durationMinutes: 1440 })
  })

  test('new-same: 같은 이름은 알리기만 하고 등록된다. 목록을 읽지 못하면 알리지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: NEW })
    await fill(page, { ...FILLED, name: '저녁 요가 60분' })
    await expect(field(page, 'name')).toHaveAccessibleDescription(new RegExp(SAME))
    await look(page, WIDTHS)
    await resize(page, 1440)
    await submit(page).click()
    await expect(row(page, '저녁 요가 60분')).toHaveCount(2)

    fake.answers.list = unavailable
    await page.goto(NEW)
    await fill(page, { ...FILLED, name: '강사 연습' })
    await expect(page.getByText(SAME)).toHaveCount(0)
    await submit(page).click()
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
  })

  test('new-types: 종류가 없거나 읽지 못하면 등록을 막고 까닭과 길을 보인다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    const slow = held(succeed<ClassTypesSuccess>([]))
    fake.types.answers.list = slow.answer
    await openAsHead(page, server, { path: NEW })
    await expect(submit(page)).toHaveAccessibleDescription('수업 종류를 읽고 있어요.')
    slow.release()
    await expect(form(page)).toContainText('수업 종류를 먼저 만들어 주세요종류가 하나 이상 있어야 고를 수 있어요.수업 종류 만들기')
    await expectReasonInView(page, '수업 종류를 골라야 등록할 수 있어요.')
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
    await look(page, WIDTHS)
    // 적던 것이 있으면 종류를 만들러 갈 때도 묻는다.
    await fill(page, { name: 'ㄱ' })
    await form(page).getByRole('link', { name: '수업 종류 만들기' }).click()
    await leaveTo(page, page.getByRole('heading', { name: '수업 종류', level: 1 }), '입력한 내용이 사라져요')
    await expect(page).toHaveURL('/centers/c1/class-types')

    fake.types.answers.list = unavailable
    await page.goto(NEW)
    await expect(form(page)).toContainText('수업 종류를 불러오지 못했어요')
    await expectReasonInView(page, '수업 종류를 골라야 등록할 수 있어요.')
    await look(page)
    fake.types.answers.list = fake.types.usual.list
    await form(page).getByRole('button', { name: '다시 시도' }).click()
    await expect(field(page, 'type')).toBeEnabled()
  })

  test('new-error: 일시 장애면 알리고, 다시 누르면 같은 요청이다. 값이 거절되면 입력을 남긴다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.create = unavailable
    await openAsHead(page, server, { path: NEW })
    await fill(page, FILLED)
    await submit(page).click()
    await expect(alert(page, '잠시 문제가 생겼어요등록하지 않았어요. 잠시 뒤 다시 시도해 주세요.')).toBeVisible()
    await expect(submit(page)).toHaveAccessibleDescription('잠시 문제가 생겼어요. 등록하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    await look(page, WIDTHS)
    await resize(page, 1440)
    fake.answers.create = reject(400, 'INVALID_INPUT')
    await submit(page).click()
    await expect(alert(page, '등록하지 못했어요소요 시간, 정원, 글자 수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.')).toBeVisible()
    await expectValues(page, FILLED)
    const [first, second] = fake.requestIds()
    expect(second).toBe(first)
    // 화면이 모르는 코드로 거절돼도 하지 않았다고 알린다.
    fake.answers.create = reject(409, 'HOLD_CONFLICT')
    await pressSettles(page)
    await submit(page).click()
    await expect(alert(page, '잠시 문제가 생겼어요등록하지 않았어요. 잠시 뒤 다시 시도해 주세요.')).toBeVisible()
    fake.answers.create = fake.usual.create
    await pressSettles(page)
    await submit(page).click()
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
  })

  test('거절된 뒤 틀린 칸이 있는 채 등록을 누르면 앞의 안내를 거두고 고칠 곳만 보인다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.create = reject(400, 'INVALID_INPUT')
    await openAsHead(page, server, { path: NEW })
    await fill(page, FILLED)
    await submit(page).click()
    await expect(alert(page, '등록하지 못했어요')).toBeVisible()
    const name = page.getByLabel(/^템플릿 이름/)
    await name.fill('')
    await submit(page).click()
    await expect(alert(page, '고칠 곳이 있어요')).toBeFocused()
    await expect(main(page).getByRole('alert')).toHaveCount(1)
    await expect(submit(page)).not.toHaveAccessibleDescription(/등록하지/)
    await name.fill(FILLED.name!)
    await expect(main(page).getByRole('alert')).toHaveCount(0)
    fake.answers.create = fake.usual.create
    await pressSettles(page)
    await submit(page).click()
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
  })

  test('new-unknown: 결과를 모르면 이름이 같은 등록만 막고, 다른 이름은 등록한다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.create = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: NEW })
    await fill(page, FILLED)
    await submit(page).click()
    const notice = alert(page, `${LOST_NEW}`.replace('. ', ''))
    await expect(notice).toContainText(`템플릿 목록에 같은 이름의 템플릿이 늘었는지 확인해 주세요. ${ASK_OPERATOR}`)
    expect(server.bodies('commandResult').at(-1)).toMatchObject({ operation: 'create_class_template', input: FILLED_BODY })
    await expectReasonInView(page, LOST_NEW)
    await look(page, WIDTHS)
    await resize(page, 1440)
    // 앞뒤 공백만 다른 이름도 같은 것이다.
    await fill(page, { name: ' 주말 매트 60분 ' })
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
    await notice.getByRole('link', { name: '목록에서 확인' }).click()
    await leaveTo(page, title(page, '수업 템플릿'), '입력한 내용이 사라져요')
    await newLink(page).click()
    await fill(page, FILLED)
    await expectReasonInView(page, LOST_NEW)

    fake.answers.create = fake.usual.create
    await fill(page, { name: '주말 매트 70분' })
    await submit(page).click()
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
    expect(fake.sent).toHaveLength(2)
  })

  test('등록되는 사이 정지됐으면 입력을 남기고 막는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.create = changed
    await openAsHead(page, server, { path: NEW })
    await fill(page, FILLED)
    server.next('centers', suspendedNow)
    await submit(page).click()
    await expect(alert(page, '그사이 센터가 정지됐어요')).toContainText('등록하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요.')
    await expectValues(page, FILLED)
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  })
})

test.describe('AW-29 수정', () => {
  test('edit: 새로 읽은 값으로 채우고, 바꾼 것이 있어야 저장하며, 바꾸지 않은 값까지 아홉 값이 간다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: LIST })
    await expect(rows(page)).toHaveCount(5)
    // 목록을 읽은 뒤 다른 사람이 고쳤다.
    fake.put('g5', { ...TEMPLATES[4]!, capacity: 9 })
    await editLink(page, '체형 교정 소도구 집중 클래스 80분').click()
    await expect(page).toHaveURL(editPath('g5'))
    await expect(title(page, '템플릿 수정')).toBeFocused()
    await expectValues(page, {
      name: '체형 교정 소도구 집중 클래스 80분', type: '그룹 필라테스', title: '체형 교정을 위한 소도구 필라테스 집중 클래스',
      description: TEMPLATES[4]!.description, instructor: '박샘플', hours: '1', minutes: '20', capacity: '9', wait: '', visibility: '노출',
    })
    await expectReasonInView(page, NOTHING)
    await expect(form(page)).toContainText('삭제하면 되돌릴 수 없어요.')
    await look(page, WIDTHS)
    await resize(page, 1440)

    // 바꿨다가 되돌리면 다시 막힌다. 뜻이 같은 값도 바꾼 것이 아니다.
    await fill(page, { title: 'ㄱ' })
    await expect(submit(page)).not.toHaveAttribute('aria-disabled')
    await fill(page, { title: '체형 교정을 위한 소도구 필라테스 집중 클래스', hours: '0', minutes: '80' })
    await expectReasonInView(page, NOTHING)
    await field(page, 'title').press('Enter')
    expect(fake.sent).toEqual([])

    await fill(page, { instructor: ' ' })
    await submit(page).click()
    await expect(toast(page, '템플릿을 저장했어요')).toBeVisible()
    await expect(page).toHaveURL(LIST)
    await expect(row(page, '체형 교정')).toContainText('강사 미입력')
    const { classTemplateId: _, classTypeName: __, ...values } = TEMPLATES[4]!
    expect(fake.bodies()).toEqual([{ ...values, capacity: 9, instructorName: null }])
    await page.goBack()
    await expect(page).toHaveURL(LIST)
  })

  test('edit-types: 종류를 읽지 못하거나 지금 종류가 목록에 없으면 이름만 보이고, 저장하면 그 종류가 그대로 간다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.types.answers.list = unavailable
    await openAsHead(page, server, { path: editPath('g3') })
    await expect(field(page, 'type')).toBeDisabled()
    await expectValues(page, { type: '요가' })
    await expect(field(page, 'type')).toHaveAccessibleDescription('수업 종류 목록을 불러오지 못해 지금은 바꿀 수 없어요.')
    await look(page, WIDTHS)
    await resize(page, 1440)
    await fill(page, { capacity: '12' })
    await submit(page).click()
    await expect(toast(page, '템플릿을 저장했어요')).toBeVisible()
    const { classTemplateId: _, classTypeName: __, ...values } = TEMPLATES[3]!
    expect(fake.bodies()).toEqual([{ ...values, capacity: 12 }])

    fake.types.answers.list = fake.types.usual.list
    fake.types.list.splice(2, 1)
    await page.goto(editPath('g3'))
    await expect(field(page, 'type')).toBeDisabled()
    await expectValues(page, { type: '요가' })
    await expect(field(page, 'type')).toHaveAccessibleDescription('지금 종류가 수업 종류 목록에 없어 바꿀 수 없어요.')
  })

  test('edit-load-error, edit-gone: 읽지 못하면 열지 않고, 이미 지워졌으면 목록으로 보낸다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    const slow = held(unavailable)
    fake.answers.list = slow.answer
    await openAsHead(page, server, { path: editPath('g3') })
    await expect(main(page)).toContainText('템플릿을 불러오고 있어요')
    slow.release()
    await expect(main(page)).toContainText('템플릿을 읽을 수 없어 수정할 수 없어요')
    await expect(form(page)).toHaveCount(0)
    await expectOnPlate(page, '템플릿을 읽을 수 없어 수정할 수 없어요')
    await look(page, WIDTHS)
    fake.answers.list = fake.usual.list
    await button(page, '다시 시도').click()
    await expectValues(page, { name: '저녁 요가 60분' })

    fake.drop('g3')
    await move(page, LIST)
    await expect(rows(page)).toHaveCount(4)
    await move(page, editPath('g3'))
    await expect(main(page)).toContainText('이 템플릿을 찾을 수 없어요지워졌거나 주소가 잘못됐어요.')
    await expectOnPlate(page, '이 템플릿을 찾을 수 없어요')
    await look(page, WIDTHS)
    await main(page).getByRole('link', { name: '템플릿 목록으로' }).last().click()
    await expect(page).toHaveURL(LIST)
  })

  test('edit-changed: 저장하는 사이 지워졌으면 알리고 목록으로 보낸다. 나갈 때 묻지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    fake.drop('g3')
    await submit(page).click()
    await expect(alert(page, GONE)).toBeVisible()
    await expectReasonInView(page, '이미 지워진 템플릿이에요. 그사이 지워졌어요. 목록에서 다시 확인해 주세요.')
    await expect(deleteButton(page)).toHaveAttribute('aria-disabled', 'true')
    await look(page, WIDTHS)
    await alert(page, GONE).getByRole('button', { name: '목록으로' }).click()
    await expect(page).toHaveURL(LIST)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(rows(page)).toHaveCount(4)

    // 안내의 버튼이 아니라 취소로 나가도 묻지 않는다.
    await editLink(page, '강사 연습').click()
    await fill(page, { title: 'ㄱ' })
    fake.drop('g4')
    await submit(page).click()
    await expect(alert(page, GONE)).toBeVisible()
    await form(page).getByRole('link', { name: '취소' }).click()
    await expect(page).toHaveURL(LIST)
    await expect(rows(page)).toHaveCount(3)
  })

  test('다른 사람이 그사이 고쳤으면 알리지 않고 나중 저장이 통째로 남는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    fake.put('g3', { ...TEMPLATES[3]!, capacity: 99, instructorName: '최보기' })
    await submit(page).click()
    await expect(toast(page, '템플릿을 저장했어요')).toBeVisible()
    const { classTemplateId: _, classTypeName: __, ...values } = TEMPLATES[3]!
    expect(fake.bodies()).toEqual([{ ...values, title: 'ㄱ' }])
  })

  test('409의 까닭을 다 알기 전에는 저장과 삭제를 막고, 정지됐으면 정지를 먼저 알린다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    fake.answers.update = changed
    server.next('centers', unavailable)
    await submit(page).click()
    await expect(alert(page, '센터 상태를 확인하지 못했어요')).toBeVisible()
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(deleteButton(page)).toHaveAttribute('aria-disabled', 'true')
    await look(page)
    await button(page, '다시 확인').click()
    // 정지도 아니고 지워지지도 않았으면 다시 누르게 한다.
    await expect(alert(page, '잠시 문제가 생겼어요저장하지 않았어요. 잠시 뒤 다시 시도해 주세요.')).toBeVisible()
    await expect(submit(page)).not.toHaveAttribute('aria-disabled')

    await pressSettles(page)
    fake.drop('g3')
    server.next('centers', suspendedNow)
    await submit(page).click()
    await expect(alert(page, '그사이 센터가 정지됐어요')).toContainText('저장하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요.')
    await expectValues(page, { title: 'ㄱ' })
    await expect(page.getByText('이미 지워진 템플릿이에요')).toHaveCount(0)
  })

  test('edit-unknown: 결과를 모르면 그 템플릿의 저장만 막고 목록으로 보낸다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.update = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    await submit(page).click()
    const notice = alert(page, '저장됐는지 확인하지 못했어요')
    await expect(notice).toContainText(`다시 저장하지 마세요. 템플릿 목록에서 바꾼 값이 보이는지 확인해 주세요. ${ASK_OPERATOR}`)
    expect(server.bodies('commandResult').at(-1)).toMatchObject({
      operation: 'update_class_template', input: { classTemplateId: 'g3', title: 'ㄱ', instructorName: null, waitCapacity: 3 },
    })
    await expectReasonInView(page, LOST_SAVE)
    await look(page, WIDTHS)
    await resize(page, 1440)
    // 값을 바꿔도 같은 템플릿이면 막힌다.
    await fill(page, { title: 'ㄴ' })
    await expectReasonInView(page, LOST_SAVE)
    await notice.getByRole('link', { name: '목록에서 확인' }).click()
    await leaveTo(page, title(page, '수업 템플릿'), '입력한 내용이 사라져요')
    await editLink(page, '저녁 요가 60분').click()
    await fill(page, { title: 'ㄱ' })
    await expectReasonInView(page, LOST_SAVE)

    fake.answers.update = fake.usual.update
    await field(page, 'title').fill('리커버리 요가')
    await move(page, editPath('g4'))
    await expectValues(page, { name: '강사 연습' })
    await fill(page, { title: 'ㄱ' })
    await submit(page).click()
    await expect(toast(page, '템플릿을 저장했어요')).toBeVisible()
  })

  test('없어진 종류로 거절되면 적던 것과 함께 돌아와 종류를 다시 고르게 한다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ', type: '그룹 필라테스' })
    fake.types.list.splice(1, 1)
    await submit(page).click()
    await expect(toast(page, '템플릿을 저장하지 않았어요. 수업 종류를 확인해 주세요.')).toBeVisible()
    await expect(page).toHaveURL(editPath('g3'))
    await expectValues(page, { title: 'ㄱ', type: '골라 주세요' })
    await handStops(page)
    await submit(page).click()
    await expect(alert(page, '고칠 곳이 있어요')).toContainText('수업 종류를 골라 주세요.')
    await fill(page, { type: '요가' })
    await pressSettles(page)
    await submit(page).click()
    await expect(toast(page, '템플릿을 저장했어요')).toBeVisible()
    expect(fake.bodies().at(-1)).toMatchObject({ title: 'ㄱ', classTypeId: 't3' })
  })

  test('거절돼 돌아온 화면을 떠나면 적던 것은 남지 않는다. 목록을 읽지 못해 채우지 못했어도 같다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    const toast403 = toast(page, '템플릿을 저장하지 않았어요. 내용을 확인하고 다시 저장해 주세요.')
    await openAsHead(page, server, { path: LIST })
    for (const readsAgain of [true, false]) {
      await editLink(page, '저녁 요가 60분').click()
      await expectValues(page, { title: '리커버리 요가' })
      await fill(page, { title: 'ㄱ' })
      fake.answers.update = denied
      if (!readsAgain) fake.answers.list = unavailable
      await pressSettles(page)
      const before = fake.sent.length
      await submit(page).click()
      await expect.poll(() => fake.sent.length).toBe(before + 1)
      await expect(toast403).toBeVisible()
      if (readsAgain) await expectValues(page, { title: 'ㄱ' })
      else await expect(main(page)).toContainText('템플릿을 읽을 수 없어 수정할 수 없어요')
      fake.answers.list = fake.usual.list
      void move(page, LIST)
      if (readsAgain) await leaveTo(page, title(page, '수업 템플릿'), '입력한 내용이 사라져요')
      await expect(page).toHaveURL(LIST)
      await button(page, '수업 템플릿 다시 읽기').click()
      await expect(rows(page)).toHaveCount(5)
    }
    await editLink(page, '저녁 요가 60분').click()
    await expectValues(page, { title: '리커버리 요가' })

    // 떠나지 않고 다시 읽으면 적던 것을 채운다.
    await fill(page, { title: 'ㄱ' })
    fake.answers.list = unavailable
    await pressSettles(page)
    await submit(page).click()
    await expect(main(page)).toContainText('템플릿을 읽을 수 없어 수정할 수 없어요')
    fake.answers.list = fake.usual.list
    await button(page, '다시 시도').click()
    await expectValues(page, { title: 'ㄱ' })
  })

  test('등록도 거절되면 적던 것과 함께 돌아온다. 이어 눌러도 다시 보내지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.create = denied
    await openAsHead(page, server, { path: NEW })
    await page.setViewportSize({ width: 1440, height: 1400 })
    await fill(page, FILLED)
    const { x, y, width, height } = (await submit(page).boundingBox())!
    const back = toast(page, '템플릿을 등록하지 않았어요. 수업 종류를 확인해 주세요.')
    for (let after = 0; after < 12; after += (await back.isVisible()) ? 1 : 0) {
      await page.mouse.click(x + width / 2, y + height / 2)
      await page.waitForTimeout(100)
    }
    await expectValues(page, FILLED)
    expect(fake.sent).toHaveLength(1)
  })

  test('수업 관리 권한을 잃었으면 적던 것을 버리고 첫 화면으로 간다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    fake.answers.update = denied
    server.use({ ...COACH, centers: [center('coach', ['schedule_read'])] })
    await submit(page).click()
    await expect(form(page)).toHaveCount(0)
    await expect(page).toHaveURL(/\/centers\/c1\/classes/)
  })

  test('정지 센터의 직원은 주소로 열어도 저장과 삭제가 막혀 있다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g3'), suspended: true })
    await fill(page, { title: 'ㄱ' })
    for (const blocked of [submit(page), deleteButton(page)]) {
      await expect(blocked).toHaveAttribute('aria-disabled', 'true')
      await expect(blocked).toHaveAccessibleDescription(/정지/)
      await blocked.click({ force: true })
    }
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(fake.sent).toEqual([])
    await look(page, WIDTHS)
  })
})

test.describe('AW-29 삭제', () => {
  test('delete: 무엇이 지워지고 남는지 확인하고, 한 번만 보내고 목록으로 간다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: LIST })
    await editLink(page, '강사 연습').click()
    // 고치다가 지워도 묻지 않는다.
    await fill(page, { title: 'ㄱ' })
    await askDelete(page)
    await expect(confirm(page)).toContainText('템플릿강사 연습수업 제목강사 연습 수업')
    await expect(confirm(page)).toContainText(
      '삭제하면목록에서 사라지고 되돌릴 수 없어요. 다시 쓰려면 새로 등록해야 해요.이 템플릿으로 이미 개설한 수업은 그대로 있어요.회원에게는 아무 알림도 가지 않아요.',
    )
    await expect(confirm(page).getByRole('textbox')).toHaveCount(0)
    await look(page, WIDTHS)
    await resize(page, 1440)
    await page.keyboard.press('Escape')
    await expect(confirm(page)).toHaveCount(0)
    await expect(deleteButton(page)).toBeFocused()
    await expectValues(page, { title: 'ㄱ' })

    await askDelete(page)
    const slow = held(fake.usual.delete)
    fake.answers.delete = slow.answer
    await runDelete(page).evaluate((element: HTMLElement) => {
      for (let press = 0; press < 3; press++) element.click()
    })
    await expect(runDelete(page)).toHaveText('삭제하는 중')
    await runDelete(page).click({ force: true })
    await page.keyboard.press('Escape')
    await expect(confirm(page)).toBeVisible()
    slow.release()
    await expect(toast(page, '템플릿을 삭제했어요')).toBeVisible()
    await expect(page).toHaveURL(LIST)
    await expect(rows(page)).toHaveCount(4)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(fake.sent.map(({ operation, id }) => [operation, id])).toEqual([['delete', 'g4']])
    expect(fake.bodies()).toEqual([{}])
    await page.goBack()
    await expect(page).toHaveURL(LIST)
  })

  test('delete-changed: 먼저 지워졌으면 창에서 알리고, 닫으면 목록으로 간다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g4') })
    await fill(page, { title: 'ㄱ' })
    await askDelete(page)
    fake.drop('g4')
    await runDelete(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(GONE)
    await look(page, WIDTHS)
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    await expect(page).toHaveURL(LIST)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(rows(page)).toHaveCount(4)
  })

  test('delete-unknown: 결과를 모르면 그 템플릿의 삭제만 막고, 다시 열어도 막혀 있다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.delete = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: editPath('g4') })
    await askDelete(page)
    await runDelete(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(
      `삭제됐는지 확인하지 못했어요다시 삭제하지 마세요. 템플릿 목록에서 사라졌는지 확인해 주세요. ${ASK_OPERATOR}`,
    )
    expect(server.bodies('commandResult').at(-1)).toMatchObject({ operation: 'delete_class_template', input: { classTemplateId: 'g4' } })
    await look(page, WIDTHS)
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    await expect(form(page)).toContainText(LOST_DELETE)
    await expect(deleteButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(deleteButton(page)).toHaveAccessibleDescription(LOST_DELETE)
    await look(page, WIDTHS)
    await move(page, LIST)
    await editLink(page, '강사 연습').click()
    await expect(deleteButton(page)).toHaveAttribute('aria-disabled', 'true')
    await move(page, editPath('g3'))
    await expectValues(page, { name: '저녁 요가 60분' })
    await expect(deleteButton(page)).not.toHaveAttribute('aria-disabled')
  })

  test('지우는 사이 정지됐는지 모르는 채 창을 닫으면 삭제 버튼 위에서 다시 확인하고, 그동안 저장도 막는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.delete = changed
    await openAsHead(page, server, { path: editPath('g4') })
    await fill(page, { title: 'ㄱ' })
    await expect(submit(page)).not.toHaveAttribute('aria-disabled')
    await askDelete(page)
    server.next('centers', unavailable)
    await runDelete(page).click()
    await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    // 닫히는 창과 화면의 안내가 잠시 함께 있다.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(alert(page, '센터 상태를 확인하지 못했어요')).toBeVisible()
    await expect(deleteButton(page)).toHaveAttribute('aria-disabled', 'true')
    const why = '센터 상태를 확인하지 못했어요. 삭제하지 않았어요. 센터 상태를 다시 확인해 주세요.'
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(submit(page)).toHaveAccessibleDescription(/^센터 상태를 확인하지 못했어요/)
    await expectReasonInView(page, why)
    await look(page, WIDTHS)
    await resize(page, 1440)
    await field(page, 'title').press('Enter')
    expect(fake.sent.map(({ operation }) => operation)).toEqual(['delete'])

    // 정지도 아니고 지워지지도 않았으면 저장도 삭제도 다시 된다.
    await button(page, '다시 확인').click()
    await expect(alert(page, '잠시 문제가 생겼어요삭제하지 않았어요. 잠시 뒤 다시 시도해 주세요.')).toBeVisible()
    await expect(submit(page)).not.toHaveAttribute('aria-disabled')
    await expect(deleteButton(page)).not.toHaveAttribute('aria-disabled')

    await handStops(page)
    await askDelete(page)
    server.next('centers', unavailable)
    await runDelete(page).click()
    await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    server.next('centers', suspendedNow)
    await button(page, '다시 확인').click()
    await expect(alert(page, '그사이 센터가 정지됐어요')).toContainText('삭제하지 않았어요.')
    await expect(alert(page, '그사이 센터가 정지됐어요')).not.toContainText('입력한 내용')
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true')
  })

  test('창을 닫고 다시 확인하니 이미 지워졌으면 저장도 막고 목록으로 보낸다. 나갈 때 묻지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g4') })
    await fill(page, { title: 'ㄱ' })
    await askDelete(page)
    fake.drop('g4')
    server.next('centers', unavailable)
    await runDelete(page).click()
    await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
    await confirm(page).getByRole('button', { name: '돌아가기' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await button(page, '다시 확인').click()
    await expect(alert(page, GONE)).toBeVisible()
    for (const stopped of [submit(page), deleteButton(page)]) await expect(stopped).toHaveAttribute('aria-disabled', 'true')
    await expectReasonInView(page, '이미 지워진 템플릿이에요. 그사이 지워졌어요. 목록에서 다시 확인해 주세요.')
    await alert(page, GONE).getByRole('button', { name: '목록으로' }).click()
    await expect(page).toHaveURL(LIST)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(rows(page)).toHaveCount(4)
  })

  test('권한 거절이면 적던 것을 두고 돌아와 삭제하지 않았다고 알린다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.delete = denied
    await openAsHead(page, server, { path: editPath('g4') })
    await fill(page, { title: 'ㄱ' })
    await askDelete(page)
    await runDelete(page).click()
    await expect(toast(page, '템플릿을 삭제하지 않았어요. 지금 내용을 확인해 주세요.')).toBeVisible()
    await expect(page).toHaveURL(editPath('g4'))
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectValues(page, { title: 'ㄱ' })
  })
})

test.describe('나가기와 처리 중', () => {
  test('적던 것이 있으면 묻고, 바꿨다 되돌렸으면 묻지 않는다. 다른 템플릿으로 옮기면 그 값으로 채운다', async ({ page, server }) => {
    serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    void move(page, editPath('g4'))
    await drawn(leaving(page))
    await leaving(page).getByRole('button', { name: '계속 입력' }).click()
    await expectValues(page, { title: 'ㄱ' })
    void move(page, editPath('g4'))
    await drawn(leaving(page))
    await leaving(page).getByRole('button', { name: '나가기' }).click()
    await expectValues(page, { name: '강사 연습', title: '강사 연습 수업', wait: '0', visibility: '미노출' })
    await fill(page, { title: 'ㄱ' })
    await fill(page, { title: '강사 연습 수업' })
    await form(page).getByRole('link', { name: '취소' }).click()
    await expect(page).toHaveURL(LIST)
  })

  test('edit-busy: 저장 중에는 묻고 나가고, 다시 열면 앞의 저장을 기다렸다가 새 값으로 채운다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    const slow = held(fake.usual.update)
    fake.answers.update = slow.answer
    await submit(page).click()
    await expect(submit(page)).toHaveText('저장하는 중')
    await expect(submit(page)).toHaveAttribute('aria-busy', 'true')
    await expect(deleteButton(page)).toHaveAttribute('aria-disabled', 'true')
    await look(page, WIDTHS)
    await resize(page, 1440)
    await form(page).getByRole('link', { name: '취소' }).click()
    await leaveTo(page, title(page, '수업 템플릿'), '처리 중인 일이 있어요')
    await editLink(page, '저녁 요가 60분').click()
    await expect(main(page)).toContainText('앞서 누른 저장을 처리하고 있어요')
    await expect(form(page)).toHaveCount(0)
    await look(page)
    slow.release()
    await expect(toast(page, '템플릿을 저장했어요')).toBeVisible()
    await expectValues(page, { title: 'ㄱ' })
    await expect(page).toHaveURL(editPath('g3'))
  })

  test('저장 중에 나갔다 다시 연 화면은 앞의 저장의 결과를 몰라도 새로 읽은 값으로 채운다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    const slow = held(disconnect)
    fake.answers.update = slow.answer
    await submit(page).click()
    await form(page).getByRole('link', { name: '취소' }).click()
    await leaveTo(page, title(page, '수업 템플릿'), '처리 중인 일이 있어요')
    await editLink(page, '저녁 요가 60분').click()
    await expect(main(page)).toContainText('앞서 누른 저장을 처리하고 있어요')
    // 저장은 됐는데 답이 끊긴다.
    fake.put('g3', { ...TEMPLATES[3]!, title: 'ㄱ' })
    slow.release()
    await expectValues(page, { title: 'ㄱ' })
    await expect(alert(page, '저장됐는지 확인하지 못했어요')).toBeVisible()
  })

  test('지우는 중에 뒤로 갔다가 다시 열면 기다렸다가 이미 지워졌다고 알린다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: LIST })
    await editLink(page, '강사 연습').click()
    await askDelete(page)
    const slow = held(fake.usual.delete)
    fake.answers.delete = slow.answer
    await runDelete(page).click()
    await expect(runDelete(page)).toHaveText('삭제하는 중')
    void move(page, LIST)
    await leaveTo(page, title(page, '수업 템플릿'), '처리 중인 일이 있어요')
    await editLink(page, '강사 연습').click()
    await expect(main(page)).toContainText('앞서 누른 삭제를 처리하고 있어요')
    slow.release()
    await expect(toast(page, '템플릿을 삭제했어요')).toBeVisible()
    await expect(main(page)).toContainText('이 템플릿을 찾을 수 없어요')
  })

  test('등록 중에 나갔다가 다시 등록을 열어도 같은 이름은 앞의 것이 끝날 때까지 막힌다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsHead(page, server, { path: NEW })
    await fill(page, FILLED)
    const slow = held(fake.usual.create)
    fake.answers.create = slow.answer
    await submit(page).click()
    await form(page).getByRole('link', { name: '취소' }).click()
    await leaveTo(page, title(page, '수업 템플릿'), '처리 중인 일이 있어요')
    await newLink(page).click()
    await fill(page, { ...FILLED, title: 'ㄱ' })
    await expect(submit(page)).toHaveAttribute('aria-busy', 'true')
    await submit(page).click({ force: true })
    slow.release()
    await expect(toast(page, '템플릿을 등록했어요')).toBeVisible()
    // 먼저 보낸 것이 끝났다고 지금 적던 화면을 닫지 않는다.
    await expect(page).toHaveURL(NEW)
    await expectValues(page, { title: 'ㄱ' })
    await expect(field(page, 'name')).toHaveAccessibleDescription(new RegExp(SAME))
    expect(fake.sent).toHaveLength(1)
  })

  test('저장 중에 센터를 바꾸면 늦은 거절로 아무것도 하지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    await openAsAppAdminInCenter(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    const slow = held(denied)
    fake.answers.update = slow.answer
    await submit(page).click()
    await expect(submit(page)).toHaveAttribute('aria-busy', 'true')
    const picker = await openSwitch(page, staffCenter('c1'))
    await picker.getByRole('button', { name: /가상 센터 c2/ }).click()
    await leaveTo(page, page.getByRole('heading', { name: '수업 일정' }), '처리 중인 일이 있어요')
    slow.release()
    await page.waitForTimeout(500)
    await expect(page).toHaveURL('/centers/c2/classes')
    await expect(page.getByText(/템플릿을 저장하지 않았어요/)).toHaveCount(0)
  })

  test('로그아웃하면 묻고, 다른 계정에 적던 것과 모르는 결과를 남기지 않는다', async ({ page, server }) => {
    const fake = serveTemplates(server)
    fake.answers.update = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: editPath('g3') })
    await fill(page, { title: 'ㄱ' })
    await submit(page).click()
    await expect(alert(page, '저장됐는지 확인하지 못했어요')).toBeVisible()
    await logOut(page)
    await leaveTo(page, button(page, '로그인'), '입력한 내용이 사라져요')
    await expect(page.getByText(/저장됐는지 확인하지 못했어요/)).toHaveCount(0)
    expect(fake.sent).toHaveLength(1)
  })
})

for (const [width, height] of SIZES) {
  test(`실행 줄은 칸을 가리지 않고 막힌 까닭이 늘 보인다: ${width}×${height}`, async ({ page, server }) => {
    serveTemplates(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: editPath('g3') })
    await expectReasonStays(page, NOTHING, submit(page))
    await expectTabUncovered(page, field(page, 'instructor'), 10)
  })
}
