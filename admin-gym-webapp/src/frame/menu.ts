import {
  Building,
  Calendar,
  FileText,
  History,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Megaphone,
  Menu as MenuIcon,
  Settings2,
  Smartphone,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { allows, type Need } from '@/access/permissions'
import type { CenterScope } from '@/access/scope'

type Item = {
  name: string
  /** /centers/{centerId}나 /platform 아래의 주소. routes.tsx와 같아야 한다. */
  path: string
  /** 코치에게 필요한 것. routes.tsx의 need와 같아야 한다. */
  need?: Need
  /** 화면을 만든 작업이 켠다. 꺼져 있으면 메뉴 어디에도 보이지 않는다. */
  ready: boolean
  /** 처리를 기다리는 건수를 함께 보인다. */
  counted?: true
}

/** 이름이 같은 항목 하나만 있으면 하위 메뉴가 없는 메뉴다. */
type Group = {
  name: string
  icon: LucideIcon
  items: Item[]
  /** 메뉴를 눌렀을 때 먼저 열 항목의 주소. 없거나 볼 수 없으면 보이는 첫 항목을 연다. */
  opens?: string
}

type Tab = { name: string; icon: LucideIcon; path: string }

/** 메뉴의 원본. PC 메뉴, 하위 메뉴 줄, 태블릿의 옆 메뉴, 휴대폰의 탭과 전체 화면이 모두 여기서 나온다. */
export const CENTER_GROUPS: Group[] = [
  {
    name: '대시보드',
    icon: LayoutDashboard,
    items: [{ name: '대시보드', path: 'dashboard', ready: true }],
  },
  {
    name: '회원',
    icon: UserRound,
    opens: 'members',
    items: [
      { name: '등록 신청', path: 'requests', need: 'application_manage', ready: true, counted: true },
      { name: '회원 목록', path: 'members', need: 'member_read', ready: true },
    ],
  },
  {
    name: '수업',
    icon: Calendar,
    items: [
      { name: '수업 일정', path: 'classes', need: 'schedule_read', ready: true },
      { name: '수업 개설', path: 'classes/new', need: 'class_manage', ready: true },
      { name: '수업 템플릿', path: 'class-templates', need: 'class_manage', ready: true },
      { name: '수업 종류', path: 'class-types', need: 'class_manage', ready: true },
    ],
  },
  {
    name: '공지',
    icon: Megaphone,
    items: [
      { name: '공지 목록', path: 'notices', need: 'notice_read', ready: true },
      { name: '공지 작성', path: 'notices/new', need: 'notice_manage', ready: true },
    ],
  },
  {
    name: '센터 설정',
    icon: Settings2,
    items: [{ name: '예약 규칙 설정', path: 'settings', need: 'head', ready: true }],
  },
  {
    name: '직원 관리',
    icon: UsersRound,
    items: [{ name: '직원 관리', path: 'coaches', need: 'head', ready: true }],
  },
  {
    name: '처리 이력',
    icon: History,
    items: [{ name: '처리 이력', path: 'history', need: 'history_read', ready: true }],
  },
]

/** 센터에 들어가지 않은 앱 관리자의 메뉴 */
export const PLATFORM_GROUPS: Group[] = [
  {
    name: '센터 관리',
    icon: Building,
    items: [
      { name: '센터 목록', path: 'centers', ready: true },
      { name: '센터 생성', path: 'centers/new', ready: false },
    ],
  },
  {
    name: '계정 관리',
    icon: KeyRound,
    items: [
      { name: '관리자 계정 목록', path: 'accounts', ready: false },
      { name: '최고 관리자 계정 생성', path: 'accounts/new', ready: false },
    ],
  },
  // 아래 둘은 베타에서 자리만 둔다. 누르면 아직 열지 않은 메뉴라고 알린다.
  { name: '약관 게시', icon: FileText, items: [{ name: '약관 게시', path: 'terms', ready: true }] },
  { name: '앱 버전', icon: Smartphone, items: [{ name: '앱 버전', path: 'app-version', ready: true }] },
]

/** 센터 밖의 이 메뉴를 켰는지. path는 위 표의 것이다. 아직이면 다른 화면에서도 그리로 가는 링크를 두지 않는다. */
export const isPlatformReady = (path: string) =>
  PLATFORM_GROUPS.some(({ items }) => items.some((item) => item.path === path && item.ready))

/** 휴대폰의 탭. 같은 주소의 항목이 메뉴에 보일 때만 보이고 끝에 전체가 붙는다. */
const CENTER_TABS: Tab[] = [
  { name: '수업', icon: Calendar, path: 'classes' },
  { name: '회원', icon: UserRound, path: 'members' },
  { name: '등록 신청', icon: Inbox, path: 'requests' },
]
const PLATFORM_TABS: Tab[] = [
  { name: '센터 관리', icon: Building, path: 'centers' },
  { name: '계정 관리', icon: KeyRound, path: 'accounts' },
]

export type MenuLink = {
  name: string
  to: string
  current: boolean
  /** 처리를 기다리는 건수. 0이면 없다. 묶음에는 그 안의 것이 보인다. */
  waiting?: number
}
export type MenuGroup = MenuLink & { icon: LucideIcon; items: MenuLink[] }
export type Menu = {
  /** 보이는 메뉴 전부. 빈 묶음은 없다. */
  groups: MenuGroup[]
  /** 지금 화면이 든 묶음의 하위 메뉴. 하위 메뉴가 없는 화면이면 null이다. */
  subMenu: MenuGroup | null
  tabs: (MenuLink & { icon: LucideIcon })[]
  /** 휴대폰의 전체 화면. 탭에 있는 항목은 뺀다. */
  rest: MenuGroup[]
}

export function centerMenu(center: CenterScope, pathname: string, waiting = 0): Menu {
  const allowed = ({ need }: Item) => !need || allows(center, need)
  return build(CENTER_GROUPS, CENTER_TABS, `/centers/${center.centerId}`, allowed, pathname, waiting)
}

export function platformMenu(pathname: string): Menu {
  return build(PLATFORM_GROUPS, PLATFORM_TABS, '/platform', () => true, pathname)
}

function build(
  source: Group[],
  tabs: Tab[],
  base: string,
  allowed: (item: Item) => boolean,
  pathname: string,
  waiting = 0,
): Menu {
  const countOf = (counted: boolean | undefined) => (counted && waiting > 0 ? { waiting } : {})
  const addressOf = (path: string) => `${base}/${path}`
  const current = findCurrent(source, addressOf, pathname)

  const groups: MenuGroup[] = []
  let subMenu: MenuGroup | null = null
  for (const { name, icon, items, opens } of source) {
    const links = items
      .filter((item) => item.ready && allowed(item))
      .map((item) => ({ name: item.name, to: addressOf(item.path), current: item === current, ...countOf(item.counted) }))
    const first = links.find(({ to }) => opens && to === addressOf(opens)) ?? links[0]
    if (!first) continue
    const group = {
      name,
      icon,
      items: links,
      to: first.to,
      current: current !== undefined && items.includes(current),
      ...countOf(links.some((link) => link.waiting)),
    }
    groups.push(group)
    const hasSubMenu = items.length > 1 || items[0]?.name !== name
    if (group.current && hasSubMenu) subMenu = group
  }

  const shown = groups.flatMap((group) => group.items)
  const shownTabs = tabs.flatMap(({ name, icon, path }) => {
    const link = shown.find(({ to }) => to === addressOf(path))
    return link ? [{ ...link, name, icon }] : []
  })
  const inTabs = new Set(shownTabs.map(({ to }) => to))
  const rest = groups
    .map((group) => ({ ...group, items: group.items.filter(({ to }) => !inTabs.has(to)) }))
    .filter(({ items }) => items.length > 0)
  const more = { name: '전체', icon: MenuIcon, to: addressOf('more'), current: !shownTabs.some((tab) => tab.current) }
  return { groups, subMenu, tabs: [...shownTabs, more], rest }
}

/** 지금 주소가 든 항목. 상세와 수정 화면은 그 목록의 항목에 들고, 더 길게 맞는 항목(수업 개설)이 앞선다. */
function findCurrent(source: Group[], addressOf: (path: string) => string, pathname: string): Item | undefined {
  return source
    .flatMap(({ items }) => items)
    .filter(({ path }) => `${pathname}/`.startsWith(`${addressOf(path)}/`))
    .sort((one, other) => other.path.length - one.path.length)[0]
}
