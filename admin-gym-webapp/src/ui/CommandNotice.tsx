import type { CommandState } from '@/command/use-command'
import type { CommandWords } from '@/command/command-words'
import { Notice } from './Notice'

export type NoticeText = { title: string; text: string }

type Props = {
  state: CommandState
  words: CommandWords
  /** 서버가 거절했을 때의 안내. 코드로 갈라 정한다. */
  rejected?: NoticeText
  /** 결과를 모를 때 "다시 등록하지 마세요." 뒤에 붙일 확인 방법 */
  howToCheck: string
  id?: string
}

/** 변경이 끝나지 못한 까닭. ConfirmDialog 안에 나오고, 확인창 없이 바로 저장하는 화면은 화면 위쪽에 둔다. */
export function CommandNotice({ state, words, rejected, howToCheck, id }: Props) {
  const text = noticeText(state, words, howToCheck, rejected)
  return (
    text && (
      <Notice key={state.kind} id={id} tone="warn" title={text.title}>
        <p>{text.text}</p>
      </Notice>
    )
  )
}

function noticeText(
  { kind }: CommandState,
  { notDone, unknown, doNotRepeat }: CommandWords,
  howToCheck: string,
  // 화면이 따로 다루지 않는 거절이다.
  rejected: NoticeText = { title: '잠시 문제가 생겼어요', text: notDone },
): NoticeText | null {
  switch (kind) {
    case 'busy':
      return { title: '잠시 문제가 생겼어요', text: `${notDone} 잠시 뒤 다시 시도해 주세요.` }
    case 'rejected':
      return rejected
    case 'unknown':
      return {
        title: unknown,
        text: `${doNotRepeat} ${howToCheck} 계속 확인되지 않으면 운영자에게 문의해 주세요.`,
      }
    default:
      return null
  }
}
