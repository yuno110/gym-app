import { Dialog } from '@base-ui/react/dialog'
import { Menu as MenuIcon, X } from 'lucide-react'
import { useEffect, useEffectEvent, useRef } from 'react'
import { IconButton } from '@/ui/IconButton'
import { useCountOpened } from '@/ui/opened-windows'
import { AllMenu } from './AllMenu'
import type { MenuGroup } from './menu'
import { useMenuOpen } from './use-menu-open'

/** 태블릿의 메뉴 버튼과 왼쪽에서 열리는 옆 메뉴 */
export function Drawer({ groups }: { groups: MenuGroup[] }) {
  const { open, setOpen, leave, returnsFocus } = useMenuOpen()
  useCountOpened(open)
  const button = useRef<HTMLButtonElement>(null)

  // 폭이 바뀌어 메뉴 버튼이 사라지면 그 폭의 메뉴와 겹치지 않게 닫는다.
  const onResize = useEffectEvent(() => {
    if (!button.current?.checkVisibility()) setOpen(false)
  })
  useEffect(() => {
    if (!open) return
    const closeWithButton = () => onResize()
    addEventListener('resize', closeWithButton)
    return () => removeEventListener('resize', closeWithButton)
  }, [open])

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger ref={button} render={<IconButton icon={MenuIcon} label="메뉴" className="max-sm:hidden lg:hidden" />} />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-gym-scrim" />
        <Dialog.Popup
          aria-label="메뉴"
          finalFocus={() => returnsFocus}
          className="fixed inset-y-0 left-0 z-50 w-76 overflow-y-auto bg-gym-surface p-gym-12"
        >
          <div className="flex items-center justify-between pl-gym-12">
            <p className="text-gym-heading-17 font-extrabold">메뉴</p>
            <Dialog.Close render={<IconButton icon={X} label="메뉴 닫기" />} />
          </div>
          <AllMenu
            groups={groups}
            onPick={(link) => (link.current ? setOpen(false) : leave())}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
