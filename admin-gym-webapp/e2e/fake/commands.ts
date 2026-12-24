import { expect, type Page } from '@playwright/test'
import type {
  BookingResultSuccess,
  ClassResultSuccess,
  ClassTypeResultSuccess,
  CommandResultSuccess,
  PassResultSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { succeed } from './auth'

// 변경 처리의 시험이 함께 쓰는 답. ID는 모두 지어낸 것이다.

export const PASS_MADE = succeed<PassResultSuccess>({ passId: 'pass-new' })
export const TYPE_MADE = succeed<ClassTypeResultSuccess>({ classTypeId: 'type-new' })
export const CLASS_SAVED = succeed<ClassResultSuccess>({ classId: 'k9' })
export const ATTENDED = succeed<BookingResultSuccess>({ bookingId: 'b1' })

/** 물어본 결과(X8). 그 요청을 찾았으면 원래의 결과가 온다. */
export const DONE = succeed<CommandResultSuccess>({ state: 'DONE', result: { passId: 'pass-new' } })
export const UNKNOWN = succeed<CommandResultSuccess>({ state: 'UNKNOWN' })

/** 1초, 2초처럼 기다리는 시간을 건너뛰게 화면의 시계를 붙든다. 화면을 연 뒤에 부르고, passUntil로 흘려보낸다. */
export async function holdClock(page: Page) {
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 60_000))
}

/** 요청이 count번이 될 때까지 붙든 시계를 조금씩 흘려보낸다. 앞의 응답을 화면이 받기 전에 시간을 건너뛰지 않는다. */
export async function passUntil(page: Page, requests: () => unknown[], count: number) {
  await expect(async () => {
    if (requests().length < count) await page.clock.runFor(500)
    expect(requests()).toHaveLength(count)
  }).toPass({ intervals: [50], timeout: 5_000 })
}
