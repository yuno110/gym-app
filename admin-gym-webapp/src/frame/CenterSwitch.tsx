import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { MENU_ITEM } from '@/ui/menu-item-look'
import { MenuPanel } from '@/ui/MenuPanel'

/** AW-02 앱 관리자가 들어간 센터의 이름과 전환. 전환할 센터의 목록은 작업 1-5가 더한다. */
export function CenterSwitch({ centerName }: { centerName: string }) {
  const [open, setOpen] = useState(false)
  return (
    <MenuPanel
      label="센터 전환"
      align="start"
      open={open}
      onOpenChange={setOpen}
      className="sm:w-90"
      trigger={
        <button
          type="button"
          aria-label={`${centerName}, 센터 전환`}
          className="flex min-h-gym-touch-min items-center gap-gym-4 rounded-(--gym-space-12) px-gym-8 pt-gym-2 text-left font-bold max-sm:-ml-gym-8"
        >
          {centerName}
          <ChevronDown aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-16 shrink-0" />
        </button>
      }
    >
      <Link to="/platform/centers" className={MENU_ITEM} onClick={() => setOpen(false)}>
        센터 목록으로 돌아가기
      </Link>
    </MenuPanel>
  )
}
