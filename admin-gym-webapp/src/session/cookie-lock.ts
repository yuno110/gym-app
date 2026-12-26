import type { Reply } from '@/api/result'
import { sendOnce, type Send } from '@/api/send'
import { readStored, removeStored, writeStored } from '@/lib/browser-storage'

/** 보내는 동안에만 시작 시각을 이 이름으로 둔다. 쿠키를 모든 탭이 함께 쓰므로 탭마다 나뉘지 않는 localStorage다. */
const STARTED = 'gym-admin-cookie-started'
/** 닫힌 화면이 보낸 요청의 응답을 기다리는 시간. 보낸 때부터 잰다. */
const CUT_OFF_WAIT_MS = 3_000

/** 화면이 닫히는 중이다. 뒤로 가기로 되살아나면 풀린다. */
let closing = false
addEventListener('pagehide', () => {
  closing = true
})
addEventListener('pageshow', () => {
  closing = false
})

/**
 * 로그인 쿠키를 바꾸는 호출(로그인, 번호 확인, 로그아웃, 갱신)을 모든 탭에서 하나씩 보낸다.
 * 이미 쓴 갱신 쿠키를 다시 보내면 서버가 그 세션을 없애기 때문이다.
 *
 * 보내는 사이 화면이 닫히면 잠금도 풀린다. 그래도 keepalive라 요청은 끝까지 가고 새 쿠키가 저장된다.
 * 다음 호출은 그 쿠키가 올 때까지 잠깐 기다렸다가 보낸다. 시각을 두거나 읽지 못하면 기다리지 않고 보낸다.
 *
 * 잠금 안에서는 요청 하나만 보낸다. send 안에서 callApi, refreshAccess, 이 함수를 부르면
 * 자기가 쥔 잠금을 기다리며 멈춘다. send는 받은 signal과 keepalive를 꼭 SDK에 넣는다.
 *
 * 로그인과 번호 확인은 login-mark.ts의 sendLogin이 이것을 부른다.
 *
 *   sendWithCookieLock((options) => adminLogout({ ...options, headers: ADMIN_REQUEST }))
 */
export async function sendWithCookieLock<T>(send: Send<T>): Promise<Reply<T>> {
  let sending = false
  const sendInTurn = async () => {
    sending = true
    await waitForCutOff()
    writeStored('localStorage', STARTED, String(Date.now()))
    try {
      return await sendOnce(send, { keepalive: true })
    } finally {
      // 닫히는 화면에서는 요청이 가는 중이어도 fetch가 실패로 끝난다. 다음 화면이 알 수 있게 시각을 둔다.
      if (!closing) removeStored('localStorage', STARTED)
    }
  }
  try {
    return await navigator.locks.request('gym-admin-cookie', sendInTurn)
  } catch (error) {
    if (sending) throw error
    // 쿠키와 사이트 데이터를 막은 브라우저는 잠금도 거절한다. 갱신 쿠키도 저장되지 않으므로 잠금 없이 보낸다.
    return sendInTurn()
  }
}

/** 잠금을 쥐었는데 시각이 남아 있으면 그 요청을 보낸 화면은 응답을 받기 전에 닫힌 것이다. */
async function waitForCutOff() {
  const started = readStored('localStorage', STARTED)
  if (started === null) return
  const passed = Date.now() - Number(started)
  // PC의 시계가 뒤로 갔으면 passed가 음수다. 정한 시간보다 오래 기다리지 않는다.
  const left = Math.min(CUT_OFF_WAIT_MS, CUT_OFF_WAIT_MS - passed)
  if (left > 0) await new Promise((resolve) => setTimeout(resolve, left))
}
