/**
 * 지금 바꾼 모습이 화면에 나온 다음에 부른다. 첫 번째는 그리기 바로 앞에, 두 번째는 그린 다음에 불린다.
 * 그리는 사이에 화면이 멈춰도 나온 것으로 세지 않는다. 돌려주는 함수를 부르면 그만둔다.
 */
export function afterPaint(run: () => void) {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(run)
  })
  return () => cancelAnimationFrame(frame)
}
