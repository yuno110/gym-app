import { afterEach, beforeEach, expect, test } from 'vitest'
import type { Permission } from '@/access/permissions'
import type { CenterScope } from '@/access/scope'
import { CENTER_GROUPS, centerMenu, isPlatformReady, PLATFORM_GROUPS, platformMenu, type Menu } from './menu'

const items = [...CENTER_GROUPS, ...PLATFORM_GROUPS].flatMap((group) => group.items)
const made = items.map(({ ready }) => ready)

// 화면을 모두 만들었을 때의 메뉴를 본다.
beforeEach(() => {
  for (const item of items) item.ready = true
})
afterEach(() => {
  items.forEach((item, index) => (item.ready = made[index]!))
})

const scope = (role: CenterScope['role'], permissions: Permission[] = [], byAppAdmin = false): CenterScope => ({
  centerId: 'c1',
  centerName: '가상 센터',
  centerStatus: 'active',
  role,
  permissions,
  byAppAdmin,
})
const HEAD = scope('head')
const coach = (...permissions: Permission[]) => scope('coach', permissions)
const home = (center: CenterScope) => centerMenu(center, '/centers/c1/dashboard')

const names = (list: { name: string }[]) => list.map(({ name }) => name)
const tree = (groups: Menu['groups']) => Object.fromEntries(groups.map((group) => [group.name, names(group.items)]))
const currents = (menu: Menu) => ({
  group: names(menu.groups.filter(({ current }) => current)),
  item: names(menu.groups.flatMap((group) => group.items).filter(({ current }) => current)),
  subMenu: menu.subMenu?.name ?? null,
  tab: names(menu.tabs.filter(({ current }) => current)),
})

const ALL_CENTER = {
  대시보드: ['대시보드'],
  회원: ['등록 신청', '회원 목록'],
  수업: ['수업 일정', '수업 개설', '수업 템플릿', '수업 종류'],
  공지: ['공지 목록', '공지 작성'],
  '센터 설정': ['예약 규칙 설정'],
  '직원 관리': ['직원 관리'],
  '처리 이력': ['처리 이력'],
}

test('최고 관리자는 모든 메뉴와 네 탭을 본다', () => {
  expect(tree(home(HEAD).groups)).toEqual(ALL_CENTER)
  expect(names(home(HEAD).tabs)).toEqual(['수업', '회원', '등록 신청', '전체'])
})

test('센터를 고른 앱 관리자는 최고 관리자와 같다', () => {
  expect(home(scope('head', [], true))).toEqual(home(HEAD))
})

test('센터를 고르기 전 앱 관리자는 앱 관리자 메뉴를 본다', () => {
  const menu = platformMenu('/platform/centers')
  expect(tree(menu.groups)).toEqual({
    '센터 관리': ['센터 목록', '센터 생성'],
    '계정 관리': ['관리자 계정 목록', '최고 관리자 계정 생성'],
    '약관 게시': ['약관 게시'],
    '앱 버전': ['앱 버전'],
  })
  expect(names(menu.tabs)).toEqual(['센터 관리', '계정 관리', '전체'])
})

test('초기 권한 넷인 코치는 수업 일정과 공지 목록을 본다', () => {
  const menu = home(coach('schedule_read', 'roster_read', 'attendance_write', 'notice_read'))
  expect(tree(menu.groups)).toEqual({ 대시보드: ['대시보드'], 수업: ['수업 일정'], 공지: ['공지 목록'] })
  expect(names(menu.tabs)).toEqual(['수업', '전체'])
  expect(tree(menu.rest)).toEqual({ 대시보드: ['대시보드'], 공지: ['공지 목록'] })
})

test('권한이 하나도 없는 코치는 대시보드와 전체 탭 하나만 본다', () => {
  const menu = home(coach())
  expect(tree(menu.groups)).toEqual({ 대시보드: ['대시보드'] })
  expect(names(menu.tabs)).toEqual(['전체'])
  expect(tree(menu.rest)).toEqual({ 대시보드: ['대시보드'] })
})

test.each<[Permission, string[]]>([
  ['schedule_read', ['수업 일정']],
  ['roster_read', []],
  ['attendance_write', []],
  ['notice_read', ['공지 목록']],
  ['member_read', ['회원 목록']],
  ['application_manage', ['등록 신청']],
  ['pass_read', []],
  ['pass_manage', []],
  ['class_manage', ['수업 개설', '수업 템플릿', '수업 종류']],
  ['booking_manage', []],
  ['notice_manage', ['공지 작성']],
  ['history_read', ['처리 이력']],
])('%s가 여는 메뉴는 %j이고, 탭과 전체를 합치면 PC 메뉴와 같다', (permission, opened) => {
  const menu = home(coach(permission))
  const shown = menu.groups.flatMap((group) => group.items)
  expect(names(shown)).toEqual(['대시보드', ...opened])
  expect(menu.groups.every((group) => group.items.length > 0)).toBe(true)

  const onPhone = [...menu.tabs.slice(0, -1), ...menu.rest.flatMap((group) => group.items)].map(({ to }) => to)
  expect(onPhone.toSorted()).toEqual(shown.map(({ to }) => to).toSorted())
})

test('회원을 누르면 회원 목록이 먼저이고, 볼 수 없으면 보이는 첫 항목이 열린다', () => {
  const members = (center: CenterScope) => home(center).groups.find(({ name }) => name === '회원')?.to
  expect(members(HEAD)).toBe('/centers/c1/members')
  expect(members(coach('application_manage'))).toBe('/centers/c1/requests')
})

test.each([
  ['classes', { group: ['수업'], item: ['수업 일정'], subMenu: '수업', tab: ['수업'] }],
  ['classes/k1/edit', { group: ['수업'], item: ['수업 일정'], subMenu: '수업', tab: ['수업'] }],
  ['classes/new', { group: ['수업'], item: ['수업 개설'], subMenu: '수업', tab: ['전체'] }],
  ['class-types', { group: ['수업'], item: ['수업 종류'], subMenu: '수업', tab: ['전체'] }],
  ['members/m1/passes/new', { group: ['회원'], item: ['회원 목록'], subMenu: '회원', tab: ['회원'] }],
  ['settings', { group: ['센터 설정'], item: ['예약 규칙 설정'], subMenu: '센터 설정', tab: ['전체'] }],
  ['coaches/a1', { group: ['직원 관리'], item: ['직원 관리'], subMenu: null, tab: ['전체'] }],
  ['more', { group: [], item: [], subMenu: null, tab: ['전체'] }],
])('%s에 있을 때 지금 메뉴는 하나다', (path, expected) => {
  expect(currents(centerMenu(HEAD, `/centers/c1/${path}`))).toEqual(expected)
})

test('대기 건수는 회원과 등록 신청에만 보이고, 0이거나 신청 관리 권한이 없으면 없다', () => {
  const waitingOf = (menu: Menu) =>
    [...menu.groups, ...menu.groups.flatMap((group) => group.items), ...menu.tabs, ...menu.rest.flatMap((group) => group.items)]
      .filter(({ waiting }) => waiting !== undefined)
      .map(({ name, waiting }) => [name, waiting])
  const path = '/centers/c1/dashboard'
  // 묶음, 하위 메뉴, 휴대폰의 탭
  const everywhere = [['회원', 3], ['등록 신청', 3], ['등록 신청', 3]]
  expect(waitingOf(centerMenu(HEAD, path, 3))).toEqual(everywhere)
  expect(waitingOf(centerMenu(coach('application_manage'), path, 3))).toEqual(everywhere)
  expect(waitingOf(centerMenu(HEAD, path, 0))).toEqual([])
  expect(waitingOf(centerMenu(coach('member_read'), path, 3))).toEqual([])
})

test('다른 센터의 주소에서는 지금 메뉴가 없다', () => {
  expect(currents(centerMenu(HEAD, '/centers/c12/classes')).item).toEqual([])
})

test('만들지 않은 화면은 메뉴에 없다', () => {
  for (const item of items) item.ready = false
  expect(home(HEAD).groups).toEqual([])
  expect(names(home(HEAD).tabs)).toEqual(['전체'])
  expect(platformMenu('/platform/centers').groups).toEqual([])
})

test('센터 목록과 센터 생성은 켜져 있고, 아직 만들지 않은 계정 화면은 보이지 않는다', () => {
  items.forEach((item, index) => (item.ready = made[index]!))
  const menu = platformMenu('/platform/centers')
  expect(tree(menu.groups)).toEqual({
    '센터 관리': ['센터 목록', '센터 생성'],
    '약관 게시': ['약관 게시'],
    '앱 버전': ['앱 버전'],
  })
  expect(names(menu.tabs)).toEqual(['센터 관리', '전체'])
})

test('센터 밖의 메뉴를 켰는지는 표의 ready로 안다', () => {
  items.find(({ path }) => path === 'accounts/new')!.ready = false
  expect(isPlatformReady('centers')).toBe(true)
  expect(isPlatformReady('accounts/new')).toBe(false)
  // 센터의 메뉴에 있는 이름은 다른 것이다.
  expect(isPlatformReady('members')).toBe(false)
})
