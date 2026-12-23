import { useEffect, useRef, useState } from 'react'
import { adminLogin, adminOtpEnroll, adminOtpVerify } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { Access, AdminLoginRequest } from '../../../../contracts/generated/admin/types.gen.js'
import { callApi } from '@/api/client'
import type { ApiResult } from '@/api/result'
import { ADMIN_REQUEST } from '@/api/send'
import { waitFor, type Wait } from '@/lib/use-countdown'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { sendWithCookieLock } from '@/session/cookie-lock'
import { checkEntry, enterSession } from '@/session/entry'
import { useSession } from '@/session/session'

/** 아이디와 비밀번호 단계에 보일 오류 */
export type LoginProblem =
  | { kind: 'wrong' | 'limited' | 'down' | 'otp-expired' | 'otp-void' | 'otp-lost' }
  | { kind: 'locked'; wait: Wait }

export type Qr = { state: 'loading'; again: boolean } | { state: 'ready'; png: string } | { state: 'failed' }

/** challengeId와 QR은 이 상태에만 둔다. 단계를 벗어나면 사라진다. */
export type LoginStep =
  /** returned는 번호 단계에서 돌아온 것이다. */
  | { name: 'password'; returned: boolean }
  | { name: 'enroll'; challengeId: string; qr: Qr }
  | { name: 'verify'; challengeId: string }

/** 로그인의 단계와 요청. 어떤 오류에도 요청을 저절로 다시 보내지 않는다. */
export function useLogin() {
  const sessionNo = useSession((state) => state.sessionNo)
  const [step, setStep] = useState<LoginStep>({ name: 'password', returned: false })
  const [loginId, setLoginId] = useState('')
  const [problem, setProblem] = useState<LoginProblem | null>(null)
  const { busy, run } = useOneAtATime()
  /** 세션이 끝난 이유의 안내를 닫은 세션 번호 */
  const [closedReason, setClosedReason] = useState<number | null>(null)
  const visit = useRef(0)

  // 화면을 떠난 뒤 온 응답은 버린다.
  useEffect(
    () => () => {
      visit.current += 1
    },
    [],
  )

  /** 하나씩 보낸다. 화면을 떠났으면 결과를 처리하지 않는다. */
  function sendOne<T, R>(send: () => Promise<T>, handle: (reply: T) => Promise<R>): Promise<R | undefined> {
    return run(async () => {
      const current = visit.current
      const reply = await send()
      if (visit.current === current) return handle(reply)
    })
  }

  function clearNotices() {
    setProblem(null)
    setClosedReason(sessionNo)
  }

  /** 시도와 QR을 버리고 아이디와 비밀번호부터 다시 받는다. */
  function restart(reason: LoginProblem | null = null) {
    setStep({ name: 'password', returned: true })
    setProblem(reason)
  }

  async function enter(access: Access) {
    await enterSession(access)
    // 확인하는 사이 세션이 끝났으면 이 화면에 남는다.
    setStep({ name: 'password', returned: false })
  }

  function submitPassword(body: AdminLoginRequest) {
    clearNotices()
    setLoginId(body.loginId)
    return sendOne(
      () =>
        sendWithCookieLock(({ signal, keepalive }) => adminLogin({ signal, keepalive, headers: ADMIN_REQUEST, body })),
      async (reply) => {
        if (reply.kind !== 'success') {
          const found = lockOf(reply) ?? { kind: codeOf(reply) === 'INVALID_INPUT' ? 'wrong' : 'down' }
          setProblem(found)
          return found.kind
        }
        if (!('step' in reply.data)) return enter(reply.data)
        const { challengeId } = reply.data
        if (reply.data.step === 'verify') setStep({ name: 'verify', challengeId })
        else await receiveQr(challengeId, false)
      },
    )
  }

  /** 앞의 QR은 요청하는 순간 지운다. 새 QR이 나오면 쓸 수 없기 때문이다. */
  async function receiveQr(challengeId: string, again: boolean) {
    const current = visit.current
    setStep({ name: 'enroll', challengeId, qr: { state: 'loading', again } })
    const reply = await callApi(({ signal }) =>
      adminOtpEnroll({ signal, headers: ADMIN_REQUEST, body: { challengeId } }),
    )
    if (visit.current !== current) return
    if (reply.kind === 'success') {
      return setStep({ name: 'enroll', challengeId, qr: { state: 'ready', png: reply.data.qrPng } })
    }
    const ended = endOfAttempt(reply)
    if (ended) return restart(ended)
    // 형식이 틀린 시도다. 다시 받아도 같다.
    if (codeOf(reply) === 'INVALID_INPUT') return restart({ kind: 'otp-void' })
    setStep({ name: 'enroll', challengeId, qr: { state: 'failed' } })
  }

  function requestQrAgain() {
    if (step.name !== 'enroll') return
    const { challengeId } = step
    return run(() => receiveQr(challengeId, true))
  }

  function openCodeStep() {
    if (step.name === 'enroll') setStep({ name: 'verify', challengeId: step.challengeId })
  }

  /** wrong과 down이면 같은 시도를 이어 쓴다. */
  function submitCode(code: string) {
    if (step.name !== 'verify') return
    const { challengeId } = step
    return sendOne(
      () =>
        sendWithCookieLock(({ signal, keepalive }) =>
          adminOtpVerify({ signal, keepalive, headers: ADMIN_REQUEST, body: { challengeId, code } }),
        ),
      async (reply): Promise<'wrong' | 'down' | undefined> => {
        if (codeOf(reply) === 'INVALID_INPUT') return 'wrong'
        if (codeOf(reply) === 'TEMPORARILY_UNAVAILABLE') return 'down'
        if (reply.kind === 'success') await enter(reply.data)
        // 끝난 시도가 아니면 응답을 잃었거나 서버 오류다. 로그인됐는지 모르므로 번호를 다시 보내지 않는다.
        else restart(endOfAttempt(reply) ?? { kind: 'otp-lost' })
      },
    )
  }

  return {
    step,
    loginId,
    problem,
    busy,
    showSignedOutReason: closedReason !== sessionNo,
    clearNotices,
    restart: () => restart(),
    submitPassword,
    requestQrAgain,
    openCodeStep,
    submitCode,
  }
}

/** 본인과 소속을 확인하지 못했을 때의 "다시 시도". 로그인은 다시 보내지 않는다. */
export function useAccountCheck() {
  const phase = useSession((state) => state.view.phase)
  const { busy, run } = useOneAtATime()
  return { failed: phase === 'check-failed' || busy, busy, retry: () => run(checkEntry) }
}

function codeOf(reply: ApiResult<unknown>): string | null {
  return reply.kind === 'rejected' ? reply.code : null
}

/** 기다릴 시간을 모르면 막지 않고 시간도 말하지 않는다. */
function lockOf(reply: ApiResult<unknown>): LoginProblem | null {
  if (reply.kind !== 'rejected' || reply.code !== 'LOGIN_LOCKED') return null
  return reply.retryAfterSeconds
    ? { kind: 'locked', wait: waitFor(reply.retryAfterSeconds) }
    : { kind: 'limited' }
}

/** 이 로그인 시도를 더 이어 갈 수 없는 거절 */
function endOfAttempt(reply: ApiResult<unknown>): LoginProblem | null {
  switch (codeOf(reply)) {
    case 'OTP_EXPIRED':
      return { kind: 'otp-expired' }
    case 'STATE_CHANGED':
    case 'ACCESS_DENIED':
      return { kind: 'otp-void' }
    default:
      return lockOf(reply)
  }
}
