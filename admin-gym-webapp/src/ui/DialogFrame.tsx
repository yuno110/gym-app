import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { IconButton } from './IconButton'

export type DialogProps = {
  title: string
  open: boolean
  onClose: () => void
  /** 처리 중. Esc와 닫기로 닫히지 않는다. */
  busy?: boolean
  /** 바깥을 눌러도 닫히지 않는다. */
  staysOnOutsidePress?: boolean
  /** 닫힌 뒤 초점을 둘 곳. 열 때 있던 버튼이 사라졌으면 준다. */
  finalFocus?: ComponentProps<typeof Dialog.Popup>['finalFocus']
  /** 아래쪽 버튼 */
  footer: ReactNode
  children: ReactNode
}

type Props = DialogProps & {
  /** 휴대폰에서 화면 전체를 쓴다. */
  page?: boolean
}

/** 창의 틀. 화면은 PageDialog, SmallDialog, ConfirmDialog를 쓴다. */
export function DialogFrame({ title, open, onClose, busy, finalFocus, footer, children, page, staysOnOutsidePress }: Props) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => !next && !busy && onClose()}
      disablePointerDismissal={staysOnOutsidePress}
    >
      <Dialog.Portal>
        {/* 작은 창은 다른 창 위에도 뜬다. 나중에 열린 것이 위에 놓이게 층을 같이 둔다. */}
        <Dialog.Backdrop className={cn('fixed inset-0 bg-gym-scrim', page ? 'z-40' : 'z-50')} />
        <Dialog.Popup
          finalFocus={finalFocus}
          className={cn(
            'fixed z-50 flex flex-col bg-gym-surface',
            page
              ? 'inset-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[calc(100dvh-48px)] sm:w-gym-dialog-width sm:-translate-1/2 sm:rounded-gym-24'
              : 'top-1/2 left-1/2 max-h-[calc(100dvh-48px)] w-[min(var(--gym-dialog-width),calc(100vw-32px))] -translate-1/2 rounded-gym-24',
          )}
        >
          <div
            className={cn(
              'flex items-center justify-between gap-gym-12',
              page ? 'pt-gym-8 pr-gym-8 pl-gym-16 sm:px-gym-24 sm:pt-gym-24' : 'px-gym-24 pt-gym-24',
            )}
          >
            <Dialog.Title className="text-gym-heading-19 font-bold">{title}</Dialog.Title>
            {page && <Dialog.Close render={<IconButton icon={X} label="닫기" blocked={busy} className="sm:hidden" />} />}
          </div>
          <div
            className={cn(
              'flex min-h-0 flex-1 flex-col gap-gym-16 overflow-y-auto pb-gym-20',
              page ? 'px-gym-16 pt-gym-8 sm:px-gym-24 sm:pt-gym-16' : 'px-gym-24 pt-gym-16',
            )}
          >
            {children}
          </div>
          <div
            className={cn(
              'flex items-center justify-between gap-gym-12 border-t border-gym-line',
              page
                ? 'px-gym-16 pt-gym-12 pb-[max(var(--gym-space-16),env(safe-area-inset-bottom))] sm:px-gym-24 sm:py-gym-16'
                : 'px-gym-24 py-gym-16',
            )}
          >
            {footer}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
