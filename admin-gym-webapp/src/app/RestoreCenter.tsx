import { useEffect, type ReactNode } from 'react'
import { useMatch } from 'react-router'
import { chooseCenter, leaveCenter, useCenterSelection } from '@/access/center-selection'
import { useStaffCenters } from '@/features/platform/centers/centers-queries'
import { AccountMenu } from '@/frame/AccountMenu'
import { BareFrame } from '@/frame/BareFrame'
import { focusContent } from '@/frame/content'
import { useSession } from '@/session/session'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenShown } from '@/ui/use-screen-title'

/**
 * 새로고침한 앱 관리자가 보던 센터를 이어 간다. 저장한 센터가 주소와 같을 때만 목록에서 다시 찾는다.
 * 찾기 전에는 메뉴도 센터 화면도 보이지 않는다. 주소와 다르면 CenterGuard가 막는다.
 */
export function RestoreCenter({ children }: { children: ReactNode }) {
  const centerId = useMatch('/centers/:centerId/*')?.params.centerId
  const view = useSession((state) => state.view)
  const { center, savedId } = useCenterSelection()
  if (view.phase !== 'ready' || !view.isAppAdmin || center || !centerId || savedId !== centerId) return children
  return <SavedCenterCheck centerId={centerId} loginId={view.loginId} />
}

function SavedCenterCheck({ centerId, loginId }: { centerId: string; loginId: string }) {
  const { data: centers, isError, refetch } = useStaffCenters()
  useScreenShown(isError)

  useEffect(() => {
    if (!centers) return
    const found = centers.find((center) => center.centerId === centerId)
    if (found) chooseCenter(found)
    else leaveCenter()
  }, [centers, centerId])

  function retry() {
    // 누른 버튼이 사라지므로 초점을 본문에 둔다.
    focusContent()
    void refetch()
  }

  return (
    <BareFrame account={<AccountMenu loginId={loginId} isAppAdmin />}>
      {isError ? (
        // 읽지 못한 것이지 볼 수 없는 센터인 것은 아니다.
        <StateBlock kind="error" title="센터 목록을 불러오지 못했어요" onRetry={retry} />
      ) : (
        <StateBlock kind="loading" title="센터 목록을 불러오고 있어요" />
      )}
    </BareFrame>
  )
}
