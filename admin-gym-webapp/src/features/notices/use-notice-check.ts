import { useEffect, useEffectEvent, useState } from 'react'
import { useSuspendedCheck } from '@/access/check-suspended'
import { errorHandling } from '@/api/errors'
import type { CommandState } from '@/command/use-command'

/**
 * 수정이나 삭제가 409 STATE_CHANGED로 거절된 까닭을 확인한다. 이미 지워졌거나 그사이 센터가 정지됐다.
 * 정지를 확인하면서 그 공지도 다시 읽는다(reread). 다 읽기 전에는 지워졌는지 모르므로 정지라고 말하지 않는다.
 * 지워졌는지는 다시 읽은 공지(useNotice의 deleted)로 안다. 그때는 화면이 목록으로 간다.
 */
export function useNoticeCheck(state: CommandState, reread: () => Promise<unknown>) {
  const check = useSuspendedCheck(state)
  const refused = state.kind === 'rejected' && errorHandling(state.code) === 'reread'
  /** 공지를 다시 읽은 거절 */
  const [readFor, setReadFor] = useState<CommandState>()
  const read = useEffectEvent(() => void reread().then(() => setReadFor(state)))
  useEffect(() => {
    if (refused) read()
  }, [refused, state])
  return refused && readFor !== state ? { ...check, result: 'checking' as const, blocks: true } : check
}
