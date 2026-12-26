import { useEffect } from 'react'
import { useCommands } from '@/command/command-store'
import { hasRunning, useLeaving } from './leave-state'

/** 새로고침과 탭 닫기는 브라우저의 기본 확인으로 묻는다. 새로고침하면 처리 중인 건의 막힘도 사라지므로 떠난 화면의 것도 센다. */
export function useUnloadWarning() {
  const hasInput = useLeaving(({ inputs }) => inputs.length > 0)
  const running = useCommands(hasRunning)
  const warns = hasInput || running
  useEffect(() => {
    if (!warns) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [warns])
}
