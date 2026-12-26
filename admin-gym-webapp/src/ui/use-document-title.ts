import { useLayoutEffect } from 'react'

const APP = '관리자 웹'

/** 지금 보이는 화면의 이름. 상세가 열린 동안에는 목록의 이름이 앞에 남아 있고 맨 뒤의 것을 쓴다. */
const names: { name: string }[] = []

function show() {
  const last = names.at(-1)
  document.title = last ? `${last.name} · ${APP}` : APP
}

/**
 * 브라우저 탭과 방문 기록에 보이는 제목을 "수업 일정 · 관리자 웹"처럼 한다. 화면이 사라지면 거둔다.
 * 화면은 직접 부르지 않는다. ScreenTitle과 SplitView가 부른다.
 * 탭과 기록에 남으므로 화면의 이름만 준다. 회원, 코치, 센터, 수업의 이름이나 번호를 넣지 않는다.
 */
export function useDocumentTitle(name: string | null) {
  useLayoutEffect(() => {
    if (name === null) return
    const entry = { name }
    names.push(entry)
    show()
    return () => {
      names.splice(names.indexOf(entry), 1)
      show()
    }
  }, [name])
}
