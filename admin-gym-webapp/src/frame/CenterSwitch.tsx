import { ChevronDown } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { ChosenCenter } from '@/access/center-selection'
import type { CenterScope } from '@/access/scope'
import { useEnterCenter } from '@/access/use-enter-center'
import { useStaffCenters } from '@/features/platform/centers/centers-queries'
import { cn } from '@/lib/utils'
import { MENU_ITEM } from '@/ui/menu-item-look'
import { MenuPanel } from '@/ui/MenuPanel'
import { StateBlock } from '@/ui/StateBlock'

/** AW-02 앱 관리자가 들어간 센터의 이름과 전환. 센터 목록은 열 때마다 새로 읽는다. */
export function CenterSwitch({ center }: { center: CenterScope }) {
  const [open, setOpen] = useState(false)
  /** 다른 화면으로 옮겨 가며 닫는 중. 초점은 새 화면의 제목이 받는다. */
  const leaving = useRef(false)
  const back = useRef<HTMLAnchorElement>(null)
  const enter = useEnterCenter()

  function change(next: boolean) {
    leaving.current = false
    setOpen(next)
  }

  function leave() {
    leaving.current = true
    setOpen(false)
  }

  return (
    <MenuPanel
      label="센터 전환"
      align="start"
      open={open}
      onOpenChange={change}
      finalFocus={() => !leaving.current}
      className="sm:w-90"
      trigger={
        <button
          type="button"
          aria-label={`${center.centerName}, 센터 전환`}
          className="flex min-h-gym-touch-min items-center gap-gym-4 rounded-(--gym-space-12) px-gym-8 pt-gym-2 text-left font-bold max-sm:-ml-gym-8"
        >
          {center.centerName}
          <ChevronDown aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-16 shrink-0" />
        </button>
      }
    >
      {/* 고른 센터는 목록 화면이 열릴 때 지운다. */}
      <Link ref={back} to="/platform/centers" className={MENU_ITEM} onClick={leave}>
        센터 목록으로 돌아가기
      </Link>
      <div className="mx-gym-12 my-gym-8 border-t border-gym-line" />
      <Centers
        currentId={center.centerId}
        onPick={(picked) => {
          leave()
          enter(picked)
        }}
        // 누른 버튼이 사라지므로 초점을 남아 있는 줄에 둔다.
        onRetry={() => back.current?.focus()}
      />
    </MenuPanel>
  )
}

type CentersProps = {
  currentId: string
  onPick: (center: ChosenCenter) => void
  onRetry: () => void
}

/** 펼쳤을 때만 그려지므로 그때 읽는다. */
function Centers({ currentId, onPick, onRetry }: CentersProps) {
  const staleId = useId()
  const { data: centers, isError, isFetching, refetch } = useStaffCenters()
  const failed = isError && !isFetching

  function retry() {
    onRetry()
    void refetch()
  }

  if (!centers) {
    return failed ? (
      <StateBlock inPanel kind="error" title="센터 목록을 불러오지 못했어요" onRetry={retry} />
    ) : (
      <StateBlock inPanel kind="loading" title="센터 목록을 불러오고 있어요" />
    )
  }
  return (
    <>
      {failed && <StateBlock kind="stale" id={staleId} onRetry={retry} />}
      <ul inert={isFetching} className={cn(isFetching && 'opacity-50')}>
        {centers.map((center) => (
          <li key={center.centerId}>
            <button
              type="button"
              aria-current={center.centerId === currentId ? 'true' : undefined}
              aria-disabled={failed || undefined}
              aria-describedby={failed ? staleId : undefined}
              onClick={() => !failed && onPick(center)}
              className={cn(MENU_ITEM, 'group aria-disabled:bg-transparent aria-disabled:text-gym-disabled-text')}
            >
              <span className="flex min-w-0 flex-col">
                <span>{center.name}</span>
                <span className="text-gym-small-13 font-normal text-gym-muted group-aria-disabled:text-gym-disabled-text">
                  {center.address}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
