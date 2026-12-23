import { CircleAlert } from 'lucide-react'
import { entryPath } from '@/session/entry'
import { useSession } from '@/session/session'
import { ActionLink } from '@/ui/ActionLink'
import { FullPane } from '@/ui/FullPane'
import { StateBlock } from '@/ui/StateBlock'

/** 역할, 센터, 권한이 맞지 않는 주소. 저절로 옮기지 않고 이유를 단정하지 않는다. */
export function DeniedPage() {
  const home = useSession((state) => entryPath(state.view)) ?? '/'
  return (
    <FullPane>
      <StateBlock
        panel
        heading
        kind="empty"
        icon={CircleAlert}
        title="볼 수 없는 화면이에요"
        lines={['지금 계정으로 쓸 수 있는 첫 화면으로 가 주세요.']}
        action={
          <ActionLink tone="primary" to={home}>
            첫 화면으로 가기
          </ActionLink>
        }
      />
    </FullPane>
  )
}
