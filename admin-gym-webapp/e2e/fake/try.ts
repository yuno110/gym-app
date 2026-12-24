import type { Page } from '@playwright/test'
import { button } from './login'
import { drawn } from './press'

// 변경 처리와 입력 부품의 시험용 화면(src/dev/TryPage.tsx)

export const TRY = '/centers/c1/try'
export const tryTitle = (page: Page) => page.getByRole('heading', { name: '부품 시험', level: 1 })
export const dialog = (page: Page, name: string) => page.getByRole('dialog', { name })
export const ASK = '수강권을 등록할까요?'
export const issueForm = (page: Page) => page.getByRole('form', { name: '수강권 등록' })
export const submit = (page: Page) => issueForm(page).getByRole('button', { name: /^등록/ })

/** 시안 new-filled의 값으로 폼을 채운다. */
export async function fillIssue(page: Page) {
  const form = issueForm(page)
  await form.getByLabel('수강권 이름').fill('그룹 20회권')
  await form.getByRole('radio', { name: '횟수제' }).check()
  await form.getByLabel('시작일').fill('2027-01-12')
  await form.getByLabel('종료일').fill('2027-06-11')
  await form.getByLabel('전체 횟수').fill('20')
  await form.getByLabel('취소 가능 횟수').fill('10')
  await form.getByLabel('시작 시각').fill('18:00')
  await form.getByRole('combobox', { name: '수업 종류' }).selectOption('요가')
  const picker = form.getByRole('button', { name: '골라 주세요', exact: true })
  if (await picker.isVisible()) await picker.click()
  await form.getByRole('checkbox', { name: '요가' }).check()
  await form.getByRole('checkbox', { name: '그룹 필라테스' }).check()
}

/** 채워서 확인창까지 연다. */
export async function askIssue(page: Page) {
  await fillIssue(page)
  await submit(page).click()
  await drawn(dialog(page, ASK))
}

/** 확인창의 실행 */
export const run = (page: Page, name = '등록') => page.getByRole('dialog').getByRole('button', { name, exact: true })

const ASK_TYPE = '이 이름으로 수업 종류를 만들까요?'

/** 작은 확인창으로 수업 종류를 만들기 직전까지. 붙든 시계에서는 창이 나온 때가 오지 않으므로 askTypeHeld를 쓴다. */
export async function askType(page: Page, name: string) {
  await askTypeHeld(page, name)
  await drawn(dialog(page, ASK_TYPE))
}

/** 시계를 붙든 채 확인창까지 연다. 누르기 전에 page.clock.runFor(100)으로 창이 나오게 한다. */
export async function askTypeHeld(page: Page, name: string) {
  await page.getByLabel('종류 이름').fill(name)
  await button(page, '만들기').click()
  await dialog(page, ASK_TYPE).waitFor()
}
