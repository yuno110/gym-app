import { useLayoutEffect, type RefObject } from 'react'

type Span = { top: number; bottom: number }

/** 알림과 버튼 줄 사이 */
const GAP = 16

/** 제자리에 둔 상자가 어느 줄도 가리지 않으려면 얼마나 올려야 하는지. 맨 아래 줄부터 하나씩 그 위로 올린다. */
export function liftAbove(box: Span, bars: Span[]): number {
  let lift = 0
  for (const bar of bars.toSorted((a, b) => b.bottom - a.bottom)) {
    if (bar.top < box.bottom - lift + GAP && bar.bottom > box.top - lift) lift = box.bottom + GAP - bar.top
  }
  return lift
}

const BAR = '[data-bottom-bar]'

/** 지금 누를 수 있는 아래쪽 버튼 줄. 창이 열려 있으면 맨 위 창의 것만이다. 뒤의 줄까지 피하면 창의 글을 가린다. */
function pressableBars(): Span[] {
  const dialog = [...document.querySelectorAll('[role=dialog]')].findLast((it) => it.querySelector(BAR))
  return [...(dialog ?? document).querySelectorAll(BAR)].filter((bar) => bar.checkVisibility()).map((bar) => bar.getBoundingClientRect())
}

/**
 * 떠 있는 동안 화면 아래의 버튼 줄(data-bottom-bar) 바로 위로 올릴 높이를 --lift에 적는다. 올릴 폭은 쓰는 쪽의 모양이 정한다.
 * 줄은 막힌 까닭으로 높아지고, 화면과 창이 바뀌면 생기고 사라지고, 화면 키보드와 스크롤로 움직인다.
 * 몇 초만 떠 있으므로 까닭마다 듣지 않고 그릴 때마다 잰다. 그리기 바로 앞이라 겹친 모습이 나오지 않는다.
 */
export function useAboveBars(ref: RefObject<HTMLElement | null>, shown: boolean) {
  useLayoutEffect(() => {
    const box = ref.current
    if (!shown || !box) return
    let [lift, frame] = [0, 0]
    const place = () => {
      const { top, bottom } = box.getBoundingClientRect()
      // 넓은 화면에서는 올리지 않으므로 지금 올라가 있는 만큼은 모양에서 읽는다.
      const now = parseFloat(getComputedStyle(box).marginBottom)
      const next = liftAbove({ top: top + now, bottom: bottom + now }, pressableBars())
      if (next !== lift) box.style.setProperty('--lift', `${next}px`)
      lift = next
      frame = requestAnimationFrame(place)
    }
    place()
    return () => {
      cancelAnimationFrame(frame)
      box.style.removeProperty('--lift')
    }
  }, [ref, shown])
}
