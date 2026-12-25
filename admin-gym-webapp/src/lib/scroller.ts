/** 이 요소가 든 위아래 스크롤 자리. 1024px부터는 본문의 구역이고 그보다 좁으면 문서다. */
export function scrollerOf(element: Element): Element {
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box
  }
  return document.scrollingElement!
}
