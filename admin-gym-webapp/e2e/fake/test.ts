import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { fakeAuth, type FakeAuth } from './auth'

/**
 * 앱이 콘솔에 찍은 것만 모은다. 거절된 요청과 [DOM] 안내는 Chrome이, 나머지 둘은 개발 서버와 React가 적는다.
 * [DOM] 안내는 필수 변경 화면에 아이디 칸이 없다는 것이다. 임시 세션은 아이디를 조회할 수 없다.
 */
export function watchConsole(page: Page): string[] {
  const problems: string[] = []
  const notices = ['Failed to load resource', '[DOM] Password forms should have', '[vite]', '%cDownload the React DevTools']
  page.on('console', (message) => {
    const text = message.text()
    if (!notices.some((notice) => text.startsWith(notice))) problems.push(text)
  })
  page.on('pageerror', (error) => problems.push(error.message))
  return problems
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[\w-]+$/
/** 이 주소에만 둘 수 있는 것 */
const QUERIES: { address: RegExp; allowed: Record<string, RegExp> }[] = [
  // 수업 일정, 수업 상세, 수업 수정: 고른 날짜와 보기
  { address: /^\/centers\/[^/]+\/classes(\/(?!new$)[^/]+(\/edit)?)?$/, allowed: { date: DATE, view: /^(day|week)$/ } },
  // 수업 개설: 고른 날짜, 복사할 수업, 템플릿, 만든 종류
  { address: /^\/centers\/[^/]+\/classes\/new$/, allowed: { date: DATE, copy: ID, template: ID, type: ID } },
  // 수업 종류: 수업 개설에서 왔다는 표시와 돌려줄 개설의 조건
  { address: /^\/centers\/[^/]+\/class-types$/, allowed: { from: /^class-new$/, date: DATE, copy: ID, template: ID } },
  // 최고 관리자 계정 생성: 센터 상세에서 고른 센터
  { address: /^\/platform\/accounts\/new$/, allowed: { centerId: ID } },
]

/** 주소에서 허용한 것을 뺀 나머지 조회 문자열과 # 뒤의 글자 */
function leftInAddress(address: string) {
  const { pathname, searchParams, hash } = new URL(address)
  const query = QUERIES.find(({ address }) => address.test(pathname))
  for (const [key, allowed] of Object.entries(query?.allowed ?? {})) {
    const values = searchParams.getAll(key)
    if (values.length === 1 && allowed.test(values[0]!)) searchParams.delete(key)
  }
  return searchParams.toString() + hash
}

/**
 * 저장소, 화면이 읽을 수 있는 쿠키, 주소의 조회 문자열에 아무것도 남지 않았는지 본다.
 * 센터 주소에 있을 때만 앱 관리자가 고른 센터의 ID 하나가 sessionStorage에 있을 수 있다.
 * 로그인한 적이 있으면 localStorage에 로그인할 때마다 바뀌는 0과 1 사이의 수 하나가 있다(login-mark.ts).
 * 주소의 조회 문자열에는 QUERIES에 적은 것만 있을 수 있다.
 */
export async function expectNothingStored(page: Page) {
  const [address, ...stored] = await page.evaluate(() => [
    location.href,
    Object.entries(localStorage).filter(
      ([key, value]) => !(key === 'gym-admin-login' && /^(0(\.\d+)?|\d(\.\d+)?e-[1-9]\d*)$/.test(value)),
    ),
    Object.entries(sessionStorage).filter(
      ([key, value]) =>
        !(key === 'gym-admin-center' && /^c\d+$/.test(value) && location.pathname.startsWith('/centers/')),
    ),
    document.cookie,
    JSON.stringify(history.state?.usr ?? null),
  ])
  expect([...stored, leftInAddress(address as string)]).toEqual([[], [], '', 'null', ''])
}

/** 다른 시험이 제목으로 찾는 업무 화면 */
const SCREEN_NAMES: Record<string, string> = {
  MembersPage: '회원 목록',
  RequestsPage: '등록 신청',
  CoachesPage: '코치 목록',
  SchedulePage: '수업 일정',
  ClassTypesPage: '수업 종류',
  TemplatesPage: '수업 템플릿',
  TemplateFormPage: '템플릿 등록',
  ClassNewPage: '수업 개설',
  PassNewPage: '수강권 등록',
  PassDetailPage: '수강권 상세',
  NoticesPage: '공지 목록',
  NoticeFormPage: '공지 작성',
  NoticeEditPage: '공지 수정',
  BookingRulesPage: '예약 규칙 설정',
  DashboardPage: '대시보드',
  HistoryPage: '처리 이력',
  RecordsPage: '로그인 및 활동 기록',
}

/**
 * 센터의 업무 화면(features/업무/이름Page.tsx)을 "아직 열지 않은 메뉴" 자리로 바꾼다.
 * 로그인, 틀, 접근, 센터 전환의 시험이 업무 화면의 모양과 조회에 매이지 않게 한다.
 */
export async function hideWorkScreens(context: BrowserContext) {
  await context.route(/\/src\/features\/(?!auth\/|platform\/)[^?]*Page\.tsx/, (route) => {
    const component = /(\w+)\.tsx/.exec(new URL(route.request().url()).pathname)![1]!
    const name = JSON.stringify(SCREEN_NAMES[component] ?? component)
    return route.fulfill({
      contentType: 'text/javascript',
      body: `import { NotOpenPage } from '/src/app/NotOpenPage.tsx'\nexport const ${component} = () => NotOpenPage({ name: ${name} })`,
    })
  })
}

type Fixtures = {
  server: FakeAuth
  /** 업무 화면의 시험은 파일 위쪽에 test.use({ workScreens: true })를 두어 진짜 화면을 본다. */
  workScreens: boolean
  /** 일부러 화면을 멈추는 시험이 콘솔에 나와야 하는 것을 적는다. 그 밖의 것은 그대로 실패한다. */
  expectedLogs: RegExp | null
}

/** 가짜 로그인 서버와 함께 여는 화면. 시험이 끝나면 답을 정하지 않은 조회와 콘솔, 저장소에 남은 것이 없는지 본다. */
export const test = base.extend<Fixtures>({
  workScreens: [false, { option: true }],
  expectedLogs: [null, { option: true }],
  server: async ({ context }, provide) => provide(await fakeAuth(context)),
  page: async ({ page, server, workScreens, expectedLogs }, provide) => {
    if (!workScreens) await hideWorkScreens(page.context())
    const problems = watchConsole(page)
    await provide(page)
    expect(server.unknown, '가짜 서버에 답을 정하지 않은 요청').toEqual([])
    expect(problems.filter((problem) => !expectedLogs?.test(problem))).toEqual([])
    await expectNothingStored(page)
  },
})

export { expect }

const HEIGHTS: Record<number, number> = { 360: 760, 768: 1024, 1024: 768, 1440: 900 }

/** 지금 상태를 폭마다 본다. 화면도 그 안에서 스크롤하는 자리도 가로로 넘치지 않고, 누르는 영역이 44px 이상이고, axe 위반이 없어야 한다. */
export async function look(page: Page, widths = [360, 1440]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: HEIGHTS[width] ?? 800 })
    const found = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth
      const boxes = [...document.querySelectorAll('body *')]
        .filter((element) => element.checkVisibility() && !element.closest('.sr-only, svg'))
        .map((element) => ({ element, box: element.getBoundingClientRect() }))
      // 줄 전체를 덮는 링크처럼 ::after로 누르는 영역을 넓힌 것은 그 높이로 본다.
      const touchHeight = (element: Element, box: DOMRect) => {
        const after = getComputedStyle(element, '::after')
        return after.position === 'absolute' ? Math.max(box.height, parseFloat(after.height) || 0) : box.height
      }
      const describe = ({ element }: { element: Element }) => `${element.tagName} ${element.textContent}`
      return {
        overflow: document.documentElement.scrollWidth - limit,
        outside: boxes.filter(({ box }) => box.left < -0.5 || box.right > limit + 0.5).map(describe),
        // PC의 목록과 상세처럼 따로 스크롤하는 자리는 안에서 넘쳐도 화면 밖으로 나가지 않는다.
        sideways: boxes
          .filter(({ element }) => /auto|scroll/.test(getComputedStyle(element).overflowX) && element.scrollWidth > element.clientWidth)
          .map(describe),
        small: boxes
          .filter(({ element, box }) => element.matches('button, input, a') && touchHeight(element, box) < 44)
          .map(describe),
      }
    })
    expect(found, `${width}px`).toEqual({ overflow: 0, outside: [], sideways: [], small: [] })
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]), `${width}px axe`).toEqual([])
  }
}

export const ALL_WIDTHS = [360, 768, 1024, 1440]

type StatePlace = {
  /** 안내가 든 흰 판의 높이와, 그 판이 본문에서 쓸 수 있는 폭에 못 미치는 만큼. 바탕이 없으면 null이다. */
  plate: { height: number; narrower: number } | null
  /** 안내의 가운데가 화면 위에서 어디쯤인지. 0은 맨 위, 1은 맨 아래다. */
  at: number
}

/** 읽는 중이나 오류의 안내가 폭마다 어디에 놓이는지 재고 화면의 크기를 되돌린다. */
async function placeOfState(page: Page, text: string): Promise<Record<360 | 768 | 1440, StatePlace>> {
  const before = page.viewportSize()!
  const places: Record<number, StatePlace> = {}
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: HEIGHTS[width]! })
    places[width] = await page.getByRole('main').getByText(text, { exact: true }).evaluate((line) => {
      const pane = line.closest('section')!
      const { paddingLeft, paddingRight } = getComputedStyle(pane)
      const room = pane.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
      let plate: Element | null = line
      while (plate && plate !== pane && getComputedStyle(plate).backgroundColor === 'rgba(0, 0, 0, 0)') plate = plate.parentElement
      const box = plate && plate !== pane ? plate.getBoundingClientRect() : null
      const { top, height } = line.parentElement!.getBoundingClientRect()
      return {
        plate: box && { height: box.height, narrower: Math.round(room - box.width) },
        at: (top + height / 2) / window.innerHeight,
      }
    })
  }
  await page.setViewportSize(before)
  return places as Record<360 | 768 | 1440, StatePlace>
}

/** 폼 대신 보이는 안내는 어느 폭에서나 본문의 폭을 다 쓰는 흰 판 위에 있다. */
export async function expectOnPlate(page: Page, text: string) {
  for (const [width, { plate }] of Object.entries(await placeOfState(page, text))) {
    expect(plate, `${width}px의 "${text}"`).toEqual({ height: plate?.height, narrower: 0 })
  }
}

/** 상세 대신 보이는 안내는 PC에서만 가운데에 있다. 좁으면 위쪽에 있고, 휴대폰에서는 제 높이만큼만 흰 판이다. */
export async function expectDetailState(page: Page, text: string) {
  const { 360: phone, 768: tablet, 1440: pc } = await placeOfState(page, text)
  expect(phone.plate?.height, `360px의 "${text}"`).toBeLessThan(320)
  expect(phone.at, `360px의 "${text}"`).toBeLessThan(0.45)
  expect(tablet.at, `768px의 "${text}"`).toBeLessThan(0.4)
  expect(pc.at, `1440px의 "${text}"`).toBeGreaterThan(0.4)
}

/** 막힌 이유가 스크롤하지 않아도 보이는지 재는 화면의 크기 */
export const SIZES = [[1440, 900], [1280, 720], [768, 1024], [360, 760]] as const

/** 폼의 실행 줄에 막힌 이유가 있고, 버튼과 함께 화면 안에 있다. 창을 닫은 뒤 스크롤하지 않고 부른다. */
export async function expectReasonInView(page: Page, reason: string) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const bar = page.locator('[data-form-bar]')
  const note = bar.locator('p')
  await expect(note).toHaveText(reason)
  await expect(note).toBeInViewport({ ratio: 1 })
  await expect(bar.locator('button[aria-disabled=true]').last()).toBeInViewport({ ratio: 1 })
}

/** 실행 줄이 든 스크롤 자리. 1024px부터는 본문의 구역이고 그보다 좁으면 문서다. */
const scroller = (page: Page) =>
  page.locator('[data-form-bar]').filter({ visible: true }).evaluateHandle((bar) => {
    for (let element = bar.parentElement; element; element = element.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(element).overflowY)) return element
    }
    return document.documentElement
  })

export const scrolledTo = async (page: Page) => (await scroller(page)).evaluate((element) => element.scrollTop)
export const scrollTo = async (page: Page, top: number) =>
  (await scroller(page)).evaluate((element, top) => void (element.scrollTop = top), top)

/** 막힌 이유를 재는 스크롤 자리. 마지막은 맨 끝이다. */
export const SCROLLS = [0, 100, 200, 99_999]

/** 어디까지 내렸든 막힌 이유가 보이고, 막힌 버튼을 누르거나 초점을 옮겨도 화면이 움직이지 않는다. */
export async function expectReasonStays(page: Page, reason: string, blocked: Locator, tops = SCROLLS) {
  for (const top of tops) {
    await scrollTo(page, top)
    await expectReasonInView(page, reason)
    const at = await scrolledTo(page)
    // locator.click은 누르기 전에 스스로 스크롤하므로 자리를 누른다.
    const box = (await blocked.boundingBox())!
    for (let press = 0; press < 2; press++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    expect(await scrolledTo(page), `${top}에서 막힌 버튼을 누름`).toBe(at)
    await blocked.evaluate((element: HTMLElement) => {
      element.blur()
      element.focus()
    })
    expect(await scrolledTo(page), `${top}에서 막힌 버튼으로 초점`).toBe(at)
  }
}

/** first부터 Tab으로 실행 줄까지 갔다가 돌아오며, 초점을 받은 칸이 붙은 실행 줄이나 상단 바에 가리지 않는지 본다. */
export async function expectTabUncovered(page: Page, first: Locator, atLeast: number) {
  await scrollTo(page, 0)
  /** 초점을 받은 칸이 가려졌으면 그 이름. 실행 줄에 닿았으면 null */
  const covered = () =>
    page.evaluate(() => {
      const focused = document.activeElement as HTMLInputElement
      if (focused.closest('[data-form-bar]') || !focused.closest('form')) return null
      const { x, y, width, height } = focused.getBoundingClientRect()
      const shown = [y + 2, y + height / 2, y + height - 2].every((at) => {
        const top = document.elementFromPoint(x + width / 2, at)
        return top !== null && (focused.contains(top) || top.closest('label')?.contains(focused) === true)
      })
      return shown ? '' : `${focused.labels?.[0]?.textContent ?? focused.textContent}`
    })
  const hidden: string[] = []
  let seen = 0
  await first.focus()
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let found = await covered(); found !== null; found = await covered()) {
      seen += 1
      if (found) hidden.push(`${key}: ${found}`)
      await page.keyboard.press(key)
    }
    // 실행 줄에 닿았으므로 되돌아온다.
    if (key === 'Tab') await page.keyboard.press('Shift+Tab')
  }
  expect(hidden).toEqual([])
  expect(seen).toBeGreaterThan(atLeast)
}

/** 실행 줄이 막힌 이유로 화면에 붙은 적이 있는지 지켜본다. 화면을 열기 전에 부르고, 돌려주는 함수로 묻는다. */
export async function watchBarSticking(page: Page) {
  await page.addInitScript(() => {
    const seen = window as { barStuck?: boolean }
    new MutationObserver(() => {
      if (document.querySelector('[data-form-bar=blocked]')) seen.barStuck = true
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-form-bar'] })
  })
  return () => page.evaluate(() => (window as { barStuck?: boolean }).barStuck === true)
}
