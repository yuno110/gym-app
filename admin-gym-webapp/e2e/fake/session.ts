import type { Page } from '@playwright/test'
import type { Center } from '../../../contracts/generated/admin/types.gen.js'
import { APP_ADMIN, center, COACH, HEAD, type FakeAuth } from './auth'
import { enterFromList, staffCenter } from './centers'
import { move } from './frame'

// 역할마다 로그인된 브라우저로 화면을 연다. 모든 작업의 화면 시험이 함께 쓴다.
// 주소를 주지 않으면 그 역할의 첫 화면이다. 센터는 늘 c1이다.
// 상단 바와 계정 버튼은 소속을 확인하는 중에도 보인다. 그래서 확인이 끝나야 나오는 글자를 기다린다.

type Options = {
  path?: string
  /** 정지 센터 */
  suspended?: boolean
}

const c1 = (role: Center['role'], permissions: Center['permissions'], suspended = false): Center => ({
  ...center(role, permissions),
  centerStatus: suspended ? 'suspended' : 'active',
})

const shownInTopBar = (page: Page, text: string) => page.getByRole('banner').getByText(text, { exact: true }).waitFor()

export async function openAsHead(page: Page, server: FakeAuth, { path = '/', suspended }: Options = {}) {
  server.signIn({ ...HEAD, centers: [c1('head', [], suspended)] })
  await page.goto(path)
  await shownInTopBar(page, '가상 센터 c1')
}

export async function openAsCoach(
  page: Page,
  server: FakeAuth,
  permissions: Center['permissions'],
  { path = '/', suspended }: Options = {},
) {
  server.signIn({ ...COACH, centers: [c1('coach', permissions, suspended)] })
  await page.goto(path)
  await shownInTopBar(page, '가상 센터 c1')
}

/** 센터를 고르기 전의 앱 관리자 */
export async function openAsAppAdmin(page: Page, server: FakeAuth, { path = '/' }: Pick<Options, 'path'> = {}) {
  server.signIn(APP_ADMIN)
  await page.goto(path)
  await shownInTopBar(page, '앱 관리자 모드')
}

/** 센터 목록에서 c1을 골라 들어간 앱 관리자. path를 주면 들어간 뒤 새로고침 없이 그 주소로 옮긴다. */
export async function openAsAppAdminInCenter(page: Page, server: FakeAuth, { path, suspended }: Options = {}) {
  const c1 = staffCenter('c1', { centerStatus: suspended ? 'suspended' : 'active' })
  server.useCenters([c1, staffCenter('c2')])
  await openAsAppAdmin(page, server)
  await enterFromList(page, c1)
  await page.getByRole('heading', { name: '수업 일정' }).waitFor()
  if (path) await move(page, path)
}

/** 화면을 모두 만든 것처럼 메뉴를 다 켠다. 화면을 열기 전에 부른다. */
export const openAllMenus = (page: Page) => setAllReady(page, true)

/** 대시보드만 만든 것처럼 나머지 메뉴를 다 끈다. 화면을 열기 전에 부른다. */
export const closeOtherMenus = (page: Page) => setAllReady(page, false)

async function setAllReady(page: Page, ready: boolean) {
  await page.route('**/src/frame/menu.ts*', async (route) => {
    const response = await route.fetch()
    const code = await response.text()
    const body = code.replaceAll(/ready: (true|false)/g, `ready: ${ready}`)
    await route.fulfill({ response, body: body.replace(/(path: ['"]dashboard['"],\s*ready: )false/, '$1true') })
  })
}
