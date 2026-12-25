import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import {
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { afterPaint } from '@/lib/after-paint'
import { cn } from '@/lib/utils'
import { IconButton } from './IconButton'
import { isOpeningPress } from './opening-press'
import { useCountOpened } from './opened-windows'

export type DialogProps = {
  title: string
  open: boolean
  /** Esc, 위쪽의 닫기, 바깥을 누름. 창 안에서 한 걸음 돌아가는 창은 byX가 아닐 때만 돌아간다. */
  onClose: (by: { byX: boolean }) => void
  /**
   * 아래쪽 버튼으로만 닫는 창이 준다. Esc를 누르면 닫는 대신 이것을 부르고, 휴대폰 위쪽의 닫기가 없다.
   */
  onStay?: () => void
  /** 처리 중. Esc와 닫기로 닫히지 않는다. */
  busy?: boolean
  /** 바깥을 눌러도 닫히지 않는다. */
  staysOnOutsidePress?: boolean
  /** 닫힌 뒤 초점을 둘 곳. 열 때 있던 버튼이 사라졌으면 준다. */
  finalFocus?: ComponentProps<typeof Dialog.Popup>['finalFocus']
  /**
   * 열린 채로 내용이 통째로 바뀌면 다른 값을 준다. 바뀐 내용이 나온 때부터 이어 누르기를 다시 센다. 늦은 답을 기다리며
   * 거듭 누른 것이 방금 나온 실행 버튼을 누르지 않게 한다.
   */
  stage?: string
  /** 내용이 바뀌며 창이 초점을 받을 때 제목에 이어 읽힐 글의 id. 스스로 읽히는 안내(Notice)나 초점을 받을 칸이 있으면 주지 않는다. */
  describedBy?: string
  /** 아래쪽 버튼 */
  footer: ReactNode
  children: ReactNode
}

type Props = DialogProps & {
  /** 휴대폰에서 화면 전체를 쓴다. */
  page?: boolean
}

/**
 * 창의 틀. 화면은 PageDialog, SmallDialog, ConfirmDialog를 쓴다.
 * 여는 버튼과 창의 버튼은 창 크기에 따라 같은 자리에 온다. 여는 버튼을 두 번 누른 것이 창의 버튼을 누르지 않게 한다.
 */
export function DialogFrame({ title, open, onClose, onStay, busy, finalFocus, footer, children, page, staysOnOutsidePress, stage, describedBy }: Props) {
  /** 창이 화면에 나온 때. 창을 보고 누른 것을 한 번 받은 뒤에는 null이고 더 가르지 않는다. */
  const shownAt = useRef<number | null>(Infinity)
  function onClickCapture(event: MouseEvent) {
    if (shownAt.current === null) return
    if (!isOpeningPress(shownAt.current)) {
      shownAt.current = null
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  function onOpenChange(next: boolean, reason: string) {
    if (next || busy) return
    // 창이 나오거나 더 작은 내용으로 바뀌면 이어 누른 자리가 창의 바깥이 된다. 그것도 받지 않는다.
    if (reason === 'outside-press' && shownAt.current !== null && isOpeningPress(shownAt.current)) return
    if (onStay) onStay()
    else onClose({ byX: reason === 'close-press' })
  }

  const popup = useRef<HTMLDivElement>(null)
  const lastStage = useRef(stage)
  // "다시 시도"처럼 누른 버튼이 내용과 함께 사라지면 창이 초점을 받는다.
  useLayoutEffect(() => {
    if (lastStage.current !== stage && document.activeElement === document.body) popup.current?.focus()
    lastStage.current = stage
  }, [stage])

  useCountOpened(open)

  const titleId = useId()
  const scroller = useRef<HTMLDivElement>(null)
  const scrolls = useScrolls(scroller, open)
  /**
   * 창이 첫 초점을 받았다. 스크롤 자리는 그 뒤에야 Tab으로 갈 수 있게 한다. 처음부터 그러면 창이 첫 버튼이나 칸 대신
   * 스크롤 자리에 초점을 둔다.
   */
  const [entered, setEntered] = useState(false)
  if (!open && entered) setEntered(false)

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, { reason }) => onOpenChange(next, reason)}
      disablePointerDismissal={staysOnOutsidePress}
    >
      <Dialog.Portal>
        {/* 작은 창은 다른 창 위에도 뜬다. 나중에 열린 것이 위에 놓이게 층을 같이 둔다. */}
        <Dialog.Backdrop className={cn('fixed inset-0 bg-gym-scrim', page ? 'z-40' : 'z-50')} />
        <Dialog.Popup
          ref={popup}
          finalFocus={finalFocus}
          aria-describedby={describedBy}
          onClickCapture={onClickCapture}
          onFocus={() => setEntered(true)}
          className={cn(
            'fixed z-50 flex flex-col bg-gym-surface',
            page
              ? 'inset-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[calc(100dvh-48px)] sm:w-gym-dialog-width sm:-translate-1/2 sm:rounded-gym-24'
              : 'top-1/2 left-1/2 max-h-[calc(100dvh-48px)] w-[min(var(--gym-dialog-width),calc(100vw-32px))] -translate-1/2 rounded-gym-24',
          )}
        >
          <WhenShown key={stage} open={open} onChange={(at) => (shownAt.current = at)} />
          <div
            className={cn(
              'flex items-center justify-between gap-gym-12',
              page ? 'pt-gym-8 pr-gym-8 pl-gym-16 sm:px-gym-24 sm:pt-gym-24' : 'px-gym-24 pt-gym-24',
            )}
          >
            <Dialog.Title id={titleId} className="text-gym-heading-19 font-bold">
              {title}
            </Dialog.Title>
            {page && !onStay && <Dialog.Close render={<IconButton icon={X} label="닫기" blocked={busy} className="sm:hidden" />} />}
          </div>
          <div
            ref={scroller}
            // 넘칠 때만 초점을 받아 화살표와 PageDown으로 끝까지 읽는다. 글만 있으면 그 밖에 갈 길이 없다.
            {...(scrolls && entered && { tabIndex: 0, role: 'group', 'aria-labelledby': titleId })}
            className={cn(
              'flex min-h-0 flex-1 flex-col gap-gym-16 overflow-y-auto pb-gym-20',
              page ? 'px-gym-16 pt-gym-8 sm:px-gym-24 sm:pt-gym-16' : 'px-gym-24 pt-gym-16',
            )}
          >
            {children}
          </div>
          <div
            data-bottom-bar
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

/** 창과 함께 그려져, 창이 화면에 나온 때를 알린다. 나오기 전에는 Infinity다. */
function WhenShown({ open, onChange }: { open: boolean; onChange: (at: number) => void }) {
  const tell = useEffectEvent(onChange)
  useLayoutEffect(() => {
    if (!open) return
    tell(Infinity)
    return afterPaint(() => tell(performance.now()))
  }, [open])
  return null
}

/** 내용이 넘쳐 스크롤하는지. 창의 크기나 내용의 높이가 바뀔 때마다 다시 잰다. */
function useScrolls(box: RefObject<HTMLElement | null>, open: boolean) {
  const [scrolls, setScrolls] = useState(false)
  // 안의 내용이 바뀌면 틀도 다시 그려지므로, 그때마다 지금 있는 것들을 새로 지켜본다.
  useLayoutEffect(() => {
    const element = box.current
    if (!open || !element) return
    const watching = new ResizeObserver(() => setScrolls(element.scrollHeight > element.clientHeight))
    for (const each of [element, ...element.children]) watching.observe(each)
    return () => watching.disconnect()
  })
  return scrolls
}
