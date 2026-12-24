import type { Page } from '@playwright/test'
import type { CenterMemberResultSuccess } from '../../contracts/generated/admin/types.gen.js'
import { succeed } from './fake/auth'
import { confirm as confirmClass, CLASS_NEW, expectValues, fill, FILLED, openButton, pickVisibility, run as runClass, serveClassNew, setNow } from './fake/class-new'
import { makeType, rows as typeRows, TYPES_PATH } from './fake/class-types'
import { menus } from './fake/frame'
import { button } from './fake/login'
import { parts as memberParts, PEOPLE, personOf } from './fake/members'
import { confirm as confirmPass, FILLED_BODY, fillPass, form as passForm, passNew, run as runPass, servePasses } from './fake/passes'
import { parts as requestParts, requestOf, useRequests } from './fake/requests'
import { drawn } from './fake/press'
import { openAsHead } from './fake/session'
import { expect, test } from './fake/test'

// 단계 3의 이어진 두 흐름. 화면마다의 상태는 각 화면의 시험이 본다.

test.use({ workScreens: true })

const SCREENS = [[1440, 900], [360, 760]] as const

/** 메뉴에서 연다. 휴대폰은 하단 탭이나 "전체"다. */
async function openMenu(page: Page, name: string, tab: string | null = null) {
  const { subNav, tabBar } = menus(page)
  if (page.viewportSize()!.width >= 600) return subNav.getByRole('link', { name }).click()
  await tabBar.getByRole('link', { name: tab ?? '전체' }).click()
  if (!tab) await page.getByRole('main').getByRole('link', { name }).click()
}

for (const [width, height] of SCREENS) {
  test(`${width}px: 등록 신청을 승인하고 그 회원의 상세에서 수강권을 등록하면 새 수강권이 보인다`, async ({ page, server }) => {
    const { name, phone, birthDate } = requestOf('j2')
    useRequests(server)
    const fake = servePasses(server, [...PEOPLE, { ...personOf('m7'), centerMemberId: 'm14', name, phone, birthDate }])
    server.always('link', succeed<CenterMemberResultSuccess>({ centerMemberId: 'm14' }))
    await page.setViewportSize({ width, height })
    await openAsHead(page, server, { path: '/centers/c1/requests' })
    await requestParts(page).rows.getByRole('link', { name: '오예시' }).click()
    await requestParts(page).approve.click()
    await page.getByRole('dialog', { name: '등록 신청을 승인할까요?' }).getByRole('button', { name: '승인', exact: true }).click()
    await expect(requestParts(page).name).toHaveText('오예시 회원을 승인했어요')
    await page.getByRole('link', { name: '회원 상세로 가기' }).click()

    const { name: memberName, passes } = memberParts(page)
    await expect(page).toHaveURL('/centers/c1/members/m14')
    await expect(memberName).toHaveText('오예시')
    await expect(passes).toContainText('등록된 수강권이 없어요.')
    await passes.getByRole('link', { name: '수강권 등록' }).click()
    await expect(page).toHaveURL(passNew('m14'))
    // 휴대폰에서는 종류를 눌러서 편다.
    if (width < 600) await button(page, '골라 주세요').click()
    await fillPass(page)
    await passForm(page).submit.click()
    await expect(confirmPass(page)).toContainText('회원오예시010-0000-0201')
    await runPass(page).click()

    await expect(page).toHaveURL('/centers/c1/members/m14')
    await expect(page.getByRole('status').filter({ hasText: '수강권을 등록했어요' })).toBeVisible()
    await expect(passes.getByRole('listitem')).toHaveText(['그룹 20회권횟수제2027-01-12 ~ 2027-06-1120 / 20회 남음'])
    expect(server.bodies('approve')).toHaveLength(1)
    expect(fake.sent()).toEqual([{ ...FILLED_BODY, centerMemberId: 'm14' }])
    // 승인한 신청은 목록에 없다.
    await openMenu(page, '등록 신청', '등록 신청')
    await expect(requestParts(page).rows).toHaveCount(2)
  })

  test(`${width}px: 수업 종류를 만들고 그 종류로 수업을 개설하면 수업 상세가 열린다`, async ({ page, server }) => {
    await setNow(page)
    const fake = serveClassNew(server)
    await page.setViewportSize({ width, height })
    await openAsHead(page, server)
    await openMenu(page, '수업 종류')
    await expect(page).toHaveURL(TYPES_PATH)
    await makeType(page, '발레')
    await expect(typeRows(page)).toHaveCount(4)
    await openMenu(page, '수업 개설')
    await expect(page).toHaveURL(CLASS_NEW)
    await fill(page, { ...FILLED, type: '발레', title: '아침 발레' })
    await pickVisibility(page, '노출')
    await expectValues(page, { type: '발레', endDate: '2027-01-19' })
    await openButton(page).click()
    await drawn(confirmClass(page))
    await expect(confirmClass(page)).toContainText('수업아침 발레발레')
    await runClass(page).click()

    await expect(page).toHaveURL('/centers/c1/classes/made-class-1?date=2027-01-19&view=day')
    const detail = page.getByRole('region', { name: '수업 상세' })
    await expect(detail.getByRole('heading', { level: 2 })).toHaveText('아침 발레')
    if (width < 600) await button(page, /수업 정보/).click()
    await expect(page.getByRole('complementary', { name: '수업 정보' })).toContainText('발레')
    expect(fake.types.sent()).toHaveLength(1)
    expect(fake.sent()).toHaveLength(1)
    expect(fake.sent()[0]).toMatchObject({ classTypeId: 'made-1', title: '아침 발레', startsAt: '2027-01-19T19:00:00+09:00' })
  })
}
