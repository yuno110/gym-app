import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Props = {
  /** 취소와 실행. 실행 버튼은 type="submit"이다. */
  children: ReactNode
  /**
   * 실행을 누를 수 없는 까닭. 버튼의 aria-describedby로 id를 가리킨다. 있는 동안 실행 줄이 어느 폭에서나 화면에 붙는다.
   * reading은 읽는 중이라는 까닭이다. 곧 사라지므로 붙이지 않는다. 붙이면 화면을 열 때마다 줄이 나왔다 사라진다.
   * 막지 않고 알리기만 하는 글(공지 작성)에도 준다.
   */
  note?: { id: string; text: string; reading?: boolean }
  /** 흰 판(Panel) 안에 있다. 붙었을 때 바탕이 판과 같다. */
  inPanel?: boolean
}

/**
 * 폼의 실행 줄. 휴대폰에서는 하단 탭 바로 위에, 탭이 없으면 맨 아래에 고정된다.
 * 600px부터는 제자리에 있다가 머무는 note가 있는 동안만 화면 끝에 붙는다. 어디까지 내렸든, 버튼으로 냈든 Enter로 냈든 까닭이 보인다.
 * 화면을 스크롤해서 보이지 않는다. 이미 보이는 때에도 움직이기 때문이다.
 */
export function FormBar({ children, note, inPanel }: Props) {
  const sticks = note !== undefined && !note.reading
  return (
    <div
      data-form-bar={sticks ? 'blocked' : ''}
      data-bottom-bar
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-gym-12 gap-y-gym-8 sm:[&>a]:min-w-28 sm:[&>button]:min-w-28',
        'max-sm:sticky max-sm:bottom-[calc(var(--gym-tabbar-height)-var(--gym-space-12)+max(var(--gym-space-12),env(safe-area-inset-bottom)))] max-sm:z-10 max-sm:-mx-gym-16 max-sm:mt-auto max-sm:-mb-gym-20 max-sm:border-t max-sm:border-gym-line max-sm:bg-gym-surface max-sm:px-gym-16 max-sm:py-gym-12',
        'max-sm:group-has-data-hide-tabs/frame:bottom-0',
        'max-sm:[&>a]:min-h-gym-field-height max-sm:[&>button]:min-h-gym-field-height max-sm:[&>button[type=submit]]:flex-1',
        // 안쪽 여백만큼 바깥 여백을 빼 자리는 그대로다. 위 선도 자리를 차지하지 않게 그림자로 긋는다.
        sticks &&
          'sm:sticky sm:top-gym-topbar-height sm:bottom-0 sm:z-10 sm:-my-gym-12 sm:py-gym-12 sm:shadow-[0_-1px_0_var(--gym-line)]',
        sticks && (inPanel ? 'sm:bg-gym-surface' : 'sm:bg-gym-bg'),
        // 1024px부터는 FullPane과 SplitView의 상세가 스크롤한다. 그 여백만큼 더 가야 끝에 닿는다.
        sticks && 'lg:-top-gym-20 lg:-bottom-gym-20 xl:-top-gym-32 xl:-bottom-gym-32',
      )}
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
