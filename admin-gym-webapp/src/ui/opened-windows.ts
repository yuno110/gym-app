import { useLayoutEffect } from 'react'

/** 지금까지 연 창의 수. 창(DialogFrame), 펼침 메뉴(MenuPanel), 옆 메뉴(Drawer)를 모두 센다. */
let count = 0

/** 화면을 덮는 것을 새로 만들면 이것으로 센다. */
export function useCountOpened(open: boolean) {
  useLayoutEffect(() => {
    if (open) count += 1
  }, [open])
}

/**
 * 부른 뒤로 다른 창이 열린 적이 있는지 나중에 묻는 함수. 저장을 누르고 답을 기다렸다가 확인창을 여는 화면이 쓴다.
 * 열렸으면 확인창을 열지 않는다. 그 창 위에 겹치거나, 나가기를 물었으면 떠나는 화면에 뜬다. 이어 하려면 저장을 다시 누른다.
 */
export function watchOpened() {
  const before = count
  return () => count !== before
}
