import { useSyncExternalStore } from 'react'

// theme.css의 sm, lg와 같은 폭이다.
const FROM = { sm: window.matchMedia('(min-width: 600px)'), lg: window.matchMedia('(min-width: 1024px)') }

function onWidthChange(changed: () => void) {
  const queries = Object.values(FROM)
  for (const query of queries) query.addEventListener('change', changed)
  return () => {
    for (const query of queries) query.removeEventListener('change', changed)
  }
}

/** 화면이 이 폭 이상인지. 모양은 CSS로 정한다. 펼침이나 제목의 단계처럼 읽어 주는 것까지 폭에 따라 다를 때만 쓴다. */
export const useWidth = (from: keyof typeof FROM) => useSyncExternalStore(onWidthChange, () => FROM[from].matches)
