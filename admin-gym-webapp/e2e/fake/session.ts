import type { Page } from '@playwright/test'
import type { Center } from '../../../contracts/generated/admin/types.gen.js'
import type { ChosenCenter } from '../../src/access/scope'
import { APP_ADMIN, center, COACH, HEAD, type FakeAuth } from './auth'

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

/**
 * 센터 c1을 골라 들어간 앱 관리자. 고르는 화면이 아직 없어 개발 서버가 내주는 앱 모듈에 직접 넣는다.
 * 작업 1-5가 센터 목록에서 고르는 것으로 바꾼다.
 */
export async function openAsAppAdminInCenter(
  page: Page,
  server: FakeAuth,
  { path = '/centers/c1/classes', suspended }: Options = {},
) {
  await openAsAppAdmin(page, server)
  const { centerId, centerName: name, centerStatus } = c1('head', [], suspended)
  const chosen: ChosenCenter = { centerId, name, centerStatus }
  await page.evaluate(
    async ([scope, routes, chosen, path]) => {
      const { useChosenCenter } = (await import(scope)) as typeof import('../../src/access/scope')
      const { router } = (await import(routes)) as typeof import('../../src/app/routes')
      useChosenCenter.setState({ center: chosen })
      await router.navigate(path)
    },
    ['/src/access/scope.ts', '/src/app/routes.tsx', chosen, path] as const,
  )
}

/** 화면을 모두 만든 것처럼 메뉴를 다 켠다. 화면을 열기 전에 부른다. */
export async function openAllMenus(page: Page) {
  await page.route('**/src/frame/menu.ts*', async (route) => {
    const response = await route.fetch()
    const code = await response.text()
    await route.fulfill({ response, body: code.replaceAll(/ready: false/g, 'ready: true') })
  })
}
