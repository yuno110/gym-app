import { Dialog } from '@base-ui/react/dialog'
import { Menu as MenuIcon, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { IconButton } from '@/ui/IconButton'
import { useCountOpened } from '@/ui/opened-windows'
import { AllMenu } from './AllMenu'
import type { MenuGroup } from './menu'

/** 태블릿의 메뉴 버튼과 왼쪽에서 열리는 옆 메뉴 */
export function Drawer({ groups }: { groups: MenuGroup[] }) {
  const [open, setOpen] = useState(false)
  useCountOpened(open)
  const button = useRef<HTMLButtonElement>(null)
  /** 다른 화면으로 옮겨 가며 닫는 중. 초점은 새 화면의 제목이 받는다. */
  const leaving = useRef(false)

  useEffect(() => {
    if (!open) return
    // 폭이 바뀌어 메뉴 버튼이 사라지면 그 폭의 메뉴와 겹치지 않게 닫는다.
    const closeWithButton = () => {
      if (!button.current?.checkVisibility()) setOpen(false)
    }
    addEventListener('resize', closeWithButton)
    return () => removeEventListener('resize', closeWithButton)
  }, [open])

  function change(next: boolean) {
    leaving.current = false
    setOpen(next)
  }

  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Trigger ref={button} render={<IconButton icon={MenuIcon} label="메뉴" className="max-sm:hidden lg:hidden" />} />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-gym-scrim" />
        <Dialog.Popup
          aria-label="메뉴"
          finalFocus={() => !leaving.current}
          className="fixed inset-y-0 left-0 z-50 w-76 overflow-y-auto bg-gym-surface p-gym-12"
        >
          <div className="flex items-center justify-between pl-gym-12">
            <p className="text-gym-heading-17 font-extrabold">메뉴</p>
            <Dialog.Close render={<IconButton icon={X} label="메뉴 닫기" />} />
          </div>
          <AllMenu
            groups={groups}
            onPick={(link) => {
              leaving.current = !link.current
              setOpen(false)
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
