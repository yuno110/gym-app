import type { RosterSuccess } from '../../contracts/generated/admin/types.gen.js'
import { succeed } from './fake/auth'
import { setNow } from './fake/class-new'
import { LIVE, rosterOf, serveClasses, WEEK } from './fake/classes'
import { byCoach, HISTORY, row, serveHistory } from './fake/history'
import { LONG_NAMES } from './fake/members'
import { openAsHead } from './fake/session'
import { LIST, rows, serveTemplates, TEMPLATES } from './fake/templates'
import { ALL_WIDTHS, expect, look, test } from './fake/test'

// 서버가 받는 가장 긴 이름(수업 100자, 강사와 수업 종류 50자)이 화면을 옆으로 밀지 않는다. 아이디는 30자다. 템플릿 이름은 100자다. 회원과 수강권의 이름은 members.spec.ts가 본다.
test.use({ workScreens: true })

const DAY = '/centers/c1/classes?date=2027-01-12'

for (const [kind, long] of Object.entries(LONG_NAMES)) {
  const short = long.slice(0, 50).trim()
  const classes = WEEK.map((it) => ({ ...it, title: long, classTypeName: short, instructorName: short }))

  test(`${kind}: 수업, 종류, 강사의 긴 이름이 수업 일정에서 넘치지 않는다`, async ({ page, server }) => {
    serveClasses(server, classes)
    await openAsHead(page, server, { path: DAY })
    const row = page.getByRole('region', { name: '수업 일정' }).getByRole('listitem').first()
    await expect(row).toContainText(`${short} · ${short} 강사`)
    await look(page, ALL_WIDTHS)
  })

  test(`${kind}: 수업, 종류, 강사의 긴 이름이 수업 상세에서 넘치지 않는다`, async ({ page, server }) => {
    serveClasses(server, classes)
    await openAsHead(page, server, { path: `/centers/c1/classes/${LIVE.classId}?date=2027-01-12` })
    await expect(page.getByRole('region', { name: '수업 상세' }).locator('header')).toContainText(`${short} · ${short} 강사`)
    await look(page, ALL_WIDTHS)
  })

  test(`${kind}: 긴 이름의 템플릿이 "대기 예약 규칙대로"와 함께 템플릿 목록에서 넘치지 않는다`, async ({ page, server }) => {
    serveTemplates(server, [{ ...TEMPLATES[1]!, name: long, title: long, classTypeName: short, instructorName: short, waitCapacity: null }])
    await openAsHead(page, server, { path: LIST })
    await expect(rows(page).getByText('대기 예약 규칙대로', { exact: true })).toBeVisible()
    await look(page, [...ALL_WIDTHS, 599, 600])
  })
}

test('휴대폰의 처리 이력에서 아이디가 30자여도 한 일과 대상이 좁아지지 않는다', async ({ page, server }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await setNow(page)
  serveHistory(server, [row(byCoach('w'.repeat(30)), '2027-01-12 19:05', 'set_attendance', 'booking', { targetLabel: '저녁 리포머 밸런스' })])
  await openAsHead(page, server, { path: HISTORY })
  const target = page.getByText('저녁 리포머 밸런스', { exact: true })
  expect((await target.boundingBox())!.width).toBeGreaterThan(130)
  await look(page, ALL_WIDTHS)
})

test('휴대폰의 명단에서 이름이 두 줄이어도 "대기에서 확정"과 겹치지 않고, 한 줄이면 이름 바로 아래에 있다', async ({ page, server }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const names = ['이샘플', LONG_NAMES.joined.slice(0, 20), LONG_NAMES.spaced]
  const fake = serveClasses(server)
  const roster = rosterOf(LIVE)
  const confirmed = roster.confirmed.slice(0, 3).map((entry, index) => ({ ...entry, name: names[index]!, waitNo: '7' }))
  fake.answers.roster = succeed<RosterSuccess>({ ...roster, confirmed })
  await openAsHead(page, server, { path: `/centers/c1/classes/${LIVE.classId}?date=2027-01-12` })
  const notes = page.getByText('대기에서 확정')
  await expect(notes).toHaveCount(3)
  const gaps = await notes.evaluateAll((notes) =>
    notes.map((note) => {
      const button = note.previousElementSibling!
      const name = button.querySelector('span')!.getBoundingClientRect()
      const at = note.getBoundingClientRect()
      // 이름이 누르는 자리(44px)의 가운데에 있고, 작은 글이 이름의 줄 바로 아래에서 시작한다.
      return { gap: Math.floor(at.top - name.bottom), lines: Math.round(name.height / 24) }
    }),
  )
  expect(gaps.map(({ gap }) => gap)).toEqual([0, 0, 0])
  expect(gaps[0]!.lines).toBe(1)
  expect(gaps[1]!.lines).toBeGreaterThan(1)
  await look(page, [360])
})
