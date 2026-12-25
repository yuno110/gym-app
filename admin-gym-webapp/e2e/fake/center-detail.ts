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

// AW-72 센터 상세의 가짜 자료와 화면의 자리. 시안(flow-2-centers.html)의 센터 여덟 곳을 함께 쓴다.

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
const APP_ACCOUNT: StaffAccount = { accountId: 'account-admin', centerId: null, loginId: 'example-admin', role: 'app_admin', version: null }

type StateBody = { expectedStatusVersion: number; reason: string; requestId: string }

/** 센터의 목록, 상세, 정지와 복구, 계정 목록. 서버처럼 버전을 견주고 상태를 바꾼다. */
export function serveCenters(server: FakeAuth, centers: readonly StaffCenter[] = MOCKUP_CENTERS) {
  const details = new Map<string, PlatformCenter>()
  const fake = {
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
  server.always('platformCenters', (route) => succeed<StaffCentersSuccess>([...details.values()].map(toRow))(route))
  server.always('accounts', (route) => succeed<StaffAccountsSuccess>(fake.accounts)(route))
  for (const center of centers) {
    details.set(center.centerId, detailOf(center))
    server.always(center.centerId, (route) => succeed<PlatformCenterSuccess>(fake.now(center.centerId))(route))
  }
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
