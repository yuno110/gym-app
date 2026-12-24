import { useRef, type FocusEvent, type ReactNode } from 'react'

type Props = {
  /** 취소와 실행. 실행 버튼은 type="submit"이다. */
  children: ReactNode
  /** 실행을 누를 수 없는 까닭. 버튼의 aria-describedby로 id를 가리킨다. */
  note?: { id: string; text: string }
}

/** 폼의 실행 줄. 휴대폰에서는 하단 탭 바로 위에, 탭이 없으면 맨 아래에 고정된다. */
export function FormBar({ children, note }: Props) {
  const bar = useRef<HTMLDivElement>(null)

  /**
   * 까닭은 버튼 아랫줄에 있어 버튼이 화면 끝에 걸려 있으면 밖에 생긴다. 막힌 버튼으로 초점이 오면 보일 만큼만 올린다.
   * 확인창을 닫아 초점이 돌아온 때도 온다. 누를 수 있는 버튼은 누르는 중에 움직이지 않게 둔다.
   */
  function onFocus({ target }: FocusEvent) {
    if (note && target.getAttribute('aria-disabled') === 'true') bar.current?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div
      ref={bar}
      onFocus={onFocus}
      data-form-bar=""
      className={
        'flex flex-wrap items-center justify-between gap-x-gym-12 gap-y-gym-8 sm:[&>a]:min-w-28 sm:[&>button]:min-w-28 ' +
        'max-sm:sticky max-sm:bottom-[calc(var(--gym-tabbar-height)-var(--gym-space-12)+max(var(--gym-space-12),env(safe-area-inset-bottom)))] max-sm:z-10 max-sm:-mx-gym-16 max-sm:mt-auto max-sm:-mb-gym-20 max-sm:border-t max-sm:border-gym-line max-sm:bg-gym-surface max-sm:px-gym-16 max-sm:py-gym-12 ' +
        'max-sm:group-has-data-hide-tabs/frame:bottom-0 ' +
        'max-sm:[&>a]:min-h-gym-field-height max-sm:[&>button]:min-h-gym-field-height max-sm:[&>button[type=submit]]:flex-1'
      }
    >
      {children}
      {note && (
        <p id={note.id} className="flex-[1_0_100%] text-gym-label-14 text-gym-muted sm:text-right">
          {note.text}
        </p>
      )}
    </div>
  )
}
