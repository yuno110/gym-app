import { Popover } from '@base-ui/react/popover'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useCountOpened } from './opened-windows'

type Props = {
  /** 읽어 주는 이름 */
  label: string
  /** 여는 버튼 */
  trigger: ReactElement
  /** 버튼의 어느 쪽 끝에 맞출지 */
  align: 'start' | 'end'
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 닫힌 뒤 초점을 둘 곳. 없으면 여는 버튼이다. */
  finalFocus?: ComponentProps<typeof Popover.Popup>['finalFocus']
  className?: string
  children: ReactNode
}

/** 펼침 메뉴. 휴대폰에서는 아래에서 올라오는 목록이 된다. Esc나 바깥을 누르면 닫히고 초점이 버튼으로 돌아간다. */
export function MenuPanel({ label, trigger, align, open, onOpenChange, finalFocus, className, children }: Props) {
  useCountOpened(open)
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Backdrop className="fixed inset-0 z-30 bg-gym-scrim sm:hidden" />
        <Popover.Positioner
          align={align}
          sideOffset={4}
          className="z-40 max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:transform-none!"
        >
          <Popover.Popup
            aria-label={label}
            finalFocus={finalFocus}
            className={cn(
              'max-h-[min(480px,calc(100dvh-96px))] overflow-y-auto rounded-gym-16 border border-gym-raised-line bg-gym-raised p-gym-8 shadow-gym-raised',
              'max-sm:max-h-[80dvh] max-sm:rounded-t-gym-24 max-sm:rounded-b-none max-sm:border-0 max-sm:pt-gym-16 max-sm:pb-[max(var(--gym-space-16),env(safe-area-inset-bottom))]',
              className,
            )}
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
