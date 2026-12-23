import type { ReactNode } from 'react'
import { FullPane } from '@/ui/FullPane'
import { Toast } from '@/ui/Toast'
import { useReplacedScreen } from '@/ui/use-screen-title'
import { contentProps, focusContent } from './content'
import { TopBar, TopBarName } from './TopBar'

/** 메뉴와 하단 탭이 없는 틀. 들어갈 센터가 정해지지 않은 화면과 필수 변경이 쓴다. */
export function BareFrame({ account, children }: { account: ReactNode; children: ReactNode }) {
  // "다시 시도"를 누른 화면이 통째로 바뀌면 초점이 사라진다. 새 화면의 제목이 받지 않았으면 본문에 둔다.
  useReplacedScreen(focusContent)
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <TopBar where={<TopBarName>관리자 웹</TopBarName>} account={account} />
      <main {...contentProps} className="flex flex-1 lg:min-h-0">
        <FullPane>{children}</FullPane>
      </main>
      <Toast />
    </div>
  )
}
