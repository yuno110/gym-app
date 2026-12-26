import type { Page } from '@playwright/test'
import type { AdminCentersSuccess, AdminClassListSuccess, CommandResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { center, disconnect, HEAD, reject, succeed } from './fake/auth'
import {
  ask,
  CLASS_NEW,
  confirm,
  expectValues,
  field,
  fill,
  FILLED,
  form,
  openButton,
  pickVisibility,
  run,
  serveClassNew,
  setNow,
  TYPES,
} from './fake/class-new'
import { makeType, nameField } from './fake/class-types'
import { classList, FULL, held, HIDDEN, WEEK } from './fake/classes'
import { UNKNOWN } from './fake/commands'
import { checkBeforeAddress, leaveTo, logOut, menus, move, STILL_CHECKING } from './fake/frame'
import { button, loginId, password, PASSWORD } from './fake/login'
import { drawn } from './fake/press'
import { openAsAppAdminInCenter, openAsCoach, openAsHead } from './fake/session'
import {
  ALL_WIDTHS,
  expect,
  expectOnPlate,
  expectReasonInView,
  expectReasonStays,
  expectTabUncovered,
  look,
  SCROLLS,
  scrolledTo,
  scrollTo,
  SIZES,
  test,
  watchBarSticking,
} from './fake/test'

// AW-21 수업 개설과 일정·수업 상세의 진입 버튼(작업 3-4). 화면의 지금은 2027-01-12(화) 19:20이다.
test.use({ workScreens: true })
test.beforeEach(({ page }) => setNow(page))

const LIST = '/centers/c1/classes'
const TYPES_PATH = '/centers/c1/class-types'
const WIDTHS = [360, 768, 1440]
/** 배치가 바뀌는 폭까지. 처음 화면과 가장 많이 찬 화면에서 본다. */
const EDGE_WIDTHS = [...ALL_WIDTHS, 599, 600]
const NO_LENGTH = '종료 날짜는 시작 날짜와 같게 채워요. 자정을 넘기면 바꿔 주세요.'
const HOW = '수업 일정에서 같은 시각과 제목의 수업이 생겼는지 확인해 주세요.'
const LATE = '앞서 보낸 것이 처리됐어요'
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const title = (page: Page) => page.getByRole('heading', { name: '수업 개설', level: 1 })
const schedule = (page: Page) => page.getByRole('heading', { name: '수업 일정', level: 1 })
const typesTitle = (page: Page) => page.getByRole('heading', { name: '수업 종류', level: 1 })
const main = (page: Page) => page.getByRole('main')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const leaving = (page: Page) => page.getByRole('dialog', { name: '입력한 내용이 사라져요' })
const summary = (page: Page) => form(page).getByRole('alert').filter({ hasText: '고칠 곳이 있어요' })
const detailTitle = (page: Page) => page.getByRole('region', { name: '수업 상세' }).getByRole('heading', { level: 2 })
const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })
const newLinks = (page: Page) => main(page).getByRole('link', { name: '수업 개설' })
const goTo = (page: Page, name: string) => menus(page).subNav.getByRole('link', { name }).click()
/** 받은 본문에서 요청마다 다른 값을 뺀다. */
const withoutId = (body: object | undefined) => ({ ...body, requestId: undefined })

test.describe('입력', () => {
  test('AW-21 new: 메뉴에서 열면 빈 입력이고 아무것도 골라 두지 않는다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server)
    await goTo(page, '수업 개설')
    await expect(page).toHaveURL(CLASS_NEW)
    await expect(title(page)).toBeFocused()
    await expectValues(page, {
      type: '골라 주세요', title: '', description: '', instructor: '', startDate: '', startTime: '', endDate: '',
      endTime: '', capacity: '', wait: '',
    })
    await expect(form(page).getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(field(page, '수업 종류').locator('option')).toHaveText(['골라 주세요', '개인 레슨', '그룹 필라테스', '요가'])
    await expect(form(page)).toContainText(NO_LENGTH)
    await expect(field(page, '대기 정원')).toHaveAccessibleDescription('비우면 개설할 때의 예약 규칙을 따라요.')
    await expect(page.getByRole('region', { name: '개설하기 전에' }).getByRole('listitem')).toHaveCount(3)
    await expect(page.getByRole('button', { name: '템플릿 불러오기' })).toBeVisible()
    await look(page, EDGE_WIDTHS)
  })

  test('AW-21 new-date: 하루 보기의 날짜가 시작과 종료에 들어가고, 고치지 않았으면 묻지 않고 돌아간다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${LIST}?date=2027-01-14&view=day` })
    await newLinks(page).click()
    await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-14`)
    await expectValues(page, { startDate: '2027-01-14', startTime: '', endDate: '2027-01-14', endTime: '' })
    await look(page, WIDTHS)
    await form(page).getByRole('link', { name: '취소' }).click()
    await expect(page).toHaveURL(`${LIST}?date=2027-01-14&view=day`)
  })

  test('AW-21 new-invalid: 고칠 곳을 화면의 차례대로 묶어 보이고, 누르면 그 칸으로 간다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await openButton(page).click()
    await expect(summary(page)).toBeFocused()
    await expect(summary(page).getByRole('button')).toHaveText([
      '수업 종류를 골라 주세요.', '제목을 입력해 주세요.', '시작 날짜를 골라 주세요.', '시작 시각을 골라 주세요.',
      '종료 날짜를 골라 주세요.', '종료 시각을 골라 주세요.', '정원을 입력해 주세요.', '노출과 미노출 중에 골라 주세요.',
    ])
    // 시작 날짜를 고르면 함께 채운 종료 날짜의 오류도 사라진다.
    await fill(page, { startDate: '2027-01-19' })
    await expect(summary(page).getByRole('button', { name: /날짜/ })).toHaveCount(0)
    await fill(page, {
      type: '그룹 필라테스', title: '가'.repeat(101), startTime: '19:00', endTime: '18:00', capacity: '0', wait: '-1',
    })
    await expect(summary(page).getByRole('button')).toHaveText([
      '제목은 100자까지 적을 수 있어요.', '종료 시각은 시작 시각보다 뒤여야 해요.', '정원은 1 이상의 숫자로 입력해 주세요.',
      '대기 정원은 0 이상의 숫자로 입력해 주세요.', '노출과 미노출 중에 골라 주세요.',
    ])
    await look(page, WIDTHS)
    await summary(page).getByRole('button', { name: /노출과 미노출/ }).click()
    await expect(form(page).getByRole('radio', { name: /^노출/ })).toBeFocused()
    // 연도를 27로만 치면 0027년이 된다. 보내지 않고 그 칸에서 막는다.
    await fill(page, { startDate: '0027-01-19' })
    await expect(field(page, '시작 날짜')).toHaveAccessibleDescription(/^연도를 네 자리로 적어 주세요\. 2000년부터 고를 수 있어요\.$/)
    await fill(page, { startDate: '2027-01-19', endDate: '0027-01-19' })
    await expect(field(page, '시작 날짜')).not.toHaveAttribute('aria-invalid')
    await expect(field(page, '종료 날짜')).toHaveAccessibleDescription(/^연도를 네 자리로 적어 주세요\. 2000년부터 고를 수 있어요\.$/)
    await fill(page, { endDate: '2027-01-19' })
    // 시작을 앞당기면 종료 시각의 오류가 풀린다.
    await fill(page, { startTime: '17:00' })
    await expect(field(page, '종료 시각')).not.toHaveAttribute('aria-invalid')
    await openButton(page).click()
    await expect(confirm(page)).toHaveCount(0)
    expect(fake.sent()).toEqual([])
  })

  test('종료 날짜는 시작 날짜와 같게 채우고, 하루 뒤로 고쳤으면 시작을 옮긴 만큼 따라간다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await fill(page, { startDate: '2027-01-19', startTime: '23:30' })
    await expectValues(page, { endDate: '2027-01-19', endTime: '' })
    await fill(page, { endDate: '2027-01-20', endTime: '00:30', startDate: '2027-01-31' })
    await expectValues(page, { endDate: '2027-02-01', endTime: '00:30' })
    // 연도를 이어 치는 중간의 값에도 간격이 어긋나지 않는다.
    await field(page, '시작 날짜').focus()
    await page.keyboard.type('20280131')
    await expectValues(page, { startDate: '2028-01-31', endDate: '2028-02-01', endTime: '00:30' })
  })

  test('시작 날짜를 키보드로 치는 중간의 연·월·일에 종료 날짜가 흔들리지 않는다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    const type = async (name: string, keys: string) => {
      await field(page, name).focus()
      await page.keyboard.type(keys)
    }
    // 종료를 먼저 골랐으면 시작보다 앞일 때만 바꾼다. 일의 첫 글자에서 잠깐 1일이나 3일이 된다.
    await type('종료 날짜', '20270119')
    await type('시작 날짜', '20270118')
    await expectValues(page, { startDate: '2027-01-18', endDate: '2027-01-19' })
    // 칸을 떠났다 오면 앞에 고른 시작에서 옮긴 만큼이다.
    await field(page, '제목').focus()
    await type('시작 날짜', '20270110')
    await expectValues(page, { startDate: '2027-01-10', endDate: '2027-01-11' })
    // 월의 첫 글자에서 잠깐 1월이 된다.
    await type('시작 날짜', '20270119')
    await type('종료 날짜', '20270120')
    await type('시작 날짜', '20271231')
    await expectValues(page, { startDate: '2027-12-31', endDate: '2028-01-01' })
    await field(page, '제목').focus()
    await type('시작 날짜', '20270110')
    await expectValues(page, { startDate: '2027-01-10', endDate: '2027-01-11' })
    // 지우고 다시 쳐도 간격이 남는다.
    await field(page, '시작 날짜').focus()
    await page.keyboard.press('Backspace')
    await expectValues(page, { startDate: '', endDate: '2027-01-11' })
    await field(page, '제목').focus()
    await type('시작 날짜', '20280228')
    await expectValues(page, { startDate: '2028-02-28', endDate: '2028-02-29' })
  })

  test('24시간을 넘는 수업은 확인창에서 알리고 막지는 않는다. 이미 지난 시각도 함께 알린다', async ({ page, server }) => {
    const long = '수업이 24시간을 넘어요. 시작과 종료 날짜를 확인해 주세요.'
    const heads = confirm(page).getByRole('alert')
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page, { endDate: '2027-01-20', endTime: '19:00' })
    await expect(heads).toHaveCount(0)
    await confirm(page).getByRole('button', { name: '닫기' }).click()
    await fill(page, { endTime: '19:01' })
    await openButton(page).click()
    await drawn(confirm(page))
    await expect(heads).toHaveText([long])
    await look(page, WIDTHS)
    await resize(page, 1440)
    await confirm(page).getByRole('button', { name: '닫기' }).click()
    await fill(page, { startDate: '2027-01-11', endDate: '2028-01-11' })
    await openButton(page).click()
    await drawn(confirm(page))
    await expect(heads).toHaveText(['이미 지난 시각이에요. 날짜와 시각을 확인해 주세요.', long])
    await expect(run(page)).toHaveAccessibleDescription(new RegExp(long))
    await run(page).click()
    await expect(page).toHaveURL(/made-class-1/)
    expect(fake.sent()[0]).toMatchObject({ startsAt: '2027-01-11T19:00:00+09:00', endsAt: '2028-01-11T19:01:00+09:00' })
  })

  test('종료 날짜를 먼저 고르고 시작 날짜를 쳐서 개설하면 고른 종료 날짜가 그대로 간다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    const { startDate: _, ...rest } = FILLED
    await fill(page, { ...rest, endDate: '2027-01-19' })
    await pickVisibility(page, '노출')
    await field(page, '시작 날짜').focus()
    await page.keyboard.type('20270119')
    await openButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    expect(fake.sent()[0]).toMatchObject({ startsAt: '2027-01-19T19:00:00+09:00', endsAt: '2027-01-19T20:00:00+09:00' })
  })

  test('실행 줄은 휴대폰에서 하단 탭 바로 위에 붙고 개설이 폭을 채운다', async ({ page, server }) => {
    serveClassNew(server)
    await page.setViewportSize({ width: 360, height: 760 })
    await openAsHead(page, server, { path: CLASS_NEW })
    await expect(field(page, '수업 종류')).toBeVisible()
    const bar = page.locator('[data-form-bar]')
    const atBottom = async () => {
      const box = (await bar.boundingBox())!
      const tabs = (await menus(page).tabBar.boundingBox())!
      expect(Math.round(box.y + box.height)).toBe(Math.round(tabs.y))
    }
    await atBottom()
    expect((await openButton(page).boundingBox())!.width).toBeGreaterThan(200)
    // 한 줄에 한 칸이다.
    const [start, time] = [await field(page, '시작 날짜').boundingBox(), await field(page, '시작 시각').boundingBox()]
    expect(time!.y).toBeGreaterThan(start!.y + start!.height)
    await page.mouse.move(180, 400)
    await page.mouse.wheel(0, 9999)
    await expect(async () => {
      const tips = (await page.getByRole('region', { name: '개설하기 전에' }).boundingBox())!
      expect(tips.y + tips.height).toBeLessThanOrEqual((await bar.boundingBox())!.y)
    }).toPass()
    await atBottom()

    await resize(page, 1440)
    await expect(async () => {
      const [left, right] = [await field(page, '제목').boundingBox(), await field(page, '시작 날짜').boundingBox()]
      expect(right!.x).toBeGreaterThan(left!.x + left!.width)
    }).toPass()
  })
})

test.describe('복사', () => {
  test('AW-21 new-copy: 날짜와 시작만 비우고, 시작을 고르면 원래 길이로 종료가 찬다. 원래 수업의 ID는 보내지 않는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: `${LIST}/k9?date=2027-01-12&view=day` })
    const link = page.getByRole('complementary', { name: '수업 정보' }).getByRole('link', { name: '이 수업으로 새로 개설' })
    await expect(button(page, '더보기')).toHaveCount(0)
    await link.click()
    await expect(page).toHaveURL(`${CLASS_NEW}?copy=k9`)
    await expect(title(page)).toBeFocused()
    await expect(main(page)).toContainText('수업 “리커버리 요가”의 내용으로 채웠어요')
    await expectValues(page, {
      type: '요가', title: '리커버리 요가', description: FULL.description, instructor: '최보기', startDate: '',
      startTime: '', endDate: '', endTime: '', capacity: '8', wait: '3',
    })
    await expect(form(page).getByRole('radio', { name: /^노출/ })).toBeChecked()
    await expect(form(page)).toContainText('시작을 고르면 종료를 50분 뒤로 채워요.')
    await look(page, EDGE_WIDTHS)

    await fill(page, { startDate: '2027-01-19' })
    await expectValues(page, { endDate: '', endTime: '' })
    await fill(page, { startTime: '23:30' })
    await expectValues(page, { endDate: '2027-01-20', endTime: '00:20' })
    await expect(form(page)).toContainText('시작에서 50분 뒤로 채웠어요.')
    await openButton(page).click()
    await expect(confirm(page)).toContainText('일시2027-01-19(화) 23:30 ~ 2027-01-20(수) 00:20')
    await drawn(confirm(page))
    await run(page).click()
    await expect(page).toHaveURL(`${LIST}/made-class-1?date=2027-01-19&view=day`)
    expect(fake.sent().map(withoutId)).toEqual([
      {
        requestId: undefined,
        classTypeId: 'type-yoga',
        title: '리커버리 요가',
        description: FULL.description,
        instructorName: '최보기',
        startsAt: '2027-01-19T23:30:00+09:00',
        endsAt: '2027-01-20T00:20:00+09:00',
        capacity: 8,
        waitCapacity: 3,
        isVisible: true,
      },
    ])
  })

  test('AW-21 new-end: 종료를 직접 고치면 시작을 바꿔도 따라 바뀌지 않는다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    await fill(page, { startDate: '2027-01-19', startTime: '19:00', endTime: '20:30' })
    await expect(form(page)).toContainText('종료를 직접 고쳐서 시작을 바꿔도 따라 바뀌지 않아요.')
    await look(page, WIDTHS)
    await fill(page, { startTime: '18:00', startDate: '2027-01-18' })
    await expectValues(page, { endDate: '2027-01-19', endTime: '20:30' })
  })

  test('복사한 수업의 시작을 키보드로 쳐도 원래 길이로 종료가 찬다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    await field(page, '시작 날짜').focus()
    await page.keyboard.type('20270131')
    // 시각 칸은 오전·오후, 시, 분이다. 위 화살표는 빈 칸에서 오전부터 번갈아 고른다.
    const typeTime = async (presses: number, keys: string) => {
      await field(page, '제목').focus()
      await field(page, '시작 시각').focus()
      for (let i = 0; i < presses; i++) await page.keyboard.press('ArrowUp')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.type(keys)
    }
    await typeTime(2, '1130')
    await expectValues(page, { startDate: '2027-01-31', startTime: '23:30', endDate: '2027-02-01', endTime: '00:20' })
    await typeTime(1, '1015')
    await expectValues(page, { startTime: '10:15', endDate: '2027-01-31', endTime: '11:05' })
    await expect(form(page)).toContainText('시작에서 50분 뒤로 채웠어요.')
  })

  test('시작의 연도를 잘못 쳐 종료를 채우지 못한 동안에는 채웠다고 하지 않는다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    const waits = '시작을 고르면 종료를 50분 뒤로 채워요.'
    const filled = '시작에서 50분 뒤로 채웠어요.'
    await fill(page, { startTime: '11:00' })
    await expect(form(page)).toContainText(waits)
    for (const year of ['0027', '1999']) {
      await fill(page, { startDate: `${year}-01-19` })
      await expectValues(page, { startDate: `${year}-01-19`, endDate: '', endTime: '' })
      await expect(form(page), year).toContainText(waits)
      await expect(form(page), year).not.toContainText(filled)
      await fill(page, { startDate: '2027-01-19' })
      await expectValues(page, { endDate: '2027-01-19', endTime: '11:50' })
      await expect(form(page), year).toContainText(filled)
    }
  })

  test('취소하면 복사한 수업의 상세로 돌아가고, 고친 것이 있으면 먼저 묻는다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    const cancel = form(page).getByRole('link', { name: '취소' })
    await fill(page, { title: '다른 제목' })
    await cancel.click()
    await drawn(leaving(page))
    await button(page, '계속 입력하기').click()
    await expectValues(page, { title: '다른 제목' })
    await fill(page, { title: '리커버리 요가' })
    await cancel.click()
    await expect(page).toHaveURL(`${LIST}/k9?date=2027-01-12&view=day`)
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
  })

  test('복사할 수업을 읽지 못하면 다시 시도하고, 읽기 전에는 빈 입력을 보이지 않는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.lists.answers.info = unavailable
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    await expect(main(page).getByRole('alert')).toHaveText('수업 정보를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도')
    await expect(form(page)).toHaveCount(0)
    await expectOnPlate(page, '수업 정보를 불러오지 못했어요')
    await look(page)
    fake.lists.answers.info = fake.lists.usual.info
    await button(page, '다시 시도').click()
    await expectValues(page, { title: '리커버리 요가' })
    await expect(title(page)).toBeFocused()
  })

  test('볼 수 없는 수업이면 복사하지 않고 일정으로 돌아가 알린다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=other-center` })
    await expect(toast(page, '수업 정보를 볼 수 없어 일정으로 돌아왔어요')).toBeVisible()
    await expect(page).toHaveURL(LIST)
  })

  test('메뉴로 빈 개설을 다시 열면 복사한 값을 이어 쓰지 않는다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    await expectValues(page, { title: '리커버리 요가' })
    await goTo(page, '수업 개설')
    await expect(page).toHaveURL(CLASS_NEW)
    await expectValues(page, { title: '', capacity: '', type: '골라 주세요' })
    await expect(main(page)).not.toContainText('내용으로 채웠어요')
  })
})

test('주소의 값은 형식이 틀리면 버리고, 이 센터에 없는 종류는 고르지 않는다', async ({ page, server }) => {
  const fake = serveClassNew(server)
  await openAsHead(page, server)
  await move(page, `${CLASS_NEW}?date=2027-02-30&copy=a/b&type=%3Cb%3E`)
  await expectValues(page, { startDate: '', title: '', type: '골라 주세요' })
  expect(fake.lists.count('info')).toBe(0)
  await move(page, `${CLASS_NEW}?type=type-nowhere`)
  await expectValues(page, { type: '골라 주세요' })
  // 사용자가 적은 것이 없으므로 묻지 않는다.
  await goTo(page, '수업 일정')
  await expect(page).toHaveURL(LIST)
})

test.describe('수업 종류', () => {
  const makeLink = (page: Page) => form(page).getByRole('link', { name: '수업 종류 만들기' })

  test('AW-21 new-types: 읽는 중과 실패에는 개설을 막고, 다시 시도하면 고를 수 있다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.types.answers.list = unavailable
    const held = server.hold('class-types')
    await openAsHead(page, server, { path: CLASS_NEW })
    await held.arrived
    await expect(form(page).getByRole('status')).toHaveText('수업 종류를 불러오고 있어요')
    await expect(openButton(page)).toHaveAccessibleDescription('수업 종류를 읽고 있어요.')
    await look(page)
    held.release()
    await expect(form(page).getByRole('alert')).toHaveText(
      '수업 종류를 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도수업 종류 만들기',
    )
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(openButton(page)).toHaveAccessibleDescription('수업 종류를 골라야 개설할 수 있어요.')
    await look(page, WIDTHS)
    await fill(page, { title: '아침 요가' })
    fake.types.answers.list = fake.types.usual.list
    await button(page, '다시 시도').click()
    await expect(title(page)).toBeFocused()
    await fill(page, { type: '요가' })
    await expectValues(page, { title: '아침 요가', type: '요가' })
    await expect(openButton(page)).not.toHaveAttribute('aria-disabled')
  })

  test('종류를 읽는 동안에는 실행 줄이 화면에 붙었다 사라지지 않고, 읽지 못하면 붙는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    const stuck = await watchBarSticking(page)
    const held = server.hold('class-types')
    await openAsHead(page, server, { path: CLASS_NEW })
    await held.arrived
    await expect(openButton(page)).toHaveAccessibleDescription('수업 종류를 읽고 있어요.')
    held.release()
    await expect(field(page, '수업 종류')).toBeVisible()
    await expect(openButton(page)).not.toHaveAttribute('aria-disabled')
    expect(await stuck()).toBe(false)

    fake.types.answers.list = unavailable
    await page.reload()
    await expectReasonInView(page, '수업 종류를 골라야 개설할 수 있어요.')
    expect(await stuck()).toBe(true)
  })

  test('AW-21 new-types-empty: 종류가 없으면 만들러 갔다가 적던 값으로 돌아와 그 종류로 개설한다', async ({ page, server }) => {
    const fake = serveClassNew(server, [])
    await openAsHead(page, server, { path: `${CLASS_NEW}?date=2027-01-19` })
    await expect(form(page)).toContainText('수업 종류를 먼저 만들어 주세요종류가 하나 이상 있어야 고를 수 있어요.수업 종류 만들기')
    await look(page, WIDTHS)
    await fill(page, { title: '첫 수업', description: '첫 줄\n둘째 줄', startTime: '09:00', endTime: '10:00', capacity: '5' })
    await pickVisibility(page, '미노출')
    await makeLink(page).click()
    // 적던 값은 주소에 싣지 않고, 맡아 두었으므로 묻지 않는다.
    await expect(page).toHaveURL(`${TYPES_PATH}?from=class-new&date=2027-01-19`)
    await makeType(page, '발레')
    await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-19&type=made-1`)
    await expect(toast(page, '수업 종류를 만들었어요')).toBeVisible()
    const kept = {
      type: '발레', title: '첫 수업', description: '첫 줄\n둘째 줄', startDate: '2027-01-19', startTime: '09:00',
      endDate: '2027-01-19', endTime: '10:00', capacity: '5',
    }
    await expectValues(page, kept)
    await expect(form(page).getByRole('radio', { name: /^미노출/ })).toBeChecked()

    // 돌아온 값도 저장하지 않은 입력이다. 나가면 type이 없는 앞의 개설 주소가 빈 입력으로 열린다.
    await page.goBack()
    await drawn(leaving(page))
    await button(page, '계속 입력하기').click()
    await openButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('첫 수업')
    expect(fake.sent()).toHaveLength(1)
    expect(fake.sent()[0]).toMatchObject({ classTypeId: 'made-1', description: '첫 줄\n둘째 줄', isVisible: false, waitCapacity: null })
    await page.goBack()
    await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-19`)
    await expectValues(page, { title: '', startDate: '2027-01-19', type: '골라 주세요' })
  })

  test('종류를 만들지 않고 뒤로 가거나 링크로 돌아와도 적던 값이 남는다', async ({ page, server }) => {
    serveClassNew(server, [])
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    await fill(page, { startDate: '2027-01-19', startTime: '19:00' })
    for (const back of [() => page.goBack(), () => main(page).getByRole('link', { name: '수업 개설로' }).click()]) {
      await makeLink(page).click()
      await expect(page).toHaveURL(`${TYPES_PATH}?from=class-new&copy=k9`)
      await expect(nameField(page)).toBeVisible()
      await back()
      await expect(page).toHaveURL(`${CLASS_NEW}?copy=k9`)
      await expectValues(page, { title: '리커버리 요가', startDate: '2027-01-19', endTime: '19:50' })
      await expect(main(page)).toContainText('수업 “리커버리 요가”의 내용으로 채웠어요')
    }
    // 길이도 이어져 시작을 바꾸면 종료가 따라간다.
    await fill(page, { startTime: '10:00' })
    await expectValues(page, { endTime: '10:50' })
  })

  test('종류 화면에서 개설이 아닌 곳으로 가면 맡아 둔 입력이 사라진다고 묻고, 나가면 다시 채우지 않는다', async ({ page, server }) => {
    serveClassNew(server, [])
    await openAsHead(page, server, { path: CLASS_NEW })
    await fill(page, { title: '첫 수업' })
    await makeLink(page).click()
    await goTo(page, '수업 일정')
    await drawn(leaving(page))
    await leaveTo(page, schedule(page))
    await expect(page).toHaveURL(LIST)
    await goTo(page, '수업 개설')
    await expectValues(page, { title: '' })
  })

  for (const [name, search] of [['고른 날짜', 'date=2027-01-14'], ['복사한 수업', 'copy=k9']] as const) {
    test(`${name}로 연 개설에서 왔으면 메뉴의 수업 개설은 다른 개설이라 묻고, 나가면 빈 입력이다`, async ({ page, server }) => {
      serveClassNew(server, [])
      await openAsHead(page, server, { path: `${CLASS_NEW}?${search}` })
      await fill(page, { title: '적던 제목', instructor: '적던 강사' })
      await makeLink(page).click()
      await expect(page).toHaveURL(`${TYPES_PATH}?from=class-new&${search}`)
      await goTo(page, '수업 개설')
      await drawn(leaving(page))
      await button(page, '계속 입력하기').click()
      await main(page).getByRole('link', { name: '수업 개설로' }).click()
      await expect(page).toHaveURL(`${CLASS_NEW}?${search}`)
      await expectValues(page, { title: '적던 제목', instructor: '적던 강사' })
      await makeLink(page).click()
      await goTo(page, '수업 개설')
      await leaveTo(page, title(page))
      await expect(page).toHaveURL(CLASS_NEW)
      await expectValues(page, { title: '', instructor: '', startDate: '' })
    })
  }

  test('주소에 아무것도 없는 개설에서 왔으면 메뉴의 수업 개설로 묻지 않고 돌아가 적던 값이 남는다', async ({ page, server }) => {
    serveClassNew(server, [])
    await openAsHead(page, server, { path: CLASS_NEW })
    await fill(page, { title: '적던 제목' })
    await makeLink(page).click()
    await goTo(page, '수업 개설')
    await expect(page).toHaveURL(CLASS_NEW)
    await expectValues(page, { title: '적던 제목' })
  })

  test('종류 화면에서 메뉴의 수업 종류를 눌러 나가도 맡아 둔 입력과 적던 이름을 버린다', async ({ page, server }) => {
    serveClassNew(server, [])
    await openAsHead(page, server, { path: CLASS_NEW })
    await fill(page, { title: '적던 제목' })
    await makeLink(page).click()
    await nameField(page).fill('발레')
    await goTo(page, '수업 종류')
    await drawn(leaving(page))
    await leaveTo(page, typesTitle(page))
    await expect(page).toHaveURL(TYPES_PATH)
    await expect(nameField(page)).toHaveValue('')
    await expect(main(page).getByRole('link', { name: '수업 개설로' })).toHaveCount(0)
    // 이미 버렸으므로 다시 묻지 않는다.
    await goTo(page, '수업 개설')
    await expect(page).toHaveURL(CLASS_NEW)
    await expectValues(page, { title: '' })
  })

  test('목록을 읽지 못해도 방금 만든 종류는 이름을 보이고 개설한다. 새로고침해 이름을 잃으면 다시 읽게 한다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.types.answers.list = unavailable
    await openAsHead(page, server, { path: CLASS_NEW })
    await makeLink(page).click()
    await makeType(page, ' 발레 ')
    await expect(page).toHaveURL(`${CLASS_NEW}?type=made-1`)
    await expectValues(page, { type: '발레' })
    await expect(field(page, '수업 종류')).toBeDisabled()
    await expect(field(page, '수업 종류')).toHaveAccessibleDescription('수업 종류 목록을 불러오지 못해 지금은 바꿀 수 없어요.')
    await look(page)

    await page.reload()
    await expect(form(page).getByRole('alert')).toContainText('수업 종류를 불러오지 못했어요')
    await expect(form(page)).not.toContainText('발레')
    fake.types.answers.list = fake.types.usual.list
    await button(page, '다시 시도').click()
    await expectValues(page, { type: '발레' })
    await ask(page, { type: '발레' })
    await expect(confirm(page)).toContainText('수업리커버리 요가발레')
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    expect(fake.sent()[0]!.classTypeId).toBe('made-1')
  })

  test('복사한 수업은 목록을 읽지 못해도 그 종류로 개설할 수 있다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.types.answers.list = unavailable
    await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
    await expect(field(page, '수업 종류')).toBeDisabled()
    await expectValues(page, { type: '요가' })
    await expect(openButton(page)).not.toHaveAttribute('aria-disabled')
  })
})

test('AW-21 new-leave: 적던 것이 있으면 나가기 전에 묻는다', async ({ page, server }) => {
  serveClassNew(server)
  await openAsHead(page, server, { path: CLASS_NEW })
  await fill(page, { title: '리커버리 요가' })
  await goTo(page, '수업 종류')
  await drawn(leaving(page))
  await look(page, WIDTHS)
  await button(page, '계속 입력하기').click()
  await expectValues(page, { title: '리커버리 요가' })
})

test.describe('개설 실행', () => {
  test('AW-21 ask: 보낼 값을 보이고, 취소하면 입력이 남고, 두 번 눌러도 한 번만 보낸다. 끝나면 수업 상세가 열린다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: `${LIST}?date=2027-01-19&view=day` })
    await newLinks(page).first().click()
    await ask(page)
    await expect(confirm(page).getByRole('definition')).toHaveText([
      '리커버리 요가요가', '최보기', '2027-01-19(화) 19:00 ~ 20:00', '8명', '예약 규칙', '노출',
    ])
    await expect(confirm(page).getByRole('listitem')).toHaveText([
      '예약과 알림 시각은 지금 예약 규칙으로 정해져요.',
      '회원 앱에 바로 보여요. 예약 오픈 시각이 지났으면 바로 예약을 받아요.',
    ])
    await expect(confirm(page).getByRole('alert')).toHaveCount(0)
    await look(page, WIDTHS)
    await confirm(page).getByRole('button', { name: '닫기' }).click()
    await expect(openButton(page)).toBeFocused()
    await expectValues(page, FILLED)
    expect(fake.sent()).toEqual([])

    await fill(page, { instructor: '', wait: '1000' })
    await pickVisibility(page, '미노출')
    await openButton(page).click()
    await expect(confirm(page).getByRole('definition')).toHaveText([
      '리커버리 요가요가', '미입력', '2027-01-19(화) 19:00 ~ 20:00', '8명', '1,000명', '미노출',
    ])
    await expect(confirm(page)).toContainText('회원 앱에는 보이지 않아요. 예약이 생기기 전에 수정에서 노출로 바꿀 수 있어요.')
    const held = server.hold('classes')
    await run(page).dblclick()
    await held.arrived
    await expect(confirm(page).getByRole('button', { name: '개설하는 중' })).toBeVisible()
    held.release()
    await expect(toast(page, '수업을 개설했어요')).toBeVisible()
    await expect(page).toHaveURL(`${LIST}/made-class-1?date=2027-01-19&view=day`)
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    // 일정도 다시 읽어 개설한 수업이 있다.
    await resize(page, 1440)
    await expect(page.getByRole('region', { name: '수업 일정' }).getByRole('listitem')).toHaveCount(1)
    expect(fake.sent().map(withoutId)).toEqual([
      {
        requestId: undefined,
        classTypeId: 'type-yoga',
        title: '리커버리 요가',
        description: '',
        instructorName: '',
        startsAt: '2027-01-19T19:00:00+09:00',
        endsAt: '2027-01-19T20:00:00+09:00',
        capacity: 8,
        waitCapacity: 1000,
        isVisible: false,
      },
    ])
    // 뒤로 가면 이미 개설한 입력이 아니라 일정이다.
    await page.goBack()
    await expect(page).toHaveURL(`${LIST}?date=2027-01-19&view=day`)
  })

  test('AW-21 ask-past: 이미 지난 시작은 알리기만 하고 개설된다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page, { startDate: '2027-01-12', startTime: '19:19', endTime: '20:19' })
    const past = '이미 지난 시각이에요. 날짜와 시각을 확인해 주세요.'
    await expect(confirm(page).getByRole('alert')).toHaveText(past)
    await expect(run(page)).toHaveAccessibleDescription(past)
    await look(page, WIDTHS)
    await confirm(page).getByRole('button', { name: '닫기' }).click()
    await fill(page, { startTime: '19:21' })
    await openButton(page).click()
    await drawn(confirm(page))
    await expect(confirm(page).getByRole('alert')).toHaveCount(0)
    await confirm(page).getByRole('button', { name: '닫기' }).click()
    await fill(page, { startTime: '19:00' })
    await openButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    expect(fake.sent()).toHaveLength(1)
  })

  test('AW-21 ask-invalid: 서버가 입력을 거절하면 창 안에서 알리고 입력이 남는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = reject(400, 'INVALID_INPUT')
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(
      '개설하지 못했어요시각, 정원, 글자 수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
    )
    await look(page, WIDTHS)
    await button(page, '돌아가기').click()
    await expectValues(page, FILLED)
    await fill(page, { capacity: '9' })
    fake.answers.open = fake.usual.open
    await openButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    const [first, second] = fake.sent()
    expect(first!.requestId).not.toBe(second!.requestId)
  })

  test('AW-21 ask-unknown: 결과를 모르면 시작과 제목이 같은 개설만 막고, 보낸 시각 그대로 묻는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = disconnect
    server.always('commandResult', UNKNOWN)
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(
      `개설됐는지 확인하지 못했어요다시 개설하지 마세요. ${HOW} 계속 확인되지 않으면 운영자에게 문의해 주세요.`,
    )
    const [sent] = fake.sent()
    const { requestId, ...input } = sent!
    expect(server.bodies('commandResult')).toEqual([{ operation: 'create_class', centerId: 'c1', requestId, input }])
    await look(page, WIDTHS)
    await button(page, '돌아가기').click()
    const lost = form(page).locator('xpath=preceding-sibling::*').getByText('개설됐는지 확인하지 못했어요. 다시 개설하지 마세요.')
    await expect(lost).toBeVisible()
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(openButton(page)).toHaveAccessibleDescription(new RegExp(HOW))
    await look(page, WIDTHS)
    // 앞뒤 공백만 다른 제목과 다른 칸은 같은 개설이다.
    await fill(page, { title: ' 리커버리 요가 ', capacity: '9', endTime: '21:00' })
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true')
    for (const other of [{ title: '다른 요가' }, { title: '리커버리 요가', startTime: '18:00' }]) {
      await fill(page, other)
      await expect(lost).toHaveCount(0)
      await expect(openButton(page)).not.toHaveAttribute('aria-disabled')
    }
    await fill(page, { startTime: '19:00' })
    await expect(lost).toBeVisible()

    await main(page).getByRole('link', { name: '일정에서 확인' }).click()
    await leaveTo(page, schedule(page))
    await expect(page).toHaveURL(`${LIST}?date=2027-01-19&view=day`)
    // 다녀와도 같은 개설은 막혀 있고, 제목을 바꾸면 개설된다.
    await newLinks(page).first().click()
    await fill(page, FILLED)
    await pickVisibility(page, '노출')
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true')
    await fill(page, { title: '리커버리 요가 2' })
    fake.answers.open = fake.usual.open
    await openButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가 2')
    expect(fake.sent()).toHaveLength(2)
  })

  for (const [width, height] of SIZES) {
    test(`${width}x${height}: 결과를 모르거나 정지됐는지 모르는 채 창을 닫아도 막힌 이유가 화면 안에 있다`, async ({ page, server }) => {
      const lost = '개설됐는지 확인하지 못했어요. 다시 개설하지 마세요.'
      const fake = serveClassNew(server)
      fake.answers.open = disconnect
      server.always('commandResult', UNKNOWN)
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: CLASS_NEW })
      await ask(page)
      await run(page).click()
      await expect(confirm(page).getByRole('alert')).toBeVisible()
      await button(page, '돌아가기').click()
      await expectReasonInView(page, lost)
      // 화면을 나갔다 와서 같은 시작과 제목을 적은 때도 같다.
      await move(page, LIST)
      await leaveTo(page, schedule(page))
      await expect(page).toHaveURL(LIST)
      await move(page, CLASS_NEW)
      await fill(page, FILLED)
      // 막힌 버튼은 눌러도 창이 열리지 않고 이유가 보인다.
      await openButton(page).click({ force: true })
      await expectReasonInView(page, lost)

      await fill(page, { title: '다른 요가' })
      await pickVisibility(page, '노출')
      await expect(page.locator('[data-form-bar] p')).toHaveCount(0)
      fake.answers.open = reject(409, 'STATE_CHANGED')
      server.always('centers', unavailable)
      await openButton(page).click()
      await drawn(confirm(page))
      await run(page).click()
      await expect(confirm(page).getByRole('alert')).toContainText('센터 상태를 확인하지 못했어요')
      await button(page, '돌아가기').click()
      await expectReasonInView(page, '센터 상태를 확인하지 못했어요. 개설하지 않았어요. 센터 상태를 다시 확인해 주세요.')
    })
  }

  for (const [width, height] of SIZES) {
    test(`${width}x${height}: 입력 칸에서 Enter로 개설해도 어디까지 내렸든 막힌 이유가 보인다`, async ({ page, server }) => {
      const lost = '개설됐는지 확인하지 못했어요. 다시 개설하지 마세요.'
      const fake = serveClassNew(server)
      fake.answers.open = disconnect
      server.always('commandResult', UNKNOWN)
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: CLASS_NEW })
      await fill(page, FILLED)
      await pickVisibility(page, '노출')
      // 막히지 않은 넓은 화면의 실행 줄은 폼의 끝에 있다.
      await scrollTo(page, 0)
      if (width >= 600) await expect(openButton(page)).not.toBeInViewport()
      for (const [index, top] of SCROLLS.entries()) {
        await fill(page, { title: `리커버리 요가 ${index}` })
        await field(page, index % 2 ? '시작 날짜' : '제목').focus()
        await scrollTo(page, top)
        await page.keyboard.press('Enter')
        await drawn(confirm(page))
        await run(page).click()
        await expect(confirm(page).getByRole('alert')).toBeVisible()
        if (index % 2) await page.keyboard.press('Escape')
        else await button(page, '돌아가기').click()
        await expectReasonInView(page, lost)
        // 막힌 채 다시 Enter로 내도 창이 열리지 않고 이유가 그 자리에 있다.
        const at = await scrolledTo(page)
        await page.keyboard.press('Enter')
        await expectReasonInView(page, lost)
        expect(await scrolledTo(page)).toBe(at)
      }
      expect(fake.sent()).toHaveLength(SCROLLS.length)
      await expectReasonStays(page, lost, openButton(page))
    })

    test(`${width}x${height}: 막힌 동안 Tab으로 옮긴 칸이 붙어 있는 실행 줄과 상단 바에 가리지 않는다`, async ({ page, server }) => {
      const fake = serveClassNew(server)
      fake.types.answers.list = unavailable
      await page.setViewportSize({ width, height })
      await openAsHead(page, server, { path: `${CLASS_NEW}?date=2027-01-14` })
      await expectReasonStays(page, '수업 종류를 골라야 개설할 수 있어요.', openButton(page))
      await expectTabUncovered(page, field(page, '제목'), 20)
    })
  }

  test('처리 중에 일정으로 나가 있어도 개설이 끝나면 일정을 다시 읽어 그 수업이 나온다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    const held = server.hold('classes')
    await run(page).click()
    await held.arrived
    await move(page, `${LIST}?date=2027-01-19&view=day`)
    await leaveTo(page, schedule(page), '처리 중인 일이 있어요')
    await expect(page.getByText('이날은 수업이 없어요')).toBeVisible()
    held.release()
    await expect(page.getByRole('region', { name: '수업 일정' }).getByRole('listitem')).toContainText(['리커버리 요가'])
  })

  test('처리 중에 나갔다가 같은 개설을 적고 있을 때 앞의 개설이 끝나면, 적던 것은 두고 알리고 푼다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    const held = server.hold('classes')
    await run(page).click()
    await held.arrived
    await move(page, LIST)
    await leaveTo(page, schedule(page), '처리 중인 일이 있어요')
    await expect(page).toHaveURL(LIST)
    await move(page, CLASS_NEW)
    await fill(page, FILLED)
    await expect(openButton(page)).toHaveText('개설하는 중')
    held.release()
    await expect(toast(page, LATE)).toHaveText(`${LATE}리커버리 요가 · 수업을 개설했어요`)
    await expect(openButton(page)).toHaveText('개설')
    await expect(openButton(page)).not.toHaveAttribute('aria-disabled')
    await expectValues(page, FILLED)
    await expect(page).toHaveURL(CLASS_NEW)
    await look(page, WIDTHS)
    expect(fake.sent()).toHaveLength(1)
  })

  test('처리 중에 나갔다가 다른 개설을 적고 있으면 앞의 개설이 끝나도 알리지 않는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    const held = server.hold('classes')
    await run(page).click()
    await held.arrived
    await move(page, LIST)
    await leaveTo(page, schedule(page), '처리 중인 일이 있어요')
    await expect(page).toHaveURL(LIST)
    await move(page, CLASS_NEW)
    await fill(page, { ...FILLED, title: '다른 요가' })
    await expect(openButton(page)).toHaveText('개설')
    held.release()
    await expect.poll(() => fake.sent().length).toBe(1)
    await page.waitForTimeout(800)
    // 기다리는 단언은 떴다가 사라진 알림도 없는 것으로 본다. 지금 바로 센다.
    expect(await page.getByText(LATE).count()).toBe(0)
  })

  test('응답을 잃었지만 서버가 개설했다고 하면 그 수업의 상세를 연다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = disconnect
    server.always('commandResult', succeed<CommandResultSuccess>({ state: 'DONE', result: { classId: 'k9' } }))
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    await run(page).click()
    await expect(toast(page, '수업을 개설했어요')).toBeVisible()
    await expect(page).toHaveURL(`${LIST}/k9?date=2027-01-19&view=day`)
    expect(fake.sent()).toHaveLength(1)
  })

  test('일시 장애면 입력을 두고 같은 요청으로 다시 시도한다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = unavailable
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText('잠시 문제가 생겼어요개설하지 않았어요. 잠시 뒤 다시 시도해 주세요.')
    fake.answers.open = fake.usual.open
    await confirm(page).getByRole('button', { name: '다시 시도' }).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    expect(new Set(fake.sent().map(({ requestId }) => requestId)).size).toBe(1)
  })

  test('권한 거절이면 권한을 확인한 뒤 적던 값으로 돌아와 종류를 다시 읽고, 없는 종류는 고르지 않은 것으로 둔다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = reject(403, 'ACCESS_DENIED')
    await openAsHead(page, server, { path: `${CLASS_NEW}?date=2027-01-19` })
    await ask(page)
    const reads = fake.types.reads()
    fake.types.answers.list = succeed(TYPES.slice(0, 2))
    server.forget()
    await run(page).click()
    await expect(toast(page, '수업을 개설하지 않았어요. 수업 종류를 확인해 주세요.')).toBeVisible()
    await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-19`)
    await expectValues(page, { ...FILLED, type: '골라 주세요' })
    await expect(confirm(page)).toHaveCount(0)
    expect(server.calls()).toEqual(['classes', 'me', 'centers', 'class-types'])
    expect(reads).toBe(1)
    await openButton(page).click()
    await expect(summary(page).getByRole('button')).toHaveText(['수업 종류를 골라 주세요.'])
    await fill(page, { type: '그룹 필라테스' })
    fake.answers.open = fake.usual.open
    await openButton(page).click()
    await drawn(confirm(page))
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    // 다시 채운 값은 한 번만 쓴다.
    await move(page, `${CLASS_NEW}?date=2027-01-19`)
    await expectValues(page, { type: '골라 주세요', title: '', capacity: '' })
  })

  test('거절된 뒤 확인이 새 주소를 그리기 전에 끝나도 적던 값은 돌아온 화면이 받고, 나가면 남지 않는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = reject(403, 'ACCESS_DENIED')
    const holdAddress = await checkBeforeAddress(page)
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    const seen = await holdAddress()
    server.forget()
    await run(page).click()
    await expect(toast(page, '수업을 개설하지 않았어요. 수업 종류를 확인해 주세요.')).toBeVisible()
    await expect(page).toHaveURL(CLASS_NEW)
    await expectValues(page, FILLED)
    expect(await seen()).toEqual(STILL_CHECKING)
    expect(server.calls()).toEqual(['classes', 'me', 'centers', 'class-types'])

    await move(page, LIST)
    await leaveTo(page, schedule(page))
    await page.goBack()
    await expectValues(page, { title: '', instructor: '', capacity: '' })
  })

  test('권한을 잃었으면 첫 화면으로 가고, 적던 값을 남기지 않는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = reject(403, 'ACCESS_DENIED')
    await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: CLASS_NEW })
    await ask(page)
    server.always('centers', succeed<AdminCentersSuccess>([center('coach', ['schedule_read'])]))
    await run(page).click()
    await expect(page).toHaveURL(LIST)
    await expect(toast(page, '수업을 개설하지 않았어요')).toHaveCount(0)
    await expect(newLinks(page)).toHaveCount(0)
    // 다음에 로그인한 사람의 개설 화면에 앞 사람이 적던 값이 없다. 새로고침하면 어차피 사라지므로 이어서 로그인한다.
    await logOut(page)
    server.always('centers', succeed<AdminCentersSuccess>(HEAD.centers))
    server.use(HEAD)
    await loginId(page).fill('example-head')
    await password(page).fill(PASSWORD)
    await button(page, '로그인').click()
    await expect(newLinks(page).first()).toBeVisible()
    await move(page, CLASS_NEW)
    await expectValues(page, { title: '', instructor: '', capacity: '' })
  })

  test('그사이 센터가 정지됐으면 창 안에서 알리고, 입력을 남긴 채 개설을 막는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.answers.open = reject(409, 'STATE_CHANGED')
    await openAsHead(page, server, { path: CLASS_NEW })
    await ask(page)
    server.always('centers', succeed<AdminCentersSuccess>([{ ...HEAD.centers[0]!, centerStatus: 'suspended' }]))
    await run(page).click()
    await expect(confirm(page).getByRole('alert')).toHaveText(
      '그사이 센터가 정지됐어요개설하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 개설해 주세요.',
    )
    await look(page)
    await button(page, '돌아가기').click()
    await expectValues(page, FILLED)
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(openButton(page)).toHaveAccessibleDescription('센터 정지 중에는 조회만 할 수 있어요')
  })
})

// 화면의 시간대가 달라도 적은 시각은 한국 시간이다.
for (const timezoneId of ['America/Los_Angeles', 'Pacific/Kiritimati']) {
  test.describe(`PC의 시간대가 ${timezoneId}`, () => {
    test.use({ timezoneId })

    test('적은 시각과 채운 종료를 한국 시간으로 보내고, 지난 시각도 한국 시간으로 본다', async ({ page, server }) => {
      const fake = serveClassNew(server)
      await openAsHead(page, server, { path: `${CLASS_NEW}?copy=k9` })
      await fill(page, { startDate: '2027-01-12', startTime: '19:21' })
      await expectValues(page, { endDate: '2027-01-12', endTime: '20:11' })
      await openButton(page).click()
      await drawn(confirm(page))
      await expect(confirm(page)).toContainText('2027-01-12(화) 19:21 ~ 20:11')
      await expect(confirm(page).getByRole('alert')).toHaveCount(0)
      await confirm(page).getByRole('button', { name: '닫기' }).click()
      await fill(page, { startDate: '2027-03-14', startTime: '23:30' })
      await expectValues(page, { endDate: '2027-03-15', endTime: '00:20' })
      await openButton(page).click()
      await drawn(confirm(page))
      await run(page).click()
      await expect(page).toHaveURL(`${LIST}/made-class-1?date=2027-03-14&view=day`)
      expect(fake.sent()[0]).toMatchObject({ startsAt: '2027-03-14T23:30:00+09:00', endsAt: '2027-03-15T00:20:00+09:00' })
    })
  })
}

test.describe('역할과 정지', () => {
  test('앱 관리자는 정지 센터에서도 사유 없이 같은 값으로 개설한다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsAppAdminInCenter(page, server, { path: CLASS_NEW, suspended: true })
    await ask(page)
    await expect(confirm(page).getByLabel(/사유/)).toHaveCount(0)
    await run(page).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
    expect(Object.keys(fake.sent()[0]!).toSorted()).toEqual([
      'capacity', 'classTypeId', 'description', 'endsAt', 'instructorName', 'isVisible', 'requestId', 'startsAt', 'title', 'waitCapacity',
    ])
  })

  test('AW-21 new-suspended: 정지 센터의 직원은 진입 버튼과 개설이 막히고 이유가 읽힌다', async ({ page, server }) => {
    const why = '센터 정지 중에는 조회만 할 수 있어요'
    const fake = serveClassNew(server)
    await openAsHead(page, server, { path: `${LIST}?date=2027-01-15`, suspended: true })
    const list = page.getByRole('region', { name: '수업 일정' })
    await expect(list.getByText('이날은 수업이 없어요')).toBeVisible()
    // 수업이 없는 날의 버튼은 두지 않아 위쪽 하나뿐이다.
    await expect(list.getByRole('button', { name: '수업 개설' })).toHaveCount(1)
    await expect(newLinks(page)).toHaveCount(0)
    await expect(button(page, '수업 개설')).toHaveAttribute('aria-disabled', 'true')
    await expect(button(page, '수업 개설')).toHaveAccessibleDescription(why)
    await look(page, WIDTHS)

    await resize(page, 1440)
    await move(page, `${LIST}/k9`)
    await expect(button(page, '이 수업으로 새로 개설')).toHaveAccessibleDescription(why)
    await look(page)
    await resize(page, 768)
    await button(page, '더보기').click()
    const item = page.getByRole('dialog', { name: '수업 더보기' }).getByRole('button', { name: '이 수업으로 새로 개설' })
    await expect(item).toHaveAttribute('aria-disabled', 'true')
    await expect(item).toHaveAccessibleDescription(why)
    await item.click({ force: true })
    await expect(page).toHaveURL(`${LIST}/k9`)
    await page.keyboard.press('Escape')

    await resize(page, 1440)
    await move(page, `${CLASS_NEW}?copy=k9`)
    await fill(page, { startDate: '2027-01-19', startTime: '19:00' })
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(openButton(page)).toHaveAccessibleDescription(why)
    await look(page, WIDTHS)
    await field(page, '제목').press('Enter')
    await expect(confirm(page)).toHaveCount(0)
    expect(fake.sent()).toEqual([])
  })

  test('AW-21 new-denied: 수업 관리가 없는 코치에게는 진입 버튼이 하나도 없고 화면도 열리지 않는다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsCoach(page, server, ['schedule_read', 'roster_read'], { path: `${LIST}?date=2027-01-15` })
    await expect(page.getByText('이날은 수업이 없어요')).toBeVisible()
    await expect(page.getByText('수업 개설')).toHaveCount(0)
    for (const width of [1440, 768, 360]) {
      await resize(page, width)
      await move(page, `${LIST}/k9`)
      await expect(detailTitle(page)).toHaveText('리커버리 요가')
      await expect(page.getByText('새로 개설')).toHaveCount(0)
      await expect(button(page, '더보기')).toHaveCount(0)
    }
    server.forget()
    await move(page, `${CLASS_NEW}?copy=k9`)
    await expect(main(page)).toContainText('볼 수 없는 화면이에요')
    await look(page)
    expect(server.calls()).toEqual([])
  })
})

test.describe('진입 버튼', () => {
  test('AW-20 home, noclass: 일정 위와 수업이 없는 날에 있고, 주 보기에서는 날짜를 넘기지 않는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    await openAsCoach(page, server, ['schedule_read', 'class_manage'], { path: `${LIST}?date=2027-01-15` })
    await expect(newLinks(page)).toHaveCount(2)
    await look(page, EDGE_WIDTHS)
    await newLinks(page).last().click()
    await expect(page).toHaveURL(`${CLASS_NEW}?date=2027-01-15`)
    await move(page, `${LIST}?date=2027-01-15&view=week`)
    // 주소는 새 화면을 그리기 전에 바뀐다. 앞의 하루 보기에는 링크가 둘이다.
    await expect(newLinks(page)).toHaveCount(1)
    await newLinks(page).click()
    await expect(page).toHaveURL(CLASS_NEW)

    // 미노출·폐강을 숨겨 빈 날은 수업이 없는 날이 아니다.
    fake.lists.answers.list = succeed(classList([HIDDEN]))
    await move(page, `${LIST}?date=2027-01-12`)
    await page.getByLabel('미노출·폐강 숨기기').check()
    await expect(page.getByText('조건에 맞는 수업이 없어요')).toBeVisible()
    await expect(newLinks(page)).toHaveCount(1)
  })

  test('AW-22 more: 1280px보다 좁으면 더보기 안에 복사 개설과 폐강이 있고, 고르면 새 화면의 제목에 초점이 간다', async ({ page, server }) => {
    serveClassNew(server)
    await openAsHead(page, server, { path: `${LIST}/k9` })
    for (const width of [360, 768, 1279]) {
      await resize(page, width)
      await expect(page.getByRole('link', { name: '이 수업으로 새로 개설' })).toHaveCount(0)
      await button(page, '더보기').click()
      const menu = page.getByRole('dialog', { name: '수업 더보기' })
      await expect(menu).toHaveText('수정이 수업으로 새로 개설폐강')
      await look(page, [width])
      await page.keyboard.press('Escape')
      await expect(button(page, '더보기')).toBeFocused()
      // 수업 정보를 펼쳐도 그 안에는 같은 버튼이 없다.
      await button(page, /수업 정보/).click()
      const info = page.getByRole('complementary', { name: '수업 정보' })
      await expect(info).toBeVisible()
      await expect(info.getByText('이 수업으로 새로 개설')).toBeHidden()
      await button(page, /수업 정보/).click()
    }
    await resize(page, 1280)
    await expect(button(page, '더보기')).toHaveCount(0)
    await expect(page.getByRole('link', { name: '이 수업으로 새로 개설' })).toHaveCount(1)
    await resize(page, 360)
    await button(page, '더보기').click()
    await page.getByRole('link', { name: '이 수업으로 새로 개설' }).click()
    await expect(page).toHaveURL(`${CLASS_NEW}?copy=k9`)
    await expect(title(page)).toBeFocused()
    await expect(page.getByRole('dialog', { name: '수업 더보기' })).toHaveCount(0)
    await page.getByRole('link', { name: '수업 상세로' }).click()
    await expect(detailTitle(page)).toHaveText('리커버리 요가')
  })

  test('수업 정보를 읽지 못했으면 복사 개설을 보이지 않는다', async ({ page, server }) => {
    const fake = serveClassNew(server)
    fake.lists.answers.info = unavailable
    await openAsHead(page, server, { path: `${LIST}/k9` })
    await expect(page.getByText('명단은 계속 쓸 수 있어요.')).toBeVisible()
    await expect(page.getByText('새로 개설')).toHaveCount(0)
    // 폐강은 수업 정보가 없어도 할 수 있다.
    await resize(page, 768)
    await button(page, '더보기').click()
    await expect(page.getByRole('dialog', { name: '수업 더보기' })).toHaveText('폐강')
  })
})

test('개설 중에 나가 일정을 처음 읽는 사이 개설이 끝나면 새로 읽어 그 수업을 보이고, 개설 전의 일정이 늦게 와도 덮지 않는다', async ({ page, server }) => {
  const fake = serveClassNew(server)
  await openAsHead(page, server, { path: CLASS_NEW })
  await ask(page, { startDate: '2027-01-14' })
  const opening = server.hold('classes')
  await run(page).click()
  await opening.arrived
  // 서버는 개설하기 전에 일정을 읽었지만 답이 늦다. 개설과 요청 이름이 같아 조회가 온 것을 보고 개설을 푼다.
  const before = held(succeed<AdminClassListSuccess>(classList(WEEK)))
  server.next('classes', before.answer)
  await move(page, `${LIST}?date=2027-01-14`)
  await leaveTo(page, schedule(page), '처리 중인 일이 있어요')
  await expect(main(page)).toContainText('수업 일정을 불러오고 있어요')
  await expect.poll(() => server.bodies('classes').filter((body) => body === null)).toHaveLength(1)
  opening.release()
  const opened = main(page).getByRole('link', { name: FILLED.title })
  await expect(opened).toBeVisible()
  before.release()
  await page.waitForTimeout(300)
  await expect(opened).toBeVisible()
  expect(fake.sent()).toHaveLength(1)
})

test('센터를 바꾸면 종류를 만드는 동안 맡아 둔 입력도 버린다', async ({ page, server }) => {
  serveClassNew(server, [])
  await openAsAppAdminInCenter(page, server, { path: CLASS_NEW })
  await fill(page, { title: '첫 센터의 수업' })
  await form(page).getByRole('link', { name: '수업 종류 만들기' }).click()
  await expect(page).toHaveURL(`${TYPES_PATH}?from=class-new`)
  await button(page, /센터 전환$/).click()
  await page.getByRole('button', { name: /가상 센터 c2/ }).click()
  await leaveTo(page, schedule(page))
  await expect(page).toHaveURL('/centers/c2/classes')
  await move(page, '/centers/c2/classes/new')
  await expectValues(page, { title: '' })
})
