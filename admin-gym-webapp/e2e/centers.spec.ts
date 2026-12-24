import type { Page } from '@playwright/test'
import { disconnect, HEAD, reject, type FakeAuth } from './fake/auth'
import { enterFromList, MOCKUP_CENTERS, openSwitch, staffCenter } from './fake/centers'
import { logOut, move, watchFor } from './fake/frame'
import { button } from './fake/login'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsHead } from './fake/session'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

const [A, B] = [staffCenter('c1'), staffCenter('c2')]
const [GANGBYEON, , , , SUSPENDED, UNISSUED] = MOCKUP_CENTERS as [typeof A, ...(typeof A)[]] & typeof MOCKUP_CENTERS
const unavailable = reject(503, 'TEMPORARILY_UNAVAILABLE')
const accessDenied = reject(403, 'ACCESS_DENIED')

// 검색 칸의 읽어 주는 이름까지 본문의 글자에 들어간다.
const HEAD_TEXT = (count = '') => `센터 목록${count}센터 이름이나 주소로 찾기`
const LOADING = '센터 목록을 불러오고 있어요'
const FAILED = '센터 목록을 불러오지 못했어요잠시 뒤 다시 시도해 주세요.다시 시도'
const STALE = '새로 읽지 못했어요아래 내용은 최신이 아닐 수 있어요.다시 시도'
const NONE = '센터를 골라 주세요목록에서 고르면 여기에 상세가 보여요.'
const DENIED = '볼 수 없는 화면이에요지금 계정으로 쓸 수 있는 첫 화면으로 가 주세요.첫 화면으로 가기'

const main = (page: Page) => page.getByRole('main')
const list = (page: Page) => page.getByRole('region', { name: '센터 목록' })
const detail = (page: Page) => page.getByRole('region', { name: '센터 상세' })
const rows = (page: Page) => list(page).getByRole('listitem')
const title = (page: Page) => page.getByRole('heading', { name: '센터 목록', level: 1 })
const search = (page: Page) => page.getByRole('searchbox', { name: '센터 이름이나 주소로 찾기' })
const reload = (page: Page) => button(page, '센터 목록 다시 읽기')
const classes = (page: Page) => page.getByRole('heading', { name: '수업 일정' })
const banner = (page: Page) => page.getByRole('banner')
const saved = (page: Page) => page.evaluate(() => Object.entries(sessionStorage))

async function openList(page: Page, server: FakeAuth, centers = MOCKUP_CENTERS) {
  server.useCenters(centers)
  await openAsAppAdmin(page, server)
  await expect(title(page)).toBeVisible()
}

test('AW-70 none: 받은 센터를 순서대로 보이고 상세 자리에는 안내만 둔다', async ({ page, server }) => {
  await openList(page, server)
  await expect(rows(page)).toHaveText([
    '가상 강변 필라테스가상시 강변구 예시로 1운영 중최고 관리자 발급됨들어가기',
    '가상 바디밸런스 필라테스 앤 요가 스튜디오 중앙역점가상시 중앙구 예시대로 123, 예시빌딩 4층 401호운영 중최고 관리자 발급됨들어가기',
    '가상 새벽 요가가상시 북구 예시로 20운영 중최고 관리자 발급됨들어가기',
    '가상 새벽 요가가상시 남구 예시로 35, 2층운영 중최고 관리자 발급됨들어가기',
    '가상 온 필라테스가상시 동구 예시로 48정지최고 관리자 발급됨들어가기',
    '가상 움직임 연구소가상시 서구 예시로 7, 3층운영 중최고 관리자 미발급회원 앱에서 아직 검색되지 않아요들어가기',
    '가상 하루 요가가상시 중앙구 예시로 66운영 중최고 관리자 발급됨들어가기',
    '가상 힐링 스트레칭가상시 북구 예시로 90, 지하 1층운영 중최고 관리자 발급됨들어가기',
  ])
  await expect(list(page)).toContainText('센터 목록8곳')
  await expect(detail(page)).toHaveText(NONE)
  await expect(banner(page)).toHaveText('앱 관리자 모드들어간 센터가 없어요계정')
  // 센터 생성은 단계 7에서 켠다.
  await expect(page.getByText('센터 생성')).toHaveCount(0)
  await look(page, ALL_WIDTHS)
  expect(server.calls()).toEqual(['refresh', 'me', 'platformCenters'])
})

test('AW-70 none: 600px에서 카드가 줄로, 1024px에서 목록 하나가 목록과 상세로 바뀐다', async ({ page, server }) => {
  await openList(page, server)
  for (const [width, card, split, listWidth] of [
    [360, true, false, 360],
    [599, true, false, 599],
    [600, false, false, 600],
    [1023, false, false, 1023],
    [1024, false, true, 360],
    [1279, false, true, 360],
    [1280, false, true, 416],
  ] as const) {
    await page.setViewportSize({ width, height: 800 })
    const radius = await rows(page).first().evaluate((row) => getComputedStyle(row).borderRadius)
    expect(radius, `${width}px`).toBe(card ? '16px' : '0px')
    await expect(detail(page)).toHaveCount(split ? 1 : 0)
    expect((await list(page).boundingBox())!.width, `${width}px`).toBe(listWidth)
  }
})

test('AW-70 loading: 읽는 동안에는 빈 목록이라고 하지 않는다', async ({ page, server }) => {
  const held = server.hold('platformCenters')
  await openList(page, server)
  await held.arrived
  await expect(main(page)).toHaveText(HEAD_TEXT() + LOADING)
  await look(page, ALL_WIDTHS)
  held.release()
  await expect(rows(page)).toHaveCount(8)
})

test('AW-70 empty: 센터가 하나도 없다', async ({ page, server }) => {
  await openList(page, server, [])
  await expect(main(page)).toHaveText(`${HEAD_TEXT('0곳')}아직 센터가 없어요센터를 만들면 여기에 보여요.`)
  await look(page, ALL_WIDTHS)
})

for (const [name, answer] of [
  ['503', unavailable],
  ['500', reject(500, 'INTERNAL_ERROR')],
  ['응답 없음', disconnect],
] as const) {
  test(`AW-70 error: ${name}이면 저절로 다시 읽지 않고, 다시 시도로 읽는다`, async ({ page, server }) => {
    server.next('platformCenters', answer, answer)
    await openList(page, server)
    await expect(main(page)).toHaveText(HEAD_TEXT() + FAILED)
    if (name === '503') await look(page, ALL_WIDTHS)

    const held = server.hold('platformCenters')
    await button(page, '다시 시도').click()
    await held.arrived
    await expect(main(page)).toHaveText(HEAD_TEXT() + LOADING)
    await expect(title(page)).toBeFocused()
    held.release()
    await expect(main(page)).toHaveText(HEAD_TEXT() + FAILED)
    await button(page, '다시 시도').click()
    await expect(rows(page)).toHaveCount(8)
    expect(server.calls()).toEqual(['refresh', 'me', ...Array(3).fill('platformCenters')])
  })
}

test('AW-70 noresult: 이름과 주소로 거르고, 검색어를 서버나 주소로 보내지 않는다', async ({ page, server }) => {
  await openList(page, server)
  await search(page).fill('  새벽 ')
  await expect(rows(page)).toHaveCount(2)
  await expect(list(page)).toContainText('2곳')
  await search(page).fill('북구')
  await expect(rows(page)).toContainText(['가상 새벽 요가', '가상 힐링 스트레칭'])

  await search(page).fill('없는 센터')
  await expect(main(page)).toHaveText(
    `${HEAD_TEXT('0곳')}찾는 센터가 없어요이름이나 주소를 다시 확인해 주세요.검색 지우기${NONE}`,
  )
  await look(page, ALL_WIDTHS)
  await button(page, '검색 지우기').click()
  await expect(rows(page)).toHaveCount(8)
  await expect(search(page)).toHaveValue('')
  await expect(search(page)).toBeFocused()
  await expect(page).toHaveURL('/platform/centers')
  expect(server.calls()).toEqual(['refresh', 'me', 'platformCenters'])
})

test('AW-70 noresult: 영문은 대소문자를 가리지 않고 찾는다', async ({ page, server }) => {
  await openList(page, server, [staffCenter('c1', { name: '가상 Pilates 센터' }), B])
  await expect(rows(page)).toHaveCount(2)
  await search(page).fill('pILATES')
  await expect(rows(page)).toHaveCount(1)
})

test('AW-70 noresult: 한글을 이어 적는 동안에는 없다고 하지 않고, 완성된 글자에서 0.3초 멈추면 없다고 한다', async ({
  page,
  server,
}) => {
  await page.clock.install()
  await openList(page, server)
  await expect(rows(page)).toHaveCount(8)
  await page.clock.pauseAt(new Date(Date.now() + 60_000))
  await search(page).focus()
  const none = await watchFor(page, '찾는 센터가 없어요')
  const zero = await watchFor(page, '센터 목록0곳')
  const count = list(page).getByText(/^\d+곳$/)
  const keyboard = await page.context().newCDPSession(page)
  const compose = async (text: string, typed: string, places: string) => {
    await keyboard.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    await expect(search(page)).toHaveValue(typed)
    await expect(count).toHaveText(places)
  }
  const finish = (text: string) => keyboard.send('Input.insertText', { text })

  await compose('ㅅ', 'ㅅ', '8곳')
  await compose('새', '새', '2곳')
  await compose('샙', '샙', '2곳')
  await page.clock.runFor(250)
  await expect(count).toHaveText('2곳')
  await finish('새')
  await compose('벼', '새벼', '2곳')
  await compose('벽', '새벽', '2곳')
  await finish('벽')
  await expect(rows(page)).toHaveCount(2)
  await compose('ㅋ', '새벽ㅋ', '2곳')
  // 끝 글자가 낱자음이면 오래 멈춰도 앞의 결과를 둔다.
  await page.clock.runFor(2_000)
  await expect(count).toHaveText('2곳')
  expect(await none()).toBe(0)
  expect(await zero()).toBe(0)

  // 완성된 글자면 조합이 끝나지 않았어도 멈춘 뒤에 없다고 한다. 읽어 주는 건수도 함께 바뀐다.
  await compose('코', '새벽코', '2곳')
  await page.clock.runFor(290)
  await expect(count).toHaveText('2곳')
  await page.clock.runFor(20)
  await expect(count).toHaveText('0곳')
  await expect(list(page)).toContainText('찾는 센터가 없어요')
  await compose('콬', '새벽콬', '0곳')
  await finish('콬')
  await expect(count).toHaveText('0곳')
})

test('AW-70 noresult: 한글을 조합하는 동안 목록이 오면 지금 글자로 거르고, 결과가 없는 글자면 앞의 결과를 둔다', async ({
  page,
  server,
}) => {
  await page.clock.install()
  const held = server.hold('platformCenters')
  await openList(page, server)
  await held.arrived
  await search(page).focus()
  const keyboard = await page.context().newCDPSession(page)
  const compose = (text: string) =>
    keyboard.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
  await compose('온')
  await expect(search(page)).toHaveValue('온')
  held.release()
  await expect(list(page)).toContainText('센터 목록1곳')
  await expect(rows(page)).toHaveCount(1)
  await page.clock.pauseAt(new Date(Date.now() + 60_000))
  await compose('옩')
  await expect(search(page)).toHaveValue('옩')
  await expect(list(page)).toContainText('센터 목록1곳')
  await keyboard.send('Input.insertText', { text: '옩' })
  await expect(list(page)).toContainText('센터 목록0곳')
})

test('AW-70 stale: 다시 읽지 못하면 목록을 두고 알리고, 다시 읽을 때까지 들어가지 못한다', async ({ page, server }) => {
  await openList(page, server)
  await expect(rows(page)).toHaveCount(8)
  server.next('platformCenters', unavailable, disconnect)
  const held = server.hold('platformCenters')
  await reload(page).click()
  await held.arrived
  // 읽는 동안에는 앞의 목록이 흐리고 누를 수 없다. 또 눌러도 하나만 간다.
  await expect(list(page).getByRole('list', { includeHidden: true })).toHaveAttribute('inert')
  await expect(list(page).getByRole('status')).toHaveText(LOADING)
  await reload(page).click()
  held.release()

  await expect(page.getByRole('alert')).toHaveText(STALE)
  await expect(rows(page)).toHaveCount(8)
  await expect(reload(page)).toBeFocused()
  const enter = rows(page).first().getByRole('button')
  await expect(enter).toHaveAttribute('aria-disabled', 'true')
  await expect(enter).toHaveAccessibleDescription(/새로 읽지 못했어요/)
  await enter.click({ force: true })
  await expect(page).toHaveURL('/platform/centers')
  await look(page, ALL_WIDTHS)

  await button(page, '다시 시도').click()
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('alert')).toHaveText(STALE)
  await button(page, '다시 시도').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await enter.click()
  await expect(page).toHaveURL('/centers/c1/classes')
  expect(server.calls()).toEqual(['refresh', 'me', ...Array(4).fill('platformCenters')])
})

test('AW-70 센터 100곳: 넘치지 않고 끝까지 내려가 들어갈 수 있다', async ({ page, server }) => {
  const centers = Array.from({ length: 100 }, (_, index) =>
    staffCenter(`c${index + 1}`, index % 2 ? {} : { name: '가상'.repeat(30), address: `가상시 ${'예시로'.repeat(40)} ${index}` }),
  )
  await openList(page, server, centers)
  await expect(rows(page)).toHaveCount(100)
  await look(page, [360, 1024])
  // PC에서는 목록만 스크롤하고 화면 틀은 그대로다.
  await rows(page).last().scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await expect(banner(page)).toBeInViewport()
  await enterFromList(page, centers.at(-1)!)
  await expect(page).toHaveURL('/centers/c100/classes')

  const menu = await openSwitch(page, centers.at(-1)!)
  await expect(menu.getByRole('listitem')).toHaveCount(100)
  await look(page, [360, 1024])
})

test('AW-70 home: 들어가면 그 센터의 수업 일정이 열리고 센터 ID 하나만 남긴다', async ({ page, server }) => {
  await openList(page, server)
  await search(page).fill('강변')
  const denied = await watchFor(page, '볼 수 없는')
  await enterFromList(page, GANGBYEON)
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(classes(page)).toBeFocused()
  await expect(banner(page)).toHaveText('앱 관리자 모드가상 강변 필라테스계정')
  expect(await saved(page)).toEqual([['gym-admin-center', 'c1']])
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  expect(await denied()).toBe(0)
})

for (const [name, center, bannerText] of [
  ['정지', SUSPENDED!, '앱 관리자 모드가상 온 필라테스정지계정'],
  ['최고 관리자 미발급', UNISSUED!, '앱 관리자 모드가상 움직임 연구소계정'],
] as const) {
  test(`AW-70 home: ${name} 센터에도 들어갈 수 있다`, async ({ page, server }) => {
    await openList(page, server)
    await enterFromList(page, center)
    await expect(page).toHaveURL(`/centers/${center.centerId}/classes`)
    await expect(banner(page)).toHaveText(bannerText)
  })
}

test('AW-02 센터 전환: 이름과 주소로 고르고, 볼 수 없는 화면을 거치지 않고 옮겨 간다', async ({ page, server }) => {
  await openList(page, server)
  await enterFromList(page, GANGBYEON)
  const held = server.hold('platformCenters')
  const menu = await openSwitch(page, GANGBYEON)
  await held.arrived
  held.release()
  await expect(menu.getByRole('listitem')).toHaveText(MOCKUP_CENTERS.map(({ name, address }) => name + address))
  await expect(menu.locator('[aria-current]')).toHaveText('가상 강변 필라테스가상시 강변구 예시로 1')
  await look(page, ALL_WIDTHS)

  const denied = await watchFor(page, '볼 수 없는')
  await menu.getByRole('button', { name: '가상 새벽 요가 가상시 남구' }).click()
  await expect(page).toHaveURL('/centers/c4/classes')
  await expect(menu).toHaveCount(0)
  await expect(classes(page)).toBeFocused()
  await expect(banner(page)).toHaveText('앱 관리자 모드가상 새벽 요가계정')
  expect(await saved(page)).toEqual([['gym-admin-center', 'c4']])
  expect(await denied()).toBe(0)
})

test('AW-02 센터 전환: 목록을 새로 읽으면 상단 바의 정지 표시도 맞춘다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server)
  await expect(banner(page)).toHaveText('앱 관리자 모드가상 센터 c1계정')
  server.useCenters([{ ...A, centerStatus: 'suspended' }, B])
  await openSwitch(page, A)
  await expect(banner(page)).toContainText('가상 센터 c1정지')
})

test('AW-02 센터 전환: 목록을 처음 읽는 중, 실패, 다시 읽기 실패를 펼친 목록 안에서 알린다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server)
  // 새로고침해 앞서 읽은 목록 없이 연다.
  await page.reload()
  await expect(classes(page)).toBeVisible()
  await page.evaluate(
    async (query) => ((await import(query)) as typeof import('../src/lib/query')).queryClient.clear(),
    '/src/lib/query.ts',
  )
  server.next('platformCenters', unavailable)
  const held = server.hold('platformCenters')
  const menu = await openSwitch(page, A)
  await held.arrived
  await expect(menu).toHaveText(`센터 목록으로 돌아가기${LOADING}`)
  held.release()
  await expect(menu).toHaveText(`센터 목록으로 돌아가기${FAILED}`)
  await look(page)
  await button(page, '다시 시도').click()
  await expect(menu.getByRole('listitem')).toHaveCount(2)
  await expect(menu.getByRole('link')).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(button(page, '가상 센터 c1, 센터 전환')).toBeFocused()
  server.next('platformCenters', disconnect)
  await openSwitch(page, A)
  await expect(menu.getByRole('alert')).toHaveText(STALE)
  await menu.getByRole('button', { name: B.name }).click({ force: true })
  await expect(page).toHaveURL('/centers/c1/classes')
  await look(page)
})

test('AW-02 센터 목록으로 돌아가기: 고른 센터를 지우고, 뒤로 가도 그 센터가 다시 열리지 않는다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server)
  const menu = await openSwitch(page, A)
  await menu.getByRole('link', { name: '센터 목록으로 돌아가기' }).click()
  await expect(page).toHaveURL('/platform/centers')
  await expect(title(page)).toBeFocused()
  await expect(banner(page)).toContainText('들어간 센터가 없어요')
  expect(await saved(page)).toEqual([])
  await page.goBack()
  await expect(main(page)).toHaveText(DENIED)
  await page.getByRole('link', { name: '첫 화면으로 가기' }).click()
  await expect(rows(page)).toHaveCount(2)
})

test('AW-70 뒤로 가기로 목록에 와도 센터에서 나온 것이다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server)
  await page.goBack()
  await expect(title(page)).toBeFocused()
  expect(await saved(page)).toEqual([])
})

/** 캐시에 남은 센터 조회의 키 */
const centerQueries = (page: Page) =>
  page.evaluate(async (query) => {
    const { queryClient } = (await import(query)) as typeof import('../src/lib/query')
    return queryClient.getQueryCache().findAll({ queryKey: ['center'] }).map(({ queryKey }) => queryKey)
  }, '/src/lib/query.ts')

/** "아직 열지 않은 메뉴" 자리에 센터를 조회하는 화면을 끼운다. 화면을 열기 전에 부른다. */
async function readCenterInScreens(page: Page) {
  await page.route('**/src/app/NotOpenPage.tsx*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: "export { NotOpenPage } from '/e2e/fake/CenterReadPage.tsx'" }),
  )
}

test('센터 전환: A → B → A로 돌아와도 앞 센터의 늦은 응답과 적던 입력이 보이지 않는다', async ({ page, server }) => {
  await readCenterInScreens(page)
  server.useCenters([A, B])
  await openAsAppAdmin(page, server)
  const answer = page.locator('output')
  const memo = page.getByLabel('메모')

  const firstA = server.hold('class-types')
  await enterFromList(page, A)
  await firstA.arrived
  await expect(answer).toHaveText('읽는 중')
  await memo.fill('A에서 적은 글')

  const firstB = server.hold('class-types')
  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await firstB.arrived
  await expect(memo).toHaveValue('')
  firstA.release()
  await page.waitForResponse('**/centers/c1/class-types')
  await expect(answer).toHaveText('읽는 중')
  firstB.release()
  await expect(answer).toHaveText(/^c2의 응답/)

  // 두 번째 A의 응답은 붙들고 첫 A처럼 먼저 떠난 요청의 응답만 보낸다.
  const again = server.hold('class-types')
  await (await openSwitch(page, B)).getByRole('button', { name: A.name }).click()
  await again.arrived
  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await expect(answer).toHaveText(/^c2의 응답/)
  const last = server.hold('class-types')
  await (await openSwitch(page, B)).getByRole('button', { name: A.name }).click()
  await last.arrived
  const late = page.waitForResponse('**/centers/c1/class-types')
  again.release()
  await late
  await expect(answer).toHaveText('읽는 중')
  last.release()
  await expect(answer).toHaveText(/^c1의 응답/)

  // 캐시에도 지금 전환 번호의 조회만 남는다. 대기 건수는 틀이 읽는다.
  expect(await centerQueries(page)).toEqual([
    ['center', 1, 5, 'c1', 'pendingCount'],
    ['center', 1, 5, 'c1', 'classTypes', '수업 일정', 1],
  ])
})

test('센터 전환: B로 옮긴 뒤 A의 403이 와도 B에 머문다', async ({ page, server }) => {
  await readCenterInScreens(page)
  server.useCenters([A, B])
  await openAsAppAdmin(page, server)
  const held = server.hold('class-types')
  await enterFromList(page, A)
  await held.arrived
  await (await openSwitch(page, A)).getByRole('button', { name: B.name }).click()
  await expect(page.locator('output')).toHaveText(/^c2의 응답/)
  await page.getByLabel('메모').fill('B에서 적은 글')

  server.forget()
  server.next('class-types', accessDenied)
  const late = page.waitForResponse('**/centers/c1/class-types')
  held.release()
  await (await late).finished()
  // 화면을 한 번 더 옮겨 읽을 때까지 다시 확인하는 호출이 없어야 한다.
  await expect(page.getByLabel('메모')).toHaveValue('B에서 적은 글')
  await move(page, '/centers/c2/members')
  await expect(page.getByRole('heading', { name: '회원 목록' })).toBeVisible()
  await expect(page.locator('output')).toHaveText(/^c2의 응답/)
  await expect(page).toHaveURL('/centers/c2/members')
  expect(server.calls()).toEqual(['class-types'])
})

test('센터 전환: A의 조회가 갱신을 기다리는 사이 B로 옮기면 A를 다시 보내지 않는다', async ({ page, server }) => {
  await readCenterInScreens(page)
  server.useCenters([A, B])
  await openAsAppAdmin(page, server)
  const heldA = server.hold('class-types')
  await enterFromList(page, A)
  await heldA.arrived
  const menu = await openSwitch(page, A)
  await expect(menu.getByRole('list')).not.toHaveAttribute('inert')

  server.expireTokens()
  const refresh = server.hold('refresh')
  heldA.release()
  await refresh.arrived
  const heldB = server.hold('class-types')
  await menu.getByRole('button', { name: B.name }).click()
  await heldB.arrived
  heldB.release()
  refresh.release()
  await expect(page.locator('output')).toHaveText(/^c2의 응답/)
  // A의 401, B의 401, 갱신한 뒤의 B
  expect(server.bodies('class-types')).toHaveLength(3)
})

test('새로고침: 보던 센터를 이어 가고, 목록을 읽는 동안 막힌 화면이나 센터 화면을 미리 보이지 않는다', async ({
  page,
  server,
}) => {
  await readCenterInScreens(page)
  await openAsAppAdmin(page, server)
  await enterFromList(page, A)
  await expect(page.locator('output')).toHaveText(/^c1의 응답/)
  await move(page, '/centers/c1/members')
  await expect.poll(server.calls).toHaveLength(5)
  server.forget()

  const held = server.hold('platformCenters')
  await page.reload()
  await held.arrived
  await expect(main(page)).toHaveText(LOADING)
  await expect(banner(page)).toHaveText('관리자 웹계정')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await look(page, ALL_WIDTHS)
  const denied = await watchFor(page, '볼 수 없는')
  held.release()
  await expect(page.locator('output')).toHaveText(/^c1의 응답/)
  await expect(page).toHaveURL('/centers/c1/members')
  await expect(banner(page)).toContainText('가상 센터 c1')
  expect(await denied()).toBe(0)
  expect(server.calls()).toEqual(['refresh', 'me', 'platformCenters', 'class-types'])
})

test('새로고침: 목록을 읽지 못하면 막힌 것으로 단정하지 않고 다시 시도하게 한다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server)
  server.next('platformCenters', unavailable, disconnect)
  await page.reload()
  await expect(main(page)).toHaveText(FAILED)
  await expect(page).toHaveURL('/centers/c1/classes')
  await look(page, ALL_WIDTHS)
  await button(page, '다시 시도').click()
  await expect(main(page)).toBeFocused()
  await expect(main(page)).toHaveText(FAILED)
  await button(page, '다시 시도').click()
  await expect(classes(page)).toBeFocused()
  expect(await saved(page)).toEqual([['gym-admin-center', 'c1']])
})

test('denied: 새로고침했는데 저장한 센터가 목록에 없으면 안내만 보인다', async ({ page, server }) => {
  await readCenterInScreens(page)
  await openAsAppAdmin(page, server)
  await enterFromList(page, A)
  await expect(page.locator('output')).toHaveText(/^c1의 응답/)
  server.forget()
  server.useCenters([B])
  await page.reload()
  await expect(main(page)).toHaveText(DENIED)
  await expect(page).toHaveURL('/centers/c1/classes')
  expect(await saved(page)).toEqual([])
  expect(server.calls()).toEqual(['refresh', 'me', 'platformCenters'])
})

test('denied: 저장한 센터와 다른 센터의 주소를 열면 안내만 보이고 센터를 조회하지 않는다', async ({ page, server }) => {
  await readCenterInScreens(page)
  await openAsAppAdmin(page, server)
  await enterFromList(page, A)
  await expect(page.locator('output')).toHaveText(/^c1의 응답/)
  server.forget()
  await page.goto('/centers/c2/classes')
  await expect(main(page)).toHaveText(DENIED)
  await expect(banner(page)).toContainText('들어간 센터가 없어요')
  expect(server.calls()).toEqual(['refresh', 'me'])
  await page.getByRole('link', { name: '첫 화면으로 가기' }).click()
  await expect(rows(page)).toHaveCount(2)
  expect(await saved(page)).toEqual([])
})

test('로그아웃하거나 세션이 끝나면 저장한 센터 ID를 지운다', async ({ page, server }) => {
  await openAsAppAdminInCenter(page, server)
  await logOut(page)
  await expect(page).toHaveURL('/login')
  expect(await saved(page)).toEqual([])

  await openAsAppAdminInCenter(page, server)
  server.endSession()
  await openSwitch(page, A)
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toContainText('로그인이 끝났어요')
  expect(await saved(page)).toEqual([])
})

test('AW-70 403: 본인을 다시 확인하고 목록부터 다시 연다. 그래도 거절되면 되풀이하지 않는다', async ({ page, server }) => {
  server.next('platformCenters', accessDenied)
  await openList(page, server)
  await expect(rows(page)).toHaveCount(8)
  expect(server.calls()).toEqual(['refresh', 'me', 'platformCenters', 'me', 'platformCenters'])

  server.forget()
  server.next('platformCenters', accessDenied, accessDenied, accessDenied)
  await reload(page).click()
  await expect(main(page)).toHaveText(HEAD_TEXT() + FAILED)
  await button(page, '다시 시도').click()
  await expect(main(page)).toHaveText(HEAD_TEXT() + FAILED)
  expect(server.calls()).toEqual(['platformCenters', 'me', 'platformCenters', 'platformCenters'])
})

test('AW-70 403: 앱 관리자가 아니게 됐으면 그 계정의 첫 화면으로 간다', async ({ page, server }) => {
  await openList(page, server)
  await expect(rows(page)).toHaveCount(8)
  server.signIn(HEAD)
  await reload(page).click()
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(banner(page)).toHaveText('가상 센터 c1계정')
})

test('403: 떠난 화면의 늦은 거절은 그 자료만 지우고, 지금 화면과 적던 입력은 그대로 둔다', async ({ page, server }) => {
  await readCenterInScreens(page)
  await openAsHead(page, server)
  const answer = page.locator('output')
  const memo = page.getByLabel('메모')
  await expect(answer).toHaveText(/^c1의 응답/)
  const held = server.hold('class-types')
  await move(page, '/centers/c1/members')
  await held.arrived
  await move(page, '/centers/c1/notices/new')
  await expect(answer).toHaveText(/^c1의 응답/)
  await memo.fill('쓰던 공지')

  server.forget()
  server.next('class-types', accessDenied)
  held.release()
  await expect.poll(() => centerQueries(page)).toEqual([
    ['center', 1, 0, 'c1', 'pendingCount'],
    ['center', 1, 0, 'c1', 'classTypes', '공지 작성', 1],
  ])
  await expect(memo).toHaveValue('쓰던 공지')
  await expect(page).toHaveURL('/centers/c1/notices/new')
  expect(server.calls()).toEqual([])

  // 그 화면을 다시 열어 또 거절되면 그때 확인하고 첫 화면으로 간다.
  server.next('class-types', accessDenied)
  await move(page, '/centers/c1/members')
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(answer).toHaveText(/^c1의 응답/)
  expect(server.calls()).toEqual(['class-types', 'me', 'centers', 'class-types'])
})

test('403: 한 화면의 조회 셋이 거절돼도 확인은 한 번이고, 다시 들어가 또 거절되면 되풀이하지 않는다', async ({
  page,
  server,
}) => {
  await readCenterInScreens(page)
  await openAsHead(page, server)
  const answer = page.locator('output')
  await expect(answer).toHaveText(/^c1의 응답/)
  server.forget()
  // 하나는 첫 화면으로 돌아온 뒤에야 거절된다.
  const held = server.hold('class-types')
  server.next('class-types', accessDenied, accessDenied)
  await move(page, '/centers/c1/dashboard')
  await held.arrived
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect(answer).toHaveText(/^c1의 응답/)
  server.next('class-types', accessDenied)
  const late = page.waitForResponse('**/centers/c1/class-types')
  held.release()
  await (await late).finished()

  server.next('class-types', accessDenied, accessDenied, accessDenied)
  await move(page, '/centers/c1/dashboard')
  await expect(answer).toHaveText('실패실패실패')
  await expect(page).toHaveURL('/centers/c1/dashboard')
  const reads = (count: number) => Array<string>(count).fill('class-types')
  expect(server.calls()).toEqual([...reads(3), 'me', 'centers', ...reads(1), ...reads(3)])
})

test('403: 다시 확인하기 전에 보낸 조회의 늦은 거절은 새로 읽은 화면에 영향을 주지 않는다', async ({ page, server }) => {
  await readCenterInScreens(page)
  await openAsHead(page, server)
  const answer = page.locator('output')
  const heading = page.getByRole('heading', { name: '대시보드' })
  await expect(answer).toHaveText(/^c1의 응답/)
  const held = server.hold('class-types')
  server.next('class-types', accessDenied, accessDenied)
  await move(page, '/centers/c1/dashboard')
  await held.arrived
  await expect(page).toHaveURL('/centers/c1/classes')
  await move(page, '/centers/c1/dashboard')
  await expect(heading).toBeVisible()
  await expect(answer).toHaveText(/^(c1의 응답 \d+){3}$/)
  server.next('class-types', accessDenied)
  const late = page.waitForResponse('**/centers/c1/class-types')
  held.release()
  await (await late).finished()
  await expect(answer).toHaveText(/^(c1의 응답 \d+){3}$/)

  // 늦게 거절된 것과 같은 조회(첫째)만 다음에 거절돼도 처음처럼 다시 확인한다.
  await move(page, '/centers/c1/members')
  await expect(heading).toHaveCount(0)
  await expect(answer).toHaveText(/^c1의 응답/)
  server.forget()
  server.next('class-types', accessDenied)
  await move(page, '/centers/c1/dashboard')
  await expect(page).toHaveURL('/centers/c1/classes')
  await expect.poll(() => server.calls().filter((name) => name === 'me')).toHaveLength(1)
})

test('SplitView: 상세 주소에서는 1024px보다 좁으면 상세만 보인다', async ({ page, server }) => {
  // 상세 화면이 아직 없어 목록 화면이 상세를 연 것처럼 바꿔 본다.
  await page.route('**/src/features/platform/centers/CentersPage.tsx*', async (route) => {
    const response = await route.fetch()
    const code = await response.text()
    await route.fulfill({ response, body: code.replace('detailOpen: false', 'detailOpen: true') })
  })
  server.signIn({ ...HEAD, isAppAdmin: true, centers: [] })
  await page.goto('/platform/centers')
  for (const [width, both] of [
    [360, false],
    [1023, false],
    [1024, true],
  ] as const) {
    await page.setViewportSize({ width, height: 800 })
    await expect(detail(page)).toHaveText(NONE)
    await expect(list(page)).toHaveCount(both ? 1 : 0)
  }
})
