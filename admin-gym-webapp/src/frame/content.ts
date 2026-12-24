const CONTENT_ID = 'content'

/** 본문 main에 준다. "본문으로 건너뛰기"가 여기로 초점을 옮긴다. */
export const contentProps = { id: CONTENT_ID, tabIndex: -1 } as const

export const CONTENT_HREF = `#${CONTENT_ID}`

/** 정지 센터의 안내. 그 때문에 막힌 버튼이 aria-describedby로 가리킨다. */
export const SUSPENDED_NOTE_ID = 'suspended-note'

export function focusContent() {
  document.getElementById(CONTENT_ID)?.focus()
}
