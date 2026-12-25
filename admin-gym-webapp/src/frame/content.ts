const CONTENT_ID = 'content'

/** 본문 main에 준다. "본문으로 건너뛰기"가 여기로 초점을 옮긴다. */
export const contentProps = { id: CONTENT_ID, tabIndex: -1 } as const

export const CONTENT_HREF = `#${CONTENT_ID}`

/** 정지 센터의 안내. 그 때문에 막힌 버튼이 aria-describedby로 가리킨다. */
export const SUSPENDED_NOTE_ID = 'suspended-note'

/** 되살아난 화면을 확인하는 동안(RestoredCheck)에는 숨긴 화면의 본문도 있다. 숨은 것은 초점을 받지 않는다. */
export function focusContent() {
  for (const content of document.querySelectorAll<HTMLElement>(`#${CONTENT_ID}`)) content.focus()
}
