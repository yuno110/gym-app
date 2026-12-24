import { useRef } from 'react'
import { cn } from '@/lib/utils'
import { useAboveBars } from './above-bars'
import { useToast } from './show-toast'

/** 결과 알림의 자리. 화면 틀이 하나씩 둔다. 띄울 때는 showToast(글)를 부른다. */
export function Toast() {
  const toast = useToast((state) => state.toast)
  const ref = useRef<HTMLDivElement>(null)
  useAboveBars(ref, toast !== null)
  return (
    // 자리는 늘 있어야 글이 생길 때 읽힌다. 떠 있는 동안에도 아래 버튼을 누를 수 있다.
    // 휴대폰에서는 아래에 고정된 버튼 줄 바로 위로 올린다. 새 고정 줄을 만들면 data-bottom-bar를 붙인다.
    // 창이 열린 채 뜰 수도 있어 창 위에 놓는다. aria-live를 적어야 창이 바깥을 읽지 못하게 할 때 빠진다.
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-gym-16 bottom-24 z-60 flex justify-center max-sm:mb-(--lift,0px) sm:bottom-gym-32"
    >
      {toast && (
        <p
          key={toast.id}
          className="rounded-gym-24 border border-gym-raised-line bg-gym-raised px-gym-20 pt-3.5 pb-gym-12 font-bold shadow-gym-raised"
        >
          {toast.title && <span className="block">{toast.title}</span>}
          <span className={cn('block', toast.title && 'font-normal')}>{toast.text}</span>
        </p>
      )}
    </div>
  )
}
