import { TriangleAlert } from 'lucide-react'
import { Component, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useCommands } from '@/command/command-store'
import { hasOtherInput, useLeaving } from '@/forms/leave-state'
import { useUnloadWarning } from '@/forms/use-unload-warning'
import { AccountMenu } from '@/frame/AccountMenu'
import { BareFrame } from '@/frame/BareFrame'
import { dropUnwatchedQueries } from '@/lib/query'
import { entryPath } from '@/session/entry'
import { useSession } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { FullPane } from '@/ui/FullPane'
import { Notice } from '@/ui/Notice'
import { StateBlock } from '@/ui/StateBlock'
import { isPasswordShown, losePassword } from '@/ui/use-issued-password'

// 화면을 그리다 오류가 난 때. routes.tsx가 자리마다 하나씩 둔다. 주소가 바뀌면 라우터가 스스로 거두고 새 화면을 그린다.
// 오류의 내용에는 회원의 이름이나 서버의 응답이 들어 있을 수 있어 화면에 보이지 않는다. 콘솔에 남기는 것은 log-crash.ts가 정한다.

/** 틀 안의 화면이 멈췄다. 상단 바와 메뉴는 그대로 있다. */
export function ScreenStopped() {
  return (
    <FullPane>
      <Reopenable />
    </FullPane>
  )
}

/** 틀이 멈췄거나 틀이 없는 화면이 멈췄다. 로그인했으면 계정 메뉴를 함께 둔다. */
export function FrameStopped() {
  const view = useSession((state) => state.view)
  const account =
    view.phase === 'ready' ? (
      <AccountMenu loginId={view.loginId} isAppAdmin={view.isAppAdmin} />
    ) : view.phase === 'restricted' ? (
      <AccountMenu />
    ) : null
  return <WithoutMenu account={account} />
}

/** 로그인 상태를 가르는 곳이나 계정 메뉴까지 멈췄다. */
export const GateStopped = () => <WithoutMenu account={null} />

function WithoutMenu({ account }: { account: ReactNode }) {
  return (
    <BareFrame account={account}>
      <Reopenable />
    </BareFrame>
  )
}

/** 라우터가 그리던 화면. 새로고침하지 않고 다시 열어, 결과를 모르는 변경과 보이지 못한 임시 비밀번호의 안내를 지킨다. */
function Reopenable() {
  const location = useLocation()
  const navigate = useNavigate()
  const home = useSession((state) => entryPath(state.view)) ?? '/'
  return (
    <Stopped
      lines={['이 화면을 다시 열어 주세요. 계속 안 되면 첫 화면으로 가거나 새로고침해 주세요.']}
      actions={
        <>
          <ActionButton
            tone="primary"
            // 같은 주소로 다시 옮기면 라우터가 멈춘 것을 거두고 처음부터 그린다. 또 멈추면 이 화면도 새로 그려져 제목이 초점을 받는다.
            onClick={() => void navigate(location, { replace: true, state: location.state })}
          >
            이 화면 다시 열기
          </ActionButton>
          <ActionLink to={home}>첫 화면으로 가기</ActionLink>
          <ActionButton tone="text" onClick={() => window.location.reload()}>
            새로고침
          </ActionButton>
        </>
      }
    />
  )
}

/** 라우터 밖이 멈췄다. 이것이 없으면 React가 화면을 통째로 지운다. */
export class AppBoundary extends Component<{ children: ReactNode }, { stopped: boolean }> {
  state = { stopped: false }
  static getDerivedStateFromError() {
    return { stopped: true }
  }
  render() {
    if (!this.state.stopped) return this.props.children
    return (
      <main className="flex min-h-dvh">
        <FullPane>
          <Stopped
            lines={['새로고침해 주세요. 계속 안 되면 첫 화면으로 가 주세요.']}
            actions={
              <>
                <ActionButton tone="primary" onClick={() => window.location.reload()}>
                  새로고침
                </ActionButton>
                <ActionButton onClick={() => window.location.assign('/')}>첫 화면으로 가기</ActionButton>
              </>
            }
          />
        </FullPane>
      </main>
    )
  }
}

/** 멈춘 화면에서 하던 일. 그 화면이 내려가며 지우기 전, 이 화면을 처음 그릴 때 읽는다. */
function readLeft() {
  const { entries, finished } = useCommands.getState()
  const leaving = useLeaving.getState()
  return {
    // 비밀번호 변경처럼 변경 처리(useCommand)를 거치지 않는 것은 보내는 중이라는 표시로만 안다.
    sent: entries.length > 0 || finished.length > 0 || leaving.inputs.some(({ sending }) => sending),
    typed: hasOtherInput(leaving),
    password: isPasswordShown(),
  }
}

function Stopped({ lines, actions }: { lines: string[]; actions: ReactNode }) {
  const [left] = useState(readLeft)
  // 틀까지 멈췄으면 새로고침하기 전에 묻던 LeaveDialog도 사라졌다.
  useUnloadWarning()
  // 멈춘 화면이 뒤처리로 비우기 전에 적는다. 뒤처리는 화면에 나온 다음(useEffect)이라 useLayoutEffect가 먼저다.
  useLayoutEffect(losePassword, [])
  // 받은 자료 때문에 멈췄을 수 있다. 버려 두어야 어디로 다시 들어와도 새로 읽은 자료로 그린다.
  useEffect(() => dropUnwatchedQueries(), [])
  return (
    <>
      {left.sent && (
        <Notice tone="warn" title="보내던 것은 이미 처리됐을 수도 있어요">
          <p>다시 하기 전에 처리됐는지 먼저 확인해 주세요.</p>
        </Notice>
      )}
      {left.password && (
        <Notice tone="warn" title="임시 비밀번호를 다시 볼 수 없어요">
          <p>옮겨 적지 않았으면 비밀번호를 초기화해서 새로 만들어야 해요.</p>
        </Notice>
      )}
      <StateBlock
        panel
        heading
        kind="empty"
        icon={TriangleAlert}
        title="화면이 멈췄어요"
        lines={[
          `앱에 문제가 생겨 화면을 보여 드릴 수 없어요.${left.typed ? ' 입력하던 내용은 사라졌어요.' : ''}`,
          ...lines,
        ]}
        action={actions}
      />
    </>
  )
}
