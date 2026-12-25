import { useState } from 'react'
import { suspendedNotice } from '@/access/suspended-notice'
import { useTargetCheck } from '@/access/use-target-check'
import type { useTemplates } from '@/api/shared-queries'
import type { CommandWords } from '@/command/command-words'
import type { CommandState } from '@/command/use-command'
import type { NoticeText } from '@/ui/CommandNotice'

const GONE: NoticeText = {
  title: '이미 지워진 템플릿이에요',
  text: '다른 사람이 먼저 지웠어요. 목록에서 다시 확인해 주세요.',
}

/** 거절된 까닭을 알려고 목록을 새로 읽는다. */
export type Reread = ReturnType<typeof useTemplates>['refetch']

/**
 * 템플릿의 변경이 409 STATE_CHANGED로 거절된 까닭. 센터가 정지됐거나 다른 사람이 먼저 지웠다.
 * 정지를 확인하면서 목록도 새로 읽고, 정지가 아닐 때만 지워졌다고 한다. 둘 다 아니거나 목록을 읽지 못했으면
 * 다시 누르게 한다. 등록은 지워질 대상이 없어 classTemplateId를 주지 않는다.
 */
export function useTemplateCheck(
  state: CommandState,
  reread: Reread,
  words: CommandWords,
  { classTemplateId, noInput }: { classTemplateId?: string; noInput?: boolean },
) {
  /** 다시 읽은 목록에 이 템플릿이 없었다. 지운 것은 돌아오지 않으므로 창을 닫고 정지를 다시 확인한 뒤에도 그대로다. */
  const [missing, setMissing] = useState(false)
  const check = useTargetCheck(state, async () => {
    if (classTemplateId === undefined) return
    const { data, isSuccess } = await reread()
    if (isSuccess && !data.some((it) => it.classTemplateId === classTemplateId)) setMissing(true)
  })
  const gone = check.result === 'active' && missing
  const tryLater = { title: '잠시 문제가 생겼어요', text: `${words.notDone} 잠시 뒤 다시 시도해 주세요.` }
  return {
    gone,
    /** 까닭을 아직 모른다. */
    blocks: check.blocks,
    notice: suspendedNotice(check, words, gone ? GONE : tryLater, { noInput }),
  }
}
