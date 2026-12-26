import type { Page } from '@playwright/test'
import { reject } from './fake/auth'
import { serveClasses } from './fake/classes'
import { CLASS_NEW, serveClassNew } from './fake/class-new'
import { serveEdit } from './fake/class-edit'
import { move } from './fake/frame'
import { button } from './fake/login'
import { useMembers } from './fake/members'
import { serveNotices } from './fake/notices'
import { passPath, serveRevoke } from './fake/pass-detail'
import { passNew, servePasses } from './fake/passes'
import { openAsAppAdminInCenter, openAsHead } from './fake/session'
import { expect, test } from './fake/test'

// 주소의 ID가 UUID 모양이 아니면 서버는 없는 대상과 달리 INVALID_INPUT으로 거절한다. 다시 시도해도 같으므로 없는 대상과 같게 다룬다.
test.use({ workScreens: true })

const wrongId = reject(400, 'INVALID_INPUT')
const NOTICE_MISSING = '이 공지를 볼 수 없어요공지 목록에서 다시 확인해 주세요.공지 목록으로'
const main = (page: Page) => page.getByRole('main')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const NO_MEMBER = '회원 정보를 볼 수 없어 목록으로 돌아왔어요'
const NO_CLASS = '수업 정보를 볼 수 없어 일정으로 돌아왔어요'

for (const [name, path] of [
  ['회원 상세', '/centers/c1/members/abc'],
  ['수강권 등록', passNew('abc')],
  ['수강권 상세', passPath('abc', 'p1')],
]) {
  test(`${name}: 회원의 ID가 틀린 주소는 회원 목록으로 가서 알린다`, async ({ page, server }) => {
    if (name === '회원 상세') useMembers(server)
    else if (name === '수강권 등록') servePasses(server)
    else serveRevoke(server)
    server.always('abc', wrongId)
    await openAsHead(page, server, { path })
    await expect(toast(page, NO_MEMBER)).toBeVisible()
    await expect(page).toHaveURL('/centers/c1/members')
    await expect(button(page, '다시 시도')).toHaveCount(0)
    expect(server.calls().filter((call) => call === 'abc')).toHaveLength(1)
  })
}

test('수업 상세: ID가 틀린 주소는 보던 날짜와 보기의 일정으로 가서 알린다. 앱 관리자도 그 센터에 남는다', async ({ page, server }) => {
  const fake = serveClasses(server)
  fake.answers.info = wrongId
  fake.answers.roster = wrongId
  await openAsHead(page, server, { path: '/centers/c1/classes/abc?date=2027-01-14&view=week' })
  await expect(toast(page, NO_CLASS)).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/classes?date=2027-01-14&view=week')

  await openAsAppAdminInCenter(page, server)
  await move(page, '/centers/c1/classes/abc?date=2027-01-14&view=week')
  await expect(toast(page, NO_CLASS)).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/classes?date=2027-01-14&view=week')
  await expect(page.getByRole('banner')).toContainText('가상 센터 c1')
})

test('수업 상세: 명단만 ID가 틀렸다고 거절돼도 일정으로 간다', async ({ page, server }) => {
  const fake = serveClasses(server)
  fake.answers.roster = wrongId
  await openAsHead(page, server, { path: '/centers/c1/classes/k7?date=2027-01-12&view=day' })
  await expect(toast(page, NO_CLASS)).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/classes?date=2027-01-12&view=day')
})

test('수업 수정: ID가 틀린 주소는 보던 날짜의 일정으로 가서 알린다', async ({ page, server }) => {
  const fake = serveEdit(server)
  fake.answers.info = wrongId
  await openAsHead(page, server, { path: '/centers/c1/classes/abc/edit?date=2027-01-14&view=day' })
  await expect(toast(page, NO_CLASS)).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/classes?date=2027-01-14&view=day')
})

test('수업 개설: 복사할 수업의 ID가 틀린 주소는 일정으로 가서 알린다', async ({ page, server }) => {
  const fake = serveClassNew(server)
  fake.lists.answers.info = wrongId
  await openAsHead(page, server, { path: `${CLASS_NEW}?copy=abc` })
  await expect(toast(page, NO_CLASS)).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/classes')
})

for (const [name, path] of [
  ['공지 상세', '/centers/c1/notices/abc'],
  ['공지 수정', '/centers/c1/notices/abc/edit'],
]) {
  test(`${name}: ID가 틀린 주소는 볼 수 없는 공지라고 알리고 다시 시도하게 하지 않는다`, async ({ page, server }) => {
    serveNotices(server)
    server.always('abc', wrongId)
    await openAsHead(page, server, { path })
    await expect(main(page)).toContainText(NOTICE_MISSING)
    await expect(page).toHaveURL(path!)
    await expect(button(page, '다시 시도')).toHaveCount(0)
    // 권한 때문이 아니므로 소속을 다시 묻지 않는다.
    expect(server.calls().filter((call) => call === 'me')).toHaveLength(1)
    await main(page).getByRole('link', { name: '공지 목록으로' }).last().click()
    await expect(page).toHaveURL('/centers/c1/notices')
  })
}

test('일정: 날짜 조건이 거절된 것은 틀린 ID와 섞이지 않고 그 자리의 오류로 남는다', async ({ page, server }) => {
  const fake = serveClasses(server)
  fake.answers.list = wrongId
  await openAsHead(page, server, { path: '/centers/c1/classes?date=2027-01-14&view=week' })
  await expect(main(page).getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL('/centers/c1/classes?date=2027-01-14&view=week')
  await expect(toast(page, NO_CLASS)).toHaveCount(0)
  expect(server.calls().filter((call) => call === 'me')).toHaveLength(1)
})
