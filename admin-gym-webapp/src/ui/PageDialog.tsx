import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { IconButton } from './IconButton'

type Props = {
  title: string
  open: boolean
  onClose: () => void
  /** 닫힌 뒤 초점을 둘 곳. 열 때 있던 버튼이 사라졌으면 준다. */
  finalFocus?: ComponentProps<typeof Dialog.Popup>['finalFocus']
  /** 아래쪽 버튼 */
  footer: ReactNode
  children: ReactNode
}

/** 창. 휴대폰에서는 화면 전체를 쓴다. Esc로 닫힌다. */
export function PageDialog({ title, open, onClose, finalFocus, footer, children }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-gym-scrim" />
        <Dialog.Popup
          finalFocus={finalFocus}
          className="fixed inset-0 z-50 flex flex-col bg-gym-surface sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[calc(100dvh-48px)] sm:w-gym-dialog-width sm:-translate-1/2 sm:rounded-gym-24"
        >
          <div className="flex items-center justify-between gap-gym-12 pt-gym-8 pr-gym-8 pl-gym-16 sm:px-gym-24 sm:pt-gym-24">
            <Dialog.Title className="text-gym-heading-19 font-bold">{title}</Dialog.Title>
            <Dialog.Close render={<IconButton icon={X} label="닫기" className="sm:hidden" />} />
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-gym-16 overflow-y-auto px-gym-16 pt-gym-8 pb-gym-20 sm:px-gym-24 sm:pt-gym-16">
            {children}
          </div>
          <div className="flex items-center justify-between gap-gym-12 border-t border-gym-line px-gym-16 pt-gym-12 pb-[max(var(--gym-space-16),env(safe-area-inset-bottom))] sm:px-gym-24 sm:py-gym-16">
            {footer}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
