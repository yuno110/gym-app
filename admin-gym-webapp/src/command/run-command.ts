import { getCommandResult } from '../../../contracts/generated/admin/sdk.gen.js'
import type { AdminCommand } from '../../../contracts/generated/admin/types.gen.js'
import { callApi } from '@/api/client'
import { errorHandling } from '@/api/errors'
import { toReply, type ApiResult, type Rejected } from '@/api/result'
import type { Send } from '@/api/send'
import type { QueryName } from '@/lib/query'
import type { CommandQuestion } from './command-target'

/**
 * 변경 한 건. 화면은 만들기만 하고 보내는 일은 useCommand가 한다.
 *
 *   const revokePass = (centerId: string, passId: string, passName: string): Command<PassResult> => ({
 *     operation: 'revoke_pass', centerId, input: { passId }, confirm: 'x8', rereads: ['member'],
 *     label: { name: passName, done: '수강권을 회수했어요' },
 *     send: (options, requestId) => revoke({ ...options, path: { centerId, passId }, body: { requestId } }),
 *   })
 */
export type Command<R> = CommandQuestion & {
  /** 받은 options를 SDK에 그대로 펼치고 requestId를 본문에 넣는다. */
  send: (options: Parameters<Send<R>>[0], requestId: string) => ReturnType<Send<R>>
  /** 응답을 받지 못했을 때 확인하는 방법. 공지 셋만 reread이고, 서버에 묻지 않고 화면이 목록이나 상세를 다시 읽는다. */
  confirm: 'x8' | 'reread'
  /** 끝났거나 결과를 모를 때 다시 읽을 조회. 누른 화면을 떠났어도 다시 읽는다. */
  rereads: QueryName[]
  /** 끝나면 남겨 두지 않을 자료를 지우거나 끝난 값으로 바꾼다. 누른 화면을 떠났어도 다시 읽기 전에 부른다. 예: 거절한 신청자의 정보, 상단 바의 정지 표시 */
  forget?: () => void
  /** confirm이 reread인 변경의 결과를 모를 때, 화면에 알리기 전에 부른다. 누른 화면을 떠났어도 부른다. 예: 쓰던 공지를 맡아 둔다 */
  lost?: () => void
  /**
   * 끝난 것을 나중에 알았을 때 알릴 말. 무엇을 했는지 알아볼 이름과, 바로 끝났을 때 보이는 완료 문구다.
   * unsure는 confirm이 reread인 변경만 준다. 센터나 세션이 바뀌어 lost로 맡기지 못하는 때 결과를 모르게 됐다고 알린다.
   */
  label: { name: string; done: string; unsure?: string }
}

export type Outcome<R> =
  /** x8이면 서버에 물어 안 결과다. 임시 비밀번호는 응답에만 있다. */
  | { kind: 'done'; result: R; confirmed: 'response' | 'x8' }
  /** 서버가 거절했다. 효과가 없다. */
  | { kind: 'rejected'; code: string }
  /** 일시 장애가 이어졌다. 효과가 없고 같은 R로 다시 보낼 수 있다. */
  | { kind: 'busy' }
  /** 실행됐다는 뜻도, 안 됐다는 뜻도 아니다. 다시 보내지 않는다. */
  | { kind: 'unknown' }

/** 화면에 알릴 결과이거나, 세션이 바뀌어 알릴 곳이 없는 것 */
export type RunResult<R> =
  | Exclude<Outcome<R>, { kind: 'unknown' }>
  /** unanswered면 물어보지도 못한 것이다. 네트워크가 돌아오면 한 번 더 묻는다. */
  | { kind: 'unknown'; unanswered?: boolean }
  /** 세션이 바뀌어 결과를 받지 못했다. 같은 계정으로 다시 로그인하면 묻는다. */
  | { kind: 'held' }
  /** 세션이 바뀌었고, 앞의 거절로 효과가 없는 것을 안다. */
  | { kind: 'dropped' }

/** 일시 장애 뒤 같은 R로 다시 보내기까지 기다리는 시간 */
const RESEND_AFTER_MS = [1_000, 2_000]
const ASK_AGAIN_AFTER_MS = 2_000
const ASK_AGAIN_COUNT = 5

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** 서버가 처리하지 않았다고 분명히 답했는지. 500은 처리했는지 알 수 없다. */
const isRefusal = (result: ApiResult<unknown>): result is Rejected =>
  result.kind === 'rejected' && (result.status < 500 || errorHandling(result.code) === 'try-later')

/**
 * 변경을 보내 결과가 정해질 때까지 맡는다. isCurrent는 누른 때의 세션이 이어지고 있는지다.
 * 세션이 바뀌었으면 다른 계정의 토큰으로 나가지 않게 더 보내지도 묻지도 않는다.
 */
export async function runCommand<R>(
  command: Command<R>,
  requestId: string,
  isCurrent: () => boolean,
): Promise<RunResult<R>> {
  for (const wait of [0, ...RESEND_AFTER_MS]) {
    if (wait > 0) {
      await pause(wait)
      // 앞의 503은 효과가 없다.
      if (!isCurrent()) return { kind: 'dropped' }
    }
    const { result, refused } = await sendCommand(command, requestId)
    if (result.kind === 'stale') return { kind: refused ? 'dropped' : 'held' }
    if (result.kind === 'success') return { kind: 'done', result: result.data, confirmed: 'response' }
    if (!isRefusal(result)) {
      return command.confirm === 'x8' ? askResult(command, requestId, isCurrent) : { kind: 'unknown' }
    }
    if (errorHandling(result.code) !== 'try-later') return { kind: 'rejected', code: result.code }
  }
  return { kind: 'busy' }
}

/** callApi는 세션이 바뀌면 받은 답도 버린다. 거절이었거나 보내지도 않았으면 효과가 없으므로 그것만 적어 둔다. */
async function sendCommand<R>(command: Command<R>, requestId: string) {
  let refused = true
  const result = await callApi<R>(async (options) => {
    refused = false
    const sdk = await command.send(options, requestId)
    refused = isRefusal(toReply(sdk, false))
    return sdk
  })
  return { result, refused }
}

/**
 * 변경의 결과를 서버에 묻는다(X8). 원 요청의 센터로 묻고 변경은 다시 보내지 않는다.
 * 답을 받지 못하면 2초 간격으로 again번까지 다시 묻는다. 거절은 원 변경의 실패가 아니라 결과 모름이다.
 */
export async function askResult<R>(
  { operation, centerId, input }: CommandQuestion,
  requestId: string,
  isCurrent: () => boolean,
  again = ASK_AGAIN_COUNT,
): Promise<RunResult<R>> {
  const body = { operation, centerId, input, requestId } as AdminCommand
  for (let left = again; ; left -= 1) {
    const answer = await callApi((options) => getCommandResult({ ...options, body }))
    if (answer.kind === 'stale') return { kind: 'held' }
    if (answer.kind === 'success') {
      return answer.data?.state === 'DONE'
        ? { kind: 'done', result: answer.data.result as R, confirmed: 'x8' }
        : { kind: 'unknown' }
    }
    if (answer.kind === 'rejected' && answer.status < 500) return { kind: 'unknown' }
    if (left <= 0) return { kind: 'unknown', unanswered: true }
    await pause(ASK_AGAIN_AFTER_MS)
    if (!isCurrent()) return { kind: 'held' }
  }
}
