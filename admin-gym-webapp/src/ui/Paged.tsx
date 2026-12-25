import { useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ActionButton } from './ActionButton'

type Props<T> = {
  /** 서버가 준 전체 배열 */
  items: T[]
  /** 처음에 그리고, 누를 때마다 더 그릴 수 */
  size: number
  /** 조회 조건을 이은 글자. 바뀌면 처음 수로 돌아간다. 다시 읽기만 했으면 그대로 두어 펼친 만큼 남는다. */
  resetKey: string
  /** 버튼의 글. 누르면 더 보일 수를 받는다. */
  moreLabel: (count: number) => string
  /** 다른 화면에 다녀온 뒤 이어서 보일 수. 처음 그릴 때만 쓴다. */
  start?: number
  /** 더 보인 뒤의 수. 돌아올 때 start로 준다. */
  onShow?: (count: number) => void
  /** 지금까지 보일 것을 그린다. ul이나 table은 화면이 정한다. items와 보일 수가 그대로면 같은 배열을 받는다. */
  children: (shown: T[]) => ReactNode
}

/**
 * 받은 배열을 나눠 그린다. 서버에 다음 쪽을 묻지 않는다.
 *
 *   <Paged items={members} size={50} resetKey={조건} moreLabel={(count) => `${count}명 더 보기`}>
 *     {(shown) => <ul>{shown.map(…)}</ul>}
 *   </Paged>
 */
export function Paged<T>({ items, size, resetKey, moreLabel, start = size, onShow, children }: Props<T>) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [paging, setPaging] = useState({ resetKey, count: start })
  const changed = paging.resetKey !== resetKey
  if (changed) setPaging({ resetKey, count: size })
  const count = changed ? size : paging.count
  const shown = useMemo(() => items.slice(0, count), [items, count])
  const rest = items.length - count

  const targets = () => contentRef.current!.querySelectorAll<HTMLElement>('a[href], button')

  function showMore() {
    const before = targets().length
    flushSync(() => setPaging({ resetKey, count: count + size }))
    onShow?.(count + size)
    // 버튼이 아래로 밀리거나 사라지므로 새로 보인 첫 줄로 초점을 옮긴다. 누를 것이 없는 줄이면 목록에 둔다.
    const next = targets()[before] ?? contentRef.current
    next?.focus()
  }

  return (
    <>
      <div ref={contentRef} tabIndex={-1}>
        {children(shown)}
      </div>
      {rest > 0 && (
        <div className="flex justify-center py-gym-16">
          <ActionButton onClick={showMore}>{moreLabel(Math.min(rest, size))}</ActionButton>
        </div>
      )}
    </>
  )
}
