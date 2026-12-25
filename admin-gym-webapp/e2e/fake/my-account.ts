import { expect, type Page } from '@playwright/test'
import type {
  AdminOtpCancelRequest,
  AdminOtpConfirmRequest,
  EmptySuccess,
  OtpReplacementResultSuccess,
  OtpReplacementSuccess,
  OtpStatus,
  OtpStatusSuccess,
  PasswordRequest,
} from '../../../contracts/generated/admin/types.gen.js'
import { disconnect, reject, succeed, type FakeAuth } from './auth'
import { accountButton } from './frame'
import { button, PASSWORD } from './login'
import { drawn } from './press'
import { FAKE_QR_PNG } from './qr'

// AW-04 계정 메뉴에서 여는 창: 비밀번호 변경과 OTP 다시 등록

type Answer = Parameters<FakeAuth['always']>[1]

/** 새 인증 앱의 번호. 다른 번호는 틀린 것이다. */
export const NEW_CODE = '000456'
export const WRONG_CODE = '000999'

/** 지금 비밀번호는 PASSWORD다. 확인과 저장은 backend처럼 답한다. */
export function servePassword(server: FakeAuth) {
  let verified = false
  let current = PASSWORD
  server.always('password-check', (route) => {
    verified = (route.request().postDataJSON() as PasswordRequest).password === current
    return (verified ? succeed<EmptySuccess>({}) : reject(400, 'INVALID_INPUT'))(route)
  })
  server.always('password', (route) => {
    if (!verified) return reject(403, 'REAUTH_REQUIRED')(route)
    verified = false
    return succeed<EmptySuccess>({})(route)
  })
  return {
    /** 저장은 처리되고 답을 잃는다. 브라우저가 스스로 다시 보낸 둘째의 거절만 화면에 온다. route.abort로는 브라우저가 다시 보내지 않는다. */
    loseSave: (second: Answer) =>
      server.next('password', (route) => {
        verified = false
        current = (route.request().postDataJSON() as PasswordRequest).password
        return second(route)
      }),
  }
}

/** 후보를 만들고 확인하고 취소하는 것을 backend처럼 한다. 등록 버전은 3에서 시작한다. */
export function serveOtp(server: FakeAuth) {
  const now: { version: number; latest: { id: string; state: OtpStatus['state'] } | null; made: number } = {
    version: 3,
    latest: null,
    made: 0,
  }
  const start = () => {
    now.made += 1
    now.latest = { id: `replace-${now.made}`, state: 'pending' }
    return now.latest.id
  }
  const replace: Answer = (route) => {
    if ((route.request().postDataJSON() as PasswordRequest).password !== PASSWORD) return reject(400, 'INVALID_INPUT')(route)
    return succeed<OtpReplacementSuccess>({
      replacementId: start(),
      qrPng: FAKE_QR_PNG,
      expiresAt: '2027-01-12T10:05:00Z',
      version: now.version,
    })(route)
  }
  const confirm: Answer = (route) => {
    const { replacementId, expectedVersion, code } = route.request().postDataJSON() as AdminOtpConfirmRequest
    const { latest } = now
    if (latest?.id !== replacementId || latest.state !== 'pending' || expectedVersion !== now.version) {
      return reject(409, 'STATE_CHANGED')(route)
    }
    if (code !== NEW_CODE) return reject(400, 'INVALID_INPUT')(route)
    now.version += 1
    latest.state = 'completed'
    return succeed<OtpReplacementResultSuccess>({ replacementId, state: 'completed', version: now.version })(route)
  }
  const cancel: Answer = (route) => {
    const { replacementId } = route.request().postDataJSON() as AdminOtpCancelRequest
    if (now.latest?.id !== replacementId || now.latest.state !== 'pending') return reject(409, 'STATE_CHANGED')(route)
    now.latest.state = 'cancelled'
    return succeed<OtpReplacementResultSuccess>({ replacementId, state: 'cancelled', version: now.version })(route)
  }
  server.always('replacements', replace)
  server.always('confirm', confirm)
  server.always('cancel', cancel)
  server.always('status', (route) =>
    succeed<OtpStatusSuccess>({
      registered: true,
      version: now.version,
      replacementId: now.latest?.id ?? null,
      state: now.latest?.state ?? 'none',
      expiresAt: null,
    })(route),
  )
  return {
    now,
    start,
    /** 다음 확인은 서버가 처리하지만 답이 오지 않는다. */
    loseConfirm: () =>
      server.next('confirm', async (route) => {
        const { replacementId } = route.request().postDataJSON() as AdminOtpConfirmRequest
        Object.assign(now, { version: now.version + 1, latest: { id: replacementId, state: 'completed' } })
        await disconnect(route)
      }),
    canceled: () => (server.bodies('cancel') as AdminOtpCancelRequest[]).map(({ replacementId }) => replacementId),
  }
}

/** 계정 메뉴에서 창을 열고, 화면에 나와 누름을 받을 때까지 기다린다. */
export async function openFromMenu(page: Page, name: '비밀번호 변경' | 'OTP 다시 등록') {
  await accountButton(page).click()
  await button(page, name).click()
  const dialog = page.getByRole('dialog', { name })
  await drawn(dialog)
  return dialog
}

/** 다른 사이트로 가며 화면이 숨은 바로 그때, 멈추기 전에 화면에 남은 칸의 값과 그림을 준다. */
export const leftWhenHidden = (page: Page) =>
  page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    const values = [...document.querySelectorAll<HTMLInputElement>('input:not([hidden])')].map((it) => it.value)
    return [...values.filter(Boolean), ...[...document.querySelectorAll('img')].map((it) => it.src)]
  })

/** 창의 버튼. 처리 중에는 이름이 바뀐다. */
export const inDialog = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true })

/** 아래쪽의 닫기. 휴대폰 위쪽의 닫기와 이름이 같다. */
export const closeButton = (page: Page) => inDialog(page, '닫기').filter({ visible: true }).last()

export async function expectClosed(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
