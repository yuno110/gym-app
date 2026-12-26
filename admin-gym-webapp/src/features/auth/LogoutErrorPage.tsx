import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { logout } from '@/session/logout'
import { useSession } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { ScreenTitle } from '@/ui/ScreenTitle'
import { useScreenTitle } from '@/ui/use-screen-title'

/**
 * 로그아웃됐는지 모를 때. 화면 자료는 이미 지웠으므로 돌아갈 화면이 없고 "다시 시도"만 둔다.
 * 시안의 확인창처럼 휴대폰에서는 화면 전체, 넓은 화면에서는 가운데에 놓인다.
 */
export function LogoutErrorPage() {
  const titleRef = useScreenTitle()
  const sessionNo = useSession((state) => state.sessionNo)
  const { busy, run } = useOneAtATime()

  return (
    <main className="flex min-h-dvh flex-col bg-gym-surface sm:justify-center sm:bg-transparent sm:p-gym-24">
      <div className="mx-auto flex w-full max-w-gym-dialog-width flex-1 flex-col sm:flex-none sm:rounded-gym-24 sm:bg-gym-surface">
        <ScreenTitle
          ref={titleRef}
          className="px-gym-16 pt-gym-16 text-gym-heading-19 font-bold sm:px-gym-24 sm:pt-gym-24"
        >
          로그아웃하지 못했어요
        </ScreenTitle>
        <div className="flex-1 px-gym-16 pt-gym-16 pb-gym-20 sm:px-gym-24">
          {/* 다시 실패하면 새로 그려 한 번 더 읽히게 한다. */}
          <Notice key={sessionNo} tone="warn" title="아직 로그인되어 있어요">
            <p>
              잠시 뒤 다시 시도해 주세요. 함께 쓰는 기기라면 로그아웃될 때까지 자리를 비우지 마세요.
            </p>
          </Notice>
        </div>
        <div className="flex justify-end border-t border-gym-line px-gym-16 pt-gym-12 pb-[max(var(--gym-space-16),env(safe-area-inset-bottom))] sm:px-gym-24 sm:py-gym-16">
          <ActionButton
            tone="primary"
            busy={busy}
            onClick={() => run(logout)}
            className="min-h-gym-field-height flex-1 sm:min-h-gym-touch-min sm:min-w-28 sm:flex-none"
          >
            다시 시도
          </ActionButton>
        </div>
      </div>
    </main>
  )
}
