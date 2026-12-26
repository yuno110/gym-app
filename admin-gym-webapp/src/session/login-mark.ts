import { toReply, type Reply } from '@/api/result'
import type { Send } from '@/api/send'
import { readStored, removeStored, writeStored } from '@/lib/browser-storage'
import { sendWithCookieLock } from './cookie-lock'

/**
 * 이 브라우저에서 로그인할 때마다 바뀌는 표시. 모든 탭이 함께 봐야 하므로 localStorage다. 뜻이 없는 수라 누가 로그인했는지는 모른다.
 * 알림을 받지 않고 요청 앞에서 읽으므로, 멈춰 있던 탭도 놓치지 않는다. 저장소를 쓸 수 없으면 늘 같아 보여 토큰이 만료될 때 안다.
 */
const MARK = 'gym-admin-login'

/** 이 탭의 토큰을 받은 때의 표시 */
let seen: string | null = null

/** 갱신은 잠금 안에서 보내기 바로 전에 읽고, 토큰을 받으면 rememberLogin에 준다. 그사이에는 로그인이 끼지 못한다. */
export const readLoginMark = () => readStored('localStorage', MARK)

export function rememberLogin(mark: string | null) {
  seen = mark
}

/** 이 탭이 토큰을 받은 뒤 다른 탭에서 로그인했다. 같은 계정인지는 갱신해 봐야 안다. */
export const isLoginChanged = () => readLoginMark() !== seen

/**
 * 로그인과 번호 확인을 보낸다. 답을 받기 전에 화면이 닫혀도 다른 탭이 알 수 있게 표시를 먼저 바꾼다.
 * 거절됐거나 번호를 더 받아야 하면 로그인한 것이 아니므로 되돌린다. 다른 탭은 하던 일을 이어 간다.
 */
export function sendLogin<T extends object>(send: Send<T>): Promise<Reply<T>> {
  return sendWithCookieLock(async (options) => {
    const before = readLoginMark()
    writeStored('localStorage', MARK, String(Math.random()))
    const sdk = await send(options)
    const reply = toReply(sdk, false)
    if (reply.kind === 'rejected' || (reply.kind === 'success' && 'step' in reply.data)) {
      if (before === null) removeStored('localStorage', MARK)
      else writeStored('localStorage', MARK, before)
    } else {
      rememberLogin(readLoginMark())
    }
    return sdk
  })
}
