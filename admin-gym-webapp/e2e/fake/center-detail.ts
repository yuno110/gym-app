import type { Page, Route } from '@playwright/test'
import type {
  CenterRefSuccess,
  PlatformCenter,
  PlatformCenterSuccess,
  StaffAccount,
  StaffAccountsSuccess,
  StaffCentersSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { MOCKUP_CENTERS, type StaffCenter } from './centers'
import { button } from './login'

// 센터 상세(AW-72), 생성(AW-71), 기본 정보 수정(AW-73)의 가짜 자료와 화면의 자리. 시안(flow-2-centers.html)의 센터 여덟 곳을 함께 쓴다.

export const detailOf = (center: StaffCenter, more: Partial<PlatformCenter> = {}): PlatformCenter => ({
  ...center,
  phone: `010-0000-${center.centerId.slice(1).padStart(4, '0')}`,
  openingHours: '평일 07:00~22:00\n토요일 09:00~17:00\n일요일 쉼',
  description: '기구와 매트 수업을 함께 하는 가상 센터예요.',
  ...more,
})

export const headOf = ({ centerId }: Pick<StaffCenter, 'centerId'>): StaffAccount => ({
  accountId: `account-head-${centerId}`,
  centerId,
  loginId: `example-head-${centerId}`,
  role: 'head',
  version: 1,
})
export const APP_ACCOUNT: StaffAccount = { accountId: 'account-admin', centerId: null, loginId: 'example-admin', role: 'app_admin', version: null }

export type Basics = Pick<PlatformCenter, 'name' | 'address' | 'phone' | 'openingHours' | 'description'>
type Answer = (route: Route) => Promise<void>
type StateBody = { expectedStatusVersion: number; reason: string; requestId: string }

/** 센터의 목록, 상세, 생성, 수정, 정지와 복구, 계정 목록. 서버처럼 버전을 견주고 상태를 바꾼다. */
export function serveCenters(server: FakeAuth, centers: readonly StaffCenter[] = MOCKUP_CENTERS) {
  const details = new Map<string, PlatformCenter>()
  const fake = {
    /** 조회한 횟수. 생성, 수정과 이름이 같아 따로 센다. */
    reads: { list: 0, detail: 0 },
    /** 생성과 수정으로 온 본문 */
    created: [] as unknown[],
    saved: [] as unknown[],
    /** 답을 바꿀 때 준다. 비우면 평소의 답이다. */
    read: null as Answer | null,
    create: null as Answer | null,
    save: null as Answer | null,
    /** 센터를 만든다. 응답을 잃은 척할 때도 부른다. */
    add: (basics: Basics) => {
      const centerId = `new${fake.created.length}`
      addCenter({ centerId, ...basics, centerStatus: 'active', headIssued: false, statusVersion: 1 })
      return centerId
    },
    accounts: [APP_ACCOUNT, ...centers.filter(({ headIssued }) => headIssued).map(headOf)],
    now: (centerId: string) => details.get(centerId)!,
    /** 이 센터를 바꾼다. 다른 관리자가 바꾼 것이다. */
    change: (centerId: string, more: Partial<PlatformCenter>) => void details.set(centerId, { ...fake.now(centerId), ...more }),
    /** 정지나 복구를 처리한다. 응답을 잃은 척할 때도 부른다. */
    flip: (centerId: string) => {
      const { centerStatus, statusVersion } = fake.now(centerId)
      fake.change(centerId, { centerStatus: centerStatus === 'active' ? 'suspended' : 'active', statusVersion: statusVersion + 1 })
    },
  }
  const toRow = ({ centerId, name, address, centerStatus, headIssued, statusVersion }: PlatformCenter): StaffCenter => ({
    centerId,
    name,
    address,
    centerStatus,
    headIssued,
    statusVersion,
  })
  const isRead = (route: Route) => route.request().method() === 'GET'
  server.always('platformCenters', (route) => {
    if (isRead(route)) {
      fake.reads.list += 1
      return succeed<StaffCentersSuccess>([...details.values()].map(toRow))(route)
    }
    const body = route.request().postDataJSON() as Basics
    fake.created.push(body)
    if (fake.create) return fake.create(route)
    return succeed<CenterRefSuccess>({ centerId: fake.add(basicsOf(body)) })(route)
  })
  server.always('accounts', (route) => succeed<StaffAccountsSuccess>(fake.accounts)(route))
  function addCenter(center: PlatformCenter) {
    const { centerId } = center
    details.set(centerId, center)
    server.always(centerId, (route) => {
      if (isRead(route)) {
        fake.reads.detail += 1
        return (fake.read ?? succeed<PlatformCenterSuccess>(fake.now(centerId)))(route)
      }
      const body = route.request().postDataJSON() as Basics
      fake.saved.push(body)
      if (fake.save) return fake.save(route)
      fake.change(centerId, basicsOf(body))
      return succeed<CenterRefSuccess>({ centerId })(route)
    })
  }
  for (const center of centers) addCenter(detailOf(center))
  const flip = (target: PlatformCenter['centerStatus']) => (route: Route) => {
    const centerId = /\/centers\/([^/]+)\//.exec(route.request().url())![1]!
    const { expectedStatusVersion, reason } = route.request().postDataJSON() as StateBody
    if (!reason?.trim()) return reject(400, 'INVALID_INPUT')(route)
    const now = fake.now(centerId)
    if (now.statusVersion !== expectedStatusVersion || now.centerStatus === target) return reject(409, 'STATE_CHANGED')(route)
    fake.flip(centerId)
    return succeed<CenterRefSuccess>({ centerId })(route)
  }
  server.always('suspend', flip('suspended'))
  server.always('resume', flip('active'))
  return fake
}

export const basicsOf = ({ name, address, phone, openingHours, description }: Basics): Basics => ({
  name,
  address,
  phone,
  openingHours,
  description,
})

/** 생성과 수정의 폼 */
export function formParts(page: Page, name: '센터 생성' | '센터 기본 정보') {
  const form = page.getByRole('form', { name })
  const field = (label: string) => form.getByLabel(new RegExp(`^${label}`))
  return {
    form,
    name: field('센터 이름'),
    address: field('주소'),
    phone: field('전화번호'),
    hours: field('운영 시간'),
    intro: field('소개'),
    open: field('예약 오픈'),
    book: field('예약 마감'),
    cancel: field('취소 마감'),
    remind: field('수업 시작 전 알림'),
    wait: field('대기 정원'),
    submit: form.locator('button[type=submit]'),
    undo: form.getByRole('button', { name: '되돌리기' }),
    reread: button(page, '센터 기본 정보 다시 읽기'),
    asksCreate: page.getByRole('dialog', { name: '센터를 만들까요?' }),
    asksSave: page.getByRole('dialog', { name: '센터 기본 정보를 저장할까요?' }),
  }
}

export function detailParts(page: Page) {
  const detail = page.getByRole('region', { name: '센터 상세' })
  return {
    detail,
    title: (name: string) => detail.getByRole('heading', { name, level: 2 }),
    panel: (name: string) => detail.getByRole('region', { name }),
    reread: button(page, '센터 상세 다시 읽기'),
    enter: button(page, '센터 들어가기'),
    suspend: detail.getByRole('button', { name: /^(센터 정지|정지하는 중)$/ }),
    resume: detail.getByRole('button', { name: /^(센터 복구|복구하는 중)$/ }),
    asksSuspend: page.getByRole('dialog', { name: '센터를 정지할까요?' }),
    asksResume: page.getByRole('dialog', { name: '센터를 복구할까요?' }),
  }
}
