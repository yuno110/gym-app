import { Building } from 'lucide-react'
import { AccountMenu } from '@/frame/AccountMenu'
import { BareFrame } from '@/frame/BareFrame'
import { focusContent } from '@/frame/content'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { recheckCenters } from '@/session/entry'
import { useSession } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenShown } from '@/ui/use-screen-title'

/** AW-03 담당 센터가 없는 직원. 소속이 둘 이상이면 임의로 고르지 않고 확인하지 못한 것으로 막는다. */
export function NoCenterPage() {
  const view = useSession((state) => state.view)
  const { busy, run } = useOneAtATime()
  if (view.phase !== 'ready') return null
  if (view.centers.length > 1) return <CenterCheckPage loginId={view.loginId} failed />

  async function recheck() {
    await recheckCenters()
    const { view: now } = useSession.getState()
    if (now.phase === 'ready' && !now.isAppAdmin && now.centers.length === 0) showToast('아직 담당하는 센터가 없어요')
  }

  return (
    <BareFrame account={<AccountMenu loginId={view.loginId} />}>
      <StateBlock
        panel
        heading
        kind="empty"
        icon={Building}
        title="담당하는 센터가 없어요"
        lines={[
          '앱 관리자에게 센터 배정을 확인해 달라고 요청해 주세요.',
          '코치의 업무 권한은 센터 최고 관리자에게 요청해 주세요.',
        ]}
        action={
          <ActionButton tone="primary" busy={busy} onClick={() => run(recheck)}>
            {busy ? '확인하는 중' : '다시 확인'}
          </ActionButton>
        }
      />
    </BareFrame>
  )
}

/** AW-03 소속을 확인하는 중이거나 확인하지 못했다. 담당 센터가 없다고 말하지 않는다. */
export function CenterCheckPage({ loginId, failed }: { loginId: string; failed: boolean }) {
  useScreenShown(failed)

  function retry() {
    // 누른 버튼이 사라지므로 초점을 본문에 둔다.
    focusContent()
    void recheckCenters()
  }

  return (
    <BareFrame account={<AccountMenu loginId={loginId} />}>
      {failed ? (
        <StateBlock kind="error" title="담당 센터를 확인하지 못했어요" onRetry={retry} />
      ) : (
        <StateBlock kind="loading" title="담당 센터를 확인하고 있어요" />
      )}
    </BareFrame>
  )
}
