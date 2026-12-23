import { logout } from '@/session/logout'
import { useSession } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { useScreenTitle } from '@/ui/use-screen-title'

/** 임시 첫 화면. 갈래가 정한 주소와 로그아웃을 보기 위한 것이고 작업 1-4가 진짜 화면 틀로 바꾼다. */
export function FirstPagePlaceholder() {
  const titleRef = useScreenTitle()
  const loginId = useSession(({ view }) => (view.phase === 'ready' ? view.loginId : ''))
  return (
    <main className="flex min-h-dvh flex-col items-start gap-gym-16 p-gym-16">
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        {loginId}
      </h1>
      <ActionButton onClick={() => void logout()}>로그아웃</ActionButton>
    </main>
  )
}
