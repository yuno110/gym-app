import { FileText } from 'lucide-react'
import { FullPane } from '@/ui/FullPane'
import { ScreenTitle } from '@/ui/ScreenTitle'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'

/** 자리만 있는 화면. 만든 작업이 routes.tsx에서 진짜 화면으로 바꾼다. */
export function NotOpenPage({ name }: { name: string }) {
  const titleRef = useScreenTitle()
  return (
    <FullPane>
      <ScreenTitle ref={titleRef}>{name}</ScreenTitle>
      <StateBlock panel kind="empty" icon={FileText} title="아직 열지 않은 메뉴예요" />
    </FullPane>
  )
}
