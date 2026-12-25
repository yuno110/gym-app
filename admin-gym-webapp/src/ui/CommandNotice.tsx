import { useLayoutEffect, useRef } from 'react'
import type { CommandState } from '@/command/use-command'
import type { CommandWords } from '@/command/command-words'
import { ActionButton } from './ActionButton'
import { Notice } from './Notice'

export type NoticeText = {
  title: string
  text: string
  /** 안내 안의 버튼. "다시 확인"처럼 그 자리에서 까닭을 풀 때 준다. */
  button?: { label: string; onPress: () => void; busy?: boolean }
}

type Props = {
  state: CommandState
  words: CommandWords
  /** 서버가 거절했을 때의 안내. 코드로 갈라 정한다. */
  rejected?: NoticeText
  /** 결과를 모를 때 "다시 등록하지 마세요." 뒤에 붙일 확인 방법 */
  howToCheck: string
  /** 그래도 확인되지 않을 때 할 일. 앱 관리자가 스스로 확인하는 화면만 다르게 준다. */
  lastResort?: string
  id?: string
}

const ASK_OPERATOR = '계속 확인되지 않으면 운영자에게 문의해 주세요.'

/** 변경이 끝나지 못한 까닭. ConfirmDialog 안에 나오고, 확인창 없이 바로 저장하는 화면은 화면 위쪽에 둔다. */
export function CommandNotice({ state, words, rejected, howToCheck, lastResort = ASK_OPERATOR, id }: Props) {
  const notice = noticeText(state, words, `${howToCheck} ${lastResort}`, rejected)
  const button = notice?.button
  const box = useRef<HTMLDivElement>(null)
  const hadButton = useRef(false)
  // 누른 버튼이 사라지면 바뀐 안내가 초점을 받는다.
  useLayoutEffect(() => {
    if (hadButton.current && !button && document.activeElement === document.body) box.current?.focus()
    hadButton.current = button !== undefined
  })
  return (
    notice && (
      <Notice
        ref={box}
        key={state.kind}
        id={id}
        tone="warn"
        title={notice.title}
        action={
          button && (
            <ActionButton busy={button.busy} onClick={button.onPress}>
              {button.label}
            </ActionButton>
          )
        }
      >
        <p>{notice.text}</p>
      </Notice>
    )
  )
}

function noticeText(
  { kind }: CommandState,
  { notDone, unknown, doNotRepeat }: CommandWords,
  whatNext: string,
  // 화면이 따로 다루지 않는 거절이다.
  rejected: NoticeText = { title: '잠시 문제가 생겼어요', text: notDone },
): NoticeText | null {
  switch (kind) {
    case 'busy':
      return { title: '잠시 문제가 생겼어요', text: `${notDone} 잠시 뒤 다시 시도해 주세요.` }
    case 'rejected':
      return rejected
    case 'unknown':
      return { title: unknown, text: `${doNotRepeat} ${whatNext}` }
    default:
      return null
  }
}
