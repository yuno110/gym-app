import { useId, type Ref } from 'react'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { MENU_ITEM } from '@/ui/menu-item-look'

export type CloseEntry = {
  onPress: () => void
  /** 폐강을 보내는 중이거나 새 수업 정보를 기다린다. */
  busy: boolean
  /** 막힌 까닭이 화면의 다른 곳에 있을 때 그 id */
  blockedBy?: string
  /** 버튼과 함께 보일 막힌 까닭 */
  why: string | null
}

function useCloseEntry({ busy, blockedBy, why }: CloseEntry) {
  const whyId = useId()
  return { whyId, stopped: busy || blockedBy !== undefined || why !== null, describedBy: blockedBy ?? (why ? whyId : undefined) }
}

/** 1280px부터 수업 정보 아래에 떨어뜨려 두는 폐강 버튼 */
export function CloseClassSection({ ref, ...entry }: CloseEntry & { ref: Ref<HTMLButtonElement> }) {
  const { whyId, stopped, describedBy } = useCloseEntry(entry)
  return (
    <div className="flex flex-col gap-gym-12 border-t border-gym-fill-pressed pt-gym-20 max-xl:hidden">
      {entry.why && (
        <p id={whyId} className="text-gym-label-14 text-gym-muted">
          {entry.why}
        </p>
      )}
      <ActionButton
        ref={ref}
        tone="danger"
        busy={entry.busy}
        blocked={stopped}
        aria-describedby={describedBy}
        onClick={entry.onPress}
        className="w-full"
      >
        폐강
      </ActionButton>
    </div>
  )
}

/** 더보기 메뉴 안의 같은 버튼. 막힌 까닭은 줄 아래에 보인다. */
export function CloseClassMenuItem(entry: CloseEntry) {
  const { whyId, stopped, describedBy } = useCloseEntry(entry)
  return (
    <>
      <button
        type="button"
        aria-disabled={stopped || undefined}
        aria-busy={entry.busy || undefined}
        aria-describedby={describedBy}
        onClick={() => {
          if (!stopped) entry.onPress()
        }}
        className={cn(MENU_ITEM, 'text-gym-warn aria-disabled:bg-transparent aria-disabled:text-gym-disabled-text')}
      >
        폐강
      </button>
      {entry.why && (
        <p id={whyId} className="px-gym-12 py-gym-8 text-gym-small-13 text-gym-muted">
          {entry.why}
        </p>
      )}
    </>
  )
}
