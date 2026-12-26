import type { Page } from '@playwright/test'
import { ACCOUNTS_PATH, HEAD_NEW, headPath, serveAccounts } from './fake/accounts'
import { center, COACH, HEAD, NO_CENTER, reject, TEMPORARY, type FakeAuth } from './fake/auth'
import { serveCenters } from './fake/center-detail'
import { enterFromList, openSwitch, staffCenter } from './fake/centers'
import { serveEdit } from './fake/class-edit'
import { CLASS_NEW, serveClassNew } from './fake/class-new'
import { serveClassTypes, TYPES_PATH } from './fake/class-types'
import { serveClasses } from './fake/classes'
import { DASHBOARD, serveDashboard } from './fake/dashboard'
import { logOut, move } from './fake/frame'
import { HISTORY, serveHistory } from './fake/history'
import { button, submitLogin } from './fake/login'
import { useMembers as serveMembers } from './fake/members'
import { LIST as NOTICES, serveNotices, WRITE } from './fake/notices'
import { passPath, serveRevoke } from './fake/pass-detail'
import { passNew, servePasses } from './fake/passes'
import { RECORDS, serveRecords } from './fake/records'
import { useRequests as serveRequests } from './fake/requests'
import { openAsAppAdmin, openAsAppAdminInCenter, openAsHead } from './fake/session'
import { RULES_PATH, serveSettings } from './fake/settings'
import { COACHES_PATH, detailPath, NEW_PATH, serveCoaches } from './fake/staff'
import { canStop, stop } from './fake/stop'
import { editPath, LIST as TEMPLATES, NEW as TEMPLATE_NEW, serveTemplates } from './fake/templates'
import { expect, test } from './fake/test'

// 화면의 이름: 문서 제목(브라우저 탭과 방문 기록)과 제목의 단계(h1, h2, h3)
test.use({ workScreens: true })

const MEMBERS = '/centers/c1/members'
const CLASSES = '/centers/c1/classes'
const DAY = '?date=2027-01-12&view=day'
const titled = (page: Page, name: string) => expect(page).toHaveTitle(`${name} · 관리자 웹`)

/** 보이는 제목을 차례대로. 앞의 숫자가 단계다. */
const headings = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading]')]
      .filter((heading) => heading.checkVisibility())
      .map((heading) => `${heading.getAttribute('aria-level') ?? heading.tagName.slice(1)} ${heading.textContent}`),
  )

/** 보이는 h1은 하나이고, 상세만 보이거나 한 열인 화면에서는 단계를 건너뛰지 않는다. */
async function expectLevels(page: Page) {
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await expect.poll(async () => (await headings(page)).filter((it) => it.startsWith('1 ')).length, { message: `${width}px의 h1` }).toBe(1)
    const levels = (await headings(page)).map((it) => Number(it[0]))
    expect(levels[0], `${width}px의 첫 제목`).toBe(1)
    const skipped = levels.filter((level, index) => index > 0 && level > levels[index - 1]! + 1)
    expect(skipped, `${width}px에서 건너뛴 단계: ${levels.join(' ')}`).toEqual([])
  }
}

type Screen = [name: string, path: string, serve: (server: FakeAuth) => unknown, shown: string | RegExp]

const OF_CENTER: Screen[] = [
  ['대시보드', DASHBOARD, serveDashboard, '오늘 수업'],
  ['등록 신청', '/centers/c1/requests', (server) => serveRequests(server), '등록 신청'],
  ['신청 검토', '/centers/c1/requests/j2', (server) => serveRequests(server), '신청자 정보'],
  ['회원 목록', MEMBERS, (server) => serveMembers(server), '회원 목록'],
  ['회원 상세', `${MEMBERS}/m6`, (server) => serveMembers(server), '수강권'],
  ['수강권 등록', passNew('m6'), (server) => servePasses(server), '기본 정보'],
  ['수강권 상세', passPath('m6', 'p1'), (server) => serveRevoke(server), '기본 정보'],
  ['수업 일정', `${CLASSES}${DAY}`, (server) => serveClasses(server), '수업 일정'],
  ['수업 상세', `${CLASSES}/k9${DAY}`, (server) => serveClasses(server), '대기 명단'],
  ['수업 수정', `${CLASSES}/k13/edit?date=2027-01-14&view=day`, (server) => serveEdit(server), '시각'],
  ['수업 개설', CLASS_NEW, (server) => serveClassNew(server), '일시'],
  ['수업 종류', TYPES_PATH, (server) => serveClassTypes(server), '만든 종류'],
  ['수업 템플릿', TEMPLATES, (server) => serveTemplates(server), '수업 템플릿'],
  ['템플릿 등록', TEMPLATE_NEW, (server) => serveTemplates(server), '기본 정보'],
  ['템플릿 수정', editPath('g5'), (server) => serveTemplates(server), '기본 정보'],
  ['공지 목록', NOTICES, (server) => serveNotices(server), '공지 목록'],
  ['공지 상세', `${NOTICES}/n1`, (server) => serveNotices(server), /./],
  ['공지 작성', WRITE, (server) => serveNotices(server), '미리 보기'],
  ['공지 수정', `${NOTICES}/n1/edit`, (server) => serveNotices(server), '미리 보기'],
  ['예약 규칙 설정', RULES_PATH, (server) => serveSettings(server), '예약 규칙'],
  ['코치 목록', COACHES_PATH, (server) => serveCoaches(server), '코치 목록'],
  ['코치 생성', NEW_PATH, (server) => serveCoaches(server), '맡길 업무'],
  ['코치 상세', detailPath('example-coach'), (server) => serveCoaches(server), '비밀번호'],
  ['처리 이력', HISTORY, (server) => serveHistory(server), '처리 이력'],
  ['전체', '/centers/c1/more', () => {}, '전체'],
]
const OF_PLATFORM: Screen[] = [
  ['센터 목록', '/platform/centers', (server) => serveCenters(server), '센터 목록'],
  ['센터 상세', '/platform/centers/c2', (server) => serveCenters(server), '기본 정보'],
  ['센터 생성', '/platform/centers/new', (server) => serveCenters(server), '예약 규칙'],
  ['센터 기본 정보 수정', '/platform/centers/c2/edit', (server) => serveCenters(server), '기본 정보'],
  ['관리자 계정 목록', ACCOUNTS_PATH, (server) => serveAccounts(server), '관리자 계정 목록'],
  ['계정 상세', headPath('c2'), (server) => serveAccounts(server), '비밀번호'],
  ['최고 관리자 계정 생성', HEAD_NEW, (server) => serveAccounts(server), '최고 관리자 계정 생성'],
  ['로그인 및 활동 기록', RECORDS, (server) => serveRecords(server), '로그인 및 활동 기록'],
  ['약관 게시', '/platform/terms', () => {}, '약관 게시'],
]

for (const [open, screens] of [
  [openAsHead, OF_CENTER],
  [openAsAppAdmin, OF_PLATFORM],
] as const) {
  for (const [name, path, serve, shown] of screens) {
    test(`${name}: 문서 제목이 화면의 이름이고 제목의 단계가 이어진다`, async ({ page, server }) => {
      serve(server)
      await open(page, server, { path })
      await expect(page.getByRole('main').getByRole('heading', { name: shown }).filter({ visible: true }).first()).toBeVisible()
      await titled(page, name)
      await expectLevels(page)
      await titled(page, name)
    })
  }
}

test('메뉴로 옮기고 상세를 여닫고 뒤로 가도 문서 제목이 보이는 화면을 따른다', async ({ page, server }) => {
  serveMembers(server)
  serveNotices(server)
  await openAsHead(page, server, { path: MEMBERS })
  await titled(page, '회원 목록')
  await page.getByRole('region', { name: '회원 목록' }).getByRole('listitem').first().getByRole('link').click()
  await titled(page, '회원 상세')
  await move(page, NOTICES)
  await titled(page, '공지 목록')
  await page.goBack()
  await titled(page, '회원 상세')
  await page.goBack()
  await titled(page, '회원 목록')
  await page.goForward()
  await titled(page, '회원 상세')
  // 볼 수 없는 화면과 없는 주소는 가려던 화면의 이름을 보이지 않는다.
  await move(page, '/platform/centers')
  await titled(page, '볼 수 없는 화면이에요')
  await page.goBack()
  await titled(page, '회원 상세')
})

test('로그인부터 로그아웃까지 문서 제목이 바뀐다', async ({ page, server }) => {
  server.use(HEAD)
  await page.goto('/')
  await titled(page, '로그인')
  await submitLogin(page)
  await titled(page, '수업 일정')
  server.next('logout', reject(503, 'TEMPORARILY_UNAVAILABLE'))
  await logOut(page)
  await titled(page, '로그아웃하지 못했어요')
  await button(page, '다시 시도').click()
  await titled(page, '로그인')
})

test('확인하는 동안과 확인하지 못한 때의 문서 제목은 앱의 이름뿐이다', async ({ page, server }) => {
  server.signIn(HEAD)
  const held = server.hold('me')
  await page.goto(MEMBERS)
  await held.arrived
  await expect(page).toHaveTitle('관리자 웹')
  held.release()
  await titled(page, '회원 목록')
})

test('임시 비밀번호와 담당 센터가 없는 때의 문서 제목', async ({ page, server }) => {
  server.use(TEMPORARY)
  await page.goto('/')
  await submitLogin(page)
  await titled(page, '새 비밀번호를 정해 주세요')
  server.signIn(NO_CENTER)
  await page.goto('/')
  await titled(page, '담당하는 센터가 없어요')
})

test('업무가 거둬져 첫 화면으로 옮겨지면 그 화면의 이름이다', async ({ page, server }) => {
  serveMembers(server)
  serveClasses(server)
  server.signIn({ ...COACH, centers: [center('coach', ['schedule_read', 'member_read'])] })
  await page.goto(MEMBERS)
  await titled(page, '회원 목록')
  server.next('query', reject(403, 'ACCESS_DENIED'))
  server.use({ ...COACH, centers: [center('coach', ['schedule_read'])] })
  await button(page, '회원 목록 다시 읽기').click()
  await expect(page).toHaveURL(CLASSES)
  await titled(page, '수업 일정')
})

test('센터를 바꿔도 문서 제목에 센터의 이름이 없다', async ({ page, server }) => {
  const [c1, c2] = [staffCenter('c1'), staffCenter('c2')]
  await openAsAppAdminInCenter(page, server, { path: DASHBOARD })
  await titled(page, '대시보드')
  await openSwitch(page, c1)
  await enterFromSwitch(page, c2.name)
  await titled(page, '수업 일정')
  await move(page, '/platform/centers')
  await titled(page, '센터 목록')
  await enterFromList(page, c1)
  await titled(page, '수업 일정')
})
const enterFromSwitch = (page: Page, name: string) => page.getByRole('dialog', { name: '센터 전환' }).getByRole('button', { name: new RegExp(`^${name}`) }).click()

test.describe('화면이 멈춘 때', () => {
  test.use({ expectedLogs: /^(화면을 그리다 오류가 났어요 |Error: 시험용 오류|TypeError: )/ })
  test('문서 제목이 멈춘 것을 알리고, 다시 열면 화면의 이름으로 돌아온다', async ({ page, server }) => {
    await canStop(page, 'features/members/MembersPage.tsx', 'MembersPage')
    serveMembers(server)
    await openAsHead(page, server, { path: `${MEMBERS}/m6` })
    await titled(page, '회원 상세')
    await stop(page, 'MembersPage')
    await titled(page, '화면이 멈췄어요')
    await stop(page)
    await button(page, '이 화면 다시 열기').click()
    await titled(page, '회원 상세')
  })
})

test('폭이 바뀌어 상세의 제목이 h1과 h2를 오가도 받은 초점을 잃지 않는다', async ({ page, server }) => {
  serveMembers(server)
  await openAsHead(page, server, { path: MEMBERS })
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.getByRole('region', { name: '회원 목록' }).getByRole('listitem').first().getByRole('link').click()
  const title = page.getByRole('region', { name: '회원 상세' }).getByRole('heading').first()
  await expect(title).toBeFocused()
  for (const [width, tag] of [[1024, 'H2'], [768, 'H1']] as const) {
    await page.setViewportSize({ width, height: 768 })
    await expect.poll(() => title.evaluate((heading) => heading.tagName)).toBe(tag)
    await expect(title).toBeFocused()
  }
  // 다른 곳을 쓰고 있었으면 빼앗지 않는다.
  await button(page, '회원 상세 다시 읽기').focus()
  await page.setViewportSize({ width: 1024, height: 768 })
  await expect.poll(() => title.evaluate((heading) => heading.tagName)).toBe('H2')
  await expect(button(page, '회원 상세 다시 읽기')).toBeFocused()
})
