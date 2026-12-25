import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { focusContent } from '@/frame/content'
import { checkRestored } from '@/session/entry'
import { useSession } from '@/session/session'
import { focusLatestTitle } from '@/ui/use-screen-title'
import { AccountChecking, AccountCheckFailed } from './EntryCheck'

type Check = { sessionNo: number; failed: boolean; busy: boolean }

/**
 * 다른 사이트로 갔다 뒤로 오면 브라우저가 멈춰 둔 화면을 그대로 되살린다(bfcache). 그사이 다른 탭에서 계정이 바뀌었을 수
 * 있으므로, 같은 계정인 것을 확인할 때까지 앞 화면을 숨긴다. 숨기기만 하므로 같으면 보던 자리와 적던 입력이 그대로다.
 * 다르거나 로그인이 끝났으면 session의 함수가 앞 자료를 지우고 갈래를 다시 정한다.
 */
export function RestoredCheck() {
  const sessionNo = useSession((state) => state.sessionNo)
  const [check, setCheck] = useState<Check | null>(null)
  /** 떠날 때 초점이 있던 곳과 문서를 내린 자리. 숨긴 동안에도 휠이 뒤의 문서를 움직인다. */
  const left = useRef<{ focused: Element | null; scrollY: number }>(null)
  const visit = useRef(0)

  async function run(failed: boolean) {
    const current = ++visit.current
    setCheck({ sessionNo, failed, busy: true })
    const result = await checkRestored()
    // 확인하는 사이 또 떠났다 돌아왔으면 그때 시작한 확인을 따른다.
    if (visit.current !== current) return
    if (result === 'failed') return setCheck({ sessionNo, failed: true, busy: false })
    flushSync(() => setCheck(null))
    if (result !== 'same' || !left.current) return
    scrollTo(scrollX, left.current.scrollY)
    focusBack(left.current.focused)
  }

  const onHide = useEffectEvent(({ persisted }: PageTransitionEvent) => {
    if (!persisted || useSession.getState().view.phase !== 'ready') return
    if (!check) left.current = { focused: document.activeElement, scrollY }
    visit.current += 1
    // 되살아난 첫 모습부터 앞 내용이 없어야 한다. 멈추기 전에 그린다.
    flushSync(() => setCheck({ sessionNo, failed: false, busy: true }))
  })
  const onShow = useEffectEvent(({ persisted }: PageTransitionEvent) => {
    if (persisted && check) void run(false)
  })
  useEffect(() => {
    const [hide, show] = [(event: PageTransitionEvent) => onHide(event), (event: PageTransitionEvent) => onShow(event)]
    addEventListener('pagehide', hide)
    addEventListener('pageshow', show)
    return () => {
      removeEventListener('pagehide', hide)
      removeEventListener('pageshow', show)
    }
  }, [])

  // 세션이 바뀌었으면 앞 화면은 이미 없다.
  const shown = check?.sessionNo === sessionNo
  useEffect(() => {
    if (!shown) return
    // 보이지 않는 창이 Esc로 닫히지 않게 한다.
    const keep = (event: KeyboardEvent) => event.key === 'Escape' && event.stopPropagation()
    addEventListener('keydown', keep, true)
    return () => removeEventListener('keydown', keep, true)
  }, [shown])

  if (!shown) return null
  return createPortal(
    // theme.css가 이것이 있는 동안 나머지를 모두 숨긴다. 열려 있던 창도 body 바로 아래에 있어 함께 숨는다.
    <div data-restored-check className="fixed inset-0 z-70 overflow-y-auto bg-gym-bg">
      {/* 계정 메뉴의 창도 함께 숨으므로 계정 메뉴를 두지 않는다. 새로고침하면 계정 메뉴가 있는 확인 화면이 나온다. */}
      {check.failed ? <AccountCheckFailed account={null} busy={check.busy} onRetry={() => void run(true)} /> : <AccountChecking />}
    </div>,
    document.body,
  )
}

/** 숨는 동안 잃은 초점을 되돌린다. 있던 곳이 사라졌으면(임시 비밀번호 창) 제목에 둔다. */
function focusBack(element: Element | null) {
  if (element === document.body) return
  if (element instanceof HTMLElement && element.isConnected) element.focus({ preventScroll: true })
  else if (!focusLatestTitle()) focusContent()
}
