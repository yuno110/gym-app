import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useBlocker, type BlockerFunction } from 'react-router'
import { useCommands } from '@/command/command-store'
import { ActionButton } from '@/ui/ActionButton'
import { DIALOG_BUTTON } from '@/ui/dialog-look'
import { SmallDialog } from '@/ui/SmallDialog'
import { hasOtherInput, hasRunningHere, leaveNow, losesPassword, mustAsk, useLeaving, type LeaveFor } from './leave-state'
import { useUnloadWarning } from './use-unload-warning'

/** 입력이 사라지는 것을 알리는 글과 그래도 하는 버튼 */
const LOSES_INPUT: Record<LeaveFor | 'leave', { text: string; go: string }> = {
  leave: { text: '저장하지 않고 나가면 입력한 내용을 다시 불러올 수 없어요.', go: '나가기' },
  reread: { text: '저장하지 않고 다시 읽으면 입력한 내용을 다시 불러올 수 없어요.', go: '다시 읽기' },
  deactivate: {
    text: '계속하면 고르던 업무는 저장되지 않아요. 비활성화할지는 다음 창에서 한 번 더 물어요.',
    go: '계속하기',
  },
}

/** 나가기 확인. 화면 틀(AppFrame)에 하나만 둔다. 화면은 useLeaveGuard와 useCommand만 쓴다. */
export function LeaveDialog() {
  const blocker = useBlocker(blocksNavigation)
  const asked = useLeaving((state) => state.asked)
  const losesInput = useLeaving(hasOtherInput)
  const secret = useLeaving(losesPassword)
  const running = useCommands(hasRunningHere)
  const open = blocker.state === 'blocked' || asked !== null
  /** 물은 때 처리 중이었는지, 임시 비밀번호가 보였는지. 묻는 사이 처리가 끝나도 글을 바꾸지 않는다. */
  const [askedWhile, setAskedWhile] = useState<{ running: boolean; secret: boolean } | null>(null)
  if (open && !askedWhile) setAskedWhile({ running, secret })
  if (!open && askedWhile) setAskedWhile(null)
  // 처리 중이거나 임시 비밀번호가 보일 때의 글은 무엇을 눌렀든 같다.
  const loses = LOSES_INPUT[(!askedWhile?.running && !askedWhile?.secret && asked?.why) || 'leave']

  const opener = useRef<Element | null>(null)
  const leaving = useRef(false)
  useLayoutEffect(() => {
    if (!open) return
    leaving.current = false
    opener.current = document.activeElement
  }, [open])

  const stay = useCallback(() => {
    useLeaving.setState({ asked: null })
    if (blocker.state === 'blocked') blocker.reset()
  }, [blocker])

  function leave() {
    leaving.current = true
    if (blocker.state === 'blocked') blocker.proceed()
    if (asked) {
      useLeaving.setState({ asked: null })
      leaveNow(asked.go)
    }
  }

  // 기다리는 사이 처리가 끝나면 물음을 거두고 결과를 보인다.
  const finished = askedWhile?.running === true && !running
  useLayoutEffect(() => {
    if (finished) stay()
  }, [finished, stay])

  // 화면 틀이 사라지면(로그아웃, 세션 끝) 묻던 것도 없던 일이 된다.
  useEffect(() => () => useLeaving.setState({ asked: null }), [])
  useUnloadWarning()

  return (
    <SmallDialog
      title={askedWhile?.running ? '처리 중인 일이 있어요' : askedWhile?.secret ? '임시 비밀번호가 사라져요' : '입력한 내용이 사라져요'}
      open={open}
      onClose={stay}
      finalFocus={() => {
        // 나갔으면 새 화면의 제목이 초점을 받는다.
        if (leaving.current) return false
        const button = opener.current
        // 메뉴를 닫으며 물었으면 누른 줄은 이미 없다. 메뉴를 연 버튼은 창이 기억하고 있다.
        return button?.isConnected && button !== document.body ? (button as HTMLElement) : true
      }}
      footer={
        <>
          <ActionButton tone="neutral" className={DIALOG_BUTTON} onClick={stay}>
            {askedWhile?.running ? '기다리기' : askedWhile?.secret ? '계속 보기' : '계속 입력하기'}
          </ActionButton>
          <ActionButton tone="danger-fill" className={DIALOG_BUTTON} onClick={leave}>
            {loses.go}
          </ActionButton>
        </>
      }
    >
      {askedWhile?.running ? (
        <>
          <p>지금 나가도 처리는 계속돼요. 결과는 이 화면에서 바로 확인할 수 없어요.</p>
          {losesInput && <p>따로 입력하던 내용은 사라져요.</p>}
        </>
      ) : askedWhile?.secret ? (
        <>
          <p>나가면 이 임시 비밀번호를 다시 볼 수 없어요. 옮겨 적지 않았으면 비밀번호를 초기화해서 새로 만들어야 해요.</p>
          {losesInput && <p>따로 입력하던 내용은 사라져요.</p>}
        </>
      ) : (
        <p>{loses.text}</p>
      )}
    </SmallDialog>
  )
}

/** 같은 주소를 다시 누른 것은 화면이 그대로라 묻지 않는다. */
const blocksNavigation: BlockerFunction = ({ currentLocation, nextLocation }) =>
  (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search) &&
  mustAsk(nextLocation)
